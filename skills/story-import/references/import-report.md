# Report and Activation Moment

Phase 5 reads only this file and the import record (`{book dir}/.story/work/import-record.md`); it does not reread migration rules.

## Step 1: Final self-check

Fix the corresponding earlier moment first if a check fails:
- Earlier progress items in the import record are all checked (short form skips chapter outlines and tracking).
- **Long form**: `manuscript/` chapter count = imported chapter count; every chapter has `outline/chapter-XXX.md` and the full run `node {story-import skill root}/scripts/check-outline-contract.js --json {book dir}/outline/chapter-*.md` has no `hard_failures`; `node {story-import skill root}/scripts/tracking_commit.js check --project {book dir}` has no `drift_warnings`; volume split is confirmed when there was no volume boundary; `deconstructions/{Book}/` was not copied into `benchmarks/`.
- **Short form**: `draft.md`, `setting.md`, and `section-outline.md` are all present, and no `tracking/`, `outline/`, or `manuscript/` was created.

## Step 2: Import complete report

Report results to the author in plain English only, with at most 5 concrete items to verify or decide and the next-step command; do not mention script names, field names, or check results; numbers appear only with story descriptions (for example, "where the jade pendant came from (F003)"). When assistant fallback or a version reminder happened, mention it in one plain sentence.

**Long form**:

<!-- author-report -->
```md
=== {Book} import complete ===
Imported: Chapters 1-{N}, about {Y} words{; Chapter {N+1} fragment per your decision {continue from the fragment | complete it first}}. Project at `{project dir}`.

What I organized:
- Characters: {M} character files; main characters' status through Chapter {N} is recorded (e.g. "{Character}: {one-line status}")
- Outlines and settings: book outline, {V} volume outlines, one chapter outline per chapter, {S} world/setting notes
- Open threads and timeline: {K} open foreshadowing items (e.g. "{description}"); author truth and reader knowledge kept separate to avoid spoilers
- Voice and benchmark: book voice {saved as this book's style | not saved}; benchmark {None | linked to {Benchmark Book} | issue and fix}

Please check:
1. {a specific question, e.g. "Is the man in black in Chapter 5 the same person as the driver in Chapter 2?"}
2. {Any open threads missing?}

Decisions needed: {only unresolved items}
Next: {If incomplete: run `/story-long-write` to plan the next volume's outlines from Chapter {N+1}, then write Chapter {N+1} | If complete: say "review it"}.
```

**Short form**:

<!-- author-report -->
```md
=== {Title} import complete ===
Imported: full text about {Y} words, {N} sections. Project at `{project dir}`.

What I organized:
- Settings: core selling point, opening hook draft, character tags, paragraph and dialogue habits, payoff direction
- Section outline: {N} sections, each with concrete progression beats
- Benchmark: {None | linked to {Benchmark Book} | issue and fix}

Please check:
1. {key plot questions marked [to be filled]}
2. {Any clues planted before the core twist/payoff missing?}

Next: {If incomplete: run `/story-short-write` and say "finish planning" to settle [to be filled] items (e.g. choose a genre, later sections, paywall point), then continue from Section {N+1} | If complete: say "review it"}.
```

## Step 3: Project activation

- Point `.active-book` at the `{book directory}` relative path (long `novels/{Book}`, short `short-stories/{Title}`), and tick "Report and activation" in the import record.
- Confirm the directory is recognized by the writing skill (long form `manuscript/` + `outline/`; short form `draft.md` + `setting.md` + `section-outline.md`).
- Optional verification: when `story-explorer` is available on the current host, you may dispatch a cross-check (Prompt: `Project directory: {dir}\nQuery type: progress\nQuery parameters: import check`).
