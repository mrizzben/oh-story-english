---
name: story-publish
description: "Publishing preparation: create platform-ready listing metadata under publishing/ from the existing story, leaving unconfirmed fields blank, checked against the platform reference. Trigger with /story-publish or when preparing a storefront listing. Supports Amazon KDP, Wattpad, Royal Road, Ream and Draft2Digital for long and short fiction; does not log in or publish."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---

# story-publish: Prepare Publishing Materials

Build platform listing metadata from existing settings, outline and author decisions, checked against the reference and saved to `publishing/{platform}.md`. Planning and drafting belong to `story-long-write`/`story-short-write`; never log in, fill forms or publish.

## Principles

- **Deliver material on every call.** Save a fillable draft first, then ask for gaps; never stop at questions or a plan. Unsupported platforms, unclear book folders and unready covers do not excuse skipping generation. Confirm the file is readable and give its path; if writing fails, output the full document and say why.
- **Only author-confirmed values are final.** States: Confirmed, Suggested, Needs author confirmation, Needs platform verification. Silence is not confirmation; accepting a proposed set confirms each part; synopsis or outline is source material, not the platform blurb.
- **Keep author-decided values.** Flag problems and offer alternatives, but keep the original.
- **Candidates come only from this skill's references.** Never use memory, cross-platform borrowing or scan or breakdown notes. Missing facts stay blank with a question; never invent characters or selling points.
- **Ready is not published.** Say "publishing materials are ready"; never submitted, under review or published.

## Reading the Story

Book folder: author-specified first, then `.active-book`; if unclear or several fit, save the draft in the working directory and list candidate folders as needs confirmation. Read-only: do not edit settings or outlines or start a writing stage.

- Long fiction: basics and author decisions in `settings/genre-positioning.md`; `settings/characters/{Name}.md` for protagonist facts; `outline/outline.md` and relevant volume or chapter outlines when the blurb needs plot evidence.
- Short fiction: `setting.md` (also accept `genre-and-outline.md`) and `section-outline.md`; `draft.md` when the blurb needs the opening or ending. The opening hook is story content, not a platform blurb substitute.
- Topic research, scans and breakdowns support suggestions only; provisional titles, character-card names and folder names are not final. With no confirmed title, leave it blank.

## Platforms

- Amazon KDP: `references/amazon-kdp.md`
- Wattpad: `references/wattpad.md`
- Royal Road: `references/royal-road.md`
- Ream: `references/ream.md`
- Draft2Digital: `references/draft2digital.md`

All five accept `long` and `short`. Read the matching reference, and any candidate file it names, only when needed. For other platforms: say not adapted, save a platform-neutral `publishing/unlisted.md` draft with unknown fields blank, skip the format check, and ask for a dated form screenshot. New references follow this structure with a verification date and scope.

## Workflow

1. On invocation, save the document skeleton first, then fill it (read an existing same-name file first and protect manual edits, below).
2. Read story material and note author-decided values; propose candidates only for requested fields. Choose categories and tags from premise, central conflict and payoff; read outline or prose only if that evidence is insufficient.
3. Check each field against the reference for allowed values, count limits and length. If no limit is stated, record "reference does not specify".
4. Prepare Cover when title, pen name and genre evidence exist, without waiting for a synopsis. For short fiction use premise, central hook or trope, and target emotion.
5. Write confirmed values; leave missing or unconfirmed fields blank and list them under Needs Author Confirmation. Reply with path, filled fields and gaps; only say "publishing materials are ready" when every requested field has a decision.
6. If the confirmed title differs from `settings/genre-positioning.md` (short: `setting.md`), tell the author after saving; changing it belongs to the writing skill.

## Cover

Check available image tools in the current session (not by model name) and ask the author to choose Generate directly, Prompt only or On hold; do not re-ask a workable choice and never switch to a paid API for a missing tool.

Hand confirmed title, pen name, platform, target readership/genre and primary category to `story-cover` with genre evidence: long uses genre and core hook; short uses premise, hook or trope and target emotion. The synopsis is optional. Missing title or pen name stays blank and listed; missing genre evidence too. Direct generation runs the full cover flow; Prompt only runs its first three steps and puts the prompt under Cover, recording the image path after a successful save. Tool failure or hold records the reason without blocking saving; switching to prompt only needs consent. A prompt alone is not "cover ready"; style advice does not replace platform specs.

## Publishing Document

File: `publishing/{platform}.md` in the book folder, using the exact reference slug (`amazon-kdp`, `wattpad`, `royal-road`, `ream`, `draft2digital`); unsupported platforms use `publishing/unlisted.md` until confirmed. Long book folder: parent of `manuscript/`; short: folder of `draft.md`, or the book folder without a draft; unknown: working directory, location listed as needs confirmation. If the file exists, read it first: on conflict with manual edits keep the original, save this draft under a non-colliding name and ask; otherwise fill or keep it without creating a new file every call.

This file feeds platform forms; follow this fixed format:

- Metadata lines first, in order: `> Format version: 1`, `> Target platform: <platform>`, `> Work type: long` or `short`, `> Verified: <verification date and scope>`. Use exact keys and values; Target platform must match a reference slug.
- Then `# Book Title: <title>`, basics fields, `## Cover`, platform tag or category sections, `## Synopsis` (omit when the reference sets `synopsis` false), `## Needs Author Confirmation`, `## Needs Platform Verification`, `## Sources`.
- Basics and tag sections follow the reference's `basics` and `tag_sections` keys and order. Each field is its own line `- Field: value`; separate multiple values with commas.
- A field value is confirmed; `(none)` when the author decided not to fill it (Cover Mode stays blank until chosen); or blank when undecided, also listed under Needs Author Confirmation. Pending title: `# Book Title:`; synopsis empty. No suggestions or placeholders in values.
- Candidate titles, blurbs, tags and dashboard checks go under Needs Author Confirmation; missing rules or unclear scope under Needs Platform Verification; write "None" if empty. Sources and verification basis go last.

Each reference includes a skeleton; long prompts may sit in a code fence after `- Prompt:`.

## Format Check

After saving, run from this skill root with Node.js: `node scripts/check-publish-format.js <publishing document>`. Read-only: FAIL means a broken format contract or an option/tag the platform does not offer; fix and rerun. WARN means a confirmed value may be rejected (title, length); tell the author, do not change it. If it cannot run, re-read field by field and say the automatic check did not run.
