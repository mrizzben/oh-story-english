# Subagent Dispatch Manual (agent-calls)

> Who reads: the main session reads this when dispatching `story-architect` / `narrative-writer` / `character-designer` / `consistency-checker` / `story-explorer`; do not read when writing directly in the main session.

Invocation parameters follow the current host mapping in SKILL.md; do not copy field names from other hosts.

---

## 1. story-architect: settings / volume outline / chapter outlines

The main session checks the applicable scope for author memory and, when needed, writes `Memory genre scope` in genre-positioning (original pack names, separated by commas, semicolons, or pipes). Confirm the genre pack is valid before running the assembly script to generate a task brief (only take the output path; do not read the entire brief back into the main session):

- Settings: `node {skill root}/scripts/build_architect_brief.js --project {book-dir} --task world`
- Volume outline: `node {skill root}/scripts/build_architect_brief.js --project {book-dir} --task volume --volume {N}`
- Chapter outlines: `node {skill root}/scripts/build_architect_brief.js --project {book-dir} --task outline --chapters {A-B}` (at most 10 chapters)

Prompt:
```text
Project directory: {book-dir}
Task brief: {task-brief-path}
First read the task brief in full (it already contains the matching flow manual, plain-language templates, and genre pack; outline tasks also include this batch's volume-outline excerpt). Follow the brief exactly when writing files; author decisions are in settings/genre-positioning.md.
On delivery, return only: files written, key points, decisions needed from the author (write "none" if none).
```

Acceptance after it returns: settings go to the author for item-by-item confirmation; run `outline_view.js --check --strict {volume-outline-path}` on the volume outline (remove `--strict` for an appended section) and confirm `Genre Framework` is filled; run `check-outline-contract.js` on each chapter outline (on a hard failure, return to the same agent for at most one fix). Report to the author in plain story language.

## 2. narrative-writer: write a chapter

First run `node {skill root}/scripts/build_writer_prompt.js --project {book-dir} --chapter {N} --out`. Everything above `====` is the prompt skeleton (it already attaches the main session's selected genre pack path and source-excerpt hints). Read the candidate excerpts, remove anything that conflicts with this chapter, fill every `[main session fills]` placeholder, and dispatch it unchanged; do not hand-assemble a substitute. If the script reports an error, fix the data first; if that fails, the main session writes the chapter itself.

## 3. narrative-writer: review + deslop / delete-only compression / rewrite a chapter

- **Review + deslop** (when `chapter check` reports multiple `review_required` hits that need focused rewriting, or a hard problem survived one fix):
  ```text
  Project directory: {book-dir}
  Task: Review + deslop
  Check scope: Chapter {N}
  Genre pack: {main session's selected genre pack path}
  Style file: {settings/style.md path, or "none"}
  Author preferences: {prose_style query lines, or "none"}
  Trigger items: {blocking / review_required line numbers and categories reported by chapter check}
  Boundaries: apply targeted fixes using the three-layer deslop method and banned-word list; do not delete valid short web-serial paragraphs, direct emotion, or natural reaction beats; add no plot.
  ```
- **Delete-only compression (compress-once)**:
  ```text
  Project directory: {book-dir}
  Task: delete-only compression
  Prose: {manuscript path} | Deletion range: {remove_to_internal_band}
  Delete only, never add: prefer duplicate explanation, empty setup, irrelevant scenery, and redundant micro-actions; preserve every beat, fact, payoff, and chapter-end hook intact.
  ```
- **Major revision rewrite**:
  ```text
  Project directory: {book-dir}
  Task: rewrite an existing chapter
  Prose: {manuscript path} (original backed up) | Chapter outline: {chapter-outline path} | Genre pack: {main session's selected genre pack path}
  Change scope: {specific paragraphs / full-chapter rewrite from the outline} | Author's request this round: {key points in the author's words}
  Continuity: {one or two sentences each from the previous chapter's ending and the next chapter's opening} | Style file: {path or "none"}
  Do not use the revision to add plot beyond the chapter outline; on delivery return: paragraphs changed, new declarations (write 0 if none).
  ```

## 4. character-designer / consistency-checker / story-explorer (as needed)

- **character-designer** (only when the author explicitly asks to deepen one character): `Project directory: {book-dir}\nTask type: Character design\nGenre pack: {official pack slug in settings/genre-positioning.md}\nTarget and request: {character and request}`. Use section 3 of the pack to check the character design and antagonist ecosystem; after confirmation, write into `settings/characters/`.
- **consistency-checker** (when declarations are not `0`, or once at the end of a daily batch): `Project directory: {book-dir}\nCheck scope: {chapters}\nCheck type: factual conflicts + broken foreshadowing + inconsistent character state\nNew declarations this chapter: {declaration table or 0}\nState: last_committed_chapter={N}, state_revision={R}`. Read only relevant settings and tracking entries; report per S1–S4 with register / fix / ask-author recommendations.
- **story-explorer** (when the lean recall fallback is not valid): query `benchmark_style_load`, passing the project directory, chapter number, target tone, and payoff type; it returns emotion modules, pacing, and `gaps`. Only with explicit main-session permission, add `style_profile_path`, matched chapters, and source excerpts.
