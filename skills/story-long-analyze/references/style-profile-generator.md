# Stage 6: Style Profile Generation and Standalone Rebuild

Read this file when finishing the full pipeline or when filling a missing `style.md` alone (a standalone style rebuild does not trigger Stages 1–5). `deconstructions/{Book}/style.md` is owned by this skill; when selected as a benchmark, downstream copies it on first reference.

## Principles and source priority

1. Describe the author's web-serial prose and quantitative features faithfully; do not substitute literary criticism for measured metrics. `plot/emotion-modules.md` and `plot/pacing.md` are authoritative on emotion and pacing; `style.md` covers only language rhythm, dialogue voice, and source excerpts.
2. Keep an existing complete `style.md` unchanged (update only when the author asks for enhancement); never rescan the whole book, reading at most 4–6 source excerpts by index line numbers. When source text or a valid sample is missing, stop with an error; never produce an empty style profile without source excerpts.
3. Source priority: ① existing `style.md` → ② non-empty `_style-sample.txt` (Stage 1 pre-saved 2–3 excerpts) → ③ short quotes in the opening-three-chapter breakdowns → ④ batch caches, summaries, and `breakdown-report.md` → ⑤ if fewer than 4–6 excerpts exist, pick chapters from `chapter_index.csv` covering frequent tones and read 80–150 words of continuous source per excerpt by line number (no more than 200 words) to fill `_style-sample.txt`.

## Standalone rebuild and report backfill

1. Run the inspector to confirm `stage_repairs` contains `stage6_style` or `stage6`; use existing 4–6 valid source excerpts in `_style-sample.txt`; if too few and no index exists, build only the index (without writing `_progress.md`). Prefer real full-chapter windows for quantitative metrics (avoid bias from only highlight passages); fall back to `--file "_style-sample.txt"` only when source text is missing (**never estimate by eye**):
   ```text
   node "{story-long-analyze skill root}/scripts/build_chapter_index.js" --source "{deconstruction dir}/source/original.txt" --output "{deconstruction dir}/chapter_index.csv" --locator-path "source/original.txt"
   node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" prose-stats --root "{deconstruction dir}" --chapters 1-10
   ```
2. Write `style.md` by the template (total cap 3,600 words: metrics and techniques <=1,400 words; 4–6 source excerpts of 80–150 words each <=2,100 words; notes and do-not-imitate <=100 words), then mark completion:
   ```text
   node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" mark-stage --root "{deconstruction dir}" --stage stage6 --output "style.md"
   ```
3. **Report backfill**: in a full pipeline or resumed run, before marking `stage6`, if `stage5` is complete and the report's "Style in One Sentence" still says "to be added", fill it from `style.md`; a standalone style rebuild of a legacy project does not rewrite an old report.
4. **Basis labels**: mark every conclusion `existing material` (summaries / analysis stats), `source excerpts` (4–6 excerpts covering >=3 tones; highest authority for metrics and dialogue voice), or `sample too small`.

## Template

```markdown
# {Book} Style

## Generation Record
<!-- machine-read field: Style available (read by writing recall) -->
- Source material: breakdown-report.md, opening-three-chapter breakdowns, chapter summaries, source excerpts
- Sampled chapters: Chapters {K1}/{K2}/{K3}/{K4}[/{K5}/{K6}] (80–150 words of continuous source each)
- Generated: {date}
- Benchmark path: deconstructions/{Book}/
- Style available: yes

## Quantitative Style Metrics
- Paragraphs and line breaks: median/p90 paragraph length {N}/{P90} words | <=18-word share {X}% | >60 / >90-word long paragraphs {G60}% / {Z}% | single-sentence paragraph rate {Y}% (line-break habit + 1–2 short examples)
  - Basis: source excerpts / sample too small
- Dialogue and POV: dialogue share {X}% | mean words per dialogue line {DM} (>=30-word lines {D30}%) | longest run of bare dialogue {BR} turns | POV {third-person limited / first person}
  - Basis: source excerpts / sample too small
- Emotional punctuation and colloquial texture: `!+?` {N}/1,000 words (questions {Q}/1,000) | semicolons {SC}/10,000 words | em dashes {EM}/10,000 words | ellipses {EL}/1,000 words (1–2 short examples)
  - Basis: source excerpts / sample too small
- Chapter-title baseline: median title length {TL} words | comma-titled share {TC}% (measured from `chapter_index.csv`; write sample too small if absent)

## Dialogue Push-and-Pull and Face-Slap Reactions
- Dialogue push-and-pull: {how the antagonist provokes and pressures, how the protagonist answers and sets the tone, turn length and information progression, plus 1 short example}
  - Basis: existing material / source excerpts / sample too small
- Face-slap and bystander reactions: {how public scenes stage "doubt → hidden card revealed → layered shock from onlookers and the powerful"; for romance use "coldness/misunderstanding → defending someone → others react"}
- Distinct character voices: {sentence patterns, forms of address, catchphrases for protagonist and 1–2 core supporting characters (none if absent) and the habit of replacing speech tags with action beats}

## Emotional Alternation Patterns
- Within-chapter switching: {frequency of tense/oppressive/satisfying/relaxed switches and abrupt-turn technique; write none if no abrupt turns} (Basis: existing material / source excerpts / sample too small)
- Cross-chapter cycle: {tone movement chapter by chapter for the first 20 chapters (or all if fewer), identifying a "N chapters of pressure, 1 chapter of payoff" cycle}

## Common Scene Techniques

| Scene | How to write it | Source example / reference | Applicable genres and cautions |
|---|---|---|---|
| {visual imagery and shot changes / dialogue clash / hidden-card reveal and comeback / action detail carrying emotion / information-gap pressure / chapter-end cliffhanger} | {how to cut images, chain short sentences, and order the beats} | {Chapter K short example (<=40 words)} | {which genres fit, what not to copy} |

## Good Lines and Memorable Dialogue

> Pick 3–6 lines with the strongest impact or emotional hit (add high-upvote reader comments when available); learn sentence pattern and rhythm only, never copy source lines.

| Where to use | Source line (location) | Why it grabs | How to adapt (never copy) |
|---|---|---|---|
| {Opening hook / argument pushback / climax reveal / emotional tension / chapter-end cliffhanger} | {source line (Chapter K)} | {which emotion or contrast it hits} | {sentence pattern with names and places removed} |

## Layered Imitation Guide
- Foundational layer (must learn): {paragraph-length rhythm, punctuation, dialogue reply style, plain colloquial voice — 3–5 items}
- Structural layer: {setup-to-reaction ratio, information-gap delivery, chapter-end cliffhanger — 3–5 items}
- Adaptation layer (current project): {what fits or does not fit the current genre; never copy proper names, lines, or event order}

## Source Excerpts

> 4–6 continuous source excerpts (80–150 words each), preserving original line breaks, punctuation, and dialogue; headings state "Tone | Scene" so writing-time recall can pick by scene; never copy wording.

### Slice A — Tone: {opening hook / tense} | Scene: {short-paragraph opening / conflict entry}
**Source**: Chapter {K} paragraph {P} (lines {start}-{end})
**Showcase point**: {short-paragraph opening / conflict entry / dialogue establishes character}
```
{80–150 words of continuous source text, preserving original line breaks}
```

### Slice B — Tone: {payoff / face-slap} | Scene: {dialogue push-and-pull / hidden-card reveal}
**Source**: Chapter {K} paragraph {P} (lines {start}-{end})
**Showcase point**: {dialogue push-and-pull / hidden-card reveal / layered bystander shock}
```
{80–150 words of continuous source text, preserving original line breaks}
```

### Slice C — Tone: {suspense / cliffhanger} | Scene: {chapter-end hook / abrupt emotional turn}
**Source**: Chapter {K} paragraph {P} (lines {start}-{end})
**Showcase point**: {chapter-end hook / abrupt emotional turn / punctuation rhythm}
```
{80–150 words of continuous source text, preserving original line breaks}
```

### Slice D — Tone: {oppressive / tension / relaxed / sweet — choose the book's frequent tone} | Scene: {character voice / emotional push-and-pull}
**Source**: Chapter {K} paragraph {P} (lines {start}-{end})
**Showcase point**: {character speech voice / emotional push-and-pull / pacing relief}
```
{80–150 words of continuous source text, preserving original line breaks}
```

> Choose 4–6 excerpts covering frequent tones according to the book's actual distribution; never fabricate when the sample is too small.

## Do Not Imitate
- {clear flaws or habits unsuitable for a new book; may be empty}
```
