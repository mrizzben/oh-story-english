# Stage 0–1: Synopsis Draft and Opening Three Chapters

Read this file at the start (Phase 1 through the Stage 1 stop) and [author-facing.md](author-facing.md) for `quick-preview.md` and conversation wording.

## Stage 0: Mechanical index and synopsis draft

Build the index for a fresh run or a partial run that must read source text (do not build for complete legacy output or pure enhancement; for source changes or chapter-number mismatches see [pipeline-ops.md](pipeline-ops.md#source-changes-and-chapter-number-mismatches)):

```text
node "{story-long-analyze skill root}/scripts/build_chapter_index.js" --source "{deconstruction dir}/source/original.txt" --output "{deconstruction dir}/chapter_index.csv" --locator-path "source/original.txt"
```

Write a first-draft synopsis of about 200 words from chapter titles, volume ranges, and first/last samples (Stage 5 replaces "First-draft synopsis", see [stage5-report.md](stage5-report.md)). `Total chapters: N` must be alone on its own line so the inspector can read it:

```markdown
# Synopsis: {Book}

Total chapters: {N}
Total words: {X}
Genre: {Genre}

| Volume / Arc | Chapter range | Words |
|---|---|---|
| {Volume name} | Chapters 1-X | {W} |

## First-draft synopsis

{About 200 words: core drive, protagonist name, rough setup; do not force twists}
```

## Stage 1: Opening three chapters

Produce three single-chapter files: `chapters/chapter-001-breakdown.md`, `chapters/chapter-002-breakdown.md`, and `chapters/chapter-003-breakdown.md` (analyze only the chapters that exist if fewer than three).

### Opening three chapters web-feel audit table

Run the script for deterministic metrics first (**never eyeball or hand-compute**; trailing author notes are automatically stripped and reported):

```text
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" prose-stats --root "{deconstruction dir}" --chapters 1-3
```

Put this table at the top of `chapters/chapter-001-breakdown.md` and compare against fast-paced long-fiction measured ranges:

| Audit metric | This book (Ch1 / Ch2 / Ch3) | Long-fiction measured reference (common range) | Deviation judgment |
|---|---|---|---|
| Words per chapter | {X1} / {X2} / {X3} | Free-to-read serials 2,000–3,000; paid/KU chapters about 2,500–4,000 | |
| Median paragraph length | {N} words | 15–35 words (epic/historical can run longer) | |
| ≤18-word / >60-word paragraph share | single-sentence paragraph rate | {A}% / {B}% | {S}% | 30%–65% / low | avoid walls of text | |
| Dialogue share | {D}% | 18%–40% (higher in confrontation chapters) | |
| POV switching / `!+?` (per 1,000 words) | {POV note} / {E} | Predominantly third-person limited (first-person common in mystery/thriller) | |
| Ch1 first paragraph / first dialogue / first conflict | {F} words / word {G1} / {semantic position} | Short, punchy first paragraph; dialogue and core conflict early | |
| Protagonist-edge / selling-point reveal chapter | Chapter {H} | Most reveal in Chapter 1, no later than Chapter 3 | |
| Chapter-end hook rate and type | {3/3 etc.} | {suspense / twist / reveal / danger} | Usually about 80% (opening three chapters ideally 3/3) | |

### Single-chapter breakdown template

About {X} words | Core event: {one sentence}
**Opening emotional arc** (Ch1 only; summarize the movement across the first three chapters and first 5,000–10,000 words without proper names, e.g. "bullied into a forced marriage → reveals a hidden card and strikes back → enters a larger arena"): {emotional and plot movement}
**Classic conventions (80%)** (Ch1 only): {familiar genre conventions used} | **Fresh angle (20%)**: {what is new in the character, genre, or entry point, and directions a new book could substitute}

**Opening hook** (Ch1 focuses on entry): type {conflict / suspense / contrast / system reveal / information gap / ensemble anomaly} | technique {description} | effect: {why it grabs readers or falls flat}
**Character entry and worldbuilding**: cast {list} | protagonist setup {action / dialogue / contrast / others' reactions} | worldbuilding delivery {dialogue / event / system panel}
**Structure breakdown**: `| Paragraph range | Function {setup / conflict / payoff / hook} | Key points |` (for big scenes also tag signal → misread → pressure → reveal and second reaction, for Stage 3)
**Payoff analysis**: type {face-slapping / comeback reversal / underdog comeback / progression growth / misunderstanding escalation / audience commentary / information-gap crush / emotional payoff / business breakthrough / suspense twist} | setup-to-release ratio | emotional change
**Reaction-layer breakdown** (if present): `| Layer (doubt / shock / stronger-party reassessment / misinterpretation / spread) | Character | Reaction | Length |` (write "none" if no onlookers)
**After-release follow-up / conflict escalation / backstory reveal** (if present): opponent's true stance; escalation level; revealed information and effect.
**Chapter-end hook**: type {suspense / twist / new information / new character / reveal cliffhanger} | content {description} | what keeps reading: {the concrete question that makes the reader tap next}
**Borrowable elements**: {specific techniques that can be reused directly}
**Key chapter beats (for lossless Stage 2 `REUSE-1-3` resume without rereading the source)**: involves {names separated by commas} | causality {goal → obstacle → action → result → gains/losses} | information changes {new disclosure | reader vs. character knowledge} | state changes {net change} | three-axis pacing {event | emotion | length} | evidence {`source_locator` + 5-15 word locating phrase} | plot points fully recorded in six parts (6-12 points): `P1 **Title**: Type: X | one-line event | Characters: … | Location: … | Objects: … | Time: …`, next line `Theme tags: X | Tone: Y`.

> For Ch2–3 also check: information density / conflict escalation (vs. previous chapter) / words between payoffs. For abstract-confrontation genres (apocalypse, systemic competition) rewrite the core confrontation, urgency source, escalation mechanism, and substitute payoffs; for romance/relationship-driven stories rewrite the source of emotional tension, relationship progression, hurt/comfort rhythm, and bystander reactions.

### Save source excerpts immediately (`_style-sample.txt`)

While reading Ch1–3, **immediately copy 2–3 consecutive 200–300-word source excerpts** into `_style-sample.txt` (cover: **① opening hook, ② first payoff confrontation, ③ chapter-end cliffhanger**, preserving original line breaks, punctuation, and dialogue, non-overlapping and unedited), so writing-side recall always has source samples; Stage 6 expands to 4–6 excerpts.

```text
<!-- STYLE_SAMPLE:v1 -->
## Excerpt A
source_locator: source/original.txt:L{start}-L{end}
Tone: {opening hook / tense / payoff face-slap / suspense cliffhanger}
Showcase point: {vertical short-paragraph opening / dialogue push-and-pull / chapter-end cliffhanger}
{200–300 words of continuous source text, preserving original line breaks}
```

## Quick preview and genre payoff forms

Stage 1 delivers `quick-preview.md` (see [author-facing.md](author-facing.md) "quick-preview.md"), using only Stage 0/1 data; its "Basic Information" and "Golden Three Chapters Score" match `breakdown-report.md` and are not deleted after the final report.

| Genre | Release-layer form | Reaction-layer source | Setup-layer gap |
|---|---|---|---|
| Epic / progression fantasy | Power crush / breakthrough / system stat gain | Guild peers / rivals / strong characters shocked | Underdog suppression / broken engagement / resource lack |
| Urban fantasy / sci-fi system | Hidden card / system reward / billionaire face-slap | Ex / elites / bystanders | Bankruptcy / firing / being looked down on |
| Historical / kingdom building | Prophetic insight / modern tech crush | Advisors / monarchs / enemy generals shocked | Information gap / low status / desperate plight |
| Mystery / rules horror | Truth exposed / rule counter-kill | Villain breaks down / reader realization | Misleading clues / rule pressure |
| Romance / family drama / period | Public declaration / defending a loved one / countering toxic relatives | Rival / elders / relatives | Favoritism misunderstanding / status gap / past-life betrayal |
