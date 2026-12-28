# Chapter Outlining and Hook Rhythm (flow-outline)

> Who reads: the main session reads this whole file when writing or filling chapter outlines, paired with genre pack **sections 1–3 (storyline / common plots / character design)**; the `story-architect` task brief carries "Volume Outlining Method", the sections below, and genre pack sections 1–3.

---

## Main Session: Chapter-Outline Steps and Reporting

1. **Load only this arc's volume outline**: run `outline_view.js --unit {arc-id} {volume-outline-path}` from `{skill root}`'s scripts directory (run `--toc` first); never read the whole volume outline. Read `settings/` and `tracking/context.md` as needed.
2. **Dispatch or self-outline**: when `story-architect` is deployed, run `build_architect_brief.js --project {book-dir} --task outline --chapters {A-B}` (one batch ≤10 chapters; benchmarks auto-inject opening and story-arc references and check fit). With no subagent but with benchmarks, first run `recall_long_benchmark.js --stage outline --project {book-dir} --chapters {A-B}`, present a proposal for confirmation, then write to files.
3. **Acceptance after return**: after each chapter is written, run `check-outline-contract.js --json --project {book-dir} --chapter {N}`. On exit 1 (hard missing item), fill and re-verify for ≤2 rounds; fix `soft_warnings` as needed.
4. **Midway fill / expand**: only fill the named range; **chapter outlines for prose already written are locked and not changed**. Append new story arcs at the end of the volume per `flow-opening-plan.md`; planning events do not go into `tracking/`.
5. **Report to the author** (shared by book start / outline / volume outline / chapter outline; story language only):

<!-- author-report -->
```md
{what was done, e.g. "Chapter 1–10 outlines are ready"}:
- {story point, one per line: what happened, what the protagonist gained, what hook it stops on}
{one sentence on how to fix if the protagonist's highlight is stolen or an expectation goes unpaid too long; delete if none}
{Decisions needed: plain question + options + recommendation; delete if none}
Next: {e.g. "Shall I continue with the prose for Chapter 1?"}
```

---

## Outlining Method

### First-Three-Chapters Plan (mandatory reading for chapters 1–3)

**No slow burns for Royal Road / Wattpad** (slow pacing only when requested for a literary or slow-burn platform). Floor: chapter 1's first paragraph goes straight into the predicament; first two paragraphs contain no pure scenery; first dialogue enters the core conflict quickly (monologue or spectacle may arrive slightly later); keep the cast lean (don't pile full names on passersby); all first 3 chapters **end on a strong hook**; don't make opponents pitiful before they pick a side. **Three anti-rigidity rules for the first three chapters**: ① **no double big scenes in one chapter** (prevents word-count blowout or cramming the opening); ② **land real pain points and lived-in contrast**, no mechanical tools; ③ **romance-led: the leads share a scene or are directly linked in the first 3 chapters; the rival or ex leaves room for a later payoff**. Pick 1 opening pattern and run it all the way through:

| Opening pattern | Chapter 1 | Chapters 2–3 progression | Fits genres |
|---|---|---|---|
| **Payoff reversal** | Throw out humiliation or a dead end and reveal the trump card; give small feedback + strong hook | Face-to-face clash + personal stakes → Ch3 first-round face-slap, real gains land + big-stage hook | `epic-fantasy`, `progression-fantasy`, `historical-fiction`, `dark-romance` |
| **Three-chapter build-up + stepping stones** | Broadcast or spectacle establishes pressure + choose a counter-intuitive trump card but hold it back | Ordinary → genius stepping stones amplify pressure → Ch3 ends at the moment of action, Ch4 opens the explosion | `progression-fantasy`, `urban-fantasy`, `post-apocalyptic`, `science-fiction` |
| **Real-world pain point + incremental stats progression + peer contrast** | Realistic scrape or family worry + small stat-based positive feedback from a system (no antagonist needed) | High-frequency small stat gains + peer or childhood-friend contrast keeps retention + stage mini-goals | `contemporary-romance`, `general-long`, `young-adult` |
| **Strong concept + dual POV or reader-reaction chorus** | Throw out a high-recognition spectacle, professional scene, or portal/isekai contrast and enter the game at once | Cut to opponent / love-interest / bigwig POV to imagine the impact, or use a reader-reaction chorus to tease and joke | `romantasy`, `dark-romance`, `mystery`, `thriller`, `science-fiction` |

### Batch Boundary and Pre-Outline Gap Check

- Unspecified range: one batch ≈ one story arc (≤10 chapters; book start defaults to the first 10); never widen a specified range.
- Before each batch, check 6 items and record in `.story/outline-notes/{arc-id}.md`: ① this batch's opponents (pressure doesn't stall in confrontation arcs); ② new character cards for the next 3 chapters; ③ ability / protagonist-edge rules consistent; ④ price and level scales grounded (if missing, file per "Three tiers for new material" or ask the author); ⑤ no two consecutive arcs with the same scene / opponent / breakout method; ⑥ whether a new unit or volume-opening chapter picks up the previous arc's unpaid old hook or payoff aftershock (prevents a post-payoff vacuum and reader drop-off).
- **Backfill after outlining**: new recurring characters, factions, or cross-chapter rules get `settings/characters/`, `settings/factions/`, or `settings/world/` promptly (one-off passersby are not filed).

### Payoff Backwards and Climax Construction (write real resistance, no idiot-ball handouts)

- **Build real conflict, no walk-throughs**: around six payoff types (breakout crush / achievement / real gain / interested-party reversal / identity reveal / exception made to protect someone), **first set each party's real self-interest and trump card, then derive collision and bite-back — no backward-engineered handouts, no antagonist self-exposing for no reason or violating self-interest to hand over leverage, no coincidence or helper substituting in a core scene**.
- **Single-chapter capacity and resistance**: **a 2,200-word chapter focuses on 1 main scene + at most 1 short transition (a 3,000-word chapter gets 2 main scenes); keep external POV cuts restrained**; don't cram two big scenes and crush the word count; each chapter sets a real bite-back, obstacle, or cost; **the reversal trump card must be set up and won by the protagonist in a prior chapter (no on-the-spot helper or coincidence)**; only opening / climax / major-turn main scenes write short action intent in the 3-column Beat sheet as "sign/anomaly → misjudgment or initial reaction → pressure/obstacle → reveal and second reaction" (no finished sentences, to prevent copying); light chapters exempt.
- **Four detail levels and cutting chapters by change** (distinguish "what happened" from "what is shown to the reader"; cut by change points and reading value, never evenly by process or time): ① **play in full**: first establishing cognition (first test of the protagonist edge / first establishment of an important character / first display of a new rule), key change, expectation payoff, or everyday and romance scenes whose process has contrast, interactive fun, or relationship push-pull (contrast gets old, so escalate); ② **detail only one representative instance**: repeated same-type events (training / acquisition / trade / grinding) first play the mechanism, later deliver only new results and new uses; ③ **establish limits first then time-skip**: state the threshold or cause before the skip; after the skip leave consumption, risk, change, and contemporary supporting-character movement; no empty skips; ④ **omit**: pure travel, familiar routine, irrelevant setup.
- **Climax length backwards and multi-line relay**: whether a climax takes half a chapter or multiple chapters is decided by the number of **different foreshadowed expectations** (new move / win-loss / rare gain / strong opponent reaction / status re-evaluation paid off layer by layer); **never pad with same-level passersby repeating shock or rush a long setup to a thin payoff**; before an old expectation pays off, nudge the next line half a step forward to avoid an expectation gap.

### Common Strong Chapter-Open and Chapter-End Hooks (most chapters in daily updates end on a hook; all first three chapters do)

| Position | Field hook type | Stop on which beat (write the scene landing and intent, not the type name) |
|---|---|---|
| **Chapter opening** | Carry over a blast / conflict dialogue / abnormal action / countdown | Pick up directly from the previous chapter's ending or cut into new trouble in one line; no weather or empty-scene openings |
| **Chapter end · crisis interrupt** | Sudden crisis / cut mid-action / someone arrives or calls | Blade about to fall, door just pushed open, system urgent alert, a great enemy or noble suddenly arrives |
| **Chapter end · reveal or twist** | Identity reveal / reward above expectation / information-gap move | Power-testing stele cracks, hidden grand prize rolls out, opponent gloats unaware the trump card has landed (may cut POV to show the behind-the-scenes) |
| **Chapter end · forced choice** | Dilemma / deadline countdown / declaration of war or wager | Must choose between two, three-day limit, public wager or broken-engagement vow |
| **Chapter end · romance-led emotional cliff** | Key evidence severed / exception made for her / route of retreat tested | ① hard proof cut on the beat (voided engagement letter / debt ledger); ② high-status person secretly bends the rule; ③ information-gap misunderstanding or a retreat offered as the cliff |

- Chapter-outline hooks prioritize functional intent and landing; avoid filling full dialogue verbatim (leave room for the prose); if exact words must appear in the prose, add them separately under "Verbatim lines".

### Romance Five Stages and Romance-Led Push-Pull Beats (reference when a romance thread exists)

| Stage | Allowed interaction | Rhythm and push-pull beats (test → restraint → break → higher-status person yields) |
|---|---|---|
| Meeting | First-impression contrast, clash of interests, seeing through the surface | First appearance; establish equal leverage and a composed stance on both sides first |
| Testing | Protective action, harsh mouth with soft heart, cross-chapter push-pull | Plot-led: warming through shared danger; romance-led: **test → restraint** (restrained in public, exception made in private) |
| Confirmation | Break in composure, apology, offering a way out and backing, jealousy and protectiveness | At career / climax nodes pay off **break → higher-status person yields** (give the choice fully) |
| Trial | Unite against outside obstacles, sacrifice gain to support | Don't drag angst too long; must have a counterattack or high sweetness; no real cheating or violence whitewashed into HEA |
| Resolution | Unspoken teamwork toward outsiders, everyday affection | After settling, don't pad with stale cliché love rivals |

- Chapter titles: **mostly short, crisp spoken hooks or hard words (2–7 words)**, avoid 10-plus-word comma summaries, no empty words like "Beginnings / Awakening", no spoilers.

### Mid-to-Late Volume Changes and Marathon Red Lines (check at ≥50 chapters or when crossing volumes)

- **Hundred-chapter four-piece kit**: ① change maps call back to old enemies and old debts and bring old acquaintances up (never reset to zero); **volume-opening chapter outlines must check whether they pick up the previous volume's unpaid hook or payoff aftershock, preventing a post-payoff vacuum**; ② distinctive supporting characters carry comedy or hidden high points to break fatigue; ③ light chapters use mutual teasing tied to real accounts, with an old crisis or new hook at chapter end; ④ when shifting to a bigger stage, use concrete interaction or lived-in relief, not floating lectures.
- **Detail shifts with stage**: early on, detail first tests and establishing cognition; mid-run, old processes retreat to background summary, detail only new changes that rewrite rules or boundaries; late run, detail long-term emotion and the concentrated payoff of accumulation.
- **Four controls for power and wealth**: define system hard caps, create breakouts by reworking old skills, add costs and expenditures, use price scales for grounded feel (no out-of-touch billions); after several tight-conflict chapters, insert a light transition chapter.
  - ❌ Ascending to a higher realm wipes old friends and starts from being mocked as a menial. → ✅ Bring old retainers and old debts into the higher realm; land into a blockade by last volume's mortal enemy and turn it into a counter-hunt.

---

## Plain-Language Templates for Chapter Outline and Outlining Notes

<!-- Read by scripts by name, do not rename: "Word target", "Word range", "Target emotion", "Protagonist goal / key choice", "Verbatim lines", "### Chapter N: Chapter Title"; "Core event", "Story arc", "Opening hook", "Payoff" and the four subsections (How the chapter moves / Plot threading / Cast and relationships / Beat sheet), five rows (Setup / Development / Turn / Climax / Ending), and three-column table headers are checked by check-outline-contract.js. -->

Authors open chapter outlines directly, so **write only the people and events in the story**; keep a chapter outline lean, within a few hundred words, and don't repeat the same synopsis in every block.

### outline/chapter-001.md (single chapter; range `outline/chapter-001-010.md`)

```markdown template=chapter-outline
## Chapter Outline (Chapter N)

### Chapter N: {Chapter Title}
- Core event: {one sentence stating this chapter's event}
- Word target: {2200 or 3000} words
- Story arc: {e.g. "Arc 1: The Broken Engagement"}
- Target emotion: {reader emotional path and visible result}
- Protagonist goal / key choice: {what to win this chapter + key tradeoff}
- Opening hook: {landing intent picking up from last chapter or cutting into conflict}
- Payoff: {the satisfying beat and external change; write the function for a light chapter}

#### How the chapter moves (one short sentence per line; only the turning-point skeleton)
- Setup: {one sentence}
- Development: {one sentence}
- Turn: {one sentence}
- Climax: {one sentence; write the function for a light chapter}
- Ending: {what action or suspense it stops on; no summary verdict}

#### Scenes
- Scene 1: {location, characters, dramatic eye and lived-in details}
- Scene 2: {location, characters, emotional turning point}

#### Plot threading
- Main line progress: {progress result}
- Side / relationship line: {progress or "none"}

#### Cast and relationships
- Entrance order: {characters and key situation-changing props; omit filler}
- Relationships and information gaps: {who knows or misjudges what, each party's self-interest and change}

#### Beat sheet (write short action intent by key move; no finished sentences; opening/climax/major-turn main scenes write the reveal step by step; light chapters exempt)
| # | Beat (who does what) | Purpose |
|---|---|---|
| 1 | {short action intent: sign/misjudgment/pressure and bite-back/reveal landing; no walk-through checklist} | {hook/obstacle/bite-back/breakout/cost/hook} |

#### Ending setup and hook
- Ending setup: {which concrete scene/action/suspense it stops on, and the force pushing into the next chapter}

#### Optional: write only when needed
- Word range: {write when the author gives upper/lower bounds}
- What this chapter must not reveal: {secrets held back in this chapter}
- Verbatim lines: {lines that must appear word-for-word in the prose}
- Ledger and common-sense check: {briefly note the basis when money/quantity, time span, object movement, or industry common sense is involved; omit if none}
```

### .story/outline-notes/{arc-id}.md

```markdown template=outlining-notes
# {Arc Name} Outlining Notes

## Batch Position
{this batch's chapter numbers, progression goal, reveal/hold items, hook boundary}

## Pre-Outline Gap Check
{6 items: opponents / character cards / ability rules / scales / anti-repetition / cross-unit handoff; write "No gaps" if none}

## Added While Outlining
{new gaps and the files where they were recorded, one per line; write "None" if none}
```
