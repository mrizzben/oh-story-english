# Long-Form Analysis Runtime, Commit, Index Rebuild, and Wrap-Up Check

## State and scripts

Runtime scripts: `build_chapter_index.js` (mechanical chapter boundaries and hashes), `inspect_existing_assets.js` (read-only inspection of assets and gaps), `manage_analysis_run.js` (plan, commit, split, repair, mark-stage, `digest`, and `prose-stats` deterministic audit), `validate_long_output.js` (checks whether Stage 3–6 artifacts are complete and readable by writing scripts); Stage 4 also uses `render_relation_chart.py` to draw the chart. Paraphrase `author_message` per [author-facing.md](author-facing.md); never paste JSON or error codes.

`chapter_index.csv` is the only source of chapter boundaries. Runtime state lives only in the `story-long-analyze:runtime-state` managed block of `_progress.md`; `_analysis_cache/` stores recovery evidence; keep an existing `schema_version: 2` value unchanged. Plans print to stdout only.

## 1. Check the directory

Run `inspect_existing_assets.js --compact` per SKILL.md "Phase 1–2" and route on `recommended_path` / `stage_repairs`.

## 2. Index and quantitative audit

When source text must be read, build or verify the index; Stage 1/6 quantitative audits always run `prose-stats` (never eyeball estimates):

```text
node "{story-long-analyze skill root}/scripts/build_chapter_index.js" --source "{deconstruction dir}/source/original.txt" --output "{deconstruction dir}/chapter_index.csv" --locator-path "source/original.txt"
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" prose-stats --root "{deconstruction dir}" --chapters 1-3
```

## 3. Generate a read-only plan

```text
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" plan --root "{deconstruction dir}" --intent continue
```

- `continue`: fill missing chapters and caches invalidated by the source; project summaries semantically when gaps remain. `enhance`: build `REUSE` batches for analyzed chapters that lack complete cache so cross-chapter observations are extracted (list missing chapters as `RAW` as well, or add `--chapters` to enhance only analyzed ranges).
- Flags: `--next 1` takes the next batch; `--next 0` shows remaining volume; `--chapters A-B` restricts the range (stop right after it, without marking `stage2`). Never dispatch a raw-source task with zero source reads; opening-three-chapter breakdowns are already semantic results and are not reread.

## 4. Execute and commit one batch

`chapter-extractor` handles only 1 batch at a time; **the main session does not relay content**, only copies plan fields (prefix paths with `{deconstruction dir}/`: `batch_id`, `input_kind`, `source_files`, `chapter_words`, `min_plot_points`, `input_file` = `_analysis_cache/input-{batchId}.md`, `handoff_cache` read only `### Cross-Batch State`). The subagent finishes and returns only `BATCH_WRITTEN`; the main session reads no file and commits each in turn (not concurrently), re-dispatches a rejected batch as-is with the error code for targeted fixes, and deletes the input file after success.

Default dispatch is tier 2 limited parallelism (switch if the author asks, per author-facing): ① serial `plan --next 1`; ② limited parallel (default) `plan --next 3`, dispatching 3 batches in the same round with the shared pre-round `handoff_cache`; ③ unordered up to 12 concurrent (rate-limit/timeout cap halved, shared across books). When subagents are unavailable, read [stage2-extraction.md](stage2-extraction.md), write batches in the main session, then commit (`REUSE` does not pass `--range-sha256`):

```text
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" commit \
  --root "{deconstruction dir}" --input "{deconstruction dir}/_analysis_cache/input-RAW-4-6.md" \
  --batch-id "RAW-4-6" --range-sha256 "{plan output value}" --source-file "{source listed by plan}"
```

## 5. Failure, split, repair, and stage marking

Do not commit incomplete output; when a batch is too large or keeps failing, run `split` first (optionally with `--at`) then re-run `plan`; when caches are complete but summaries/progress are unsaved, run `repair-progress`. After saving each stage's files run `mark-stage` (Stage 1 includes opening-three-chapter breakdowns, quick preview, and `_style-sample.txt`; Stage 3–5 see [synthesis-inputs.md](synthesis-inputs.md); Stage 6 see [style-profile-generator.md](style-profile-generator.md)):

```text
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" split --root "{deconstruction dir}" --batch-id "RAW-4-6"
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" repair-progress --root "{deconstruction dir}"
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" mark-stage --root "{deconstruction dir}" --stage stage2
```

## Source changes and chapter number mismatches

Read this section when `build_chapter_index.js` exits non-zero or reports `chapter_mapping_ambiguous` / `index_would_shrink`, and paraphrase `author_message` per [author-facing.md](author-facing.md).

- **Source changed**: after confirmation add `--rebuild` (keep the previous convention including `--fold-prologue`; do not write the index if earlier boundaries shift or the book shrinks). Appended chapters are reported as `pending_chapters`; editing an analyzed chapter invalidates only that batch's cache and never overwrites an existing summary.
- **Legacy chapter-number mismatch**: verify legacy chapter boundaries before writing the index; stop if they do not line up (`plan` also refuses). With a prologue offer three choices, without one offer the last two:
  1. **Keep old chapter numbers (recommended)**: add `--fold-prologue` to fold a prologue/prelude/prequel into Chapter 1 (output `folded_into_first_chapter`), reuse legacy output, and note it in the report.
  2. **Re-analyze with new chapter numbers**: move every chapter-numbered artifact outside `source/` into `_analysis_cache/legacy/old-chapter-numbers/`, then restart from Stage 0.
  3. **Use a new directory and re-analyze the whole book.**
- If the convention was built wrong, delete `chapter_index.csv` and rebuild. For gaps or duplicate numbers, assign sequential `chapter` values and keep the original number in `source_chapter`, reporting `numbering_anomalies`; if a short sentence was mistaken for a heading, fix the source and run `--rebuild`.

## Wrap-up check

After finishing, verify each item and only then report per [author-facing.md](author-facing.md) "Everything done" (do not write the checklist into the report):

- Re-run the inspector, planner, and output format check (`node "{story-long-analyze skill root}/scripts/validate_long_output.js" "{deconstruction dir}"`): a complete project classifies as `direct_use` with empty `contract_warnings`, and the current `continue` run has no pending batches;
- For a full pipeline or resumed run confirm `breakdown-report.md` "Style in One Sentence" has been filled from `style.md` (do not rewrite old reports when only filling style);
- Protected legacy artifacts were not rewritten and the existing `schema_version` is unchanged; new projection fields are readable by import and writing;
- When backfilling `topic-decision.md`, only change the topic row the main session compared against the storylines and confirmed comparable.
