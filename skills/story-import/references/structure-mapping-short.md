# Structural Migration (Short Form)

Turn `deconstructions/{Book}/` into a single-file short-story project `short-stories/{Title}/` (`setting.md`, `section-outline.md`, `draft.md`, optional `benchmarks/{Benchmark Book}/`; **never** create long-form directories such as `tracking/`, `outline/`, or `manuscript/`). The directory name must match the deconstruction directory name. Fill missing source evidence with `[to be filled]`, never blanks or `{}`.

## Migration steps

1. **Manuscript migration**: migrate `deconstructions/{Book}/source/` into the single file `short-stories/{Title}/draft.md`: keep source paragraphing, quotes, punctuation, and wording; normalize only the shell - keep existing section markers in `### 1.`, `### Section 1`, or `### Chapter 1` form, otherwise normalize by platform (default `### 1.`; use `### Chapter 1` or `### Section 1` where the platform does); remove blank lines between paragraphs (one newline between adjacent paragraphs), and strip leading indentation and Markdown symbols from prose.
2. **Generate the setting**: reverse-engineer `setting.md` from `breakdown-report.md` (story core/genre/character analysis/emotion curve/reversal analysis/payoff analysis), `writing-techniques.md` (quantified reader-engagement checks and voice slices), and `plot-beats.md`; do not inherit benchmark registration.
3. **Generate the section outline**: reverse-engineer `section-outline.md` from `breakdown-report.md` "Structure breakdown" and `plot-beats.md`, one row per section, stating each section's conflict progression and situation change (do not pad event counts); for partial work write only written sections.
4. **External benchmark (optional)**: only when the import record explicitly binds an external `{Benchmark Book}`, copy `deconstructions/{Benchmark Book}/` (`source/`, `breakdown-report.md`, `plot-beats.md`, `writing-techniques.md`, `_meta.json`; skip `_archive_*/`) to `short-stories/{Title}/benchmarks/{Benchmark Book}/`; never copy `deconstructions/{Book}/`.

After migration passes the end checklist, tick "Structural migration" and jump straight to Phase 5.

---

## `setting.md` template

Field names match short-form writing; continuation planning only fills gaps and never rewrites written parts; state the selling point, paywall point, and payoff landing directly.

```markdown
## Short Story Core Frame

### Basics
- Working title: {Title}
- Word target: {if complete, sum of all sections; if partial, the author's stated whole-story word target or a rounded estimate (e.g. 7000), in words; write [to be filled] if undecided} words
- Target platform: {Amazon Kindle Short Reads / Wattpad / Ream / Substack / Royal Road / magazine / anthology / Undecided}
- Platform tone: {source section markers, quotes, paragraphing, and dialogue habits; POV, paywall, and ending mode}
- Target emotion: {core payoff/angst/joy/suspense drawn from `breakdown-report.md` "Emotion curve" and "Payoff analysis"}

### One-line pitch
{opening shock + core tension + paywall hook + final comeuppance (from `breakdown-report.md` "Story core")}

### Opening hook (optional)
{excerpt of the source's in-medias-res opening (150-300 words); write [to be filled] if there is no independent opening}

### What holds the story up
- Overall arc: {pressure then lift / rising / ups and downs / sweet then break / late turn, with one plain sentence on pacing}
- Final payoff: {antagonist's concrete comeuppance and protagonist's high point; write [to be filled] if not yet written}
- How it is set up: {stakes, hidden cards, or information gaps traced from `breakdown-report.md` "Reversal analysis" and `plot-beats.md`}

### Character sketch
- {Protagonist}: {identity contrast tag}; voice: {dialogue traits}; taboo: {write [to be filled] if none}
- {Antagonist}: {hate- or empathy-building tag}; signature speech: {line traits}; exit/function: {write [to be filled] if not yet written}
- Relationships: {core pressure and reversal relationship}

### Tropes used
- {tropes already used in the source and where they appear; continuation planning expands to 2-3 per genre pack}

### Style agreement
- {paragraphing, dialogue, POV, and punctuation habits summarized from the source and `writing-techniques.md` (do not copy raw statistics); write "None" if none}

### Author's fixed decisions
- {preferences, red lines, and fragment decision from the import record's "Author notes"; write "None" if none}

### Reversal and reveal (when there is a reversal)
- Reveal method: {overheard discovery / evidence reveal / witness / peeling layers; write [to be filled] if not yet written}
- Key clue: Section {X} {clue or misdirection}

### Reference books (when benchmarks exist)
| Book | Main / Secondary reference | Same genre / Different genre | Techniques to learn |
|---|---|---|---|
> Excerpts (only when the book is marked same genre; learn paragraph breaks and spoken rhythm only)

## How the written part reads
- Written through: Section {N}, {Complete | Partial}
- Story structure: {summarize written sections from `breakdown-report.md` "Structure breakdown"}
- Pacing and reader engagement: {first conflict position, dialogue share, peak-emotion sections}

## Story notes
- Genre pack: {one short-form genre pack name chosen after reading the source; write [to be filled] if undecided}
- Antagonist: None ({reason})
- Twist type: {identity twist / POV twist / motive twist / timeline twist / information twist / perception twist / no twist}
- Twist section: Section {X} of {Y}
- Paywall point: Section {N} (serial platforms only; omit otherwise)
```

- During import, combine the source or chapter-grounded deconstruction report, and pick one official short-form pack name from the continuation skill's pack list by conflict, reader expectations, and ending (for a fragment, use written turns) to fill "Genre pack". Deconstruction `_meta.json.genre_detected` and ranking tags are reference only. When material is insufficient write `[to be filled]` and re-choose during continuation planning; with an antagonist, replace `- Antagonist: None` per `breakdown-report.md` "Character analysis" with five lines Identity, Motivation, Method, Fatal weakness, and Comeuppance (`[to be filled]` if missing).
- With no twist write `- Twist type: No twist` and `- Twist section: Not applicable ({reason})`; when a twist is not yet written write `[to be filled]`.
- When a paywall point is identifiable (commonly at the end of a section in the 32%-44% range), write the section number and mark `Paywall point` on that row of the outline; otherwise write `[to be filled]`. When an external benchmark is bound, add `### Reference books (when benchmarks exist)` after `### Author's fixed decisions` (header `| Book | Main / Secondary reference | Same genre / Different genre | Techniques to learn |`; the main session compares both sides' conflict, reader expectations, and tone, and when they align writes `same genre` in that book's row with `> Excerpts` beneath to learn paragraph breaks and spoken rhythm, otherwise structure only).

---

## `section-outline.md` reverse-engineering rules

Keep the five column headers and order unchanged; `Where in the story` fills the five short-story sections: **Opening** (opening hook + Section 1 entry), **Escalation** (15%-32% pressure build), **Paywall point** (32%-44% hard paywall), **Counterattack** (45%-85% genre progression: comeuppance / reversal / whimsical / sweet / twist), **Resolution** (85%-100% concrete consequence / bookend / aftertaste or mystery open space). `What happens in this section` states conflict progression and situation change (do not pad event counts); `Word target` fills the source section's word count in Arabic numerals.

```markdown
| Where in the story | What happens in this section | Emotion | Section ending | Word target |
|---|---|---|---|---|
| Opening | Beat A (conflict up) -> Beat B (dialogue clash/pressure) -> Beat C (hidden card or resolve) | before state -> after state | Where it stops (with Paywall point mark if any) | Source section word count |
```

---

## Quality checklist

- [ ] `draft.md` single file exists, section markers unified (`### 1.` / `### Section 1` / `### Chapter 1`), no blank lines between paragraphs, source paragraphing and quotes preserved
- [ ] `setting.md` contains all template sections and no `{}` placeholders; `section-outline.md` row count = draft section count, every row states conflict progression and situation change, and complete word total matches the setting
- [ ] No long-form directories created; `deconstructions/{Book}/` not copied into `benchmarks/`
