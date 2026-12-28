# scripts/bench — Real-Session Benchmarks

Every change to the writing loop has to pass this benchmark: the same frozen books, the same cases, real CLI sessions writing chapters end to end, comparing elapsed time, tokens, and prose metrics between versions. Decision background is in `.agents/notes/implemented/architecture/2026-12-24-english-market-revamp.md`.

Only tooling belongs in the repo; fixtures, host credentials, and run artifacts stay outside it (default `~/.oh-story-bench`, overridable with `BENCH_HOME`) and are never committed.

## Directory Layout

```
$BENCH_HOME/
  hosts.json              executable, model, and credential file paths per host (not the secrets themselves)
  fixtures/<name>/        frozen book directory, copied into `novels/{Book}/` (settings, outline, manuscript, optional tracking)
  pkg/<version>/          package exported by deploy.py export
  runs/<batch>/           run.py output: meta.json, per-turn session logs, isolated HOME, project snapshot
```

`hosts.json` looks like this:

```json
{
  "claude-code": {"bin": "<claude executable>", "model": "<model name>", "path": "<PATH containing node>",
                  "env": {"ANTHROPIC_BASE_URL": "..."}, "env_files": {"ANTHROPIC_AUTH_TOKEN": "<secret file>"}},
  "codex": {"bin": "<codex executable>", "model": "gpt-5.6-sol", "inherit_env": true,
            "env": {"CODEX_HOME": "~/.oh-story-bench/codex-home"}}
}
```

Codex hosts **must** use a separate `CODEX_HOME`: the directory contains only a symlink to `~/.codex/auth.json` and a minimal `config.toml` (model only). Using `~/.codex` directly inherits the user's plugins (computer-use, browser), `notify` hooks, and global skills — both polluting measurements and letting benchmark sessions operate the user's computer. `run.py` refuses to run if it is missing or points at `~/.codex`.

## Scripts

| Script | What it does |
|---|---|
| `deploy.py export --ref <git ref> --out <directory>` | Exports `skills/` and contract files for a version from git |
| `deploy.py deploy --pkg <package> --host claude-code\|codex --proj <project>` | Deterministically deploys the story-setup manifest (skills, agents, hooks, rules, entry documents, deployment sentinel) without invoking a model |
| `run.py --case <case> --pkg <package> --host <host> --out <runs directory> [--label <label>]` | Copies the fixture, deploys, runs `git init`, and drives real sessions through the turns in `cases.json`; answers author questions with `follow_up` until enough chapters are committed |
| `judge.py [--judge agy\|claude\|codex] coverage\|pairwise ...` | Judge (default: Gemini on Antigravity; must differ in model family from the writer) checks beat-by-beat whether plot beats landed and lists unauthorized additions; pairwise blind review swaps order and only counts a win when both orders agree; if the two outlines differ, each version gets its own outline |
| `compare.py --base ... --cand ... --coverage ... --pairwise ...` | Summarizes efficiency and quality for two versions and returns pass/fail against the non-inferiority gates |
| `metrics.py <run directory>... [--table] [--tell <tell repo>]` | Wall time per chapter, total input/output tokens, main-session calls, tool calls, subagent spawns, peak context, compactions; visible words per chapter, first-check verdict, detector hits; with `--tell`, adds the count of human-range out-of-range items |

`--tell` is optional; when given, it must point to an external private repository that contains `detectors/human_ref_check.py`.

Claude Code hosts use an isolated HOME by default: session and subagent transcripts land under `<run>/home/.claude/projects/`, where `metrics.py` reads tokens. The isolated HOME only suits third-party endpoints that pass credentials through `env_files`; for a locally logged-in Claude, set `"real_home": true` in hosts.json: it reuses the real HOME for credentials, blocks user-level settings, plugins, and CLAUDE.md with `--setting-sources project,local`, and copies transcripts into the run directory after each turn. Codex hosts use a separate CODEX_HOME (reusing the login), and take tokens from `turn.completed` events in the `--json` output.

## Cases

Each case in `cases.json` specifies a fixture, a book directory relative to the project root, the number of chapters to commit, the first-turn prompt, and the author follow-up line. Current cases:

- `smoke`: open the project with no chapter target (checks startup only)
- `mid-daily`: 3 daily chapters after chapter 21 of a demo book (mature project, tracking, benchmarks)
- `open-fantasy`, `open-romance`: new books starting from chapter 1 (opening chapters and first tracking initialization)

## How to Reach a Quality Verdict

Efficiency metrics can be compared directly; “the prose got better/worse” cannot be decided from this directory's counts alone. For a quality verdict, follow a pre-registered protocol: freeze the protocol and analysis scripts before collecting data; switch judge model families; blind-review a single copy; and make the primary metric something countable.
