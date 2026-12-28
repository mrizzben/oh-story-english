# OpenCode deployment

When `target_cli` includes `opencode`, read this file in full from SKILL.md Phase 2 and execute it in order. Path checks, idempotent reruns, leftover cleanup, the deployment sentinel, template placeholders, project instruction merging and reporting follow the shared rules in SKILL.md.

## Deployment prerequisites (run before any OpenCode row in the table below)

Only OpenCode 2.x is supported: the 1.x plugin loader cannot read `story-hooks.ts`, logs one line and continues, leaving the prose guard absent for the whole session; 1.x also ignores agents' `permissions:` rules, so read-only agents (`consistency-checker`, `story-explorer`) would receive file-write and shell permissions. The version gate is fail-closed.

1. Run `opencode --version` and take the first `major.minor.patch` version number:
   - Major >= 2 -> continue
   - Major < 2 -> stop OpenCode deployment (other targets continue normally), and tell the user to upgrade to 2.x first (`npm rm -g opencode-ai`, then `npm i -g @opencode/cli` or `curl -fsSL https://opencode.ai/v2/install | bash`), then rerun story-setup
   - Command unavailable or version unparseable -> likewise stop OpenCode deployment and ask the user to run `opencode --version` in their own terminal: continue only after the user confirms in conversation that it shows 2.x; if 1.x, handle as above
   - When OpenCode deployment stops: if opencode is the only target, write nothing, do not update `.story-deployed` (keep the existing one as-is, do not raise `agents_version`), and write no OpenCode files; for multiple targets, deploy the other hosts normally and omit opencode from the written `target_cli`; in the installation report "What you can do now" list only the hosts that were installed, and in "What you still need to do" explain in plain language that OpenCode was not installed this time and why (for example the version is too old), and that they can add it back when redeploying after upgrading
2. OpenCode auto-discovers and loads `.opencode/plugins/*.ts`, so do not write `opencode.json`. If a `opencode.json` / `opencode.jsonc` already exists at the project root, remove entries pointing to `.opencode/plugins/story-hooks.ts` from its `plugin` and `plugins` arrays (left by older deployments; 2.x drops single-file paths and warns); delete the key if the array becomes empty, and leave all other content unchanged.

## Deployment manifest (mechanically checkable)

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `skills/story-setup/references/opencode/AGENTS.md.tmpl` | `AGENTS.md` | user+managed | managed block merge | contains story skill routing sections |
| `skills/story-setup/scripts/generate-opencode-assets.mjs` + `references/templates/agents/` | `.opencode/agents/` & `.opencode/commands/` | story-setup managed | generate then replace | 7 agent files + 14 command files exist (before replace, cache the existing `model:` per "Preserve existing model configuration" below to avoid overwriting user-configured models) |
| `skills/story-setup/references/opencode/plugin.ts` | `.opencode/plugins/story-hooks.ts` | story-setup managed | replace | TypeScript plugin file exists |
| `skills/story-setup/references/templates/hooks/story_hook_core.js` | `.opencode/plugins/lib/story_hook_core.js` | story-setup managed | replace | Node syntax valid; shared source of truth; imported by story-hooks.ts |
| repository `skills/story-setup/references/agent-references/` | `skills/story-setup/references/agent-references/` | story-setup managed | replace | every reference resolves |
| `skills/story-setup/references/opencode/pre-commit.sh` | `.git/hooks/pre-commit` | user+managed | append or create | file exists and is executable; if a marker block exists replace its content, otherwise detect the `exit 0` position and insert intelligently |

## Deployment steps

1. **First cache existing model configuration**: run "Preserve existing model configuration" from "Configure agent models" below before the replace in step 2. Overwriting first loses user-configured models.
2. Run `node "{story-setup skill dir}/scripts/generate-opencode-assets.mjs" --opencode-dir "{project}/.opencode"` to deterministically generate 7 `.opencode/agents/*.md` and 14 `.opencode/commands/*.md` from `references/templates/agents/`.
3. Copy `references/opencode/plugin.ts` to `.opencode/plugins/story-hooks.ts`, `references/templates/hooks/story_hook_core.js` to `.opencode/plugins/lib/story_hook_core.js`, and merge `references/opencode/pre-commit.sh` into `.git/hooks/pre-commit` per the manifest row.
4. Per SKILL.md, first clean files retired from the source inside `skills/story-setup/references/agent-references/` (when `status: safe`), then copy the current agent references. OpenCode uses only the current canonical `skills/` prefix and does not traverse legacy candidate paths at runtime.
5. Write `references/opencode/AGENTS.md.tmpl` into the root `AGENTS.md` according to SKILL.md "Project instruction merging" (`--host opencode`).
6. Run the remaining steps of "Configure agent models".
7. Write `skills/story-setup/references/agent-references` into `references_dir` of `.story-deployed` (comma-join with other hosts for multi-host deployments).

## Configure agent models

> When a subagent does not specify `model:`, it inherits the main model, so low-cost assistants also consume the main model's quota; use the 4 steps below to preserve/configure models at each tier.

1. **First cache existing model configuration (must happen before replacing `.opencode/agents/`)**: scan existing `.opencode/agents/*.md` and record each agent's current top-level `model:`. Use this cache to backfill if fetching fails, times out or the user chooses "keep existing models"; if the replace already happened leaving the cache empty, treat it as a fresh deployment and note "could not preserve the previous model configuration" in the report.
2. **Fetch and tier available models (60s timeout, retry once on timeout)**: prefer running `opencode api model.list -H "x-opencode-directory:<absolute project root>"` at the project root (read `providerID/id`, `cost[]`, `limit.context` from `data[]`), falling back to `opencode models` (one `provider/model` per line) when unavailable. If that still fails, backfill `model:` from the step 1 cache, skip interaction, and give manual guidance in the report.
   - **Primary tiering by cost**: when `cost[]` exists, sort by unit price from low to high into three tiers low/mid/high (`cost=0` free models belong to low; ignore marketing words in names such as `ultra-free`), and include entries without a cost item as candidates normally.
   - **Fallback tiering by keyword** (mark `Tiering basis: keywords (heuristic)` in the report): take the ID tail after `/` and split on `-`, `.`, `_` for exact case-insensitive matches (on multiple hits take the highest tier; within a tier prefer anthropic/openai/google/deepseek; unmatched entries are listed as extra suggestions):
     - Low (`haiku`/`flash`/`mini`/`nano`/`lite`) -> `chapter-extractor`, `story-explorer`
     - Mid (`sonnet`/`plus`) -> `consistency-checker`, `story-researcher`, `character-designer`
     - High (`opus`/`pro`/`ultra`/`max`) -> `story-architect`, `narrative-writer`
3. **Tier-by-tier interaction (low -> mid -> high)**: for each tier, confirm interactively through the host's available question mechanism whether candidates are 0 or not (list at most 5 candidates; beyond that prompt for custom input; use only role names the author understands and no internal agent names in questions):
   - Low: "The extraction assistant and reference retriever mostly search and summarize. Which model should they use? A cheap one is enough." (0 candidates: note that the main model will be used at a higher cost)
   - Mid: "The proofreader, character designer and research analyst handle cross-chapter logic checks, character consistency and research organization. Which model should they use?" (0 candidates: note the main model or a custom pick from untiered entries)
   - High: "The writer who drafts the prose and the lead who outlines and steers the whole book directly determine prose quality. Which model should they use?" (if the cached writer model is low/mid tier, remind them to pick a high-tier one; 0 candidates: note the main model will be used)
   - Options at each tier: candidate `provider/model-id`, `Custom input` (single line, no control characters, must match `^[A-Za-z0-9._-]+/[A-Za-z0-9._:+-]+$`; for high tier warn against low-tier models), `Keep existing model` (shown only when the cache is non-empty; writes back the old value), `Skip, use main model` (explicitly clears it, writes no `model:`).
4. **Write the `model:` field**: insert or replace `model: provider/model-id` as a **zero-indent top-level field** before the closing `---` of the corresponding `.opencode/agents/*.md` frontmatter (never inside the indented `permissions:` block; quote values containing YAML special characters). Backfill failed tiers that never reached interaction from the cache; if the backfilled writer model is low/mid tier, remind them under "What you still need to do" to pick a high-tier model.

## Validation

- Check that the 7 agent definition files under `.opencode/agents/` exist and their frontmatter contains `mode: subagent` and a `permissions` rule list
- Check that `.opencode/plugins/story-hooks.ts` exists
- Check that `.opencode/plugins/lib/story_hook_core.js` exists and passes `node --check` (imported by story-hooks.ts, from the single shared source of truth `templates/hooks/story_hook_core.js`; placed in the `lib/` subdirectory to stay clear of OpenCode's auto-discovery of `.opencode/plugins/*.js`; do not put `index.*` / `server.*` in `lib/`)
- Check that the 14 command files under `.opencode/commands/` exist
- Walk `skills/story-setup/references/agent-references/` by relative source paths, including subdirectories
- Check that `opencode.json` / `opencode.jsonc` (if present) has no entries pointing to story-hooks.ts in its `plugin`, `plugins` arrays
- When `opencode` is available, run `opencode api plugin.list -H "x-opencode-directory:<absolute project root>"` at the project root and confirm the entry with `id` `oh-story.story-hooks` has `state.status` equal to `active` (the first request may return an empty list; retry after a few seconds)
- Check that `.git/hooks/pre-commit` exists and is executable (skip the executable check on Windows)
- Check that agent file frontmatter under `.opencode/agents/` parses as YAML and that `model:` (when configured) is a valid top-level scalar, not merely a grep match for the `model:` substring

## Installation report must mention

- After deployment, open a new OpenCode session so agents, commands and the plugin take effect.
- When "Configure agent models" ran, output the model configuration summary in "Deployment details" (role name first, internal name in parentheses):
  ```
  Agent model configuration:
    Lead (story-architect)            -> <high-tier model> (provider/model-id)
    Writer (narrative-writer)         -> <high-tier model> (provider/model-id)
    Character designer (character-designer) -> <mid-tier model> (provider/model-id)
    Proofreader (consistency-checker) -> <mid-tier model> (provider/model-id)
    Research analyst (story-researcher) -> <mid-tier model> (provider/model-id)
    Extraction assistant (chapter-extractor) -> <low-tier model> (provider/model-id)
    Reference retriever (story-explorer) -> <low-tier model> (provider/model-id)
  ```
- When automatic detection fails (cannot read the model list), write in plain language under "What you still need to do":
  <!-- author-report -->
  ```md
  I could not read the available model list this time. Assistants that already had a model keep it; the rest use the main model for now, which may cost more. If you want to save money, tell me a cheap model name and I will switch them; for the writer and lead, use your best model.
  ```
  Keep only one line in "Deployment details": models are written to the `model:` field in the frontmatter of `.opencode/agents/{agent-name}.md`; see `opencode models` for available models and https://models.dev/ for pricing.
