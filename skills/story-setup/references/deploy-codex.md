# Codex deployment

When `target_cli` includes `codex`, read this file in full from SKILL.md Phase 2 and execute it in order. Path checks, idempotent reruns, leftover cleanup, the deployment sentinel, template placeholders, project instruction merging and reporting follow the shared rules in SKILL.md.

## Deployment manifest (mechanically checkable)

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `skills/story-setup/references/codex/AGENTS.md.tmpl` | `AGENTS.md` | user+managed | managed block merge | contains Codex story skill routing sections |
| `skills/story-setup/scripts/generate-codex-agents.mjs` + `references/templates/agents/` | `.codex/agents/` | story-setup managed | generate then replace | 7 TOML agent files parse and contain `name`/`description`/`developer_instructions` |
| `skills/story-setup/references/codex/hooks/hooks.json` | `.codex/hooks.json` | user+managed | replace managed registrations by stable hook identity | hook JSON valid; all stale direct/launcher registrations removed, current 6 registrations present exactly once |
| `skills/story-setup/references/codex/hooks/{story_codex_hook.js,run-story-hook.sh,run-story-hook.cmd}` + `references/templates/hooks/story_hook_core.js` | `.codex/hooks/` same filenames | story-setup managed | replace (upgrade deletes retired `story_codex_hook.py`) | adapter, shared core and launchers all present and retired `story_codex_hook.py` absent; shared core comes from `templates/hooks/story_hook_core.js` |
| `skills/story-setup/scripts/merge-hooks.js` | executed at deployment time, not copied to the project | story-setup helper | execute (`--host codex`) | replaces known managed registrations, preserves user hooks and unknown top-level fields, idempotent result |
| `skills/story-setup/references/agent-references/` | `.codex/skills/story-setup/references/agent-references/` | story-setup managed | recursive replace (`--prune-orphans`) | all refs resolve |

## Deploy Codex agents

- Claude Code Markdown is the source of truth for agent bodies. Run `node "{story-setup skill dir}/scripts/generate-codex-agents.mjs" --source "{story-setup skill dir}/references/templates/agents" --dest "{project}/.codex/agents"` to deterministically generate 7 `.toml` files at deployment time (validate all first, publish atomically, keep the user's non-`.toml` files)
- Validate that every TOML parses and contains the required Codex fields: `name`, `description`, `developer_instructions`
- Read-only agents (`consistency-checker`, `story-explorer`) must keep `sandbox_mode = "read-only"`; `chapter-extractor` writes batch input files and does not get a read-only sandbox
- **Trust plus a new Codex session are required after deployment** (report wording and fallback rules below under "Installation report must mention"); hooks are skipped outright by Codex until trusted in `/hooks` (no error and no prompt), including the outline guard before prose writes; if the runtime returns `unknown agent_type`, the caller must fall back to solo/direct and report the fallback.
- First run `copy-path-safety.js --prune-orphans` to remove retired files and empty subdirectories, then recursively copy `skills/story-setup/references/agent-references/` (including subdirectories) to `.codex/skills/story-setup/references/agent-references/`; use only `.codex/skills/` and do not traverse legacy paths.

## Codex hooks.json merge algorithm

Codex project hooks deploy to `.codex/hooks.json`; runtime scripts deploy from `references/codex/hooks/` (`story_codex_hook.js`, `run-story-hook.sh`, `run-story-hook.cmd`) and `references/templates/hooks/story_hook_core.js` to `.codex/hooks/` (if a retired `.codex/hooks/story_codex_hook.py` remains on upgrade, delete it and record it in the report). The JSON only locates the project root and forwards events; the platform launcher handles Node.js runtime detection in one place.

1. Locate the current story-setup skill directory, read `references/codex/hooks/hooks.json` as the single current template, and read the project's `.codex/hooks.json` (treat as an empty object when missing).
2. Confirm `node` (Node.js 18+) is on PATH; if unavailable, stop and do not hand-write or simplify the JSON merge.
3. Run `node "{story-setup skill dir}/scripts/merge-hooks.js" --host codex --existing "{project}/.codex/hooks.json" --template "{story-setup skill dir}/references/codex/hooks/hooks.json" --output "{project}/.codex/hooks.json"`. The helper recognizes three managed identities -- the old direct `story_codex_hook.py`, the current `run-story-hook.sh` and `run-story-hook.cmd` -- removes all known managed registrations first, and then appends the current template.
4. Preserve the user's existing non-story-setup hooks, matcher blocks and unknown top-level fields. Repeated runs must be idempotent; do not deduplicate by appending raw `command` strings, or the v17 direct command and the v18 launcher will register twice.
5. After writing, parse the JSON to verify: 0 commands invoking the old direct `story_codex_hook.py`, each of the 6 current template registrations present exactly once, and user hooks and unknown top-level fields still intact. Then tell the user: the project `.codex/` layer must be trusted by Codex, and non-managed command hooks must be reviewed/trusted in `/hooks` before they run; on Windows the path goes through `commandWindows`, and the launcher locates the project `.codex/hooks/` by walking up from the current directory, matching POSIX path nested-directory behavior.

## AGENTS.md and the deployment sentinel

- Write `references/codex/AGENTS.md.tmpl` into the root `AGENTS.md` according to SKILL.md "Project instruction merging" (`--host codex`).
- Write `codex` or the multi-host combination into `target_cli` of `.story-deployed`, and `.codex/skills/story-setup/references/agent-references` into `references_dir`.

## Validation

- Check that `AGENTS.md` contains Codex story skill routing sections
- Check that the 7 `.toml` agent definition files under `.codex/agents/` exist and parse
- Check that `.codex/hooks.json` exists and is valid JSON, Unix `command` starts only through `run-story-hook.sh`, Windows `commandWindows` starts only through `run-story-hook.cmd`, and no registration invokes `story_codex_hook.py` directly
- Check that `.codex/hooks/story_codex_hook.js`, `story_hook_core.js`, `run-story-hook.sh` and `run-story-hook.cmd` exist and pass `node --check`, no retired `.codex/hooks/story_codex_hook.py` remains on disk, and the POSIX/Windows launchers can locate the project root from a nested cwd
- Walk `.codex/skills/story-setup/references/agent-references/` by relative source paths, including subdirectories, and confirm retired files removed from the source were cleaned up per SKILL.md

## Installation report must mention

Codex needs the project `.codex/` configuration layer trusted, and non-managed hooks reviewed/trusted in `/hooks` -- **before that trust is granted, Codex skips these hooks outright, so the outline guard before prose writes does not take effect and no error is raised**; automated `codex exec` runs may add `--dangerously-bypass-hook-trust`; after deployment open a new Codex session so custom agents take effect; if the current runtime still returns `unknown agent_type`, fall back to solo/direct per each skill's fallback rules.
