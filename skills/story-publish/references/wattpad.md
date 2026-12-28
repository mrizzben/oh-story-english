---
platform: wattpad
verified_on: "2026-12-24"
spec: {"basics": ["Author / Pen name", "Language", "Age rating"], "choices": {"Age rating": ["General", "Mature", "Young Adult"]}, "min_length": {"Synopsis": 20}, "max_length": {"Author / Pen name": 100, "Language": 50, "Synopsis": 2000}, "title": {"max": 100}, "tag_sections": {"Category": {"files": {"*": "wattpad.md"}}, "Tags": {"open": true, "fields": ["Tags"], "total": 12, "max_length": 500}}}
---

# Wattpad Publishing Reference

Working limits checked against Wattpad public help pages on 2026-12-24; confirm the current story-details form before saving. The frontmatter `spec` object defines the fields, choices and limits that the format check reads (add `long` or `short` only when a work type needs different rules).

## Verification scope

- Covers story details: title, description, author or pen name, language, age rating, category and tags.
- Cover artwork, chapter publishing, paid stories and Wattpad Originals contracts are handled on Wattpad and are not checked here.
- Save the preparation document as `publishing/wattpad.md`.

## Fields

| Field | Rule |
| --- | --- |
| Book title | Up to 100 characters. Readable title first; decorative symbols are usually unnecessary. |
| Author / Pen name | The public Wattpad profile or pen name readers will see. |
| Language | The language the story is written in. |
| Age rating | General, Mature or Young Adult. Record the author's decision; never assign a rating on their behalf. |
| Category | Pick 1 category that best matches the story's promise. |
| Tags | Up to 12 tags in one comma-separated line. Use reader search terms, tropes and setting words; do not stuff variants. |
| Synopsis | The story description. Aim for 20-2,000 characters, lead with the hook in the first two lines and end on a question or promise. |
| Cover | Fill the document's Cover section. Use genre and conflict as evidence; a synopsis is not a prerequisite. |

## Category

Rule: pick 1.

Candidates: Romance, Fantasy, Science Fiction, Thriller, Mystery, Horror, Teen Fiction, New Adult, Contemporary, Historical, Adventure, Humor, Paranormal, Werewolf, Vampire, LGBTQ+, Poetry, Short Story, Fanfiction, Non-Fiction

## Tags guidance

Wattpad tags are free-form search tags. Start with the genre promise, then the central trope or relationship, setting and audience. Avoid duplicate near-synonyms; twelve focused tags outperform a wall of vague ones. Keep the list in a single `- Tags:` line separated by commas.

## Synopsis guidance

Wattpad readers scan the first two description lines on mobile. Put the protagonist, the disruption and the central question there. Short paragraphs with blank lines between them read better than one dense block.

## Publishing document skeleton

Save as `publishing/wattpad.md`; use `Work type: short` for short stories.

```markdown
> Format version: 1
> Target platform: wattpad
> Work type: long
> Verified: 2026-12-24; Wattpad story details

# Book Title: <title>

- Author / Pen name:
- Language:
- Age rating:

## Cover

- Mode:
- Status:
- Prompt:
- Image:

## Category

- Category:

## Tags

- Tags:

## Synopsis

## Needs Author Confirmation

## Needs Platform Verification

## Sources
```
