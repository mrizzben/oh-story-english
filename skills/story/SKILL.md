---
name: story
description: "Main entry point for the English-fiction writing toolkit. Routes requests to the right skill and can start the local Dashboard. Triggers: /story, $story, /story dashboard, \"I want to write a novel\", \"remember my writing habits\", \"open the dashboard\", \"check for updates\"."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story: fiction toolkit router

Identify the user's writing need and route to the matching skill.

## Routing table

Host invocation forms: Claude Code and OpenCode use `/story-*` (Claude plugin installs use `/oh-story-english:story-*`), or `Skill("story-*")`; Codex and ZCode use `$story-*` (Codex also supports `/skills`); OpenClaw uses `/skill story-*`; Antigravity and Reasonix pick from the skill entry or name it in plain language. The table below writes `/story-*`; substitute per host elsewhere in this file as well.

| User intent | Example keywords | Route to |
|---|---|---|
| Long-form planning/writing | discuss novel structure, plot a story, start a book, write an outline, expand chapter outlines, novel, web serial | `/story-long-write` |
| Publish prep | publish, retail listing, title/blurb/tags, book metadata, launch prep | `/story-publish` |
| Write short stories | short story, short fiction, flash fiction, short read, 5k-word story | `/story-short-write` |
| Deconstruct a long book | deconstruct, analyze this book, break down this novel, opening chapters | `/story-long-analyze` |
| Deconstruct a short story | break down this short story, analyze this short | `/story-short-analyze` |
| Long-form market scan | bestseller charts, what is trending, what is rising, Royal Road, Wattpad, Kindle Unlimited, Ream | `/story-long-scan` |
| Short-form market scan | short story rankings, Kindle Short Reads, literary magazines, anthologies | `/story-short-scan` |
| Topic decision | what should I write, what is selling, help me pick a topic | long `/story-long-scan`, short `/story-short-scan`; ask length first if unstated |
| Prose polish / remove AI tells | remove AI tells, sounds like AI, tighten prose (default revision pass: strip AI voice and filler, keep established plot) | `/story-deslop` |
| Editor review / manuscript review | review, edit check, consistency check, does the plot hold up (diagnose only: hook, pitfalls, characterization, logic) | `/story-review` |
| Cover | cover, cover art, cover prompt | `/story-cover` |
| Environment setup | get ready to write, set up workspace, initialize | `/story-setup` |
| Browser control | browser, scrape, logged-in session | `/browser-cdp` |
| Import a novel | import, reverse-parse, bring my manuscript in | `/story-import` |
| Dashboard | dashboard, workspace view, browse deconstructions, browse project files, open project panel | see "Dashboard and version updates" below |
| Check/update version | check for updates, is there a new version, upgrade, update toolkit | see "Dashboard and version updates" below |
| Switch/list books | switch book, change book, list my books, which book am I writing, switch project | see "Multiple books" below |
| Manage author habits | remember my writing habits, author profile, organize author memory, forget this preference | see "Author habit management" below |
| Story lookup | find a character, find a plot thread, check progress, look up a setting, what is the state, where am I | see "Lookups" below |
| Research | research, look this up, investigate, search for it | see "Lookups" below |

If intent matches clearly, call the corresponding skill; if nothing matches, ask only for the missing detail. When the user says "I want to write a novel" without saying long or short, ask about length before routing. **Golden order for review and polish**: run `/story-review` first (diagnose only; settle plot, characters, logic), then `/story-deslop` (default revision pass; polish prose, remove AI voice and clean punctuation). Do not polish before large plot changes.

### Bare invocation and new users

If the user only says `/story` with no detectable intent, do not dump the routing table; give four plain choices: "Start or continue a novel" → `/story-long-write`; "Write a short story" → `/story-short-write`; "Make a chapter sound less like AI" → `/story-deslop`; "More (deconstruction, market scan, import, review, cover)" → then list the advanced options. If the project is not deployed yet (no `.story-deployed` at the project root), suggest `/story-setup` first and explain that a new session must be started after setup for the writing assistant to take effect.

When the author explicitly asks for platform listing material (title, blurb, tags), route to `/story-publish`; saying only "start a book" still goes to long-form writing. A standalone `story` install from ClawHub does not include story-publish; if it cannot be found, tell the author plainly to install the full skill package rather than inventing platform tags from memory.

### Import-then-continue order

If the user asks "setup or import first?", answer directly: **recommended: `/story-setup` first, open a new session, then `/story-import`; after importing a long book say `/story-long-write write chapter N` (N is the next chapter after the import), and for a short story use `/story-short-write` to finish the concept first**. If the user already triggered `/story-import`, continue with story-import's own environment check: when not set up, let the user choose between setting up first or continuing with serial import.

## Book directory detection

"Book directory" and "current book" in this file are resolved as follows:

1. If the project root's `.active-book` points to an existing directory inside the project, that is the current book.
2. Otherwise search up to 4 levels below the project root (skip directories starting with `.`, `node_modules`, `deconstructions/`, `benchmarks/`); a book directory contains a `tracking/` or `manuscript/` subdirectory, a `draft.md` file, a `settings/genre-positioning.md` file, or both `setting.md` and `section-outline.md`; if multiple books are found with no `.active-book`, ask the author to choose (as in "Multiple books").
3. Length: a `manuscript/` or `settings/` subdirectory marks a long-form book; a `draft.md` or `setting.md` file marks a short story.

When no book directory is found: to start a writing project, run `/story-setup` first; for pure structure talk, topic selection, market scan, or deconstruction, route directly. Once a book directory is found, continue with the target skill's environment check; run `/story-setup` if initialization or extra deployment is needed.

## Author habit management

Select the writing skill by the long-form/short-form type the user explicitly names; if unnamed, use the current book's length. General habits with no current book go to `/story-long-write`; if a request targets a specific book that cannot be located, ask which book instead of requiring a book to exist first. The routing layer only hands off; it does not read or write author memory files.

## Lookups

### Which assistant and what to pass

"Story lookup" goes to `story-explorer`, with a three-line prompt:

```text
Project directory: {absolute path of the book directory}
Query type: {choose from the table below}
Query parameters: {character name, plot thread, setting keyword, or chapter range the user asked about}
```

| What the user is asking | Query type |
|---|---|
| Current state of a character | `character_status` |
| Which chapters a character appears in | `character_appearances` |
| Status of a plot thread | `foreshadow_status` |
| What plot threads remain, which are unresolved | `foreshadow_list` |
| How a setting was defined | `setting_detail` |
| Which chapters mention a setting | `setting_appearances` |
| What happened in chapters X to Y | `timeline` (query parameter defaults to `perspective: reader`; use `author` when the author explicitly asks backstage truth) |
| How far the draft has come | `progress` |
| Current relationship between two characters | `relationship` |

If one sentence contains several query types, call separately or pick the most important one; creative advice about existing content is not a lookup and the main session answers directly.

"Research" goes to `story-researcher`, with the prompt below; omit optional lines that do not apply:

```text
query: {topic to research}
type: {optional: historical accuracy, geography/environment, occupational knowledge, cultural customs, objects/costume, literary references, visual reference, real-world cases}
context: {optional: why this is needed, e.g. which scene is being written}
project_dir: {absolute path of the book directory; project root when there is no book directory}
cdp_port: {optional: when the Chrome debugging port is not 9222}
```

### Can an assistant be used

> Version: first read `agents_version` from `.story-deployed` at the project root. When it differs from this version's `agents_version: 51` (missing marker, missing/non-integer field, below or above 51) **still check and spawn from the current host's role source as usual**, only tell the author in one plain sentence "The research assistant is outdated; run /story-setup (ZCode: update the plugin first) and open a new session"; when above 51, additionally suggest updating oh-story first and do not overwrite a newer setup with the local old version. Only fall back to solo/direct when the current host role is missing or does not expose invocation; tell the author in one plain sentence below without extra technical notes.

Before using an assistant, check only local availability: not already inside a subagent, the local invocation tool exists, and the matching role is available (Claude `.claude/agents/*.md`, OpenCode `.opencode/agents/*.md`, Codex `.codex/agents/*.toml`, Antigravity `.agents/agents/agent-name/agent.md`; ZCode checks the plugin-registered role of the same name and does not require `.zcode/agents`) → try spawning. Antigravity uses `invoke_subagent` + matching `TypeName`; ZCode uses `Agent` with its actual schema; do not misjudge across hosts. If any condition fails or the agent is unknown, fall back:

- `story-explorer` unavailable → the main session reads and searches the book directory directly with file tools (character status, plot threads, progress, settings); before answering, say "The story lookup assistant is not enabled, so I'll read the project files directly"; if the project is not deployed yet, suggest `/story-setup` first.
- `story-researcher` unavailable → the main session uses available search; before answering, say "The research assistant is not enabled, so I'll search directly"; if nothing is found, say so honestly.

### How to answer the author

Tell the story (who, which chapter, what happened); file field names and plot-thread/event IDs do not appear on their own, and IDs must accompany a story description. English field names and gap notes returned by the assistant are translated by the main session into plain language.

## Multiple books

When the user wants to switch or list books being written (one project can hold several):

1. List all book directories using rule 2 of "Book directory detection", marking the one `.active-book` points to.
2. Let the user choose, then write the chosen book's relative path to project-root `.active-book` (overwrite existing content).
3. If only one is found, confirm it as the active book without asking.

## Dashboard and version updates

- To start or stop the local Dashboard workspace, or check/upgrade toolkit versions, read [references/dashboard-and-update.md](references/dashboard-and-update.md) on demand and follow it.
- The Dashboard listens only on `127.0.0.1` by default (no LAN binding); version updates must report the version first and install only after the user agrees.
