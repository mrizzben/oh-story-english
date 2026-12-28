# Style and Reference Conflict Ruling

Before drafting prose, rewriting, de-AI polishing or reviewing, decide which style requirements apply this pass; the main session and subagents share the same ruling.

## Precedence and boundaries

- **Expression precedence**: **current request > this book's style/setting > preferences passed from the writing flow > main benchmark style > genre pack and general defaults**. Sentence length, POV, punctuation, dialogue layout, direct emotion, figurative language and endings all follow this order; default rules never override an explicit author choice.
- **Facts and expression are separate**: style never changes established events, known facts, information reveal boundaries, word-count ranges, file structure or the tracking protocol. When shifting to limited POV, do not invent new observations or experience for the POV character.

## Loading and whitelist

1. Locate the book directory (long fiction: the parent of novels/{Book}/manuscript/; short fiction: the folder containing short-stories/{Title}/draft.md). Read the book style file {book}/settings/style.md for long fiction or the style section of {short-book}/setting.md for short fiction. Continue normally if the file is missing; if a summary conflicts with the full text, the full text wins.
2. Reuse the preferences and `style_resolution` passed by the caller (active requirements, overridden clauses, fact boundaries), pass them unchanged to the writer and prose reviewer, and include the full style file path.
3. **Book-level whitelist `.deslop-whitelist`**: UTF-8, one literal span from the original per line (`#` starts a comment, no regex, never inherited from parent directories), with a preceding line `# Source: ...; purpose: ...` for each entry. Register only sentences or patterns the author explicitly adopts. Dialogue `…` and narration `—` in both long and short fiction are preserved by default and need not be registered; do not use generic words to disable a whole category. The whitelist exempts only style findings for that span; facts, word counts, engineering terms and truncation are still checked.
