# Short Story Phase 1–2: Selling Point, Pack Choice and Light Planning

> Read only when conceiving a short story, choosing a genre pack, or writing or revising `setting.md` and `section-outline.md`; Phase 3 drafting and Phase 4 verification do not load this file.

## Phase 1: Core Hook, Platform and Genre

If the current folder, its parent, or a nearby scan output folder contains a recent short-story scan results file, read its Topic match section first; past its rescan date, warn that it is stale.

Ask in one sentence for the core conflict or premise, platform (Amazon Kindle Short Reads / Wattpad / Ream / Substack / Royal Road / magazine / anthology / undecided) and emotion. If clear, choose a pack and go to Phase 2; if vague, use this table:

| Emotion type | Best fit | Common packs |
|---|---|---|
| Bittersweet | Loss, regret, missed chance | `second-chance-romance` / `literary-short` / `family-drama` / `feel-good` (sweet then sharp) |
| Twist shock | Mystery, mistaken identity, subversion | `mystery-short` / `thriller-short` / `horror-short` / `fantasy-short` / `sci-fi-short` |
| Payoff release | Comeuppance, reversal, fightback | `revenge-comeuppance` / `thriller-short` / `family-drama` |
| Warmth | Growth, romance, rescue | `meet-cute-romance` / `feel-good` / `family-drama` |
| Creeping dread | Mystery, rules, folk horror | `horror-short` / `mystery-short` |
| Recognition | Real life, family, marriage | `family-drama` / `literary-short` / `second-chance-romance` |

## Phase 2: Write `setting.md` and `section-outline.md`

Run `slice-genre-pack.js --list` to see official pack names, then check candidate pack openings and selling points. Pick a pack by main conflict, what readers most want delivered, and the ending. For example, a divorce-then-regret story uses `second-chance-romance`; a heist-gone-wrong uses `thriller-short`. If no pack fits, use `general-short` and put extra elements in the pitch. Record it as `Genre pack:` and pull sections **1–3** with `--stage plan --genre {official pack name}`. With benchmarks, check plot, characters and setting per `benchmark-recall.md`.

**Imported books**: if “How the written part reads” exists, only fill `[to be filled]` and keep written sections. If the genre is `[to be filled]`, an old alias, or free description, re-choose the official pack from the existing draft before continuing. A full relative path to an existing pack may also be kept. Avoid common AI names unless the author specifies.

<!-- Machine-read: Target platform, Word target, Platform tone, One-line pitch, Opening hook, What holds the story up, Tropes used, Style agreement, Author's fixed decisions, Story notes (Genre pack, antagonist fields, Twist type, Twist section, Paywall point); section-outline columns and "Verbatim lines". Renaming requires syncing checks and import templates. -->

```markdown template=setting
## Short Story Core Frame

### Basics
- Working title: {}
- Word target: {if undecided write 5,000-9,000} words
- Target platform: {Amazon Kindle Short Reads / Wattpad / Ream / Substack / Royal Road / magazine / anthology / Undecided}
- Platform tone: {POV, pacing, punctuation and markers, opening and paywall}
- Target emotion: {payoff / bittersweet / twist shock / warmth / creeping dread / recognition}

### One-line pitch
{opening shock + core tension + payoff + final comeuppance}

### Opening hook (optional)
{first 150-300 words in medias res: first 3 sentences enter an event, dialogue or stakes, no scenery}

### What holds the story up
- Overall arc: {pressure then lift / rising / ups and downs / sweet then break / late turn}
- Final payoff: {settled account, comeuppance, or core truth}
- How it is set up: {stakes, hidden cards, or information gap}

### Character sketch
- {Protagonist}: {distinctive tag}; voice: {}; hidden card: {}
- {Antagonist}: {tag, speech habit and stance}
- Relationships: {core conflict and witness or accomplice positions}

### Tropes used
- {max 2-3; trope 1}: {which section, how it lands}
- {trope 2}: {which section, how it escalates or flips}

### Style agreement
- {voice, POV, or punctuation requests; write "None" if none}

### Author's fixed decisions
- {red lines, preferences, or rejected options; write "None" if none}

### Reference books (when benchmarks exist)
| Book | Main / Secondary reference | Same genre / Different genre | Techniques to learn |
|---|---|---|---|
> Excerpts (only when the book is marked same genre; learn paragraph breaks and spoken rhythm only)

## Story notes
- Genre pack: {one official pack slug}
- Antagonist:
  - Identity: {}
  - Motivation: {}
  - Method: {}
  - Fatal weakness: {}
  - Comeuppance: {}
- Twist type: {identity twist / POV twist / motive twist / timeline twist / information twist / perception twist / no twist}
- Twist section: Section {X} of {Y}
- Paywall point: Section {N} (serial platforms only; omit otherwise)
```

No antagonist → `- Antagonist: None ({reason})`; no traditional twist → `- Twist type: No twist` and `- Twist section: Not applicable ({reason})`.

```markdown template=section-outline
| Where in the story | What happens in this section | Emotion | Section ending | Word target |
|---|---|---|---|---|
```

- `Where in the story`: `Opening` / `Escalation` / `Paywall point` / `Counterattack` (or `Twist`) / `Resolution`.
- `What happens in this section`: free sections (1–3) focus on one scene; state the conflict and shift in circumstance plus real resistance or bite-back from the antagonist (no padding or reskinned pushovers); big set-pieces write intent and action as “hint → first reaction → pressure → reveal and second reaction”; don't write finished sentences (avoid copying); light transitions are exempt.
- `Section ending`: give the hook action or situation intent, not full quoted lines — leave lines for drafting (if a line must appear verbatim in the draft, list it under `Verbatim lines:` at the end of the outline, one per line, indented); mark `Paywall point` on that section for serial platforms; the final section states the comeuppance image.
- Run `node {skill root}/scripts/check-phase2-contract.js --json {short-story dir}`: fix hard errors (exit 1) in ≤2 targeted passes, then stop and tell the author; exit 2 or an unrun check does not count as passed; review soft warnings as needed. Report the pitch, opening hook and paywall point in plain language (no script names, field names or column counts); after confirmation **continue to Phase 3 in the same session**.
