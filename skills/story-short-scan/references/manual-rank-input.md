# Manual rank input format

Use this format for samples copied from a website, screenshot, email or chart export. Normalize entries before analysis so every source can be read the same way.

```markdown
# Amazon Kindle Short Reads · Short Stories
### #1 Title of the Story
*Author Name · Romance · 1,800 words · 4.4 rating · 120 reviews*

### #2 Another Title
*Another Author · Thriller · 6,500 words · 4.2 rating · 80 reviews*

**Tags:** revenge, small town, holiday
```

Rules:

- First line: `# {Market} · {Chart or list}`. Use consistent English market names.
- One story entry starts with `### #{rank} {Title}`.
- The next line is italic metadata: author, genre, length in words, then platform-reported metrics as `number + metric label`. Write only numbers the source shows; use `unknown` when a field is absent.
- Optional `**Tags:**` line for tags, tropes or keywords.
- Keep the date in the run directory name (`scans/YYYYMMDD/`) and store source links in working notes, not in the author report.
- Do not mix entries from different dates in one run directory; create a new date directory instead.
