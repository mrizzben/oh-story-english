# Prose Drafting, Daily Updates, and Mobile-Serial Pacing (flow-drafting)

> Who reads: the main session reads this whole file when writing a chapter or scheduling daily updates (use `slice_long_genre_pack.js --stage write` to load genre pack sections 4–5); `narrative-writer` reads "Prose Craft and Mobile-Serial Pacing" and genre pack sections 4–5 (skip if already injected in the task brief).

---

## Main Session Scheduling and Daily Updates

### Fix Missing Files First (fix before writing; do not force a draft this round)

- Fix `tracking_commit.js check` errors (exit 2) first; for only `drift_warnings`, ask the author whether to absorb manual edits back or rebuild from JSON.
- Existing prose missing `_tracking-state.json`: run `/story-import` first; for a new book before chapter 1, read the main-session tracking protocol and initialize chapter 0.
- Missing chapter outline: when writing a specific chapter, create it per `flow-outline.md` and run `check-outline-contract.js`; in a daily batch, stop before that chapter and ask the author. Missing `Target emotion` or `Protagonist goal / key choice`: fill from the volume outline before writing. When continuing a half-finished import to chapter N+1, add a story arc covering that chapter at the end of the volume outline first.
- Temporary files go only in `{book-dir}/.story/work/chapter-{NNN}/`, never in `/tmp` or the book root.

### Daily Batch Control (serial by chapter, at most 3 chapters per turn)

- The main session writes **serially, chapter by chapter** (never draft chapters concurrently). First run `tracking_commit.js check` to get the next chapter number; write 2–3 chapters per batch, stop when the batch is full, and run cross-chapter checks (dedupe, highlight expectations, foreshadowing consistency, pending items). Never auto-continue to another batch.
- For missing old information, look up from nearest to farthest: `grep` `tracking/foreshadowing.md` or `tracking/character-status/{Name}.md` → the last 5 `tracking/chapter-records/` entries → re-read at most 1 chapter of prose.

### Single-Chapter Execution Flow

1. **Get outline and context**: read `outline/chapter-{N}.md` + run `outline_view.js --chapter {N} {volume-outline-path}` (reuse the same arc excerpt; never read the whole volume outline) + `tracking_commit.js check` + read `tracking/context.md` and all 7 sections plus the settings named in the chapter outline.
2. **Assemble prompt and prior material**: run `build_writer_prompt.js --project {book-dir} --chapter {N} --out` (save the plain prompt; reports go to stdout; on exit 2 fix and rerun; if self-writing, query benchmarks with `recall_long_benchmark.js --project {book-dir} --stage draft --chapter {N}`). Prose eats only voice and continuity (good lines and full review stay in `--stage revise`), carrying recent state, foreshadowing, excerpts, and pitfalls; **before writing, read 1–2 source excerpts to calibrate voice**.
3. **Write prose**: finish the whole chapter in one pass; stop when the approved content is complete. When `narrative-writer` is deployed, dispatch per the agent-calls reference; if the main session writes, simultaneously list new-material declarations (write `0` if none).
4. **Post-write checks**: run `storyctl.js chapter check --project {book-dir} --chapter {N} --fix-punctuation --plain` (includes `check-ai-patterns.js` and `check-degeneration.js`).
   - Hard blockers (degeneration / repetition / truncation / engineering terms) and S1/S2 conflicts must reach zero; for `review_required`, inspect each line in the prose; revise genuine AI-tell phrasing; when it is a real web-serial selling point or required by plot, attach `--ack <rule-id>:<reason>` when committing. When the author explicitly asks to skip checks for this chapter, add `<!-- deslop:skip -->` under the title line.
   - **Outside the word band**: on under-length, do not pad; ask the author with the word-count options below; on over-length, run delete-only compression once (delete only filler, add no plot); if still over, ask the author to choose (below half the target requires the author to insist before adding `--force`).
5. **Consistency and commit**: when the declaration table is not `0`, dispatch `consistency-checker` per the agent-calls reference (or self-check in the main session), and triage as register / fix / ask-author per SKILL.md "Three tiers for new material" (items in "Not written this chapter" that the chapter outline did not specify are appended to `.story/outline-notes/{arc-id}.md` under "Added while outlining"; ask-author items pause commit and ask the author). After confirming no blockers, run `tracking_commit.js draft --project {book-dir} --chapter {N}`, fill `delta` and changed-character snapshots, then run `storyctl.js chapter commit --project {book-dir} --chapter {N} --input {work-dir}/tracking.json` (on error read the main-session tracking protocol). `tracking_committed: true` means complete.

### Reporting to the Author (plain language, no code-fence blocks)

<!-- author-report -->
```md
Chapter {N}, "{Chapter Title}", is ready, about {word count} words.
This chapter: {two or three sentences on what happened, where the payoff is, and what hook it stops on}.
{One plain sentence each if there is a new character/setting to note or an author preference was not applied; delete if none}
I checked the settings and earlier chapters: {no conflicts found / fixed one inconsistency}.
Next chapter: Chapter {N+1}, "{Chapter Title}". Shall I keep going?
```

- **End of a daily batch**: combined report with one sentence per chapter + deviations / items awaiting a decision + next batch progress.
- **Outside the word band** (still over or under after one delete-only pass): report the gap between target and actual plus the reason, and give 3 options: `1. Keep it at this length (recommended; do not mark recommended if under half the target) / 2. Revise the outline or target and rewrite / 3. Drop this chapter`.
- **Ask-author items**: explain in story language what is affected; give `1. Keep/add it and update the outline accordingly / 2. Drop/omit it and follow the original chapter outline` + recommendation; this chapter's commit pauses.

---

## Prose Craft and Mobile-Serial Pacing

Conflict priority: **author's request this round > this book's `settings/style.md` > author memory > primary benchmark source excerpts > this book's genre pack > defaults in this section**. Style does not change chapter-outline facts or word range.

### 1. POV and Opening Speed (Aligned with Serialized Long-Form Rhythm)

- **Third-person protagonist POV** (first person allowed when requested or for first-person-leaning genres): **do not bounce between multiple minds inside one scene**; thoughts, complaints, and weighing options come out in the character's voice, not narrator lecturing; visible reactions in the scene can be shown; **use a standalone `...` line as a transition to an opponent / authority / love-interest POV** to show enemy scheming or reaction (except strict single POV or first person).
- **The first-three-chapters rule** (relaxed only for slow-burn platforms when requested):
  - The opening paragraph, one or two crisp sentences, throws out the predicament, humiliation, spectacle / broadcast, or protagonist-edge anomaly; **no pure scenery, biography, or setting-dump throat-clearing in the opening one or two paragraphs**;
  - Bring the first dialogue into the core scene quickly (do not copy the blurb) and go straight into conflict (monologue / spectacle openings may arrive slightly later); deliver background through conflict; use job titles for passersby, not full names;
  - Run one opening pattern from `flow-outline.md` all the way through (payoff reversal / three-chapter build-up + stepping stones / real-world pain point + incremental stats progression + peer contrast / strong concept + dual POV or reader-reaction chorus); show the selling point / trump card early and give visible feedback;
  - All first 3 chapters must end on a strong hook; after chapter 1 the reader must know what the protagonist is trying to do right now.

### 2. Phone-Screen Layout and Rhythm

- **Short mobile paragraphs plus lived-in, human voices**: **most paragraphs in regular genres are 1–2 sentences, around 12–25 words (short beats ≤18 words); split action, dialogue, and reaction into separate paragraphs; avoid consecutive long paragraphs over 60 words (when the book registers `Paragraph rhythm: relaxed`, averages may run 25–35 words, but never push past 80 words)**; use fewer semicolons and stiff summary phrasing, and more rough spoken language and immediate stake reactions; use `?` and `...` to leave natural pauses; avoid action-only beats without thought, repeated "because/so", and cross-chapter verbal tics; for over-length, delete filler only.
- **Keep rhythm steady from chapter 4**: when changing location or moving into intrigue, keep plain spoken language and human calculation; use a standalone `...` line to skip transitions; don't expand into info-dump bricks.
- **Short dialogue drives momentum**: put dialogue lines on their own lines; **a clash can run 3–6 short lines without narration (each crisp; avoid speech-like lines ≥30 words)**, don't force prop actions into every line, and don't give every character the same deadpan fixed gestures ("didn't look up / voice low / half a beat / knuckles"); speech fits the period and setting.
- **Don't turn non-business stories into ledgers; keep life on the page**: keep only key objects that change the situation; **in non-business/resource-driven stories, don't turn conflict into full-page account statements and dense numbers (capture 1–2 decisive numbers per scene)**; translate jargon into plain speech instead of spec sheets, cut irrelevant materials, outfits, and furnishings; object names line up with the records (use natural shorthand in dialogue; don't report balances every chapter); don't repeat signature objects, action words, or fixed sentence patterns across chapters; time, objects, and common sense stay consistent.
- **Play the main scene through and keep length under control**: a single chapter focuses on **1–2 scenes** (1 main scene in a 2,200-word chapter, 2 in a 3,000-word chapter); write the steps, pain points, and push-pull fully; don't cram two big scenes and crush the word count; light chapters can let banter run.

### 3. Direct Emotion, Romance-Led Tone, and Punctuation Rhythm

- **Four direct channels**: 1 name the emotion directly ("He laughed in anger" / "A weight sank in his chest"); 2 immediate internal calculation and complaint; 3 retort dialogue and action choices; 4 outcomes of action and object changes.
- **Web-serial reactions and romance-led tone**: **no templated physiological reactions, greasy atmosphere labels, narrator blunt announcements of relationship progress, or narrator commentary / summary lines** (leave it to pauses and action; see the deslop banned-word list). **De-greasing a romance lead does not mean flattening their edge or the attraction** — keep equal footing and dependable support, while retaining pressure, sharp edges, obsession, and controlled loss of composure; don't grind them into a spineless tool.
- **Punctuation by genre**: **narration defaults to `.`**; `!` is reserved for true spikes (sweet romance, M/M, and restrained genres use fewer; progression fantasy, comedy, and chaotic-perspective stories may loosen slightly; no narrator shouting and no `!!!`); narration `—` (em dash) sparingly; `...` for trailing off, system panels, or standalone hard cuts.

### 4. Dialogue-Driven Scenes and the Payoff-Reaction Layer

- **Dialogue clashes**: short dialogue drives momentum; no full-paragraph reveal lectures; **split reveals, confrontations, or deductions into a short Q&A chain: one key fact → reaction / objection → follow-up; never dump a whole monologue at once**; solo scenes can use less dialogue; ensemble and slice-of-life chapters can use more dialogue to drive scenes.
- **Agency payoffs and reactions**: earn payoff through **real resistance, opponents biting back from self-interest, and the protagonist breaking out with an unexpected real move**; no mechanical "look down on → crush → onlookers gasp", no coincidental eavesdropping dumping the whole plan, no forced feigned ignorance that violates what a character knows; after winning, show weight through insider breakdown, interested parties changing their tune, or authority imagination; land real benefits and leave future pressure.
- **Play key scenes step by step**: key big scenes follow "sign / anomaly → misjudgment or initial reaction → pressure / obstacle → reveal and second reaction"; don't jump to the outcome in two lines; light slice-of-life or transition scenes are exempt; don't force extra drama to pad.

### 5. Reading Reference Excerpts Before Writing and Long-Form Real-AI-Tell Self-Check

- **Read source excerpts before writing**: read only `style.md` from a primary benchmark approved for style borrowing, or genre-pack source excerpts, to calibrate voice (never copy names or plots); revisit opening chapters periodically in later arcs to keep voice stable; weave light transitions between tight conflicts.
- **Hard format floor**: single `\n` between paragraphs, no blank lines, no indentation, no `**` in prose, consistent quotes (default `"..."` with `'...'` inside), zero engineering terms outside the title (this chapter / last chapter / earlier / foreshadowing / chapter outline / reader).
- **Post-write cross-chapter continuity and hard-error self-check (3 mandatory)**: ① timeline day arithmetic does not collide (yesterday / two days ago / countdowns line up); ② props, accounts, and dialogue connect across chapters (no old debt or object appears without setup; nothing taken in the previous chapter reappears later); ③ limited POV, present characters, and regional / period / industry common sense stay consistent (don't switch to villain POV or grant knowledge to absent characters; if unsure about a professional detail, write everyday negotiation rather than inventing specifics); delete stiff literary summaries along the way.
- **Real AI-tell blacklist**: ① bureaucratic prose and empty philosophical endings; ② action-only fragments drained of inner life; ③ useless material / outfit empty shots and greasy labels (lowered eyes / white knuckles); ④ copying the chapter outline or zero-resistance transitions; ⑤ engineering terms. Record intentional special usages in `.deslop-whitelist` (one per line; preceding line `# Source: ...`).
