# English-Market Revamp

## Problem

The skill suite was built for Chinese web-fiction serials: its docs, templates, tracking files, genre packs and market tooling assume Chinese platforms, Chinese filenames and paths, and character-based word counts. That makes the pack unusable as-is for English-market long fiction and short stories, and it leaves a large amount of CJK text throughout the repository, including contributor documentation and decision notes.

## Decision

The repository now targets English-market long and short fiction only, with no Chinese legacy mode:

- All tracked text is English; Chinese docs, filenames, examples, platform references, comments and decision notes are removed or translated.
- Project layout uses English root counters (`novels/`, `short-stories/`, `deconstructions/`, `benchmarks/`) and English book subdirectories (`settings/`, `outline/`, `manuscript/`, `tracking/`), with English tracking state files and field labels.
- Genre packs are replaced with 15 long-form packs (plus `general-long` fallback) and 12 short-form packs (plus `general-short` fallback), written for English-market craft and platforms.
- Market research, publishing prep and review rubrics target English platforms: Royal Road, Wattpad, Scribble Hub, Amazon Kindle Unlimited and Short Reads, Ream, Substack serials, magazines/anthologies, and reader communities such as r/Fantasy and BookTok.
- Long-form word counting switches from visible characters to English words (`visible_words_v1`); defaults are 2,500 words per chapter for long fiction and 5,000–9,000 words for short stories.
- Documentation is consolidated to a single English `README.md`, canonical English docs under `docs/`, an English `CHANGELOG.md` for this revamp, and one English decision note; the Chinese decision-note history is deleted.

## Alternatives considered

**Keep Chinese content behind a translation layer or flag.** The strongest argument is continuity for existing Chinese users and links. We rejected it because the revamp explicitly removes Chinese-market workflows and filenames; dual-maintaining two layouts, word-count semantics and platform tooling would double the surface area and keep CJK paths in runtime contracts.

**Translate docs but keep the Chinese directory and field names.** The strongest argument is a smaller code diff and fewer caller changes. We rejected it because author-facing paths and tracking labels are the product; Chinese filenames leak into prompts, templates and new projects, and English-market authors would still see Chinese directories.

**Keep both Chinese and English genre pack trees.** The strongest argument is preserving previously covered tropes. We rejected it because the English pack set is curated around English-market categories and the slicer/lookup contract should have one canonical slug list; old packs can be recovered from git history.

## Consequences

- English-market authors get a native workflow: English paths, labels, examples, word counts and platform guidance.
- All Chinese-market users, links and platform integrations are dropped; the Chinese edition survives only in git history.
- Contributors must write English docs, commit messages and decision notes, and follow the English path and field naming.
- Existing Chinese-layout projects need `story-import` or manual migration before continuing; no automatic compatibility layer is kept.
- Shared guards, budgets and tests are re-based on the English text and paths; some budgets and fixtures need recalibration as content settles.
