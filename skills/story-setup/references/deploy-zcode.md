# ZCode deployment

When `target_cli` includes `zcode`, read this file in full from SKILL.md Phase 2 and execute it in order. Path checks, idempotent reruns, leftover cleanup, the deployment sentinel, template placeholders, project instruction merging and reporting follow the shared rules in SKILL.md. `references/zcode/` provides AGENTS, 14 commands, plugin roles, a workspace config patch and a strict JSON hook runner.

## Deployment manifest (mechanically checkable)

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `skills/story-setup/references/zcode/AGENTS.md.tmpl` | `AGENTS.md` | user+managed | managed block merge | contains ZCode `$story-*` routing and capability-based fallback |
| `skills/story-setup/references/zcode/agents/*.md` | plugin manifest `agents` registration (not copied to workspace) | plugin managed | plugin update | 7 role-specialized definitions of the same names are registered; files alone do not prove callability |
| repository `skills/{browser-cdp,story*}/` | `.zcode/skills/{browser-cdp,story*}/` | story-setup managed for known skill names | replace known skill dirs only | 14 `SKILL.md` files exist and satisfy ZCode frontmatter limits |
| `skills/story-setup/references/zcode/commands/` | `.zcode/commands/` | story-setup managed for known command names | replace known command files only | 14 commands have valid names/frontmatter |
| `skills/story-setup/references/zcode/hooks/story_zcode_hook.js` | `.zcode/hooks/story_zcode_hook.js` | story-setup managed | replace | Node syntax valid; hook contract tests pass |
| `skills/story-setup/references/templates/hooks/story_hook_core.js` | `.zcode/hooks/story_hook_core.js` | story-setup managed | replace | Node syntax valid; hook contract tests pass |
| `skills/story-setup/references/zcode/config.json.patch` | merge into `.zcode/config.json` | user+managed | merge by event+matcher+process args | JSON valid; validate against step 4's mutually exclusive hooks branches below -- when the oh-story plugin is not installed, `hooks.enabled=true` and only supported events; when the plugin is installed, confirm `.zcode/config.json` contains no (or has removed) these oh-story hook registrations |

## Agent boundary

**ZCode supports subagents and plugin roles**: the oh-story plugin registers seven role-specialized definitions through the manifest's `agents`; use the current runtime's `Agent` tool, with parameters per its schema. Do not create `.zcode/agents/` or modify the user home: official user-level definitions and plugin registration are not workspace directory discovery. A standalone Skills install does not automatically register plugin roles; when a role is missing, tell the user to enable/update the oh-story plugin, and fall back to solo/direct only if it is still unavailable. References: [Plugin](https://zcode.z.ai/en/docs/plugin), [Subagents](https://zcode.z.ai/en/docs/subagents).

## ZCode deployment algorithm

Project deployment covers skills, commands, AGENTS.md and hooks; it does not deploy `.zcode/agents` or `.zcode/rules`; plugin roles are registered as the plugin is installed/updated.

1. Copy the repository's current 14 directories containing `SKILL.md` under `skills/` to `.zcode/skills/{skill-name}/`; replace only these known directories (before replacing, clean files removed from the source inside each known skill directory per SKILL.md), and preserve the user's other skills. ZCode uses only the current canonical `.zcode/skills/` prefix to find agent references and does not traverse legacy candidate paths at runtime.
2. Copy `references/zcode/commands/*.md` to `.zcode/commands/`; replace only the 14 commands of the same names and preserve the user's other commands.
3. Copy `references/zcode/hooks/story_zcode_hook.js` and `references/templates/hooks/story_hook_core.js` to `.zcode/hooks/`.
4. Read `references/zcode/config.json.patch` and the existing `.zcode/config.json` (if only a root `zcode.json` exists, still create `.zcode/config.json` to hold oh-story project hooks, without rewriting the root file):
   - Preserve all unknown user fields, MCP, plugins, and skills/commands disable overrides;
   - **Mutually exclusive hooks (avoid double firing)**: if this project runs through an installed oh-story plugin (`.zcode-plugin/plugin.json`'s `hooks.json` already globally registers SessionStart/PreToolUse/PostToolUse), first remove these known oh-story hook registrations from `.zcode/config.json` while keeping user hooks, then **skip** the `config.json.patch` hooks merge below to avoid firing the same event twice. Merge hooks only when the plugin is not installed (direct clone / manual import of references). When unsure, use "whether ZCode already registers this hook set through the plugin" as the rule; skills/commands/hook files/AGENTS and non-hook config fields deploy normally on both paths.
   - Merge hooks (only when the plugin is not installed): set `hooks.enabled: true`; keep the user's larger `timeoutMs` when present, otherwise use the template value; append to `hooks.events`' SessionStart, PreToolUse, PostToolUse deduplicating by `event + matcher + process command + args`; do not copy PreCompact, PostCompact, SessionEnd, SubagentStop or Notification, which ZCode does not support. Note: ZCode 3.7+ ignores project-level `.zcode/config.json` `hooks` (`config_project_hooks_ignored`), so the plugin must be installed or `hooks` merged into user-level `~/.zcode/cli/config.json` to run at runtime.
5. Write `references/zcode/AGENTS.md.tmpl` into the root `AGENTS.md` according to SKILL.md "Project instruction merging" (`--host zcode`).
6. Write `zcode` or the multi-host combination into `target_cli` of `.story-deployed`, and `.zcode/skills/story-setup/references/agent-references` into `references_dir`. Do not create Claude's `.claude/.agents-pending-restart`.
7. Check the current plugin's registered roles and report honestly: when available, dispatch by role name; when a role is missing, tell the user to enable/update the plugin and open a new session, without redeploying the workspace as a substitute. Hooks require `node` on PATH.

Plugin installation does not go through this algorithm: `.zcode-plugin/plugin.json` exposes skills/commands/hooks and the seven roles. Plugin skills have lower priority than workspace `.zcode/skills`; after upgrading, run story-setup from the **updated plugin copy** to overwrite the old project snapshot and the AGENTS managed block; when the old setup shadows the plugin, follow the [upgrade guide](../UPGRADING.md) to move it out as a backup and redeploy. **Hooks can only be registered once**: when the plugin is present, the manifest is the registration source; remove the same workspace registrations in step 4.

## Validation

- Check that the root `AGENTS.md` contains ZCode `$story-*` routing, the outline guard and capability-based fallback, without hard-coded solo instructions
- When the plugin is present, check the actual registration of the seven role-specialized definitions; with standalone skills only, missing roles are allowed and must be reported explicitly. Role materials are read from workspace `.zcode/skills/story-setup/references/agent-references/`; do not create project agent directories or user-level definitions
- Check the 14 skills under `.zcode/skills/` and the 14 commands under `.zcode/commands/`, validating frontmatter and naming
- Check that `.zcode/hooks/story_zcode_hook.js` and `.zcode/hooks/story_hook_core.js` exist and pass `node --check`
- Validate `.zcode/config.json` JSON and step 4's mutually exclusive branches: when the plugin is absent, enabled, events and process paths match the template; when the plugin is present, none of these workspace registrations remain and user hooks are preserved. Do not merge the template hooks back just to pass validation
- Check that `.zcode/skills/story-setup/references/agent-references/` is complete and all reference paths resolve
- Verify with fixtures that SessionStart, PreToolUse deny/allow and PostToolUse behave: stdout is empty when there are no findings and matches strict ZCode JSON when there is output

## Installation report must mention

State the actual role registration: when available, full/lean dispatch by required role; fall back only when a role or tool is missing; when the plugin is not installed, tell the user to enable the plugin (or merge `hooks` into `~/.zcode/cli/config.json`) to enable runtime hooks and the 7 roles; hooks depend on `node` on PATH. After deployment, open a new session to refresh project materials; plugin roles inherit the main session model and set `injectAgentsMd: false`, Claude's per-role inline hooks are not ported, and the extraction assistant's single-file write scope is constrained by the role body, not promised as hard path isolation.
