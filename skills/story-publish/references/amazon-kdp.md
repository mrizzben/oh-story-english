---
platform: amazon-kdp
verified_on: "2026-12-24"
spec: {"basics": ["Author / Pen name", "Publication path", "Series", "Subtitle"], "choices": {"Publication path": ["Kindle Unlimited", "eBook only", "Paperback only", "eBook and Paperback"]}, "min_length": {"Synopsis": 50}, "max_length": {"Author / Pen name": 200, "Series": 200, "Subtitle": 200, "Synopsis": 4000}, "title": {"max": 200, "warn_emoji": true}, "tag_sections": {"Categories": {"files": {"*": "amazon-kdp.md"}}, "Keywords": {"open": true, "fields": ["Keyword 1", "Keyword 2", "Keyword 3", "Keyword 4", "Keyword 5", "Keyword 6", "Keyword 7"], "total": 7, "max_length": 50}}}
---

# Amazon KDP Publishing Reference

Working limits checked against Amazon KDP public help pages on 2026-12-24; confirm the current dashboard wording before submitting. The frontmatter `spec` object defines the fields, choices and limits that the format check reads (add `long` or `short` only when a work type needs different rules).

Covers KDP metadata; pricing, royalties, cover and content review happen in the dashboard. Save as `publishing/amazon-kdp.md`.

## Fields

| Field | Rule |
| --- | --- |
| Book title | Title plus optional subtitle, up to 200 characters; no emoji or keyword stuffing. |
| Author / Pen name | Public pen name; never a placeholder. |
| Publication path | Kindle Unlimited, eBook only, paperback only, or eBook and paperback; never infer from length. |
| Series | Optional; consistent series and installment wording. |
| Subtitle | Optional; only if it clarifies genre, series or audience. |
| Categories | Up to 3 categories matching the main promise. |
| Keywords | Up to 7 slots, 50 characters each; reader search phrases. |
| Synopsis | 50-4,000 characters; hook and stakes first; no HTML KDP strips. |
| Cover | Use genre and conflict as evidence; do not wait for a synopsis. |

## Categories

Rule: choose up to 3.

Candidates: Fantasy, Science Fiction, Mystery, Thriller, Suspense, Romance, Historical Romance, Contemporary Romance, Paranormal Romance, Dark Romance, Romantic Suspense, Romantasy, Young Adult, New Adult, Horror, Literary Fiction, Women's Fiction, Historical Fiction, Action & Adventure, Contemporary Fiction, Humor, Satire, Short Stories, LGBTQ+ Fiction, Christian Fiction, Crime Fiction, Cozy Mystery, Epic Fantasy, Urban Fantasy, Sword & Sorcery, Dystopian, Space Opera, Cyberpunk, Coming of Age, Family Saga, Westerns, Medical Fiction, Legal Thriller

## Keywords

Seven free-form slots: premise, trope, setting, character type and comp titles; no suggestions or placeholders; blank until chosen.

## Synopsis guidance

Open with protagonist, disruption and stakes; short paragraphs, concrete promises, no spoilers or placeholders.

## Publishing document skeleton

Save as `publishing/amazon-kdp.md`; use `Work type: short` for short stories.

```markdown
> Format version: 1
> Target platform: amazon-kdp
> Work type: long
> Verified: 2026-12-24; KDP dashboard metadata fields

# Book Title: <title>

- Author / Pen name:
- Publication path:
- Series:
- Subtitle:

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
