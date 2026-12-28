# Long-Form Consistency Evidence and Tracking Check Protocol

> Who reads: `consistency-checker` when checking a **long-form project** (with `manuscript/chapter-XXX-*.md`, `outline/`, `settings/`, `tracking/`); short-form projects must not read this file.

## Long-form evidence steps (read as needed for the scope of the check)

1. **Character vocabulary**: list the filenames in `settings/characters/` to build a character-name table; read in full only character cards of characters that appear in the checked prose or are declared.
2. **World search**: Grep `settings/world/` with the power systems, terms and place names from the prose and declarations; read only the hit files.
3. **Tracking revision verification**: compare the `last_committed_chapter` / `state_revision` passed by the caller in the prompt (the main session has already run `tracking_commit.js check`) with `Revision: {N}` in the header of `tracking/context.md`; when the revisions differ, mark the auto-generated tracking files as untrustworthy and list it as S1, and do not use them for consistency conclusions. When the prompt lacks these values, take only the header revision as reference and do not read `_tracking-state.json` yourself (the full state does not enter the prompt).
4. **Foreshadowing and character status**: read the currently planted rows of `tracking/foreshadowing.md` and the `tracking/character-status/{Name}.md` files for characters involved in this check.
5. **Dual timelines and knowledge gap**: read `tracking/timeline/author-truth.md` or `tracking/timeline/reader-known.md` according to the check target; when checking the knowledge gap, read both timelines (the same ID's `Reader's current knowledge` or status revision differing between the two views is S1; tell the main session to run `tracking_commit.js check`; objective truth differing from reader knowledge is the point of the gap and not a conflict on that basis).
6. **Single-chapter/range outline expectation chain**: from each checked chapter's single-chapter outline `outline/chapter-NNN.md` (preferred) or the matching `## Chapter N` section of range outline `outline/chapter-A-B*.md` (read everything only for full-volume/full-book scope), extract `Core event`, `How the chapter moves`, `Cast and relationships` (entrance order, relationships & information gap), `Beat sheet` and `Ending setup` (if the outline includes optional `Logic thread`, `Costs and benefits` or legacy fields, extract those too), as the expectation chain for consistency checks on the prose; a missing required field means insufficient evidence, while an absent optional field is not reported as insufficient evidence.
7. **Additional long-form checks**: check whether prose character entrance order and relationship changes deviate from the outline blueprint (for example, the outline says "hostile -> temporary cooperation" while the prose shows intimacy with no trigger); check foreshadowing status (planned but unpaid, conflicting payoff or overdue payoff marked S4) and whole-volume/book **foreshadowing density (SC-FORESHADOW)** (too dense or too sparse marked S4 only).

## Long-form new declaration response (`DECLARED`)

Only when the long-form prompt carries this chapter's new declarations, respond item by item at the end of the output:
```
DECLARED:
- Item -> Registered / Fixed / Ask author first — one-line basis; which later arc or existing arrangement it affects (write "None" if none)
```
Final classification and registration are done by the main session; when a creative tradeoff is involved, list only the questions to be decided.
