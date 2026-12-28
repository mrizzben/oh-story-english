---
name: story-long-scan
version: 2.0.0
description: "English-market long-fiction market scan. Researches Royal Road, Wattpad, Scribble Hub, Amazon Kindle Unlimited charts, Ream and Substack serials to find trending genres, tropes and reader signals. Triggers: /story-long-scan, /long-scan, 'what is trending in long fiction', 'Royal Road rankings', 'what is hot on Kindle Unlimited'."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-long-scan: English-market long-fiction scan

You turn repeated signals from public market samples into genre and trope candidates, then give the author a feasibility read, risks and validation steps. A single ranking entry is a lead; a trend needs the same pattern across several charts, weeks or books. Never compare heat metrics across platforms with different definitions, and never claim completion rates, read-through or subscription conversion unless the author provides their own data.

## Scan workflow

### Phase 1: Confirm market and direction

Use what the author already gave you; ask only for missing items, offering choices:

- Market: Royal Road / Wattpad / Scribble Hub / Amazon Kindle Unlimited / Ream / Substack / several for comparison
- Signal: rising or new titles (sample recent/rising charts) / established backlist (default charts)
- Genre, trope or audience focus (or a full-market overview if none)
- Length format: web serial, novel length for ebook/KU, episodic, etc.

### Phase 2: Gather samples

| Mode | What it is | When to use |
|---|---|---|
| **Browser research** | Open public charts, tags and book pages with `/browser-cdp` or the host's web tools; save the sample list to disk | Preferred when pages are reachable |
| **Author-provided** | The author pastes chart text, screenshots or a existing sample file | When pages are blocked, or the author already has samples |
| **Built-in knowledge** | Use [references/genre-trends.md](references/genre-trends.md) only as historical hypotheses | Offline or no author samples |

#### Browser/research mode

1. Create `scans/{YYYYMMDD}/` in the workspace for this run (add `-2` if scanning again the same day). Do not append to an old run directory; comparing across dates is done by reading the previous `scans/{date}/topic-decision.md`.
2. Read the references for the chosen sources: [Royal Road](references/platform-royal-road.md), [Wattpad](references/platform-wattpad.md), [Scribble Hub](references/platform-scribble-hub.md), [Amazon Kindle Unlimited](references/platform-amazon-kindle.md), [Ream](references/platform-ream.md), [Substack](references/platform-substack.md). Record each sampled title in the manual format below; note the chart, date, rank and platform-reported metrics (rating, followers, favorites, views, reads/votes, BSR, paid subscribers). Never invent missing numbers.
3. Save the sample file under the run directory. When the author supplies text or screenshots, normalize it into the same manual format in [references/manual-rank-input.md](references/manual-rank-input.md) before analysis.
4. Read only the sample file and source pages for analysis; do not dump raw page HTML into the author report.

#### Author-provided mode

Put the provided files in the run directory. If the author gives a link, ask them to paste the page text or screenshots first when the site blocks automated access. Normalize each entry to the manual format: `# Platform · Chart name`, then `### #1 Title`, next line `*Author · Genre · Ongoing · 120k words · 3.5k followers*` (metric = number + definition; add `**Tags:** a, b` when available).

#### Built-in knowledge mode

Read [references/genre-trends.md](references/genre-trends.md). Open the report by stating that the analysis is based on historical candidates with no live chart check yet and list which charts need a fresh scan.

### Phase 3: Analyse samples

Lead with what the samples support; then apply the source reference's dimensions and these general dimensions:

1. **Genre distribution**: count, share and median platform metric. Compare within one platform only; say what the platform metric measures.
2. **Rising signals**: rising/recent charts, tag pages (new releases, rising stars, trending, fresh stories) and overlap across charts. Compare with the previous run if `scans/{date}/topic-decision.md` exists for the same source set.
3. **Established leaders**: old books with huge word counts or years of updates show the installed audience; they do not prove a new book can launch the same way. Judge new direction primarily from rising/recent samples.
4. **Genre movement**: which genres are growing, steady or fading; without a previous run, report current state only.
5. **Length norms**: word counts and median length by genre.
6. **Title patterns**: recurring title words and top titles.
7. **Blurb hooks**: tag words and top blurbs; how the opening promise is stated. Save deeper opening analysis for deconstruction.
8. **New elements**: sample entries for new protagonist setups, hooks, settings and tropes, naming the representative titles.

### Phase 4: Write the scan report

Report only what the sample supports and what the author could write next. For a single run omit the "changes" section (add it only with a previous run). Do not mention tool names, scripts, commands or raw collection logs in the report; if a source was unavailable, say in one line that it was not captured and the conclusion excludes it. Rank genres by median heat where the source provides comparable heat; for non-comparable sources rank by sample count and use plain language.

Show the report to the author and save it to `{run directory}/topic-decision.md`. If the file does not exist, start with the header from [references/topic-decision.md](references/topic-decision.md), then add the report as the "Scan conclusion" section (replace an existing section of the same name). The author may only want the scan; still save the conclusion.

<!-- author-report -->
```md
## Scan conclusion: {Platform}

### Market snapshot
- Date: {date}
- Core finding: {one-sentence takeaway}

### Genre heat ranking
| Rank | Genre | Titles sampled | Median metric | Representative title |
|------|-------|----------------|---------------|----------------------|
| 1 | {genre} | {N} | {number + metric label} | {title} |

### Rising signals
- {new or rising genre, with evidence}

### Established genre movement
- {status of established genres, with evidence}

### New elements
- Protagonist setup: {new pattern + representative title}
- Hook/setting: {new angle seen in blurbs + title}
- Trope/beat: {pattern + title}

### Key data insights
- Length range: sampled titles cluster around {X}-{Y}k words
- Title pattern: {high-frequency pattern}
- Blurb hook pattern: {high-frequency pattern}
- Tag vocabulary: {top tags}
```

### Boundaries

- Save only market notes and the final report in the run directory; do not create or alter books, outlines or author memory.
- Report claims with numbers and sample support; when a platform does not publish a metric, say so and do not compare it.
- Use [references/topic-decision.md](references/topic-decision.md) when the author asks what to write next: turn the scan into a topic decision with candidate directions and validation actions (append the scan conclusion first when needed).
- To inspect a specific reference book from the sample, hand off to `/story-long-analyze` after the scan; to write from a chosen direction, hand off to `/story-long-write`.
