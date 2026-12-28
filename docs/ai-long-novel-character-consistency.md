# AI long-novel character consistency: how Oh Story does it

Store story state that has already happened as files, and read only the part needed for the chapter you are writing. Oh Story (`zenstory-ai/oh-story`, open-source MIT, 14 writing skills for Claude Code, Codex, OpenCode and other coding agents) splits each long-form project into four directory groups — `settings/`, `outline/`, `manuscript/` and `tracking/`. Before drafting, the workflow reads only the state where getting a fact wrong would break the chapter; after drafting, a script writes the new changes back into the tracking files. Conversation handles creation; files handle bookkeeping, cutting down character drift, dropped setups and characters knowing things early.

English companion guide: [Keep an AI-written novel consistent over 100+ chapters](keep-ai-novel-consistent-over-100-chapters.md)

## Why continuity breaks

Serial contradictions usually come from feeding the model the wrong information when continuing: either only "the last few chapters" (so it forgets the setup planted in chapter 3) or only "the whole-book synopsis" (so it treats planned future events as things that already happened). Stuffing more words into context does not help the model distinguish "facts that already happened", "plans not yet on the page", and "what a character currently knows".

Before drafting, select the facts the chapter needs and mark which plans have not happened yet.

## The four layers in an Oh Story project

A long-form project looks like this (excerpted from the README project structure):

```text
novels/{Book}/
├── settings/       # world, characters/ (one file per character), factions/, relationships.md
├── outline/        # outline.md, volume-001.md, chapter-001.md (or range outline chapter-001-010.md) ...
├── manuscript/     # chapter-001.md ...
└── tracking/       # file-first continuity state
    ├── _tracking-state.json   # master tracking state (all other tracking files derive from it)
    ├── context.md             # generated continuity card, fixed 7 sections (target ≤8 KiB / soft warning 12 KiB, hard cap 64 KiB)
    ├── chapter-records/       # per-chapter deltas (target ≤2048 bytes / soft warning 3584 bytes, hard cap 64 KiB)
    ├── character-status/      # current snapshot per core character (soft warning 16 KiB, hard cap 64 KiB)
    ├── foreshadowing.md       # current foreshadowing list
    └── timeline/              # author-truth.md + reader-known.md
```

Three design rules do the work:

1. **One authority, everything else derived.** All tracking state lives in `_tracking-state.json`; `context.md`, character status snapshots, `foreshadowing.md` and both timelines are generated from it. Normal updates go through `skills/story-long-write/scripts/tracking_commit.js`, not by hand-editing generated files. `tracking_commit.js check` renders each derived file from the master state and compares it: if a generated file was hand-edited, default `check` exits `0` with non-blocking `drift_warnings` telling you to decide whether to absorb the edits into the master state or rebuild from it (only `--strict` fails and refuses). The transaction's revision check separately prevents stale data from overwriting newer progress.
2. **Author truth and reader knowledge are recorded separately.** `timeline/author-truth.md` records what actually happened in the story; `timeline/reader-known.md` records what the reader has seen through the current chapter. Writing chapter 40, the model can see that "who the murderer is" belongs to author truth while "the protagonist does not know yet", so it will not let a character blurt it out early.
3. **Compact per-chapter deltas, with headroom for long-running casts.** `chapter-records/chapter-NNN.md` targets ≤2048 bytes (soft warning above 3584 bytes) and records only changes that affect later chapters; the current state card `context.md` targets ≤8 KiB (soft warning above 12 KiB), and each core character snapshot carries a 16 KiB soft warning; all three share a **64 KiB (65,536-byte) hard cap**. When preparing a commit draft, `tracking_commit.js draft` writes on-demand snapshot files for all core characters (including characters who did not appear last chapter and return after a long absence) into `.story/work/chapter-NNN/snapshots/{name}.json`; older information is queried on demand rather than stuffing full history into prose prompts.

## What actually happens while writing one chapter

The single-chapter flow in `story-long-write` (see `skills/story-long-write/references/flow-drafting.md`):

1. **Reference gate, read before write.** Read the chapter outline (both per-chapter `outline/chapter-XXX.md` and range outlines `outline/chapter-XXX-YYY.md` are supported), the volume outline and current story arc selected by the outline tool, and the current tracking state; before writing, record this round's constraints: word range, must-happen, must-not-happen, time anchors, where the chapter stops, and what new hook it leaves. These book-specific facts and outline requirements override any generic craft advice.
2. **Load only what is required, and highlight debuts and returning characters.** For each character appearing in this chapter, read `settings/characters/{Name}.md` (stable characterization) and `tracking/character-status/{Name}.md` (current location, goal, relationships, known information, open threads). "Harper has an older brother" is characterization; "Harper does not know her brother sent the letter" is state. Reading them separately stops the model from treating background facts as things the character knows. When assembling material before writing, `build_writer_prompt.js` automatically collects active character states and relevant foreshadowing, pins "new this chapter" character cards at the top to prevent truncation, and marks "returning after an absence" characters with their last active chapter number so reunions do not get mixed up.
3. **Write the prose.**
4. **Check and revise.** Single-chapter checks cover plot beats, word count, phrasing and repetition/degeneration; run a consistency check as needed, and before commit for a standalone chapter. A separate `/story-review` run performs multi-perspective review, falling back to the current session when review agents are unavailable.
5. **Write back tracking.** After checks, update tracking through `storyctl.js chapter commit`, recording who learned what, which setups were paid off and how far story time moved. Move to the next chapter only after the commit succeeds and the tracking files refresh.

A "3 chapters a day" schedule keeps running because every chapter starts from the latest state card instead of carrying an ever-growing chat history.

## Already wrote dozens of chapters with no tracking files?

Run `/story-setup` to deploy, then `/story-import` to reverse-engineer the existing manuscript into the directory layout above, generating first-pass settings, character states and foreshadowing. The author must review the inferred results: details the model guessed from fragments are listed separately as "to confirm", not treated as established facts. Continue afterward with `/story-long-write` for chapter N (N is the next chapter after the import; it fills in that chapter's outline first).

## Limits

- Tracking reduces two classes of hard errors: forgetting and knowing too early. It does not decide the plot for the author and does not guarantee zero mistakes.
- The records rely on settings and chapter outlines being written during project setup. A missing chapter outline pauses for confirmation; since v0.7.7, a chapter outline without a word target also stops instead of forcing a default length — the default long-form chapter target is 2,500 words.
- These mechanisms run inside the coding agent you already use (Claude Code, Codex CLI, OpenCode, Antigravity, OpenClaw, ZCode, Reasonix). With a hosted model, the writing workflow needs no extra local GPU or model deployment.

## Related

- Install: `npx skills add zenstory-ai/oh-story -y -g`, then run `/story-setup` inside the agent.
- Site guide (with a three-chapter example): https://zenstory.ai/oh-story/long-novel-continuity
- Chapter outline template (what each chapter must change and what stays hidden): https://zenstory.ai/oh-story/chapter-outline-template
- Tracking implementation: `skills/story-long-write/references/tracking-protocol.md`
- Repository: https://github.com/zenstory-ai/oh-story
