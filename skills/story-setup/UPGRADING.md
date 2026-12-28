# Upgrade Guide

## Current version

Helper version 51 (v0.14.0). After updating the skill package in an existing project, rerun `/story-setup` at the project root (Codex: `$story-setup`; Antigravity: `/skills` or name it directly), then open a new session.

- `setup_skill_version: 1.3.19`
- `agents_version: 51`

An incomplete `.story-deployed` field set, a non-integer `agents_version`, or one below 51 means an update is pending; rerun story-setup. When a project's `agents_version` is above 51, the local skill package is older than the project: update oh-story first, and do not overwrite with the old package. See `CHANGELOG.md` at the repository root for what each version changed.

## Upgrade steps

1. Update the skill package: rerun `npx skills add zenstory-ai/oh-story -y -g` for a CLI install, or update in the marketplace / Plugin Management panel for a plugin install.
2. Rerun `/story-setup` at the writing project root (Codex: `$story-setup`).
3. Open a new session so the new helpers and hooks take effect; when Codex asks you to trust hooks, trust them in `/hooks`.
4. For an in-progress long-form project: confirm every book has `tracking/_tracking-state.json`. If not, rebuild it per "Tracking model migration" below, or the next chapter write will be blocked.
5. When deconstruction outputs or chapter outlines do not satisfy the current format, fill the gaps at the specific points the check reports rather than redoing the whole book because of one missing item.

## English-market project layout

The toolkit now targets English-market long fiction and short stories:

- Root folders: `novels/` (long fiction), `short-stories/` (short fiction), `deconstructions/` (analysis library), and `benchmarks/` (per-book benchmark copies under a book).
- A long book: `settings/` (`world/`, `characters/`, `factions/`, `relationships.md`, `synopsis.md`, `style.md`, `genre-positioning.md`), `outline/` (`outline.md`, `volume-001.md`, `chapter-001.md`, `chapter-001-010.md`), `manuscript/` (`chapter-001.md` or `chapter-001-title.md`), `tracking/` (`_tracking-state.json`, `context.md`, `chapter-records/`, `character-status/`, `foreshadowing.md`, `timeline/`), `benchmarks/`, `research/`, `publishing/`, and `.story/` (`outline-notes/`, `author-memory/`, `work/`).
- A short book under `short-stories/{Title}/`: `setting.md`, `section-outline.md`, `draft.md`, `benchmarks/`, and `.story/author-memory/`.
- A deconstruction library entry under `deconstructions/{Book}/`: `chapters/`, `characters/`, `plot/`, `settings/`, `style.md`, `breakdown-report.md`, `summary.md`, `quick-preview.md`, `deep-analysis.md`, `source/`, `_meta.json`, `_analysis_cache/`.
- Long-form chapter counting uses English words (`visible_words_v1`), defaulting to 2,500 words per chapter; short stories default to 5,000-9,000 words across 6-8 sections.

## Changes in v0.14.0 (helper version 51)

The repository was renamed from `zenstory-ai/oh-story-claudecode` to `zenstory-ai/oh-story`. Follow the upgrade steps above. Users who installed only into the current project should remove the trailing `-g` from the command. Plugin and skill names are unchanged; manuscripts, settings, outlines and tracking records need no migration.

## Changes in v0.13.5 (helper version 50)

- This release pre-updates the new-version check for the repository rename.
- **Keep old projects receiving update notices**. Update the skill package before the rename, then rerun `/story-setup` and open a new session per the steps above. That lets Claude Code's update check follow the GitHub redirect. Manuscripts, settings, outlines and tracking records stay where they are.

## Changes in v0.13.4 (helper version 49; story-setup must be rerun after updating)

- **Physical split of long/short and hot-path slimming**: AI-tell rules, the five-host shared hook policy and helper cold-path rules are split by long/short, adding managed reference files such as `long-writer-rules.md`, `long-architect-rules.md`, `long-consistency-rules.md` and `signal-index.md`; writer, architect, character-design and consistency-checker helper templates were updated together, greatly reducing hot-path context.
- **62 genre packs wired end to end and planning/review system upgrade**: project setup supports an optional "Secondary genre pack", and character design, drafting, review and market scanning all connect to slices of the 62 genre packs; long/short deconstruction adds a three-layer coaxial diagnosis (target x identity x higher compensation), while long-form outlining, major revision and review land four levels of detail and chapter splitting by change point; the local Dashboard adopts the ZenStory visual style and adds SSE live refresh and inline double-click editing.
- **Zero data migration**: rerunning `/story-setup` (ZCode users update the plugin first) refreshes the 7 helpers, adds cold-path rules and five-host hooks; manuscripts, settings, outlines and tracking need no migration.

## Changes in v0.13.3 (helper version 48; story-setup must be rerun after updating)

- **Genre packs expand to 62 and selection moves to reading the story**: 38 long-form and 24 short-form packs. Old pack names are retired and no longer recognized. Before writing the next chapter, fill one current pack name in `settings/genre-positioning.md` (`Genre pack:`) for long fiction or in `setting.md` for short fiction; for an old book using an old name or none, ask the assistant to read the story and pick one.
- **Review and deslop roles split**: `/story-review` checks only plot, characters, commercial retention and continuity, and no longer grades surface prose; surface prose goes to `/story-deslop`. The consistency-checker helper switches to Sonnet.
- **Zero data migration**: rerunning `/story-setup` (ZCode users update the plugin first) refreshes the 7 helpers, 38 long-form packs and each host's hooks; manuscripts, settings, outlines and tracking need no migration.

## Changes in v0.13.0 (helper version 47; story-setup must be rerun after updating)

- **Full genre-pack expansion and empirical calibration**: long-form packs expanded to 22 (adding several action and fantasy subgenres), short-form packs to 14, all 36 packs given unified alias routing and original slices; long-form routing skips fallback packs and prioritizes the book's `settings/style.md` slice.
- **7 helper templates, 4 rule files and seven-host instructions upgraded together**: the writer decouples short-form technique from long-form craft manuals, 7 deprecated fields are removed, and scene-level shot framing and the four-engine opening three chapters are aligned; the consistency checker and seven-host instructions add range-outline `chapter-001-010.md` support; the five-host shared hook `story_hook_core.js` and `check-degeneration.js` / `check-ai-patterns.js` align false-positive handling.
- **Zero data migration**: rerunning `/story-setup` (ZCode users update the plugin first) refreshes the 7 helpers, 22 long-form packs, five-host hooks and host instructions; existing manuscripts and tracking need no migration.

## Changes in v0.12.0 (helper version 46; story-setup must be rerun after updating)

- **Long/short writing flows consolidated and genre packs rebuilt**: short-form writing consolidates into a self-contained `SKILL.md` and 12 genre packs; long-form writing consolidates into 4 moment-loaded flow manuals (`flow-opening-plan.md`, `flow-outline.md`, `flow-drafting.md`, `flow-revision.md`) plus 16 genre packs (`agent-references/genre-styles/`), updating writer, architect and character-design helper templates together.
- **Detectors split by long/short, punctuation contract and five-host hook upgrade**: `check-ai-patterns.js` and `normalize-punctuation.js` support `--mode=auto|long|short`, and both tracks keep standard `—`; the five-host shared hook `story_hook_core.js` (including the Codex Stop hook) supports short-form soft-reminder mode; deslop and review references upgraded together (`deslop-guide.md`, `short-deslop.md`, short-form routing, and long-form coverage).
- **Old leftovers cleaned automatically, no data migration**: rerunning `/story-setup` (ZCode users update the plugin first) automatically cleans retired files from older `agent-references/` (such as old 33 genre cards and merged references) and refreshes seven-host templates and five-host hooks; existing manuscripts, settings, outlines and tracking data remain backward compatible and need no migration.

## Changes in v0.11.0 (helper version 45; story-setup must be rerun after updating)

- **Zero-dependency Node.js 18+ runtime and five-host shared hook**: all core skill runtime scripts and all five hook-capable hosts (Claude Code, Codex, OpenCode, Antigravity, ZCode) consolidate on Node.js 18+; the five hosts share `story_hook_core.js` (Claude Code `.claude/hooks/` converges to `run-story-hook.sh` + `story_hook_cli.js` + `story_hook_core.js`; reruns clean old `.sh` scripts and refresh `.claude/settings.local.json`; Codex uses `story_codex_hook.js`; OpenCode `pre-commit` reuses the shared core). Python 3 becomes optional (needed only for the optional long-form analysis relationship-diagram PNG renderer `render_relation_chart.py`); missing Node.js 18+ raises a notice at session start.
- **Tiered gates refactored (deterministic hard floor + soft gates)**: before drafting prose, only hard failures block (missing or shell outline, missing section outline, missing or corrupted `_tracking-state.json`); uncommitted previous chapters and previous-chapter AI-tell reminders become pre-write soft notices; AI-tell sentence rules drop to `review_required` (rewrite or pass with a reason via `--ack`), and only degeneration/truncation/mechanical punctuation hard-block; the tracking state card (12 KiB) and per-chapter records (3072 B) become soft reminders with a unified 64 KiB hard cap, and manually edited tracking files return `drift_warnings` rather than blocking by default (`--strict` rejects); `--allow-gap` supports skipping a chapter commit; outline, short-story concept and delivery checks move to `hard_failures`/`soft_warnings` (`--strict` promotes soft warnings to failures).
- **Cleanup and stability fixes**: the retired three-layer inspiration library is removed; the five-host hook adds stale `agents_version` reminders and skips misidentifying `deconstructions/` and `benchmarks/` books; the local Dashboard fixes hidden-directory and workspace-boundary checks. Manuscripts, settings and tracking need no migration.

## Changes in v0.10.5 (helper version 44)

- Writer, outline, deconstruction and review helpers and each host's post-write hook were calibrated against real indie serials for short-story sentence thresholds, degeneration and truncation checks, curly-quote defaults, review detail and 0.10 outline fields; a new session after rerunning story-setup makes them take effect.
- Manuscripts, settings and tracking need no migration.

## Changes in v0.10.4 (helper version 43)

- Writer, outline and review helpers and their reference materials were calibrated against real indie serials for direct emotion, stakes accounting, punctuation cleanup and deslop thresholds, and each host's post-write hook now grades by per-chapter occurrence; redeployment also cleans retired files from managed directories. A new session after rerunning story-setup makes them take effect.
- Manuscripts, settings and tracking need no migration.

## Changes in v0.10.3 (helper version 42)

- The 7 role-specialized helpers and the reference materials they read lost duplicate paragraphs and instructional filler while keeping every output template, quick-reference table and positive/negative example; a new session after rerunning story-setup makes them take effect.
- Manuscripts, settings and tracking need no migration.

## Changes in v0.10.2 (helper version 41)

- A refinement pass over writer, outline, deconstruction and deslop helpers and the reference materials they read, plus updates to the Antigravity 2.0, ZCode 3.7+, OpenCode 2.x and Reasonix 2.57 project configuration and plugins; a new session after rerunning story-setup makes them take effect.
- Manuscripts, settings and tracking need no migration.

## Changes in v0.10.1 (helper version 40)

- The outline helper gets a cross-book recall reference. For projects that register 2 or more benchmark books, rerunning story-setup and opening a new session keeps the outline, chapter-outline and settings steps from stopping.
- Manuscripts, settings and tracking need no migration.

## Changes in v0.10.0 (helper version 39)

- Long-form writer, outline helper and project rules changed; rerun story-setup and open a new session to apply them.
- Manuscripts, settings and tracking need no migration. Old volume outlines and chapter outlines remain readable and writable without conversion (if you need the one-off legacy format converter `convert_outline_format.py`, take it from the repository's `v0.10.5` tag).
- Author memory uses only entries you confirmed. Previously recorded but unconfirmed writing habits no longer apply; state them again if you want to keep them.
- Ellipses inside quotes in prose are no longer replaced; applied to long and short form together.

## Upgrade notes for v0.9.2 (helper version 38)

- A new publishing-prep skill, `story-publish`. After rerunning story-setup, the project has this skill (OpenClaw, Reasonix and generic mode copy it into the project's `skills/`), the "Publishing" entry in project instructions, and `/story-publish` commands for OpenCode and ZCode.
- Manuscripts, settings, tracking and author memory need no migration.

## Upgrade notes for v0.9.1 (helper version 37)

- After updating the skill package, rerun story-setup and open a new session so new helpers and hooks take effect.
- ZCode users must first update and enable the `oh-story-english` plugin, then run story-setup from the **updated plugin copy** to overwrite the project `.zcode/skills` snapshot; do not redeploy with the old story-setup in the project. Standalone skill installs do not register plugin roles.
- If ZCode still hits an old project snapshot, first move the managed directory `.zcode/skills/story-setup` out of `.zcode/skills` as a backup, then run story-setup from the new plugin; the directory is regenerated by the new version after deployment. Other project skills do not need to be deleted.
- Windows users get refreshed project hooks after rerunning, avoiding the old entry point.

## Upgrade notes for v0.9.0 (helper version 36)

- Helper templates for writer, architect, character design, consistency check, research and reference research all changed. Reference materials in the pack were reorganized by workflow moment for outlining, opening, characters, genre and emotion, with duplicate and outdated files deleted; the writer's craft and deslop methods were aligned. Without rerunning, old helpers in the project look for deleted reference files.
- Project instructions (`CLAUDE.md`, `AGENTS.md`) now give each coding tool one managed block, from `<!-- oh-story:{tool} begin ... -->` to `<!-- oh-story:{tool} end -->`. The first rerun replaces sections written by old oh-story versions with managed blocks while keeping your own writing outside blocks; later reruns replace only block contents. Tools sharing `AGENTS.md` each occupy one block and do not overwrite each other.
- Claude Code `.claude/rules/` drops fixed entries that fight the writing flow (opening/ending hooks must come from fixed types, every chapter must have an emotion shift, fixed paragraph-count and word-count warning lines); volume outlines and chapter-outline fields now follow writing-flow templates, and old outlines missing fields are still not blocked.
- Consistency-check and research helpers now also handle short-story projects (`setting.md`, `section-outline.md`, `draft.md`). When the reference-research helper finds the browser debug port closed, it hands the situation back to the main session, which asks whether to start the browser.
- Manuscripts, settings, outlines, tracking and author-memory data formats are unchanged; no migration.
- For previously imported long-form books, story arcs in volume outlines were a table, so prose drafting could not read those old units by unit. Continuing with new chapters is unaffected: writing chapter N first adds the new unit in unit-card form. To rewrite old imported chapters, ask `/story-long-write` to rewrite that volume's old units as unit cards.

## Upgrading from v0.8.5 and earlier

One story-setup rerun installs the current version; intermediate versions do not need step-by-step handling. Changes that matter while writing:

- Long-form post-write checks require Node.js 18+: without Node the chapter cannot be committed; install it and rerun the check. The optional character relationship diagram PNG rendering in long-form analysis (`render_relation_chart.py`) requires Python 3.
- When revising a committed chapter, the writing flow first generates a revision draft for that chapter and then commits it, instead of editing tracking files directly.
- A chapter outline may add a line `Word range: 2000-2600` with the author-supplied range; without it the default band applies. Old chapter and volume outlines stay usable and are filled in the new format at outline time.
- Before prose writing, a chapter outline cannot be a shell (stripping `#` and whitespace leaving under 30 characters is blocked); a chapter marked `<!-- deslop:skip -->` is not flagged for that marker.
- Market scans write into a fresh `scans/{date}/` directory each time; old directories can stay.
- After switching coding tools, rerunning story-setup asks whether to install the current tool alongside the others.
- The old `.claude/agent-memory/` in a project is no longer used and can be deleted.

## OpenCode supports 2.x only (v0.7.11)

OpenCode 2.0 onwards is published on the npm package `@opencode/cli` (`opencode-ai` stopped at 1.x). This adapter supports 2.x only: the 1.x plugin loader cannot read the new `story-hooks.ts`, leaving no pre-write guard and no post-write fallback on 1.x; 1.x also does not recognize agents' `permissions:` rules, so read-only agents lose permission restrictions. story-setup stops deployment when the version is 1.x or cannot be determined.

1. Upgrade OpenCode: uninstall the old package first with `npm rm -g opencode-ai`, then `npm i -g @opencode/cli` (or `curl -fsSL https://opencode.ai/v2/install | bash`), and confirm `opencode --version` shows 2.x. Both packages provide the `opencode` command, so PATH may still resolve 1.x if the old package was not uninstalled first.
2. After updating the skill package, rerun story-setup at the writing project root: replace `.opencode/plugins/story-hooks.ts` and `.opencode/agents/` (switched to 2.x native `permissions:` rule lists; existing `model:` values are preserved), and remove the old story-hooks plugin registration from `opencode.json` / `opencode.jsonc`.

## Plugin packaging identity migration (same-version fix in v0.7.9)

The Claude Code / ZCode marketplace moved to a single `oh-story-english` plugin, which at the time contained all 13 skills (14 from v0.9.2). This migration was a same-version fix in v0.7.9; users still on the old plugin identity must migrate manually. `npx skills` installs need no migration. Back up plugin data you want to keep before uninstalling; the following operations target only old plugin records and keep writing projects and story-setup deployment files.

### Claude Code

1. First list installed plugins in the affected writing project directory and check the actual old identities against the `id` and `scope` records; `project` / `local` records belong to their respective projects and must be checked separately for multiple projects:

   ```bash
   claude plugin list --json
   ```

   Handle only the following old IDs that actually exist in the list with marketplace `oh-story-english-skills`:

   ```text
   browser-cdp@oh-story-english-skills
   story@oh-story-english-skills
   story-cover@oh-story-english-skills
   story-deslop@oh-story-english-skills
   story-import@oh-story-english-skills
   story-long-analyze@oh-story-english-skills
   story-long-scan@oh-story-english-skills
   story-long-write@oh-story-english-skills
   story-review@oh-story-english-skills
   story-setup@oh-story-english-skills
   story-short-analyze@oh-story-english-skills
   story-short-scan@oh-story-english-skills
   story-short-write@oh-story-english-skills
   ```

2. **Before refreshing the catalog**, uninstall each existing old ID one by one using the `user`, `project` or `local` scope from the list. Below uses the user-scope `story` plugin as an example:

   ```bash
   claude plugin uninstall story@oh-story-english-skills --scope user --keep-data
   ```

   `--keep-data` preserves data for the old plugin identity but does not migrate it to the new `oh-story` identity. If the same old ID appears in multiple scopes, run it separately for each scope.

3. After all actual old identities are uninstalled, refresh the existing catalog; if the catalog is not yet added on this machine, add the repository:

   ```bash
   claude plugin marketplace update oh-story-english-skills
   # only when the catalog does not exist yet:
   claude plugin marketplace add https://github.com/zenstory-ai/oh-story
   ```

4. Install the unified bundle in the original scope; install separately for multiple scopes:

   ```bash
   claude plugin install oh-story-english@oh-story-english-skills --scope user
   ```

5. Open a new Claude Code session and use `/oh-story-english:story-setup` or `/oh-story-english:story dashboard`. For commands and manifest format see the [Claude Code plugin reference](https://code.claude.com/docs/en/plugins-reference).

### ZCode

In Plugin Management, uninstall the affected old entries, refresh the marketplace, add this repository again if necessary, and install one `oh-story-english`. Use the marketplace names shown in the interface (`oh-story-english-skills` or `oh-story-english-zcode`) to avoid duplicate installs. If uninstalling is impossible, keep a backup of the data and contact official support with the ZCode version and interface symptoms; do not clear all caches or hand-edit cache JSON. See the [ZCode plugin documentation](https://code.z.ai/en/docs/plugin).

## Extra nested directories in a project

Old deployments may leave nested directories in the project: `agent-references/agent-references/` (possibly several levels) or `skills/story-setup/skills/`, which in the worst case fill the disk. New deployments refuse this kind of copy and automatically delete the leftovers.

OpenClaw, Reasonix and generic mode put skills in the project `skills/`, so a rerun executes the old skill copy inside the project and cannot clean automatically: first delete both kinds of directory above manually, then overwrite the 14 directories under the project `skills/` with the updated skill package.

## Tracking model migration (required for long-form projects from v0.7.2 and earlier)

Long-form tracking treats `tracking/_tracking-state.json` as authoritative, written by the unified commit tool in the writing flow; the continuation state card, per-chapter records, character snapshots, foreshadowing table and both timelines are all generated wholesale by the tool and must not be hand-edited.

Judgment and consequences:

| Case | Behavior |
|------|----------|
| `tracking/_tracking-state.json` exists and `check` passes | Normal, no action needed |
| `_tracking-state.json` missing but prose exists | Daily serial updates stop; on Claude Code, Codex, OpenCode, ZCode and Antigravity, prose writes are blocked directly by the hook; other hosts have the writing flow stop itself |
| Exists, but auto-generated tracking files were hand-edited | By default `check` returns exit 0 and outputs `drift_warnings`, prompting to absorb the changes into JSON or rebuild (only `--strict` rejects with an error) |

Migration **does not require redoing the whole-book deconstruction**: prose, `settings/`, `outline/` and `deconstructions/` are unaffected; only `tracking/` is rebuilt. Run story-import's "legacy tracking project migration": count the last complete chapter number `N`, assemble current state from old tracking files and the latest few chapters of prose, build an initialization transaction with `last_chapter=N`, and run `tracking_commit.js init`. Old tracking files are moved verbatim into `tracking/_legacy-tracking-archive/` as a record; they are not deleted and no longer read.

Retired structures: `_tracking-meta.json`, `tracking/timeline/events.json` and older tracking files are no longer used; `commit` and `check` reject them directly.

Afterwards, continue to commit tracking through the writing flow; if derived files were hand-edited, absorb changes into JSON per `check`'s `drift_warnings`, or rebuild everything with a chapter revision commit (add `--strict` when drift must hard-block).

## Author memory two-level storage migration (projects before v0.7.11)

Author memory changed from "one per workspace" to two levels: workspace `.story/author-memory/` stores only global, genre and workflow entries (IDs `AP`), while each book directory's `.story/author-memory/` stores that book's entries (IDs `BP`); memory follows the book as it is archived and migrated. At the same time, preferences are no longer inferred from repeated edits or finished drafts: `record` rejects `repeated_correction` / `inferred_pattern` sources, while existing entries remain readable, confirmable and retirable.

In the commands below, `{writing skill root}` means the install directory of `story-long-write` or `story-short-write`.

Handle migration in three steps:

1. New book-level preferences must pass `--book-root {book dir}` to be written; old skill copies without this argument error out -- rerun `/story-setup` so scripts and docs are on the same version.
2. Book entries written into the workspace before the upgrade **are no longer returned by `query`** (global, genre and workflow entries are unaffected) until moved into the book directory; they are still visible in the workspace `author-profile.md`.
3. Run once per book to move the whole batch; it is idempotent and can simply be rerun after interruption:

   ```text
   node {writing skill root}/scripts/author_memory_commit.js migrate --workspace {workspace} --book-root {workspace}/novels/{Book}
   ```

   Assertions, verbatim evidence, confirmation counts and importance are preserved; conflict candidates with global entries return to pending confirmation after migration. You can also tell the agent "organize author memory"; migration appears as a default proposal item.

**Single-book layout** (`manuscript/` and `tracking/` directly at the workspace root): book-level data is stored in `{workspace}/.story/author-memory/book/`, and migration passes the workspace itself as `--book-root`:

   ```text
   node {writing skill root}/scripts/author_memory_commit.js migrate --workspace {workspace} --book-root {workspace}
   ```

The book name defaults to the book name in existing book-level entries; when existing entries cover several books, specify one with `--book {book name}`. For workspaces that used a pre-release version on main and report `project-level state must not carry state.book` on query, running any command with `--book-root {workspace}` repairs it automatically without losing entries.

## Old long-form deconstruction outputs (books deconstructed in v0.7.10 and earlier)

- If a v0.7.10 or earlier deconstruction library starts its source with a prologue, continued deconstruction stops first and asks (old versions did not recognize prologues, and continuing directly would be off by one chapter). For libraries that only analyzed the opening three chapters, choosing "re-deconstruct the prologue as its own chapter" costs the least; libraries with existing per-chapter summaries should choose "fold the prologue into chapter 1 and continue with the old chapter numbers".
- The `breakdown-report.md` section structure changed ("Quality assessment" removed; "Evidence boundaries and items to verify" renamed "Still uncertain"); old reports are not rewritten automatically and change only after rerunning Stage 5.
- The character relationship map moved to Markdown output with a Mermaid diagram (text lists in English); renderers that support Mermaid display the diagram. Old generated image outputs are not deleted automatically and may be removed manually.
- The analysis progress file `_progress.md` recognizes only `schema_version: 2`; progress files in older formats cannot resume and must be restarted from the beginning per the prompt.

## Self-benchmark cleanup for imported projects

Old `story-import` may have mistakenly created the author's own imported book as `benchmarks/{current book}/`, or even registered this book's settings as the "primary benchmark". Upgrades never automatically delete user files; check manually within these boundaries:

1. Keep `deconstructions/{imported book}/`: it is the working draft used to organize this book's structure during import, and can stay.
2. Use the project root `settings/` as the book's official settings. If the content of `benchmarks/{current book}/` is confirmed to be only a copy of this book's `settings/` or `deconstructions/{imported book}/` with no manual additions, delete this mistakenly created directory.
3. Clean fields in `settings/genre-positioning.md` that register the current book as primary/secondary benchmark; leave real external benchmarks untouched.
4. If a `benchmarks/{external book}/` directory name looks like an external work but its content actually comes from the current book, delete this wrong view and resync from the real `deconstructions/{benchmark book}/`; do not rename it to pretend it is fixed.
5. Rerun `/story-setup` (Codex: `$story-setup`) and open a new session so current helper templates take effect.
