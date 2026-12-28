# Major Revision and Symptom Diagnosis (flow-revision)

> Who reads: the main session reads this when revising, reworking, or rewriting, paired with `flow-drafting.md` "Prose Craft and Mobile-Serial Pacing" and `slice_long_genre_pack.js --stage write`.

Chapter-outline-only edits go to `flow-outline.md`. When the author gives only a vague feeling and names no chapter, first locate it with the diagnosis below and ask the author to confirm before entering Step 1.

---

## Symptom Diagnosis (use first when the author describes only a feeling)

| Author or reader feedback | Check first | Common cause | Fix and manual |
|---|---|---|---|
| **Opening doesn't hold / dull** | Chapters 1–3 | Pure scenery opening, first chapter delays conflict, protagonist edge arrives late, no chapter-end hook | Rewrite per `flow-drafting.md` first-three-chapters + genre pack; if structure is wrong, fix the outline first |
| **Literary prose / tiring to read** | Paragraphs and punctuation | Walls of text, stiff literary lyricism, no exchanges | Split paragraphs over 60 words, keep spoken causality and short dialogue momentum (do not chop into soulless action fragments) |
| **Slow, padded, unbalanced climax** | Detail levels and expectations | Process filler chapters, repeated same-type scenes, same-level passersby repeating shock, or long setup paid off hastily | Use the four detail levels in `flow-outline.md` to compress filler, recut the climax by expectation count; plant the next hook before payoff |
| **Plot hollow / fake / too easy** | Conflict and resistance | Antagonist hands over face or self-exposes, coincidence feeds the win, zero-resistance transitions | Return to `flow-outline.md` to add opponent real self-interest bite-back and cost; cut filler transitions |
| **"Same again" / bored** | Adjacent story arcs | Two consecutive arcs with the same scene, opponent, or breakout move | Return to `flow-opening-plan.md` to change scene, tier, or new use of the protagonist edge |
| **Protagonist humiliated / frustrating / saintly** | Four outlining questions | Credit stolen by a helper, idiot-ball, core asset handed away | Return to `flow-opening-plan.md` four questions; take the real gains back to the protagonist |
| **Breaks after a map change** | 3 chapters before the map change | Old relationships and expectations wiped, reads like a new book | Return to `flow-opening-plan.md`: bring old grudges, acquaintances, or superiors into the map change |
| **Power / wealth scales drift** | Progression and prices | Realm or assets break the ceiling, old skills abandoned, loses lived scale | Return to `flow-outline.md` four controls: set hard caps, rework old skills, add costs and prices |
| **Late-book drift / merged voice / repetition** | Latest batch at ≥50 chapters | Supporting characters vanish, drift into `Not A. B.` constructions, repetition or age contradictions | Return to `flow-drafting.md`: re-read the previous 5 chapters for earlier voice, cut repetition, lock ages |
| **Tone slips / wrong genre** | Genre boundaries | Wrote adjacent genre pacing or a taboo | Check this book's `references/genre-styles/{slug}.md` for positioning, voice, and taboos |
| **Male lead greasy / paternalistic** | Romance interplay scenes | Calling her "little woman / little rabbit", wall-slam forcing, money brush-off | Return to `flow-drafting.md` de-greasing red line: cut dominance labels, write respect for boundaries and dependable support |
| **Heroine love-brained / low-level rivalry** | Conflict and emotional scenes | Begging a toxic ex for love, hair-pulling rivalry, chapters of suffering without counterattack | Return to `flow-opening-plan.md` agency red line: cut losses cleanly, ledger counterattack, or mutual help |
| **Sweet / angst imbalance / artificial sweetness** | Emotional arc | Feeding sugar via "doting / Adam's apple / red ear tips", angst over 3 chapters with no counter | Return to `flow-outline.md` romance push-pull and content guarantees: sweetness in small things, real cheating → second lead |
| **Action fragments / scenery / AI tells** | Narration and detail | Inner-life-drained action fragments, useless outfit empty shots, bureaucratic prose | Add protagonist calculation and colloquial voice, short dialogue momentum, only key props; whole chapter `/story-deslop` |

**Delete-process-keep-result self-check**: if deleting a scene leaves only its result and no new recognition, change, expectation, or fun was lost, it is filler and should be cut; a long setup summarized in one sentence is a shrunken payoff. In plain language, report 1–2 main causes, which chapter to change, and one sentence on the fix; confirm before acting.

---

## Major Revision Flow

### Step 1: Target and Scope

1. Locate `manuscript/chapter-{NNN}.md` or `manuscript/chapter-{NNN}-title.md` (search by chapter number or chapter title; ask if not found).
2. Named specific scene → **partial revision**; "rewrite / rework" → **full chapter rewrite**; if unsure, ask: `1. Change only the named spots (recommended) / 2. Rewrite from the existing chapter outline / 3. Change the outline first, then rewrite (go to flow-outline.md)`.

### Step 2: Load Context by Scope

- **Mandatory**: the full chapter to revise, `outline/chapter-{N}.md`, `tracking_commit.js check` (get `state_revision`), and `tracking/context.md` (if state is missing, stop and run `/story-import` first).
- **Partial revision**: read the last few paragraphs of the previous chapter (none for chapter 1) and the first few paragraphs of the next chapter; read only the involved character cards and `tracking/character-status/{Name}.md`.
- **Full chapter rewrite**: the full previous and next chapters + settings named in the chapter outline; for a first chapter, check `settings/genre-positioning.md` and source excerpts; with a benchmark, run `recall_long_benchmark.js --project {book-dir} --stage revise --chapter {X}`.

### Step 3: Backup, Rewrite, and Checks

1. **Backup and count**: copy the original to `.story/work/revision-drafts/{YYYYMMDD}_{original filename}` (never into `manuscript/`); if renaming the chapter, move the old file away first to avoid collisions; run `node {skill root}/scripts/storyctl.js wordcount measure --file {manuscript file}` and record the original word count.
2. **Rewrite**: when `narrative-writer` exists, dispatch per `agent-calls.md` "Major revision rewrite"; otherwise revise per `flow-drafting.md` and the genre pack. Partial edits stay inside the named scope and add no plot beyond the chapter outline.
3. **Post-revision checks**: run `node {skill root}/scripts/storyctl.js chapter check --project {book-dir} --chapter {X} --fix-punctuation --plain`; recheck fragments, empty scenery, and transitions; delete narrator commentary and keep spoken transitions. Hard errors reach zero; fix `review_required` cleanly or use `--ack <rule-id>:<reason>`; do not pad under-length, run delete-only compression once for over-length, and ask the author if still over; state clearly if length changed much.
4. **Five hard-error self-checks**: ① regional / period / custom common sense does not break; ② spatial movement, physics, and object timeline stay consistent; ③ when unsure about expert professional detail, rewrite as everyday negotiation rather than inventing terms; ④ character presence, POV, and testimony stay consistent; ⑤ remove stiff written style, keep spoken language and immediate reactions.

### Step 4: Cascading Tracking Update and Commit

Use one `mode=revision` transaction (read `tracking-protocol.md` only on error):

1. Run `node {skill root}/scripts/tracking_commit.js draft --project {book-dir} --chapter {X}`, compare with the new prose, keep valid items and correct overturned ones.
2. Recalculate each affected foreshadowing entry (through the latest chapter M), timeline (deletions marked `action=delete`), and core character snapshots through chapter M; when X ≤ `imported_through_chapter`, an overwrite record is generated automatically; when revising multiple chapters, put global constraints together in the last chapter M to rewrite and retire them.
3. Run `node {skill root}/scripts/storyctl.js chapter commit --project {book-dir} --chapter {X} --input {book-dir}/.story/work/chapter-{XXX}/tracking.json` (when outside the word band, give `1. Keep at current length / 2. Adjust again / 3. Revert to the original`; for option 1 use `accept-current-length` or `--ack length:<reason>`; below half the target, add `--force` only when the author insists).
4. Run `tracking_commit.js check --project {book-dir}` to confirm clean, and scan later chapters for impact.

### Step 5: Report to the Author (plain language, no code-fence blocks)

<!-- author-report -->
```md
Chapter {X}, "{Chapter Title}", is revised. The original is kept; say the word to roll back:
- {what changed: before → after}
{add one sentence about the word-count change if length differs noticeably; delete if not}
{If later chapters are affected: "Chapter {X+1}, '{Title}', still refers to {setting/plot} the old way. Update it together? 1. Update together (recommended) / 2. Leave for now"; if not affected, write "Later chapters are unaffected".}
```

When revising several chapters in a row, run Steps 1–5 for each chapter.
