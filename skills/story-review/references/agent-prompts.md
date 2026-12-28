# story-review: Full/Lean Dispatch and Synthesis

Read this file only when the actual mode is still full/lean.

Dispatch in parallel with the current host's Agent tool (Claude `subagent_type`; OpenCode `subagent` with `agent`; Codex `agent_type`; Antigravity `invoke_subagent` plus `TypeName`; ZCode `Agent`). Subagents do not inherit parent context, so each prompt must be self-contained with paths, scope, scenario, length and Schema, and must not name this skill's reference paths (each reviewer loads its own template). All reviewers are read-only and modify no file.

- **Long-form tracking revision numbers**: when `tracking/_tracking-state.json` exists, run `node scripts/tracking_commit.js check --project {project root}` before dispatching `consistency-checker`, and put `last_committed_chapter` and `state_revision` into the prompt (`drift_warnings`: note that `_tracking-state.json` is authoritative; on exit 2 write "check failed, tracking files are not trustworthy: {first error line}" and explain in plain language in the report). **Short fiction** writes "no tracking" for both fields and does not run this script.
- **Optional prequery**: only in full/lean, non-recursive, and when the current host has `story-explorer`; pass project dir, query type `setting_appearances`, query params. Otherwise search directly.

## Common Input and Output Protocol (shared by Agents 1-2)

```text
Your task is to FIND PROBLEMS, not verify correctness. Scrutinize as a commercial fiction developmental editor, judging by this chapter or story's positioning (build, slow and transition chapters are not forced onto climax standards).
Read-only review: modify no file and do not grade surface prose, punctuation or layout for /story-deslop; output VERDICT / FINDINGS / RECOMMENDATIONS only, per the shared Findings Schema.
Project path: {project root}
Length and scenario: {long|short} | {outline or volume outline | opening three chapters or short opening | long daily chapter | short finished draft}
Genre pack: {official pack name read from settings, or "None"}
Review scope: {file paths/chapters/needed excerpt}
Style path: {full path to the book's style, or "None"}
style_resolution: {active requirements and source, overridden defaults, factual boundaries}
Review baseline summary: {5-12 item generic + platform rubric summary from Phase 1; must be inline}
Rubric Source: file | embedded fallback
```

**Agent 1: story-architect** (structure and commercial retention; call in both full and lean)
```text
You are story-architect. Using the Review baseline summary below, review only story structure and commercial retention (do not check surface prose, punctuation or stock chapter-end phrases).
{Common input}
Relevant file paths: {settings/outline/chapter outline or section-outline paths}
Inherited open items (required only for long-form batched review; single chapter or short fiction: "None"): {tracking/foreshadowing.md hooks due in this batch + unresolved findings from prior batches}
Focus:
1. Check each review baseline item: commercial dealbreakers, opening hook (first 150 words), core promise, obstacles and antagonist intelligence, story loop/climax and hooks.
2. Length-specific: long fiction checks tension streaks, volume/chapter scope control and payoff of inherited open items; short fiction checks that the opening hook leads straight into the first section, any platform payoff beat the reference requires, and the ending payoff (judge by conflict and emotion; do not force progress from tags).
Also output INHERITED_ITEMS: list each inherited open item as checked / not checked ("None" if none).
```

**Agent 2: character-designer** (character, dialogue and relationships; always in full, as needed in lean)
```text
You are character-designer. Using the Review baseline summary below, review only character motivation, voice, dialogue and relationship boundaries (do not chase stray racy adjectives for /story-deslop).
{Common input}
Relevant character files: {character card or short-story setting paths}
Focus:
1. Character motivation and OOC (long fiction: compare the chosen genre pack's character design section for contrast and antagonist ecology), distinct voices and dialogue tension (look for mechanical Q&A, lecture mouth, long speeches not broken into exchange, jarring banter; long fiction prioritizes subtext, short fiction allows direct confrontation in high-conflict scenes).
2. Relationship progression triggers (short fiction may turn fast when triggered); for romance, romantasy or LGBTQ+ fiction, strictly check controlling behavior beyond the declared content notes, the protagonist's affection-seeking or rival jealousy, and true cheating or violence forgiven into a happy ending; distinguish familial or consensual affection (for example "protective") and do not falsely flag it.
```

**Agent 3: consistency-checker** (facts and logic audit; always in full, as needed in lean)
```text
You are consistency-checker; use grep-first plus reasoning-based consistency review to detect factual contradictions and logic holes. Do not give literary judgments, do not check formatting, do not give creative suggestions.
Project path: {project root}
Review scope: {file paths/chapters/needed excerpt}
Known characters: {character list extracted from setting files}
last_committed_chapter: {long: value from check; short: "no tracking"}
state_revision: {long: value from check or "check failed, tracking files are not trustworthy: {first error line}"; short: "no tracking"}
Inherited open items (required only for long-form batched review; single chapter or short fiction: "None"): {tracking/foreshadowing.md hooks due this batch + unresolved findings from prior batches}
Checks: character attributes, titles, location, item flow, numbers and ability boundaries; world-rule boundary paradoxes, setting hierarchy, timeline and knowledge gaps, cross-chapter/section causal chains and industry common sense; for long fiction also check foreshadowing status and inherited open items.
Output format: VERDICT + FINDINGS (category limited to consistency / factual / causal / rule_boundary) + INHERITED_ITEMS + FACTUAL_RECONCILIATION + REASONING_CHAINS.
```

## Synthesis and Verdict

1. Remove pure wording, punctuation and layout comments, merge and deduplicate, then sort by S1 > S2 > S3 > S4 and by retention damage; a single chapter focuses on the **Top 3-5 fatal issues** (S4 is omitted by default, folded into 1-2 lines only when necessary).
2. When external facts need verification, dispatch only in full/lean, non-recursive, and when the host has `story-researcher`; otherwise mark "needs manual fact check".
3. Present disagreements directly for the author's decision. Include the Phase 1 lightweight check results (hard degeneration first under Must fix and outside the item limit; AI-tell counts only in the one-line reminder at the end), and deliver per `SKILL.md` "Reports Address the Author" using the template below (solo uses `solo.md`).

## Report Template

<!-- author-report -->
```md
=== {Book Title} | {review scope} review ===
How this review was run: {three perspectives reviewed separately | lean review: structure and retention plus facts and logic | lean review: structure and retention plus character and dialogue}, against the generic fiction standard{, plus the target platform rubric}.

Overall verdict: {Ready to publish | Fix the items below before publishing | Rewrite this chapter or section} — {one-line reason in reader terms}

## Core issues (focus on Top 3-5)
### Must fix ({n} items)
{Hard degeneration hits go first, each on its own line, and do not count against the item limit; delete this line if none}
1. Chapter N / Section N "..."
   Issue: {what the reader will think, where they swipe away or get lost}
   Suggestion: {specific fix}

### Should fix ({n} items)
{Same format; together with Must fix, keep to 5 items by default (hard hits listed first do not count)}

## Decisions for you
{Disagreement or factual ruling: question + options + recommendation; write "None" if none}

## Could not determine
{Missing material or external facts needing manual verification; write "None" if none}

## Next batch to check
{Only for batched review; delete this section otherwise}

Writing check reminder: {Writing check returned N notes; after the plot is final you can run /story-deslop | No obvious notes | Some prose was not checked because ... | Outline review; prose checks did not run}
Next step: {plot, character or logic goes to /story-long-write or /story-short-write; plot is final and only prose polish is left: /story-deslop}
```
