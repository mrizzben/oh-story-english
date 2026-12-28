# story-review: Tracking File Maintenance at Review Close

All tracking maintenance uses this skill's `scripts/tracking_commit.js` (Node.js 18+) as JSON transactions. **Only full/lean modes may maintain `tracking/`; solo mode changes no tracking file.** Never hand-edit or append `tracking/foreshadowing.md`, character snapshots, timeline, chapter records or `tracking/context.md`.

## Steps

1. **Check state first**: run `node scripts/tracking_commit.js check --project {project root}` (add `--strict` to strictly catch derived-view drift). A return of `drift_warnings` (exit 0) means a derived Markdown view was hand-edited: first confirm whether to absorb the edits into a revision or rebuild from `_tracking-state.json`; on exit 2 follow the error handling below.
2. **Decide whether to revise**: maintain tracking only when prose evidence shows existing tracking facts are wrong or missing (an expired foreshadowing thread, an unlogged open hook, a character status, an objective timeline event or reader knowledge). Put it in that chapter's `mode=revision` transaction; review opinions and writing suggestions never enter tracking.
3. **Draft and complete the same-chapter transaction**: run `node scripts/tracking_commit.js draft --project {project root} --chapter {N}`; the draft pre-fills `.story/work/chapter-{NNN}/tracking.json` (and exports all character snapshots to `snapshots/`). Keep original items that still hold and fix only changes backed by prose; character, foreshadowing, timeline and context all submit complete current values through the latest written chapter.
4. **Commit and recheck**: run `node scripts/tracking_commit.js commit --project {project root} --input {transaction file}`, then rerun `check --project {project root}` to confirm no `drift_warnings` and all generated views match state.
5. **Exit when the prose has changed**: if commit reports the word count outside the author's range, do not retry or change the record; put facts to fix under "Decisions for you", ask the author to say "revise chapter N" in `/story-long-write`, and resubmit.

## `mode=revision` Transaction Fields and Constraints

- Top-level required: `schema_version` (1), `mode` (`"revision"`), `chapter`, `chapter_title`, `expected_state_revision` (current `state_revision`, auto-filled by `draft`), `delta`, `context`, `character_snapshots`. Do not write `wordcount`.
- `delta`: `result`, `character_changes`, `foreshadow_changes` (same ID `upsert` current state, never add a duplicate row), `timeline_events` (`action` is `upsert/delete`; an unrevealed event's `reveal_chapter` must be `null`), `constraints`, `next_chapter_commitments`. **A revision transaction cannot submit `retired_characters` (append only); to remove or rewrite existing `long_term_constraints` or `continuity_risks`, declare them in `delta.retired_context_items`.**
- `context`: submit only 4 items: `position`, `long_term_constraints` (recommend at most 6), `active_character_names` (recommend at most 20; each must already have a snapshot), `continuity_risks` (recommend at most 5). Do not hand-fill `recent_chapters` or `next_chapter_commitments` (the tool computes them; hand-filling exits 2).
- `character_snapshots`: a core recurring character must also appear in `character_changes` and supply a complete new snapshot on top of the existing one; temporary characters go only in `character_changes`.

## Size Limits and Error Handling

- Chapter record target ≤2048 bytes (about 680 characters; soft limit 3584 bytes / about 1,200 characters), `tracking/context.md` recommended ≤12288 bytes (over limit produces warnings only), single-view hard safety limit 65536 bytes. `tracking/context.md` is auto-generated from state with fixed 7 sections: `Current Position`, `Long-term Constraints`, `Core Character Status`, `Active Foreshadowing`, `Last Three Chapters`, `Next Chapter Commitments`, `Continuity Risks`.
- On `chapter delta N already exists with different content`: usually a handwritten chapter-record conflict; delete the handwritten file and rerun the transaction.
- When views disagree with state, rebuild with a new same-chapter `mode=revision` transaction; do not rerun a cleaned old input and do not hand-edit auto-generated Markdown.
