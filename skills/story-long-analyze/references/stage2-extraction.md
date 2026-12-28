# Stage 2: Main-Session Batch Writing

When subagents are available, `chapter-extractor` extracts batches and the main session only dispatches and commits per [pipeline-ops.md](pipeline-ops.md) without reading this file. Read this file only when subagents are unavailable and the main session writes batches itself.

## Boundaries, input modes, and delivery

- **Material boundary**: analyze fiction only from readable material; do not invent plot, and do not soften or avoid conflict causality because of genre. Skip an occasional unprocessable passage and analyze the rest, noting "{N} passages skipped" at the chapter end.
- **Two mutually exclusive input modes** (handle only the 1 batch the plan gives, up to 3 chapters, an extra-long chapter gets its own batch):
  - `raw-original`: read the full range once by `source_locator` line numbers and write per-chapter facts plus cross-chapter plot threads.
  - `existing-results`: read only `source_files` listed by the plan (do not open source text); when legacy material lacks an item write "not provided in legacy material". When there is a summary gap write chapter blocks (plot points >= 1); with no gap write only `<!-- REUSED_CHAPTERS:{start}-{end} -->` plus cross-chapter observations.
- **Handoff and delivery**: when `handoff_cache` exists read only its `### Cross-Batch State`; when unanalyzed chapters sit in between, create separate plot-point IDs for Stage 3 to merge. Write the full output to `{deconstruction dir}/_analysis_cache/input-{batchId}.md`, run `commit` per pipeline-ops, and delete the input file after success; fix rejected output at the reported point by error code.
- **Fact conventions**: `A explicit` (source states directly), `B strong inference` (supported by multiple details), `C tentative` (needs verification); do not back-project results into earlier plans; do not list groups, unnamed passersby, or generic references as separate characters; follow disclosure order from the text, and keep objective order as disclosure candidates; cite `source_locator` + a 5–15 word locating phrase for source evidence and file path plus short phrase for legacy results; do not copy long source passages.

## Batch submission format

A missing marker or wrong order rejects the whole batch; each chapter is one contiguous, non-overlapping block with cross-chapter observations last; do not hand-write `MODEL_OUTPUT_START/END` or `story-long-analyze:cache` (the script adds them):

```markdown
<!-- CHAPTER_START:{N} -->
## Chapter {N} {Title}

**Summary**: {60–160 words in text disclosure order: main actions, causes, and results}

**Cause and effect**: Goal: {who wants what} | Obstacle: {concrete obstacle; "none" if none} | Action: {key choice/event, complementary to the rest, not repeated} | Result: {situation change} | Gains/losses: {who bears what; "none" if none}

**Key action**: {one sentence naming the action or decision that changes the situation most}

**Outcome**: {concrete change in goals, risks, resources, or relationships}

**Characters involved**: {key characters, comma-separated; "none" if none}

**Information changes**: {new disclosure | what reader knows | what key characters know or do not know; "none" if none}

**State changes**: {net change in character/relationship/resource/risk; "none" if none}

**Three-axis pacing**: Event {strong / medium / setup transition} | Emotion {type + strong/medium/weak} | Length {expanded / normal / compressed} | {whether the axes separate and why}

**Chapter-end hook**: {type and concrete wait; "none" if none}

**Evidence**: {source_locator + 5–15 word locating phrase}

**Plot points**:

P1 **{Title}**: Type: {enum} | {plain one-line event} | Characters: {full names, comma-separated; none} | Location: {or none} | Objects: {or none} | Time: {or none}
{optional quote line: <=400 characters/roughly 70 words of continuous source text, or `Source locator: {greppable source phrase}`}

Theme tags: {enum} | Tone: {enum}

---

P2 ……
<!-- CHAPTER_END:{N} -->

<!-- BATCH_OBSERVATIONS_START -->
## Cross-Chapter Observations

### Plot Threads

| Plot thread ID | Chapter range | Starting goal | Obstacle | Key choice/action/external event | Situation change | Gains/losses and bearer | Later impact | Status | Evidence |
|---|---|---|---|---|---|---|---|---|---|

### Key Events and Disclosure Candidates

Only main-line or key-turn candidates: candidate ID | chapter | objective event and rough order | disclosure path (anomaly / clue / explanation / confirmation) | reader-character information gap | judgment change | narrative role | evidence (write "to verify" if time unclear).

### Relationship Changes

Record public confrontations and also **hidden alignments, mortal enemies, interest bindings, true motives, and who knows vs. is kept in the dark** (mark `B`/`C` without explicit evidence):

| Relation ID | Source → Target | Relation action | Surface / true state | Trigger | Gains/losses | State after change | Evidence level | Evidence |
|---|---|---|---|---|---|---|---|---|

### Three-Axis Pacing

Only peaks, troughs, and places where the three axes separate: chapter/plot point | event progression and reason | emotion type/intensity and trigger | length expansion | expanded/compressed/omitted/repeated function | evidence.

### Cross-Batch State

- Confirmed aliases: {alias → full name; "none" if none}
- Open plot threads: {ID, actor, goal, obstacle, last evidence; "none" if none}
- Unresolved suspense: {what the reader knows and waits to confirm; "none" if none}
- Relationship state: {directed state to inherit; "none" if none}
- To verify: {conflicts, C-tentative items, or gaps; "none" if none}
<!-- BATCH_OBSERVATIONS_END -->
```

After validation, `commit` mechanically generates the missing `chapters/chapter-{N}-summary.md` (never overwriting existing summaries) and archives `_analysis_cache/batch-{batchId}.md`.

## Plot points, plot threads, and pre-commit checks

- **Plot point count**: a 2,000–3,000-word chapter usually has 6–15; the floor `min_plot_points` is word count ÷ 400 rounded, clamped 1–6, and the ceiling is `max(30, word count ÷ 150)`; out of range rejects the batch; legacy summary fill has a floor of 1.
- **Granularity and plain description**: one complete dramatic event per point, described in text disclosure order with actions and results, without evaluation or framework words (write "the protagonist defeats the opponent in three moves", not "demonstrates strength"). Quotes are reserved for key turns or lines, at most 8 per chapter.
- **Format and enums** (use one value from each list): P line has six segments `Type: X | plain description | Characters: … | Location: … | Objects: … | Time: …`, next line `Theme tags: X | Tone: Y` (English colon).
  - Type: Turning point / Information reveal / Conflict / Resolution / Setup / Action / Dialogue / State change
  - Theme tags: Romance / Family / Friendship / Power / Money / Growth / Revenge / Suspense / Comedy / Action / Slice of life / Other
  - Tone: Tense / Light / Sad / Hype / Payoff / Sweet / Warm / Horror / Oppressive / Other (Payoff = face-slap/revenge/cathartic reversal; Hype = struggle/battle; Sweet = romance/attraction; Warm = family/friendship; Horror = eerie/uncanny; Tense = unresolved; Oppressive = despair/crushed; off-table feelings map to the nearest value or Other)
- **Plot threads**: continue an existing goal with the previous batch's ID and mark `open` while unsettled; do not force a plot thread out of a transition with no situation change.
- **Pre-commit check**: one input mode aligned with the plan range; each chapter has exactly one marker pair, plot points are continuous and valid, no placeholders; when chapter blocks exist, verify line counts by regex (or let `commit` validate): `^P[0-9]+ \*\*[^*]+\*\*: ?Type:`, `^Theme tags`, and the ten chapter-level fields `^\*\*(Summary|Cause and effect|Key action|Outcome|Characters involved|Information changes|State changes|Three-axis pacing|Chapter-end hook|Evidence)\*\*:`; all counts must match the P lines, and chapter-field count must equal 10 × chapters in the batch.
