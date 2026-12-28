# Long-Form Architecture and Outline Standards

> Who reads: `story-architect` under the `long` profile for project setup, settings decisions, volume outlines, chapter outlines or long-form structure review (when the task pack already inlines the matching rules, the task pack wins); the `short` profile must not read this file.

## Long-form genre positioning and benchmark registration

- Keep the genre pack and rationale the main session selected after reading the story, and combine `story-setup/references/agent-references/flow-opening-plan.md` with sections **1-3** of the selected genre pack to distill the core premise in three layers: surface appeal -> deeper payoff -> long-line hook.
- **Benchmark list (long form)**: genre positioning (`settings/genre-positioning.md`) must contain `## Benchmark registry`, a `Primary benchmark book` line (at most 1 book) and the benchmark book table (with `Book / Genre type / Strength / Purpose / Style borrowing`). **When there is no external benchmark (an imported deconstruction does not count), still keep `## Benchmark registry` and write `Primary benchmark book: none` (delete the table below)**; never omit it or substitute this book. When the primary benchmark is not explicitly registered as same-genre style borrowing, structure only.

## Volume outlines and story arcs

- Write per the task-pack template -- only story arc titles get a trailing numeric comment such as `<!-- L1-01 -->` (no comment on volume subsections; in prose and chapter outlines refer to story arcs by arc name, and to foreshadowing by content).
- **Pacing tracks split for progression-led vs relationship-led fiction**: in action/progression-led fiction, interleave short breathers, training, discovery or light transition arcs between tight arcs; in relationship-led fiction, run the romance line alongside the plot line (stage a real meeting and push-pull between the leads in the first three chapters; leave ex-partner and old-enemy scores for later payoff rather than wiping them out in the first three chapters).
- Write outline notes for yourself into `.story/outline-notes/{arc-id}.md`, not into the volume outline; when there is no task pack, report it missing rather than assembling fields from memory.
- **Volume emotional curve**: free description (pressure then release, two rises and falls, layer-by-layer escalation, etc.); list only the tightness changes of turn chapters and climax chapters, not a chapter-by-chapter table; judge escalation from arc climax and volume climax, not adjacent chapters.

## Chapter blueprint (chapter outline design)

- **Required structure**: the seven required fields (`Core event`, `Word target`, `Story arc`, `Target emotion`, `Protagonist goal / key choice`, `Opening hook`, `Payoff`) + the four checked subsections (`How the chapter moves` with its five Setup-to-Ending lines; `Plot threading` [mainline progression + subplot/relationship line]; `Cast and relationships` [entrance order and relationships & information gap]; `Beat sheet` [table with `#`, `Beat (who does what)`, `Purpose`, `Scope`]) + `Ending setup and hook`; old outlines missing the optional scene list are still accepted.
- **Capacity control**: for a 2,500-word chapter plan "1 main heavy scene + at most 1 light transition/closing hook"; sequence beats by core moves of the conflict (beat count follows content; a 3,500-word chapter may fit 2 main scenes); never stuff two fully-loaded big scenes and overflow the draft; keep external POV entries restrained and do not pre-write long verbatim dialogue in the outline; write `This chapter must not reveal` only as one line when a concrete item truly must be held back.
- **First 3 chapters**: pick one of the four common opening patterns by genre (comeback/payoff / three-chapter build + escalating stepping stones / grounded pain point + small numeric progression + control group / strong concept + dual-POV imagination or commentary); state in which chapter the character, entry point and unique advantage each get established and what the first three chapters deliver; ground stakes or core drive in the situation; don't force a single formula.
- **Chapter opening and ending hooks**: stay tight to the chapter opening entry and the hard chapter-end hook (conflict interrupt, card about to turn, condition of a line, sudden anomaly or new expectation); establish the next expectation before paying one off; stagger cycles of multi-line suspense.
- **No thin outlines**: new or updated long-form chapter outlines must fill every required item; write `None` or `[TBD]` for unsupported subplot/romance lines instead of inventing.

## Long-form genre pack index (Long profile reads only the selected primary pack per book; 15 in total)

- Speculative and progression: [Epic Fantasy](genre-styles/epic-fantasy.md), [Progression Fantasy & LitRPG](genre-styles/progression-fantasy.md), [Urban Fantasy](genre-styles/urban-fantasy.md), [Science Fiction](genre-styles/science-fiction.md), [Post-Apocalyptic](genre-styles/post-apocalyptic.md)
- Romance and relationship-led: [Romantasy](genre-styles/romantasy.md), [Contemporary Romance](genre-styles/contemporary-romance.md), [Dark & Billionaire Romance](genre-styles/dark-romance.md)
- Commercial and literary: [Mystery](genre-styles/mystery.md), [Thriller & Suspense](genre-styles/thriller.md), [Horror](genre-styles/horror.md), [Historical Fiction](genre-styles/historical-fiction.md), [Young Adult](genre-styles/young-adult.md), [Literary Fiction](genre-styles/literary-fiction.md)
- Fallback: [General Long Fiction](genre-styles/general-long.md)
