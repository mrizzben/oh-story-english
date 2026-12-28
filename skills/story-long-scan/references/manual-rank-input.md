# Manual rank input format

Use this format for samples copied from a website, screenshot, email or chart export. Normalize entries before analysis so every source can be read the same way.

```markdown
# Royal Road · Rising Stars
### #1 Title of the Book
*Author Name · Progression Fantasy · Ongoing · 120k words · 4.8 rating · 3.5k followers · 1.2k favorites*

### #2 Another Title
*Another Author · Romance · Completed · 85k words · 4.6 rating · 900 followers*

**Tags:** slow burn, enemies to lovers
```

Rules:

- First line: `# {Platform} · {Chart name}`. Use the English platform names from the chosen platform reference.
- One book entry starts with `### #{rank} {Title}`.
- The next line is italic metadata: author, genre, status, word count, then platform-reported metrics as `number + metric label`. Write only numbers the source actually shows; use `unknown` when a field is not shown.
- Optional `**Tags:**` line lists the platform tags or keywords.
- Keep the original date in the run directory name (`scans/YYYYMMDD/`) and mention the source URL or screenshot in your working notes, not in the author report.
- Do not merge entries from different dates into the same run directory; open a new date directory instead.
