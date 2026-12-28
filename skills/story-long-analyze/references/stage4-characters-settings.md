# Stage 4: Characters, Settings, and Relationships

Read this file and [synthesis-inputs.md](synthesis-inputs.md) at Stage 4 (inputs, evidence levels, stage marking, fact fidelity).

## Normalization and file rules

Normalize characters from `digest --part chapters --fields Involved,State changes` and batch `Relationship Changes`, and create profiles alongside Stage 3 plot units (merge cross-chapter identities and aliases here). Grade by function rather than screen time (when unsure, use the lower grade):

| Role | Criteria | Profile depth |
|---|---|---|
| Protagonist | Drives the main line and spans the book | Full profile + growth arc + motivation chain |
| Antagonist | Opposes the protagonist and drives core conflict (may be absent) | Full profile + motivation chain |
| Core supporting cast | Drives an important side line, or repeatedly interacts directly / is a key mentor | Full profile + relationships |
| Functional character | Provides information, items, or a one-time interaction | Simplified profile: function + first appearance chapter |
| No profile | One-off silent passersby, group labels, and generic references | Skip |

- **One person, one entity, with aliases**: do not merge different people; when unsure keep separate. Merge only the real name with nicknames or titled roles that have explicit evidence of same identity (main entry uses the first formal name; aliases note evidence).
- **Protagonist edge**: merge interrelated abilities into one entry; separate independent sources. State acquisition, mechanism, and evolution history (or note none).
- **Relationships**: derive only from extracted plot points and `Relationship Changes`, never reread the source. Mark **hidden alignments, mortal enemies, interest bindings, and who knows vs. is kept in the dark**. Record directed relationships separately (A protects B ≠ B depends on A), and when the same pair changes state, record **one row per time stage** (the chart script draws the evolution; the last row is the latest state). Without direct interaction and relying only on a third-party judgment, mark `B`/`C`; if protagonist/core supporting relationships are <3 check for gaps, >10 check duplicates; never pad the list.

## Output templates

Split files by topic to align with import and long-form writing; verify hard facts against batch evidence and write "not stated in the source" when absent:

- `characters/{Name}.md`: open with the standard key-value table `| Item | Content |` with 5 rows (`Role`, `Faction`, `Public / hidden identity`, `Character contrast` — clearly state the outer/inner contrast and what it does in the story, e.g. drives plot / comic foil / emotional anchor / arc rival, `Core motivation and bottom line`) + a 200–450-word dossier (chronological experience → personality → ability → relationships → growth) + 3–5 key turns + growth arc (or "stable persona, no clear arc") + aliases and evidence.
- `settings/world/background.md`: world type, core rules, special settings, plus systems/geography/factions under 200 words that cannot stand alone (for realistic settings write "no special worldbuilding settings").
- `settings/world/power-system.md` / `geography.md` / `settings/factions/{Faction}.md`: create separately when each is >=200 words and forms a system; otherwise fold into `background.md` without losing information.
- `settings/world/protagonist-edge.md`: open with the standard key-value table `| Item | Content |` with 5 rows (`Type`: System / Spatial / Rebirth / Transmigration / Special constitution / Artifact / Bloodline / Other, `Name`, `Acquisition and core mechanism`, `Feedback rhythm and growth ceiling`, `Cost and constraints`) + evolution history and current abilities (if none, write "No notable protagonist edge in this book").
- `characters/relationships.md`:
  `| Relation ID | Source → Target | Relation action/type | Surface relationship | True relationship | Trigger event | Gains/losses | State after change | Evidence level | Evidence | Faction | Knowledge state | Evolution trail |`
  (action: protect / control / deceive / compete, etc.; type: family / mentor-student / enemy / lover / superior-subordinate, etc.; `Faction`: ally / mortal enemy / interest-bound / pawn / kin / superior-subordinate; `Knowledge state`: both know / only one knows / neither knows; evolution recorded one row per stage when it changes, or an inline trail in the `Evolution trail` column.)

## Character relationship chart

Generate only from `characters/relationships.md`; never hand-draw:

```bash
for PYBIN in python3 python py; do "$PYBIN" -c "" 2>/dev/null && break; done
"$PYBIN" "{story-long-analyze skill root}/scripts/render_relation_chart.py" --root "{deconstruction dir}" --png
```

The fixed main output is `characters/relationship-chart.md` (Mermaid plus a plain list); when matplotlib and a font covering every drawn character are available it also writes `characters/relationship-core.png` and `characters/relationship-evolution.png` (no emoji or symbols in images; if the font lacks glyphs it does not draw a PNG and never falls back to initials; relay `author_message` to the author).
