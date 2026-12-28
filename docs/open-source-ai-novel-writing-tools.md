# How to choose open-source AI novel-writing tools: 10 projects by workflow (2026)

When choosing an open-source AI novel-writing tool, first split them by how you use them: command or skill packs installed into coding agents such as Claude Code, Codex or Cursor; CLI or desktop apps with their own UI where you bring your own API key; and web apps you deploy locally. Then check three things: how long-form consistency is maintained, where the model comes from, and whether the project is still maintained.

> Disclosure: this article is written by Oh Story's maintainers, and Oh Story and the ZenStory workbench are also in the comparison. All projects are listed against the same criteria; figures come from each project's repository and README as of 2026-10-30. Star counts and last-commit dates change, so check the repository before citing them.

## 1. Overview table

| Project | How you use it | License | Stars / latest commit on default branch | Where the model comes from | How long-form consistency holds |
|---|---|---|---|---|---|
| [InkOS](https://github.com/Narcooo/inkos) | CLI + terminal UI + local web | AGPL-3.0 | 10,915 / 2026-10-24 | Bring your own API: OpenAI, Anthropic and compatible endpoints, Ollama in the list | `story/state/*.json` state files, foreshadowing status (open / advancing / deferred / paid off), continuity audit agent |
| [ainovel-cli](https://github.com/voocel/ainovel-cli) | CLI / terminal UI / headless mode (Go) | Apache-2.0 | 2,256 / 2026-10-15 | Bring your own `base_url`: OpenRouter, Anthropic, Gemini, OpenAI, etc. | Multiple agents (architect, writer, editor, arbiter), rolling volume planning, chapter recommendations by foreshadowing and character appearances, seven-dimension review, resume from breakpoints |
| [show-me-the-story](https://github.com/Nigh/show-me-the-story) | Single executable + browser UI (Go) | MIT | 631 / 2026-10-04 | OpenAI-compatible endpoint | Characters, world, organizations and relationship map; fact extraction with citations; setting-change proposals; foreshadowing tracking |
| [Pagekin (AI-Novel-Writer)](https://github.com/EthanYoQ/AI-Novel-Writer) | Desktop app (Windows / macOS) | GPL-3.0 | 2,053 / 2026-10-29 | Your own OpenAI-compatible key, or local Ollama | Settings, architecture, chapter blueprints; per-chapter draft, review, revise and finalize; character relationship map |
| [goink](https://github.com/sigpanic/goink) | Desktop app (Go + Wails) | AGPL-3.0 | 488 / 2026-10-13 | Not verified | Structured tracking of characters, relationship history and foreshadowing due dates; local semantic search |
| [AI_NovelGenerator](https://github.com/YILING0013/AI_NovelGenerator) | Local web app (Next.js + FastAPI + MongoDB) | AGPL-3.0 | 6,364 / 2026-10-16 | OpenAI-compatible, DeepSeek, Gemini, Claude | Volume–arc–scene–chapter layered planning, character and faction maps, editable node-based workflow |
| [Long-Novel-GPT](https://github.com/MaoXiaoYuZ/Long-Novel-GPT) | Web app (Gradio, Docker) | No license detected | 1,251 / 2025-11-05 | Keys in `.env`, supports OpenAI-format local endpoints | Outline → chapter → prose expansion layer by layer; can import old work for deconstruction then rewrite |
| [NovelKit](https://github.com/t59688/novel-kit) | Coding-agent slash commands (README says Cursor only for now) | No license detected (README badge says MIT) | 162 / 2025-12-22 | Uses the host tool's model | "Novel constitution" consistency checks, chapter lifecycle, foreshadowing tracking |
| [novel-writer-skills](https://github.com/wordflowlab/novel-writer-skills) / [novelws](https://github.com/binlee1990/novel-writer-skills) | Claude Code slash commands | MIT | 270 / 2025-10-20; fork novelws 6 / 2026-02-26 | Uses Claude Code's model | `/track`, `/plot-check`, `/timeline` and other tracking commands; novelws adds JSON tracking files and a local board |
| [Oh Story](https://github.com/zenstory-ai/oh-story) (us) | Coding-agent skill pack for Claude Code, Codex, OpenCode and 4 other coding agents | MIT | 8,153 / 2026-10-30 | Uses the current agent's model; no separate key | Settings, outline, prose and tracking in separate files; checks the chapter outline before drafting; tracking files rebuilt by tools, hand edits trigger drift notices (`--strict` refuses) |

Another related project is [denova](https://github.com/alfredxw/denova) (Apache-2.0, 981 stars, Beta): a writing-plus-interactive-game workbench with built-in fiction skills that also hooks into Claude Code and Codex.

## 2. Choose by your situation

**Want the AI to write as much of a long novel as possible automatically.** Look at ainovel-cli and InkOS. ainovel-cli's README claims 500+ chapters, supports resuming from breakpoints and per-chapter human approval; InkOS writes state, foreshadowing and chapter summaries to files and adds a continuity audit. Both require configuring your own model API.

**Not using a coding agent; want an app you can open and write in.** Look at show-me-the-story (a single executable under 10 MB, operated in a browser), Pagekin (desktop app, can connect to local Ollama) and goink. All rely on your own API key, with cost scaled by the model you use.

**Already using a coding agent.** Look at Oh Story, novel-writer-skills / novelws and NovelKit. These bring no model of their own and write with the agent's current model. They differ in supported tools and audience: novel-writer-skills supports only Claude Code, NovelKit only Cursor; Oh Story supports 7 coding agents and its workflow targets English-market serial fiction (market scanning, deconstruction and publishing prep for Royal Road, Wattpad, Amazon Kindle Unlimited, Ream and Substack).

**Want to deploy a local web workbench.** AI_NovelGenerator is the most complete but requires a MongoDB replica set; its README says it is for local use only with no login auth. Long-Novel-GPT is simplest to start with Docker, but its latest commit is already a year old. If you prefer no deployment, the hosted ZenStory workbench is also an option (our project; the free plan offers 3 AI messages a day).

## 3. Three more things to check before choosing

1. **License.** AGPL (InkOS, AI_NovelGenerator, goink) requires publishing source when offering a modified version as a network service; MIT and Apache are looser; projects with no GitHub-detected license (NovelKit, Long-Novel-GPT) should be checked with the author before reusing code. For personal writing, the license matters little.
2. **Maintenance.** A project with no commits on its default branch for a year may break after API or model changes. AI_NovelGenerator's `main` branch is a rewrite with a different data structure from the old version; most stars accumulated on the old version.
3. **Whether it targets web fiction.** Oh Story explicitly targets English-market long and short fiction (listing Royal Road, Wattpad, Scribble Hub, Amazon Kindle Unlimited and Short Reads, Ream, Substack, magazines and BookTok) and Pagekin says it is designed for web serials; Long-Novel-GPT includes web-fiction-style prompts. Other projects describe general fiction writing, so serial-specific opening chapters, chapter-ending hooks and reader-retention expectations need your own prompts and outlines.

## FAQ

**Do open-source AI novel-writing tools need a GPU?**

Most do not. They call cloud model APIs or use the coding agent's built-in model; only when connecting a local model (such as Ollama) do you need local compute.

**Roughly how much does writing a book with your own API key cost?**

It depends on model pricing, chapter count and review rounds per chapter; no project gives a universal number. Run a few chapters first and estimate from actual usage; ainovel-cli and Long-Novel-GPT show consumption while running.

**How do commercial tools compare with these open-source projects?**

Commercial tools such as Sudowrite (from $10/month) and NovelCrafter (from $4/month) are online services ready out of the box, with data stored on the provider's side. Open-source projects keep settings, outlines and prose on your own computer and let you change the workflow, at the cost of configuring your own model and environment.

## Related

- Oh Story installation: [README installation](../README.md#installation)
- Long-form consistency: [AI long-novel character consistency](ai-long-novel-character-consistency.md)
- Repository: https://github.com/zenstory-ai/oh-story
