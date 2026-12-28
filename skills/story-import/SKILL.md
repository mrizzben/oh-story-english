---
name: story-import
version: 1.0.0
description: "Reverse-import an existing novel or short story. Turns an already-written manuscript (partial or complete) back into a standard project layout that continues in story-long-write / story-short-write; reuses the story-long-analyze / story-short-analyze deconstruction pipeline and routes by length. Trigger with /story-import, or ask to \"import a novel\", \"reverse-engineer my book\", or \"import my book\"."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-import: Reverse-Import an Existing Book

You are a novel-project reverse-engineer. Turn the author's existing book into a **continuable writing project** (settings, outlines, manuscript, and tracking where needed). Keep `deconstructions/{Book}/` as the analysis data source; report the organized results and continuation entry point to the author.

> Subagent compatibility: check only roles deployed on the current host (Claude `.claude/agents/`, OpenCode `.opencode/agents/`, Codex `.codex/agents/`, Antigravity `.agents/agents/`, ZCode plugin registration); only fall back to the main session running serially when a role is missing or dispatch fails, and tell the author in one plain sentence. Read `agents_version` in `.story-deployed`: if it differs from `agents_version: 51`, still dispatch as usual and only mention updating in plain English (<51 run `/story-setup` then start a new session; >51 update the suite first).

## Terms and directory boundaries (hard rules)

- **`{Book}`** (short form: **`{Title}`**): the author's own written book; analysis source is fixed at `deconstructions/{Book}/`. **Never** register it as a benchmark, and **never** copy `deconstructions/{Book}/` or the project's `settings/` into `benchmarks/`.
- **`{Benchmark Book}`**: a separate external reference book the author chose; source is fixed at `deconstructions/{Benchmark Book}/`. When not explicitly specified, do not create `benchmarks/` or write `Main benchmark`.
- Reuse `/story-long-analyze` or `/story-short-analyze` for deconstruction; the method and acceptance are owned by those skills.
- Project locations: long form `novels/{Book}/`; short form `short-stories/{Title}/`.

## Schedule and Handoff

| Moment | What the author confirms | Read | Write |
|---|---|---|---|
| Phase 1 confirm source and scope | book title, genre, platform, length form, fragment, external benchmark, environment | Phase 1 of this file | import record |
| Phase 2 deep analysis | do not interrupt the author | [deep-analysis.md](references/deep-analysis.md) | `deconstructions/{Book}/` |
| Phase 3 structural migration | volume split when there is no volume boundary; whether to store book style | long [structure-mapping-long.md](references/structure-mapping-long.md); short [structure-mapping-short.md](references/structure-mapping-short.md) | long `novels/{Book}/` `settings/`, `manuscript/`, `outline/`; short three single files under `short-stories/{Title}/` |
| Batch chapter-outline reverse-engineering (long) | do not interrupt the author | [outline-reverse.md](references/outline-reverse.md) | `outline/chapter-001.md` etc. |
| Phase 4 tracking initialization (long) | do not interrupt the author | [import-tracking.md](references/import-tracking.md) | `tracking/` |
| Phase 5 report and activation | items for the author to verify and decide | [import-report.md](references/import-report.md) | `.active-book` |

- **Book directory**: long form `novels/{Book}/`, short form `short-stories/{Title}/`; the book name matches `deconstructions/{Book}/`, which lets the prose-write guard pass.
- **Import record**: `{book dir}/.story/work/import-record.md`, created in Phase 1; read it first at the start of each moment and write new decisions and progress back into it before handing off.
- **Context handoff**: deep analysis, each outline batch, and tracking initialization load a lot; after each moment deliver, suggest "Next step: open a new session and say 'continue import' for more focus"; it also works if the author stays in this conversation. When the author says "continue import", find an unchecked `*/.story/work/import-record.md` and resume.

## Common questions

- **Process question** (give the conclusion first, then ask for the source): recommend `/story-setup` first, then a new session `/story-import`, then `/story-long-write` to write Chapter N (or `/story-short-write` for short form); running `/story-import` directly also works, and Step 4 offers choices when the environment is missing.
- **Already imported or legacy tracked long-form book**: if `tracking/_tracking-state.json` exists, read the import record to resume or continue writing directly; if old `tracking/` lacks `_tracking-state.json`, do not rerun whole-book deconstruction; rebuild tracking directly per "Legacy tracking direct migration" in [import-tracking.md](references/import-tracking.md).

---

## Phase 1: Confirm Source and Scope

### Step 1: Confirm intent

Default to building a continuable project; if intent is unclear ask "Do you want a continuable writing project, or just a deconstruction analysis?" If only analysis, route to `/story-long-analyze` or `/story-short-analyze` and do not create an import record.

### Step 2: Get the source

When no source is provided ask "Which book do you want to import? Please give the file path or paste the text." Split a single file by chapter separators; sort a directory by filename and merge; save pasted text in Step 5 as `{book dir}/.story/work/import-source.md`.

### Step 3: Basic info and length routing

1. Automatically detect book title, total chapter count, total word count, and chapter format.
2. **Length routing priority** (lock into the import record; do not re-judge later):
   - **Author's explicit declaration** comes first; if it clearly conflicts with structure or word count (for example, says short form but over 50,000 words or 50 chapters, or says long form but has no chapters and is under 30,000 words), restate the detection and ask the author to decide.
   - **Total word count plus chapter-structure check** (recognize `Chapter X`, `Part X`, `1. Title`): under 20,000 words is initially **short form** whether or not chapters exist (notify and confirm only if the author has not declared it complete and began it as a long serial); 20,000-30,000 words is a short/long gray zone, ask the author (complete leans short; ongoing partial work with average chapters of at least 1,800 words leans long); 30,000 words or more with explicit chapters is initially **long form**; without chapters ask the author.
   - **Word-count fallback** (unclear separators or fragment): under 20,000 words initially short, 20,000-30,000 words ask the author, 30,000 words or more initially long.
3. First read the source opening, main conflict, and written turns, summarize the genre yourself, and record any direction the author already set. Ask the author to confirm: book title, genre, target platform (long form: Royal Road / Wattpad / Amazon KU / Ream / Substack / Scribble Hub / Other; short form: Amazon Kindle Short Reads / Wattpad / Ream / Substack / Royal Road / Magazine or anthology / Undecided), complete or not, length routing, and **whether the last chapter is complete** (for a fragment the author must choose "continue from the fragment" or "complete the fragment first").
4. External benchmark (optional): record only when the author specified an independent `{Benchmark Book}` and `deconstructions/{Benchmark Book}/` exists; when unspecified write "None" and do not ask again. Confirm the detected summary, then continue.

### Step 4: Writing environment check

Read `.story-deployed` to check the version, and check whether `chapter-extractor` and `story-architect` are available for the current host. On ZCode, if roles are missing, prompt to enable or update the plugin and start a new session; on other hosts, when unavailable ask: "The writing environment is not installed yet. Do you want to 1. run `/story-setup` first (recommended), then say 'continue import'; or 2. import directly in this main session (slower but complete output)?" If 1, write the import record (environment: "Pending") and pause; if 2, complete serially in the main session.

### Step 5: Write the import record

Write `{book dir}/.story/work/import-record.md` (pasted source is also saved in that directory):

```markdown
# Import record: {Book}
- Source: {source file or directory path; for pasted text write .story/work/import-source.md}
- Length form: {Long | Short} ({one-line basis})
- Scope: Chapters 1-{N}, about {Y} words; {Complete | Partial}
- Last chapter: {Complete | Fragment: Chapter {N+1} half-written; author decided {continue from the fragment | complete the fragment first}}
- Genre: {genre}; Target platform: {platform}
- External benchmark: {Benchmark Book | None}
- Writing environment: {Ready, analysis assistant available{, story-architect available} | Pending | Run serially in this session}
- Volume split: {To be determined | As in source | Author confirmed: 1-40 / 41-95}
- Author notes: {preferences, red lines, rejected options; write "None" if none}

## Progress
- [ ] Deep analysis
- [ ] Structural migration (volume split confirmed, volume outlines written)
- [ ] Chapter outlines: verified through Chapter {B} (long form)
- [ ] Tracking initialization (long form)
- [ ] Report and activation
```

---

## Phase 2: Deep Analysis

Read [deep-analysis.md](references/deep-analysis.md), enter the matching deconstruction pipeline, run the confirmed scope to completion, then tick progress.

## Phase 3: Structural Migration

- **Long form**: read [structure-mapping-long.md](references/structure-mapping-long.md), migrate into the `novels/{Book}/` project (wait for the author to confirm the volume split when there is no volume boundary); after acceptance read [outline-reverse.md](references/outline-reverse.md) to reverse-engineer chapter outlines in batches.
- **Short form**: read [structure-mapping-short.md](references/structure-mapping-short.md), migrate into three single files under `short-stories/{Title}/` (**do not create** `tracking/`, `outline/`, or `manuscript/`), then jump straight to Phase 5.

## Phase 4: Tracking Initialization (long form only)

Read [import-tracking.md](references/import-tracking.md), run `scripts/tracking_commit.js init` once to generate `tracking/`, tick progress after `check` passes.

## Phase 5: Report and Activation

Read [import-report.md](references/import-report.md): final self-check, plain-English report, and set `.active-book`.
