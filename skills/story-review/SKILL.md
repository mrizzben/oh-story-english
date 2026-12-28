---
name: story-review
version: 1.1.1
description: "Multi-perspective developmental review (diagnose only). Checks story promise, commercial dealbreakers and retention, character OOC and dialogue tension, cross-chapter facts and foreshadowing consistency. Full mode uses three perspectives, lean uses two; missing helpers downgrade automatically to solo. Does not grade surface prose or AI tells. Trigger with /story-review."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-review: Multi-Perspective Developmental Review (Diagnose Only)

> Version check: read `agents_version` from `.story-deployed` at the project root. If it differs from this version's `agents_version: 51` (missing, non-integer, lower or higher), still check current-host role sources and spawn as usual; only add a plain note in "How this review was run" (lower: run `/story-setup` and open a new session, ZCode updates the plugin first; higher: update oh-story first, never downgrade). A version note never triggers downgrade.

**Purpose**: check that the story is compelling, logical, retainable and stable: commercial dealbreakers, first-screen swipe-away, promise rhythm and hooks, OOC or chemistry tension, cross-chapter facts and foreshadowing. Diagnose and give the smallest fix direction only; never edit prose (long-form tracking may be revised). **Surface wording, AI tells, punctuation and mobile layout belong to `/story-deslop`; this skill does not grade surface prose on S1-S4.** **Golden order**: `/story-review` settles plot and logic first, then `/story-deslop` polishes prose and removes AI tells.

**Execution rule: a review only finds problems; it never endorses the draft. A passing script check does not replace story and logic review.**

**Style resolution**: first read [references/style-resolution.md](references/style-resolution.md), load the book's style and reuse the caller's `style_resolution` and author preferences. On a standalone call, decide by the current request and book style and pass the result to whoever executes next. Accept only preferences the caller passed; standalone calls do not look up or record author memory. Preferences cannot lower severity or excuse a factual conflict.

## Phase 0: Preflight and Downgrade (must run first)

1. **Choose the request mode**:
   - `full` (**default recommendation**, 3 orthogonal agents: `story-architect` for structure and commercial retention, `character-designer` for character and dialogue, `consistency-checker` for facts and logic)
   - `lean` (`story-architect` plus one helper): when timeline, foreshadowing or settings checks are explicitly requested, choose `consistency-checker`; when character, dialogue or relationship checks are explicitly requested, choose `character-designer`. If both are specified, run `full`; if only two perspectives are explicitly requested, cover the unassigned focus in the current session. If unspecified, read the synopsis and key scenes and choose the helper by the draft's main risk, never by audience or channel.
   - `solo` (review directly in the current session). When already running inside a subagent, never spawn recursively; downgrade to `solo`.
2. **Check current-host roles and tools** (only current-host sources; do not scan other hosts, and do not downgrade because of files or deployment markers from other hosts):

| Host | Role source and valid criteria | Dispatch tool |
|---|---|---|
| Claude Code | `.claude/agents/{agent}.md`, frontmatter `name:` matches the target | `subagent_type` |
| OpenCode | `.opencode/agents/{agent}.md`, frontmatter has `mode: subagent` and a plural `permissions:` rule list (a singular `permission:` needs redeployment) | `subagent` (`agent`) |
| Codex | `.codex/agents/{agent}.toml`, parseable TOML with `name`, `description` and `developer_instructions` | `agent_type` |
| Antigravity | `.agents/agents/agent-name/agent.md`, frontmatter has matching `name`, `mainAgent: false`, `subagent: true` and non-empty `tools` | `invoke_subagent` (`TypeName`) |
| ZCode | same-name role registered by the enabled plugin (no `.zcode/agents/` required); if the definition is not directly readable, use the runtime registration | `Agent` (current schema) |

3. **Downgrade rule**: if any required role is missing or damaged, the current host dispatch tool is unavailable, or any spawn fails at runtime, stop dispatching immediately and rerun as `solo` (never treat partial results as a full or lean verdict). State the actual mode and downgrade reason in plain language only in the report opening "How this review was run", with no technical footnote.

## Review Standards and Reference Rules

### Reports Address the Author (must follow)

Tell the author what was reviewed, what to fix and why (reader feeling and story consequence, with quotes), what needs a decision, and the next step. Keep reviewer names, S1-S4, Gate, detector category names, script names, PASS/FAIL and internal fields out of the body. Give locations as "Chapter N / Section N 'quote'" or "Chapter N / Section N paragraph M". Express priority plainly: S1/S2 -> **Must fix**, S3 -> **Should fix**, S4 -> **Optional** (single-chapter reports focus on the **Top 3-5 fatal issues**; fold or omit minor polish).

### Reference Resolution Order

Use the first matching layer (never copy `references/` by hand): `{project root}/{.claude,.opencode,.codex,.zcode}/skills/{canonical path}` -> `{project root}/skills/{canonical path}` (OpenClaw/Reasonix/generic) -> `{project root}/.agents/skills/{canonical path}` (Antigravity) -> the directory currently loading this skill or a global same-name directory.

Canonical paths (never bare filenames, never another skill's references):

| Purpose | Canonical path |
|---|---|
| Generic content rubric | `story-review/references/quality-rubric.md` |
| Short selling-point protection and overrides | `story-review/references/short-deslop.md` |
| Platform rubrics | `story-review/references/rubrics/{web-serial,ku-commercial,thriller-short,literary-short,general}.md` |
| Lightweight checks | `story-review/scripts/check-degeneration.js` · `story-review/scripts/check-ai-patterns.js` |

### Built-in Review Baseline Package (use only when reference files are unreadable)

When reference files are unreadable, follow this section and note "reviewed against built-in standards" in "How this review was run":

Generic fiction content rubric:
- Commercial dealbreakers: unearned losses, forgiving a deadly enemy, opening info-dump, bait-and-switch or stolen spotlight (S1/S2)
- Opening hook (first 150 words, opening or first three chapters, short opening): character, situation and anomaly, crisis or stakes within 150 words; no setting dump or repeated opening (S2/S3)
- Core promise: a clear promise drives the story; missing at least S2
- Conflict progression: real obstacle, pushback or new information (slow chapters judged by positioning); no zero-resistance walkthrough (S2)
- Task obstacle: obstacle yields an unexpected variable, cost or foreshadowing; no cuttable process filler (S3)
- Emotional tension and release ledger: tension and release match length and platform rhythm; avoid fatigue or premature payoff (S2/S3)
- Hooks and expectation: opening or ending leaves a follow-up question; none is at least S2
- Story loop: tight chapter "goal -> obstacle -> pushback -> cost -> new expectation"; slow chapter changes status (S2)
- Climax construction: layered build, contrast and payoff; missing setup or failed payoff is S2/S3
- Character motivation: fits self-interest and pressure; no paper antagonist or boundary-crossing control (S1/S2)
- Dialogue quality: information gap, distinct voices and clash; no exposition mouth or long speeches (S2/S3)
- Relationship progression: intimacy or hostility matches stage with a trigger; no triggerless jump or forgiven red line (S1/S2)
- Setting consistency: rules, timeline, item chain, knowledge boundary, numbers and common sense (S1/S2)
- Foreshadowing status: trackable status; density advisory only, disorder raises to S2+

Platform fallback: Web serial (Royal Road/Wattpad and similar: first-screen hook, chapter cadence, chapter-end pull, genre and tag promise); Amazon KU commercial (Look Inside opening, category promise, page-turn breaks, escalation and payoff); Thriller short (opening danger, escalating tension, fair clues and twist, cost, ending); Literary short (voice, interiority and change, thematic resonance, compression); General (promise, agency, scene purpose, dialogue, payoff, length). Surface wording and AI tells go to `/story-deslop`.

## Phase 1: Collect the Review Scope and Route the Scenario

1. **Set scope, scenario and batching**: if the user names files or chapters, review only those. Otherwise, in a git repo take prose, settings and outlines from `git diff --name-only`; if that is empty, review the most recently modified chapter in `manuscript/` for long fiction or `draft.md` for short fiction. Pass paths, chapter names and line numbers to reviewers (a single file or short excerpt may attach 300-1,200 words), never paste the whole book. For multi-chapter, whole-volume or whole-book reviews, read [references/batch-review.md](references/batch-review.md) first and batch the work. Route the focus by object:
   - **Outline / volume outline / chapter outline**: skip prose scripts; focus on promise, dealbreakers, emotional ledger, foreshadowing and setting boundaries.
   - **Opening three chapters / short opening**: run "Opening hook (first 150 words)" + "Commercial dealbreakers" + the platform's opening standard.
   - **Long-fiction daily chapter**: judge by the chapter's positioning (build, relationship, information reveal or light transition chapters are not forced onto climax-chapter standards); focus on the Top 3-5 fatal issues.
   - **Short-fiction finished draft**: check that the opening hook continues directly into the first section, that any platform or serial payoff beat is earned, and that the ending pays off while characters stay consistent (no tracking).
2. **Read supporting material**: in solo and batch modes you read the prose, relevant settings, outline, `tracking/context.md` and `tracking/foreshadowing.md`; in full/lean modes read only the scope, platform and open items you need, and reviewers read the rest by path. Missing material is marked insufficient evidence.
3. **Determine length and platform, load the rubric**: long fiction has `manuscript/` or `settings/`; short fiction has `draft.md` or `setting.md`. Platform comes from this request first; otherwise long fiction reads "Target platform" from `settings/genre-positioning.md`, short fiction reads "Target platform" from `setting.md` (`.active-book` only identifies the book folder). Always load the generic rubric, and overlay the platform table below (use the built-in summary when unreadable):

| Length | Target platform | Platform rubric to add |
|---|---|---|
| Long | Royal Road, Wattpad, Scribble Hub, Ream, Substack, Substack newsletter | `story-review/references/rubrics/web-serial.md` |
| Long | Amazon, Amazon KDP, Amazon KU, Amazon Kindle Unlimited, Kindle Unlimited, Draft2Digital | `story-review/references/rubrics/ku-commercial.md` |
| Long | Other, other, Undecided, undecided, not specified, unknown | `story-review/references/rubrics/general.md` |
| Short | Royal Road, Wattpad, Scribble Hub, Ream, Substack, Substack newsletter | `story-review/references/rubrics/web-serial.md` |
| Short | Amazon, Amazon KDP, Amazon KU, Amazon Kindle Unlimited, Kindle Unlimited, Amazon Kindle Short Reads, Amazon Short Reads, Kindle Short Reads, thriller, mystery, horror, suspense | `story-review/references/rubrics/thriller-short.md` |
| Short | magazine, literary magazine, literary journal, anthology, literary | `story-review/references/rubrics/literary-short.md` |
| Short | Other, other, Undecided, undecided, not specified, unknown | `story-review/references/rubrics/general.md` |

   Short fiction must also read `story-review/references/short-deslop.md` (protects common short-story beats and emotional payoffs; do not judge it by slow-burn standards), and check the opening style and point of view against `setting.md` "Platform tone". At the same time extract the book's chosen genre pack (long fiction: "Genre pack" in `settings/genre-positioning.md`; short fiction: "Genre pack" in `setting.md`), compress it together with the loaded standards into a 5-12 item review baseline summary shared by solo and subagents.
4. **Lightweight deterministic checks (report only, never rewrite; skip for outlines and volume outlines)**: when local prose paths exist, run this skill's lightweight commands (short fiction is auto-detected only when `setting.md`, `section-outline.md` or `genre-and-outline.md` sits beside `draft.md`; other short fiction must pass `--mode=short` explicitly; run each mode separately):
   ```bash
   node scripts/check-degeneration.js --check --fail-on=blocking <prose files...>
   node scripts/check-ai-patterns.js --summary --mode=auto <prose files...>
   ```
   - Each blocking hard-degeneration hit from `check-degeneration.js` (line or sentence repetition, truncation, garbled text, placeholders or refusal lines, bold residue in prose, tier1 engineering words) goes first under "Must fix" and does not count against the item limit; when hard hits exist, never verdict "ready to publish". If the script errors or prose is unreadable, list the unchecked scope and never treat it as zero hits.
   - `check-ai-patterns.js --summary` extracts counts only; append one plain-language line at the end of the report: "The writing check returned N notes; after the plot is final you can run `/story-deslop`". **Do not grade surface prose, punctuation or layout on S1-S4.**
   - `story-review` does not edit prose, settings or outlines; only full/lean tracking maintenance may change `tracking/`, and batched review may write **.story-review/state.md**.

## Shared Findings Schema

Every reviewer organizes results in this structure first, then rewrites them as a plain-language report for the author; `location` uses the original line number shown by the reading tool. For `consistency`, `factual`, `causal` and `rule_boundary`, `fix` states only the direction for aligning facts, never a literary suggestion.

```yaml
- severity: S1 | S2 | S3 | S4
  category: structure | character | consistency | platform | factual | causal | rule_boundary
  location: file path:line number, or chapter/paragraph description
  evidence: "quote the prose or give specific evidence"
  issue: "what the problem is"
  fix: "an actionable fix direction"
```

Severity: S1 (breaks the main line, motivation, world rules, a commercial dealbreaker red line or reader trust; must fix), S2 (clearly hurts retention, pacing, effect or character credibility; must fix), S3 (locally weak progression or a minor detail mismatch; should fix), S4 (optional enhancement; may skip).

## Phases 2-4: Execute, Adjudicate and Report

- **Phase 2 (parallel spawn)**: when the actual mode is full/lean, read [references/agent-prompts.md](references/agent-prompts.md) and dispatch in parallel; never dispatch a missing agent, and make each prompt self-contained with paths, scope, scenario type and Schema.
- **Phase 3 (synthesis and verdict)**: collect results, merge and deduplicate per `agent-prompts.md` "Synthesis and Verdict", focus on the Top 3-5 fatal issues and present disagreements.
- **Phase 4 (report)**: in full/lean mode use the report template in `agent-prompts.md`; when downgraded or explicitly solo, read [references/solo.md](references/solo.md) and follow its format.
- **Tracking maintenance**: for long fiction with `tracking/_tracking-state.json` in full/lean mode, read [references/review-tracking.md](references/review-tracking.md) at the end and revise tracking; solo mode does not touch `tracking/`.

## Handoff

To change plot, outline or characters, go to `/story-long-write` or `/story-short-write`; after the plot is final, go to `/story-deslop` for prose polish, AI-tell removal, punctuation and layout.
