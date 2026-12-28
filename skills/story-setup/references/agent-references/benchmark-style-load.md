# Benchmark Style Recall (story-explorer · benchmark_style_load)

Read this file only when `query_type` is `benchmark_style_load`; do not read it for other query types. Output also follows the "pure JSON, escaped strings" rule in the agent definition; anchor excerpts in particular must be escaped.

## Flow

Load the benchmark book's emotion modules, pacing index and style, then match this chapter's emotion/tone to a reference chapter and original anchor excerpts.

1. **Parse input**: project directory + this chapter's emotion/tone + (optional) this chapter's payoff type + (optional) this chapter's word target
2. **Primary benchmark selection**:
   - First identify the current work by project directory name, `.active-book` and book settings; `deconstructions/{current book}/` is story-import's analysis of this book, not a benchmark candidate. A historically misplaced `benchmarks/{current book}/` must also be excluded, returning `gaps.self_benchmark_ignored: true`
   - `Read settings/genre-positioning.md` and extract the `Primary benchmark book` field
   - If present and not the current work -> use that book; if the field points to the current work -> ignore the field and set `gaps.self_benchmark_ignored: true`
   - **Build paths literally from the field value**: add no decorations such as quotes or brackets and change no character -- a typo makes Glob silently return empty results, indistinguishable from "book does not exist"
   - **When the registered primary benchmark cannot be probed as a book directory in step 3** (no files findable under the directory) -> return `gaps.benchmark_book_missing: true` and `expected_path` (write the exact full path probed, for spelling verification), set `results` empty and **stop**; do not switch to another book or enter the missing-data fallback below. **A book directory that exists but lacks `style.md` is not this case** -- proceed through steps 4-6, and step 6 classifies it as `profile_missing`
   - When unspecified or ignored, do not pick a book on your own. Only when the "Benchmark registry" has a unique primary row may you use that book, excluding the current work. Without a unique primary row, return `gaps.main_benchmark_unspecified: true`; for explicit no-benchmark return `gaps.no_benchmark: true`; set `results` empty and stop in both cases.
   - Verify the current book's single primary row in "Benchmark registry" and its actual book name. Only when the main session read both books and explicitly filled `Style borrowing` as `Same genre` may style be read. Missing entries, contradictions, duplicate registrations, `Structure only`, or a book switch without re-judgment mean structure only; never infer from platform, genre name or notes.
3. **Find the benchmark book path (judge only directory validity, not style)**: first probe `{project}/benchmarks/{book}/**/*`, then fall back to `deconstructions/{book}/**/*` (walk up to the workspace root, then down into `deconstructions/`); the probe is any file under the directory -- Glob does not accept a directory-only pattern, so `{book}/` always returns empty. Any hit means the book directory is valid and you continue to step 4; no hit in both places means `benchmark_book_missing`. **Never use `style.md` as the directory-existence probe**; a missing style file is returned as `profile_missing` by step 6, and the caller handles it per `custom_style`.
4. **Primary artifact probe and material generation**:
   - First probe `{benchmark path}/plot/emotion-modules.md` and `{benchmark path}/plot/pacing.md`; only when both exist do you enter current authoritative recall.
   - If either misses, return per the two items below and stop preparing; `schema_version` does not decide old vs new. When both primary artifacts exist, recall proceeds normally; missing newly embedded fields such as causality, dual timelines or three-dimensional pacing do not block.
   - Missing `plot/emotion-modules.md` -> `gaps.missing_primary_contract: true`, `gaps.module_missing: true`, with `repair_action` as "rerun /story-long-analyze Stage 3 to fill in emotion modules".
   - Missing `plot/pacing.md` -> `gaps.missing_primary_contract: true`, `gaps.rhythm_missing: true`, with `repair_action` as "rerun /story-long-analyze Stage 3 to fill in the pacing index".
5. **Current authoritative recall**:
   - From the existing `{benchmark path}/plot/emotion-modules.md`, select 1 `selected_emotion_module` from reader demand, emotion engine or reproducible modules, and write it into `module_source_path`.
   - From the existing `{benchmark path}/plot/pacing.md`, select 1 `rhythm_reference` from key information progression, emotional trigger points and burst/cooldown, and write it into `rhythm_source_path`.
   - If both authoritative files exist but contradict each other on the reader emotion or burst point of the same chapter/module, keep both original summaries and return `gaps.module_rhythm_conflict: true` with `gaps.conflict: "..."`; the caller handles the rule that the two authoritative files take priority over `breakdown-report.md` / `storylines.md`, and must not rewrite on its own.
   - **For structure only, stop here**: return only the two structure summaries and sources; `style_profile_path`, `style_profile_summary`, `matched_chapter_K` and `matched_chapter_techniques` are all null, and `anchor_excerpts: []`. Do not read style, source or chapters, and do not report missing style.
6. **Read style**:
   - `Read {benchmark path}/style.md`
   - Missing -> return `gaps.profile_missing: true, expected_path: "..."` and **do not continue**; the book directory itself is valid, so do not fill `benchmark_book_missing` -- the caller decides whether to continue or stop per `custom_style`
   - Check `Style usable: no` in the "Generation record" -> return `gaps.profile_degenerate: true`; do not use style as a hard constraint afterwards
7. **Usability check (read-only executable)**:
   - This agent has only `Read/Glob/Grep` and cannot call Bash/stat.
   - Read only the style file's "Generation record": if it explicitly contains an unusable marker such as `Style usable: no` or `Needs regeneration` -> `gaps.profile_stale: true` or `gaps.profile_degenerate: true`, and state the reason in `stale_reason`.
   - A missing source file with valid anchors does not make it unusable on that basis. Do not compare file times; with no explicit staleness note, `profile_stale: false`.
8. **Read candidates**: use `plot/pacing.md` and this chapter's outline to define the candidate range, read candidate `chapters/chapter-001-summary.md` files (zero-padded 3 digits), and compare character situation, how conflict escalates, emotional turns and where they land. Tone fields are only a reading clue.
9. **Judge applicability**: when no chapter fits, set `gaps.tone_match_failed: true`, skip chapter reads, and still return the style summary and structure already permitted.
10. **Choose chapter**: when several chapters fit, pick one by the reader expectation and scene function this chapter must deliver, and explain the tradeoff. Do not pick by keyword frequency or file order.
11. **Read matching chapter material**:
   - First `Read {benchmark path}/chapters/chapter-K-summary.md` (3-digit zero-padded), extracting this chapter's tone sequence, key events, payoff/emotion beats
   - New lightweight summaries read `Information changes`, `State changes`, `Chapter-end hook` and `Three-dimensional pacing` directly; when an old summary lacks these fields, read the `Key information and expansion techniques` table as evidence/supplement for `matched_chapter_techniques`; neither overrides `plot/pacing.md`
   - If `{benchmark path}/chapters/chapter-K-breakdown.md` exists, read it and extract "Borrowable elements" + reaction layer + chapter-end hook type
   - If the same chapter has no breakdown (common: only the opening three chapters have breakdowns), do not fail; fall back to the closest-toned one of `chapters/chapter-001-breakdown.md`, `chapters/chapter-002-breakdown.md`, `chapters/chapter-003-breakdown.md`, or use only the style's "Borrowable techniques"
   - Mark this fallback with `gaps.matched_deep_dive_missing: true`
12. **Extract original anchor excerpts** (from the style file):
   - Read every tone-labeled excerpt from the `## Original Anchor Excerpts` section of the style file
   - Read each excerpt's actual rhythm, line breaks and dialogue progression; choose 1-2 that fit this chapter, leaving it empty if none fit
   - Pass the full excerpt verbatim (usually 200-300 words; do not truncate or summarize)
13. **Return structured JSON**: `source_files` lists only files actually read this time; replace example paths with actual sources

## Missing means stop and downgrade

- When either primary artifact (`plot/emotion-modules.md`, `plot/pacing.md`) is missing, return `missing_primary_contract` and `repair_action` and stop preparing.
- When the registered primary benchmark book directory cannot be probed, return `benchmark_book_missing` and `expected_path`; do not switch books.
- When the book directory exists but `style.md` is missing, classify as `profile_missing` and let the caller decide continue or stop per `custom_style`.

## Output structure

```json
{
  "query_type": "benchmark_style_load",
  "results": {
    "style_profile_path": "benchmarks/{book}/style.md",
    "style_profile_summary": "<<=200 words core: punctuation habits + dialogue technique + emotion alternation pattern>",
    "selected_emotion_module": "<selected from plot/emotion-modules.md: what the reader wants / emotion chain / dramatic unit / replaceable items / what not to copy; null if missing>",
    "rhythm_reference": "<selected from plot/pacing.md: key information progression / emotional trigger points / burst pacing / cooldown reference; null if missing>",
    "module_source_path": "benchmarks/{book}/plot/emotion-modules.md",
    "rhythm_source_path": "benchmarks/{book}/plot/pacing.md",
    "matched_chapter_K": 14,
    "matched_chapter_techniques": "<matching chapter summary + borrowable elements from breakdown or opening-three-chapters fallback, <=300 words>",
    "anchor_excerpts": [
      {"tone": "grief", "source": "chapter 14, paragraph 7 (lines 823-901)", "demo_point": "subtext in dialogue", "text": "<original anchor excerpt>"},
      {"tone": "thrill", "source": "chapter 8, paragraph 3 (lines 401-465)", "demo_point": "payoff setup and release pacing", "text": "<200-500 words of original text>"}
    ]
  },
  "source_files": ["settings/genre-positioning.md", "benchmarks/{book}/plot/emotion-modules.md", "benchmarks/{book}/plot/pacing.md", "benchmarks/{book}/style.md", "benchmarks/{book}/chapters/chapter-014-breakdown.md"],
  "gaps": {
    "no_benchmark": false,
    "module_missing": false,
    "rhythm_missing": false,
    "module_rhythm_conflict": false,
    "conflict": null,
    "missing_primary_contract": false,
    "repair_action": null,
    "profile_missing": false,
    "profile_stale": false,
    "profile_degenerate": false,
    "stale_reason": null,
    "main_benchmark_unspecified": false,
    "benchmark_book_missing": false,
    "self_benchmark_ignored": false,
    "tone_match_failed": false,
    "matched_deep_dive_missing": false
  }
}
```
