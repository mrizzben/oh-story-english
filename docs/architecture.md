# How it works: agents, hooks and project structure

Oh Story splits long-form writing into three layers: the file system as memory, specialist agents, and automated gates. The overview is in [What it is](../README.md#what-it-is).

## Agent system

Writing skills call seven specialist agents as needed, falling back to the current session when your coding agent has not registered them. The models below are Claude Code defaults; other coding agents use their adapter settings:

| Agent | Model | Role |
|:------|:------|:-----|
| **story-architect** | Opus | Story architecture — genre positioning, outline structure, hook/twist design, emotion arcs |
| **character-designer** | Sonnet | Character design — profiles, voice, motivation chains, dialogue writing |
| **narrative-writer** | Opus | Narrative writer — prose writing, de-AI revision, format compliance |
| **consistency-checker** | Sonnet | Consistency check — fact conflict scanning, foreshadowing tracking, S1–S4 grading reports |
| **story-researcher** | Sonnet | Research — CDP search + full-text extraction, multi-source cross-verification, structured reference files |
| **story-explorer** | Haiku | Story query — read-only character/foreshadowing/setting/progress lookup, quick context loading |
| **chapter-extractor** | Haiku | Chapter extraction and legacy-asset cleanup — chapter facts, per-chapter plot points, and cross-chapter plot arcs |

Agents read relevant character, dialogue and twist references as needed. Unread files do not enter the context.

## Automation hooks

`/story-setup` deploys a unified Node.js 18+ hook runtime for Claude Code (`run-story-hook.sh` + `story_hook_cli.js` + `story_hook_core.js`, shared across Codex, OpenCode, ZCode and Antigravity), covering 8 events:

| Event | Trigger | Function |
|:------|:--------|:---------|
| `session-start` | Session start | Display branch, progress snapshot, deconstruction status, and deployment checks |
| `detect-story-gaps` | Session start | Detect setting gaps, missing outlines, foreshadowing breaks, and continuity drift |
| `session-end` | Session end | Optionally log session end to `tracking/session-log.txt` (when `STORY_SESSION_LOG=1`) |
| `pre-compact` | Before context compaction | Save progress snapshot path and line-count summary |
| `post-compact` | After context compaction | Prompt to read progress snapshot for context recovery |
| `pre-tool-commit-advisory` | git commit | Check hardcoded attributes and setting required fields (warning only, non-blocking) |
| `pre-tool-prose-guard` | Before writing prose (Bash/Write/Edit) | Hard-blocks prose writes on unexpanded shell variables, missing/empty (<30 words) single-chapter or range outlines (`outline/chapter-001.md` / `outline/chapter-001-010.md`), missing `section-outline.md`, or missing/corrupt `_tracking-state.json`; prior-chapter toxic phrasing, uncommitted chapter gaps, and manual `tracking/context.md` status edits emit non-blocking pre-write advisories |
| `post-tool-prose-check` | After writing prose (Write/Edit) | Lightly scan for truncation, leaked workflow terms, and deterministic AI phrasing (advisory; writing short-form `draft.md` automatically switches to short-form soft-advisory mode for style-only findings while still flagging hard truncation/degeneration signals; word count is measured by the writing workflow before delivery) |

## Project file structure

The project keeps settings, outlines, manuscript, and tracking in separate files. Each chapter loads only the records it needs and commits the changes that actually happened, so continuity does not depend on an ever-growing chat history.

Only `story-long-write` and `story-short-write` manage and query author memory. `story` routes related requests; de-AI revision and review use the style requirements passed by the writing workflow.

Author memory stays separate from any one book's continuity tracking and lives in two stores so preferences travel with the book: the workspace `.story/author-memory/` holds global, genre, and workflow preferences (`AP` ids), and each book directory's `.story/author-memory/` holds only that book's preferences (`BP` ids). Both share the same layout:

```text
.story/author-memory/
├── _author-memory-state.json  # Single source of truth
├── author-profile.md          # Confirmed preferences used in creation
└── change-log.md              # Auditable replacement and withdrawal history
```

Only preferences the author states explicitly are recorded; nothing is inferred from repeated edits or finished drafts.

Root counters at the project root: `novels/` (long fiction), `short-stories/` (short fiction), `deconstructions/` (analysis library), and `benchmarks/` (per-book benchmark copies under a book).

**Long-form:**

```
novels/{Book Title}/
├── settings/
│   ├── world/              # Background, power systems, etc. — one file per topic
│   ├── characters/         # One file per character (Harper.md, Ethan.md)
│   ├── factions/           # One file per faction/organization
│   ├── relationships.md    # Character relationship map
│   ├── synopsis.md         # Full-book synopsis
│   ├── style.md            # Book-level prose style (optional)
│   └── genre-positioning.md # Genre pack + benchmark analysis
├── outline/
│   ├── outline.md          # Full-book volume-level structure
│   ├── volume-001.md       # One per volume: volume expectations + storylines + story arcs + emotion arc + foreshadowing
│   ├── chapter-001.md      # Single-chapter or range outline (e.g. chapter-001-010.md): chapter flow + scenes + plot threading + cast order + beats and hooks
│   └── ...
├── manuscript/
│   ├── chapter-001.md      # Also accepts chapter-001-title.md
│   └── ...
├── benchmarks/             # Benchmark reference (structured subdirs synced from deconstruction)
│   └── {Benchmark Book}/
│       ├── chapters/           # Benchmark chapter summaries and deep dives
│       ├── characters/         # Structured character profiles (synced from analyze)
│       ├── plot/               # Plot index and core notes (README.md / storylines.md / pacing.md / emotion-modules.md, synced from analyze)
│       ├── settings/           # Structured world settings (synced from analyze)
│       ├── style.md            # Benchmark voice used before daily writing
│       └── breakdown-report.md # Analyze skill output
├── tracking/               # File-first continuity state
│   ├── _tracking-state.json # Master tracking data (not loaded into prose prompts)
│   ├── context.md           # Auto-generated continuity card
│   ├── chapter-records/     # Per-chapter continuity changes (chapter-001.md)
│   ├── character-status/    # Auto-generated snapshot per core character (Harper.md)
│   ├── foreshadowing.md     # Auto-generated current foreshadowing list
│   └── timeline/            # Auto-generated author-truth.md and reader-known.md
├── research/               # story-researcher output
│   └── {topic}.md           # Split by research topic
├── publishing/             # story-publish platform material (optional)
│   └── amazon-kdp.md
└── .story/                 # Hidden workspace dir (outline-notes/, author-memory/, work/)
```

**Short-form:**

```
short-stories/{Title}/
├── setting.md              # Story core, characters, platform tone, and twist design
├── section-outline.md      # 8-section structure + emotion curve
├── draft.md                # Final draft
├── benchmarks/             # If a reference story exists (synced from deconstruction)
│   └── {Book}/
│       ├── breakdown-report.md
│       ├── plot-beats.md
│       └── writing-techniques.md
└── .story/author-memory/   # Optional book-level author memory
```

The eight-section short-form outline is just an example; the actual section count follows the confirmed design and length target.

**Deconstruction library and auto-recall:** Deconstruction skills save structured outputs under `deconstructions/{Book Title}/` at project root — long-form splits chapters (`chapters/chapter-001-summary.md`, `chapters/chapter-001-breakdown.md`), characters, plot (`plot/README.md`, `plot/storylines.md`, `plot/pacing.md`, `plot/emotion-modules.md`, `plot/scattered-plot.md`, `plot/summary.md`), settings and `style.md`, plus `breakdown-report.md`, `summary.md`, `quick-preview.md`, `deep-analysis.md`, `source/` and `_meta.json`; short-form outputs `breakdown-report.md`, `plot-beats.md`, `writing-techniques.md`, `source/` and `_meta.json`. Both pipelines include deterministic validators (`validate_long_output.js` and `validate_short-output.js`) to verify structure and format integrity. Writing skills read from the book's `benchmarks/{Book}/` first and fall back to root `deconstructions/`: long-form uses `build_architect_brief.js` and `build_writer_prompt.js` to inject story skeletons, plot chains, emotion modules, pacing, and tone-matched slices per stage, while short-form uses `recall_short_benchmark.js` for benchmark structure and prose-slice recall. The book's own style always takes priority; benchmark style only fills unspecified dimensions.

**`.active-book`:** a text file at project root containing the active book's relative path (for example, `novels/Wayfarer`). Hooks and writing skills use it to locate the current project.
