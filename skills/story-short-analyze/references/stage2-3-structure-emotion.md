# Stages 2–3: Five-Part Structure, Plot Beats, Emotional Line, Payoffs, and Hooks

Read this file at Stages 2–3. Methods and quick reference come first, output templates after; after each stage self-check against [output-contract.md](output-contract.md) "Quality checklist".

## Methods

### Stage 2: Five-part structure + plot beats

- **Structure analysis**: use the script's measured total words, sections (default `### 1.`, also accepting `### Section 1` / `### Chapter 1`), and section lengths; distill the **story core** (with **core emotional movement** and 80% classic / 20% fresh), **story synopsis** (150–250 words), POV and timeline, and record five parts honestly: **Opening hook / Setup and pressure / Serial paywall cliffhanger (only when a serial has one) / Escalating counterattacks and reversals / Clean reckoning and closure** (write only existing beats for partial runs). A separate lead is not required; an Opening Hook is simply first-section content.
- **Read actual pacing by main conflict and ending** (percentages are only for comparing samples): ① face-slap vindication (counterattack starts around 35%–45%, reckoning 85%–100%); ② regret/groveling or underdog comeback (pressure builds to a burst at **50%–55%**); ③ high-concept snark / sweet romance (high-concept contrast and sweetness drive forward); ④ mystery / family drama (clues, rules, or restrained afterglow).
- **Beats → plot units and plot chains**: first split `N1..Nk` by real state changes (one action chain counts as one item, with section number, word position, one of 6 function enums, emotion direction, and a short quote); then at the end of `plot-beats.md` merge adjacent beats into **3–6 plot units** (strip proper names and places, state how each unit advances the story and what characters and setting it needs), and mark units that cannot be separated as **plot chains** (`inseparable` / `replaceable`).

### Stage 3: Emotional curve, burst points, and hooks

- **Emotional curve**: take points at stance/expectation/pressure changes (including start and end), record start, direction, troughs/peaks, number of reversals, first conflict/first dialogue, and payoff distribution in the first 40% vs. last 60%.
- **Burst points and expectations**: break down setup, buildup, delay, burst point, aftermath, memorable point, and chained bursts; summarize expectation progression by the five parts (never pad section by section).
- **Hooks and optional serial paywall breakpoint**: compute the **non-final section-end hook rate** `hard-hook non-final sections / (total sections - 1)`. A paywall exists only when the source or platform says so (e.g. `Paywall point: Section N` on serial platforms); then read `sections[].cumulative_ratio` and `--paywall-section N` to check the strong breakpoint and immediate post-paywall delivery, watch for the big climax exhausting by 45%, and for regret stories switching to the wrongdoer's POV around 38%–45% check whether the frustration is fully built. If no paywall exists, mark "none" and skip the paywall-ratio check.

## Quick judgment reference

### Beat functions (6 enums, no invented values)

| Function | Criterion |
|---|---|
| Emotion beat | Clear emotional shift: humiliation and resignation, grievance bursting, payoff release |
| Information beat | Releases a new fact, hidden card, or evidence that rewrites character/reader judgment |
| Conflict beat | Head-on pressure, humiliation, refusal, or public counterattack between two sides |
| Turn beat | Initiative changes hands, a relationship breaks, or the story changes direction |
| Dialogue beat | Drives plot through moral-blackmail lines, soft attacks, or one line that closes the door |
| Atmosphere beat | Quick time/space cut, scene switch, or uncanny suspense twist |

### Emotion types and directions

- **Types**: `Anger/Indignation`, `Heartbreak/Resignation`, `Shock/Reversal`, `Satisfaction/Vindication`, `Tension/Eerie`, `Attraction/High-Sweetness`, `Funny/Absurd`.
- **Direction landing**: state the emotional position in plain words — trough humiliation/pressure, hidden-card charging, local counter, public reversal/high-sweetness confirmation, final reckoning, or delayed collapse.
- **Curve shapes**: `V-shape` (pressure then lift), `Stair-step rise` (small payoffs from 40% to big payoff or light-comedy progression), `Wave` (rounds of hurt/sweet push-and-pull), `Charged burst` (pressure builds to 45%–55% concentrated burst), `Cliff drop` (sudden collapse / regret story / mystery-thriller), `Hybrid` (mark primary and secondary).

### Hook function types (`structure_counts.hooks` counts valid ones honestly, may be 0)

| Type | Valid signal | Common false positive |
|---|---|---|
| Unfinished action | A slap about to land, a door kicked open, an agreement produced and held for next section | Only writes "he decided" with no action next section |
| Harsh words and conditional pressure | Throws a raised stake or outrageous condition forcing the protagonist to respond | Repeats the same insult without raising the stake |
| Hidden card / identity teaser | Flips the edge of a hidden card, teases the counterattack or regret consequence | Empty "everything is just beginning" with no concrete fact |
| Evidence / truth teaser | Surveillance, recording, report opened at the key point, or overheard betrayal | Only adds a background setting |
| Public shock and public reversal | Public identity/evidence flip changes forms of address or loyalty | Bystanders shout shock without new facts or status change |
| Relationship turn and resignation | After catching betrayal, resignation locks in and the character cuts support and leaves | Only argues without changing stance or choice |
| Risk / countdown landing | Explicit deadline, life-level or asset-level risk closes in | Piles adjectives without changing action conditions |
| Consequence rebound | A freshly landed wrong or counter immediately triggers a chain reaction | New unrelated crisis falls from the sky |

> Many consecutive sections of only pressure without counter or hidden card = "pure suffering with no progress"; an unrelated new problem = "broken chain".

---

## Output templates

## Full Structure

<!-- output to: breakdown-report.md (Basic Information + Genre + Story Core + Synopsis + Structure Breakdown + Timeline; add Core Mechanism when the mechanics reference was read) -->

Words: {X} | Sections: {N} (Section 1 {X1} words / later average {X2} words) | Platform: {source platform, or Unknown} | Ending: {Clean Reckoning / Regret and Groveling / HE Payoff / Chilling Open Ending / Restrained Afterglow / Open Ending} | POV: {first / third person}

### Genre

Fill per analysis-short-genres.md "Report format"; the primary genre is `_meta.json.genre_detected`.

### Story Core

**Setting**: {triggering premise}
**Conflict**: {core pressure and goal + which identity need or bottom line is struck}
**Core Action**: {protagonist counter, breakthrough, or choice}
**Higher Compensation**: {what better same-dimension substitute is given and how; write "not in source" for pure suffering / mystery}
**One-liner**: {combine into a one-line high-concept selling point}
**Core emotional movement**: {emotional and plot movement from start to finish, e.g. public humiliation → quietly collect evidence → paywall reversal → let insiders tear each other apart}
**Classic 80**: {mature subgenre pattern, three-layer binding, and must-keep rhythm that a new story can keep}
**Innovation 20**: {the source's fresh angle, identity domain, character contrast, or prop that a new story must shift and replace}

### Synopsis

{150–250 words summarizing the whole text: opening hook, optional paywall point, core progression/counterattack, final landing}

### Structure Breakdown (five short-story beats; for partial runs write existing beats)

| Beat | Word range | Share | Function | Corresponding section |
|---|---|---|---|---|
| Opening hook | {0}-{Y} | {Z%} | {open straight into conflict / reverse-order spoiler / stakes} | Section 1 |
| Setup and pressure | {X}-{Y} | {Z%} | {stepwise pressure / comic misalignment / planting hidden cards} | {sections} |
| Paywall cliffhanger (serial only) | {X}-{Y} | {Z%} | {pause around ~40% / about to reveal; "none" for non-serial} | {section} |
| Escalating counterattacks and reversals | {X}-{Y} | {Z%} | {45%–85% repeated face-slap / 50%–55% burst / high-concept progression} | {sections} |
| Clean reckoning and closure | {X}-{Y} | {Z%} | {85%–100% real cost / afterglow / opening-ending echo or open ending} | {sections} |

### Timeline

| Feature | Description |
|---|---|
| Timeline type | {reverse-order hook + chronological body / linear / rebirth dual line / intercut} |
| Time span | {in-story time span} |
| Key time jumps | {location and span; "none" if none} |
| Time-control purpose | {front-load the harshest conflict / compress transitions / create an information gap} |

<!-- output this section when the core mechanics reference was read -->
### Core Mechanics

Fill per analysis-short-mechanics.md "Report format".

---

## Plot Beats

<!-- output to: plot-beats.md (fine-grained beats + final "## Plot Units and Plot Chains"; only this file; breakdown-report.md writes only one line "Full beats and plot units: see plot-beats.md" without duplicating) -->

### Beat template

```markdown
N{No.} **{Event summary}**: Location Section {N}, ~{X} words | Function {Emotion/Information/Conflict/Turn/Dialogue/Atmosphere} | Emotion {type + trough/charging/counterattack/climax} | Involves {full names} | Technique {if any}

Source quote (<=150 words)
```

### Plot units and chains template (at end of `plot-beats.md`)

```markdown
## Plot Units and Plot Chains

### Plot Units

| Unit ID | Where in the story | Contained nodes | How it develops | Payoff or reversal | Story progression | Characters needed | Setting and premise |
|---|---|---|---|---|---|---|---|
| U1 | {Opening/Setup/Paywall Point/Counterattack/Ending} | N1–N3 | {events without proper names} | {face-slap/reversal/sweetness, etc.} | {what changes after this unit plays out} | {what character relationships are needed} | {setting, prop, or premise} |

### Plot Chains

| Chain ID | Chain name | Units included | Splittable | How the units connect and escalate |
|---|---|---|---|---|
| C1 | {Chain name} | U1 → U2 → U3 | {inseparable/replaceable} | {how the trouble or hook left by the previous unit leads into the next} |
```

---

## Emotional Line and Burst Analysis

<!-- output to: breakdown-report.md (Emotional Curve + Burst Analysis + Expectation Analysis + Hooks and Paywall Breakpoints; add Suspense and Information Gap when the suspense reference was read) -->

### A. Emotional Curve

| Location and node | Emotion | Direction | Trigger event | Hook type |
|---|---|---|---|---|
| Opening hook / start (N{N}) | {type} | {entry/pressure/contrast} | {event} | {hook type / none} |
| {paywall/burst/climax etc.} (N{N}) | {type} | {pressure charging/reversal/tension} | {event} | {hook type / none} |
| Ending (N{N}) | {type} | {final reckoning/sweetness/open ending} | {event} | {hook type / none} |

Curve features: start {…} | shape {V-shape/Stair-step rise/Wave/Charged burst/Cliff drop/Hybrid} | lowest trough and highest peak {location and event} | reversal count {N} | first conflict location {e.g. opening line / early Section 1} | first-40% vs. last-60% payoff distribution {N before / M after}

### B. Burst Analysis

| Dimension | Analysis |
|---|---|
| Setup | {what stake/injustice/identity need hooks the reader instantly, and where it is completed} |
| Buildup | {pressure escalation chain or comic/clue accumulation} |
| Delay | {paywall cliffhanger / information-gap / fake-compliance mechanism} |
| Burst point | {public reveal/truth exposed moment}, quote: "{source quote}" |
| Aftermath | {catharsis and loss control (antagonist breaks down/defects/real cost) + same-dimension higher compensation (better partner/backing/new identity; "none" if none)} |
| Memorable point | {line or contrast image the reader would screenshot and share} |

**Chained / stacked bursts** (if applicable): Burst ① {event + location} → Burst ② {event + location} → Burst ③ {event + location}

### C. Expectation Analysis

| Beat (sections) | Expectation created | Satisfied/escalated/postponed | Remaining expectation |
|---|---|---|---|
| Opening and setup (1–3) | {expectation A} | {created/escalated} | {A} |

Expectation check: what every postponement delivers, and whether the promise is paid off right after the optional paywall point.

### D. Hooks and Paywall Breakpoints

```markdown
Key hooks: {location, type, boundary change}
Non-final section-end hook rate: {M}/{N-1} ({X}%)
Hook chain: {causal relay, pure suffering without progress, or broken chain}
Paywall breakpoint: {location and word share, cliffhanger technique, how it delivers right afterward; "none" for non-serial}
Weak boundaries or fake hooks: {location and reason}
```

<!-- output this section when the suspense reference was read -->
### E. Suspense and Information Gap

Fill per analysis-short-suspense.md "Report format".
