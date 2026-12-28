---
paths:
  - "**/settings/**"
  - "**/outline/**"
  - "**/tracking/**"
---

# Story Consistency Rules

When changing settings, outlines, or tracking, follow these rules.

## Rules

1. **Setting changes must check tracking**: when changing any character setting or world rule, run `tracking_commit.js check` to confirm `_tracking-state.json` agrees with every generated tracking file; then check the foreshadowing table, related character snapshots, and the author/reader timelines so the change creates no conflict and leaks nothing early.

2. **Every new main character gets a dedicated file**: each major character should have its own settings file under `settings/characters/`, and `settings/relationships.md` should be updated if it exists.

3. **Timeline changes must go through a transaction**: if a change affects chronological order, objective facts, or reader knowledge, update events in the matching chapter's `mode=revision` transaction; the tool generates `tracking/timeline/author-truth.md` and `tracking/timeline/reader-known.md` uniformly.

4. **Setting changes commit one semantic transaction only**: write permanent rulings into the transaction's `delta.constraints` and the full current `context.long_term_constraints` (retire fulfilled or expired long-term constraints in a `mode=revision` transaction via `delta.retired_context_items`); write what the next chapter must pay off into `delta.next_chapter_commitments`. The tool generates the compact delta and the continuation state card (7 fixed columns). Never hand-edit `tracking/chapter-records/`, `tracking/context.md`, character snapshots, `tracking/foreshadowing.md`, timeline views, or stage summaries.

5. **Consistency checks must use the Grep tool for cross-platform search** (never rely on Unix shell `grep`):
   - Character attributes: search `settings/` and `manuscript/` for character names and attribute keywords
   - Timeline: search `manuscript/` for time expressions (`day`, `days later`, `an hour later`, `years passed`), then compare with `tracking/timeline/author-truth.md` and `tracking/timeline/reader-known.md`
   - Power system: search `settings/` and `manuscript/` for system keywords
   - Foreshadowing status: search `tracking/foreshadowing.md` for `F[0-9]`

## Examples

### Correct
```
After revising chapter N for a planted foreshadow and a character decision:
1. Check the affected foreshadow (e.g. F012), the related character snapshot, and chapter N timeline events
2. Build a chapter N `mode=revision` transaction to sync the revised prose facts and character state
3. Author truth may keep unrevealed behind-the-scenes facts; the reader view keeps only what has been made public through the current chapter
4. After committing, run `tracking_commit.js check` to confirm chapter records, character snapshots, foreshadowing, and both timeline views agree
```

### Wrong
```
Append a duplicate entry to the end of foreshadowing.md and hand-edit author-truth.md, reader-known.md, and context.md.
Result: the same foreshadow has multiple "current states", the reader view leaks unrevealed truth, and the check cannot detect that derived tracking files have drifted.
```
