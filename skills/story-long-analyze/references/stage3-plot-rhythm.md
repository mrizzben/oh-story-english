# Stage 3: Plot, Pacing, and Emotion Modules

Read this file and [synthesis-inputs.md](synthesis-inputs.md) at Stage 3 (inputs, evidence levels, stage marking, fact fidelity).

## Core rules

- Merge plot points as "goal/obstacle → key action → situation gains/losses → later impact"; across the whole stage maintain only two reusable numbering sets: `RH-*`/`TR-*` in `plot/pacing.md` and `EM-*` in `plot/emotion-modules.md`. Fully expand at least the 3 strongest emotion modules (fewer if fewer exist); list the rest under "Other mechanism index".
- Order: story framework and stage progression → plot units → storylines → `plot/README.md` → `plot/pacing.md` → `plot/emotion-modules.md` → scattered plot and self-check; also write `plot/summary.md`; mark `stage3` when done.

## 1. Identify the story framework

Use `digest` for summaries of the first and last 3 chapters plus `summary.md` to define the main axis at the top of `plot/storylines.md` (prefer volume/arc divisions) and identify how progression works. **Do not paste only vague genre labels or empty "goal → obstacle → conflict" phrases**: name the **mid-term goal** pulling the first/middle sections (mid-book boss, core promise, or deadlock; after victory it extends or changes), the **specific identity need** struck (youthful dignity, family protection, family honor, class/professional dignity, etc.), and the **higher same-dimension compensation** (a better substitute where the character was mocked or deprived; write "none" for weak compensation or literal slice-of-life/mystery), then judge whether the three layers interlock on the same axis.

```markdown
## Story Framework

| Item | Content |
|---|---|
| Framework type | {progression / revenge line / episodic unit / interwoven threads / transformation growth / romance line / hybrid} |
| Core drive | {the fundamental force that keeps the whole book moving} |
| Core axis / escalation mechanism | {book-wide conflict} | {how power / status / relationships escalate; "-" if none} |
| Three-layer core (goal × identity × compensation) | Mid-term goal: {first/mid core rival or deadlock; extends or changes after victory; "none" if none} | Identity need struck: {specific identity wound} | Higher compensation: {better same-dimension substitute and when it lands; "none" if none} | Interlock: {fused / disconnected} |
| Pacing pattern / evidence | {typical setup → conflict → payoff → new suspense cycle} | {supporting chapters / plot points} |
| Core selling point and fresh angle | {one-line core payoff} | Classic conventions (80%): {conventions kept} | Fresh angle (20%): {the book's fresh angle and directions a new book can substitute} |

## How Each Stage Advances

| Stage | Chapter range | What this stage achieves | Main payoffs | How it transitions to the next stage |
|---|---|---|---|---|
| {Opening arc (first 5,000–10,000 words) / growth arc / new arena} | Chapters {X}-{Y} | {goal of this stage} | {main payoffs or climax} | {how it naturally moves into the next stage} |
```

Unit-count reference: <30 chapters 3–6, 30–100 chapters 5–15, 100–300 chapters 10–25, >300 chapters 15–40.

## 2. Plot units (merge single chapters into larger arcs)

**Merge rules**: combine single-chapter plot points and batch summaries into standalone plot units (each has a clear goal, obstacle, fixed cast, and complete setup–development–turn–resolution; merge fragmentary pieces, split oversized ones, fold pure setup into the neighboring unit). Use `digest --part chapters --points brief` to map plot points across main line, side lines, and supplementary layers; the same goal may merge across batches, but split when the stage, arena, or goal changes. Neighboring units that interlock tightly and cannot be separated go into `plot/README.md` "Story Chain List" marked `inseparable` and state the expectation handoff.

Output `plot/{Title}.md`:

| Item | Content |
|---|---|
| Title / type | {<= 6 words} | {main line / romance / growth / revenge / quest / mystery / battle / court politics / cultivation / crisis / puzzle / slice of life / other} |
| Summary | {120–200 words in chronological order: setup, turns, core characters, props, and impact} |
| Causal chain | {starting goal → obstacle → key choice/action → situation change and gains/losses → later impact (mark open if unfinished)} |
| Story chain | {chain ID and neighboring units, mark `inseparable` or `standalone`; independent = "independent"} |
| Emotional arc | {low point / expectation → pressure → burst → aftermath, with chapters} |
| Situation after this arc | {which goal is achieved and what materially changes for characters, factions, resources, or the main line (when outlining, check that the cards were not spent too early)} |
| Character requirements | {identities, factions, and relationships that must appear (when outlining, check for character clashes)} |
| Setting and preconditions | {public or private occasion, key items, and conditions planted in advance (when outlining, check whether the occasion fits)} |
| Payoffs and emotions | {e.g. public vindication / underdog comeback / outsmart twist (easy to find by need)} |
| Reader needs and information | {reader expectations satisfied + key information learned / awaited / misread} |
| Emotion module ID / trope tags | {reference `plot/emotion-modules.md` EM-001} | {matching tropes, comma-separated} |
| Themes / chapter range | {<= 3 themes} | Chapters {X}-{Y} ({N} chapters, about {M} words) |

End the file with the structure distribution (setup / development / climax / closing chapter ranges) and a plot-point index (`| No. | Chapter | Description | Note |`). Common tropes: face-slap, pretending to be weak, identity drop, groveling pursuit, underdog comeback, outsmart reversal, hidden-information turn, rule-based horror, system panel, past-life revenge, toxic-family counterattack, livestream stunt.

## 3. Storylines and plot directory

Group multiple plot units into storylines after "How Each Stage Advances": `| Title/type | Description (250–500 words, 3–8 turns) | Emotion pattern (EM IDs) | Themes / included units / EM references |`, marking relationships between lines (parallel / interwoven / dependent).

`plot/README.md` is a lightweight index:

```markdown
# Plot Directory Index

| File | Authoritative scope | Writing reference |
|---|---|---|
| `pacing.md` | Key information progression, payoff loops, emotional touchpoints, burst rhythm | Reference pacing and payoff placement |
| `emotion-modules.md` | Reader needs, emotion engines, trope mechanics, reusable module cards | Reuse emotion patterns |
| `storylines.md` / `breakdown-report.md` | Story framework and reading report | Summary; pacing and emotion modules are authoritative on conflict |

The two files cross-reference RH/TR and EM IDs.

## Story Chain List
| Chain ID | Chain name | Included units (in order) | Splittable | How units escalate | Expectation handoff |
|---|---|---|---|---|---|
| CH-01 | {Chain name} | {Unit A → Unit B → Unit C} | {inseparable / standalone} | {how stakes / rival / situation escalate} | {carry old hook into new line / payoff aftermath creates new trouble / both} |

## Plot Unit List
| Plot unit | Type | Common tropes and payoffs | Stage and word count | Story chain | Emotional arc | Situation after this arc | Character and setting requirements |
|---|---|---|---|---|---|---|---|
| `{Title}.md` | {type} | {tropes and payoffs} | {stage} · Chapters {X}-{Y} (about {M} words) | {CH-01 / independent} | {rise → pressure → burst → fall} | {material change from this arc} | {characters and setting required} |
```

## 4. plot/pacing.md

Inputs: batch observations, per-chapter facts, and plot units. Record only nodes that affect the main line, relationships, or judgments; `RH/TR` refer back to chapters; write "not shown in text" when missing. Payoff loops have four layers: setup (gap / identity wound), release (face-slap or catharsis, marking same-dimension higher compensation when present), reaction, and handoff.

```markdown
# Pacing Index: {Book}

> Authoritative scope: key information progression, information gaps and foreshadowing, payoff loops, emotional touchpoints and burst rhythm. `breakdown-report.md` cites only summaries.

## Overall Book Emotional Rhythm

- Emotional rhythm: {oppression / expectation → pressure → payoff / reversal → aftermath / new crisis; mark chapter ranges}
- Payoff frequency and climax distribution: {small payoff every N chapters / medium climax every M chapters / big climax at Chapter X}
- Conflict escalation path: {low → medium → high → final conflict; mark trigger chapters}
- Cross-chapter foreshadowing map: {one-line overview of main-line foreshadowing spanning 2+ chapters; details below}

## Foreshadowing Cross-Chapter Table

| Foreshadow ID | Foreshadow / hidden line | Planted | Payoff | Suspense created | Status |
|---|---|---|---|---|---|
| F-01 | {foreshadow content} | Chapter {X} | {Chapter Y / ongoing} | {what suspense or later twist it creates} | {open/closed} |

## Loop Units

- Small loop (2–4 chapters): {gap / misread → pressure test → release and new hook}
- Medium loop (5–10 chapters): {stage goal → multiple obstacles → reversal payoff → bigger problem}
- Large loop (12–25 chapters): {volume goal → resource/rival escalation → core burst → aftermath transition}
- Multi-volume marathon (>60 chapters): {old supporting cast and debts carried across arenas | power/wealth inflation control | long foreshadow span | breathing-room ratio after big climaxes}

## Key Information Progression

| Chapter/range | Key information | Expansion method | Reader vs. character knowledge gap | Progression function | Pacing effect | Related plot / module |
|---|---|---|---|---|---|---|
| Chapter {N} | {information the reader gains / misreads / awaits} | {dialogue clash / event verification / bystander reaction / delayed reveal / callback} | {reader knows vs. character does not; "none" if none} | {set goal / add pressure / release / transition / plant hook} | {accelerate / slow / charge / burst / cool} | {plot title / EM-001} |

## Payoff Loop Index

| Loop ID | Chapter range | Setup layer | Release layer | Reaction layer | Handoff / new hook | Intensity escalation |
|---|---|---|---|---|---|---|
| RH-001 | Chapters {X}-{Y} | {oppression / misread / gap} | {face-slap / identity drop / delivery} | {who is shocked / regrets / reassesses} | {new expectation after the old payoff} | {stronger / weaker than last round and why} |

## Emotional Touchpoint Index

| Touchpoint ID | Chapter | Trigger event | Target reader emotion | Peak | Aftermath / cooling | Replication note |
|---|---|---|---|---|---|---|
| TR-001 | Chapter {N} | {trigger plot} | {expectation / heartache / anger / satisfaction / sweet / excitement / fear} | {peak line/paragraph or event} | {reaction / relationship change / new suspense} | {keep the emotion chain, not the event} |

## Core Scene Information

Pick only the 1–3 most critical scenes in the book; never list every chapter:

| Scene (chapter/section) | Signal / anomaly | Misread or first reaction | Pressure / block | Reveal and second reaction |
|---|---|---|---|---|
| {Chapter N · scene name} | {early irregularity or opening} | {dismissal or initial misread / probe} | {counterattack, block, or raised stakes} | {reveal + attitude flip and material/emotional landing} |

## Burst Rhythm Summary

- Burst density and form: {once every N chapters/N words; escalation / delayed satisfaction / W-shape / staircase / unit cycle}
- Detail and time: {first example expanded then compressed, time skip limits and what remains (costs/others' changes), climax expectation count, slice-of-life contrast}
- Long-gap risk and writing reminders: {what carries sparse intervals; how a new book places touchpoints and chapter-end hooks per chapter/volume}
```

## 5. plot/emotion-modules.md

Inputs: story framework, plot units, `plot/pacing.md`, and trope tags. First summarize "what readers wait to see delivered", then break down the emotional progression and character roles, linking `RH/TR` or chapter evidence. Never turn the source's proper names, event order, or signature lines into a template. Write a concise `plot/summary.md` alongside: a 150–300-word overview of the story framework, stage progression, main/side lines, and payoff engine, linking to the files above (no copied unit cards).

```markdown
# Emotion Modules: {Book}

> Authoritative scope: reader needs / emotion engine / trope mechanics / reusable modules. Never copy concrete source scenes.

## Reader Needs / Emotion Engine

| Reader need | How this book satisfies it (with higher compensation) | Evidence chapter/plot point | Continuing-read mechanism | Transfer boundary |
|---|---|---|---|---|
| {which identity need + core payoff: youthful dignity / family protection / family honor / relationship compensation / cognitive surprise} | {face-slap catharsis + better same-dimension substitute and how it is given; "none" if none} | {Chapter N / Px} | {how lower-layer expectation is built} | {keep three-layer interlock; change identity domain and material} |

## Story Framework and Trope Operation Map

| Framework / trope | Position | Operation | Why it works | Failure risk |
|---|---|---|---|---|
| {face-slap comeback / stacked escalation / growth contrast / misunderstanding escalation / level-up / regret chase / identity drop / punching above weight / rival showdown} | {chapter / unit} | {setup → pressure → release → aftermath} | {matches reader need} | {copying too closely / character mismatch / weak setup} |

## Other Mechanism Index

Keep the literal heading `## Other Mechanism Index`. Besides full cards, list only: mechanism ID | name | use | applicable chapters | evidence reference.

## Reusable Module Cards

### EM-001 {Module name}

The first 5 items in the table are downstream-required fields; use these exact names. List rows may be used. `Replaceable elements` states "which character slot or element can be swapped for what"; never write source proper names.

| Field | Content |
|---|---|
| What readers want | {one sentence: which identity need is struck + what catharsis or higher compensation readers want} |
| Emotion chain | {gap / identity wound → pressure → trigger → burst/compensation → aftermath} |
| Dramatic unit | {core structure with material stripped, e.g. "a dismissed underdog disproves the claim with results in public, detonating bystander reassessment"} |
| Replaceable elements | {identity domain, rival/target, higher substitute, setting, triggering evidence} |
| Do not copy | {source proper names, concrete event order, signature lines, unique setting} |
| Related pacing | {`plot/pacing.md` RH-001 / TR-001} |
| Evidence source | {plot unit, chapters, and source locator; for legacy material give path and evidence level} |

## Recombination and Replication Guide

1. Bind "goal—identity—compensation" first, then fit the character; do not break the three apart or copy source beats backward.
2. When reskinning, prefer **shifting the whole identity domain**, then reconfigure goal, higher substitute, evidence, and consequence together.
3. When character and module conflict, the character wins; never distort a character just to force a trope.
```

## 6. scattered-plot.md and self-check

Use `digest --part chapters --points brief` to collect plot points not assigned to any unit: if very few, write in `plot/scattered-plot.md` "Few scattered points; no further grouping needed"; when causality is clear assign to a unit and mark `[absorbed isolated plot point]`, weak relation `[low-confidence assignment]`, and 5+ same-theme points form a candidate marked `[cluster generated]`. Self-check: all plot points assigned with no stray fragments, main-line seams state expectation handoff, and numbering uses only `RH/TR` and `EM` referring back to chapters.
