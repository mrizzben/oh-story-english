# Structural Migration (Long Form)

Turn `deconstructions/{Book}/` into `novels/{Book}/` (the book directory must have the same name as the deconstruction directory; the prose-write guard relies on that to allow writes). External benchmark, target platform, and author notes come from `{book dir}/.story/work/import-record.md`; `tracking/` waits for Phase 4 script initialization, and chapter outlines are reverse-engineered in batches afterward.

## Migration steps

1. **Build the skeleton**: under `novels/{Book}/` create `settings/world/`, `settings/characters/`, `settings/factions/`, `outline/`, `manuscript/`, `research/`; create `benchmarks/` only when an external benchmark is bound (do not create an empty `tracking/` directory early, or `tracking_commit.js init` will mistake it for legacy tracking and archive it).
2. **Normalize the manuscript**: split by `Chapter X`, `Part X`, `1. Title`, and save as UTF-8 `manuscript/chapter-{3-digit}.md` or `manuscript/chapter-{3-digit}-{title}.md` (use `untitled` when there is no title), without changing plot wording; **strip clearly identifiable author-note and download-ad blocks** (`Author's note:`, `A/N:`, `PS: vote/bookmark`, and similar) at chapter starts or ends, and normalize `<br>` to a single newline `\n`; if the source has obvious homophone or look-alike typos in names, do not edit the source: record the correct spelling in `Author's fixed decisions` and `long_term_constraints` so continuation does not repeat it. A final fragment (Chapter N+1, when the author decided to continue from it) is staged at `.story/work/chapter-{3-digit}/draft.md`; complete it in `/story-long-write` after Phase 4.
3. **Migrate characters**: migrate `deconstructions/{Book}/characters/{Name}.md` into `settings/characters/{Name}.md` using the template below; for single-scene functional characters fill only items marked "functional characters fill this in too".
4. **Migrate relationships**: merge same-pair entries from `characters/relationships.md` into `settings/relationships.md`; **any relationship whose surface differs from the truth must go under "Surface and truth"** to prevent continuation spoilers.
5. **World and factions**: sync `settings/world/*.md` from `deconstructions/{Book}/settings/` (must include `background.md`) and `settings/factions/*.md`; convert flat legacy settings into readable content with source labels, never write back to deconstructions. Write `settings/synopsis.md` from the source or deconstruction summary (one-paragraph synopsis; `[to be filled]` when missing).
6. **Genre positioning**: generate `settings/genre-positioning.md` from `breakdown-report.md`, `plot/emotion-modules.md`, and `plot/pacing.md` (write into "Author's fixed decisions", must include `Book title` and `## Benchmark registry`), **never** put `{Book}` in `benchmarks/`.
7. **External benchmark (only when external `{Benchmark Book}` is bound)**: replace the benchmark registry and sync `benchmarks/{Benchmark Book}/` per "External benchmark integration" at the end; when unbound keep `- Main benchmark: None`.
8. **Book voice**: when `settings/style.md` is absent and `deconstructions/{Book}/style.md` exists, ask the author whether to save it as this book's style; if yes copy it with first line `> Source: imported from this book's written chapters (deconstructions/{Book}/style.md)`, and never put it in `benchmarks/`.
9. **Outline and volume outlines (author confirmation point)**: use source volume boundaries directly; when there are none, propose candidate volume splits from new map/factions/time jumps/completed phases, **wait for the author to confirm**, then write `outline/outline.md` and `outline/volume-001.md` (merging in `plot/scattered-plot.md`), and write back to the import record. Every volume must pass `node {story-import skill root}/scripts/outline_view.js --check --strict {book dir}/outline/volume-001.md`.
10. **Hand off chapter outlines**: after the end checklist passes, tick "Structural migration", then reverse-engineer chapter outlines in batches per [outline-reverse.md](outline-reverse.md).

> When the deconstruction lacks `plot/pacing.md` or `plot/emotion-modules.md`, write "Unknown / to enhance" for that item and migrate as usual.

---

## Character and relationship templates

### Character card (`settings/characters/{Name}.md`)

Align with the long-form writing lightweight plain-language card (historical appearances stay in `deconstructions/`; do not repeat big tables); mark missing evidence `[to be filled]`, and quote a catchphrase only when it recurs in the source:

```markdown
Name: {Name} (Aliases: {aliases and basis; write "None" if none})
Gender:
Role: {Protagonist/Antagonist/Core supporting/Functional; one-line function} (functional characters fill this in too)
Identity tags: {identity and core abilities/resources through Chapter N} (functional characters fill this in too)
Relationship to protagonist: {write "Self" for the protagonist} (functional characters fill this in too)
Personality and contrast: {2-3 keywords with contrast}
Core goal and motivation: {current goal + emotional drive}
Speaking style: {spoken traits/catchphrase; write "No fixed catchphrase" if none} (functional characters fill this in too)
Exit: {if exited, write chapter and how; if not exited, write [to be filled]}
Arc points: {2-4 sentences of the core arc through Chapter N}
```

### Relationship conversion (`settings/relationships.md`)

Merge the same pair into one row (write differing directions into current status); types are Family / Romance / Friendship / Rivalry / Mentor / Master-servant / Interest; mark evidence level C with "(hearsay only)" after current status; when surface and truth match, write "None" under "Surface and truth".

```markdown
# Character Relationships

## Relationship overview
| Character A | Character B | Relationship type | Current status | Turning points |
|---|---|---|---|---|
| {name} | {name} | {Family / Romance / Friendship / Rivalry / Mentor / Master-servant / Interest} | {current state} | Chapter {N}: {event -> turn} |

## Surface and truth
| Character A | Character B | Surface relationship | True relationship | Does the reader know through Chapter N? |
|---|---|---|---|---|
| {name} | {name} | {what others see} | {what is true} | {Knows / Partially knows / Does not know} |

## Core conflict relationships
{2-3 core opposition/alliance relationships that drive the main plot}
```

---

## Outline and volume outline templates

### Book outline (`outline/outline.md`)

Without volume boundaries, do not mechanically split every 20-40 chapters; prefer `plot/storylines.md` phases, setting/faction shifts, or big time jumps; missing evidence writes `[to be filled]`:

```markdown
# Outline

## Book overview
- Written: Chapters 1-{N}, about {Y} words; {Complete | Ongoing}; Main storyline: {reverse-engineer from storylines; write [to be filled] if missing}

## Volume table
| Volume | Title | Word range | Core events and payoffs | Start state -> End state |
|---|---|---|---|---|
| 1 | {Title} | about {W} words, {Y} chapters | {one sentence; write only with evidence, otherwise [to be filled]} | {start} -> {end} |
```

#### Target format template (`outline/volume-001.md`)

Align with the long-form writing lightweight volume outline; only each story-arc card title ends with a unit comment `<!-- L1-01 -->` (number as `L{volume}-{two-digit order}`), and the chapter ranges of all cards in the volume join end-to-end covering every written chapter in the volume (a partial book stops at Chapter N); missing evidence writes `[to be filled]`.

<!-- Machine-read fields: story-arc unit id comment at the end of the arc title, Chapter range, What readers want from this arc, How this arc plays out (read by outline planning and prompt assembly) -->
```markdown
# {Volume title} Volume outline

## Core info
- Chapter range: Chapters {A}-{B} | Word target: {W} words | Volume role: {Opening / Development / Climax / Resolution}

## What readers are waiting for in this volume (reverse-engineered)
- Reader expectations: {reverse-engineer from this volume's plot; write [to be filled] if missing}
- Main line this volume: {1 core climax line}; Side payoffs: {other gains; write [to be filled] if missing}
- Revealed or used this volume: {key truths or trump cards revealed or used; write [to be filled] if missing}
- Must not reveal or use yet: {suspense or limits still held back; write [to be filled] if missing}

## This volume's storylines
| Line | Type | Driver | Rejoins main plot at | Volume span |
|---|---|---|---|---|
| {short name} | {Main plot / Resource / Identity / Relationship / Hidden line} | {who wants what} | Chapter {N}: {event} | Chapters {A}-{B} |

## Volume rules
{non-negotiable rules inferred from the written prose; write "None" if none}

## Core conflict
{one sentence: the problem or goal this volume must resolve}

## Volume plot (reverse-engineered)

### Story arc 1: {one line} <!-- L1-01 -->
- Chapter range: Chapters {A}-{B}
- What readers want from this arc: {summarized from `plot/emotion-modules.md`: gap -> trigger -> protagonist acts -> visible payoff; write [to be filled] if missing}
- How this arc plays out: {pressure -> escalation -> protagonist acts -> payoff and onlookers -> next-arc hook, with chapter numbers}
- Protagonist goal and core obstacle: {goal + obstacle}
- How it pays off and who benefits: {concrete gain to the protagonist}
- Must not reveal or use yet in this arc: {cards still held back, or [to be filled]}
- How it leads to the next arc: {push into the next arc; final card writes the suspense left behind}

## Emotion arc
> List only key turning chapters and climaxes; no need to fill every chapter of a long volume.
| Chapter | Emotion | Trigger event |
|---|---|---|
| Chapter {N} | {payoff / tense / angst / sweet / hype} | {event and pacing} |

## Volume foreshadowing
| ID | Foreshadowing | Planted in | Planned payoff |
|---|---|---|---|
| F001 | {one line} | Chapter {N} | Chapter {N} |
```

---

## Genre positioning template (`settings/genre-positioning.md`)

During import, read the source or chapter-grounded deconstruction report, and choose a pack by main conflict, reader expectations, and written turns. Look up official pack names in the long-form continuation skill's genre pack list; when evidence is insufficient write `[to be filled]` and pick after reading prose during continuation. Basic info and selling point come from `breakdown-report.md` "Basics", "Core findings", "What readers follow", and "Foreshadowing and conflict"; emotion and pacing come from `plot/emotion-modules.md` and `plot/pacing.md`. **Whether or not an external benchmark is bound, always keep `## Benchmark registry` (write `- Main benchmark: None` when unbound)** so continuation never mistakes other books in `deconstructions/` for benchmarks.

<!-- Machine-read fields: basics, target platform, benchmark registry, genre framework (read by writing and benchmark recall) -->
```markdown
# Genre positioning

## Basics
- Book title: {Book}
- Genre: {natural-language description of this book's genre}
- Genre pack: {one long-form genre pack name chosen after reading the source; write [to be filled] if undecided}
- Secondary genre pack: {fill only when a subplot carries independent reader expectations; one official pack name}
- Target platform: {target platform if set; otherwise take "Target platform" from `breakdown-report.md` "Basics"; else write [to be filled]}
- Core hook: {one-sentence selling point}
- Differentiators: {1-2 fresh angles}

## Author's fixed decisions
- {preferences, red lines, and fragment decision from the import record's "Author notes"; write "None" if none}

## Core setting
- One-line synopsis: {protagonist + goal + obstacle; write [to be filled] if missing} | Protagonist: {name, tags, edge, bottom line; see `settings/characters/`}
- World and core conflict: {era/core rules, see `settings/world/`; main conflict and biggest obstacle}

## Reader expectations and open space
- What readers came for: {payoff/emotion/relationship/career}; Protagonist highlight and bottom-line assets: {write [to be filled] if missing}
- Unpaid expectations: {promises still open through Chapter N; write [to be filled] if missing}
- Held back for later: {nemesis/truth/edge ceiling/power tiers; write [to be filled] if missing}

## What hooks readers
- Surface selling point / deeper payoff / long-range hook: {first-glance selling point} | {continuous emotional drive} | {book-wide mystery}

## Reader needs and pacing reference
> Organized from this book's deconstruction emotion and pacing analysis; for this book only, not a benchmark registration.

| Reader need | Emotional gap -> delivery | Deconstruction entry | Key escalation and payoff pacing |
|---|---|---|---|
| {security/superiority/anticipation/emotional reward/cognitive reversal/companionship} | {missing -> how delivered} | {EM-001 etc.} / {RH/TR id} | {information flow; setup -> payoff -> cool-down} |

## Benchmark registry
- Main benchmark: None

## Genre framework
- Key turning points: {list}
```

---

## External benchmark integration (optional, only when external `{Benchmark Book}` is bound)

Never copy `deconstructions/{Book}/` into `benchmarks/`, and never register `{Book}` as a benchmark.

1. **Register the benchmark**: the main session compares the main conflict, reader expectations, and tone of this book and the benchmark. When they align, write "same genre" in that book's row; otherwise write "structure only". Replace `## Benchmark registry` in `settings/genre-positioning.md` with:

```markdown
## Benchmark registry
- Main benchmark: {Benchmark Book}
- Benchmark list:

| Book | Genre | Reference strength | Use | Style borrowing |
|---|---|---|---|---|
| {Benchmark Book} | {genre} | Main | {what can be borrowed} | {same genre / structure only, pick one} |
```

2. **Sync materials**: copy `plot/pacing.md`, `plot/emotion-modules.md`, `plot/*.md`, `chapters/*.md`, `characters/*.md`, `settings/`, `breakdown-report.md`, and `style.md` from `deconstructions/{Benchmark Book}/` to `{book dir}/benchmarks/{Benchmark Book}/`: `plot/emotion-modules.md` and `plot/pacing.md` are authoritative; if either is missing do not build an incomplete directory (suggest `/story-long-analyze` fill it); if `style.md` is missing suggest rerunning analysis.

---

## Quality checklist

- [ ] Manuscript count = source chapter count (author notes/ads/`<br>` cleaned); core character cards complete; surface/truth differences recorded under "Surface and truth"
- [ ] `outline/outline.md` and every `outline/volume-XXX.md` cover all written chapters and `outline_view.js --check --strict` reports zero
- [ ] `settings/genre-positioning.md` contains `Book title` and `## Benchmark registry`; `deconstructions/{Book}/` not copied into `benchmarks/`
