# Contributing

Thanks for your interest in the fiction-writing skill pack. Contributions are welcome.

## Repository structure

```
skills/
├── story/                   # toolbox router
├── story-setup/             # project setup
├── story-import/            # reverse import
├── story-long-write/        # long-form writing
├── story-long-analyze/      # long-form deconstruction
├── story-long-scan/         # long-form market scan
├── story-short-write/       # short-story writing
├── story-short-analyze/     # short-story deconstruction
├── story-short-scan/        # short-story market scan
├── story-deslop/            # de-AI revision
├── story-review/            # multi-perspective review
├── story-publish/           # publishing prep
├── story-cover/             # cover generation
└── browser-cdp/             # browser control
scripts/                     # development guards / tests / code generation (full index in scripts/README.md)
```

Each skill consists of a `SKILL.md` (entry point) and a `references/` directory (knowledge base).

## Feedback and requests

- Reproducible command, file, state or runtime exceptions: file a **Bug report**.
- Prose style, characters, pacing, logic or AI flavor that miss expectations: file an **Output quality case** with minimal necessary context, contiguous output excerpt, exact problem location and desired direction.
- New capabilities or runtime / IDE adapters: file a **Feature request** describing the real use case and acceptance criteria; adapter requests should also include the official extension or Skills documentation.
- Usage questions, workflow choices and general discussion: go to [GitHub Discussions](https://github.com/zenstory-ai/oh-story/discussions).

Issues are actionable work inputs. Maintainers will ask for missing reproduction steps, actual output, exact locations or acceptance criteria; requests that stay incomplete are not scheduled. Do not post API keys, tokens, personal information, or manuscripts you have no right or wish to disclose.

## Skill format

`SKILL.md` must begin with frontmatter:

```yaml
---
name: skill-name
description: "One-sentence description. Trigger: /skill-name, trigger phrase 1, trigger phrase 2"
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
```

For OpenClaw compatibility, frontmatter must keep single-line key-values: `description` must not use `|`/`>` blocks, and `metadata` must be a single-line JSON object. Longer trigger notes belong in the body.

Files in `references/` are loaded by the skill on demand; they are not all stuffed into context.

## Maintainer guide and decision notes

- The repository-root [AGENTS.md](AGENTS.md) is the development guide for coding agents maintaining this repository (hard rules before changing anything, validation entry points, note rules); `CLAUDE.md` is one line, `@AGENTS.md`, and no second body is maintained. It is unrelated to the `AGENTS.md` / `CLAUDE.md` that story-setup deploys into a user writing project.
- Non-trivial changes need a decision note in `.agents/notes/{proposed,implemented,rejected}/{feature,bug-fix,simplification,architecture,process,testing}/yyyy-mm-dd-topic.md` (Problem / Decision or Proposal / Alternatives considered / Consequences). The full rules are in AGENTS.md "Major changes need notes"; reviewers enforce them. Search with `rg --hidden <keyword> .agents/notes/`.

## How to contribute

### Improve an existing skill

1. Fork the repository
2. Create a branch from `main`: `git checkout -b feat/your-feature main`
3. Edit the relevant `SKILL.md` or `references/` files
4. Open a PR explaining what changed and why

### Add a skill

1. Create a directory under `skills/` with `SKILL.md` and `references/`
2. Make sure `npx skills validate` passes from the repository root
3. Open a PR

## CI checks

PRs automatically run `.github/workflows/cross-platform.yml`, split into two jobs: `repo-lint-and-adapters` (Linux) and `cross-platform-runtime` (Linux / Windows / macOS matrix, Node 22 throughout). Representative checks include:

- `python3 scripts/lint-repo.py` — unified repository static guard (supports `--only static|contracts|shared|numbering|agent-refs`):
  - `static`: structured frontmatter parsing, exact Markdown path/anchor checks, agent references and reference reachability; cross-skill file references are forbidden except for the base component `browser-cdp`
  - `contracts`: validates version pins against `scripts/current-contract.json` (`setup_skill_version` / `agents_version`), `progress_schema_version`, non-empty `demo/` main artifacts and `quality-rubric.md` dimension consistency
  - `shared`: shared runtime asset manifest (`sync-shared-assets.py check`) + cross-skill reference copy consistency (`shared-references.py check`) + deployed agent reference prefixes, profiles and reachability (run the latter alone with `--only agent-refs`)
  - `numbering`: rejects decimal workflow labels such as `Step 1.5` / `Phase 2.1` / `Stage 0.5` in `skills/**/*.md`
- `node scripts/check-doc-budget.mjs` — word budget for hot-path SKILL/references/agent templates (`scripts/doc-budget.json`), preventing silent growth of rules loaded every session
- `python3 scripts/test-static-check.py` / `python3 scripts/test-current-skill-contracts.py` / `python3 scripts/test-doc-budget.py` / `python3 scripts/test-shared-assets.py` / `python3 scripts/test-shared-references.py` — regressions for repository guards
- `python3 scripts/test-handoff-contracts.py` — cross-skill handoff contract regressions (deconstruction, scan and import artifacts to the writing side, writing-side platform to review, dispatch of helpers and writer de-AI pass fields and labels)
- `node --test scripts/test-ai-patterns.mjs scripts/test-degeneration.mjs scripts/test-outline-copy.mjs` — native Node regressions for the AI-phrasing, model-degeneration and outline-copy detectors
- `scripts/check-story-setup-deployment.sh` — story-setup deployment completeness
- `python3 scripts/check-plugin-packaging.py` + `python3 scripts/test-plugin-packaging.py` — Claude/ZCode/Reasonix catalog and manifest packaging checks and black-box mutation regressions
- Seven host adapter checks: `check-claude-adapter.sh`, `check-codex-adapter.sh`, `check-antigravity-adapter.sh`, `check-opencode-adapter.sh`, `check-openclaw-skills.sh`, `check-zcode-adapter.sh`, `check-reasonix-adapter.sh`
- Hook behavior regressions (a shared Node.js 18+ core `story_hook_core.js` powers Claude / Codex / OpenCode / Antigravity / ZCode): `node --test scripts/test-story-hook-core.mjs scripts/test-claude-hooks.mjs scripts/test-codex-hooks.mjs scripts/test-antigravity-hooks.mjs scripts/test-zcode-hooks.mjs`, `node --experimental-strip-types --test scripts/test-opencode-plugin.mjs`
- Core runtime regressions: `test-storyctl.py`, `test-writer-pipeline.py`, `test-chapter-completion-lifecycle.py`, `test-tracking-commit.py`, `test-author-memory-commit.py`, `test-long-analyze-runtime.py`, `test-publish-format.py`, `test-style-precedence.py`
- Syntax checks for collector scripts with `node --check`

The above is a representative list; **the mandatory checklist is `.github/workflows/cross-platform.yml`**, and each script's purpose and trigger timing are in [scripts/README.md](scripts/README.md). `.github/workflows/cli-compat.yml` additionally runs unauthenticated smoke tests against official current releases of Claude Code, Codex, OpenCode, OpenClaw and Reasonix on a weekly and manual schedule.

Before submitting, run the guards and regressions relevant to your change locally:

```bash
python3 scripts/lint-repo.py
node scripts/check-doc-budget.mjs
python3 scripts/test-static-check.py
python3 scripts/test-current-skill-contracts.py
python3 scripts/test-handoff-contracts.py
python3 scripts/test-doc-budget.py
python3 scripts/test-shared-assets.py
python3 scripts/test-shared-references.py
python3 scripts/test-agent-permissions.py
python3 scripts/check-plugin-packaging.py
python3 scripts/test-plugin-packaging.py
node --test scripts/test-ai-patterns.mjs scripts/test-degeneration.mjs scripts/test-outline-copy.mjs
node scripts/test-normalize-punctuation.js
node scripts/test-phase2-contract.js
node scripts/test-delivery-contract.js
node scripts/test-outline-contract.js
python3 scripts/test-publish-format.py
python3 scripts/test-writer-pipeline.py
python3 scripts/test-style-precedence.py
python3 scripts/test-tracking-commit.py
python3 scripts/test-storyctl.py
python3 scripts/test-chapter-completion-lifecycle.py
python3 scripts/test-author-memory-commit.py
python3 scripts/test-long-analyze-runtime.py
bash scripts/check-story-setup-deployment.sh
bash scripts/check-claude-adapter.sh
bash scripts/check-codex-adapter.sh
bash scripts/check-antigravity-adapter.sh
bash scripts/check-opencode-adapter.sh
bash scripts/check-openclaw-skills.sh
bash scripts/check-zcode-adapter.sh
bash scripts/check-reasonix-adapter.sh
node --test scripts/test-story-hook-core.mjs scripts/test-claude-hooks.mjs scripts/test-codex-hooks.mjs scripts/test-antigravity-hooks.mjs scripts/test-zcode-hooks.mjs
node --experimental-strip-types --test scripts/test-opencode-plugin.mjs

# Optional real-CLI smoke tests (each requires that CLI installed)
CLAUDE_REAL_CHECK=1 bash scripts/check-claude-adapter.sh
bash scripts/test-codex-cli-e2e.sh
bash scripts/test-opencode-cli-e2e.sh
OPENCLAW_REAL_CHECK=1 bash scripts/check-openclaw-skills.sh
REASONIX_REAL_CHECK=1 bash scripts/check-reasonix-adapter.sh
```

## Workflow numbering

When adding or reordering workflow steps, headings use consecutive integers such as `Step 1`, `Step 2`; do not create `Step 1.5` / `Phase 2.1` / `Stage 0.5` to insert a step. Guarded in CI by `python3 scripts/lint-repo.py --only numbering`.

Assertions about agent/skill/plugin/hook protocols must first be checked against the corresponding official documentation, then verified with real CLI output; do not infer from similar fields in other agents.

## Shared files

Some files are shared across skills (such as `banned-words.md`, `deslop-guide.md`); changes must sync all copies.

- The runtime script source/target definitions live in `scripts/shared-assets.json`; edit `source` first, then run `python3 scripts/sync-shared-assets.py sync`.
- A runtime script with the same name may belong to only one canonical group, and every target must keep the source basename; do not bypass single ownership with a renamed target.
- Reference document canonical sources, deployment copies and directory mirrors are defined explicitly in `scripts/shared-references.json`; edit the source first, then run `python3 scripts/shared-references.py sync`. Reference targets may use semantic aliases but must be registered path by path in the manifest.
- `python3 scripts/lint-repo.py --only shared` verifies that managed paths in the two manifests do not overlap, runtime/reference copies match, and deployed agent reference prefixes and reachability hold; reference documents are registered only in `shared-references.json`.
- `shared-references.py check` also scans by content hash for unregistered exact cross-skill copies; directory-mirror `files` must cover the source tree completely so new files cannot bypass the manifest.
- Run `python3 scripts/lint-repo.py` before submitting; a duplicate-name runtime script not registered in the manifest fails immediately.

### Knowledge-base contributions

The most valuable contribution types:

- **Real-world data**: current platform chart analyses, genre trend shifts
- **New genre frameworks**: new genre writing formulas, structural templates
- **De-AI rules**: new AI-tell patterns, rewrite examples
- **Platform rule updates**: submission requirements, recommendation mechanism changes

## Quality requirements

- **Actionable**: content must be directly executable by an AI agent, not a tutorial
- **Concise**: use tables and templates, not long narrative
- **Self-contained**: runtime skills must not reference paths across skills. References that truly need sharing ship as a canonical source plus a manifest-managed local deployment copy so each skill can be installed independently
- **Language**: all content is in English
- **Python probing**: skill docs must not invoke `python3` directly; use the `python3` → `python` → `py` probe
- **Patch substitution**: when fixing an incident by adding a rule to a hot path (a file registered in `scripts/doc-budget.json`), delete or merge an equal amount of old rules in the same commit; only raise the budget if that is impossible, and write the incident source and why every user pays for this rule every chapter in the corresponding `why`. Review these patch rules once per major release and delete ones now covered deterministically by scripts or hooks
- **Per-role loading**: files an agent actually reads per invocation are registered as budget paths with an `agent` field; template frontmatter `skills:` preloads are counted automatically by the guard, and a template with preloads but no registered path fails. Each invocation (including every branch and every stacking combination) must stay under `path_ceiling.limit` (35K whitespace-stripped characters); exemptions go only in `path_ceiling.exempt` with a reason. Registration semantics: `file#section heading` in `files` counts only that section; `generated` is measured after the prompt-assembly script runs; `branches` are mutually exclusive by default, while combinations that occur in the same invocation go in `stacking.slots` (at most one entry per slot, slots stack, and the guard enumerates the worst case)
- **Reports for authors**: report/message templates shown to authors only say what was done, what was found (with quotes), what the author must decide and what happens next; no script names, field names, flags, severity codes or internal IDs. Reviewers enforce this

## Commit workflow

```
fork → branch → commit → PR → review → merge
```

- One PR focuses on one change
- Commit messages are in English, format: `type: short description`
- Types: `feat` (new) / `fix` (fix) / `docs` (documentation) / `refactor` (refactor)

## Plugin packaging and version pins

Claude Code and ZCode both publish a single `oh-story-english` bundle exposing all 14 root skills; do not restore the old structure that split into 13 catalog entries. The two marketplaces keep different names per platform: `oh-story-english-skills` for Claude, `oh-story-english-zcode` for the root ZCode catalog. Both catalogs may contain only one `name: oh-story`, `source: ./` entry, whose version must match the corresponding native manifest.

At release time `agents_version` is set to the previous release tag's value plus 1; if the development branch already uses that target value, leave it unchanged — it does not grow with the number of merged PRs. Before release, verify consistency across `scripts/current-contract.json`, deployment prompts and generated templates.

There are 6 version anchors, which must stay in sync:

1. `.claude-plugin/marketplace.json` (`metadata.version` and the single entry's `version`)
2. `.claude-plugin/plugin.json`
3. `marketplace.json` (`plugins[0].version`; top-level `version: 1` is the schema version and does not change on release)
4. `.zcode-plugin/plugin.json`
5. `reasonix-plugin.json`
6. `skills/story/VERSION`

The Claude root manifest relies on default directory discovery of `skills/`; do not write `skills`, `agents`, `hooks` or `commands` filters in the catalog entry or `.claude-plugin/plugin.json`. The ZCode native manifest keeps `skills: "skills"`; its Commands/Hooks are checked separately by the existing ZCode guard. Migration steps for same-version packaging fixes are in the [upgrade guide](skills/story-setup/UPGRADING.md).

Check steps:

```bash
python3 scripts/check-plugin-packaging.py
python3 scripts/test-plugin-packaging.py
bash scripts/check-claude-adapter.sh
CLAUDE_REAL_CHECK=1 bash scripts/check-claude-adapter.sh  # optional: real CLI lifecycle with isolated HOME
bash scripts/check-zcode-adapter.sh
```

Formats and commands follow the [Claude Code plugin reference](https://code.claude.com/docs/en/plugins-reference) and [ZCode plugin documentation](https://zcode.z.ai/en/docs/plugin). Lifecycle scripts cover the Claude CLI; ZCode Desktop migrations must be verified on the corresponding desktop version.

## OpenCode template sync

This project supports Claude Code, Google Antigravity, OpenCode, Codex, ZCode, OpenClaw and Reasonix (Phase 1). OpenCode support covers 2.x only (npm package `@opencode/cli`; the 1.x `opencode-ai` package is no longer supported, and story-setup blocks deployment by version). OpenCode agents (`.opencode/agents/*.md`) and slash commands (`.opencode/commands/*.md`) are generated at deploy time from Claude Code templates by `skills/story-setup/scripts/generate-opencode-assets.mjs`; the project instruction template `skills/story-setup/references/opencode/AGENTS.md.tmpl` is synced by the same script.

### When to sync

After editing these files, sync `opencode/AGENTS.md.tmpl` and run the adapter check:

- `skills/story-setup/references/templates/agents/*.md` (agent definitions; OpenCode agents are generated at deploy time)
- `skills/story-setup/references/templates/CLAUDE.md.tmpl` (project instruction template; sync `opencode/AGENTS.md.tmpl`)

### Sync steps

```bash
node skills/story-setup/scripts/generate-opencode-assets.mjs --agents-md-dest skills/story-setup/references/opencode/AGENTS.md.tmpl
node skills/story-setup/scripts/generate-opencode-assets.mjs --check-agents-md  # optional: check only, no file changes
bash scripts/check-opencode-adapter.sh
bash scripts/test-opencode-cli-e2e.sh  # optional: requires OpenCode 2.x locally (npm i -g @opencode/cli)
```

Permissions derive from the Claude source's `tools` / `disallowedTools`; disallowed entries are removed from declared tools first, without special-casing agent names. Cross-host mapping has these boundaries:

- The three generators support inline arrays (such as `[Read, Glob, Grep]`, items may carry paired quotes). Claude officially also supports comma-separated strings, but this project's generators do not. Unknown or unsupported tools fail before generated files are published.
- OpenCode 2.x supports Read, Glob, Grep, Write, Edit and Bash, generating native `permissions:` rule lists (`action`/`resource`/`effect`, with Bash mapping to action `shell`). An explicit `tools` list writes a `*` deny rule first, then allows declared capabilities; undeclared shell, delegation, MCP and so on stay denied; only an omitted `tools` inherits. OpenCode uses the last matching rule, so list order is priority. Read/Glob/Grep map independently, and an empty list generates an all-disabled config. If either Write or Edit is effective, the aggregate `edit` permission (write/edit/patch) opens, so restrictions between those editing tools cannot be preserved; Write itself can also overwrite files, not only create them.
- Codex supports the six tools above plus NotebookEdit and PowerShell writable capability categories. It only derives filesystem `sandbox_mode` and cannot express Claude's full tool allowlist. When an explicit declaration has only Read/Glob/Grep effective, it sets read-only; when writable capabilities exist, it inherits the parent session sandbox. Omitted `tools` also inherits, and a partial deny does not imply all inherited tools are read-only. A zero-effective-tool state cannot be expressed by this field, so generation is refused.
- Antigravity supports only the six tools above and requires an explicit non-empty effective tool list; unmappable entries error instead of being silently dropped.

Regression command: `python3 scripts/test-agent-permissions.py`; pass `--opencode /path/to/opencode` to verify with the real OpenCode 2.x CLI and a local mock model (`scripts/opencode-mock-llm.mjs`) which tools each agent actually receives and whether allowed/denied tools execute, without a model account.

The script will:

1. At deploy time, convert Claude Code agents under `templates/agents/` to OpenCode format in the target `.opencode/agents/` and generate 14 slash commands into `.opencode/commands/`
2. Convert `CLAUDE.md.tmpl` to `opencode/AGENTS.md.tmpl`, replacing `.claude/` path references
3. Print a generation/check summary
4. Optionally run a real CLI e2e in a temporary project verifying 14 skills / slash commands, 7 agents, `story-hooks.ts` plugin status active, and prose-guard, post-write fallback and pre-compaction injection behavior with a mock model

### CI detection

When a PR modifies Claude Code template files, CI automatically checks whether `opencode/AGENTS.md.tmpl` is in sync, the structure and idempotency of the 14 deploy-time commands and 7 agents, and the plugin's actual guard/closing behavior. `cli-compat.yml` installs `@opencode/cli@latest` to run real CLI e2e and runtime permission tests. If CI fails, resync `AGENTS.md.tmpl` locally, run `bash scripts/check-opencode-adapter.sh`, and commit the result.

### Manually maintained

The following files are not generated from Claude templates and need manual maintenance:

- `skills/story-setup/references/opencode/plugin.ts` — hook logic

### About generate-opencode-assets.mjs

- **Path resolution sections**: already handled by `fixPathRulesSection()`, no manual fix needed
- **Agent / command count**: 7 agents and 14 commands are generated at deploy time; no static copies are committed to the repository

### Key OpenCode compatibility issues

**Glob does not search hidden directories**: opencode's Glob tool does not search the `.opencode/` directory, which led to these design decisions:

- **agent-references** deploy to `skills/story-setup/references/agent-references/` (non-hidden) instead of `.opencode/skills/`
- **agent files** deploy only to `.opencode/agents/` (no redundant copies)
- **subagent detection**: every skill that spawns agents (story, story-review, story-long-write, story-deslop, story-import, story-long-analyze, story-short-write) checks only the canonical directory for the current runtime: Claude `.claude/agents/`, OpenCode `.opencode/agents/`, Codex `.codex/agents/`, Antigravity `.agents/agents/`; it must not misjudge because files exist for another host. ZCode checks the runtime registration of the enabled plugin for the same role name and does not require `.zcode/agents/`; fall back only when the role or tool is unavailable. OpenClaw Phase 1 does not deploy project agents and uses solo/direct fallback.

**Plugins run in a background service**: 2.x serves multiple projects from one background service process, so `process.cwd()` inside the plugin is not the user project; the project root and relative path base always come from `ctx.location.directory` (its git toplevel). Through shared `story_hook_core.js`, all five hosts share consistent `agents_version` staleness reminders and book discovery (automatically skipping `deconstructions/` and `benchmarks/`): before the first turn, `ctx.session.hook("context")` injects deployment status, current book context position, `continuityFindings` (continuity gap reminders, skipped for subagents) and non-blocking soft pre-write reminders staged before writing (`pendingPreWriteWarnings`, such as an uncommitted previous chapter, the previous chapter's toxic phrasing or manual state edits); before compaction, `ctx.session.hook("compaction")` appends the writing context position to the summary request's `system` message.

**Other hook differences**: `execute.after` covers the disk fallback detection for prose written via `write`, `edit`, `patch` and `shell` redirection, and adds a reminder for hardcoded role attributes in staged Markdown when `shell` runs `git commit` (deduplicated against the native git `pre-commit` hook); `session-end` is unsupported because OpenCode has no equivalent event.

### OpenCode usage notes

- **Deployed slash commands**: 2.x auto-reloads `.opencode/commands/`, agents, plugins and config; if they do not appear, run `opencode reload` or exit and restart with `opencode -c`.
- **First deployment uses natural language**: new projects have no slash commands yet, so trigger story-setup in natural language (for example, "use the story-setup skill to deploy the fiction-writing environment").
- **Long browser-cdp operations may hang**: opencode has no background task mechanism; long browser operations need the user to press `ESC` to interrupt (`SKILL.md` already includes timeout wrapper guidance).

## OpenClaw adapter maintenance

OpenClaw currently uses **Phase 1 skills-only** support:

- The canonical source is still the repository-root `skills/`; do not maintain a second copy for OpenClaw.
- Every `SKILL.md` frontmatter must meet OpenClaw/AgentSkills constraints: single-line `name`, single-line `description`, single-line JSON `metadata`, and `metadata.openclaw` must exist.
- `metadata.openclaw.requires.bins/env/config/anyBins` gates load time in OpenClaw; for example, `story-cover` gates visibility via `GPT_IMAGE_API_KEY`.
- `story-setup target_cli=openclaw` deploys only project `skills/` and `references/openclaw/AGENTS.md.tmpl`; it does not deploy OpenClaw agents/hooks/plugin.
- OpenClaw snapshots eligible skills at session start; after changes, start a new session or wait for the skills watcher to refresh.

### OpenClaw check steps

```bash
bash scripts/check-openclaw-skills.sh
OPENCLAW_REAL_CHECK=1 bash scripts/check-openclaw-skills.sh  # optional when openclaw is installed locally
```

`OPENCLAW_REAL_CHECK=1` creates an isolated agent with a temporary profile and workspace, confirming the OpenClaw CLI discovers all 14 story skills from workspace `skills/`; the script cleans up the temporary profile afterward.

### OpenClaw known boundaries

- **agents deferred**: OpenClaw's agent/session model differs from Claude/Codex project agent files; no OpenClaw Gateway agents are generated for now. Skills involving agent collaboration must fall back to solo/direct.
- **hooks deferred**: pre-write outline guard, commit reminders and session-start/compact injection are not migrated to OpenClaw hooks/plugins; under OpenClaw they remain soft constraints inside skill flows.
- **package deferred**: OpenClaw recognizes workspace/personal/managed skill roots; no native OpenClaw plugin package is published at this stage.

## Google Antigravity adapter maintenance

Antigravity 2.0 and the `agy` CLI share `.agents/` workspace customization, but smoke-test both before release. All support is deployed by `story-setup` into the writing project; the deployer never writes `~/.gemini/`:

- 14 skills materialize into real `.agents/skills/{name}/` directories. `deploy-antigravity-skills.js` replaces only known names and preserves user skills; existing symlinks are fail-closed by default and migrate only with explicit user consent, never writing through the link into the target directory.
- 7 custom subagents are generated at deploy time from Claude Markdown sources into `.agents/agents/agent-name/agent.md` (`agent-name` replaced with the actual name). Tool names must come from the official list; invocation uses `invoke_subagent` with the same `TypeName`; the generator replaces only the 7 known definitions and preserves other user agents.
- The Always-On Rule is fixed at `.agents/rules/oh-story.md` and must be under 12,000 characters. It handles skill routing and re-reading `tracking/context.md` after compaction; do not assume Antigravity has Claude's PreCompact/PostCompact.
- `.agents/hooks.json` is a top-level named-group mapping. The merger replaces only the `oh-story` group and preserves all user groups. It currently registers `PreToolUse`, `PostToolUse`, `PreInvocation` and `Stop`: PreToolUse must output `decision`, PostToolUse must output exactly `{}`; post-write findings are stored in this session's `artifactDirectoryPath` and injected at the next PreInvocation; Stop forces at most one continue only when deterministic hard-defect findings exist (`<200B`, truncation, refusal, placeholders, engineering-term leaks, adjacent repetition), while style-only or toxic phrasing notes do not trigger a rerun.
- `.agents/hooks/` manages only `story_antigravity_hook.js` and the shared `story_hook_core.js`; the latter is copied from the single source `references/templates/hooks/story_hook_core.js` at deploy time and copies must not be hand-edited. Hooks depend on Node in PATH.

Check steps:

```bash
bash scripts/check-antigravity-adapter.sh
python3 scripts/test-antigravity-skills-deploy.py
python3 scripts/test-antigravity-hook-merge.py
node scripts/test-antigravity-hooks.mjs
```

If Antigravity 2.0 / `agy` is installed locally, run `story-setup` once in a temporary writing project, start a new conversation, verify discovery with `/skills`, `/agents` and `/hooks`, and test both the IDE and interactive CLI. Print mode `agy -p` must be passed `--add-dir "$PWD"`: on agy 1.2.10, passing it loads workspace `.agents/` (14 skills, 7 agents and hooks), while omitting it loads nothing and may write ordinary model output into `~/.gemini/antigravity-cli/scratch/`. After testing, check and clean up stray scratch output. Automation does not read or write user global customization and does not replace this hands-on step.

## ZCode adapter maintenance

ZCode uses two entry points: a native plugin and `story-setup` workspace deployment:

- `.zcode-plugin/plugin.json` and the root `marketplace.json` expose 14 skills, 14 commands, 7 plugin roles and ZCode hooks as a single `oh-story-english` bundle with the same name and version; the catalog's own name stays `oh-story-english-zcode`, and the entry's plugin version must sync with `skills/story/VERSION`.
- `skills/story-setup/references/zcode/` holds workspace deployment templates: `AGENTS.md.tmpl`, commands, generated plugin agents, `config.json.patch` and a zero-dependency Node hook runner.
- ZCode 3.3.4 supports only `SessionStart`, `UserPromptSubmit`, `PreToolUse`, `PermissionRequest`, `PostToolUse`, `PostToolUseFailure` and `Stop`. Do not copy Claude's `PreCompact`, `PostCompact`, `SessionEnd`, `SubagentStop` or `Notification`.
- Empty hook stdout means allow; any non-empty stdout must satisfy the strict JSON schema. Diagnostics go to stderr only; exceptions fail open; prefer `process` + `node`, and do not introduce shell/Python launcher cross-platform branches.
- ZCode currently supports plugin subagents; `.zcode-plugin/plugin.json`'s `agents` points to `references/zcode/agents/`. Generate and commit them from Claude sources with `python3 scripts/generate-zcode-agents.py`; check scripts verify generation consistency and permission regressions. The model inherits the current session; tool allowlists and disallowed tools are preserved, and `injectAgentsMd: false` is set explicitly (ZCode 3.7.1+ injects workspace `AGENTS.md` into subagents by default; turning it off avoids injecting main-session routing control into subagents); Claude inline hooks are not copied, and deconstruction role path scopes remain prompt constraints, not claimed as hard isolation. For security, ZCode 3.7+ ignores project-level `.zcode/config.json` `hooks` wholesale (`config_project_hooks_ignored`); runtime pre-write guards and post-write checks require enabling the `oh-story-english` plugin or user-level `~/.zcode/cli/config.json`. Official references: [Plugin](https://zcode.z.ai/en/docs/plugin), [Subagents](https://zcode.z.ai/en/docs/subagents), [Hooks](https://zcode.z.ai/en/docs/hooks).
- Do not generate `.zcode/agents/` / `.zcode/rules/` or write to the user's home directory. A skills-only install does not register plugin roles; prompt the user to enable/update the plugin instead of hardcoding solo or repeatedly deploying into the project.

### ZCode check steps

```bash
python3 scripts/generate-zcode-agents.py --check
bash scripts/check-zcode-adapter.sh
node --test scripts/test-zcode-hooks.mjs
node --test scripts/test-story-hook-core.mjs
```

To update the lightweight deterministic prose guard, edit only the single source `skills/story-setup/references/templates/hooks/story_hook_core.js` (shared at deploy time and direct run by Claude, OpenCode, Codex, Antigravity and ZCode), and make sure every host's hook tests pass.

## Reasonix adapter maintenance

Reasonix (DeepSeek-Reasonix CLI) currently supports skills + a native plugin manifest (Manifest v2) + skills-only project-level `story-setup` deployment; hooks and custom agents are left for later phases (skills that involve specialist agents use solo/direct fallback):

- The root `reasonix-plugin.json` is a Manifest v2 plugin manifest (must declare `"apiVersion": "reasonix.io/plugin/v2"`); `version` must sync with `skills/story/VERSION` (guarded by both `check-plugin-packaging.py` and `check-reasonix-adapter.sh`).
- Reasonix natively scans project skill roots (`.agents/skills` etc., a symlink to `skills/`, shared with Codex) and discovers all 14 skills.
- `story-setup` with `target_cli=reasonix` performs a skills-only deployment: copies 14 skills into project `skills/` and writes `references/reasonix/AGENTS.md.tmpl`, without hooks/agents (isomorphic to OpenClaw / generic, guarded by `check-story-setup-deployment.sh`). Sync that guard when changing Reasonix deployment paths or templates.
- `cli-compat.yml` installs `reasonix@latest` and runs `REASONIX_REAL_CHECK=1 bash scripts/check-reasonix-adapter.sh` in an isolated `REASONIX_HOME`, verifying `reasonix plugin install`, `reasonix plugin doctor oh-story-english-english` and `reasonix doctor capabilities --json`.

### Reasonix check steps

```bash
bash scripts/check-reasonix-adapter.sh
REASONIX_REAL_CHECK=1 bash scripts/check-reasonix-adapter.sh  # optional when reasonix is installed locally
```

## Codex adapter maintenance

This project supports Codex CLI (repo skills discovery + `$story-setup` project deployment):

- repo-local skills: `.agents/skills` is a relative symlink to `skills/` (`../skills`, the agentskills.io standard path). Codex scans it to discover skills; do not copy a second set. It must be a valid relative symlink (`check-codex-adapter.sh` guards target=`../skills`; an invalid/absolute symlink breaks discovery, see openai/codex#11314); Windows needs git `core.symlinks=true`. OpenClaw natively scans workspace `skills/` and does not rely on it.
- project deployment hooks: `skills/story-setup/references/codex/hooks/hooks.json` is deployed into writing projects by `$story-setup`. Both POSIX `command` and Windows `commandWindows` search upward from the current directory for `.codex/hooks/run-story-hook.*`, without depending on the git repository; once found, the shared launcher handles event allowlists, Node.js 18+ detection, `CODEX_PROJECT_DIR` injection and `story_codex_hook.js` (reusing shared `story_hook_core.js`) dispatch.
- Windows hooks: Codex starts `commandWindows` via `%COMSPEC% /C` (cmd.exe). The registered commands use PowerShell to locate upward and then call `run-story-hook.cmd`, so nested working directories behave like POSIX instead of requiring the project root. After changing the event list or launcher, rerun the adapter check; do not copy detection logic by hand across the six entries.
- custom agents: `.codex/agents/*.toml` is generated at deploy time from `references/templates/agents/*.md` by `skills/story-setup/scripts/generate-codex-agents.mjs`; no static `.toml` copies are committed.

### Codex check steps

```bash
bash scripts/check-codex-adapter.sh
node --test scripts/test-codex-hooks.mjs
```

### Key Codex compatibility issues

- **hook trust**: the Codex project `.codex/` config layer must be trusted, and non-managed command hooks also need review/trust in `/hooks` before they run. Until trusted, Codex silently skips these hooks (including the pre-write outline guard) without error; `codex exec` in automation can add `--dangerously-bypass-hook-trust`.
- **hook JSON contract**: plain stdout from `PreToolUse`, `PreCompact` and `PostCompact` is ignored; output JSON instead, e.g. `hookSpecificOutput.permissionDecision = "deny"` or `hookSpecificOutput.additionalContext`.
- **PreToolUse is not complete interception**: Codex's official docs note that current shell/edit interception is not a complete security boundary; story hooks are only writing-workflow guardrails, not a replacement for version control and human review.
- **agent file format**: Codex custom agents are `.codex/agents/{name}.toml` and require `name`, `description` and `developer_instructions`; read-only agents use `sandbox_mode = "read-only"`.
- **custom-agent runtime registration**: after `$story-setup` writes `.codex/agents/*.toml`, trust the project `.codex/` config layer and start a new Codex session. If the runtime still returns `unknown agent_type` (reproducible with a local `codex exec 0.141.0` temporary project smoke test), skills must fall back to solo/direct and report the fallback; the automation hard threshold is TOML schema and file deployment checks.
