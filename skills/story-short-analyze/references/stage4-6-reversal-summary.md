# Stages 4–6: Reversal and Writing Techniques, Characters and Opening/Ending, Structure, Submission, and Evaluation

Read this file at Stages 4–6. Methods and quick reference come first, output templates after; after each stage self-check against [output-contract.md](output-contract.md) "Quality checklist".

## Methods

### Stage 4: Reversal / comeuppance + measured voice and writing techniques

- **Reversal and comeuppance**: first write the main reversal / comeuppance design, then any pre-twists (if none, write only the single line "Pre-Twist: None"). With no reversal: for a comeuppance story fill the "Comeuppance Design" table; for a non-comeuppance story state the progression mode. With a reversal: list setup clues, misdirection, reveal scene, and position share; `reversal_type` takes the layer with the biggest effect on the ending.
- **Writing techniques (write to `writing-techniques.md`)**:
  1. **Quantitative voice metrics table (`[BLOCK]`)**: run `node scripts/measure-short-metrics.js --markdown` to get the measured skeleton and fill in "First conflict location / section-end hook rate / ending type"; **never invent numbers by eye**.
  2. **3 source voice slices (`[BLOCK]`)**: copy 3 consecutive excerpts of 80–150 words each from the source verbatim — ① opening hook, ② dialogue clash or antagonist pressure (for sweet romance use interaction tension), ③ climax face-slap or reckoning (for sweet romance use high-sweetness delivery); give each slice one rhythm note.
  3. **Core techniques breakdown (>=5 items)**: cover POV and voice, dialogue clash and power flip, web-serial paragraph and punctuation rhythm, information-gap pressure, bystander amplification and antagonist infighting, time cuts, special mechanics; for mystery only, also break down fair clues and open endings.
  4. **Memorable lines and standout dialogue (3–6 items, `[WARN]`)**: pick the lines with the strongest emotional hit or shareability (tagged `Opening Hook` / `Argument Pushback` / `Climax Payoff` / `Heart-Hit Line`), state why they catch readers, and how to adapt them with source names removed (never copy source lines).
  5. **Core scene information progression (1–3 scenes, `[WARN]`)**: pick only the 1–3 most critical scenes; break down the order as "signal/anomaly → misread or first reaction → pressure/block → reveal and second reaction"; never list every section.

### Stage 5: Characters and opening/ending echo

- **Character extraction**: extract named characters (>=2 characters with actions or dialogue) or characters appearing in >=2 sections with a function. Tag two-dimensional roles, function labels, and persona contrast / hate-or-likability hooks. A **contrast character** (counted in `character_archetypes`) must show behavioral contrast among identity, presentation, and true hidden card. For detailed motivation chains, three-layer contrast, or a romance line, read [analysis-characters.md](analysis-characters.md).
- **Opening hook and opening**: recognize opening patterns — opening line hook, first-section hook, blurb-extracted hook (a platform blurb carries a hook and Section 1 continues it), and an ultra-short first section (<=300 words acting as opening hook); check the opening engine, four elements, and **direct continuation** (never restate the hook in summary).
- **Ending reckoning and opening-ending echo**: check endings by subgenre — face-slap/revenge/underdog stories look for real cost; regret stories look for late collapse or an antagonist extra; family drama allows restrained afterglow; partial/unfinished works go under `Open Ending` with a note "partial/unfinished"; check **opening-ending echo** and avoid **news-report / verdict-sheet endings**.
- **Pitfalls and weaknesses**: `not in source` with support passes.

### Stage 6: Structure pattern, submission layer, weakness detection, and overall evaluation

Use the three quick tables below to complete main structure, submission layer, source weaknesses, five-dimensional evaluation, and reusable structures; **also add the top 1–3 worst weaknesses from "Source Weaknesses" to `writing-techniques.md` "Pitfalls"** (avoid contradiction), and write `structure_counts` and `voice_metrics` once into `_meta.json`.

## Quick judgment reference

### 1. Common short-story structure patterns (main structure comparison)

| Pattern | Functional chain | Valid evidence |
|---|---|---|
| Hook in — cliffhanger builds pressure — chained face-slaps and reckoning | Opening hook throws stakes → Sections 1–3 pressure → cliffhanger signals reveal → chained counterattack and reckoning from 40% | Pressure, counterattack, and real consequence correspond one-to-one |
| Public scene — hidden card revealed — public defection and judgment | Humiliated at a dinner/shareholder meeting → produces hard evidence or crushing identity → onlookers defect and antagonist breaks down | Forms of address and power flip on the spot |
| Overheard truth — resignation and exit — regret chase | Sacrifice trampled → overhears truth and gives up → cuts support and leaves → wrongdoer frantically searches and is refused | Resignation decisive, regret contrast strong |
| Rebirth hand-off — contrarian path — antagonist self-destructs | Past death shown fully → wakes and hands the bad match/trap to antagonist → watches them self-destruct | First present-life move already contrary |
| Hook online — high-concept contrast — snark/reversal closure | Opening hook demonstrates commentary/system/inner voice/anti-trope persona → play escalates per section → reversal or sweet payoff ending | Setting generates fresh contrast repeatedly, never falls into routine |
| Wrongdoing accumulates — evidence secretly gathered — accounting-style reckoning/afterglow | Kin/romance double standards exploit → quietly keeps evidence → flips the table around 50%–55% and settles accounts + afterglow or infighting | Amounts and objects precise, boundaries clear |
| Anomalous rule — transgression consequence — reversal or open ending (mystery) | Establishes rule/unlikely detail → layered verification digs to bottom → physical evidence retroactively explains or leaves open | Old facts remain true under new explanation |
| Forced proximity — exceptional feeding — high-sweetness confirmation (sweet romance / LGBTQ+ romance) | Forced together → sharp tongue, soft heart, temperature contrast → point-of-view mismatch exposed → HE sweetness | Sweet beats advance frequently; hurt cause can be redeemed |
| Death absence — observation/diary reversal — late collapse | Pressure to 50% death/exit → belongings/diary/surveillance reveal truth → the living collapse silently | Irreversible "too late" pressure maxed |

### 2. Submission layer and cross-platform traits

| Platform type | Title and hook norms | Layout, dialogue, and ending traits |
|---|---|---|
| Serial platform (Royal Road / Ream) | Story hook or high-concept title; opening hook in first section; strong cliffhanger at optional paywall point | Numbered sections, short punchy paragraphs, visible progression, antagonist real cost |
| Subscription serial / newsletter (Substack / Ream) | Clear premise title; opening hook can be first-section content | `### 1.` sections, conversational voice, strong section-end hooks; optional paywall only if serialized |
| Amazon Kindle Short Reads / commercial e-short | Hook or contrast concept title; concise blurb, opening hook in first section | Numbered sections, balanced narration and dialogue, clean reckoning or read-through satisfaction |
| Magazine / literary anthology | Imagistic or voice-driven title; quiet or sharp opening; no paywall | `### 1.` or scene sections, controlled prose, restrained afterglow or ambiguous ending |
| Wattpad / social short fiction | High-concept or trope title; first lines deliver conflict | Short paragraphs, dense dialogue, comment-bait beats, explicit payoff |

> Title/blurb patterns: payoff counterattack, suspense cliffhanger, regret/comeuppance, high-concept idea; check title, blurb promise, and body against each other (write "not provided in source" if missing).

### 3. Pacing anomaly detection and weakness quick reference (used for "Source Weaknesses"; every item must cite location and source line)

| Anomaly / weakness | Signal and check point |
|---|---|
| Hook promise not delivered | Opening hook promises a public counterattack / payback, but the body has no on-page counterattack and only summarizes "he later went bankrupt" |
| Restating the hook afterward | After the hook the text does not continue the scene action but repeats character background and synopsis |
| Slow start / pure flashback in first 3 sections | Long scenic biography at the start, or Sections 1–3 are continuous flashback delaying entry |
| Spinning wheels / pacing collapse | Multiple sections repeat "favoritism → endurance → outburst" with no change in stakes, information, relationship, or understanding |
| Reported speech replaces dialogue | Core confrontations summarized as "he said… she said…" instead of staged dialogue (normal short stories <20% dialogue; snark/mystery monologue excepted) |
| Wall of text / bookish tone | Many >90-word walls, official/prose-essay tone, or frequent em dashes in narration (short fiction rarely uses narration em dashes) |
| Late payoffs / weak cliffhangers | Face-slap stories with no hidden-card counter by 70%–80%, flat cliffhanger around 40% (except regret/comeuppance stories building pressure to 50%–55%) |
| Out-of-nowhere hidden card / bleeding-heart reckoning | Huge identity appears mid-late with no setup, or severe wrongdoing forgiven, forced chicken-soup elevation, forced genre switch at the end |
| Three-layer disconnect / pure venting without compensation | Conflict goal, struck identity, and protagonist reward each go their own way, or only face-slaps without a better same-dimension landing (except regret stories / mystery) |
| News-report ending / fake echo | Ending relays reckoning as news report or court verdict, or drops an object never planted at the opening to fake an echo |
| Cross-section name/surname/rule drift | Earlier and later surnames conflict, amounts/forms of address contradict, rule changed on the spot, or a hook forgotten |

---

## Output templates

## Reversal Analysis and Writing Techniques

<!-- output to: breakdown-report.md (Reversal Analysis section) + writing-techniques.md (standalone: Quantitative Voice Metrics + Source Voice Slices + Core Techniques) -->

### A. Reversal Analysis

#### Main Twist (when a reversal exists; place first)

**Reversal type**: {Perspective / Identity / Motive / Timeline / Information / Cognitive Reversal} (for multiple reversals list the causal chain in order)
- Setup clues: {source clues and locations} | Misdirection: {points where} | Truth revealed: {concrete scene} | Timing and effect: at {X}%, brief verdict on surprise, fairness, and impact

#### Comeuppance Design (no reversal or comeuppance story; non-comeuppance stories state the progression mode)

| Stage | Antagonist wrongdoing | Consequence | Satisfaction source |
|---|---|---|---|
| {Stage} | {specific wrongdoing} | {real cost} | {taste of their own medicine / antagonist infighting, etc.} |

#### Pre-Twist Check

When pre-twists exist, list them (Pre-Twist | Who was fooled | When exposed | How exposed | Effect on main reversal); with none write the single line: `Pre-Twist: None`.

### B. Writing Techniques

<!-- everything below goes to writing-techniques.md; the first two sections are downstream benchmark-recall required [BLOCK] -->

#### Quantitative Voice Metrics

(Run `node scripts/measure-short-metrics.js --markdown` first for measured values, then fill first conflict location, section-end hook rate, and ending type)

| Metric | Measured value | Note |
|---|---|---|
| Total words | {X} words | {Opening hook location and words} |
| Sections and length | {N} sections (Section 1 {X1} words / later average {X2} words) | {Section 1 length / marker style} |
| Median paragraph length | {X} words (<=18-word share {Y}%, >60-word share {Z}%, max {M} words) | Vertical short-paragraph feel |
| Single-sentence paragraph rate | {X}% | {P} paragraphs total |
| Dialogue share | {X}% (<=10-word short dialogue {S}%, quotes: {style}) | {plain quoted dialogue or bracketed system/comments if present} |
| Narrative POV | {First person (“I”) / Third person} | {voice / snark traits} |
| First conflict location | {semantic position such as opening line or early Section 1} (first dialogue at word {Y}) | Punctuation: `!+?` {E}/1,000 words, narration `—` {D} instances |
| Non-final section-end hook rate | {X}% ({M}/{N-1} sections end on a hard hook) | {optional paywall location} |
| Ending type | {Clean Reckoning / Regret and Groveling / HE Payoff / Chilling Open Ending / Restrained Afterglow / Open Ending} | {real cost or opening-ending echo} |

#### Source Voice Slices (3 slices × 80–150 words, copied verbatim)

> For downstream calibration of paragraph breaks, sentence length, colloquial feel, and dialogue rhythm; never reuse names, specific objects, or plot beats.

**Slice 1 | Opening Hook** (location: {opening hook / start of Section 1}, ~{X} words)
> {80–150 words of verbatim source text}
- Rhythm note: {one sentence on opening stakes, paragraph length, and entry technique}

**Slice 2 | Dialogue Clash or Antagonist Pressure (sweet romance: interaction tension)** (location: {Section N}, ~{X} words)
> {80–150 words of verbatim source text}
- Rhythm note: {one sentence on dialogue density, rhetoric, or short-line counterattack}

**Slice 3 | Climax Face-Slap or Clean Reckoning (sweet romance: high-sweetness delivery)** (location: {Section N}, ~{X} words)
> {80–150 words of verbatim source text}
- Rhythm note: {one sentence on the reveal, bystander reaction, or reckoning/echo ending}

#### Core Techniques Breakdown

| Dimension | Location | Practical method and borrowable writing (with applicable scene and effect) |
|---|---|---|
| POV and narrative voice | {Section N} | {scene: colloquial snark / subjective judgment / spoiler hook → writing and effect} |
| Dialogue clash and power flip | {Section N} | {scene: direct pressure / moral blackmail / one line that ends it → writing and effect} |
| Vertical paragraph and punctuation rhythm | {Section N} | {scene: single-sentence paragraph / sensory detail / punctuation tension → writing and effect} |
| Information gap and pressure escalation | {Section N} | {scene: hidden card / layered humiliation / countdown → writing and effect} |
| Bystanders and emotional amplification | {Section N} | {scene: public witness / antagonist infighting → writing and effect} |
| {Time cuts / commentary system / suspense open ending (as needed)} | {Section N} | {specific method, applicable scene, and effect} |

**Technique total**: {N} items | Core Techniques Top 3: {1/2/3}

#### Memorable Lines and Standout Dialogue

(Pick 3–6 source lines with the strongest emotional hit or shareability; scene tags limited to `Opening Hook` / `Argument Pushback` / `Climax Payoff` / `Heart-Hit Line`; never copy lines)

| Where to use | Source line (location) | Why it catches readers | How to adapt (never copy) |
|---|---|---|---|
| {Opening Hook / Argument Pushback / Climax Payoff / Heart-Hit Line} | "{source line}" (Section N) | {contrast humor / one-line closer / public embarrassment, etc.} | {adapted pattern with proper names removed} |

#### Core Scene Information Progression

(Pick only the 1–3 most critical scenes; never list every section; ordinary or light transition sections stay out)

| Scene (chapter/section) | Signal / anomaly | Misread or first reaction | Pressure / block | Reveal and second reaction |
|---|---|---|---|---|
| {Section N · scene name} | {opening irregularity or opening} | {dismissal or initial misread / probe} | {counter, block, or raised stakes} | {reveal + attitude flip and material/emotional landing} |

#### Pitfalls (Do Not Imitate)

- {Stage 4 first notes voice and pacing landmines; Stage 6 adds the top 1–3 pitfalls from "Source Weaknesses"; write "None" if none}

---

## Characters and Opening/Ending

<!-- output to: breakdown-report.md (Character Analysis + Opening Analysis + Ending Analysis + Hook Payoff Check) -->

### A. Character Analysis

**Character overview**: {N} named characters

| Character | Role and function | Persona tag and hate/likability hook | Arc / hidden identity and bottom line | Signature line |
|---|---|---|---|---|
| {Name} | {protagonist / supporting · active / passive / changing + function tag} | {contrast and trigger point} | {public/hidden identity, core motivation and bottom-line change} | "{source line}" |

**Character Relationships**:

| Relationship pair | Public/hidden relationship and who knows | Evolution trail | Contribution to payoff/romance line |
|---|---|---|---|
| A ↔ B | {surface vs. true relationship + faction + who knows / who is kept in the dark} | {Section N: state A → Section M: state B} | {function} |

### B. Opening Analysis

**Opening hook / first 3 sentences verbatim**: {source quote}

| Dimension | Analysis |
|---|---|
| Opening hook form and opening pattern | {opening line / first-section embedded / blurb-extracted / ultra-short first section + reverse-order outcome / dialogue bomb / anomaly detail / rebirth contrarian / high-concept snark} |
| First conflict and first dialogue | {opening line / early Section 1} enters core conflict; first dialogue at word {Y}; pure scenic warm-up at start {yes / no} |
| Opening stakes and handoff | {quantified plight and later-card hint; direct continuation from Section 1 or reverse-order fill; whether it repeats or breaks the hook promise} |
| Narrative voice and emotional grip | {voice traits and the most gripping opening line} |

### C. Ending Analysis

**Last paragraph**: {source quote or summary}

| Dimension | Analysis |
|---|---|
| Ending type | {Clean Reckoning / Regret and Groveling / HE Payoff / Chilling Open Ending / Restrained Afterglow / Open Ending} |
| Cost and payoff landing | {whether antagonist's real fate or late collapse is fully written; whether protagonist's same-dimension higher compensation (better partner/backing/new identity) or high-position boundary lands} |
| Opening-ending object/line echo | {whether an opening object, number, or harsh line returns for an opening-ending reversal; "none" if none} |
| Shareability and closure completeness | {screenshot lines / contrast images; whether all hooks are paid off} |

### D. Hook Payoff Check

| Hook | Planted location | Type | Payoff location | How paid off |
|---|---|---|---|---|
| {description} | {Section N} | {type} | {Section M / open / missed} | {delivery method} |

---

## Five-Dimensional Evaluation

<!-- output to: breakdown-report.md (Overall Evaluation) + _meta.json (structure_counts and voice_metrics) -->

**One-line verdict**: {specific viral mechanism, not vague praise}

### Five-Dimensional Evaluation

| Dimension | Observations, strengths, and weaknesses |
|---|---|
| Opening hook and entry | {whether the hook grabs, first-conflict location, and promise delivery} |
| Paywall tension (serial only) | {whether the optional ~40% cliffhanger hooks and connects after the break; "not applicable" for non-serial} |
| Emotional payoff and progression | {whether emotion is direct, curve reversals and subgenre pacing (40% face-slap / 50%–55% concentrated burst / comic snark)} |
| Antagonist pressure and ending reckoning | {layered pressure, counterattack cost, or opening-ending echo; for sweet romance/snark replace with "relationship tension and sweetness/laugh delivery"} |
| Web-serial feel and dialogue rhythm | {median paragraph length, single-sentence paragraphs, dialogue share (honoring platform differences), and colloquial feel} |

### Main Structure

```markdown
Actual functional beats: {record the actual five short-story beats}
Closest pattern: {compare against "Common short-story structure patterns" above}
Opening stakes and paywall evidence: {location and technique}
Mid-to-late counterattack and ending evidence: {location and real cost/afterglow/echo}
Source deviations and effect: {what was added, removed, or reordered; stronger or weaker, with evidence}
```

### Submission Layer

```markdown
Opening hook: {first line / first-section, four elements, where it stops, blurb match, and body delivery check}
Optional paywall breakpoint: {cite the emotional line and hook conclusion above; "none" for non-serial}
Title and blurb: {length norms, four patterns, match with body selling point; "not provided in source" if absent}
Platform style: {source platform and layout/dialogue/ending facts; Unknown if unknown}
```

### Source Weaknesses

{List evidence-backed weaknesses and locations against "Pacing anomaly detection and weakness quick reference" above; if none write "No obvious weaknesses"}

### Reusable Structures

1. **{Technique name}**: {method (with how goal—identity—compensation interlock)} — Applicable subgenre: {…} — Failure condition: {when the transplanted causality breaks} — Do not copy: {character identities, objects, lines, or beat order; prefer shifting the whole identity domain and reconfiguring goal and compensation together}

> After Stage 6 writes, immediately record `structure_counts` and measured `voice_metrics` in `_meta.json`; append `6` to `stages_completed[]` only after passing the three acceptance checks in [output-contract.md](output-contract.md).
