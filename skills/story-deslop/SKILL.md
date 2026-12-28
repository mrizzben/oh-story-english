---
name: story-deslop
version: 1.0.0
description: "De-AI-flavor and prose polish for English fiction (default rewrite). Removes AI tells, stock phrasing, filler and single-scene causal breaks while keeping author voice and established plot. Triggers: /story-deslop, /de-AI, 'de-AI flavor', 'this reads like AI'."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-deslop: English de-AI-flavor and prose polish (default rewrite)

**Scope**: make prose read like a person wrote it and flow naturally; remove AI syntax, essayistic hedging, triple restatement, filler scenes and stock cliches, expand summaries back into scenes, and normalize punctuation. **Protect established plot and endings.** **Golden order**: run `/story-review` for plot and logic first, then `/story-deslop` for prose.

**Style ruling**: read [references/style-resolution.md](references/style-resolution.md) first, load the book style (long fiction: {book}/settings/style.md; short stories: the style section of {short-book}/setting.md), and reuse the caller's `style_resolution` and author preferences. When invoked alone, decide from the current request and book style and pass the ruling onward.

## Boundaries

- Without a scope, check all three layers: expression, scene craft, and local AI-style causal breaks. With named words, paragraphs or categories, check only that scope.
- **Do not widen into story review**: core hook, paywall points, platform retention, cross-chapter setting continuity, long-arc foreshadowing and outline belong to `/story-review`. Layer 3 only fixes local laziness inside one scene: the next line still refers to something the previous line removed, an attitude flips 180 degrees with no transition, narration stamps a result instead of the middle action, or obvious cause is mechanically explained. For a real plot hole that needs a changed core event, decision, outcome, relationship or new setting, do **not** invent a rewrite plan; mark one line: "possible missing story basis; run `/story-review` or the writing skill first."
- You may directly fix expression, delete triple restatement and redundancy, expand summaries back into scenes, and bridge single-scene continuity while protecting foreshadowing, character choices and reveal order. **Never rename existing characters** (name cliches are caught during setup). Do not manufacture "human feel" with micro-actions, empty scenery or forced conflict. Accurate direct emotion, character calculation and functional pauses are allowed; no fixed sentence length or deletion quota.
- When only detection is requested, return diagnostics without rewriting. "De-AI flavor" or "this reads like AI" means rewrite. Author reports use plain English, positions and reading impact; never write detector class names or script fields.
- For long fiction (has `manuscript/` and `tracking/`), plot or ending changes go through `/story-long-write` "revise chapter N" to sync tracking; expression, scene craft and single-scene bridging can be edited directly; if a tracking field changes, submit the tracking commit. From `/story-review` take only locatable prose/style points. Standalone calls do not scan or record author memory.

## De-AI workflow

### Phase 1: read the source and scan all three layers

Let the author and project determine format; if unspecified, read the synopsis, prose and chapter structure. Paths locate the book; filenames do not decide format. Short-form must read [references/short-deslop.md](references/short-deslop.md); its override table wins over common defaults.

Read [references/deslop-guide.md](references/deslop-guide.md) (the three-layer method and how to limit scope by issue category). For non-obvious detector hits consult [references/signal-index.md](references/signal-index.md) on demand; for exact word/phrase checks consult [references/banned-words.md](references/banned-words.md). Read this prose and relevant earlier text/established design; do not read unrelated books. Mark missing material as unknown. With multiple chapters, run Phases 1-4 per chapter before moving on.

Precheck local prose (run from this skill root; pass absolute prose paths). Replace `MODE` with `short` (standalone prose file, any filename) or `long`; batch long and short files separately:

```bash
node scripts/check-ai-patterns.js --check --fail-on=review_required --mode=MODE <prose files...>
```

Detector hits are clues only; zero hits do not replace the three-layer read. Prioritize `review_required` for rewrite (if functionally needed, explain why to keep or register a whitelist entry); judge `advisory` in context. If a file has `<!-- deslop: skip -->` within its first 6 lines, still de-slop it: delete the line after `review_required` reaches zero; if not zero, keep the line and tell the author.

### Phase 2: locate issues and choose the smallest fix

Record each item's position, reading loss, missing basis and minimal fix; sort into "fix directly / needs design approval / insufficient information". Decide story conditions first, scene craft next, wording last. If a plot gap is unapproved, fix independent items first; do not cover a causal gap with a summary sentence or micro-actions. Diagnostic-only requests deliver the template below; rewrites use it as Phase 3 input.

<!-- author-report -->
```md
## Check Results
- Expression: {actual issues / no clear issues / not checked this pass}
- Scene craft: {actual issues / no clear issues / not checked this pass}
- Local causality: {single-scene gap / no clear issues / likely plot hole (run `/story-review`) / not checked this pass}

| Position & original | Reading problem | Suggested handling |
|---|---|---|
| {locatable text} | {specific loss or break} | {direct fix, or minimal design option and impact} |

{State what cannot be verified if material is missing; omit otherwise.}
```

### Phase 3: rewrite within authorization

> Host and version: check only the current host's `narrative-writer`: Claude `.claude/agents/{agent}.md` (`subagent_type`), OpenCode `.opencode/agents/{agent}.md` (`subagent`'s `agent`), Codex `.codex/agents/{agent}.toml` (`agent_type`), Antigravity `.agents/agents/agent-name/agent.md` (`invoke_subagent` + `TypeName`), ZCode plugin role (`Agent` per current schema). Read `agents_version` from the project-root `.story-deployed`; if it differs from `agents_version: 51`, still check and spawn and add one plain note (lower: run `/story-setup` and open a new session; higher: update oh-story first, never downgrade over a newer install). If the current host role is missing or unavailable, rewrite directly and tell the author in plain words "I'll make these edits myself"; no technical note line.

Before editing, back up the original to `{book}/.story/work/deslop-originals/{YYYYMMDD}_{original filename}` for Phase 4 comparison and author revert. Edit directly when already inside `narrative-writer` or no host role is available; otherwise spawn the current host's `narrative-writer` (it loads its own method table; do not copy rule text):

```text
Project root: {absolute path}
Task: review + de-AI rewrite
Prose file: {absolute path}
Evidence read: {earlier text, setting and design paths; say missing}
Scope: {all three layers / named paragraphs, issues or categories}
Diagnosis: {expression, craft and local story issues with positions}
Authorization: {direct fixes allowed; approved rewrites and facts/results/reveal timing to preserve}
Style path: {full book style path or none}
style_resolution: {active rules and source, overridden defaults, fact/information boundaries}
Author preferences: {caller preferences or none}
Format: {long/short, word count and format requirements; short must read short-deslop.md}
Detector mode: {short or long matching the precheck}
Division of labor: only this semantic rewrite; do not add plot from the outline; parent runs the final rescan.
Return: apply authorized edits directly; report only paths, actual changes, open items and required design options, not the full text.
```

### Phase 4: reread and finish files

Reread complete scenes against the backup, established design and authorization; verify facts, choices, causality, emotional continuity and pacing; check for newly introduced templates. After writing, rescan with the precheck `MODE`:

```bash
node scripts/check-ai-patterns.js --check --fail-on=review_required --mode=MODE <prose files...>
node scripts/check-degeneration.js --check --fail-on=review_required <prose files...>
```

- Exit 1 means `review_required` or `blocking`; exit 2 means command/file error.
- Style and degeneration `review_required` (including skip markers and author meta lines) should be rewritten naturally. If a line must stay, explain why (long-form commit accepts `--ack <rule-id>:<reason>`) or register a whitelist literal. Degeneration `blocking` (repetition, truncation, placeholders, bold residue, engineering terms) must be rewritten, then facts re-checked.
- After semantic edits and no hard blocks, normalize punctuation (full pass runs the script; local edits fix only the touched range):

```bash
node scripts/normalize-punctuation.js --mode=MODE <prose files...>
```

The normalizer unifies English ellipses to `…`, malformed dashes to `—`, numeric ranges to `–`, removes spaces around em dashes and stray punctuation spacing, deletes standalone body dividers, preserves front matter, fences, inline code, HTML comments and `.deslop-whitelist` literals; it keeps quote style by default and converts quotes only with an explicit `--quote-mode=curly|ascii`. Rescan only newly found issues, at most three rounds; stop when clean. If a script is unavailable, say so honestly; never claim it passed.

### Phase 5: deliver actual results

Report handled items by the three layers (per chapter when multiple); never claim issues are cleared while unauthorized design gaps remain. Report only verified word counts and changes; save a separate report file only when asked.

<!-- author-report -->
```md
## Revision Results
- Expression: {what changed; which effective choices stayed; or not checked this pass}
- Scene craft: {what was compressed or expanded and why; or not checked this pass}
- Local causality: {single-scene transitions and typos fixed; real plot holes routed to `/story-review` or the writing skill; or not checked this pass}

### Representative changes
{Few before/after pairs and the reading change; omit if no edits.}

### Still open
{Positions, gaps, minimal options and downstream impact; omit if none.}

{File mode: changed paths and a <=200-word excerpt, never the full text; pasted snippet: full revised text.}
{With backup: original saved at {backup path}; tell me to revert.}
```

## Handoff

Plot-level changes in long fiction go to `/story-long-write`; continue designing a story with a gap in `/story-long-write` or `/story-short-write`; full multi-angle review goes to `/story-review`.
