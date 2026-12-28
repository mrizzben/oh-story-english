# Output Contract, Acceptance Checklist, and Report Expression Standards

> The single standard for `story-short-analyze` outputs and acceptance. Read at both moments; downstream `story-short-write` reads the fixed files `breakdown-report.md`, `plot-beats.md`, `writing-techniques.md`, `_meta.json`, and `source/`, so never rename them.

## Output directory and Stage → file mapping

```
deconstructions/{Book}/
├── source/               # source-file backup (kept on re-analysis)
├── breakdown-report.md   # Stage 2–6 synthesis report
├── plot-beats.md         # fine-grained beats + plot units and plot chains
├── writing-techniques.md # metrics table + 3 source slices + core techniques + memorable lines + core scenes + pitfalls
└── _meta.json            # metadata and count summary (v2.1)
```

Optional additional files when useful: `concept.md`, `core-setting.md`, `character-map.md`, `cast-list.md`.

| Stage | Name | Saved file | Core output |
|---|---|---|---|
| 2 | Structure, beats, and plot units | `breakdown-report.md` + `plot-beats.md` | Genre, story core (core emotional movement + 80/20), synopsis, five-part structure, timeline; beats and plot units / plot chains |
| 3 | Emotional line and payoffs | `breakdown-report.md` | Emotional curve, burst points (first 40% vs. last 60%), five-part expectations, hooks and optional serial paywall breakpoint |
| 4 | Reversal and writing techniques | `breakdown-report.md` + `writing-techniques.md` | Main reversal / comeuppance and pre-twists; metrics table + 3 source slices + core techniques + memorable lines + core scenes |
| 5 | Characters and opening/ending | `breakdown-report.md` | Characters and public/hidden relationships, opening hook and opening, ending and echo, hook payoff check |
| 6 | Overall evaluation and counts | `breakdown-report.md` + `writing-techniques.md` + `_meta.json` | Five-dimensional evaluation, main structure, submission layer, source weaknesses (top 1–3 pitfalls also added to Pitfalls), reusable structures, and counts |

## `_meta.json` schema

```jsonc
{
  "version": "2.1",
  "word_count": 7200,                   // total_words measured by measure-short-metrics.js
  "genre_detected": "family-drama",     // one of the 12 short genre-pack slugs, or unknown/unclassified
  "created_at": "{ISO8601 UTC}",
  "stages_completed": [2, 3, 4, 5],
  "last_stage_in_progress": null,
  "structure_counts": {                 // written once at Stage 6; be truthful, may be 0
    "beats": 5,                         // actual number of five-part beats (>=1)
    "hooks": 6,                         // valid hooks (Stage 3)
    "setup_clues": 3,                   // reversal setup clues (Stage 4; 0 if no reversal)
    "character_archetypes": 2,          // characters with contrast (Stage 5)
    "reusable_structures": 2,           // reusable structures (Stage 6)
    "reversal_type": "Information Reversal", // Perspective Reversal / Identity Reversal / Motive Reversal / Timeline Reversal / Information Reversal / Cognitive Reversal / No Reversal
    "plot_units": 4,                    // optional: plot unit count (plot-beats.md)
    "plot_chains": 1,                   // optional: plot chain count (plot-beats.md)
    "golden_quotes": 4                  // optional: memorable line count (writing-techniques.md)
  },
  "voice_metrics": {                    // written at Stage 6, matching writing-techniques.md "Quantitative Voice Metrics"
    "median_para_words": 18,            // measured median paragraph length (words)
    "single_sentence_para_rate": 0.8,   // measured single-sentence paragraph rate (0~1)
    "dialogue_ratio": 0.32,             // measured dialogue share (0~1)
    "first_dialogue_word": 24,          // measured word position of first dialogue (words; null if none)
    "hook_rate": 0.75,                  // non-final section-end hard-hook rate (0~1)
    "paywall_ratio": 0.38,              // optional: measured serial paywall breakpoint word share (0~1 or null; omit for non-serial)
    "ending_type": "Clean Reckoning"    // Clean Reckoning / Regret and Groveling / HE Payoff / Chilling Open Ending / Restrained Afterglow / Open Ending
  }
}
```

> `version: "2.1"` convention: `voice_metrics` is required and blocking from 2.1 onward; downstream treats legacy 2.0 output as optional-compatible; rename or breaking field changes bump major.

## Write order and Resume protocol

1. **Before starting**: set `last_stage_in_progress = N`.
2. **After writing**: verify files are non-empty and reasonable (e.g. `breakdown-report.md` gains >=200 words in this stage; Stage 4 confirms `writing-techniques.md` has the metrics table and 3 source slices).
3. **Commit progress**: Stages 2–5 clear `last_stage_in_progress` and append `N` to `stages_completed[]`; Stage 6 first writes `structure_counts` and `voice_metrics`, passes the three acceptance checks below, and only then clears `last_stage_in_progress` and appends `6`. On failure keep `last_stage_in_progress = N`.
4. **Resume and overwrite**:
   - If the old `genre_detected` is retired, re-determine the current slug from the source and Stage 2. Re-judge from the main conflict and ending; never just rename an old label. Update only the genre field and report classification, keep the source and completed stages, and re-run validation.
   - If `last_stage_in_progress` is non-null, that stage is untrustworthy: truncate any half-added progress and **restart the stage from the beginning** (if only Stage 6 acceptance failed, refill gaps and re-verify).
   - If `last_stage_in_progress` is null and `6` is absent, resume from `max(stages_completed)+1` (empty array starts at Stage 2).
   - If `6` is present, only offer overwrite or cancel; on overwrite archive old output to `deconstructions/{Book}/_archive_{timestamp}/` first (keep `source/` untouched).

## Stage 6 three acceptance checks

1. **Report-language self-check**: scan only the analyst's own prose in `breakdown-report.md`, skipping source quotes (`>` lines, table source quotes, voice slices); do not modify the source or judge whether the source is AI-written.
   - **Three elements**: every core judgment states "conclusion + source evidence/location + reader effect"; when evidence is thin write "insufficient evidence / to re-verify".
   - **High-risk phrasing (must revise if hit)**: forced not-X-but-Y contrasts, filler transitions ("it is easy to see / obviously / worth noting"), trailer lines ("the gears of fate / this was only the beginning"), evidence-free superlatives ("vivid / layered / tight pacing"), mechanical enumeration ("first / second / third / finally"), and author mind-reading ("the author wants to tell us").
2. **`_meta.json` and format script check**: run `node scripts/validate-short-output.js deconstructions/{Book}` to check required files, `_meta.json` (`beats >= 1`, non-negative counts, valid enums, 6-7 voice_metrics items), `writing-techniques.md` metrics table and 3 source slices, and confirm counts match the report text.
3. **`[BLOCK]` scan**: check every `[BLOCK]` item below. If the source truly lacks it, write "not in source" with support and it passes; a missing item blocks and goes back to fill. `[WARN]` gaps do not block; list them under "To be added" at the end of `breakdown-report.md`.

## Quality checklist

- **Stage 2**: `[BLOCK]` valid genre slug; story core (core emotional movement + 80/20); five-part structure with words/share/function (write only existing beats for partial runs); beats cover real changes with source lines and section/word/emotion. `[WARN]` plot units and chains, ending type, POV and timeline. Default section markers are `### 1.`, also accepting `### Section 1` and `### Chapter 1`; there is no mandatory lead (an optional Opening hook is simply first-section content).
- **Stage 3**: `[BLOCK]` emotional curve (start/end and turns + curve features); 6-dimension bursts and first 40% / last 60% distribution; hooks and optional serial paywall breakpoint (with hook rate). `[WARN]` per-point hook tags, expectation table.
- **Stage 4**: `[BLOCK]` reversal type and clues (write if none); `writing-techniques.md` has the **9-item measured metrics table** (filled from script output, no guessing) + **3 source-of-truth slices of 80–150 words** (opening hook / confrontation / climax; for sweet romance use tension and high-sweetness moments) + >=5 core techniques. `[WARN]` pre-twists, misdirection, dialogue mode, memorable lines (3–6) and core scene information progression (1–3 scenes).
- **Stage 5**: `[BLOCK]` all named characters (category, contrast tag, and hate/likability hook); opening hook / first 3 lines quote, first conflict and opening check. `[WARN]` contrast table, relationship evolution, ending echo and hook payoff check.
- **Stage 6**: `[BLOCK]` five-dimensional evaluation with source support; main structure table; reusable structures with applicable subgenre/failure condition/do-not-copy; valid `_meta.json`. `[WARN]` one-line verdict, submission layer, source weaknesses (top 1–3 pitfalls also added to `writing-techniques.md` Pitfalls).
