# Author Memory Protocol

> Who reads: long- and short-form main sessions when managing author preferences, or when planning or revising needs to check author memory; during prose drafting the assembly script queries it instead, so do not read it.

Stores creative preferences the author has explicitly stated that can be reused across sessions. Only confirmed entries are stored; pending or conflicting candidates are not. Novel facts still go into settings and tracking.

## Boundaries and Priority

From highest to lowest: 1. Safety, authorization, platform delivery, word count, and file protocol (sentence-length, POV, rhetoric, and punctuation preferences are not hard restrictions) → 2. Explicit requirements of the current request → 3. This book's `settings/style.md`, genre positioning, chapter outlines, and settings → 4. This book's author memory → 5. Genre / workflow / global author memory → 6. Benchmarks and general methods. Lower priorities only fill gaps; they do not change novel facts, review standards, or plot intent.

## Storage and Routing

Two levels: `{workspace}/.story/author-memory/` stores global / genre / workflow (IDs `AP`); `{book}/.story/author-memory/` stores book (IDs `BP`; when the book root is the workspace itself, the book-level store uses a `book/` subdirectory). `_author-memory-state.json` is the primary state; `author-profile.md` and `change-log.md` are generated from it; do not hand-edit (hand edits report `drift_warnings` on `check`). Generated views use English labels: `# Author Profile`, `# Author Memory Change Log`, kind titles `Prose & Voice`, `Story Design`, `Workflow`, `Delivery Format`, `Collaboration`, scope labels `Global`, `Genre`, `Book`, `Workflow`, and pending view `pending.md`.

- `--workspace` is mandatory (the directory containing the multi-book root / `.active-book` / `novels/` / `short-stories/` / `deconstructions/`; never pass the user's home directory; for a standalone short story not in a workspace, pass the short-story directory). When the book is involved, also pass `--book-root`.
- `forget` routes by `item_id`; `remember` and `replace` route by `scope.level`. `replace` does not cross levels: a book-level exception is stored directly with `remember` as book; changing a global rule for this book uses `forget` + `remember`.

## Querying

Only active entries are queried. Long-form prose drafting queries via the assembly script; otherwise query once when needed and hand only the output `lines` (max 2048B, packed by importance → book exceptions → most recently updated) to the executor. When `omitted_ids` is non-empty, tell the author in plain language using `omitted_summaries` verbatim and suggest "organize author memory":

| Task | `--kind` | Handed to |
|---|---|---|
| First draft / continuation | `prose_style` + `story_design` | Main session and prose agent |
| Deslop / rewrite | `prose_style` | Main session and rewrite agent |
| Settings / outline | `story_design` + `workflow` + `interaction` | Main session |
| Review prep | `delivery` + `interaction` + necessary `prose_style` | Main session |

## What to Store and How

Store only habits the author explicitly stated; never infer:

| What the author said | Handling |
|---|---|
| Stable, clearly scoped statements such as "from now on" or "I always..." | Store with `source=explicit_user` |
| Explicit acceptance of a long-term practice proposed by the assistant | Store with `source=accepted_suggestion` |
| Sounds long-term but the scope is vague | Ask first: "From now on? Only for this book, or everywhere?" Confirm before storing |
| Contradicts an existing habit | Ask whether to replace the old one (`replace`) or treat this as a one-time exception (follow this time only) |
| One-off request, inferred pattern from a finished draft, novel setting or plot fact | Do not store |

`quote` is verbatim; `assertion` is one sentence (≤120B; overlong only `warnings`); exceptions go in the same entry; background goes in `reason`. `scope.level`: `book | genre | workflow | global`; `kind`: `prose_style | story_design | workflow | delivery | interaction`; `confidence` / `importance`: `low | medium | high`; `source`: `explicit_user | accepted_suggestion | manual`.

## Changing, Forgetting, and Organizing

- Same-scope revision uses `replace`; withdrawal uses `forget`.
- **Organize**: when the author asks, when a habit was missed, or when `author-profile.md` > 12288B / `change-log.md` > 24576B (both soft warnings; hard cap 65536B per view, 2MB for state JSON), read both levels' `author-profile.md`, propose merging synonymous entries (`replace`), retiring stale entries (`forget`), lowering importance, or shortening assertions; after approval, `record` each one. Old project-level "Book:" entries run `migrate --book-root` to move back to book level.

## Receipt to the Author

Only an `Author Memory Receipt` counts as remembered (do not mention IDs, bytes, prompt, kind, or scope). Reply with one plain-language sentence, for example: "Got it: dialogue in *{Title}* always uses double quotes; I'll follow that for this book, and you can tell me to change it anytime." Use plain language for `warnings` / `omitted_ids` to flag missed entries and suggest "organize author memory".

## Runtime Tools

Run the local copy from the current writing skill root:

```text
node {current skill root}/scripts/author_memory_commit.js record  --workspace {workspace} [--book-root {book-dir}] --input {workspace}/.story/work/author-memory-event.json
node {current skill root}/scripts/author_memory_commit.js query   --workspace {workspace} [--book-root {book-dir}] --kind {kind} (mandatory, repeatable) [--genre {genre}] [--workflow {workflow}]
node {current skill root}/scripts/author_memory_commit.js migrate --workspace {workspace} --book-root {book-dir}
node {current skill root}/scripts/author_memory_commit.js check   --workspace {workspace} [--book-root {book-dir}] [--strict]
```

- Each remember / change / forget is a single `record` event (reads the revision automatically; initializes on first use); write the event JSON in `{workspace}/.story/work/` and delete it after success. The same `event_id` with the same content is idempotent; different content errors; `warnings` do not block writes; if you have a receipt, do not retry with a new `event_id`.
- `migrate` moves old project-level book entries (safe to rerun); `check` verifies derived views; drift defaults to exit 0 with `drift_warnings` (add `--strict` to block).

## Event Format

```json
{
  "schema_version": 1,
  "event_id": "conversation-2026-08-25-message-42",
  "operation": {
    "action": "remember",
    "preference": {
      "kind": "prose_style",
      "scope": {"level": "global", "value": null},
      "assertion": "Keep dialogue short and let action carry the emotion instead of long explanations.",
      "quote": "From now on, keep dialogue shorter and put the emotion in the action. Don't have characters explain things at length.",
      "source_ref": "conversation:2026-08-25",
      "source": "explicit_user",
      "confidence": "high",
      "importance": "high",
      "reason": "Author explicitly stated a long-term preference using 'from now on'."
    }
  }
}
```

For a book entry, `scope.value` holds the book title (taken from the folder name the first time). For replace or forget, swap `operation` (pass `--book-root` for `BP` IDs):

```json
{"action":"replace","old_ids":["AP001"],"preference":{"kind":"prose_style","scope":{"level":"global","value":null},"assertion":"Allow longer probing exchanges in dialogue from now on, but avoid explaining the setting","quote":"...","source_ref":"conversation:2026-08-25","source":"explicit_user","confidence":"high","importance":"high","reason":"Author explicitly replaces the earlier global rule"}}
{"action":"forget","item_id":"AP003","quote":"Forget that preference.","reason":"Author explicitly withdrew it"}
```
