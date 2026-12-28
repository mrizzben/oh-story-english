---
name: story-setup
version: 1.3.19
description: "Deploy and check the oh-story writing toolkit infrastructure. Built-in adapters for Claude Code / OpenCode / Codex / Google Antigravity / ZCode / OpenClaw / Reasonix; Web AI and generic agents use the skills + AGENTS.md file mode. Triggers: /story-setup, $story-setup, \"set up a writing project\", \"help me get ready to write\", \"configure a writing project\", \"check the writing environment\"."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-setup: story writing toolkit infrastructure deployment

You deploy the oh-story writing toolkit into the user's project directory: adapted CLIs get dedicated hooks/agents/config, while NarraFork, Web AI, custom agents and similar hosts use the generic file mode.

**Preserve user configuration; update managed files according to the manifest and merge shared files through their managed blocks.**

Order for an author's first deployment: determine the current host -> confirm the project root -> deploy for each host -> verify -> tell the author what to do next. This file defines the shared procedure; each host's deployment manifest, algorithm, validation and reporting hints live in the matching Phase 2 file, **read only the file for the host targeted in this run**.

## Choose the mode

- When the argument is `check`, or the user only asks to check deployment, diagnose the environment or troubleshoot an unavailable agent: read [references/diagnostics.md](references/diagnostics.md) in full and follow its check-only flow; do not enter the deployment flow below.
- When the user asks to install, update or repair: run the deployment flow below. Any repair the user explicitly authorized after a check still follows the deployment and merge rules in this file and the host deployment file.

---

## Phase 1: Determine the host and project

**First check the reference directory**: relative to the directory containing this running `SKILL.md`, list the subdirectories under its sibling `references/` and verify that all 9 names exist **and are non-empty** -- `agent-references`, `templates`, `opencode`, `codex`, `antigravity`, `zcode`, `openclaw`, `reasonix`, `generic`; the sibling `references/deploy-*.md` files (8 host deployment files) and `scripts/agent-gen-utils.mjs`, `scripts/merge-hooks.js`, `scripts/generate-codex-agents.mjs`, `scripts/generate-opencode-assets.mjs`, `scripts/generate-antigravity-agents.mjs`, `scripts/deploy-antigravity-skills.js`, `scripts/merge-project-instructions.js` and `scripts/copy-path-safety.js` must also exist (host deployment, multi-host hook/instruction merging, Codex/OpenCode/Antigravity deployment-time generation, skill materialization and copy-safety checks depend on them). If anything is missing, the skill bundle is incomplete: **stop immediately and write no deployment files**; distinguish "missing directory", "empty directory" and "missing script or deployment file" in the report, and give the repair instruction: "The story-setup reference bundle is incomplete; missing {path}. Reinstall oh-story the way you installed it (for a CLI install, rerun `npx skills add zenstory-ai/oh-story -y -g`; for a marketplace / Plugin Management install, reinstall from the panel), then run /story-setup again."

> The test is "does it have `SKILL.md`": only look at `references/` next to this running `SKILL.md`. Project copies at `.claude/skills/story-setup/`, `.codex/skills/story-setup/` and OpenCode's `skills/story-setup/` contain only `references/agent-references/` and no `SKILL.md`, so they are never the running directory and must not be used for this check. The project copies for Antigravity / ZCode / OpenClaw / Reasonix / generic are full skill copies with their own `SKILL.md`; their 9 subdirectories are present, so check them normally.

1. Check whether the current directory is already deployed (`.story-deployed` exists)
   - `agents_version` missing, not an integer, or below `51` -> mark as needing update and continue the current deployment
   - `agents_version: 51` -> ask through the host's available question mechanism whether to redeploy; state that redeploying only refreshes project files from the **current local skill bundle**, and that getting a newer version of the skills themselves requires updating oh-story first (`npx skills add` or the marketplace) and then rerunning
   - `agents_version` above `51` -> the current story-setup is older than the project deployment; stop to avoid overwriting with a downgrade, tell the user to update oh-story first, and write no deployment files
   - Also read `target_cli`. **For an already-deployed project, the value in the sentinel is authoritative**: when non-empty (keep multi-host comma-separated combinations as-is), redeploy those hosts normally without asking the author again; step 4 still determines the current host: if one is detected that is not in the list (the author changed tools), ask through the host's available question mechanism, "This folder was set up for {deployed host names}; you are now using {current host name}. Install it alongside the others?" Options: "Install alongside (recommended)" / "Update existing only". If they pick the first, add it to `target_cli`; if no current host is detected, do not ask. Only when the field is missing or empty do you go through steps 4-6. When the user explicitly asks to add or remove target hosts, ask through the host's available question mechanism and edit the existing value; write the result back to the sentinel.
   - `target_cli` does not contain opencode, but the project has `.opencode/plugins/story-hooks.ts` or `.opencode/agents/` (OpenCode was blocked by the version gate during a multi-host deployment) -> ask through the host's available question mechanism whether to add OpenCode back; if yes, first pass the "Deployment prerequisites" version gate in [references/deploy-opencode.md](references/deploy-opencode.md), then write it back into `target_cli`
2. Check whether book directories exist (a directory containing a `tracking/` subdirectory, or a user-defined structure)
   - Yes -> identify as a long-form project and show current project information
   - No -> identify as a new project or a short-story project
3. Check whether the `.active-book` file exists: yes -> show the current active book; no -> skip
4. **Determine the current host (ask the author only if it cannot be determined)**. Check in order and use the first one that resolves:
   - Your own runtime: the system prompt, available tool names or skill invocation syntax already show you are running in Claude Code, Codex, OpenCode, Google Antigravity (including the `agy` CLI), ZCode, OpenClaw or Reasonix;
   - The install location of this running `SKILL.md` has a host-specific directory (such as `.claude/`, `.codex/`, `.zcode/`, `.gemini/`, `.openclaw/`, `.opencode/`);
   - If it cannot be determined (for example Web AI, a custom agent, or conflicting signals) -> use the project markers from step 5 only as candidates and let step 6 ask the author.
5. Look at which host markers exist in the project:
   - `.claude/` or `CLAUDE.md` -> `target_cli = claude-code`
   - `opencode.json`, `opencode.jsonc` or `.opencode/` -> `target_cli = opencode`
   - `.codex/`, `.codex/config.toml`, `.codex/agents/`, `.codex/hooks.json`, or the Codex section in `AGENTS.md` -> `target_cli = codex`
   - `.agents/hooks.json`, `.agents/agents/`, or the Antigravity marker in `AGENTS.md` -> `target_cli = antigravity`
   - `.zcode/`, `.zcode/config.json`, `zcode.json`, `.zcode/skills/`, `.zcode/commands/`, or the ZCode section in `AGENTS.md` -> `target_cli = zcode`
   - `openclaw.json`, `.openclaw/`, or the OpenClaw section in `AGENTS.md` (heading line contains `Story Writing Toolkit (OpenClaw)`) -> `target_cli = openclaw`
   - `.reasonix/`, `reasonix-plugin.json`, `REASONIX.md`, or the Reasonix section in `AGENTS.md` (heading line contains `Story Writing Toolkit (Reasonix)`) -> `target_cli = reasonix`
   - The generic section in `AGENTS.md` (heading line contains `Story Writing Toolkit (Generic Agent / Web AI)`) -> `target_cli = generic`
   - A `<!-- oh-story:{host} begin` managed block in `CLAUDE.md` / `AGENTS.md` -> `target_cli` includes that host

   > The last three categories only recognize each host's **mutually exclusive** markers: `metadata.openclaw` in `skills/*/SKILL.md` is not an OpenClaw signal (all 14 skills carry it, and the `skills/` deployed by the three skills-only paths looks identical); `.agents/skills/` is shared by Antigravity, Codex and Reasonix, so it is not a signal on its own.
6. Settle `target_cli`:
   - Step 4 determined the current host -> `target_cli` is that host. If the project also has markers for other hosts, ask once in plain language through the host's available question mechanism: "This folder was also set up with the writing toolkit for {other host names}. Update them together this time?" Options: "Install only {current host} (recommended)" / "Update together". If the author said at the start that they use multiple hosts, comply.
   - Not determinable, and project markers point to exactly one host -> ask through the host's available question mechanism, "It was installed for {host name} last time; is that still the one you want?" If yes, use it; if no, ask the next question.
   - Not determinable in any other case -> ask through the host's available question mechanism: "Which app are you talking to me in right now?" Use product names with one-line explanations: Claude Code (Anthropic's CLI / desktop), Codex (OpenAI's CLI), OpenCode, Google Antigravity (including the `agy` CLI), ZCode, OpenClaw, Reasonix (DeepSeek's CLI), Web AI or another tool (NarraFork, a custom agent, etc.), or several of them. When the question tool cannot hold that many options, put the ones appearing in project markers first and let the author type the rest under "Other".
   - Map the answer to `target_cli` as "Claude Code -> `claude-code`, Web AI or other tools -> `generic`, otherwise the lowercase product name"; multi-host values select from `claude-code,opencode,codex,antigravity,zcode,openclaw,reasonix,generic`.
7. **Confirm the project root (usually do not ask)**: the project root is the current working directory. Only when the current directory is the user's home directory, a disk root, a system directory, or the install/source directory of this skill bundle itself should you ask the author in plain language: "Which folder should the writing toolkit be installed in? Usually it is the folder holding your manuscripts." Otherwise deploy directly and record where it was installed in the "Deployment details" of the installation report.

## Phase 2: Deploy the infrastructure

Phase 2 is idempotent: copies, writes and per-host merges produce the same result when repeated. In managed directories, overwrite only oh-story's own 14 skills, 7 agents, hook and rule files, and preserve the author's own files in the same directories; never overwrite manuscripts, settings, outlines, tracking or `.active-book`. If a tool, permission or network problem interrupts the run, rerun from the start; do not perform separate cleanup of partial output. User-state files marked `create only if absent` in the manifests (see Owner class) are never overwritten.

**Source and target are relative to different roots**: `Source path` is relative to the directory containing the current `SKILL.md`; `Target path` is relative to the user project root. Before each recursive copy step, expand wildcards to concrete source/target paths and check them with the sibling `scripts/copy-path-safety.js` (`Path.resolve` / `realpath` follows symlinks; when both sides exist it compares file-system identity with `samefile`; a target inside the source directory is blocked as `target-descendant`; **string comparison alone is not a check**): when `status: same`, do nothing and do not copy; only `copy_allowed: true` may copy; any other abnormal status means stop and report. If you cannot run the script, perform exactly the same realpath, samefile and target-descendant checks through the file-system API; stop if you cannot confirm.

**Clean self-nested leftovers and retired files in exclusive directories before deployment**:
- Self-nested leftovers: under `{.claude,.codex,.zcode}/skills/story-setup/references/agent-references/` and the project root `skills/story-setup/references/agent-references/`, if there is an extra `agent-references/` layer, and `skills/story-setup/skills/`, delete the whole segment and record it in the report.
- Retired files in exclusive directories: before overwriting each host's `agent-references/`, `.claude/hooks/`, and ZCode / OpenClaw / Reasonix / generic's 14 known `{.zcode/skills,skills}/{skill-name}/` directories, run `node "{story-setup skill dir}/scripts/copy-path-safety.js" --prune-orphans <source dir> <target dir>` (delete files and empty subdirectories that were removed from the source only when `status: safe` and the target is not a symlink; record `pruned` in the report; `same` changes nothing; without Node.js, clean up manually under the same safety conditions). On a Codex upgrade, also delete any retired `.codex/hooks/story_codex_hook.py` left on disk and record it in the report. For `agents/`, `rules/`, `commands/` and top-level `skills/`, overwrite only oh-story entries by known name; never delete sibling user files or directories.

### Step 1: Deploy per host

For each host in `target_cli`, **read the matching deployment file in full** and follow its deployment manifest (mechanically checkable) and algorithm in order; do not read other hosts' files.

| `target_cli` | Deployment file |
|---|---|
| `claude-code` | [references/deploy-claude-code.md](references/deploy-claude-code.md) |
| `opencode` | [references/deploy-opencode.md](references/deploy-opencode.md) (run its "Deployment prerequisites" version gate first) |
| `codex` | [references/deploy-codex.md](references/deploy-codex.md) |
| `antigravity` | [references/deploy-antigravity.md](references/deploy-antigravity.md) |
| `zcode` | [references/deploy-zcode.md](references/deploy-zcode.md) |
| `openclaw` | [references/deploy-openclaw.md](references/deploy-openclaw.md) |
| `reasonix` | [references/deploy-reasonix.md](references/deploy-reasonix.md) |
| `generic` | [references/deploy-generic.md](references/deploy-generic.md) |

When deploying to several hosts, they share the root `AGENTS.md`, each occupying one managed block (see "Project instruction merging" below). When one host is blocked by its own prerequisite (such as the OpenCode version gate or Antigravity missing Node), handle it as its deployment file specifies and deploy the other hosts normally.

### Step 2: Create the deployment sentinel

- Create or update `.story-deployed` (the sentinel file) only for hosts that succeeded in this deployment; if every target stopped, keep the old sentinel and do not create a new one.
- Write the following fields (YAML `key: value` format, read by the Claude/Codex/OpenCode/ZCode/Antigravity hooks):
  ```
  deployed_at: <date -u +"%Y-%m-%dT%H:%M:%SZ">
  agents_version: 51
  setup_skill_version: 1.3.19
  target_cli: claude-code (or opencode, codex, antigravity, zcode, openclaw, reasonix, generic, or any combination)
  resolver_strategy: project-local-skill-reference
  references_dir: .claude/skills/story-setup/references/agent-references (Codex writes .codex/skills/...; Antigravity writes .agents/skills/...; ZCode writes .zcode/skills/...; OpenCode / OpenClaw / Reasonix / generic write skills/...; comma-separate multiple hosts)
  ```
- This file is read by the `session-start` hook and the writing skills to detect deployment state and avoid repeated prompts
- Also create any extra marks required by the host deployment file's "Deployment sentinel additions" (such as the Claude Code restart confirmation marker)

## Phase 3: Verify the installation

Check-only mode reuses items 1-2 and skips item 3; sub-items that ask for actually running hooks or writing fixtures become static checks only (files exist, syntax valid, registrations present), without running hooks that write to the project or creating the sentinel.

1. For each host in `target_cli`, run the "Validation" section of its deployment file.
2. Validate the deployment sentinel:
   - Check that `.story-deployed` exists, has all fields, and its version numbers match the field block in Step 2
3. Output the installation report. The reader is an author who does not program; write it in this order:
   - **First, "What you can do now"**: list in writing terms what actually works after this deployment (for example "start a new book or continue writing: say /story-long-write", "deconstruct a benchmark book"), translating host limitations honestly (for example "in this tool I do the review myself, without role-specialized assistants").
   - **Then, "What you still need to do"**: actionable items one by one, such as "start a new session", "in Codex, open /hooks and trust oh-story's hooks", "install Node first"; if none, write "No further action needed". Neither section may mention script names, field names, state names or file paths; translate the contents required by each host deployment file's "Installation report must mention" into these two sections first.
   - **Finally, a short "Deployment details"**: which folder it was installed in, deployed files, merged configuration, removed leftover paths, any summary required by the host deployment file (such as OpenCode model configuration), and technical reasons, at the end of the report.

---

## Template placeholders

Replace only `{Project Name}`: use the book or project name the author gave, or the current directory name if none was given, dropping the braces. Other brace forms in templates (such as `{Book}/manuscript/`) mean "any one book's directory" and stay as-is.

## Project instruction merging (CLAUDE.md / AGENTS.md)

Each host occupies one managed block in the project instruction file: `<!-- oh-story:{host} begin ... -->` to `<!-- oh-story:{host} end -->`, containing the rendered template; Claude Code writes `CLAUDE.md`, and the other hosts share the root `AGENTS.md`. Run with Node.js:

```text
node "{story-setup skill dir}/scripts/merge-project-instructions.js" --host {host} --template {that host's template} --existing {project instruction file} --output {project instruction file} --project-name {project name}
```

Rules (follow these manually if the script cannot run):
1. File missing or empty -> write only this block.
2. A block for this host already exists -> replace the whole block; text outside blocks and other hosts' blocks stay byte-identical.
3. No block for this host, but an old `Story Writing Toolkit` title line outside blocks (a legacy deployment) -> delete this host's old title line, intro and the sections whose headings match the template (including the retired "Collaboration Rules"; delete "Skill Routing", "Project Layout" and "Writing Constraints" only when their content carries oh-story traces), and write this block in the original position; keep the author's own sections outside the block. When another host's block already exists and there is no old title line outside blocks, delete only sections unique to this host (such as "Codex project conventions").
4. None of the above -> append this block to the end of the file.

Put the old section names printed by the script into "Deployment details" in the installation report.

---

## References

| File | Purpose |
|------|---------|
| references/deploy-*.md | 8 host deployment files: each host's deployment manifest, algorithm, validation and installation-report hints; read only the targeted host's file in Phase 2 Step 1 |
| [references/diagnostics.md](references/diagnostics.md) | Check-only mode |
| UPGRADING.md | For authors: which versions need a rerun and which old data must be migrated |
