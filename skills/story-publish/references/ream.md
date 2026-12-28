---
platform: ream
verified_on: "2026-12-24"
spec: {"basics": ["Author / Pen name", "Publishing model", "Series", "Content notes"], "choices": {"Publishing model": ["Subscription serial", "Free serial", "Paid story"]}, "min_length": {"Synopsis": 50}, "max_length": {"Author / Pen name": 100, "Series": 200, "Content notes": 500, "Synopsis": 4000}, "title": {"max": 100}, "tag_sections": {"Genres": {"files": {"*": "ream.md"}, "fields": ["Genre"]}, "Tags": {"files": {"*": "ream.md"}, "fields": ["Tags"]}}}
---

# Ream Publishing Reference

Working limits checked against Ream public help pages on 2026-12-24; confirm the current story setup screen before saving. The frontmatter `spec` object defines the fields, choices and limits that the format check reads (add `long` or `short` only when a work type needs different rules).

## Verification scope

- Covers story setup: title, author or pen name, publishing model, series, content notes, genre, tags and description.
- Tier pricing, chapter locking, subscriber posts, payouts and cover files are handled in Ream and are not checked here.
- Save the preparation document as `publishing/ream.md`.

## Fields

| Field | Rule |
| --- | --- |
| Book title | Up to 100 characters. Keep the title searchable and consistent with the cover. |
| Author / Pen name | The public author name subscribers will see. |
| Publishing model | Subscription serial, Free serial or Paid story. Record the author's decision; never infer it from chapter count. |
| Series | Optional. Name the series and installment so readers can find the reading order. |
| Content notes | Concise content warnings for the story's main sensitive elements. Leave blank if the author has not decided. |
| Genres | Pick 1 genre that matches the story's core promise. |
| Tags | Up to 8 tags in one comma-separated line. Use tropes, relationship dynamics and setting. |
| Synopsis | The story description. Aim for 50-4,000 characters, lead with the hook and state what subscribers receive. |
| Cover | Fill the document's Cover section. Use genre, tone and conflict; do not block it on a finished synopsis. |

## Genre

Rule: pick 1.

Candidates: Romance, Romantasy, Dark Romance, Contemporary Romance, Historical Romance, Paranormal Romance, Fantasy, Science Fiction, Mystery, Thriller, Horror, Literary Fiction, Young Adult, New Adult, LGBTQ+ Fiction, Short Story, General

## Tags

Rule: choose up to 8.

Candidates: Enemies to Lovers, Slow Burn, Forbidden Love, Second Chance, Found Family, Grumpy Sunshine, Revenge, Power Dynamics, Billionaire, Royalty, Fae, Shifters, Mafia, Sports Romance, Small Town, Age Gap, Why Choose, Stalker, Suspense, High Fantasy, Urban Fantasy, Cozy Mystery, Space Opera, Erotica, Inspirational, Hurt/Comfort, Marriage of Convenience, Fake Dating, Single Parent, Workplace

## Synopsis guidance

Ream readers choose a serial for its premise and its reliable release promise. Open with the protagonist's desire and obstacle, then state the central relationship or conflict. Put any content notes in the dedicated field rather than hiding them at the end of the description.

## Publishing document skeleton

Save as `publishing/ream.md`; use `Work type: short` for short stories.

```markdown
> Format version: 1
> Target platform: ream
> Work type: long
> Verified: 2026-12-24; Ream story setup

# Book Title: <title>

- Author / Pen name:
- Publishing model:
- Series:
- Content notes:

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
