# OpenClaw deployment

When `target_cli` includes `openclaw`, read this file in full from SKILL.md Phase 2 and execute it in order. Path checks, idempotent reruns, leftover cleanup, the deployment sentinel, template placeholders, project instruction merging and reporting follow the shared rules in SKILL.md.

## Deployment manifest (mechanically checkable)

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `skills/story-setup/references/openclaw/AGENTS.md.tmpl` | `AGENTS.md` | user+managed | managed block merge | contains OpenClaw story skill routing sections |
| repository `skills/{browser-cdp,story*}/` | `skills/{browser-cdp,story*}/` | story-setup managed for known skill names | replace known skill dirs only | 14 `SKILL.md` files exist; OpenClaw-compatible frontmatter |
| repository `skills/story-setup/references/agent-references/` | lands with the full skill copy in the previous row; this row is a no-op | story-setup managed | do not copy separately | every reference resolves |

## Agent boundary

**The first OpenClaw release deploys no agents**: OpenClaw deploys only skills, so skills that involve agent collaboration must fall back to solo/direct per the existing fallback rules. Do not copy Claude/OpenCode agent frontmatter directly into OpenClaw agents.

## OpenClaw skills-only deployment algorithm

Deploy the project skills as follows:

1. Read every story skill directory under the repository's current `skills/` that contains a `SKILL.md` (14 in total: `browser-cdp` and `story*`).
2. Write them to the target project's `skills/{skill-name}/`, replacing only these known story-setup-managed skill directories (when `status: safe`, first clean files removed from the source inside each known directory per SKILL.md); preserve the user's other directories under `skills/`. Each project copy is a full skill copy; agent references use only the current canonical `skills/` prefix.
3. Every `SKILL.md` must satisfy the OpenClaw frontmatter constraint: `name` / `description` are single-line keys, and `metadata` is a single-line JSON object containing `metadata.openclaw`.
4. Write `skills/story-setup/references/openclaw/AGENTS.md.tmpl` into the project `AGENTS.md` according to SKILL.md "Project instruction merging" (`--host openclaw`).
5. Write `openclaw` or the multi-host combination into `target_cli` of `.story-deployed`; for OpenClaw, write `skills/story-setup/references/agent-references` into `references_dir`.
6. See "Installation report must mention" below for report items.

## Validation

- Check that `AGENTS.md` contains OpenClaw story skill routing sections
- Check that all 14 story skill directories exist under `skills/` and each `SKILL.md` contains a single-line `name`, single-line `description`, and single-line JSON `metadata.openclaw`
- Walk `skills/story-setup/references/agent-references/` by relative source paths, including subdirectories

## Installation report must mention

The first OpenClaw release is skills-only; no OpenClaw agents/hooks are deployed, so runtime hard gates are unavailable, and the outline guard before prose writes, commit reminders and session/compact auto-injections run only as soft constraints inside the skills; OpenClaw snapshots eligible skills at session start, so if commands/skills do not appear after deployment, open a new OpenClaw session or wait for the skills watcher to refresh.
