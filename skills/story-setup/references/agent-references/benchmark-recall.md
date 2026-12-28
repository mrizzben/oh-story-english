# Long-Form Benchmark Discovery and Pre-Write Recall (benchmark-recall)

> Who reads: when the project has `benchmarks/` or `deconstructions/`, or when `build_writer_prompt.js` reports "lean recall fallback not valid"; skip when there is no benchmark and no slice to look up.

---

## 1. Book-Start Benchmark Discovery (Phase 1)

1. **List candidates and exclude this book**: scan project-root `deconstructions/` and this book's `benchmarks/`, excluding any directory with this book's name (an import from a deconstruction is not a benchmark; never copy it into `benchmarks/`).
2. **Selection criteria**: prefer midlist-quality books on the same platform and in the same genre with a clear genre framework. Choose only **1 book** as the primary benchmark. The main session reads synopsis and prose side by side, checking expectations, pacing, POV, and voice. If compatible and style is borrowable, write `same genre` under `Style borrowing` in the main row; otherwise write `structure only`. Re-evaluate when switching books and backfill the old table. Secondary benchmarks (≤2 books) borrow single structural points only.
3. **Register and copy**: after confirmation, write into `settings/genre-positioning.md` under `Benchmark Registry`, and first copy the chapters, characters, plot, settings, style.md, and breakdown-report.md from `deconstructions/{Book}/` to `{book-dir}/benchmarks/{Book}/`. If there is no benchmark, write `Primary benchmark: none`.

## 2. Pre-Write Recall and Automatic Carrying by Stage

- **Path priority**: check `{book-dir}/benchmarks/{Book Title}/` first; if absent, fall back to `deconstructions/{Book Title}/`.
- **No-benchmark test**: `Primary benchmark: none` is written, or nothing is registered and no candidates remain after excluding this book. Then skip benchmark extraction and use this book's `settings/style.md` (or genre-pack sample excerpts if none).
- **Authority order**: `plot/emotion-modules.md` governs reader needs and tropes; `plot/pacing.md` governs information delivery, core scene expansion, and payoff; `style.md` governs only syntax, paragraph length, dialogue, good lines, and excerpts; this book's `settings/style.md` outranks benchmark style.

### Lean Recall and Script Driving

- **Lean fallback valid when**: this book has a custom style (or no benchmark), a genre pack matches, and the chapter outline's `Target emotion` plus the volume-outline segment's "What the reader wants / How the arc moves" are valid.
- **Standalone recall script**: for self-written or major revisions, run `recall_long_benchmark.js --stage world|opening|volume|outline|draft|revise --project {book-dir}` (missing entries in old libraries are skipped automatically).
- **Planning auto-injection**: `build_architect_brief.js` carries material by stage: `world` carries volume / multi-thread / stage escalation, the opening emotional path and 80% familiar / 20% fresh, character contrast / light-dark relationships / protagonist edge and power system; `volume` carries pacing loops / cross-chapter foreshadowing table and linked storylines (unbreakable + expectation handoff); `outline` carries the opening arc (Ch1–10), candidate story arcs (with internal beats, the next linked arc, and **check plot / characters / occasion before borrowing**), ≤2 core scene expansions, and the cross-chapter emotion / chapter-title baseline.
- **Drafting and major revision**: follow "planning eats the skeleton; prose eats only voice and continuity": `build_writer_prompt.js` and `recall_long_benchmark.js --stage draft` carry only same-genre source excerpts, lean pacing anchors / pitfalls, first-three-chapter entry anchors, and a single core scene expansion (a different genre borrows structure only, never voice); good lines, in-chapter emotional switches, and full-dimension review stay in `--stage revise --chapter {X}`.

### Full Recall (when lean fallback is not valid)

1. **Emotion modules**: read main benchmark `plot/emotion-modules.md` and choose 1 best-fit `selected_emotion_module` (what readers want, emotion chain, dramatic unit, replaceable items, do-not-copy); if missing, prompt `/story-long-analyze` to add Stage 3.
2. **Pacing**: read main benchmark `plot/pacing.md` and choose 1 matching `rhythm_reference` (key information → expansion method → progression function → pacing effect); if missing, same as above.
3. **Genre pack and style**: use the main session's selected official pack slug; style prefers this book's `settings/style.md`, otherwise read `style.md` only from a confirmed same-genre primary benchmark (if missing, prompt to add Stage 6).
4. **Matched chapter and source excerpts**: only when style borrowing is allowed, read 1 matching chapter summary for the scene, plus 1–2 source excerpts of 200–300 words from `style.md` into the prompt (learn only line-break and colloquial rhythm; never reuse proper nouns, objects, original sentences, or plots).

## 3. Multi-Benchmark Budget (≥2 books)

- **Primary benchmark** has exclusive rights to style and source excerpts; **secondary benchmarks** (secondary > reference) do not read their `style.md` or source, only borrow 1–2 structural or plot ideas into "emotion and pacing recall".
- With `story-explorer` deployed, query `benchmark_style_load` and likewise check style borrowing; on `missing_primary_contract`, stop and add deconstruction; on `benchmark_book_missing`, verify the title and never swap books on your own.
