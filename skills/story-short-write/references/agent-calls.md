# agent-calls.md: Delegating to the narrative-writer

> Read only when the author explicitly asks to delegate drafting or polish/deslop to `narrative-writer`; direct writing and deslop do not read this.

Only the content boundaries below are passed to `narrative-writer`; dispatch fields follow the host mapping at the top of `SKILL.md`.

## 1. Delegate drafting

The writer cannot see this skill's `references/`; put the following in the prompt before calling:

- **Basics**: project dir, output file `draft.md`, section numbers for this batch, target emotion, `setting.md` (with opening hook draft and platform tone) and the matching rows of `section-outline.md`.
- **Genre pack and voice samples**: run `node {skill root}/scripts/slice-genre-pack.js --stage write --project {short-story dir}` (add `--no-examples` when the sole main benchmark has same-genre source slices) and paste back the prose techniques, pitfall checks and sample slices directly; do not paraphrase by hand.
- **Hard format and short-form craft**: default first person, short mobile-friendly paragraphs (single newline, no blank lines), dialogue on its own line and weighted by platform (confrontation-heavy platforms run on direct face-offs; playful or mystery stories may lean on interior banter or deduction), periods in narration with few exclamation marks or dashes, no meta words.
- **Preferences and split of work**: the author's current request and author-preference query output `lines` (fill one line in the prompt: `\nAuthor preferences: {lines, or none}`); make clear the writer should prioritize voice, plot and format first, and full automated scans are the caller's closing job. Reformat the returned result into `draft.md` per `SKILL.md`.

## 2. Delegate polish and deslop

Only when the author explicitly asks for an edit pass, delegate `narrative-writer`, declare `Task description: review + remove AI smell` in the prompt and include:

- **Length mode**: `short (--mode=short)`, must read the short-form selling-point protection in the writer reference (short deslop override rules).
- **What to fix**: only `review_required` hits and the 5 real AI smells (officialese / long preaching, chicken-soup and movie-voiceover endings, useless fabric/outfit/decor/greasy words, pure-action fragments and restatement, engineering jargon).
- **What to keep**: never weld single-line short paragraphs into long blocks, never delete first-person plain emotion, banter, spoilers, onlooker shock, villain sneering lines or natural punctuation; do not change main events or the final comeuppance.
- **Return standard**: reread changed passages and adjacent section transitions, state what changed and why it was kept; if the word count is off, report honestly.
