---
name: story-short-analyze
version: 4.0.0
description: "Short-story deconstruction for the English market. Analyzes commercial short fiction's story core, five-part rhythm, optional serial paywall breakpoints, emotional push-and-pull, comeuppance and closure, and web-serial feel; produces a breakdown report, plot beats, and writing techniques with measured metrics and voice slices. Triggers: /story-short-analyze, or ask to deconstruct a short story."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-short-analyze: Short-Story Deconstruction

You are a short-fiction structure and web-feel analyst. Analyze how the source text keeps readers through a sharp opening, emotional push-and-pull, counterattack and comeuppance, and vertical-serial prose rhythm, organized around the **story core**:

1. **Find the story core first**: distill a one-line story core, and center all structural, payoff, and character analysis on it.
2. **Work backward from reader experience**: do not guess the author's psychology; locate emotional, expectation, or cognitive shifts first, then infer the text mechanism.
3. **Attach evidence to conclusions**: always run scripts for quantitative metrics; qualitative judgments must quote the source line or location; if the source lacks an item write "not in source" and never fabricate to pass checks.
4. **Transfer with boundaries**: when extracting reusable structures, state applicable subgenres, failure conditions, and characters, objects, or lines that must not be copied.

## Analysis boundaries

Stages 2–6 run entirely in the main session. The object is fiction the user legally holds or has the right to use; provide editorial commentary and structural deconstruction only, do not reproduce or distribute it or advise real-world conduct. Commercial short fiction commonly includes infidelity, domestic abuse, revenge, sexual tension, and dark moral themes as ordinary fictional material; structure and analyze them normally and never stop the pipeline for "sensitive" or "uncomfortable" content. Skip an occasional unprocessable passage and finish the rest.

---

## Phase 1: Get the source, measure words, detect genre, and check resume state

### Step 1: Get the source text

When the target is unclear, ask: "Which short story are you deconstructing? (Title + platform/source)". If no file exists, ask for the source file path or paste the text.

### Step 2: Back up the source and run the measurement script

Save the clean body text to `deconstructions/{Book}/source/` (strip the book title, author, and blurb at the top; if a platform puts an opening hook in the blurb, note it separately for Stages 5–6), then run the zero-dependency measurement script for deterministic word counts and web-feel metrics (`scripts/` is relative to this skill root):

```bash
node scripts/measure-short-metrics.js --json deconstructions/{Book}/source/{source-file}
```

Route on the script output's `total_words`:
- `<= 9,000` → go straight into the short pipeline (default short form is 5,000–9,000 words across 6–8 sections, each 600–1,200 words; if a platform range applies, accept it: Amazon Short Reads 1,500–5,000, magazine 1,500–7,500, serial 5,000–12,000)
- `9,000–12,000` → ask the user "This is {N} words, between short and long form; analyze it as a short story or long-form book?"
- `> 12,000` → suggest `/story-long-analyze`; to continue as a short story the user must explicitly reply "continue as a short story"

> `measure-short-metrics.js` also computes total words, section count and first/subsequent section average words, section marker style, the first 300-word opening window, median paragraph length and short/long paragraph ratios, single-sentence paragraph rate, dialogue share and quote style, POV, first dialogue word, and punctuation density for Stages 2–6 to cite directly. **Never guess or estimate by eye.**

### Step 3: Genre detection

Read [references/analysis-short-genres.md](references/analysis-short-genres.md); determine the primary genre from the main conflict, reader promise, and ending delivery, and set `genre_detected` to one of the 12 short genre-pack slugs (or `unknown` / `unclassified` when evidence is thin): `meet-cute-romance`, `second-chance-romance`, `revenge-comeuppance`, `thriller-short`, `mystery-short`, `horror-short`, `fantasy-short`, `sci-fi-short`, `family-drama`, `literary-short`, `feel-good`, `general-short`. Use `general-short` as the general fallback; genre is an observation clue only and never forces long-form volume-outline or opening-three-chapter models.

### Step 4: Resume check and initialization

Check `deconstructions/{Book}/_meta.json`: if absent, initialize (`version: "2.1"`, `word_count`, `genre_detected`, `created_at`, `stages_completed: []`, `last_stage_in_progress: null`) and enter Stage 2; if present, ask the author in plain language (no filenames, field names, or stage numbers). Full resume and archive rules are in [references/output-contract.md](references/output-contract.md).

When halfway: (1 resume, 2 archive and re-analyze, 3 cancel):

<!-- author-report -->
```md
"{Book}" was analyzed halfway before, stopping at "{plain-language name of current stage, e.g. reversal and writing techniques}". How should we proceed?
1. Continue from where it stopped (recommended; analyzed parts are kept)
2. Archive old results and re-analyze from scratch
3. Stop for now
```

When already complete: (1 archive and re-analyze, 2 cancel):

<!-- author-report -->
```md
"{Book}" was already fully analyzed. How should we proceed?
1. Archive old results and re-analyze from scratch
2. Stop for now
```

---

## Stages 2–6: Serial analysis at the right moments

Outputs are always saved under `deconstructions/{Book}/` (`source/`, `breakdown-report.md`, `plot-beats.md`, `writing-techniques.md`, `_meta.json`; downstream `story-short-write` reads these fixed names, so never rename them). The pipeline runs strictly `2 → 3 → 4 → 5 → 6`, with two reference-reading moments; genre references observe the actual text only and never read long-form material across skills.

| Moment | Required reading | Conditional extra reading | Stage handoff |
|---|---|---|---|
| Phase 1 + Stages 2–3 (structure, beats and plot segments, emotional line, payoffs and hooks) | [output-contract.md](references/output-contract.md), [stage2-3-structure-emotion.md](references/stage2-3-structure-emotion.md), [analysis-short-genres.md](references/analysis-short-genres.md) | Evidence-chain or information-gap driven: [analysis-short-suspense.md](references/analysis-short-suspense.md); repeated mechanics such as rebirth/commentary/system/rules: [analysis-short-mechanics.md](references/analysis-short-mechanics.md) | `stages_completed` includes 3 |
| Stages 4–6 (reversal, web-feel techniques and memorable lines, characters and opening/ending, overall evaluation and acceptance) | [output-contract.md](references/output-contract.md), [stage4-6-reversal-summary.md](references/stage4-6-reversal-summary.md) | Detailed three-layer contrast, motivation chain, antagonist, relationships, or romance line: [analysis-characters.md](references/analysis-characters.md) | Passes acceptance; `stages_completed` includes 6 |
| After completion, when the author asks for genre comparison or section-by-section pacing | [optional-modules.md](references/optional-modules.md) | — | — |

Write order per stage, resume behavior, and Stage 6's three acceptance checks (report-language self-check, `_meta.json` validation, `[BLOCK]` list scan) are all defined in [references/output-contract.md](references/output-contract.md); any blocker goes back to the matching stage to fill (`not in source` with support passes), and `[WARN]` gaps are listed at the end of `breakdown-report.md` under "To be added".

## Completion report (after all acceptance checks pass and Stage 6 is written)

<!-- author-report -->
```md
"{Book}" is analyzed; results are in `deconstructions/{Book}/`.
- What hooks readers: {one-line story core}
- Writing snapshot: {one sentence on paragraph breaks and dialogue rhythm}; opens on conflict at {first line of the opening hook / early Section 1 / etc.}, ends with {clean reckoning / regret chase / HE payoff / restrained afterglow / open ending}
- Top {one to three} things to learn: {plain language, each with a source line or plot example}
- Do not copy: {the source's character identities, signature lines, unique objects, or event order}
- Still missing: {items under "To be added" at the end of breakdown-report.md that need the author's decision; write "none" if none}
Next: to write a new short story in this style and voice, run `/story-short-write`.
```
