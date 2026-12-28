# How to remove AI flavor from fiction: the Oh Story method

De-AI revision looks at how sentences are built, where the prose spends its attention, and whether a character's actions have a basis. Oh Story (`zenstory-ai/oh-story`, MIT) `/story-deslop` checks all three layers by default, then revises according to the author's authorization. It works standalone or as a targeted pass inside the long-form and short-form writing workflows.

Before revising, read the current requirements and the book's style. Quiet scenes, clipped dialogue, direct interiority and narrator commentary all need to be judged in their concrete context.

## What each of the three layers looks at

| Layer | Common problems | What to check when revising |
|---|---|---|
| Expression | Staccato sentence fragments; long sentences that broadcast items one by one; stock words, formulaic lines and every character sounding the same | Organize information around actions, tie conditions and causes into the action, restore how the character would speak in this moment |
| Narrative focus | Unimportant process shown beat by beat while the key confrontation is summarized in one line; details that only name the emotion again | What the scene needs to accomplish, which process the reader must experience, which repetitions can be compressed |
| Story causality | A character changes their mind out of nowhere, a result arrives before its conditions exist, someone knows information they should not have | Whether the original text or established design supports the choice, change and result; what basis is missing |

The three layers do not always fail together: clean sentences can still be badly unbalanced or break causality, so zero script hits cannot replace a full read. The three-layer method (expression, focus, story) is in [the de-AI three-layer guide](../skills/story-deslop/references/deslop-guide.md).

## Fix telegraphic style first, then stock phrasing

Telegraphic style includes both one-action-per-sentence fragments and long sentences that line up location, responsibility and condition with commas. Merely adding subjects, swapping punctuation or gluing sentences together often just turns a short list into a long list. Revise to separate primary from secondary information so the reader follows the character through the action; keep deliberate short sentences and pauses in tense moments.

Recurring English tells — "not just X, but Y", "a testament to", "a symphony of", "little did she know", "in that moment", "let out a breath she didn't know she was holding", overused em dashes, paired micro-reactions — along with patterns and full-passage samples live in [the phrase signal index](../skills/story-deslop/references/banned-words.md). These are pointers only: a hit still needs a context check for repetition, vagueness or mismatch with the book's voice. Do not replace every emotion word with a micro-action like lowering eyes or clenching a fist, and do not delete necessary modifiers that distinguish things or carry continuity.

## The actual workflow

1. **Read the text and its basis.** Read the whole passage, check relevant earlier prose, settings and design as needed, and examine all three layers. Run the local pattern pre-check first; its hits are for locating problems only.
2. **Find where reading stalls.** For each issue, record the location, the exact break and the smallest fix; sort into three groups: directly fixable, insufficient material, needs plot reordering. Validate the story's conditions first, then adjust focus and phrasing.
3. **Revise within authorization.** Normal de-AI revision directly fixes expression, restores connections that were already there, and adjusts the level of detail for established content. When adding events, motivations, conditions or changing results and reveal order, present the minimal proposal and let the author decide first. An authorized rewrite can be completed directly.
4. **Read back and re-scan.** Read the full scene against the original and the authorization, check facts, choices, causality, emotion and spatial direction, then run the file scan again. If it still reads like a dialogue outline or an itemized ledger, expression is not fixed yet.

If the author only wants detection, deliver diagnosis without changing the text. If they name a passage or a problem type, fix only that scope and mention out-of-scope issues in passing. Detection categories or issue names (stock phrasing, emotion, rhythm, dialogue, endings, explanation and arrangement) can also scope a check; see [Scoping by detection category or issue](../skills/story-deslop/references/deslop-guide.md) for the mapping. Scope does not indicate severity.

## When to delete and when to keep

Paragraphs with no narrative function can be deleted whole; there is no fixed deletion ratio. Keep foreshadowing, causality, character choices, emotional experience and reveal order; when a key process is under-written, expand the confrontation or setup that was already there. Total word count still follows the author's range.

Include logic holes in the diagnosis: restore connections that already exist in the original or established design; when material is missing, mark it unknown, and when plot must change, list options and their downstream impact. Never invent evidence, conflict or character history to paper over a gap.

## What the script does

Run the local pre-check from the `story-deslop` skill directory; file arguments use absolute paths:

```bash
node scripts/check-ai-patterns.js --check --mode=auto --fail-on=review_required <absolute path to prose file>
```

The script supports `--mode=auto|long|short` to calibrate short-paragraph, emotion-expression and narrative em-dash thresholds by form (short-form's dense emotion, dialogue and contrast pacing are protected separately by [the short-form de-AI override table](../skills/story-deslop/references/short-deslop.md), where short-form narrative em dashes are advisory only), and `--respect-skip` for the chapter-opening skip marker. Recent English calibrations also include long-form idle-prop decoration density (`idle-prop-decoration-tic`), English overused phrases, short-form plastic reactions and natural-paragraph breathing notes.

The detector cannot judge whether the whole story holds up. Pattern rules have two tiers, `review_required` and `advisory` (strict blocking needs `--fail-on=review_required`; `--fail-on=blocking` exits 0 for pattern-only hits). Expression hints must be checked in context. In the writing workflow, `review_required` hits are fixed while preserving intent and re-scanned first; lines the author explicitly wants and that genuinely work can be passed in long-form via `storyctl.js` `--ack <rule-id>:<reason>` or `--ack-all <reason>` with a short rationale, or whitelisted at book level for long-term use.

External AI-detection reports only help locate problems that map back to the text. The skill does not promise detector scores and does not game them with padding, typos or broken punctuation.

## Related

- Triggers: `/story-deslop`, or just say "This reads too AI-written."
- Long-form and short-form writing use the same expression, focus and story methods as de-AI revision; end-of-chapter targeted fixes and standalone full diagnosis each follow their own scope.
- `/story-review` reviews plot, characters and logic without grading prose surface, noting prose-check counts only at the end of its report; finish story decisions before polishing with `/story-deslop`.
- Site revision examples (before/after): https://zenstory.ai/oh-story/revise-ai-prose
- Repository: https://github.com/zenstory-ai/oh-story
