---
paths:
  - "**/outline/**"
---

# Story Outline Rules

These rules cover long-form volume outlines and chapter outlines; short-form section outlines follow their writing skill. Field names and conventions follow the templates given by `story-long-write` when producing volume outlines and chapter outlines; if outline notes exist, follow those notes; this file lists only what must not be missing on disk.

## Rules

1. **Volume outline**: write it using the `story-long-write` volume-outline template. Put the story-arc ID comment only at the end of the arc-title heading, e.g. `<!-- L1-01 -->`; do not label every section in the volume (legacy `<!-- Whole volume -->` and `> Scope: …` on the line below a legacy title are still recognized). IDs appear only in title comments and the ID column of the foreshadowing table; in volume-outline and chapter-outline prose, refer to arcs by name and foreshadows by content. Gap checks before outlining and backfills made while outlining go into `.story/outline-notes/{arc-id}.md` under the book directory (outlining notes; the author does not read them), never into the volume outline.

2. **Chapter-outline core items**: every chapter outline (`outline/chapter-NNN.md` or range `outline/chapter-NNN-NNN.md`) should contain the current "chapter blueprint" (readable file; Word target and core intent fields are hard floors that block continuation when missing; missing items in other blueprint subsections produce soft warnings and block only with `--strict`):
   - Base execution fields: Core event, Word target, Story arc (arc name only, e.g. "Arc 1: The Broken Engagement", no ID), Target emotion, Protagonist goal / key choice, Opening hook, Payoff (seven core fields; Word metric is optional and defaults when omitted)
   - How the chapter moves: Setup / Development / Turn / Climax / Ending — Ending states the concrete action or image the chapter stops on, not a summary verdict
   - Scenes: write one per scene, with where it takes place, who is present, and what changes (a 2,500-word chapter usually runs 1–2 scenes; a 3,000-word chapter usually runs 2 main scenes; never cram two fully staged big scenes into one chapter; legacy outlines without this section are still accepted)
   - Plot threading: Main line progress / Side / relationship line (use the storyline name from the volume outline; write "none" if there is none; legacy "Plot threading (multi-line)" is still accepted)
   - Cast and relationships: list characters, factions, and key props in actual entrance order, with relationship changes and POV/information gaps
   - Beat sheet: write the beat sequence as a table `# | Beat (who does what) | Purpose` (add a "Scope" column at the end only when a beat needs a limit on how far to write it); do not fill per-beat word counts or predict capacity from the number of beats
   - Ending setup and hook: ending setup (the last concrete action or image, unresolved questions, the force pushing into the next chapter), chapter-end hook
   - Optional (write only when needed; absence is not a warning): Word range (only when the author gives upper/lower bounds, e.g. 2000-2600), What this chapter must not reveal (one line when a specific fact must be held back; omit if none), Verbatim lines (oaths, panels, or old-case quotes that must appear word-for-word, with the beat number), Ledger and common-sense check (briefly note the basis when values, time span, object flow, or industry common sense is involved)

3. **Handling missing items**: a legacy chapter outline missing blueprint fields does not block continuation; legacy field names (unit ID/position, what this chapter must not release early, content summary (five-part), plot threading (multi-line), chapter price, closure status, places that may open up, writer-free zone, who talks most in this scene, information-gap trigger point, beat "Resolution" column, function tags, execution boundary, tightness, shot admission, repeated anchor lines, action cost (optional) / payoff owner, Word metric) are still accepted; fall back to legacy fields (Core event, beat sequence, Target emotion, chapter opening/ending hooks, Word target), and backfill to the current template only when explicitly adding or revising an outline. New, backfilled, and revised chapter outlines must be completed before drafting. Legacy volume outlines do not block either: read them with the field-structure fallback, and never rewrite volume outlines for ranges already written. If the material cannot confirm a side thread, relationship change, or cost/payoff, write `[TBD]`; do not invent it.
