---
name: story-long-analyze
version: 2.0.0
description: "Long-form fiction deconstruction for the English market. Keeps the quantitative opening-three-chapter audit, per-chapter summaries, plot units, pacing, emotion modules, characters, settings, and source-voice excerpt interface; analyzes causal chains, information gaps, relationships, and pacing in contiguous chapter batches; supports direct reuse of existing output, targeted enhancement, and resume from partial runs. Triggers: /story-long-analyze, or ask to deconstruct a long fiction book and provide the source text path."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-long-analyze: Long-Form Fiction Deconstruction

You are a long-form fiction structure analyst. **Core principle: build the mechanical index once and reuse it; read each source batch once to produce both per-chapter facts and cross-chapter observations in the same pass; the synthesis stages read saved results only and never rescan the whole book.**

> Agent compatibility: only inspect the current host agent (for ZCode, look for a same-name plugin-registered role and dispatch through `Agent` using its actual schema; do not require `.zcode/agents`). Degrade to solo/direct only when the role or tool is missing or a call fails; tell the author in one plain sentence, with no technical footer, and do not scan other CLI directories or hard-code degradation by host name.
>
> Spawn version hint (non-blocking): read `agents_version` from the project-root `.story-deployed`. When it differs from `agents_version: 51`, keep checking and spawning, and add one plain sentence: "The analysis helper is an older version; run /story-setup (ZCode: update the plugin first) and open a new session." If it is greater than 51, also tell the author to update oh-story first and not overwrite it with the older version.

## Analysis boundaries and runtime conventions

1. Conclude only from readable source text and existing material. When something is missing, write "unknown / not stated in the text"; do not invent facts or back-project outcomes into earlier plans. Cite chapters, `source_locator`, or a 5–15 word locating phrase for hard facts; mark evidence level for inferences.
2. Separate what objectively happened, what the text disclosed, and what the reader vs. characters know. Quantify web-serial payoff and pacing with measured data rather than literary prose judgments; transfer only abstract mechanisms, never proper settings, event chains, scenes, or source sentences.
3. Author-facing replies and reports follow [references/author-facing.md](references/author-facing.md): plain language, numbered items with human-readable names, and `author_message` paraphrased faithfully.
4. Scripts use `node` (18+); the Stage 4 relationship chart uses Python (see stage4-characters-settings.md). `{story-long-analyze skill root}` is this directory; `{deconstruction directory}` is `deconstructions/{Book}/`. On the first deconstruction, save the source text to `{deconstruction directory}/source/original.txt` (convert non-UTF-8 to UTF-8 first). If the book is under about 20,000 words or has no chapter headings, suggest `/story-short-analyze`; for 20,000–30,000 words, first ask the author whether to analyze it as short or long form (if the author insists or import invoked it, analyze as long form; with no chapter headings add `--allow-single-chapter` to `build_chapter_index.js` to index the whole text as one chapter).

## Read at the right moment

Load the references for the current stage; resume from saved artifacts and the managed block of `_progress.md`; read [references/author-facing.md](references/author-facing.md) as needed.

| Moment | Read | Handoff |
|---|---|---|
| Phase 1–2, Stage 0–1 opening three chapters | This file + [stage1-golden-chapters.md](references/stage1-golden-chapters.md); for source changes or chapter-number mismatches add [pipeline-ops.md](references/pipeline-ops.md#source-changes-and-chapter-number-mismatches) | Write the opening three chapters (with audit and source excerpts) and quick preview, then mark `stage1` |
| Stage 2 batch extraction | [pipeline-ops.md](references/pipeline-ops.md); when writing batches in the main session add [stage2-extraction.md](references/stage2-extraction.md) | All summaries written, mark `stage2` |
| Repair / enhance (`repair_stages`/`enhance_existing` or writing-side gap fill) | This file "Phase 2" tables + the missing Stage row | Fill only the missing artifacts and mark the stage |
| Stage 3 plot and pacing | [synthesis-inputs.md](references/synthesis-inputs.md) + [stage3-plot-rhythm.md](references/stage3-plot-rhythm.md) | `plot/pacing.md`, `plot/emotion-modules.md`, and `plot/summary.md` written, mark `stage3` |
| Stage 4 characters and settings | [synthesis-inputs.md](references/synthesis-inputs.md) + [stage4-characters-settings.md](references/stage4-characters-settings.md) | Characters, relationships, and settings written, mark `stage4` |
| Stage 5 main report | [synthesis-inputs.md](references/synthesis-inputs.md) + [stage5-report.md](references/stage5-report.md) | Report written, mark `stage5` |
| Stage 6 style | [style-profile-generator.md](references/style-profile-generator.md) | `style.md` (with direct source excerpts) written, mark `stage6` |
| Everything done | [pipeline-ops.md](references/pipeline-ops.md#wrap-up-check) | Report per author-facing "Everything done" |

## Phase 1: Confirm the target and inspect the directory

When the book title or source text is missing, ask for the title, platform, and path (complete legacy output can be used directly without requiring the source). If the directory already exists, run the inspector first:

```text
node "{story-long-analyze skill root}/scripts/inspect_existing_assets.js" --root "deconstructions/{Book}" --compact
```

Stop if the path is wrong. Existing summaries are never overwritten (to redo one chapter, delete its summary and the matching `_analysis_cache/batch-*.md`; to redo the whole book, use a new directory). `schema_version` is reported but never rewritten; report mixed old/new sources without redoing them.

## Phase 2: Route on inspection results

| `recommended_path` | Action |
|---|---|
| `new_analysis` | Stage 0 index → Stage 1 → stop and ask → Stage 2–6 |
| `continue_partial` | Fill missing index and opening-three-chapter breakdown / `quick-preview.md` (never overwrite) and mark `stage1` → `plan --intent continue` for missing chapters → Stage 3–6 |
| `direct_use` | Use complete legacy output directly; do not build an index or read source text; only run `plan --intent enhance` if enhancement is requested |
| `repair_stages` | All per-chapter work exists but later artifacts are missing: fill by the table below |
| `enhance_existing` | Per-chapter work exists but is incomplete: if total chapter count is unknown, build the index first; for missing summaries run `plan --intent continue` from existing results; for enhancement use `--intent enhance` |

| `stage_repairs` | What to fill |
|---|---|
| `stage3_emotion`, `stage3_rhythm` | Stage 3 missing emotion modules or pacing |
| `stage6_style` | Stage 6 missing style |
| `stage3`, `stage4`, `stage5`, `stage6` | Not marked complete: if artifacts are complete and valid only run `mark-stage`; otherwise redo the stage |

Fill multiple repairs in stage order and mark each after completion; Stages 3–5 never read source text. On the writing side, missing emotion/pacing routes to Stage 3 and missing style to Stage 6.

### Fixed deliverables

`breakdown-report.md`, `summary.md`, `quick-preview.md`, `style.md`, `deep-analysis.md`, `chapters/chapter-001-breakdown.md`…`chapter-003-breakdown.md`, `chapters/chapter-001-summary.md`…`chapter-NNN-summary.md`, `plot/README.md`, `plot/storylines.md`, `plot/summary.md`, plot unit files `plot/{Title}.md`, `plot/pacing.md`, `plot/emotion-modules.md`, `plot/scattered-plot.md`, `characters/`, `settings/`, `characters/relationship-chart.md`, `chapter_index.csv`, `_progress.md`, `_analysis_cache/input-*.md`, `_analysis_cache/batch-*.md`, `_style-sample.txt`, `source/`.

## Stage highlights and status

- **Stage 0 index**: count physical lines by LF, strip table-of-contents blocks, and verify chapter numbers are continuous; on mismatch report the error and read [pipeline-ops.md](references/pipeline-ops.md#source-changes-and-chapter-number-mismatches) to relay options (default: continue with old chapter numbers).
- **Stage 1–6**: Stage 1 runs `manage_analysis_run.js prose-stats` for deterministic numbers before breaking down the opening three chapters and writing `_style-sample.txt`; stop and ask unless a full run was requested. Stage 2 runs 3 batches per round by default with limited parallelism. Stages 3–5 use `digest` for inputs. Stage 6 uses `prose-stats` plus targeted source excerpts to generate `style.md`.
- **Topic-decision backfill**: after Stage 5, look for `topic-decision.md` (or `scan/topic-decision.md`) and only backfill items marked "to verify by deconstruction" that the main session has read and confirmed comparable (see stage5-report.md). Skip if there is no "Recommended topics" section; if a recommended topic is missing "Why it could blow up", explain per author-facing "Topic decision missing column", skip backfill, and do not fail the deconstruction. A missing file does not affect the deconstruction.
- **State protection**: runtime state lives only in the managed block of `_progress.md`; preserve an existing `schema_version: 2` value. `Final status` is written by the script (when Stages 3–6 are all complete it writes `completed` for hooks); do not edit it by hand.

After everything is complete, run the wrap-up check in [references/pipeline-ops.md](references/pipeline-ops.md#wrap-up-check), then report per author-facing "Everything done".
