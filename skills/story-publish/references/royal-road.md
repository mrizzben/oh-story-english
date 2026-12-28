---
platform: royal-road
verified_on: "2026-12-24"
spec: {"basics": ["Author / Pen name", "Fiction type"], "choices": {"Fiction type": ["Original", "Fanfiction"]}, "min_length": {"Synopsis": 100}, "max_length": {"Author / Pen name": 100, "Synopsis": 4000}, "title": {"max": 120}, "tag_sections": {"Genres": {"files": {"*": "royal-road.md"}, "fields": ["Genre"]}, "Tags": {"files": {"*": "royal-road.md"}, "fields": ["Tags"]}}}
---

# Royal Road Publishing Reference

Working limits checked against Royal Road public help pages on 2026-12-24; confirm the current fiction settings page before saving. The frontmatter `spec` object defines the fields, choices and limits that the format check reads (add `long` or `short` only when a work type needs different rules).

## Verification scope

- Covers fiction settings: title, author or pen name, fiction type, genre, tags and description.
- Chapter upload, chapter scheduling, cover upload and author premium settings are handled on Royal Road and are not checked here.
- Save the preparation document as `publishing/royal-road.md`.

## Fields

| Field | Rule |
| --- | --- |
| Book title | Up to 120 characters. Keep the promise and series cue readable at a glance. |
| Author / Pen name | The public author name shown on the fiction page. |
| Fiction type | Original or Fanfiction. Fanfiction must name the source work in the description. |
| Genres | Pick 1 genre from the Royal Road list. It sets reader expectations more than any tag. |
| Tags | Up to 4 tags that describe the core appeal: progression, tone, setting, lead or relationship. |
| Synopsis | The fiction description. Aim for 100-4,000 characters, front-load the premise, and state why readers should click chapter one. |
| Cover | Fill the document's Cover section. Use genre, promise and conflict; a synopsis is not required first. |

## Genre

Rule: pick 1.

Candidates: Fantasy, Progression Fantasy, LitRPG, Science Fiction, Romance, Mystery, Thriller, Horror, Historical, Adventure, Action, Comedy, Slice of Life, Dark Fantasy, Urban Fantasy, Post-Apocalyptic, System, Isekai, Cultivation, Superhero, Fanfiction, Short Story, General

## Tags

Rule: choose up to 4.

Candidates: Magic, Witches, Vampires, Werewolves, Dragons, Elves, Dwarves, Dungeon, Loot, Crafting, Kingdom Building, Academy, School, Tournament, Time Loop, Reincarnation, Multiple POV, Weak to Strong, Female Lead, Male Lead, LGBTQ+, Politics, Military, Strategy, Guild, Monster Evolution, Beast Taming, Gods, Demons, Angels, Cyberpunk, Mecha, Apocalypse, Zombies, Survival, Slice of Life, Comedy, Tragedy, Found Family, Slow Burn

## Synopsis guidance

Royal Road readers decide from the first screen of the fiction page. Open with the protagonist's situation, the world or system rule that makes it interesting, and the immediate goal. Use short paragraphs; avoid raw stat dumps, placeholder text and promises the story does not keep.

## Publishing document skeleton

Save as `publishing/royal-road.md`; use `Work type: short` for short fiction.

```markdown
> Format version: 1
> Target platform: royal-road
> Work type: long
> Verified: 2026-12-24; Royal Road fiction settings

# Book Title: <title>

- Author / Pen name:
- Fiction type:

## Cover

- Mode:
- Status:
- Prompt:
- Image:

## Genres

- Genre:

## Tags

- Tags:

## Synopsis

## Needs Author Confirmation

## Needs Platform Verification

## Sources
```
