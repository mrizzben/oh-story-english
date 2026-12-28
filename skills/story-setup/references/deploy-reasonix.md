# Reasonix deployment

When `target_cli` includes `reasonix`, read this file in full from SKILL.md Phase 2 and execute it in order. Path checks, idempotent reruns, leftover cleanup, the deployment sentinel, template placeholders, project instruction merging and reporting follow the shared rules in SKILL.md.

## Deployment manifest (mechanically checkable)

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `skills/story-setup/references/reasonix/AGENTS.md.tmpl` | `AGENTS.md` | user+managed | managed block merge | contains Reasonix story skill routing sections and solo/direct fallback |
| repository `skills/{browser-cdp,story*}/` | `skills/{browser-cdp,story*}/` | story-setup managed for known skill names | replace known skill dirs only | 14 `SKILL.md` files exist; OpenClaw-compatible frontmatter |
| repository `skills/story-setup/references/agent-references/` | lands with the full skill copy in the previous row; this row is a no-op | story-setup managed | do not copy separately | every reference resolves |

## Reasonix skills-only deployment algorithm

Reasonix (DeepSeek-Reasonix CLI) project deployment includes only skills and `AGENTS.md`, with no hooks or custom agents (the native plugin uses the root `reasonix-plugin.json` Manifest v2: `apiVersion: "reasonix.io/plugin/v2"`; hooks and subagents are left for later phases).

1. Copy every story skill directory under the repository's current `skills/` that contains a `SKILL.md` (14 in total: `browser-cdp` and `story*`) to the target project's `skills/{skill-name}/`; replace only these known story-setup-managed skill directories (when `status: safe`, first clean files removed from the source inside each known directory per SKILL.md), and preserve the user's other directories. Each project copy is a full skill copy; agent references use only the current canonical `skills/` prefix.
2. `.agents/skills` integration: if `target_cli` also includes `antigravity` (or `.agents/skills` is already a real directory maintained by Antigravity), **skip creating the symlink** -- the real directory materialized by Antigravity is discovered natively by Reasonix, and converting it back to a symlink would break Antigravity. Otherwise, on POSIX create the relative symlink `.agents/skills -> ../skills` at the project root; keep it if it is already a symlink to `skills/`, and if another regular directory occupies the path, do not overwrite it and note it in the installation report. On Windows without symlink support, skip it and use `reasonix-plugin.json` at the root of the installation source repository with `reasonix plugin install` instead.
3. Write `skills/story-setup/references/reasonix/AGENTS.md.tmpl` into the project `AGENTS.md` according to SKILL.md "Project instruction merging" (`--host reasonix`).
4. Write `reasonix` or the multi-host combination into `target_cli` of `.story-deployed`; for Reasonix, write `skills/story-setup/references/agent-references` into `references_dir`.
5. See "Installation report must mention" below for report items.

## Validation

- Check that `AGENTS.md` contains Reasonix story skill routing sections and the solo/direct fallback note
- Check that all 14 story skill directories exist under `skills/` and each `SKILL.md` is readable
- Check that project `.agents/skills` is a symlink to `skills/`, or (when coexisting with Antigravity) a real directory containing 14 valid skills; when no symlink was created on Windows, confirm `reasonix plugin install` can run from the installation source repository using its root `reasonix-plugin.json`
- Walk `skills/story-setup/references/agent-references/` by relative source paths, including subdirectories

## Installation report must mention

Reasonix is currently skills-only; no Reasonix hooks/custom agents are deployed, so the outline guard before prose writes, commit reminders and session/compact auto-injections run only as soft constraints inside the skills, and skills that involve role-specialized agents fall back to solo/direct. Use `reasonix doctor capabilities` to check skill discovery; if new skills do not appear after deployment, open a new Reasonix session or install through the native plugin from the root `reasonix-plugin.json` of the installation source repository.
