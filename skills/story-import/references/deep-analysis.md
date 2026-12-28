# Deep Analysis Moment: How Import Scenarios Drive the Deconstruction Pipeline

In Phase 2 read this file first, then enter the matching analyze skill; that skill owns deconstruction, output layout, batching, resume, and quality checks. Read length form, source location, genre, and writing environment from the import record (`{book dir}/.story/work/import-record.md`).

| Length form | Enter | Output directory |
|---|---|---|
| Long form | `/story-long-analyze` unified pipeline (reuse legacy output / targeted enhancement / fresh or partial resume) | `deconstructions/{Book}/` |
| Short form | `/story-short-analyze` deconstruction pipeline (Stage 2-6) | `deconstructions/{Book}/` |

## Long form: recognize compatibility first, then decide whether to resume

First run the read-only inspector from story-long-analyze Phase 1 (`inspect_existing_assets.js`) to record actual files and coverage; its suggestions cannot override the following semantic rules:

Fresh runs or resumed runs under the current contract keep `schema_version: 2`; reusing legacy output does not fail just because that field is missing.

- **Legacy output complete and sufficient to rebuild the writing project**: go directly to Phase 3. An old `_progress.md` version, a missing `chapter_index.csv`, or missing newly added fields can never alone be a reason to re-run deconstruction.
- **Legacy output importable but missing material the current writing/benchmark features need, such as `plot/pacing.md` or `plot/emotion-modules.md`**: use existing per-chapter, plot, relationship, report, and style output for Stage 3+ targeted enhancement without rereading the source. Do not rerun completed chapters, and do not pass gates with empty stub files.
- **Only part complete or old and new outputs mixed**: verify and preserve the completed part, resume from the first missing contiguous chapter block, then aggregate at the end. When progress records conflict with actual files, trust verifiable files and record the conflict.
- **Fresh import**: run the full Stage 0-6 pipeline.

Automatically finish the confirmed analysis scope (do not stop at a Stage 1 rest point): a fresh import runs "full deconstruction, one pass" to make sure Stage 2-6 all produce output; legacy enhancement or partial resume fills only registered missing stages/chapter blocks, does not overwrite the author's original output, and does not expand into a whole-book rerun. When the import record says the analysis assistant is available, dispatch `chapter-extractor` per story-long-analyze's "limited parallel" mode (3 batches per round; use serial or unlimited batch order only when the author explicitly asks); when the assistant is unavailable and the author chose main-session serial work, Stage 2 handles the same contiguous chapter blocks in the main session.

## Short form: one full pipeline

The story-short-analyze deconstruction pipeline (Stage 2-6) itself has **no Stage 1 rest point**, so one pass finishes it. All four Phase 1 Steps run, taking values from the import scenario in the table below instead of skipping the phase:

| Phase 1 step | Handling in an import scenario |
|---|---|
| Step 1: get source | Use the source file in the import record; do not ask again |
| Step 2: word-count check (long/short routing) | Length form was already decided and confirmed by the author in import Phase 1; answer "continue as short form" directly, do not route again |
| Step 3: genre detection | **Run as usual**, the genre reference must load; do not re-ask the genre confirmed in the import record; the main session reads source main conflict, reader expectations, ending or written turns, then picks `genre_detected` from allowed genres; when evidence is thin write "General short story", and put the author's own words into secondary genre or element tags |
| Step 4: resume check (when `deconstructions/{Book}/_meta.json` exists) | First check whether old output can be reused directly: `stages_completed` contains 6 and `breakdown-report.md` / `plot-beats.md` / `writing-techniques.md` / `source/` are all non-empty, and source matches this import source -> go directly to Phase 3 without rerun or archive. Otherwise the first entry into Phase 2 this round -> "archive and re-analyze": archive old output to `deconstructions/{Book}/_archive_{timestamp}/`, then rerun from Stage 2; retrying the same book within this import round -> "resume". Do not throw the choice back to the author, and do not skip archiving |

Step 3 writes `_meta.json.genre_detected`, which is a required field for deconstruction acceptance; downstream pack selection uses it only as an observation clue, never skips it. If the runtime still raises a word-count upper-bound error or gray-zone routing question, answer "continue as short form" according to the decision locked in the import record; never throw the routing question at the author.

## Handoff

Once the matching pipeline's quality checks pass and output lands in `deconstructions/{Book}/`, tick "Deep analysis". Replace the deconstruction-complete template with an import progress report: use one or two sentences to state analyzed chapters, main characters, and the main line, and end with the context switch suggestion per [SKILL.md's handoff rule](../SKILL.md#schedule-and-handoff). If interrupted, re-enter the same deconstruction pipeline and resume from its progress file.
