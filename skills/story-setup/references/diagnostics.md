# Check the writing environment

Used for `story-setup check` or diagnostic requests such as "check my writing environment" or "why is an agent unavailable". Only check and report: do not copy files, modify configuration, create the deployment sentinel, or run deployment, migration or commit commands. When the user has already asked for a fix, list findings first, then follow the original deployment flow in `story-setup/SKILL.md` and the matching host's `references/deploy-*.md`.

## 1. Determine the check target

Prefer a project root specified by the user; when unspecified, walk up from the current directory to the nearest `.story-deployed`. If none is found, report "no deployment marker found; cannot confirm deployment state", inspect existing files and runtime environment, and do not auto-initialize based on that. Do not scan unrelated projects.

Read the target hosts, versions and reference paths from `.story-deployed`. Check multiple target hosts separately; when fields are missing, unparseable or the target host is unknown, record the specific problem and do not guess a host and write it back. Compare `agents_version` with the current `story-setup/SKILL.md`; if the local package is older, update it first; do not redeploy a downgrade.

## 2. Reuse deployment validation

Use the "Deployment manifest" and "Validation" sections of each target host's `references/deploy-{target_cli}.md` as the basis (read only the files for the target hosts), plus the deployment sentinel check from `story-setup/SKILL.md` Phase 3, read each target file and run read-only checks item by item. Skill, agent and hook manifests all follow the deployment files.

- Distinguish the installed skill package from the project deployment copy: project paths for Claude Code, Codex and OpenCode mainly hold agents, hooks and references and do not need the full `SKILL.md` set there. Other hosts are checked per their own deployment manifest; skills-only hosts lacking native agents/hooks is expected behavior.
- Check references one by one against the source directory's relative file list, including subdirectories; checking only that a directory is non-empty or has the same file count does not prove completeness. When the source package is unavailable or source and target are the same copy, state that completeness cannot be verified independently and do not count it as passed.
- Check hook configuration registrations and script dependencies, not just file existence; use the syntax, parsing and registration checks in each deployment file's "Validation", and do not proactively run hooks that may write to the project.
- File existence only proves deployment files are in place. Whether the current session loaded custom agents or whether hooks are trusted depends on the host's actually exposed capabilities and visible state; mark "not verified" when it cannot be confirmed, do not claim callability merely from file existence, and do not start a writing task for the checkup.

## 3. Runtime environment and tracking

Run `node --version` to confirm Node.js 18+ (required by core skills); Python 3 is optional (only for the long-form analysis relationship-diagram PNG; probe in the order `python3` -> `python` -> `py`). Not executable does not count as passed; explain the impact of what is missing, and do not install dependencies, call models or check network authentication automatically.

If this check involves a long-form project, determine the book root from the user-specified book, `.active-book` or an existing `tracking/`; support both the current-directory-is-book-root layout and the `novels/{Book}/` layout. Skip tracking checks when there is no long-form project, without warning about it.

Complete long-form tracking validation is owned by the installed long-form writing skill's own check entry point (this check does not cross skills to call another skill's scripts, write a simplified validator, or run initialization/commit repairs). In check-only mode, only confirm read-only that `tracking/_tracking-state.json` and `tracking/context.md` exist and are non-empty; if missing, structurally abnormal or in need of deep consistency checks, record them as items to verify in the report and tell the author to run the long-form tracking check inside the matching long-form project (migration follows `UPGRADING.md`).

## 4. Report and follow-up

The reader is an author who does not program. Write two paragraphs first in writing terms: "What works now" (the normally usable writing capabilities, summarized in one sentence) and "What you need to do" (actionable items one by one, such as "open a new session", "in Codex open /hooks and trust it"; if none, write "No action needed"); these two paragraphs must not mention script names, field names, state names or file paths. Then summarize technical details under "Issues found" and "Not verified", giving target host or book, file path/command result, concrete impact and next step for each item; merge normal results into an overview, and do not present expected limitations of skills-only hosts as an installation failure. State in the conclusion which capabilities were actually verified this time.

When deployment files need updating, recommend rerunning `story-setup`; when the source package itself is missing or older than the project, update the source package first and then deploy; when the current session has not loaded capabilities, tell the user to open a new session or complete that CLI's trust steps. A check-only request ends here; do not run fixes on your own just to clear warnings.
