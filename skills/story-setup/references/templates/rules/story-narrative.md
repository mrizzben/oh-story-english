---
paths:
  - "**/settings/**"
---

# Story Narrative Rules

These rules apply when adding or changing settings.

## Rules

1. **World rules have clear boundaries**: what is "possible" and "impossible"—power systems, social rules, and the like—must be recorded in settings files and followed consistently in the prose (cross-check grep and tracking transaction commits follow `story-consistency.md`).

2. **Every mystery must have a documented "true answer"**: record the real answer for every mystery or suspense thread you set up (in long-form, in `tracking/` or `settings/`; in short-form, in `setting.md`).

3. **Character motivations and relationships are internally consistent**: behavior must follow the character's established motives, and a relationship change needs a plausible triggering event.

## Examples

### Correct — a mystery with a documented true answer
```
Chapter 15 prose shows an old mirror in the locked room reflecting a stranger's face.
The chapter transaction records `foreshadow_changes` planting F012 (stranger in the mirror, planted in chapter 15, planned payoff in chapter 38);
the author-side truth ("a lingering projection of the protagonist's past-life memory") goes into `timeline_events.objective_fact` (rendered to timeline/author-truth.md),
or a long-term setting goes into settings/. foreshadowing.md is a rendered current-status view with no "true answer" column, so never hand-write it.
```
The mystery leaves a true answer and payoff plan in the author-side material.

### Wrong — a mystery with no record
```
Chapter 15 prose shows an old mirror in the locked room reflecting a stranger's face.
tracking/foreshadowing.md has no entry for it.
By chapter 40 the prose has forgotten the thread, or explains it in a way that contradicts the existing tracking records.
```
Without a documented thread, the mystery is easy to forget or contradict.
