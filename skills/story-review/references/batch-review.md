# story-review: Multi-Chapter Batched Review

Read when a multi-chapter, volume or book review needs two or more batches; applies to all modes. Skip if one pass fits.

## State Contract

Maintain **{project root}/.story-review/state.md**:

1. The first batch sets full scope and order; after each batch atomically rewrite state.md via a same-directory temp file plus rename, not chat memory.
2. Store only full scope, completed batches, next batch and unresolved prior findings (location, issue, expected check or payoff chapter range).
3. Before the next batch, inject the unresolved summary into reviewer prompts; resolved or ignored items are not inherited but must be noted in the report.
4. One cross-batch review per project; if a new scope conflicts with unfinished items, announce discarding old progress, ask, then overwrite after batch one. Missing/corrupt/out-of-scope state.md on resume: report error and stop. No file for a single-pass review.

**.story-review/** stores progress only; never use it to edit prose, settings, outlines or `tracking/`.

## Before Each Batch

- **Continuity**: read `tracking/foreshadowing.md` rows with status `planted` and planned payoff at or before this batch's last chapter, related `tracking/chapter-records/` and character snapshots; inject state.md unresolved items as "Inherited open items" (solo checks directly). List unregistered open hooks as maintenance candidates; only prose evidence enters a revision.
- **Out-of-order or overlap**: when reviewing later chapters (300-400) before earlier ones (200-300), only if changed open items have planned payoffs in an already-reviewed later range, remind the author and offer "review affected chapters / re-review everything / just log as todo (default)".

## Four Drift Checks (chapter 30+ or multi-batch)

1. **Voice drift**: compare with the first 5 chapters; check speech or stance changes have plot justification.
2. **Power and wealth inflation**: check for ceiling breaks, abandoned old abilities and numbers detached from daily prices.
3. **Lost supporting cast**: check whether POV or setting shifts drop old supporting characters, or a core supporting character vanishes unexplained for 40+ chapters.
4. **Repetition and contradictions**: check mechanically repeated chapter dialogue, similar names, and age or rank errors.
