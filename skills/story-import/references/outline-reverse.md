# Batch Chapter-Outline Reverse-Engineering (Long-Form Import)

After the volume outlines are set, reverse-engineer each chapter outline from chapter summaries, one task brief per batch. Progress is recorded in the import record (`{book dir}/.story/work/import-record.md`) under "Chapter outlines: verified through Chapter B"; on resume, redo the whole batch from Chapter B+1, and any outline files that already exist in this batch but were not accepted are overwritten per the new task brief.

## Step 1: Generate this batch's task brief

Use Node.js 18+ to request 20 chapters starting at Chapter B+1 (when fewer than 20 remain, go through the last chapter; for local rework of already generated outlines, pass the matching chapter range directly):

```text
node {story-import skill root}/scripts/build_outline_brief.js --project {book dir} --chapters {A-B} [--analysis {deconstruction dir}]
```
> When the book directory name differs from `deconstructions/{Book}/`, pass `--analysis` explicitly to avoid failing to find summaries and falling back to the manuscript.

The script joins the reverse-engineering rules and template (full text of [outline-reverse-rules.md](outline-reverse-rules.md)), measured historical length, summary highlights, and volume-outline story-arc cards covering this batch into `{book dir}/.story/work/outline-briefs/import-outline-{AAA}-{BBB}.md`. Historical length is measured with `visible_words_v1`; when the total amount the executor must read exceeds about 25,000 words, the script automatically schedules fewer chapters (possibly fewer than 10). Use stdout JSON `chapters` as the actual range and `next` as the next batch start; `null` means the last chapter is done. Chapters missing summaries read their manuscript; the manuscript amount needed also counts toward the total.

Length must be measured by the script; never estimate it by model and never skip reporting it. When Node.js is missing or the script errors, stop and tell the author in one sentence where it is stuck (e.g. "Can't read Chapter 12's manuscript yet; migrate the manuscript first"), without pasting the raw stack trace or adding technical notes; when volume outlines are missing or no story-arc card covers this batch, return to structural migration to add the volume outline.

## Step 2: Write this batch's chapter outlines

- **With story-architect** (the import record says available; check current-host role sources at the top of SKILL.md, and on ZCode check plugin-registered roles): the main session keeps only the task brief path and does not read the brief contents. Prompt: `Project directory: {dir}\nTask brief: {brief path}\nRead the full task brief first, then follow its rules and template; author decisions are in .story/work/import-record.md; conversation content is not passed to you\nWhen done, reply only with the items requested at the top of the brief`. Antigravity uses `invoke_subagent` + `TypeName: "story-architect"`.
- **Without story-architect**: the main session reads the entire task brief and writes this batch per the brief's rules; do not read writing-craft files outside the brief, and do not read deconstruction summaries in full.

## Step 3: Acceptance and handoff

After each batch, the main session runs `node {story-import skill root}/scripts/check-outline-contract.js --json <this batch's outline paths...>` (add `--strict` to block soft warnings too): on exit 1 (`hard_failures`: file readable, word target, the two intent fields have real content) fix per the report and re-verify (with story-architect, hand the errors back verbatim to the same agent to fix once); on exit 0 with `soft_warnings` (other fields, four subsections, five acts, beat table, setting references) review carefully, add what is genuinely missing, and keep what is truly so in the source. After passing, update the import record's chapter-outline progress to "verified through Chapter B". When another batch remains, tell the author in one sentence how far you got, and end with [SKILL.md's handoff rule](../SKILL.md#schedule-and-handoff) suggesting a new session saying "continue import"; without a subagent, suggest this after every batch. After all chapter outlines are written, move to Phase 4.
