<p align="center">
  <img src="https://raw.githubusercontent.com/zenstory-ai/zenstory/main/apps/web/public/brand/zenstory-ai-mark.svg" alt="" width="76" height="76">
</p>

<h1 align="center">Oh Story</h1>

<p align="center">
  <b>A skill pack for writing long and short fiction: market scanning, deconstruction, outlining, drafting, de-AI revision and cover art inside the coding agent you already use.</b>
</p>

<p align="center">
  <a href="https://zenstory.ai/oh-story"><b>Project page</b></a>
  &nbsp;·&nbsp;
  <a href="https://app.zenstory.ai/?utm_source=gh-oh-story&utm_medium=readme"><b>Web workbench</b></a>
  &nbsp;·&nbsp;
  <a href="#installation"><b>Install</b></a>
  &nbsp;·&nbsp;
  <a href="#faq"><b>FAQ</b></a>
</p>

<p align="center">
  <a href="https://github.com/mrizzben/oh-story-english/stargazers"><img alt="Stars" src="https://img.shields.io/github/stars/mrizzben/oh-story-english?style=flat-square&color=22D3EE&logo=github&logoColor=white&label=Stars"></a>
  <a href="https://github.com/mrizzben/oh-story-english/releases/latest"><img alt="Release" src="https://img.shields.io/github/v/release/mrizzben/oh-story-english?style=flat-square&color=081431&label=Release"></a>
  <img alt="Skills 14" src="https://img.shields.io/badge/Skills-14-081431?style=flat-square">
  <a href="./LICENSE"><img alt="License MIT" src="https://img.shields.io/badge/License-MIT-1F6FEB?style=flat-square"></a>
</p>

<p align="center">
  <a href="https://github.com/mrizzben/oh-story-english/discussions"><img alt="GitHub Discussions" src="https://img.shields.io/badge/GitHub%20Discussions-181717?style=for-the-badge&logo=github&logoColor=white"></a>
</p>

## What it is

Oh Story covers the full English-market fiction workflow for long-form serials and short stories: **market scanning → deconstruction → outlining and drafting → de-AI revision → cover art**. It installs as 14 skills inside the coding agent you already use and runs on that agent's model.

- **Files as memory** — settings, outlines, manuscript, and continuity tracking live in separate directories, with `tracking/_tracking-state.json` as the single source of truth that generates the continuity card, foreshadowing ledger, character status snapshots, and author-truth / reader-known timelines. After context compaction or a new session, writing picks right back up from disk.
- **7 specialist roles and read/write gates** — dedicated subagents handle outlining, drafting, continuity checks, character design, research, manuscript search, and chapter extraction. **27 five-part genre packs** (15 long-form + 12 short-form) load by writing stage, and benchmark deconstruction outputs auto-recall into outlining and drafting. Long-form gates hard-block drafting when a chapter outline (single-chapter or range) or tracking state is missing or corrupt, while flagging uncommitted prior chapters as soft pre-write advisories; post-write checks catch cut-off endings, leaked outline jargon, and stock AI phrasing (see [How it works](docs/architecture.md) and [Knowledge base](docs/knowledge-base.md)).
- **Zero-dependency Node.js 18+ runtime across 7 coding agents** — Claude Code · Codex CLI · Google Antigravity · OpenCode · ZCode · OpenClaw · Reasonix. Core checks and five-agent hooks run on zero-dependency Node.js 18+ (Python 3 is optional, needed only for long-form character-relationship PNG charts). `/story-setup` deploys native subagents and hooks where supported, while any file-capable Web AI or agent environment can run the skills directly. **Tested on the Pi coding agent as well, where the skills work well via direct discovery of `.agents/skills`.**
- **Built for English-market platforms** — long-form serials on Royal Road, Wattpad, Scribble Hub, Amazon Kindle Unlimited, Ream, and Substack; short stories on Amazon Kindle Short Reads, Wattpad, Ream, Royal Road, literary and commercial magazines, anthologies, Substack newsletters, and BookTok.

> **Trope = reliable emotional payoff**

Start by **scanning the market** for trending premises, character archetypes, and opening angles, **deconstruct** how top books pace their opening chapters, payoffs, and hooks, then build your own story around clear hooks and anticipation. You make the creative calls; the agent executes the agreed plan.

## Installation

```bash
npx skills add mrizzben/oh-story-english -y -g
```

`-g` installs globally across directories; omit `-g` to install into the current directory only. **To update, run the same command again.**

You can also ask your coding agent directly (works in any tool that imports GitHub repos or skills):

```
Install this skill https://github.com/mrizzben/oh-story-english
```

Once installed, run `/story-setup` in your writing project root (`$story-setup` in Codex) to deploy the hooks, subagents, and references supported by your tool, **then start a fresh session**. You can also find the skills on [ClawHub](https://clawhub.ai/); published packages are listed in [ClawHub inventory](.clawhub/publish.json).

> Per-agent deployment details, known limits, and install troubleshooting (Windows `ENOENT`, Antigravity `agy -p`, leftover directories) are in **[Agent deployment and troubleshooting](docs/hosts.md)**. Release history is in [CHANGELOG.md](CHANGELOG.md) and [Releases](https://github.com/mrizzben/oh-story-english/releases); existing projects can follow the [upgrade guide](skills/story-setup/UPGRADING.md).

## See what it produces

The repository includes a compact sample workspace under **[demo/](demo/)**: one long-form book project and two deconstruction libraries, used by the dashboard and pipeline checks.

### Long-form project memory and tracking

A long-form book lives under `novels/<Book Title>/` with `settings/`, `outline/`, `manuscript/`, and `tracking/`. `tracking/_tracking-state.json` is the single source of truth; the continuity card (`context.md`), foreshadowing ledger, character snapshots, author-truth / reader-known timelines, and chapter records are generated from it. In the sample book **Hype Cut**:

```json
{
  "chapter": 3,
  "characters": [
    { "name": "Lena", "location": "Home studio" }
  ]
}
```

```markdown
# Lena | Current Status

Through chapter: 3

## Current Position

Working from home, waiting for the client response.
```

The active setup ledger and its generated view stay easy to scan:

```markdown
| ID | Content | Planted | Planned payoff | Status | Importance | Last changed |
|---|---|---|---|---|---|---|
| F1 | Unseen raw footage | 1 | 5 | planted | high | 1 |
```

Before drafting a chapter, the writer gets only the state relevant to that chapter — its outline, active setups, and character snapshots — instead of the whole project history. After drafting, the changes are written back to `_tracking-state.json` and every derived tracking file is regenerated, so continuity does not vanish between sessions.

### Long-form deconstruction

`/story-long-analyze` turns a benchmark serial into a reusable library under `deconstructions/<Book Title>/`: breakdown report, chapter summaries, plot and pacing tables, emotion modules, style notes, and a cross-chapter foreshadowing map. The sample **Ashfall** includes:

| File | Excerpt |
|---|---|
| `breakdown-report.md` | The opening arc establishes the city, the rival houses, and the first betrayal. |
| `chapters/chapter-001-summary.md` | The archivist finds a sealed cabinet and a red stamp dated forty years earlier. |
| `summary.md` | A disgraced archivist uncovers a ledger that ties the ruling houses to a forgotten fire. |
| `plot/emotion-modules.md` | EM-001: The opening promise turns a private loss into a public test before the midpoint. |
| `style.md` | Short sentences, concrete sensory detail, and restrained dialogue tags. |

When outlining or drafting a new book, `/story-long-write` automatically recalls this library's structure and techniques.

### Short-form deconstruction

`/story-short-analyze` breaks a short story into `deconstructions/<Book Title>/` with the source text, plot beats, writing-technique notes, and a breakdown report. The sample **Quiet Harbor** starts from:

```text
The last ferry left at dusk. Mara waited anyway.
```

and records the read as:

| File | Excerpt |
|---|---|
| `plot-beats.md` | 1. A late ferry. 2. A missed connection. 3. A letter left on the dock. |
| `writing-techniques.md` | Compression, subtext, and a single turning image at the end. |

When writing a new piece, `/story-short-write` uses that report, its plot beats, and its technique notes directly.

### De-AI revision

`/story-deslop` first scans the manuscript for known English AI phrasing and punctuation patterns, then revises in context across three layers: expression, scene craft, and local AI-style causal breaks. A clean scan is a starting point; the prose still has to pass a full read. See [How to remove AI flavor from fiction](docs/how-to-remove-ai-flavor-from-web-fiction.md).

### Local workbench and cover generation

Run `/story` `dashboard` (in Codex: `$story dashboard`) to open the local web workbench for browsing the deconstruction library and book projects, with search, Markdown preview, conflict-safe editing, restored reading position, one-click jumps between chapter prose and outline (including range outlines), a draggable sidebar divider, and light/dark themes. The server only listens on `127.0.0.1`; no manuscript is uploaded.

`/story-cover` produces cover prompts or images: English-market sizes (Amazon KDP 1,600×2,560 ebook / 6×9 print, Wattpad 512×800, Royal Road 300×450), English title-case typography, and genre-appropriate visual direction.

## First request after install

Copy one, replace the bracketed parts with your book, and send it:

1. **Start a new book (opening and cast first)**
   > I want to start a new [progression fantasy / contemporary romance / thriller] novel on [Royal Road / Wattpad / Amazon KU]. The hook is [one-line premise]. First help me pin down the setting and what is still open, then draft an opening framework for the first three chapters (core conflict, POV limits, opening hook, payoffs). Don't write prose yet — wait for my call on genre choices, character motivations and direction.
2. **Import an existing manuscript and continue**
   > Use `/story-import` to turn this old draft into a serial project. Chapters 1–[N] are final; `[filename]` is an unfinished chapter [N+1]. Keep the originals, don't overwrite them, and don't count the fragment as a real chapter yet; list the inferred character settings and foreshadowing separately for me to confirm. Show me the chapter range, character status, contradictions and open items first — don't continue writing yet.
3. **Fix a flat or AI-heavy passage**
   > Use `/story-deslop` on this scene — it reads too [bland / like a summary / over-explained]. Don't change plot facts or what characters know here, and don't leak later foreshadowing; flag which lines are off, give a before/after comparison with notes, and don't rewrite the whole book. I'll pick which changes to apply.

## Workflow overview

Scanning and deconstruction are optional; if you already have a premise, go straight to characters and outline. Before drafting prose, run `/story-setup` once in the project root.

```mermaid
flowchart LR
    classDef entry fill:#f0f0f0,color:#333,stroke:#999,stroke-width:1px
    classDef phase fill:#e8f4fd,color:#1a1a2e,stroke:#4a9be8,stroke-width:1px
    classDef final fill:#fce4ec,color:#333,stroke:#e57373,stroke-width:1px

    entry_l{{"Long-form author"}}:::entry
    entry_s{{"Short-story author"}}:::entry
    entry_r{{"Premise in hand"}}:::entry
    entry_i{{"Existing manuscript"}}:::entry

    subgraph S0 ["  Project setup"]
        setup["/story-setup"]:::phase
    end

    subgraph S1 ["  Market scan"]
        direction TB
        scan_l["Long-form scan"]:::phase
        scan_s["Short-form scan"]:::phase
    end

    subgraph S2 ["  Learn from benchmarks"]
        direction TB
        analyze_l["Long-form deconstruction"]:::phase
        analyze_s["Short-form deconstruction"]:::phase
        import_l["Manuscript import"]:::phase
    end

    subgraph S3 ["  Draft"]
        direction TB
        write_l["Long-form writing"]:::phase
        write_s["Short-form writing"]:::phase
    end

    subgraph S4 ["  Polish"]
        deslop["De-AI revision"]:::final
    end

    entry_l --> setup
    entry_s --> setup
    setup --> scan_l
    setup --> scan_s
    scan_l --> analyze_l
    scan_s --> analyze_s
    analyze_l --> write_l
    analyze_s --> write_s
    entry_r -.->|direct planning| write_l
    entry_r -.->|direct planning| write_s
    entry_i -.->|recommended setup first| setup
    setup -.->|reverse import| import_l
    import_l -.->|continue| write_l
    write_l --> deslop
    write_s --> deslop
```

## Skills

**Five skills cover day-to-day writing**: install `story-setup` once, use `story-long-write` for novels, `story-short-write` for short stories, and `story-deslop` to polish. If you are unsure which to call, say `/story` plus one sentence.

| Skill | Trigger | Description |
|:------|:-----|:-----|
| `story-setup` | `/story-setup` `$story-setup` | Project setup · deploys for Claude/Antigravity/OpenCode/Codex/ZCode/OpenClaw/Reasonix and generic environments (preserving existing config); tested on the Pi coding agent via direct skill discovery |
| `story` | `/story` `$story` `dashboard` | Toolbox router · routes a one-sentence request to the right skill, records writing habits, opens the local workbench |
| `story-long-write` | `/story-long-write` | Long-form writing · 15 genre packs loaded by stage, outline and chapter outlines, benchmark auto-recall, prose drafting and author-memory management |
| `story-short-write` | `/story-short-write` | Short-story writing · 12 genre packs loaded by stage, twist and emotion design, benchmark auto-recall, polish and delivery, author-memory management |
| `story-deslop` | `/story-deslop` | De-AI revision · scans high-frequency AI phrasing and revises within context |

**Optional advanced tools**: decompose benchmarks, scan markets, import old drafts, multi-perspective review, publishing prep, cover generation.

| Skill | Trigger | Description |
|:------|:-----|:-----|
| `story-long-analyze` | `/story-long-analyze` | Long-form deconstruction · opening chapters, storylines and foreshadowing map, pacing, reusable techniques |
| `story-long-scan` | `/story-long-scan` | Long-form market scan · Royal Road, Wattpad, Scribble Hub, Amazon KU, Ream and Substack trends |
| `story-short-analyze` | `/story-short-analyze` | Short-form deconstruction · story core, structure, emotional line, twists, measured style metrics and writing techniques |
| `story-short-scan` | `/story-short-scan` | Short-form market scan · Kindle Short Reads, Wattpad/Ream short fiction, magazines, anthologies, Substack and BookTok |
| `story-import` | `/story-import` | Reverse import · turns an existing manuscript into the standard project layout |
| `story-review` | `/story-review` | Multi-perspective review · full / lean / solo modes + web-serial, KU commercial, thriller-short, literary-short and general rubrics |
| `story-publish` | `/story-publish` | Publishing prep · builds title, blurb, keywords and categories from settings and outline for Amazon KDP, Wattpad, Royal Road, Ream and Draft2Digital |
| `story-cover` | `/story-cover` | Cover generation · outputs cover prompts or calls GPT-Image-2.6 (Codex built-in quota / API) |
| `browser-cdp` | `/browser-cdp` | Browser control · reuses your local browser session to collect market pages |

> Local checks separate hard floors from style notes: degeneration/truncation, unclosed comments and mechanical punctuation errors block; `story-deslop` pattern rules are marked `review_required` (long-form can rewrite or pass with a reason via `--ack`) or `advisory`, judged by how the prose reads; external AI-detection tools are for self-testing only.

Plain language also triggers the right skill:
- "Help me start a book" → `story-long-write`
- "Put together my Amazon KDP listing" → `story-publish`
- "This passage sounds too AI-written" → `story-deslop`
- "Import my old draft" → `story-import`
- "Open the workbench" → `story dashboard`
- "Remember my writing habits" → `story` routes to the writing skill and records an author-memory entry (keeps your wording, takes effect after you confirm, editable anytime)
- "What's Ethan's current status?" → queries the book's settings and tracking; when subagents are available, hands off to `story-explorer`

## FAQ

### Can I import a partially written novel and continue?

Yes. Run `/story-setup` in the project root and open a new session, then use `/story-import` to reverse-engineer the old draft into settings, outline and tracking files. After reviewing the inference, continue long-form with `/story-long-write` for chapter N (it fills that chapter's outline first) or finish the short-form plan and continue. Everything inferred follows what the manuscript states explicitly. See [Keep an AI writing agent consistent over 100+ chapters](docs/keep-ai-novel-consistent-over-100-chapters.md).

### How does a long serial avoid contradictions, dropped setups or characters knowing too early?

The project stores author truth, reader knowledge and each character's current status as separate files. Before each chapter, only the status relevant to that chapter and its pending setups go to the writer; after drafting, scripts write the actual changes back to `_tracking-state.json`. See [AI long-novel character consistency](docs/ai-long-novel-character-consistency.md).

### Why might an external detector still flag prose after `/story-deslop`?

`/story-deslop` first clears high-frequency AI phrasing, em-dash overload and repetition/truncation with a local script, then the agent revises summary-speak and vague filler back into concrete dialogue, judgment and on-page reaction. The goal is prose that reads naturally; external detectors are for self-testing only. See [How to remove AI flavor](docs/how-to-remove-ai-flavor-from-web-fiction.md).

### On Windows, install reports `ENOENT ... mkdir` but ends with Done. Is it installed?

Some skills were not fully installed. Re-run the same install command to fill them in; if reference directories are still missing, `/story-setup` reports it explicitly. Windows Codex users also need git `core.symlinks=true`.

### What do I do after upgrading or switching coding agents?

Re-run the install command and start a new session. If the new version changes project subagents, hooks or reference bundles, or you switched to another coding agent, re-run `/story-setup` in the writing project root and start a fresh session. Per-version requirements are in the [upgrade guide](skills/story-setup/UPGRADING.md).

## Acknowledgements

Thanks to the open-source agent, writing and fiction-authoring communities whose tools and discussions shaped this pack.

## ZenStory AI projects

Oh Story is part of the [ZenStory AI](https://zenstory.ai) open-source story creation and adaptation toolset (GitHub org: [zenstory-ai](https://github.com/zenstory-ai)):

| Project | Purpose |
| --- | --- |
| [oh-story-english](https://github.com/mrizzben/oh-story-english) | English-market fiction-writing skill pack: market scan, deconstruction, outlines, long/short-form writing, foreshadowing tracking, de-AI revision and cover generation (this repo) |
| [drama-skills](https://github.com/zenstory-ai/drama-skills) | AI short-drama and comic-drama production skills: source and benchmark breakdown, scripts, visual design, storyboards, image/video prompts, approved production and edit |
| [novel-to-game](https://github.com/zenstory-ai/novel-to-game) | Novel-to-game skill pack: story breakdown, gameplay and art design, code build and blind-play acceptance for web, interactive film and mini-games |
| [video-recap-skills](https://github.com/zenstory-ai/video-recap-skills) | AI video recap skills: auto shot cuts, visual reading and narration scripts, voice mixing, burned-in subtitles, and CapCut drafts |
| [oh-story-dsh](https://github.com/zenstory-ai/oh-story-dsh) | DeepSeek Harness community plugin: integrates four visual workbenches for fiction, drama, games and video recaps |
| [zenstory](https://github.com/zenstory-ai/zenstory) | Conversation-first AI fiction and short-drama web workbench ([app.zenstory.ai](https://app.zenstory.ai)) |
