# Tracking Initialization and Core Character Snapshot Reverse-Engineering (Long Form Only)

Read this entire file in Phase 4. The cutoff chapter, fragment decision, and volume split come from the import record; evidence comes from `deconstructions/{Book}/` (`characters/*.md`, `characters/relationships.md`, `chapters/chapter-NNN-summary.md`, `plot/*.md`) and the project's `outline/`; do not reread the source.

**Hard rule**: `tracking/` must be generated in one pass by `scripts/tracking_commit.js init`; hand-writing tracking files is forbidden. When `_tracking-state.json` already exists, never run `init` again (when legacy tracking lacks this JSON, `init` automatically archives it as-is to `tracking/_legacy-tracking-archive/`).

## Legacy tracking direct migration (existing `tracking/` and manuscript, missing `_tracking-state.json`)

Do not rerun whole-book deconstruction, do not touch manuscript or settings; rebuild tracking directly: (1) find the highest complete chapter number `N`; (2) reverse-engineer character snapshots, open foreshadowing, timeline, long-term constraints, and next-chapter commitments from old `tracking/` and the last 3-5 chapters of manuscript using the steps below; (3) run `tracking_commit.js init` with `last_chapter=N` (old files are automatically archived to `tracking/_legacy-tracking-archive/`), pass `check`, then return to `/story-long-write` to continue Chapter `N+1`.

## 1. Reverse-engineering and initialization steps

1. **Cutoff chapter `last_chapter`**: fill the last complete chapter `N` (write `imported_through_chapter=N`); do not fabricate daily-update records for chapters 1..N, continuation starts at N+1; when the last chapter is a fragment, snapshots/foreshadowing/timeline all stop at the last complete chapter before the fragment, and the fragment decision goes into `continuity_risks`.
2. **Core character snapshots `character_snapshots`**: build independent snapshots only for the protagonist, antagonist, and core supporting characters (not transient passersby), merged to current values as of Chapter N: `identity`, `location`, `goal`, `state`, `abilities_resources`, `relationships`, `knowledge` (what the character knows; never mix in author truth), `open_threads` (unresolved items backed by manuscript evidence).
3. **Foreshadowing `foreshadow`**: extract only manuscript-evidenced foreshadowing, one line per ID: `id` (`F001`), `status` (`planted`/`paid_off`/`expired`/`abandoned`), `importance` (`high`/`medium`/`low`), `planted_chapter <= N`.
4. **Timeline `timeline_events`**: record explicit dates directly; mark inferred ones `[inferred]`; when there is no reference write "Time unknown"; record both `objective_fact` and `reader_knowledge`, `reveal_status` takes `hidden` (`reveal_chapter: null`) / `partial` / `revealed` (never write a future reveal as an accomplished fact).
5. **Continuation state card `context`**: fill `position`, `long_term_constraints`, `active_character_names`, `continuity_risks`, `recent_chapters` (up to 3 chapters, ascending), and `next_chapter_commitments`; the script generates a fixed 7-section `tracking/context.md`.
6. **Run**: write the transaction `{book dir}/.story/work/init.json` (not `/tmp` or the book root), then run on Node 18+:

```text
node {story-import skill root}/scripts/tracking_commit.js init --project {book dir} --input {book dir}/.story/work/init.json
node {story-import skill root}/scripts/tracking_commit.js check --project {book dir} [--strict]
```

## 2. Initialization transaction format and capacity rules

`init.json` structure (fill from the read manuscript; never copy placeholders):

```json
{
  "schema_version": 1, "book_title": "{Book}", "last_chapter": 10,
  "context": {
    "position": {"volume": "Volume 1", "volume_start_chapter": 1, "story_time": "{time}", "scene": "{scene}"},
    "long_term_constraints": ["{long-term constraint}"], "active_character_names": ["{protagonist}"], "continuity_risks": [],
    "recent_chapters": [{"chapter": 10, "summary": "{recent chapter summary}"}], "next_chapter_commitments": ["{next chapter commitment}"]
  },
  "character_snapshots": {"{protagonist}": {"identity": "", "location": "", "goal": "", "state": "", "abilities_resources": [], "relationships": [], "knowledge": [], "open_threads": []}},
  "foreshadow": [{"id": "F001", "summary": "", "planted_chapter": 10, "planned_resolution_chapter": null, "status": "planted", "importance": "medium"}],
  "timeline_events": [{"id": "E001", "story_time": "", "objective_fact": "", "reader_knowledge": "", "reveal_status": "revealed", "reveal_chapter": 10, "characters": ["{protagonist}"]}]
}
```

**Capacity**: soft warnings (`warnings`, non-blocking) - `recent_chapters[].summary` <= 360 B (about 60 words), each character-list item <= 600 B, one character snapshot <= 16384 B, `active_character_names` (only next-chapter active characters that already have snapshots) <= 20 characters, `long_term_constraints` <= 6 items, `context.md` <= 12288 B (fixed 7 sections, active foreshadowing <= 8 items); single-view hard limit **65536 B** (refuse to write over limit). You may first run `tracking_commit.js init-draft` to generate a template skeleton, fix errors, and rerun.

## 3. Acceptance

On success it generates `tracking/` (`_tracking-state.json`, `context.md`, empty `chapter-records/`, `character-status/{Name}.md`, `foreshadowing.md`, `timeline/{author-truth,reader-known}.md`):

- [ ] `tracking_commit.js check` passes with no `drift_warnings` (add `--strict` for strict checking)
- [ ] `imported_through_chapter` = last complete chapter, the fragment is not active early; `chapter-records/` is empty
- [ ] Core character snapshots complete and `knowledge` contains no author truth; `foreshadowing.md` has at most one line per ID; `reader-known.md` leaks no truth; `context.md` has the fixed 7 sections

After passing, tick "Tracking initialization"; `init.json` may be deleted; per [SKILL.md's handoff rule](../SKILL.md#schedule-and-handoff), suggest a new session.
