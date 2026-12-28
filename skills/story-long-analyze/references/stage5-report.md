# Stage 5: Main Report, Full Synopsis, and Topic Backfill

Read this file and [synthesis-inputs.md](synthesis-inputs.md) at Stage 5. The template and writing style for `breakdown-report.md` are in [author-facing.md](author-facing.md) "breakdown-report.md".

## Backup and marking

Before generating a new `breakdown-report.md`, run:

```text
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" mark-stage --root "{deconstruction dir}" --stage stage5 --prepare
```

If an old report exists, the command backs it up byte-for-byte to `_analysis_cache/legacy/breakdown-report.md` (never overwriting the first backup; when content changes it saves a hashed history copy). Do not overwrite other legacy artifacts or existing summaries. After the new report and full synopsis are saved, run `mark-stage` without `--prepare` to mark completion.

Alongside the author-facing report, write `deep-analysis.md` as the full evidence-level archive: the same report conclusions expanded with source locators, evidence levels, and `RH/TR/EM` references, while `breakdown-report.md` remains the short author-facing entry point.

## Full synopsis

Use the saved `plot/storylines.md` (including the story framework) and plot units to write a 500–1000-word full-book synopsis covering main-line progression stages, core character roles, key turns, and causality; replace "First-draft synopsis" in `summary.md` with "Full synopsis", keeping Basic Information and the volume table.

## Report

Write plain-language conclusions per author-facing "breakdown-report.md": synthesize only saved lower-level results, never reread the whole book to write the report, and do not copy chapter summaries; each conclusion states the point and how to use it, then points to the file and chapter. Keep `source_locator`, evidence levels, and full `RH/TR/EM` numbering in lower-level files; in the report show an ID only alongside its plain-language name.

If style is not generated yet, write "to be added" in "Style in One Sentence"; after the report is saved and marked `stage5`, Stage 6 fills it per [style-profile-generator.md](style-profile-generator.md) "Report backfill".

## Topic backfill

A long-form scan's `topic-decision.md` marks "Why it could blow up" as `pending deconstruction verification`. After the report is saved, look in order in the workspace root next to `deconstructions/`, `scan/topic-decision.md`, and `scan/*/topic-decision.md`, choosing the newest by date; if none exists, skip without affecting the deconstruction.

1. If there is no "Recommended topics" section (only a scan), skip; if a recommended topic lacks required fields such as "Why it could blow up", skip backfill (do not fail the deconstruction) and tell the author per author-facing "Topic decision missing column".
2. Only inspect topics whose "Why it could blow up" is still `pending deconstruction verification`. Using the main session's "genre combination", compare each planned main conflict, reader expectation, and climax delivery against this book's storylines and ending; continue only when a comparable mechanism is confirmed. Ranking labels, same-name genres, or incidental elements seen in the book are only candidates; skip when no comparable mechanism exists or material is insufficient for a match.
3. When the deconstruction supports the hypothesis, change the marker to `verified by deconstruction` and add on the same row "Basis: {Book} breakdown report · Core Findings item N (Chapters x–y)"; when it does not, change it to `not confirmed by deconstruction` and state the mismatch in the same format. Change only this row, not other columns.
4. In the report to the author, state in one sentence which topic was backfilled and the conclusion.
