---
platform: draft2digital
verified_on: "2026-12-24"
spec: {"basics": ["Author / Pen name", "Publication format", "Series"], "choices": {"Publication format": ["eBook", "Paperback", "eBook and Paperback"]}, "min_length": {"Synopsis": 50}, "max_length": {"Author / Pen name": 200, "Series": 200, "Synopsis": 4000}, "title": {"max": 200, "warn_emoji": true}, "tag_sections": {"Categories": {"files": {"*": "draft2digital.md"}}, "Keywords": {"open": true, "fields": ["Keyword 1", "Keyword 2", "Keyword 3", "Keyword 4", "Keyword 5", "Keyword 6", "Keyword 7"], "total": 7, "max_length": 50}}}
---

# Draft2Digital Publishing Reference

Working limits checked against Draft2Digital public help pages on 2026-12-24; confirm the current book setup screen before saving. The frontmatter `spec` object defines the fields, choices and limits that the format check reads (add `long` or `short` only when a work type needs different rules).

## Verification scope

- Covers book metadata that Draft2Digital distributes to partner retailers: title, author or pen name, publication format, series, categories, keywords and description.
- Pricing, retailer selection, formatting, cover files and print proofs are handled in Draft2Digital and are not checked here.
- Save the preparation document as `publishing/draft2digital.md`.

## Fields

| Field | Rule |
| --- | --- |
| Book title | Up to 200 characters. Keep the storefront title readable and avoid emoji or stuffed keywords. |
| Author / Pen name | The public author name retailers will display. |
| Publication format | eBook, Paperback or eBook and Paperback. Record the author's choice. |
| Series | Optional. Keep the series name and volume wording consistent. |
| Categories | Choose up to 2 categories that match the main promise. |
| Keywords | Up to 7 keyword slots, each up to 50 characters. Use reader search phrases. |
| Synopsis | The retailer description. Aim for 50-4,000 characters, lead with the hook and avoid HTML that partners strip. |
| Cover | Fill the document's Cover section. Use genre and conflict as evidence; a synopsis is not required first. |

## Categories

Rule: choose up to 2.

Candidates: Fantasy, Science Fiction, Mystery, Thriller, Suspense, Romance, Historical Romance, Contemporary Romance, Paranormal Romance, Dark Romance, Romantic Suspense, Romantasy, Young Adult, New Adult, Horror, Literary Fiction, Women's Fiction, Historical Fiction, Action & Adventure, Contemporary Fiction, Humor, Satire, Short Stories, LGBTQ+ Fiction, Christian Fiction, Crime Fiction, Cozy Mystery, Epic Fantasy, Urban Fantasy, Sword & Sorcery, Dystopian, Space Opera, Cyberpunk, Coming of Age, Family Saga, Westerns, Medical Fiction, Legal Thriller

## Keywords

Seven free-form slots. Think like a reader searching for a book: premise, trope, setting, character type and comp titles. Do not write suggestions or placeholders; leave a slot blank until the author chooses.

## Synopsis guidance

Draft2Digital syndicates the description to several retailers, so keep formatting plain: short paragraphs, no embedded HTML and no placeholder endings. Open with the protagonist and the disruption, then state the stakes.

## Publishing document skeleton

Save as `publishing/draft2digital.md`; use `Work type: short` for short stories.

```markdown
> Format version: 1
> Target platform: draft2digital
> Work type: long
> Verified: 2026-12-24; Draft2Digital book setup

# Book Title: <title>

- Author / Pen name:
- Publication format:
- Series:

## Cover

- Mode:
- Status:
- Prompt:
- Image:

## Categories

- Categories:

## Keywords

- Keyword 1:
- Keyword 2:
- Keyword 3:
- Keyword 4:
- Keyword 5:
- Keyword 6:
- Keyword 7:

## Synopsis

## Needs Author Confirmation

## Needs Platform Verification

## Sources
```
