# Generic Web AI / other agent deployment

When `target_cli` includes `generic`, read this file in full from SKILL.md Phase 2 and execute it in order. Path checks, idempotent reruns, leftover cleanup, the deployment sentinel, template placeholders, project instruction merging and reporting follow the shared rules in SKILL.md.

## Deployment manifest (mechanically checkable)

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `skills/story-setup/references/generic/AGENTS.md.tmpl` | `AGENTS.md` | user+managed | managed block merge | contains generic story skill routing sections |
| repository `skills/{browser-cdp,story*}/` | `skills/{browser-cdp,story*}/` | story-setup managed for known skill names | replace known skill dirs only | 14 `SKILL.md` files exist; OpenClaw-compatible frontmatter |
| repository `skills/story-setup/references/agent-references/` | lands with the full skill copy in the previous row; this row is a no-op | story-setup managed | do not copy separately | every reference resolves |

## Generic Web AI / other agent deployment algorithm

The generic path serves NarraFork, Web AI and custom agents that can read project files; it deploys only `AGENTS.md` and the project-local `skills/`. No native hooks or agents are deployed; checks run as soft constraints inside the skills, and role delegation uses solo/direct fallback.

1. Copy every story skill directory under the repository's current `skills/` that contains a `SKILL.md` (14 in total: `browser-cdp` and `story*`) to the target project's `skills/{skill-name}/`; replace only these known story-setup-managed skill directories (when `status: safe`, first clean files removed from the source inside each known directory per SKILL.md), and preserve the user's other directories. Each project copy is a full skill copy; agent references use only the current canonical `skills/` prefix.
2. Write `skills/story-setup/references/generic/AGENTS.md.tmpl` into the project `AGENTS.md` according to SKILL.md "Project instruction merging" (`--host generic`).
3. Write `generic` or the multi-host combination into `target_cli` of `.story-deployed`; for generic, write `skills/story-setup/references/agent-references` into `references_dir`.
4. See "Installation report must mention" below for report items.

## Validation

- Check that `AGENTS.md` contains generic story skill routing sections
- Check that all 14 story skill directories exist under `skills/` and each `SKILL.md` is readable
- Walk `skills/story-setup/references/agent-references/` by relative source paths, including subdirectories

## Installation report must mention

generic deploys no platform-specific hooks or custom agents; hard gates such as the outline guard, commit reminders and session/compact injections, plus multi-agent collaboration, run as soft constraints inside the skills or through solo/direct fallback.
