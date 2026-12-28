# Book Start, Settings, and Volume Outlining (flow-opening-plan)

> Who reads: the main session reads this when setting direction, building settings, or writing a volume outline, paired with 1 genre pack from the genre-styles references; `story-architect` reads the task-brief sections.

After the volume outline is confirmed, hand off to `flow-outline.md` to produce the first 10 chapter outlines. Each step hands off through files.

---

## Main Session: Book Start and Scheduling

- **Set direction (Phase 1)**: if the author already gave a direction, adopt it. If not, first search up to 3 levels up and down for the latest `scans/{YYYYMMDD}/topic-decision.md` (also accept `scans/topic-decision.md` if copied to the root), take the "Best fit" direction under "Recommendation" along with its scan date, why it could break out, and its differentiation for the author to confirm; if none, ask "What payoff or emotion do you want readers to chase? Which platform? Any benchmark titles?" Read candidate pack intros, compare main line and ending to pick the main pack; choose `general-long` only if nothing fits. When `deconstructions/` or `benchmarks/` exists, read `benchmark-recall.md`, check `Genre` under "Basic Information" in `breakdown-report.md`, compare actual conflict and tone, and choose 1 primary benchmark (if none, write `Primary benchmark: none`). Create a working title with a direct selling point (short and hooky for Royal Road/Wattpad, roughly 2–7 words; keyword-rich for Amazon KU, roughly 3–10 words), create the book directory under `novels/`, update `.active-book`, and create `settings/genre-positioning.md` ("Basic Information", "Benchmark Registry", "Author Decisions").
- **Settings and volume outline (Phase 2)**: when `story-architect` is deployed, run `build_architect_brief.js --project {book-dir} --task world` and `--task volume --volume {N}` respectively and dispatch (see the agent-calls reference). With no subagent but with benchmarks, first run `recall_long_benchmark.js --stage world|volume --project {book-dir}` for benchmark reference, let the main session propose, and write to disk after author confirmation. Price, income, power caps, and other whole-book scales are "ask the author first"; give only 1–2 candidates. After the volume outline returns, run `outline_view.js --check --strict {volume-outline-path}` (remove `--strict` for an appended section) and confirm `Genre Framework` in `genre-positioning.md` is filled. Reports tell only the story; no scripts or internal terms.

---

## Core Setup Method

- **Deliverables**: complete `settings/genre-positioning.md` ("Core Setup", "Reader Expectations", "What Gets Revealed or Used Later"; `Genre Framework` is filled at volume-outline time; never delete "Author Decisions"); create `settings/synopsis.md`, `settings/relationships.md`, core characters in `settings/characters/{Name}.md`, and key world files in `settings/world/{topic}.md`.
- **Three layers of the core premise and the protagonist edge**: surface selling point (matches the title) → deeper payoff (hooks the core emotional chain; keep the selling point restrained and focused) → long-line hook (concrete endgame goal); **differentiating new point**: no mashup of old hot tropes; needs a stark contrast highlight or counter-intuitive lived-in detail. The protagonist edge fits the profession, characterization, and world pressure; state its trigger conditions, feedback form, and staged growth, and mark its ceiling and cost plus the earliest volume it can be used. **It must not steal the protagonist's judgment or choices**.
- **Character and antagonist principles**: the protagonist has real weaknesses and calculations, established through specific early choices; **no omniscient posing, saintly martyrdom, idiot-ball, or tool protagonists**, and no perfect paper cutouts (leave small flaws, protective selfishness, or a contrast quirk; add a comic foil as needed so the whole cast is not grim). **Core characters have distinct voices**: main characters get speech patterns from background and personality; never one voice for all. **Romance-led agency and de-greasing red lines**: the romantic lead cuts losses cleanly and drives the core reversal personally (no relying on the love interest or an older sibling to fight for her; no begging a toxic ex for love or low-level rivalry); **de-greasing the male lead is not flattening his edge or the attraction** (keep equal footing and dependable support, retain pressure, sharp edges, and restrained loss of composure; no paternalistic control and no whitewashing real cheating). **Antagonists obstruct or bite back from real self-interest; the traces make sense; no queuing up to be slapped, no self-exposed flaws, no coincidence or deus-ex-machina helper feeding a win** (small antagonists care about stakes, mid-level antagonists have leverage, the big boss has obsession; do not make them pitiful before they pick a side). Avoid overused AI-favored stock names (e.g., Kael, Aria, Elara, Raven), unless the author specified them.

---

## Volume Outlining Method

- **Deliverables and locking**: `outline/outline.md` (volume table: current volume fully written, later volumes with function and word range), `outline/volume-001.md`, and fill key turning points into `Genre Framework` in `settings/genre-positioning.md`; **do not create `tracking/` during planning**. Once a volume has prose, the already-written segment's plot arc is locked and not changed; only append new arcs at the end of the volume (new prose foreshadowing appended by ID to the foreshadowing table is not a volume-outline change).
- **Four volume-outlining questions**: ① does the protagonist earn the result themselves? (highlights and gains go to the protagonist; no helper fighting for them); ② is the core asset not wasted? (handing it over must buy greater control); ③ are trump cards not burned too early? (nemesis / truth / protagonist-edge ceiling reveals only one per volume; calculate "tiers × words per tier ≥ whole-book target"); ④ does an old expectation pay off and a longer-term expectation stand up? Fix the outline first if any question has a hard flaw.
- **Cross-arc expectation handoff**: when one arc hands off to the next, explicitly land on either "carry an old hook into the new line" (use the previous arc's unpaid debt, unexploded bomb, or half-revealed secret to start the new line) or "payoff aftershock invites new trouble" (new enemies, exposed wealth, or new merit from the just-paid payoff raises a bigger board); **never cut to a new line after a climax via a random passerby or a conjured quest**.
- **Outlining scale and rhythm (plot-led vs romance-led)**: default single chapter is about **2,500 words overall; use the platform defaults in SKILL.md (Royal Road ~2,200, Wattpad ~1,600, Amazon KU ~3,000, Ream/Substack ~2,500)**. Each arc is a round of several chapters with periodic small payoffs; before the paywall or midpoint, define the identity/stakes climax and work backward; **rotate stage, conflict, and breakout method across arcs' big climaxes; never chain identical stages**. **Plot-led / mystery**: tight arcs alternate with recovery and growth transitions; never schedule consecutive same-type face-slaps or case solves. **Romance-led**: romantic push-pull runs in parallel with career or social intrigue; in the first 3 chapters the leads share a scene or are directly linked; the old rival or ex leaves room for a later payoff; do not cram everything into the opening. Chapter titles are mostly short, punchy spoken hooks or contrast dialogue (roughly 2–7 words), not every one a tidy event summary.
- **Using benchmarks to arrange volumes and change maps**: with a primary benchmark (auto-injected by the task brief), keep 80% classic payoffs for the genre and change 20% new points or twists; reference `plot/pacing.md` loops, `plot/emotion-modules.md` cards, and the unbreakable linked arcs in `plot/README.md`; after confirming no conflict in ending, characters, or occasion, replace all material. Without a benchmark, arrange 2–4 big climaxes around event blocks. When changing the map, resolve old conflicts first and carry old grudges, acquaintances, or superiors; never reset old expectations to zero.

---

## Plain-Language Templates for Settings and Volume Outline

Authors open these files directly, so **write only the people and events in the story**, never process logs or jargon.

<!-- Read by name, do not rename: settings/genre-positioning.md "Basic Information", "Genre", "Target platform", "Author Decisions", "Benchmark Registry", "Genre Framework"; volume-outline headings carry a scope comment (`<!-- Whole volume -->` or an arc ID such as `<!-- L1-01 -->`); card fields "Chapter range", "What the reader wants", "How the arc moves"; subsection "Emotional Arc". -->

### settings/genre-positioning.md

```markdown template=genre-positioning
# Genre Positioning

## Basic Information
- Title: {direct selling point}
- Genre: {author's genre description}
- Genre pack: {main pack slug, without .md}
- Why this pack: {one sentence on what readers are chasing and how it pays off}
- Secondary genre pack: {optional independent subplot; delete line if none}
- Paragraph rhythm: {standard or relaxed, per prose and author request}
- Target platform: {Royal Road / Wattpad / Amazon KU / Ream / Substack}
- Core premise: {one-sentence selling point}
- Differentiators: {1-2 new highlights}
- Estimated word count: {X} words
- Target reader: {plot-led / romance-led} ({reader profile})

## Author Decisions
- {Chosen direction, preferences, red lines, and rejected options; for romance-led books spell out content guarantees (e.g. HEA, 1v1, no cheating, love-triangle outcome, no romance, secret marriage/secret baby, sweet-vs-angst ratio, trauma notes); for dual-lead or M/M romance mark dynamic roles and that both leads stay strong; default chapter word range (e.g. 2000-2800 words)}

## Core Setup
- One-sentence pitch: {protagonist + what they want + who stands in the way; full details in `settings/synopsis.md`}
- Protagonist: {name, tags, protagonist edge, bottom line and motivation; full dossier in `settings/characters/{Name}.md`}
- World skeleton: {era, core rules, system; full dossier in `settings/world/`}
- Core conflict: main tension is {}, biggest obstacle is {}

## Reader Expectations
- What readers are here for: {payoff / emotion / relationship / career}
- Protagonist's irreplaceable highlight: {where the protagonist decides and gets the result themselves}
- What cannot be taken away: {protagonist edge, core asset, selling-point bottom line}
- Expectations not yet paid off: {opening / this volume's core promise}

## What Gets Revealed or Used Later
- Number-one nemesis: {who}, earliest Volume {X}
- Final truth or origin: {one sentence}, earliest Volume {X}
- Protagonist-edge ceiling: {one sentence}, earliest Volume {X}
- How power / status / relationships climb step by step: {for progression, write N tiers and about W words per tier; for romance-led / urban / mystery, write the status, career, or relationship progression stages}

## Benchmark Registry
- Primary benchmark: {title; if none, write "none" and delete the table below}
- Benchmark list:

| Title | Genre | Usage strength | Purpose | Style borrowing |
|---|---|---|---|---|
| {Title} | {genre} | {primary/secondary/reference} | {why chosen or left out} | {same genre / structure only} |

## Genre Framework
- Key turning points: {at volume-outline time, fill this volume's first big payoff, mid-volume stakes turn, and volume-ending climax with chapter positions and events}
```

### settings/synopsis.md

```markdown template=synopsis
# Synopsis

## What the Protagonist Ultimately Wants
{one or two story sentences}

## The Main Obstacle
{who or what keeps standing in the way}

## Major Turning Points
1. {first major turn}
2. {second major turn}
3. {third major turn}

## Ending (current plan, optional)
{tentative ending direction; may be blank if undecided}
```

### settings/relationships.md

```markdown template=relationships
# Character Relationships

## Relationship Overview
| Character A | Character B | Relationship | Current status | Turning point |
|---|---|---|---|---|
| {name} | {name} | {family/romance/friendship/rivalry/mentor/alliance} | {current state} | Chapter {N}: {event} |

## Core Conflict Relationships
{2-3 core opposing or allied pairs}
```

### settings/characters/{Name}.md (protagonist card / supporting card)

```markdown template=protagonist-card
Name:
Gender:
Role: {one-sentence function}
Identity tags: {highly identifiable tags}
Personality & contrast: {2-3 keywords with contrast}
Core goal & motivation: {what they want + emotional driver}
Voice: {spoken-language traits and attitude}
```

```markdown template=supporting-card
Name:
Gender:
Role function: {antagonist/ally/mentor/foil}
Relationship to protagonist:
Distinctive tags & voice: {1-2 lines that make them memorable}
Exit plan: {when and how they exit; may be blank for a long-running cast member}
```

### outline/outline.md

```markdown template=outline
# Outline

## Book Overview
- Word target: about {X} words, planned {N} volumes; main line: {one or two sentences}

## Volume Table
| Volume | Title | Word range | Core event & payoff | Start state → End state |
|---|---|---|---|---|
| 1 | {title} | {A}-{B} words | {core event and payoff for this volume} | {start} → {end} |
```

### outline/volume-001.md

```markdown template=volume-outline
# {Volume Title} — Volume Outline

## Core Information <!-- Whole volume -->
- Chapter range: Chapters {X}-{Y} | Word target: {W} words | Volume role: {opening / development / climax / resolution}

## What Readers Are Waiting For in This Volume <!-- Whole volume -->
- Reader expectation: {this volume's core payoff / emotion}
- Main line this volume pushes: {1 core climax line}; side gains: {other benefits}
- Revealed or used this volume: {only one big thing at a time; write "none" if none}
- Not yet revealed or used this volume: {nemesis, truth, or ceiling held back}

## This Volume's Storylines <!-- Whole volume -->
| Line | Type | Driver | Where it merges into the main line | Range in this volume |
|---|---|---|---|---|
| {short name} | {main / resource / identity / relationship / hidden} | {who wants what} | Chapter {N}: {event} | Chapters {A}-{B} |

## Volume Rules <!-- Whole volume -->
{general constraints for this volume, numbered}

## Core Conflict <!-- Whole volume -->
{one sentence}

## This Volume's Arcs <!-- Whole volume -->

### Arc 1: {one line} <!-- L1-01 -->
- Chapter range: Chapters {A}-{B}
- What the reader wants: {gap → trigger → protagonist acts → visible payoff}
- How the arc moves: {predicament/obstacle → opponent counter → unexpected breakout and cost → payoff and next-arc hook; mark chapter numbers}
- How it leads into the next arc: {state "carry an old hook into the new line" or "payoff aftershock invites new trouble" and how; never cut after a climax via a random passerby or conjured quest}
- What the protagonist wants and the core obstacle: {goal + who blocks}
- How it pays off and who gets the benefit: {concrete gains go to the protagonist}
- Not yet revealed or used in this arc: {held-back trump card or "see Volume Rules item N"}

## Emotional Arc <!-- Whole volume -->
> List only key turning-point and climax chapters; no need to fill every chapter in a long volume.
| Chapter | Emotion | Trigger event |
|---|---|---|
| Chapter {N} | {payoff / tension / heartbreak / sweet / hype} | {event and pacing rhythm} |

## This Volume's Foreshadowing <!-- Whole volume -->
| ID | Foreshadowing | Planted chapter | Planned payoff chapter |
|---|---|---|---|
| F001 | {one sentence} | Chapter {N} | Chapter {N} |
```
