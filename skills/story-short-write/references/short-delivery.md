# Short Story Phase 4: Quick Check, Short-Form Deslop and Delivery

> Read only when the draft is done and you enter final checks, deslop and delivery; do not preload in Phases 1–3.

1. **Post-draft self-check (3 required items)**: if benchmarks exist, run `recall_short_benchmark.js --stage revise --project {short-story dir}` to check data and pitfalls; confirm the opening hook is delivered and check 3 items (may delegate to `consistency-checker`):
   - (1) cross-section foreshadowing, timeline days and object accounting close (**evidence, outside help or reversal cards needed for the climax reveal must be planted with concrete preparation in the middle — never conjured on the spot; don't let the villain panic early before the reveal**);
   - (2) characters present, POV and testimony consistent (no mid-story hard cut into a villain POV; no knowledge without being present);
   - (3) region, period and industry common sense hold (if unfamiliar with a profession, write everyday stakes; don't fake expertise).
2. **Short-form deslop**: cut only (1) officialese and long preaching (2) chicken-soup or movie-voiceover lyrical endings (3) useless fabric, outfit, decor and greasy atmosphere words (4) pure-action fragments and restatement (5) engineering jargon. **Keep** direct emotional reactions (`her face changed` / `his gut dropped`), spoilers, onlookers, banter and natural `!`/`?`. `.deslop-whitelist` (one entry per line, with `# source: ...` above) **only records the author's explicit style choices; never whitelist on your own**.
3. **Short-mode verification** (scripts in `{skill root}/scripts/`), run in order:
   - `node …/normalize-punctuation.js --mode=short --quote-mode=curly {short-story dir}/draft.md`
   - `node …/check-ai-patterns.js --mode=short --check --fail-on=review_required {short-story dir}/draft.md`
   - `node …/check-degeneration.js --check --fail-on=blocking {short-story dir}/draft.md`
   - `node …/check-outline-copy.js --outline {short-story dir}/section-outline.md {short-story dir}/draft.md` (lines that must echo verbatim go under `Verbatim lines:` at the outline end, indented)
   - `node …/check-delivery-contract.js --json --min-words {MIN} --max-words {MAX} --sections {N} {short-story dir}`
   Hard errors (exit 1) allow at most 2 fix rounds; still failing → stop and tell the author; exit 2 or an unrun check cannot be claimed as passed; never leave `<!-- self-check -->` in the draft.
4. **Plain-language delivery**: report only word count, section count, highlights and next step; no script names or IDs.
