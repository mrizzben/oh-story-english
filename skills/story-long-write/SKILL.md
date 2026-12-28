---
name: story-long-write
version: 2.0.0
description: "Long-form fiction planning and drafting for English-market web serials and commercial novels. Supports structure-only discussion, outlining volumes, and drafting chapter outlines; writes chapter prose only when explicitly requested. Triggers: /story-long-write, \"help me start a book\", \"set up the premise\", \"draft the volume outline\", \"plan the plot\", \"write the outline\", \"fill in chapter outlines\", \"daily update\", \"continue writing\", \"revise chapter X\", \"rework\", \"rewrite chapter X\"."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-long-write: Long-Form Fiction Writing

Help authors build a compelling long-form serial from concept and volume outline through chapter outlines and steady publication.

## Read Before Writing (Mandatory, Read First)

Before any work, read the manual for this task type and the selected genre pack from the table below. This is the only reading list; reading only this file, grepping, or skimming does not count. If a file is missing or has not been fully read, stop and report the path; **never write first and read later**. Re-read for every task.

| Moment | Mandatory | Read only when condition applies |
|---|---|---|
| Project start, premise, volume outline | `references/flow-opening-plan.md` + selected main pack | Benchmarks: `references/benchmark-recall.md`; subagents: `references/agent-calls.md` |
| Chapter outlines, filling gaps | `references/flow-outline.md` + selected genre pack | Benchmarks: `references/benchmark-recall.md`; subagents: `references/agent-calls.md` |
| Write a chapter, daily updates | `references/flow-drafting.md` + selected genre pack | Lean recall not valid or benchmark slice needed: `references/benchmark-recall.md`; subagents: `references/agent-calls.md`; first-chapter initialization or tracking errors: `references/tracking-protocol.md` |
| Major revision, rework | `references/flow-revision.md` + `references/flow-drafting.md` "Prose Craft and Mobile-Serial Pacing" + selected genre pack | Subagents: `references/agent-calls.md`; tracking errors: `references/tracking-protocol.md` |
| Manage author preferences | `references/author-memory.md` (stop when done; no book setup, no prose) | — |

- **15 genre packs (`references/genre-styles/`, read the main pack per book)**: `epic-fantasy`, `progression-fantasy`, `urban-fantasy`, `science-fiction`, `post-apocalyptic`, `romantasy`, `contemporary-romance`, `dark-romance`, `mystery`, `thriller`, `horror`, `historical-fiction`, `young-adult`, `literary-fiction`, and the fallback `general-long`.
- The main session reads the author's intent, synopsis, and existing prose, then chooses the main pack by core conflict and reader expectations, not by tags. First write the official pack slug under `Genre pack` in `settings/genre-positioning.md` (direct reads may use `scripts/slice_long_genre_pack.js --stage plan|write` to load sections). For old drafts missing this field or when direction changes, re-read and choose again.
- When dispatching `story-architect`, the main session reads the matching flow manual and `agent-calls.md`; when dispatching `narrative-writer`, that agent reads its own table and must not be replaced by an ad-hoc prompt. Before drafting or revising, read the book's `settings/style.md`.
- **Record this round's constraints**: re-read the request, chapter outline, and volume outline; record word range, must-happen items, must-not-happen items, time anchor, and stopping point verbatim. Reference files do not override established facts; write the author's word range into the chapter outline's `Word range` field.

> Professional agents check only the current host: Claude `.claude/agents`, OpenCode `.opencode/agents`, Codex `.codex/agents` TOML, Antigravity `.agents/agents` (`invoke_subagent` + same-name `TypeName`); ZCode checks enabled plugin-registered roles and dispatches with the `Agent` tool according to its schema, without requiring `.zcode/agents`. If an unknown agent is returned, degrade gracefully; do not degrade merely because another host's directory exists.
>
> Version: when the project root `.story-deployed` `agents_version` differs from `agents_version: 51`, still check and spawn, and add one line: "The writing assistant is an older version; run /story-setup (on ZCode, update the plugin first), then start a new session." If it is greater than 51, add a note to update oh-story first. Degrade to solo/direct only when the current host's role is missing or cannot be invoked, and tell the author only: "I'll write this one myself."

## Platform and Reader-Mode Quick Reference

| Platform | Plot-led strengths | Romance / character-led strengths | Typical chapter length (words) |
|---|---|---|---|
| **Royal Road** | Hard hook, visible progression, early conflict or protagonist edge; mobile-friendly paragraphs, strong chapter-end hook | Relationship arcs still need clear stakes and momentum; avoid slow-burn openings | 1800–3000 (default 2200) |
| **Wattpad** | Fast payoff, immediate stakes, high-concept premise; short chapters and frequent hooks | Voice-forward, chemistry-forward, strong romantic tension; cliffhanger-driven updates | 1200–2200 (default 1600) |
| **Amazon Kindle Unlimited** | Solid genre promise, clear progression and rising stakes; first chapter plants a question, first three chapters prove the promise | Character-driven emotional stakes, clear tropes, satisfying romantic beats; steady escalation | 2500–4000 (default 3000) |
| **Ream / Substack serial** | Direct subscription hook, consistent update rhythm, strong chapter-end pull | Intimate reader relationship, ongoing emotional arcs, community and bonus tie-ins | 2000–3500 (default 2500) |
| **General default** | — | — | 2500 |

- **Reader-mode differences**: Plot-led books center on goals, escalation, visible gains, and consequences, with relationship threads in support. Romance-led books center on emotional stakes, chemistry, and the protagonist's agency, with plot and growth supporting both. Most English-market serials blend both; keep the main promise clear and let the secondary thread support it. Chapter counts are English words; author ranges are honored as written, with default tolerance of 88–112% internally and 85–115% for author-facing bands.

## Writing Workflow and Authorization Boundary

First settle the target, deliverable scope, and stopping point, then inspect project state; an empty project does not authorize starting a whole book.

| Scenario | Trigger | Workflow |
|---|---|---|
| **Structure discussion** | "just discuss / pressure-test the story structure" | Propose options only; do not create a project or write files |
| **Outline planning** | "write the outline / plan the plot / plan volume X / open a new volume" | Run `flow-opening-plan.md` through the volume outline, then stop; no chapter outlines, no tracking |
| **Chapter-outline planning** | "chapter outlines / fill in / expand / write or revise chapter N's outline" | Run `flow-outline.md`; only fill or revise the named range; no prose |
| **Start a book** | "help me start a book" (no level specified) | Direction → settings → volume outline → first 10 chapter outlines; **stop at chapter-outline delivery; never auto-draft prose** |
| **Set the premise** | "set the premise", or genre-positioning is missing characters or relationships | Run `flow-opening-plan.md` through settings, then stop |
| **Write a specific chapter** | "write chapter N" / "write chapter 1" / "start a book and write the first chapter" | Run `flow-drafting.md` for the named chapter only, then stop; if prerequisites are missing, add only the necessary settings, volume outline, and named chapter outline |
| **Daily updates** | "daily update" / "continue" / "continue writing" **and** existing prose and tracking | Run `flow-drafting.md` daily batch (default 2–3 chapters, at most 3 per turn) |
| **Major revision** | "revise chapter X" / "rework" / "rewrite chapter X" | Run `flow-revision.md`; chapter-outline-only edits do not enter this flow |

- **Object first and continuation**: "write/revise chapter N's outline" is planning, not prose; "continue / follow this" does not widen scope, and work stops when the named step is done; "continue writing" means prose — if the next chapter has an outline, write it, and if the last turn was planning ask "Continue with the prose for Chapter N?" (default yes). Planning mode does not write tracking or dispatch the writer.
- **Bare invocation stopping point**: `/story-long-write` with no clear intent only diagnoses the project and offers plain-language options; **never auto-enter prose drafting, and never default an existing project to a 3-chapter daily batch**: empty project → "discuss structure / write the outline / help me start a book"; outline but no prose → "fill in chapter outlines / write chapter 1"; prose plus tracking → report progress and offer "plan the next volume / daily update of 2 chapters / revise chapter X".
- **Matching priority**: planning resolves in order structure discussion → chapter-outline planning → outline planning → start a book; prose resolves in order major revision → write a specific chapter → daily updates.

### Reporting to the Author

Reports, questions, and stopping notes to the author tell only the story: what was written or changed (chapter title, core events); decisions needed from the author (plain question + options + recommendation); and the next step. **Strictly forbidden**: script names, field names, parameter names, status codes, version numbers, and internal list names. Numbers must carry a story label (for example, "foreshadowing F012 (the sealed letter)"). Check results get one plain-language sentence, with no technical notes and no code-fence blocks.

### Paths and Hard Constraints

- `{skill root}` is this skill's directory.
- **Never read a full volume outline**: always use `node {skill root}/scripts/outline_view.js --chapter {N} {volume-outline-path}` (or `--unit` / `--contract` / `--toc`).
- **Tracking always goes through transaction scripts**: read and write with `node {skill root}/scripts/tracking_commit.js` and `storyctl.js`. Primary data lives in `tracking/_tracking-state.json`; derived views are generated automatically and must not be hand-edited (see `references/tracking-protocol.md`).
- **Three tiers for new material** (shared by outlining, prose, and handling; the test is whether the next chapter needs to know it existed):
  - **Write directly**: micro-connections, passersby, objects, place details, one-off dialogue, on-scene details; no declaration.
  - **Add and record**: named supporting characters, factions, reusable location traits, ability forms, rules, scales, new foreshadowing, new relationships or promises, objects left for the protagonist; in outlining, file it before referencing it; in prose, write it and list each item in the declaration table (write `0` if none; final line "Not written this chapter"), and the main session checks it into tracking; new foreshadowing is appended in sequence to this volume's foreshadowing table (that is not a volume-outline change).
  - **Ask the author first**: new main-plot events or twists, the protagonist edge's rules and power tiers, truth or foreshadowing resolution, price and wealth scales, reader expectations, drafting ahead of schedule, changing a chapter-outline outcome or a character decision, adding a main line to the volume outline, touching this volume's main line or late-reveal secrets, or conflicting with an established rule; do not write it into prose, and in outlining put it on a pending-candidates list and ask the author. When unsure: while drafting, follow add-and-record; while handling, follow ask-first.

## Workflow Handoff

**Pipeline:** Long Fiction | **Position:** Writing (3/3)

- After a draft: AI-tell cleanup `/story-deslop` | multi-perspective review `/story-review` | analyze a reference book `/story-long-analyze` | scan the market `/story-long-scan` | write a short story `/story-short-write`
