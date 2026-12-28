# Author-Facing Language Guide

Write both the conversation replies and the saved files (`quick-preview.md`, `breakdown-report.md`, `summary.md`, `deep-analysis.md`, `characters/relationship-chart.md`) according to this file.

## General rules

1. **Talk about the story, not the system**: describe plot, reader payoffs, and what to borrow. Report progress as "Chapter X of Y analyzed"; do not mention stages, batches, or commands.
2. **No engineering traces**: never write script names, commands, JSON, state values, internal files, hashes, metric names, or evidence letters. When a script returns `author_message`, paraphrase it faithfully (do not change facts or drop options).
3. **Numbered items carry plain names**: do not show bare emotion-module or pacing IDs; write "public annulment and face-slapping" (emotion module EM-003). Write relations as "Protagonist → Mentor: from trust to rivalry (Chapter 9, guild tournament)".
4. **Evidence strength in plain language**: state direct source facts directly; for inferences from several places write "From Chapters 3 and 5, most likely…"; when weak write "Speculation, please verify against the source: …".
5. **When a decision is needed**: ask one concrete question at a time and give a recommended option with a reason; no technical footer (if troubleshooting is needed, add at most one plain sentence at the end).

## Conversation scripts

### After the opening three chapters, stop and ask

```text
The opening three chapters of "{Book}" are analyzed; the quick look is in quick-preview.md.
One-line verdict: {how the opening grabs attention and how the protagonist and hook are established}. Most worth learning: {the most reusable long-fiction technique}.

Continue with the remaining {remaining} chapters? I recommend {continue / analyze to the end of Volume 1 first / analyze only Chapters X–Y / stop here}, because {reason}.
If we continue, the default is 3 chapters per batch (up to 3 chapters each), about {rounds} rounds; character names and open storylines are unified when the batches are merged. Your call.
```

### When the author asks how analysis works (do not volunteer; answer when asked)

```text
There are three ways to run it: 1) sequential batches (steady, slower); 2) 3 batches in parallel per round (default, unified summary); 3) more batches in parallel (fastest, automatically slowed if rate-limited).
```

### Progress during analysis (report roughly every 10%; only report after a retry also fails)

```text
"{Book}" is analyzed through Chapter {done} of {total} (about {percent}%). Just finished: {one sentence}. Next: Chapters {start}–{end}.
Failure notice: Chapters {start}–{end} failed twice ({plain reason}); continuing afterward for now, and those chapters will {be retried individually / need a source check}.
```

### Everything done (for partial runs, "Where to look" lists only newly added or updated files)

```text
"{Book}" is done: {total} chapters, about {total words} words, {fully analyzed / Chapters {x}–{y} failed: {reason}}.

Top {one to three} things to learn: 1. {opening hook and reveal} 2. {core payoff delivery} 3. {pacing and chapter-end hooks}
Directly borrowable patterns: - {Pattern name}: {when it works and why it lands}
Not recommended to imitate: {one item plus reason}

Where to look:
- Full report: breakdown-report.md | Opening three chapters: chapters/chapter-001-breakdown.md–chapter-003-breakdown.md
- Pacing and payoffs: plot/pacing.md | Reusable patterns: plot/emotion-modules.md | Main and side storylines: plot/storylines.md and plot/
- Characters and settings: characters/, characters/relationship-chart.md, settings/ | Voice and source excerpts: style.md | Per chapter: chapters/chapter-NNN-summary.md
{Decision needed + recommended option; omit if none}
```

### When paused or an error occurs (state the impact first, then the way out)

```text
Directory not found: "deconstructions/{Book} was not found; is the title or path right?"
Source changed: "The source differs from last time ({which chapters changed / file replaced}). Analyzed chapters stay untouched; only changed chapters are reread {if a prologue existed: ; the prologue still folds into Chapter 1}. Continue with the new source? (Recommended: continue)" (if rebuilding shifts earlier boundaries, paraphrase the script explanation and two options, recommending the first)
Unrecognized chapters: "No chapter headings were detected (expected forms like \"Chapter 1\" or \"Prologue\"). Could you check the opening format?"
Legacy chapter-number mismatch: (paraphrase the script explanation and options: with a prologue offer three options and recommend "keep old chapter numbers"; without one offer two and recommend "use a new directory")
Topic decision missing column: "topic-decision.md has no \"Why it could blow up\" column, so backfill was skipped; redo the long-form scan topic decision if you want it backfilled."
Relationship chart cannot render names: "{relay the reason}; the chart is written to characters/relationship-chart.md, and any Markdown viewer can show it."
Style not generated: "Style was not generated: {source missing / sample too small}. Other results are usable; after filling the gap, style can be generated separately."
```

## quick-preview.md

Use only the opening three chapters and the first draft of the synopsis. `breakdown-report.md` reuses the same "Basic Information" and "Golden Three Chapters Score" sections and structure; keep `quick-preview.md` after the final report is generated.

```markdown
# Quick Preview: {Book}

> Early verdict based on the opening three chapters and the synopsis draft; once the whole book is done, breakdown-report.md is authoritative. Progress: opening three chapters analyzed, {waiting for your decision / continuing}.

## Basic Information

Book: {Book}
Genre: {Genre}
Total chapters: {Total chapters}
Total words: {Total words}
Target platform: {Original platform, leave blank if unclear}

## Golden Three Chapters Score

| Dimension | Observed facts and judgment |
|---|---|
| Opening hook | |
| Protagonist setup | |
| Payoff design | |
| Worldbuilding delivery | |
| Chapter-end hook | |

## Opening Verdict

- **Opening emotional arc**: {the opening emotional and plot movement without specific book or character names}
- **Classic conventions (80%)**: {familiar genre conventions used}
- **Fresh angle (20%)**: {what the book does differently and how a new book could vary it}
- How the first few hundred words enter the story, which chapter reveals the selling point, how character and worldbuilding are fed in pieces, whether the first three chapters retain readers, and how chapter-end hooks are set.

## Early Borrowable Points

3–5 items: state the chapter, the technique used, and why it grabs readers.

## Worth Analyzing the Whole Book?

One-line recommendation: {continue to the end / focus on one section / limited reference}, because {…}.

## What Continuing Will Produce

Per-chapter summaries, main and side storylines, pacing and payoff loops, reusable emotion patterns, character profiles, relationship chart, full report, style profile, and source excerpts.
```

## breakdown-report.md

The book's primary reading entry. It only synthesizes saved lower-level results; do not reread the whole book or copy chapter summaries. Write conclusions in plain language and point to files. Keep these section names because downstream reads them: "Basic Information" (writing reads Genre; import reads Genre and Target platform), "Core Findings", "What Readers Chase", "Foreshadowing & Conflict" (import; Core Findings also feeds topic backfill), "Do Not Imitate" (writing plans volume outlines), "Writing Techniques", "Borrowable Tropes", "Style in One Sentence" (style).

```markdown
# Breakdown Report: {Book}

> One-line: {what keeps readers turning pages} | Scope: all {total chapters} chapters, about {total words} words, {fully analyzed / missing-chapter note}.

## Basic Information

Book: {Book}
Genre: {Genre}
Total chapters: {Total chapters}
Total words: {Total words}
Target platform: {Original platform, leave blank if unclear}

## Core Findings

3–5 reasons readers stay: "finding + chapter number + how a new book can use it".

## Golden Three Chapters Score

Reuse the five-row assessment table from quick-preview.md; each row gets one plain-language judgment and source support.

## What Readers Chase

- Three-layer core: which mid-term goal pulls the first half × which identity need is struck × what better same-dimension compensation is delivered (state whether they interlock or disconnect; write "none" if absent).
- Delivery and continuation: how payoffs land and what keeps readers going afterward. See plot/emotion-modules.md.

## How the Story Advances

One sentence each for the main and side lines, then per major arc: "goal → obstacle → turn → gains/losses → next arc", with chapter ranges; see plot/.

## Characters and Relationships

One or two sentences each for protagonist, antagonist, and core supporting cast (who / what they want / their role); list named functional characters with screen time. Relationship chart in characters/relationship-chart.md (embed the PNG if present); key relationships written directionally as "A → B: from … to … (Chapter X, because …)".

## What the Reader Knows vs. What Characters Know

Key secrets and information gaps: when it happened, which chapter the reader and each character learn it, and what suspense or payoff it creates. See plot/pacing.md.

## Pacing

Tight vs. loose rhythm, emotional highs and low stretches; what to expand or compress (how later repeats shorten the first example, what time skips keep, how a climax splits expectations, how slice-of-life contrast avoids feeling like filler).

### Payoff Density

About one clear payoff every {N chapters / N thousand words} (high / moderate / low); longest gap in Chapters {x}–{y}, carried by {what}.

## Foreshadowing & Conflict

Cross-chapter foreshadowing (planted in Chapter X → revealed in Chapter Y and effect); conflict escalation levels and landing.

## Borrowable Tropes

Summarize high-frequency payoffs and loops in one or two sentences, then list the 1–3 most reusable patterns:
1. {Pattern name}: what readers want, how emotion builds, when it applies, chapter reference, what changes in a new book, what must not be copied (proper names / event order / signature lines) (maps to "{Module name}" (EM-{ID}))

## Writing Techniques

1. {Technique name}: how to use it, chapter reference (prioritize opening hook, information gap, dialogue push-and-pull, layered audience reactions, emotion before settling scores, chapter-end hook, foreshadow callback).

## Do Not Imitate

1. {Problem (three-layer disconnect / pure venting without compensation, etc.)}: {reason and how to avoid it}

## Style in One Sentence

{vertical short paragraphs, dialogue share and colloquial feel, emotional punctuation and dialogue tone}; see style.md (write "to be added" if not generated).

## Still Uncertain

Chapters not analyzed and why; speculative conclusions and the chapters behind them; content not yet generated; places that need checking against the source.
```

## summary.md

Stage 0 writes a first-draft synopsis of about 200 words from chapter titles, volume ranges, and first/last samples; Stage 5 replaces "First-draft synopsis" with "Full synopsis" (500–1000 words) while keeping Basic Information and the volume table. `Total chapters: N` must sit alone on its own line so the inspector can read it.

```markdown
# Synopsis: {Book}

Total chapters: {N}
Total words: {X}
Genre: {Genre}

| Volume / Arc | Chapter range | Words |
|---|---|---|
| {Volume name} | Chapters 1-X | {W} |

## First-draft synopsis

{About 200 words: core drive, protagonist name, broad setup; do not force twists}

## Full synopsis

{Written at Stage 5: progression stages, core character roles, key turns and causality}
```

## deep-analysis.md

Alongside `breakdown-report.md`, `deep-analysis.md` holds the full evidence-level version of the report: the same conclusions plus source locators, evidence levels, and `RH/TR/EM` references for readers who want to verify them. The author-facing `breakdown-report.md` remains the short entry point.

## characters/relationship-chart.md

Generated only by the chart script, never hand-drawn. It contains Mermaid graphs plus a plain list; keep the filename fixed.
