# story-review: Solo Mode

Review directly in the current session; do not spawn an Agent. In Phase 1, load the generic rubric and overlay the platform table (use the built-in baseline when unreadable; short fiction also adds `short-deslop.md` to protect short-story payoffs). **Review only story, commercial retention, character and dialogue, and facts and logic; do not grade surface prose, punctuation or AI tells on S1-S4** (only append the Phase 1 lightweight-check count reminder at the end of the report and point to `/story-deslop`).

Work through the three perspectives directly:

1. **Structure and commercial retention**: first check "Commercial dealbreakers" and "Opening hook (first 150 words)" (opening or short opening); check the core promise, short-fiction payoff and word rhythm (short fiction), resistance and antagonist intelligence (a dim antagonist or a zero-resistance walkthrough is S2), the emotional tension/release ledger and page-turn hooks; judge by the chapter's positioning (build, relationship or transition chapters are not forced onto climax-chapter standards), and evaluate against the platform table you loaded.
2. **Character, dialogue and relationships**: check character motivation and OOC, distinct voices, dialogue clash (no exposition mouth or long solo speeches) and relationship progression triggers; for romance, romantasy or LGBTQ+ fiction, check controlling or boundary-crossing behavior, the protagonist's agency and consent, without falsely flagging familial or consensual affection.
3. **Setting and fact logic**: grep character names, attributes, settings and foreshadowing terms; check rule-boundary paradoxes, cross-chapter causal chains, dual-timeline knowledge gaps, item flow, number continuity, clue planting and period or industry common sense.
4. **Tracking reminder**: in a long-form project, if prose evidence shows errors or gaps in `tracking/`, do not edit `tracking/`; write the facts to fix under "Decisions for you" and suggest running `/story-review` after review helpers are installed, or raising it in `/story-long-write` when editing that chapter.
5. Organize with the shared Findings Schema, merge duplicates, focus a single-chapter report on the **Top 3-5 fatal issues**, and rewrite it in the plain-language format below.

### Solo Mode Output Format

<!-- author-report -->
```md
=== {Book Title} | {review scope} review (solo) ===
How this review was run: I reviewed alone across structure and retention, character and dialogue, and facts and logic{; one-line reason}, against {the generic fiction standard; plus the target platform rubric}.

Overall verdict: {Ready to publish | Fix the items below before publishing | Rewrite this chapter or section} — {one-line reason}

## Facts and logic check
- Contradictions: {none found | Chapter N / Section N "..." conflicts with Chapter M / Section M "..."}
- Causality, rules and knowledge gaps: {none found | ...}

## Core issues (focus on Top 3-5)
### Must fix ({n} items)
{Writing-check hard hits (repeats, truncation, garbled text) go first here, each on its own line, and do not count against the item limit; delete this line if none}
1. Chapter N / Section N "..."
   Issue: {what the reader will think, where they swipe away or get lost}
   Suggestion: {specific fix}

### Should fix ({n} items)
{Same format; together with Must fix, keep to 5 items by default (hard hits listed first do not count)}

## Decisions for you
{Question + options + my recommendation; write "None" if none}

## Could not determine
{Missing material or external facts needing manual verification; write "None" if none}

## Next batch to check
{Only for batched review; delete this section otherwise}

Writing check reminder: {Writing check returned N notes; after the plot is final you can run /story-deslop | No obvious notes | Some prose was not checked because ... | This was an outline review and prose checks did not run}
Next step: {smallest action package: plot, character or logic goes to /story-long-write or /story-short-write; plot is final and only prose polish is left: /story-deslop}
```
