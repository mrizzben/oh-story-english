# Project Directory, Tracking Initialization, and Transaction Protocol (tracking-protocol)

> Who reads: the main session reads this when initializing tracking for a new book's first chapter, troubleshooting missing directories, or when `tracking_commit.js` / `storyctl.js` reports an error; do not pre-read for routine chapter drafting.

## 1. Long-Form Project Directory Tree

Discussion only creates no project; planning creates only `settings/` and `outline/`; **create `tracking/` only before the first prose chapter**.

```text
{Book Title}/                     # under novels/
├── settings/                     # genre-positioning.md, synopsis.md, relationships.md, style.md (optional), characters/, factions/, world/
├── outline/                      # outline.md, volume-001.md (read arcs via outline_view.js), chapter-001.md (ranges: chapter-001-010.md)
├── manuscript/                   # chapter-001.md or chapter-001-title.md (write directly to disk)
├── benchmarks/{Book}/            # copied from deconstructions/: chapters/, characters/, plot/, settings/, style.md, breakdown-report.md
├── research/{topic}.md           # optional market or topic notes
├── publishing/{platform}.md      # optional platform publishing notes
├── tracking/                     # _tracking-state.json (primary data), context.md (7 sections), chapter-records/, character-status/, foreshadowing.md, timeline/
│                                 # optional: timeline/events.json, stage-summary.md, character-status.md, timeline.md, _legacy-tracking-archive/
└── .story/                       # outline-notes/{arc-id}.md, author-memory/, work/chapter-001/ (temp files; auto-deleted after commit)
```

## 2. First-Chapter Tracking Initialization (only when `_tracking-state.json` does not exist)

A new book initializes from `last_chapter: 0`: write the JSON below to `{book-dir}/.story/work/init.json`, run `node {skill root}/scripts/tracking_commit.js init --project {book-dir} --input {book-dir}/.story/work/init.json`, and delete the temp file after success (for an imported novel, fill `last_chapter: N` and the actual state; `recent_chapters` accepts only `{"chapter": N, "summary": "one-line summary"}`).

```json
{
  "schema_version": 1, "book_title": "Example Title", "last_chapter": 0,
  "context": {
    "position": { "volume": "Volume 1", "volume_start_chapter": 1, "story_time": "Opening time", "scene": "Opening scene" },
    "long_term_constraints": ["Whole-book core constraint"], "active_character_names": [],
    "continuity_risks": [], "recent_chapters": [], "next_chapter_commitments": ["Chapter 1 core action and hook"]
  },
  "character_snapshots": {}, "foreshadow": [], "timeline_events": []
}
```

## 3. Common Script Commands and Status Codes (Node.js 18+)

```text
node {skill root}/scripts/tracking_commit.js init   --project {book-dir} --input {book-dir}/.story/work/init.json
node {skill root}/scripts/tracking_commit.js check  --project {book-dir} [--strict]
node {skill root}/scripts/tracking_commit.js draft  --project {book-dir} --chapter {N} [--allow-gap]
node {skill root}/scripts/storyctl.js chapter check  --project {book-dir} --chapter {N} [--fix-punctuation] [--plain] [--min-chars MIN --max-chars MAX]
node {skill root}/scripts/storyctl.js chapter commit --project {book-dir} --chapter {N} --input {book-dir}/.story/work/chapter-{NNN}/tracking.json [--ack <id>:<reason> | --ack-all <reason>] [--allow-gap]
node {skill root}/scripts/storyctl.js chapter accept-current-length --project {book-dir} --chapter {N} --input {book-dir}/.story/work/chapter-{NNN}/tracking.json [--ack <id>:<reason>] [--force]
```

- **`chapter check`**: `ready` (exit 0) / `review_required` (exit 0, style review items) / `needs_decision` (exit 0, word count out of band; over-length attaches a deletion range) / `blocked` (exit 1, degeneration or hard error) / `invalid` (exit 1) / `tool_unavailable` (exit 3).
- **`chapter commit`**: an unacknowledged `review_required` reports `REVIEW_ACK_REQUIRED`; fix cleanly or attach `--ack <id>:<reason>` / `--ack-all <reason>`. Out-of-band word count can use `--ack length:<reason>` or go through `accept-current-length` (below half the target reports `BELOW_ACCEPT_FLOOR`; add `--force` only when the author insists).
- **`check` drift**: hand-edited derived views default to exit 0 with `drift_warnings` (after tweaking committed prose, run `draft` to auto-generate `mode=revision`; use `--force` only to overwrite an existing draft, then commit to clear `body_sha256` drift); `--strict` exits 2. If you see `chapter delta N already exists`, delete the hand-written record and rerun.

## 4. Per-Chapter Transaction JSON and Constraints

```json
{
  "schema_version": 1, "mode": "append", "chapter": 1, "chapter_title": "Chapter Title", "expected_state_revision": 0,
  "delta": {
    "result": "One-sentence chapter result",
    "character_changes": [{"name": "Protagonist Name", "change": "Net change this chapter"}],
    "foreshadow_changes": [{"action": "upsert", "id": "F001", "summary": "Content", "planted_chapter": 1, "planned_resolution_chapter": null, "status": "planted", "importance": "medium"}],
    "timeline_events": [{"action": "upsert", "id": "E001", "story_time": "Time", "objective_fact": "Fact", "reader_knowledge": "What the reader knows", "reveal_status": "revealed", "reveal_chapter": 1, "characters": ["Protagonist Name"]}],
    "constraints": ["New constraint"], "next_chapter_commitments": ["Next chapter promise"]
  },
  "context": {
    "position": {"volume": "Volume 1", "volume_start_chapter": 1, "story_time": "End-of-chapter time", "scene": "End-of-chapter location"},
    "long_term_constraints": ["All long-term constraints"], "active_character_names": ["Active core character"], "continuity_risks": ["Continuity risk"]
  },
  "character_snapshots": {
    "Protagonist Name": {
      "identity": "Identity", "location": "Location", "goal": "Goal", "state": "State",
      "abilities_resources": ["Ability/asset"], "relationships": ["Relationship"], "knowledge": ["Known"], "open_threads": ["Open thread"]
    }
  }
}
```

- `draft` pre-fills `expected_state_revision` and exports snapshots to `work/chapter-{NNN}/snapshots/`; `append` fills `delta` and changed snapshots; `revision` revises on the prefilled records (never submit `retired_characters`).
- `context`: `init` accepts 6 fields; `commit` accepts the first 4 (`recent_chapters` / `next_chapter_commitments` are computed by the script; hand-filling is exit 2).
- `character_snapshots`: characters must also appear in `character_changes` (single-scene passing characters may be exempt; a single-chapter `delta` of 2048–3584B is a non-blocking reminder); `active_character_names` lists only characters that already have snapshots (≤20). Deleting or changing constraints uses `delta.retired_context_items`; an exiting character uses `delta.retired_characters` (only in `append`; never change the snapshot in the same transaction).
- `timeline_events`: `reveal_status` takes `hidden | partial | revealed`; when `hidden`, `reveal_chapter` must be `null`. The single-view cap is 65536B (`context.md` has 7 sections: `Current Position / Long-term Constraints / Core Character Status / Active Foreshadowing / Last Three Chapters / Next Chapter Commitments / Continuity Risks`).
- **Marathon anti-drift**: ① anchor core character ages and ranks in `identity`, and easily confused names or titles in `continuity_risks`; ② at each volume change periodically inventory `long_term_constraints` (keep long-running supporting characters who move with the protagonist, unpaid old debts, and current caps); core characters absent for a long time go in `continuity_risks` or exit.
- **Generated view labels**: foreseeing status table `# Current Foreshadowing Status` with `ID | Content | Planted | Planned payoff | Status | Importance | Last changed` (status `planted | paid_off | expired | abandoned`, importance `high | medium | low`); timeline views `# Author Truth Timeline` and `# Reader Known Timeline` (reader table `ID | Reader's current knowledge | Known through`); character status `# {Name} | Current Status` with `Revision`, `Through chapter`, `Identity`, `Location`, `Current goal`, `Physical/mental state`, `Abilities & resources`, `Key relationships`, `Known information`, `Open threads`; chapter records `# Chapter X · ...` with `Result`, `Next chapter commitments`, and sections `Character changes`, `Foreshadowing changes`, `Timeline & reveals`, `Continuity constraints` (plus `Chapter retirement log` when present); continuity context `# Writing Continuity Context — {book title}`.
