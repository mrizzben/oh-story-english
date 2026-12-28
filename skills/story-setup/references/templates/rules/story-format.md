---
paths:
  - "**/manuscript/**"
---

# Story Format Rules

Prose formatting rules. POV, dialogue punctuation, and paragraph length follow the author's request and the book's style (`settings/style.md`, or the current request if absent); headings and line breaks still follow the rules below. Never use a fixed paragraph count or word count as the standard.

## Hard rules

1. **No mechanical paragraphing or walls of text**: in long-form prose, break paragraphs by dramatic unit—usually 1–3 sentences of connected narration, with short standalone dialogue lines and very short isolated sentences for breathing room. Do not chop continuous action into evenly sized short lines sentence by sentence, and do not cram several actions, clues, or POV shifts into one wall of text. Full reasoning, atmospheric pressure, and longer emotional chains may keep a slightly longer paragraph.
2. **No blank lines between paragraphs by default**: adjacent paragraphs in chapter prose use a single newline `\n`; do not add extra blank lines `\n\n` (keep them only for platform rules or deliberate scene-break spacing).
3. **Avoid mechanical dialogue tags**: replace high-frequency or formulaic "he said", "she said", "he smiled and said" with context or action that has consequences; don't force teacup-sipping or eyebrow-raising micro-actions just to drop a tag. Plain "said" used sparingly is fine.
4. **No stacked description blocks**: interleave description with action, dialogue, or new information; don't pile pure description in a row.
5. **Follow the POV convention**: stay anchored in the current POV within a scene, and never jump into several characters' heads without a trigger. Independent scene breaks (e.g. a deliberate hard cut) that switch to an opponent, a powerful figure, or a love interest follow the book's settings and genre.
6. **Avoid excessive subject repetition**: within one action chain, don't repeat the protagonist's name in consecutive sentences or paragraphs unnecessarily; name them at a paragraph start or when the subject resets, use pronouns, action continuation, or sensible omission inside the paragraph, and name them again at a key turn.

## Formatting rules

- Put dialogue on its own line; keep action beats before or after that character's line. Unless another convention is agreed, default to English curly double quotes `“…”` (nested `‘…’`), used consistently throughout the book.
- Divide paragraphs by dramatic unit, beat, emotion, or action.
- Chapter headings follow the project's existing format; if unspecified, use `## Chapter N: Chapter Title`, with one Markdown blank line after the heading.
- Do not use `---`, horizontal rules, or extra blank lines inside chapter prose.

## Examples

### Correct — natural paragraphing by dramatic unit
```
Harper raised her hand, mana spilling from her fingertips. The barrier ahead split with a thin crack, and splintered light spread like a spiderweb.
She clenched her jaw and pushed harder; her whole arm started to shake.
```
Continuous action and immediate change share a paragraph; a new emotional beat starts a new line, with only one `\n` between paragraphs.

### Wrong — multiple beats crammed into one paragraph
```
Harper raised her hand mana spilled from her fingertips the barrier ahead cracked light like a spiderweb spread out she clenched her jaw and pushed harder her whole arm shook finally the barrier shattered and shards flew everywhere.
```
Multiple actions, clues, and outcomes are mixed into one paragraph, so the reader has nowhere to pause at the key change.

### Correct — dialogue led by action
```
Harper slammed her cup onto the table.
“What exactly are you trying to say?”
Ethan didn't answer. He just looked out the window.
```
The dialogue is introduced by action and context, avoiding high-frequency formulaic tags.

### Wrong — stacked dialogue tags
```
Harper slammed her cup onto the table.
She said: “What exactly are you trying to say?”
Ethan didn't answer; he sighed lightly and said, staring out the window.
```
Using “said” and “sighed” back to back in one exchange is stacked formulaic tagging; replace the tags with action.

### Correct — no extra blank lines after the chapter heading
```
## Chapter 2: Undercurrents

When Ethan pushed the door open, three people were already sitting inside.
Harper sat in the far corner, a slip of paper pinched between her fingers.
```
Only one blank line separates the `##` heading and the body (required by Markdown); prose paragraphs have no blank lines between them.

### Wrong — extra blank lines between paragraphs
```
## Chapter 2: Undercurrents


When Ethan pushed the door open, three people were already sitting inside.


Harper sat in the far corner, a slip of paper pinched between her fingers.
```
Extra blank lines (`\n\n`) between paragraphs break the tight rhythm.
