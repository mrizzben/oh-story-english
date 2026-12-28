# Dashboard workspace and version updates

Read this file on demand when the user asks to start the workspace or check for toolkit updates.

## Dashboard workspace

When the user runs `/story dashboard` or explicitly asks to open the workspace or view project files, start the local Dashboard:

1. Use the **current working directory** by default; when the user gives a directory explicitly, use it after confirming the directory exists.
2. From the currently loaded `story` skill directory, locate `scripts/dashboard-server.mjs`. Do not hardcode repository paths, global skill paths, or the user's home directory.
3. After confirming `node` is available, run it as a long-lived process:

   ```bash
   node "<story-skill-dir>/scripts/dashboard-server.mjs" --root "<workspace>" --open
   ```

4. Wait for the output to show "Local URL" and return the full URL to the user. When the tool supports background processes/PTYs, keep the server running; failing to open the browser automatically is not an error, still return a clickable URL.
5. The Dashboard listens only on `127.0.0.1` by default. Do not add `--allow-network` on your own and do not expose the workspace to the LAN or public internet.

Workspace detection is performed by `dashboard-server.mjs`: it recognizes `deconstructions/{Book}/`; a long-form book containing `manuscript/` plus `outline/` or `tracking/` subdirectories; a short story containing `setting.md` with `section-outline.md` or `genre-and-outline.md`, and `draft.md`; symlinks and single-file directories are ignored. The browser can edit `.md`/`.txt`/`.json`/`.yaml`/`.yml`/`.toml`; save and delete verify the file content version first so external changes are not overwritten.

To stop the server, terminate the corresponding Node process. If the user only asks how to use it, do not start it for them; tell them to use `/story dashboard` (substituting host invocation syntax).

## Version update check

Run when the user asks "is there a new version", "check for updates", or "upgrade". **Report the version first; whether to install is the user's decision.**

1. **Current version**: read the `VERSION` file in the same directory as this skill; if missing, treat it as unknown. If this skill lives inside a writing project (e.g. `skills/`, `.agents/skills/`, `.zcode/skills/`), the version read is the project copy's version.
2. **Latest version**: prefer `gh release view --json tagName,name,url -R zenstory-ai/oh-story` and take `tagName`; without `gh`, use `curl -fsSL --max-time 5 https://api.github.com/repos/zenstory-ai/oh-story/releases/latest` and take `.tag_name` (via jq or grep). If unavailable, say "Could not fetch the latest version right now; check [Releases](https://github.com/zenstory-ai/oh-story/releases) manually" without reporting an error.
3. **Compare**: when the current version is known, strip the `v` prefix and compare semantic versions (major.minor.patch); when unknown, show only the latest stable release without judging whether it is newest. `gh release` defaults to the latest stable release and excludes pre-releases.
4. **Report**:
   - Up to date → "You are on the latest version vX.Y.Z".
   - Newer version available or current version unknown → show the known version along with [Releases](https://github.com/zenstory-ai/oh-story/releases) / [CHANGELOG](https://github.com/zenstory-ai/oh-story/blob/main/CHANGELOG.md), include release highlights when notes exist, then ask "Update now?" using the host's question mechanism. If the user declines, change nothing and say they can come back anytime.
5. **Update** (after the user agrees): determine the installation method from this skill directory's location:
   - Plugin directory (path contains `plugins/`): Claude Code runs `claude plugin marketplace update oh-story-english-skills` then `claude plugin update oh-story-english@oh-story-english-skills`; changes take effect after a restart. ZCode refreshes the marketplace in Plugin Management then updates `oh-story`.
   - `npx skills` install (global or current directory): rerun `npx skills add zenstory-ai/oh-story -y -g` (drop `-g` for a current-directory install).
   - Other installation methods (e.g. ClawHub): reinstall the latest version the original way.
   - Project copy: update the installed package as above first, then run `/story-setup` at the project root with the new package to sync the copy; for OpenClaw, Reasonix, and generic file mode, manually overwrite the 14 skill directories under the project's `skills/` with the new package.

After updating, remind the author: rerun `/story-setup` at the project root of a deployed project to sync hooks, agents, and references, then **open a new session** so the writing assistant reloads.
