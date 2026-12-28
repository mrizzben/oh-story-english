# Chapter-Outline Reverse-Engineering Rules and Template (Long-Form Import)

This file is the body of the batch chapter-outline task brief; `build_outline_brief.js` inserts it whole and it is not loaded separately.

## Reverse-engineering principles

- For each chapter in this batch, reverse-engineer `outline/chapter-XXX.md` from that chapter's summary highlights in the task brief; when a highlight says the summary did not record something yet you must write real content, look back at the relevant paragraphs of that chapter's manuscript to add evidence; do not change the manuscript.
- Write the word target from the measured historical length in the task brief (the actual length under `visible_words_v1`); it is not a new creative target, and you must not estimate it yourself.
- For `Story arc`, take the card in the task brief's "Volume outline story-arc cards" whose chapter range covers this chapter: write that arc's name and what this chapter does inside the arc, without a unit ID; when the step within the arc cannot be determined, write `[to be filled]`.
- Fields such as hooks, scenes, cast relationships and information gaps, and subplots/relationship lines that cannot be reliably determined from the source summary are marked `[to be filled]`; reverse-engineer only the evidence-backed blueprint and do not invent relationships or subplots to fill fields. For already-written historical chapters do not write "this chapter must not reveal"; **Target emotion and Protagonist goal / key choice must never be left as `[to be filled]` (otherwise running `check-outline-contract.js` reports an error and blocks even without `--strict`)**.

## Field mapping

| Summary field | Chapter outline field | How to convert |
|---|---|---|
| Key events + Outcome | Core event | Merge into "who takes what action -> how the situation changes"; when a legacy summary lacks `Outcome`, use `Key events` only |
| Chapter word count | Word target | Write the measured `actual` from the task brief (no need to write the word metric) |
| `Tone:` + State changes | Target emotion | Combine beat tones (tense / light / sad / hype / payoff / sweet / warm / horror / oppressive / other) with state changes, summarized as "before state -> after state"; must write real content |
| Key events + protagonist actions | Protagonist goal / key choice | What the protagonist wants this chapter, and what judgment or choice they make; must write real content |
| Story arc | Story arc | Take the card whose chapter range covers this chapter; write the arc name and what this chapter does in it (compare the card's "How this arc plays out"); write `[to be filled]` if undeterminable |
| Previous chapter's chapter-end hook | Opening hook | The wait left at the end of the previous chapter and picked up at the start of this chapter; the first chapter of a batch uses the previous chapter's chapter-end hook given in the brief; Chapter 1 or no evidence writes `[to be filled]` |
| Payoff-type plot points | Payoff | Infer from plot point types; when this chapter has no payoff-type plot point write "No explicit payoff" |
| Plot point setup, development, turn, climax + causality | How the chapter moves (Setup / Development / Turn / Climax / Ending) | Summarize in plot point order and use the causal chain to correct Setup and Turn; write `[to be filled]` when evidence is insufficient |
| Location/character shifts | Scenes (optional) | When the summary has clear scene boundaries, list each scene's location, present characters, and what changes; write `[to be filled]` when unclear |
| Main plot / subplot / relationship threads | Plot threading (Main plot / Subplots and relationship lines) | Reverse-engineer from the story-arc index and summary; write "None" or `[to be filled]` without evidence, never fabricate |
| Involved + State changes + Information changes | Cast and relationships | `Involved` gives candidate characters and key objects; `State changes`/`Information changes` record only evidenced before/after changes and information gaps, missing ones write `[to be filled]` |
| All plot points | Beat sheet | Fill the table row by row from the brief's "title | type | tone" (# / Beat / Purpose); keep original order, unknown writes `[to be filled]` |
| Chapter-end hook + Outcome | Ending and hook | Ending writes the concrete action or image the source ends on; chapter-end hook writes the wait left at the chapter end; mark `[to be filled]` only when the summary did not record it |

## Chapter outline template

Reverse-engineering version: field names correspond one-to-one with the long-form writing chapter-outline template (field descriptions, and which fields scripts read by name, follow the long-form template); only the filling method changes to "reverse from summary, write `[to be filled]` without evidence". When renaming fields, change both sides together; the outline checker is shared by both sides.

```markdown
## Chapter outline (Chapter N)

### Chapter N: {chapter title}
- Core event: {extract from summary}
- Word target: {measured chapter words} words
- Story arc: {arc name this chapter belongs to; what this chapter does in the arc; write [to be filled] if undeterminable}
- Target emotion: {before state -> after state, summarized from tone and state changes; not just one emotion word; must write real content}
- Protagonist goal / key choice: {what the protagonist wants and what judgment or choice they make in the source; must write real content}
- Opening hook: {the wait left at the end of the previous chapter and picked up at the chapter start; Chapter 1 or no evidence writes [to be filled]}
- Payoff: {infer from plot points; write "No explicit payoff" when this chapter has none}

#### How the chapter moves
- Setup: {summarize from plot points; unknown [to be filled]}
- Development: {summarize from plot points; unknown [to be filled]}
- Turn: {summarize from plot points; unknown [to be filled]}
- Climax: {summarize from plot points; unknown [to be filled]}
- Ending: {the concrete action/image/line the source ends on; unknown [to be filled]}

#### Scenes
- Scene 1: {location, present characters, what changes; write [to be filled] if no clear scene boundary}
- Scene 2: {same as above; add or remove per actual scene count}

#### Plot threading
- Main plot: {reverse-engineer from story-arc index/summary}
- Subplots / relationship lines: {write only with evidence; otherwise "None" or [to be filled]}

#### Cast and relationships
- Appearance order: {order characters/factions/key objects appear in the summary}
- Relationships and information gaps: {who knows what, who misjudges what, relationship changes before/after; unknown [to be filled]}

#### Beat sheet
| # | Beat (who does what) | Purpose |
|---|---|---|
| 1 | {} | {write [to be filled] when purpose is unknown} |

#### Ending and hook
- Ending: {the concrete action or image the source ends on; next-chapter drive; unknown [to be filled]}
- Chapter-end hook: {the wait left at the chapter end; write [to be filled] if the summary did not record it}
```

One file per chapter, filename `outline/chapter-XXX.md` (zero-padded 3 digits, same number as `manuscript/chapter-XXX.md` or `manuscript/chapter-XXX-title.md`).
