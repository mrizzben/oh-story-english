# Short-Benchmark Discovery and Voice-Slice Recall

> Read only when the project has `benchmarks/`, a deconstruction library (`deconstructions/`), or the author supplied reference novels; otherwise do not load.

A reference book is not just “trope evidence”: **a same-genre benchmark's paragraph length, spoken rhythm, dialogue density and emotional landing can calibrate this story's voice directly**; a different-genre benchmark only lends structure and beat rhythm, not voice.

> **Directory convention**: repo-root `deconstructions/{Book}/` stores analyses; `{short-story dir}/benchmarks/{Book}/` stores this story's copies; check `benchmarks/` first, then `deconstructions/`.

## 1. Filtering and matching

1. **List candidates, exclude this book**: check `deconstructions/` and `benchmarks/`, exclude this story and imported self-deconstruction dirs; if there are no candidates, write from the genre pack.
2. **Judge what each can lend by story**: compare main conflict, reader expectation and ending payoff. Only mark the book `Same genre` in the `Same genre / Different genre` column if its voice is borrowable. Otherwise write `Different genre` or `Undecided` and borrow only structure and beat rhythm. The analysis genre field is reference only; a matching title does not auto-approve. If old notes conflict with column values, re-judge and update before running.
3. **Let the author decide**: list candidates plus “None, write from the genre pack”. Record the chosen book in `setting.md` under “Reference books” and copy `deconstructions/{Book}/` to `{short-story dir}/benchmarks/{Book}/`. With multiple benchmarks, pick 1 Main reference and the rest Secondary (only 1–2 structural moves). When another benchmark dir is specified, voice permission carries over only for the same registered Main reference.

## 2. Scripted benchmark recall by phase

Prefer script recall (old library missing new sections is skipped automatically):

- **Plan (Phase 2)**: `node {skill root}/scripts/recall_short_benchmark.js --stage plan --project {short-story dir}` — reads `_meta.json` (`genre_detected`, `structure_counts.reversal_type`, `voice_metrics`), `breakdown-report.md` (core emotional movement, 80/20 old-new mix, five-part flow, emotion curve, hooks and paywall break, opening/ending, twist, full cast and relationships, hook payoffs and weaknesses), `plot-beats.md` for each beat's position, function and emotion, plus plot segments and linked sequences (check plot, character and setting before borrowing; mark inseparable sequences) and `writing-techniques.md` core scene expansions (≤3 scenes) with pitfalls; secondary references lend structure only.
- **Batch drafting (Phase 3)**: run `--stage opening|mid|climax` (lightweight: only this segment's 1 conflict or beat; source excerpts and ≤2 short dialogue lines only when a same-genre book is registered; no tables or lectures; full data and pitfalls wait for `--stage revise`). When a same-genre source is recalled, add `--no-examples` to only get “4. Prose Techniques”; different genre or undecided → skip excerpts and dialogue, keep conflict and rhythm.
- **Polish and deslop (Phase 4)**: run `--stage revise --project {short-story dir}` and check voice reference data, paywall ratio, pitfalls, same-genre line rhythm and `state-check`.
- **No analysis and red lines**: with only a source text, first suggest `/story-short-analyze`; when writing directly, hand-pick 2–3 source excerpts into “Reference books” only when registered as same genre. Learn only paragraph breaks, spoken rhythm, scene progression and sentence contrast; never reuse names, objects, lines or beat order; stats are not hard commands.
