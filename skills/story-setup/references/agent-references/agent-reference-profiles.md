# Agent Reference Profile Contract

> This file is the single reference list for story-architect; agent templates do not repeat it. For a question the task pack does not cover, choose `long` or `short` and load only `Common + the current profile`; do not read files outside the table on your own, and for genre packs read only the single main pack selected by the main session for this book. Other agents read per their own templates, reusing the long / short selection rules and quality coverage here.

## Selection rules

1. When the arguments explicitly say "long form / serial / chapter outline / daily updates", select `long`.
2. When they explicitly say "short story / standalone / section outline / short fiction", select `short`.
3. When the arguments do not say, decide from project artifacts: `outline/chapter-XXX.md` and `tracking/` belong to long; `section-outline.md` and a single-file `draft.md` belong to short.
4. In a new project with no artifacts yet, decide from the caller: story-long-write's genre-positioning, core-setting and outline tasks are `long`; story-short-write's concept tasks are `short`.
5. When it still cannot be determined, return `Reference Profile: unresolved` and never load both sets as a fallback.
6. Mark the start of output as `Reference Profile: long|short`; for review tasks, pick by the reviewed work.

## Common

| File | When to read |
|---|---|
| [agent-quality.md](agent-quality.md) | Review, scoring or pre-delivery checks; supplies only the cross-genre quality core, and must be loaded together with the current profile's quality coverage |

## Long profile

| File | When to read |
|---|---|
| [long-architect-rules.md](long-architect-rules.md) | Long-form project setup, benchmark registration, volume story arcs, chapter-blueprint outlines, volume emotion-curve rules and the 15 long-form genre-pack index |
| [genre-readers.md](genre-readers.md) | Selecting target readers, platform, genre boundary and tentative title for long fiction |
| [flow-opening-plan.md](flow-opening-plan.md) | Long-form project setup, setting decisions, character relationships and volume outlining (prefer the task pack when it already includes the slice) |
| [flow-outline.md](flow-outline.md) | Writing or reviewing chapter outlines, the opening three chapters, hooks and suspense/reversal pacing |
| [flow-drafting.md](flow-drafting.md) | Checking long-form prose technique, mobile serial feel, dialogue and payoff reaction layers |
| [benchmark-recall.md](benchmark-recall.md) | Read when there is an external benchmark or the task pack names recall; skip when there is no benchmark |
| [long-quality.md](long-quality.md) | Review of the opening three chapters, serial pacing, reader expectations and reserve of future setups |

The Long profile must not read `short-*` files or apply short-form techniques: fixed section counts, whole-story percentage paywall points or one-time final settlement.

## Short profile

| File | When to read |
|---|---|
| [short-quality.md](short-quality.md) | Designing or reviewing short-story opening hooks, paywall points, escalating counterattack/reversal rhythm and explicit-ledger endings |
| [short-deslop.md](short-deslop.md) | Appeal protection and long-form default rule overrides during short-story writing, deslop or review |

The Short profile must not read `long-*`, `flow-*`, `genre-readers.md`, `benchmark-recall.md` or `genre-styles/*` (long-form genre packs), nor treat volume-level, daily-serial or cross-decade-of-chapters metrics as hard gates.
