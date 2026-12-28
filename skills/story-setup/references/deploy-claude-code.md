# Claude Code deployment

When `target_cli` includes `claude-code`, read this file in full from SKILL.md Phase 2 and execute it in order. Path checks, idempotent reruns, leftover cleanup, the deployment sentinel, template placeholders and reporting follow the shared rules in SKILL.md.

## Deployment manifest (mechanically checkable)

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `skills/story-setup/references/templates/CLAUDE.md.tmpl` | `CLAUDE.md` | user+managed | managed block merge | contains story skill routing sections |
| `skills/story-setup/references/templates/hooks/` | `.claude/hooks/` | story-setup managed | recursive replace | `run-story-hook.sh`, `story_hook_cli.js`, `story_hook_core.js` exist; `node --check` syntax valid; `story_hook_core.js` is the shared source of truth for all five hook-capable hosts |
| `skills/story-setup/references/templates/rules/*.md` | `.claude/rules/*.md` | story-setup managed | replace | every rule contains `paths` frontmatter |
| `skills/story-setup/references/templates/agents/*.md` | `.claude/agents/*.md` | story-setup managed | replace | 7 agent files exist |
| `skills/story-setup/references/agent-references/` | `.claude/skills/story-setup/references/agent-references/` | story-setup managed | recursive replace (`--prune-orphans`) | all `agent-references/` refs resolve |
| `skills/story-setup/references/templates/settings-hooks.json` | `.claude/settings.local.json` | user+managed | replace managed registrations by stable hook identity | hook JSON valid; old matcher registrations migrated, one copy of each current template command, user hooks preserved |
| `skills/story-setup/scripts/merge-hooks.js` | executed at deployment time, not copied to the project | story-setup helper | execute (`--host claude`) | replaces known story hook registrations, preserves user hooks and top-level fields, idempotent across reruns and v24->v25 migration |
| `skills/story-setup/scripts/copy-path-safety.js` | executed before each recursive copy step, not copied to project-specific directories | story-setup helper | execute | copy only when JSON reports `copy_allowed: true`; symlink to the same object is a no-op; stop when target is inside source |
| generated sentinel | `.story-deployed` | story-setup managed | replace | contains `agents_version`, `setup_skill_version`, `target_cli`, `resolver_strategy`, `references_dir` |

`references/templates/hooks/` contains: `run-story-hook.sh` (unified launcher that detects Node.js 18+ and routes 6 Claude hook events / 8 mount points) + `story_hook_core.js` (shared implementation of prose guards, outline guards, gap detection, continuity and commit detection, the same copy used by Codex/OpenCode/ZCode/Antigravity) + `story_hook_cli.js` (the unified Claude Code Node adapter plus `analysis-input-guard`). The prose fallback is limited to PostToolUse Write/Edit; Bash prose writes through `cat>`/`tee` etc. only run the pre-write guard on the Claude side.

## Deploy CLAUDE.md

Write the project root `CLAUDE.md` according to SKILL.md "Project instruction merging": `--host claude-code`, template `references/templates/CLAUDE.md.tmpl`.

## Deploy hooks

- **Before recursively copying the directory tree**: first use `copy-path-safety.js --prune-orphans` to clean retired scripts from older versions (the old 8 `.sh` files and `lib/`), then copy `skills/story-setup/references/templates/hooks/` to the user project's `.claude/hooks/`
- Set the executable permission on `.claude/hooks/run-story-hook.sh` (`chmod +x`)
- Hook runtime requires Node.js 18+ on PATH (when Node is missing, `session-start` prompts for an install and fails open)

## Deploy rules

- Read every `.md` file under `skills/story-setup/references/templates/rules/`
- Copy them to the user project's `.claude/rules/` directory

## Deploy agents

- Read every `.md` file under `skills/story-setup/references/templates/agents/`
- Copy them to the user project's `.claude/agents/` directory
- Agent files are story-setup managed and may be overwritten safely; overwrite only the 7 oh-story agents and keep the author's own agents in the directory
- The Claude Code Markdown here is the source of truth for agent bodies; agents for other hosts are converted from it
- **A new session is required after deployment**: agents are registered only at session startup; see "Installation report must mention" below for the report wording

### Deploy agent references

- First run `copy-path-safety.js --prune-orphans` to remove retired files and empty subdirectories, then recursively copy `skills/story-setup/references/agent-references/` (including subdirectories) to `.claude/skills/story-setup/references/agent-references/`
- Verify: every `story-setup/references/agent-references/<file>.md` referenced by agents/references exists in both source and target
- After deployment, agents read only this skill's `.claude/skills/story-setup/references/agent-references/`; cross-skill references and traversal of legacy paths are forbidden.

## Merge hook registrations into settings.local.json

First check whether `.claude/settings.local.json` exists: if so, read the existing configuration for merging; if not, the helper creates a new file.

1. Confirm `node` (Node.js 18+) is on PATH; if unavailable, stop and do not hand-write or simplify the merge.
2. Run `node "{story-setup skill dir}/scripts/merge-hooks.js" --host claude --existing "{project}/.claude/settings.local.json" --template "{story-setup skill dir}/references/templates/settings-hooks.json" --output "{project}/.claude/settings.local.json"`.
3. The helper removes all historical registrations of known story-setup hooks and then appends the current template, so matcher/timeout/if can evolve across versions while user hooks mixed into old blocks and unknown top-level fields are preserved verbatim. After writing, parse the JSON and verify one copy of each template command and the user configuration still present, then rerun the helper and compare file bytes to confirm idempotence.

## Deployment sentinel additions

- Write `references_dir` as `.claude/skills/story-setup/references/agent-references` (comma-join with other hosts for multi-host deployments).
- Also create the one-time marker file `.claude/.agents-pending-restart` (an empty file is fine). The `session-start` hook uses it at the next session start to confirm agents were registered with the new session and deletes the marker automatically -- used to confirm to the user that "restart took effect".

## Validation

1. Validate hook registrations:
   - Check that the hooks field in `.claude/settings.local.json` is correct (all routed through `run-story-hook.sh`; old standalone `.sh` registrations cleaned up)
   - Check that `.claude/hooks/run-story-hook.sh` exists and is executable
   - Check that `.claude/hooks/story_hook_cli.js` and `.claude/hooks/story_hook_core.js` exist and pass `node --check`
2. Validate rule paths:
   - Check that rule files under `.claude/rules/` exist and contain `paths` frontmatter
3. Validate agents:
   - Check that the 7 agent definition files under `.claude/agents/` exist
4. Validate the agent reference bundle:
   - Walk `.claude/skills/story-setup/references/agent-references/` by relative source paths, including subdirectories, and confirm retired files removed from the source were cleaned up per SKILL.md
   - Check that every `story-setup/references/agent-references/<file>.md` resolves to the deployed bundle

## Installation report must mention

- **Restart prompt (must be prominent, as the first item under "What you still need to do")**: this deployment wrote `.claude/agents/`, but these custom agents are registered by Claude Code as `subagent_type` only at **session startup**. **Please open a new Claude Code session before you start writing**; otherwise, in the current session, when `/story-review` or `/story-long-write` tries to spawn `story-architect`, `narrative-writer`, etc., it will get "subagent_type unavailable" and fall back to solo (single perspective, losing multi-agent collaboration). To check whether it took effect: run `/story-review` in the new session; if the report opener "How this review was run" lists multiple perspectives (full or lean review), registration succeeded; if it says "I reviewed it alone", the old session or unregistered state is still active.
- After restarting, you can use `/story-long-write` or `/story-short-write`
