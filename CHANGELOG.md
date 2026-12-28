# Changelog

All notable changes to this project are documented in this file.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

> **English-market edition.** This changelog replaces the Chinese-language history. The English-market revamp makes Oh Story an English-language skill suite for English-market long fiction and short stories; all Chinese-market workflows, Chinese filenames, Chinese platform integrations and CJK text have been removed. Earlier Chinese release notes (through v0.14.0) remain available in the repository's git history and [Releases](https://github.com/zenstory-ai/oh-story/releases).

## [Unreleased]

### Added

- **English-market project layout**: root counters `novels/` (long fiction), `short-stories/` (short fiction), `deconstructions/` (analysis library) and per-book `benchmarks/`; long-form books use `settings/`, `outline/`, `manuscript/`, `tracking/` and `publishing/`; short stories use `setting.md`, `section-outline.md` and `draft.md`.
- **English-market genre packs**: 15 long-form packs (plus a `general-long` fallback) and 12 short-form packs (plus a `general-short` fallback), with original English craft advice and sample excerpts.
- **English-market market scan, publishing prep and review rubrics**: long-form scan covers Royal Road, Wattpad, Scribble Hub, Amazon Kindle Unlimited, Ream and Substack; short-form scan covers Kindle Short Reads, Wattpad/Ream, Royal Road, magazines, anthologies, Substack and BookTok. Publish docs cover Amazon KDP, Wattpad, Royal Road, Ream and Draft2Digital; review rubrics are `web-serial`, `ku-commercial`, `thriller-short`, `literary-short` and `general`.
- **English word-count semantics**: long-form word counting uses `visible_words_v1` (Unicode words with internal apostrophes/hyphens) with word-based line metrics, a 2,500-word default chapter target and English-market platform ranges. Short-form defaults to 5,000–9,000 words with English section markers.
- **English coverage guidance**: de-AI rules, banned/overused phrase lists, signal index and punctuation normalization target English prose and English punctuation conventions.

### Changed

- All skill docs, templates, agent prompts, hooks, scripts, dashboard labels and contributor documentation are written in English with plain-English author-facing text.
- Tracking state files, field labels, enum values, timeline files and author-memory files use English names and headings.
- The repository documentation is consolidated to a single English `README.md`; canonical English docs live under `docs/`, and duplicate `*_EN.md` pages are removed.
- Contributor guides and repository automation reference the new English paths, layout and platforms; documentation is consolidated and re-budgeted for English text.

### Removed

- Chinese-language web-serial workflows, Chinese platform integrations and scrapers, Chinese genre packs, Chinese review rubrics, Chinese filenames, Chinese examples and names, and Chinese links.
- Duplicate English documentation pages (`README_EN.md`, `docs/architecture_EN.md`, `docs/hosts_EN.md`, `docs/knowledge-base_EN.md`).
- The Chinese decision-note history under `.agents/notes/`, replaced by one English architecture note for this revamp.

### Fixed

- Documentation, word-count display and platform guidance no longer assume character-based counting or Chinese-market platforms.
- All tracked documentation and plugin metadata are free of CJK text.

[oh-story]: https://github.com/zenstory-ai/oh-story
[Releases]: https://github.com/zenstory-ai/oh-story/releases
[ClawHub]: https://clawhub.ai/
