# Short-Form Format and Section Structure

> This file defines the default manuscript delivery format for **short fiction** (a single-file `draft.md`); explicit requirements from the user or target platform take precedence. For long-form prose format see the long-form writing reference; do not apply this file to it.

---

## Section markers

Choose by target platform; when unspecified, use the short-form default:

| Format | Platform use | Example |
|------|----------|------|
| `### 1.` | short-form default, mobile serial platforms | `### 1.` `### 2.` `### 3.` |
| `### Section 1` | platforms or project conventions that name sections | `### Section 1` `### Section 2` |
| `### Chapter 1` | platforms or project conventions that label chapters | `### Chapter 1` `### Chapter 2` |

**Rule**: use one format throughout; do not mix.

---

## Paragraph format

- **Mobile short paragraphs**: short fiction is read fast on a phone, so action beats and dialogue go on separate lines, punchlines and emotional hammer lines stand alone, and ordinary narration changes paragraph every one to three sentences (group natural action-causality into the same paragraph, **neither forcing a wall of text nor fragmenting into staccato one-line pure-action sentences**). Adjacent paragraphs **default to a single newline `\n`**, with no leading spaces or tabs.
- **Length thresholds**: a short paragraph is at most about 18 words; a long paragraph over 60 words reads as a wall on mobile; a single stretch of dialogue over 30 words should break into beats with action or a new line. Average sentence length should stay comfortable to scan on a phone; watch for period-only monotony and runaway run-on sentences.
- **Subject and address rhythm**: default to first-person "I" present narration (follow the settings when they say otherwise); name the subject at paragraph openings, scene transitions, multi-character scenes or wherever it could confuse; mix pronouns and ellipsis naturally within one action chain, and name again at key turns or emotional bursts.

---

## Dialogue format

| Format | Platform use |
|------|----------|
| `“Speech…”` | short-form default (preferred) |
| Project- or platform-specified quotes | follow the target platform or `setting.md` |

- Dialogue **stands on its own line** and is not embedded in a narration paragraph; default to English curly quotes `“…”` (nested `‘…’`), and keep alternative conventions when the project specifies them (do not change them when `quote-mode keep` applies).
- Replace high-frequency formulaic tags ("he said", "she said") with context or consequential action; do not force cup-sipping or eyebrow-raising micro-actions just to avoid a tag; a plain "said" may stay at low frequency and can be omitted when the speaker is clear in two-person dialogue.

```
Correct (separate lines; a plain "said" may remain at low frequency):
Harper set the cup down.
“You should go,” she said.
Ethan did not move.
“I said, go.”

Incorrect (dialogue embedded in a narration paragraph):
Harper set the cup down and said, “You should go.” Ethan did not move, and she added, “I said, go.”
```

---

## Tone punctuation spectrum

Punctuation serves tone, a character's speaking style and emotional rhythm:

| Tone / function | Punctuation strategy | Guardrail |
|---|---|---|
| Oppressive / calm / restrained | periods, commas, colons; join action and judgment into one sentence with commas, land the judgment on a colon | no artificial exclamation marks; restraint does not mean flat periods on every line |
| Questioning / testing / rhetorical | question marks + short follow-up fragments, paired with an action pause | avoid ending every line with `?` |
| Surprise / burst / payoff | 1 exclamation mark at a real burst, sparingly, never stacked | no `!!!` or paragraph-long shouting |
| Hesitation / beat / panel | dialogue trailing off, panel cues and occasional gaps with an ellipsis `…`; ordinary stops or changes of mind with a comma | no stacked ellipses in narration |
| Interrupted / drawn out / beat turn | dialogue inside quotes ends in `—` or `…`; short narration avoids `—`, used sparingly only at key reversals or system prompts | no em-dash spam in narration; repair malformed dashes |
| Information reveal / judgment landing | colon, semicolon or single-sentence paragraph to create a landing | keep it mobile-friendly; no essay-style semicolon chains |

- Strong characters often close on short sentences, testing characters ask more questions and leave half-sentences, and only broken characters use a few exclamations/trailing ellipses; short-form narration normally uses periods and few exclamation marks, reserving `!` and `?` for dialogue clashes and emotional bursts; an ellipsis `…` is not stacked in narration, and the standard `—` is kept inside dialogue and at the rare reversal beat. Revision focuses on **period-everywhere prose** and **random punctuation stacking**.

---

## Section structure

- Split sections with one uniform marker (`### 1.` / `### Section 1` / `### Chapter 1`); an optional opening hook is first-section content and carries no "Lead" label; the opening one or two paragraphs enter the conflict or action directly. On serial platforms with a paywall, a `Paywall point: Section N` marker may mark a strong section-end cliffhanger around one-third to 44% (32%-44%) of the story; when the project has no paywall point line, skip paywall-ratio checks.
- **Length and cliffhanger**: the opening free sections (sections 1-3) each focus on 1 core scene and keep length from spilling past the paywall line; on serial platforms land the strong paywall cliffhanger where the story reaches about one-third to 44% (32%-44%); middle and late sections follow the matching genre pacing (see short-form writing or the quality tables), and the ending echoes opening objects or lines. Section length follows beats; there is no uniform minimum word count. Default whole-story length is 5,000-9,000 words across 6-8 sections, each 600-1,200 words (platform ranges: Amazon Short Reads 1,500-5,000; magazines 1,500-7,500; serials 5,000-12,000).
- **Cross-section linkage**: a non-final section ends on an unfinished action, a card about to turn, the condition of a line or a sudden anomaly; the next section's first sentence picks up the previous result directly, without scenery filler.

### Inside a section

1. **Clear progression and four beats of major scenes**: each section contains a clear conflict action, dialogue jab or situation turn (changing risk, information, relationship or leverage; do not pad event counts); no opening with pure flashback or looping in place; major scenes such as the opening setup, paywall point, climactic payoff or comeuppance unfold as "hint/anomaly -> misreading or initial reaction -> pressure/obstacle -> card turned and second reaction", never straight to the result in two lines (ordinary or light transition sections exempt, move through in passing).
2. **Dialogue-driven and direct emotion**: strong conflict scenes push plot mostly through dialogue (comic or suspense sections may use much first-person monologue); core clashes enter quotes directly (no indirect "he said..." summary) with first-person dry commentary or mental calculation; transitions are one line.
3. **Mobile short paragraphs**: action beats and dialogue on separate lines, punchlines alone, ordinary narration breaking every two or three sentences; avoid a wall of text.

---

## Hard format floors

These rules follow the priority at the top of this file (punctuation preferences may be overridden by an explicit style convention in this short story's settings file):

1. **Single newline between paragraphs and no indentation**: adjacent prose paragraphs default to one newline `\n` (no extra blank lines `\n\n`, except around section markers or deliberate scene breaks); do not use leading spaces or tabs for indentation.
2. **No Markdown in prose**: outside the uniform section markers (such as `### 1.`), prose paragraphs do not use `**`, `*`, `#`, `---` or other Markdown syntax.
3. **No writing-process terms in prose**: section numbers may appear only in section markers or outlines. Narrative, dialogue and internal monologue must not contain writing-process terms such as `chapter \d+|last chapter|previous chapter|this chapter|earlier|later|foreshadowing|outline|reader`; use concrete in-world events or relative time the characters can perceive instead (ordinary life roles such as "the master of the house" are fine; contextual exceptions apply when a meta/system story discusses "protagonist/antagonist", or a character genuinely discusses authors and readers).
