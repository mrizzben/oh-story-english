---
name: story-short-scan
version: 2.0.0
description: "English-market short-fiction market scan. Researches Amazon Kindle Short Reads, Wattpad, Ream, Royal Road short fiction, magazines, anthologies and Substacks for trending themes, emotional payoffs and submission calls. Triggers: /story-short-scan, /short-scan, 'what is trending in short fiction', 'short story markets', 'Kindle Short Reads rankings'."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-short-scan: English-market short-fiction scan

You turn real samples from short-fiction markets into genre and emotional-payoff candidates, then give the author a feasibility read, risks and validation steps. Heat metrics are comparable only within the same platform and definition (rank and engagement show attention, not literary quality). Short-fiction trends move quickly; every report must state the sample date, coverage, confidence and a re-scan date.

## Scan workflow

### Phase 1: Confirm market and direction

Use any market or direction the author already gave you (a specific niche means a focused scan; no niche means an overview; several markets means comparison). Ask only for missing items:

- Market: Amazon Kindle Short Reads / Wattpad / Ream / Royal Road short fiction / magazines and anthologies / Substack / multiple
- Niche or emotional payoff (romance, revenge, horror, twist ending, etc.)
- Length target: flash (under 1.5k words), short story (1.5k-7.5k), novelette (7.5k-20k), serial short (5k-12k)
- Open submission calls from editors (deadlines, word counts, themes, pay rates)

### Phase 2: Gather samples

| Mode | What it is | When to use |
|---|---|---|
| **Browser research** | Open public charts, tag pages, story pages and submission pages with `/browser-cdp` or the host's web tools; save a structured sample list | Preferred when pages are reachable |
| **Author-provided** | The author pastes chart text, screenshots, links or a submission call | When pages are blocked, or the author already has samples |
| **Built-in knowledge** | Use [references/real-market-data.md](references/real-market-data.md) as historical evidence only | Offline or no author samples |

#### Browser/research mode

1. Read the reference for the chosen source: [Amazon Kindle Short Reads](references/platform-amazon-short-reads.md), [Wattpad and Ream](references/platform-wattpad-ream.md), [Royal Road](references/platform-royal-road.md), [magazines and anthologies](references/platform-magazines.md). Record each sample in the manual format below; note the source, date, rank and metrics actually shown.
2. Create `scans/{YYYYMMDD}/` in the workspace for this run (add `-2` if scanning again the same day). Do not append to an old directory. Compare with the previous run's `{date}/topic-match.md` or `topic-decision.md` if present.
3. When the author sends a submission call, save the original text as `{run directory}/submission-call.md`; word count, genre, deadline and pay rate are hard constraints.
4. Record samples in the manual format in [references/manual-rank-input.md](references/manual-rank-input.md) so every source reads the same way.

#### Author-provided mode

Put supplied files in the run directory. If the author gives a link that blocks automated access, ask them to paste the text or screenshots. Normalize each entry to the manual format before analysis.

#### Built-in knowledge mode

Read [references/real-market-data.md](references/real-market-data.md). Open the report by saying the analysis uses historical evidence and needs a live scan before treating any candidate as current; list the pages that need a fresh scan.

### Phase 3: Analyse samples

With real samples, lead with what the aggregate supports, then use the source reference's dimensions:

1. **Emotional payoff ranking**: read blurbs or available text and identify how the main conflict resolves and what the ending leaves the reader feeling. Give each title one primary payoff; use "unclear" when the text is insufficient. Use the table below to classify.
2. **Theme and trope heat**: find repeating signals, then read samples to confirm recurring storylines, settings or scenarios. When recommending a niche, give evidence and a candidate direction per [references/topic-match.md](references/topic-match.md).
3. **Length distribution**: word-count range and median by genre/emotion.
4. **Blurb and title patterns**: how blurbs front-load conflict and tension; title conventions by market.
5. **Ending types**: label identifiable endings (clean comeuppance, bittersweet reconciliation, HEA payoff, unsettling open image, quiet warmth, open-ended, or HE / BE / open).
6. **Protagonist models**: recurring protagonist types and wants in sampled blurbs.

| Emotion | What the reader feels after the conflict resolves |
|---|---|
| Bittersweet longing | A key relationship or chance is lost and cannot be recovered |
| Twist shock | A new truth reframes earlier events |
| Vindication / release | A wrong is finally answered, reversed or settled |
| Warm comfort | Acceptance, protection, or a relationship repaired step by step |
| Lingering dread | A threat remains visible after the apparent ending |
| Recognition / catharsis | A daily situation or hard choice feels lived-in and true |

### Phase 4: Write the scan report

Report market conclusions and directions the author can write. Do not include tool names, scripts, commands or raw logs; if a source was unavailable, state the reason in one line and note the conclusion excludes it. Omit rows without data; do not write a "changes" section for a single sample run; historical knowledge must not be presented as current counts or heat.

Show the report to the author and save it to `{run directory}/topic-match.md`. If the file does not exist, start with the header from [references/topic-match.md](references/topic-match.md), then add the report as the "Scan conclusion" section (replace an existing section of the same name).

<!-- author-report -->
```md
## Scan conclusion: {market}

### Market snapshot
- Date: {date}
- Core finding: {one-sentence takeaway}
- Confidence: {sample count and sources}; recommend re-scanning around {date}

### Emotional payoff ranking
| Rank | Payoff | Titles sampled | Representative title |
|---|---|---|---|
| 1 | {payoff} | {N} | {title} |

### Theme and trope heat
| Theme | Titles sampled | Metric (if comparable) | Representative title |
|---|---|---|---|
| {theme} | {N} | {value + metric} | {title} |

### Key data insights
- Length range: samples cluster around {X}-{Y} words
- Blurb pattern: {high-frequency approach}
- Ending preference: {ending-type distribution}
- Title pattern: {naming pattern}
- Protagonist types: {high-frequency types}

### Changes (versus {previous date})
- Up: {theme or payoff} — {what changed}
- Down: {theme or payoff} — {what changed}

### Directions worth writing
1. {direction + emotional pull + sample titles}
```

### Boundaries

- Save only market notes and the final report in the run directory; do not create or alter stories, outlines or author memory.
- If an editor's submission call is present, mark which candidate directions fit its word count, genre and deadline before recommending them.
- Hand off to `/story-short-analyze` to deconstruct a representative story; hand off to `/story-short-write` to write from a chosen direction.
