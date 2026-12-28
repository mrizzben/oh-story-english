#!/usr/bin/env bash
# test-opencode-cli-e2e.sh — real OpenCode 2.x CLI e2e for project-local story setup assets.
#
# Not just "are the files there": whether the plugin is actually loaded by the runtime
# (plugin.list state active) and whether hooks actually take effect are verified on the real
# OpenCode runtime. Hooks are driven by opencode-mock-llm.mjs — the mock model issues scripted tool
# calls, asserting on-disk results and what the model actually receives from tool results. All
# queries go through the background service, which is started from a directory outside the project
# (service process cwd != project) to cover the regression where the plugin must locate the project
# from ctx.location instead of process.cwd().
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
ROOT="$REPO_ROOT/skills/story-setup/references/opencode"
TMP_ROOT="$(mktemp -d "${TMPDIR:-/tmp}/ohstory-opencode-e2e.XXXXXX")"
TMP_ROOT="$(cd "$TMP_ROOT" && pwd -P)"
CLI_HOME="$TMP_ROOT/home"
PROJECT="$TMP_ROOT/project"
MOCK_LOG="$TMP_ROOT/mock-requests.jsonl"
MOCK_SCRIPT="$TMP_ROOT/mock-script.json"
MOCK_PID=""

fail() { echo "FAIL: $*" >&2; exit 1; }

if ! command -v opencode >/dev/null 2>&1; then
  fail "opencode CLI not found on PATH. Install OpenCode 2.x with: npm install -g @opencode/cli"
fi

run_opencode() {
  HOME="$CLI_HOME" \
    XDG_CONFIG_HOME="$CLI_HOME/.config" \
    XDG_DATA_HOME="$CLI_HOME/.local/share" \
    XDG_CACHE_HOME="$CLI_HOME/.cache" \
    XDG_STATE_HOME="$CLI_HOME/.local/state" \
    command opencode "$@"
}

cleanup() {
  run_opencode service stop >/dev/null 2>&1 || true
  if [ -n "$MOCK_PID" ]; then kill "$MOCK_PID" 2>/dev/null || true; wait "$MOCK_PID" 2>/dev/null || true; fi
  rm -rf "$TMP_ROOT"
}
trap cleanup EXIT

mkdir -p "$CLI_HOME/.config/opencode"

VERSION="$(run_opencode --version 2>&1 | head -1)"
MAJOR="$(printf '%s\n' "$VERSION" | sed -nE 's/^[^0-9]*([0-9]+)\.[0-9]+\.[0-9]+.*/\1/p')"
[ -n "$MAJOR" ] && [ "$MAJOR" -ge 2 ] || fail "OpenCode 2.x required, got: $VERSION"

echo "OpenCode CLI E2E"
echo "================"
echo "Repo: $REPO_ROOT"
echo "OpenCode: $(command -v opencode) ($VERSION)"

# The background service listens on a fixed port by default; when another OpenCode service on the
# developer machine holds it, the isolated HOME service cannot start and requests retry forever.
# First pin an idle port for the isolated HOME, then start the service from a directory outside
# the project; every request afterward reuses it.
SERVICE_PORT="$(python3 -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1]); s.close()')"
run_opencode service set port "$SERVICE_PORT" >/dev/null
(cd "$CLI_HOME" && run_opencode api GET /api/info >/dev/null)

# GET a location-scoped list endpoint, waiting until data is non-empty (location plugins become
# ready asynchronously; the first request may be empty). OpenCode 2.x loads skills, plugins and
# commands asynchronously: the first non-empty response may contain only built-in entries before
# the repo's arrive (same version in CI can be stale or not). So wait until all ids/names listed in
# $3 (comma-separated) appear; after 30 seconds hand the last result to the check below, which
# reports exactly what is missing.
api_list() {
  local directory="$1" out="$2" require="$3"; shift 3
  local attempt
  for attempt in $(seq 1 30); do
    if run_opencode api "$@" -H "x-opencode-directory:$directory" >"$out" 2>"$out.err" &&
      python3 -c '
import json, sys
data = json.load(open(sys.argv[1])).get("data")
items = [item for item in data or [] if isinstance(item, dict)]
have = {item.get("id") for item in items} | {item.get("name") for item in items}
need = {name for name in sys.argv[2].split(",") if name}
sys.exit(0 if items and need <= have else 1)
' "$out" "$require" 2>/dev/null; then
      return 0
    fi
    sleep 1
  done
  if python3 -c 'import json,sys; sys.exit(0 if json.load(open(sys.argv[1])).get("data") else 1)' "$out" 2>/dev/null; then
    return 0
  fi
  cat "$out" "$out.err" >&2 || true
  fail "OpenCode API returned no data: $*"
}

STORY_SKILLS="browser-cdp,story,story-cover,story-deslop,story-import,story-long-analyze,story-long-scan,story-long-write,story-publish,story-review,story-setup,story-short-analyze,story-short-scan,story-short-write"

echo "  Checking repo-local skill discovery"
api_list "$REPO_ROOT" "$TMP_ROOT/repo-skills.json" "$STORY_SKILLS" GET /api/skill
python3 - "$TMP_ROOT/repo-skills.json" "$REPO_ROOT" <<'PY'
import json
import sys
from pathlib import Path

expected = {
    "browser-cdp",
    "story",
    "story-cover",
    "story-deslop",
    "story-import",
    "story-long-analyze",
    "story-long-scan",
    "story-long-write",
    "story-publish",
    "story-review",
    "story-setup",
    "story-short-analyze",
    "story-short-scan",
    "story-short-write",
}

data = json.loads(Path(sys.argv[1]).read_text())["data"]
repo_root = Path(sys.argv[2]).resolve()
items = {item.get("name") or item.get("id"): item for item in data if isinstance(item, dict)}
missing = sorted(expected - set(items))
if missing:
    raise SystemExit(f"missing OpenCode-discovered story skills: {missing}")
for name in expected:
    location = items[name].get("path")
    if not isinstance(location, str):
        raise SystemExit(f"{name}: OpenCode output omitted skill path")
    actual = Path(location).resolve()
    wanted = (repo_root / "skills" / name / "SKILL.md").resolve()
    if actual != wanted:
        raise SystemExit(f"{name}: expected location {wanted}, got {actual}")
print(f"    OK {len(expected)} story skills discovered")
PY

# Match the story-setup deployment manifest: do not write opencode.json; the plugin relies on
# .opencode/plugins/ auto-discovery.
mkdir -p \
  "$PROJECT/.opencode/agents" \
  "$PROJECT/.opencode/commands" \
  "$PROJECT/.opencode/plugins/lib" \
  "$PROJECT/skills/story-setup/references"
node "$REPO_ROOT/skills/story-setup/scripts/generate-opencode-assets.mjs" \
  --opencode-dir "$PROJECT/.opencode" >/dev/null
cp "$ROOT/plugin.ts" "$PROJECT/.opencode/plugins/story-hooks.ts"
cp "$REPO_ROOT/skills/story-setup/references/templates/hooks/story_hook_core.js" "$PROJECT/.opencode/plugins/lib/story_hook_core.js"
cp "$ROOT/AGENTS.md.tmpl" "$PROJECT/AGENTS.md"
cp -R "$REPO_ROOT/skills/story-setup/references/agent-references" \
  "$PROJECT/skills/story-setup/references/agent-references"
git -C "$PROJECT" init -q

echo "  Checking deployed project plugin/commands/agents"
api_list "$PROJECT" "$TMP_ROOT/plugins.json" "oh-story.story-hooks" plugin.list
api_list "$PROJECT" "$TMP_ROOT/commands.json" "$STORY_SKILLS" GET /api/command
(cd "$PROJECT" && run_opencode debug agents >"$TMP_ROOT/agents.json")
python3 - "$TMP_ROOT" <<'PY'
import json
import sys
from pathlib import Path

tmp = Path(sys.argv[1])
plugins = json.loads((tmp / "plugins.json").read_text())["data"]
commands = json.loads((tmp / "commands.json").read_text())["data"]
agents = json.loads((tmp / "agents.json").read_text())

story = [item for item in plugins if item.get("id") == "oh-story.story-hooks"]
if not story:
    raise SystemExit("story-hooks plugin missing from plugin.list")
status = (story[0].get("state") or {}).get("status")
if status != "active":
    raise SystemExit(f"story-hooks plugin not active: {json.dumps(story[0], ensure_ascii=False)}")
if not str((story[0].get("source") or {}).get("path", "")).endswith("/.opencode/plugins/story-hooks.ts"):
    raise SystemExit(f"story-hooks loaded from unexpected source: {story[0].get('source')}")

expected_commands = {
    "browser-cdp",
    "story",
    "story-cover",
    "story-deslop",
    "story-import",
    "story-long-analyze",
    "story-long-scan",
    "story-long-write",
    "story-review",
    "story-setup",
    "story-short-analyze",
    "story-short-scan",
    "story-short-write",
}
expected_agents = {
    "chapter-extractor",
    "character-designer",
    "consistency-checker",
    "narrative-writer",
    "story-architect",
    "story-explorer",
    "story-researcher",
}
command_ids = {item.get("id") or item.get("name") for item in commands}
missing_commands = sorted(expected_commands - command_ids)
if missing_commands:
    raise SystemExit(f"missing OpenCode commands: {missing_commands}")
by_id = {item.get("id"): item for item in agents}
missing_agents = sorted(expected_agents - set(by_id))
if missing_agents:
    raise SystemExit(f"missing OpenCode agents: {missing_agents}")
for name in expected_agents:
    agent = by_id[name]
    if agent.get("mode") != "subagent":
        raise SystemExit(f"{name}: mode should be subagent, got {agent.get('mode')!r}")
    rules = agent.get("permissions") or []
    if {"action": "*", "resource": "*", "effect": "deny"} not in rules:
        raise SystemExit(f"{name}: native permissions did not load: {rules}")
if "read-only" not in by_id["story-explorer"].get("description", ""):
    raise SystemExit("story-explorer description did not load story content")

print(f"    OK story-hooks active, {len(expected_commands)} commands, {len(expected_agents)} agents")
PY

echo "  Checking plugin hooks on the real runtime (mock model)"
MOCK_LOG="$MOCK_LOG" MOCK_SCRIPT="$MOCK_SCRIPT" node "$SCRIPT_DIR/opencode-mock-llm.mjs" >"$TMP_ROOT/mock-port" &
MOCK_PID=$!
MOCK_PORT=""
for _ in $(seq 1 100); do
  MOCK_PORT="$(tr -d '[:space:]' <"$TMP_ROOT/mock-port")"
  [ -n "$MOCK_PORT" ] && break
  sleep 0.1
done
[ -n "$MOCK_PORT" ] || fail "mock model did not start"
cat >"$CLI_HOME/.config/opencode/opencode.json" <<JSON
{
  "\$schema": "https://opencode.ai/config.json",
  "providers": {
    "mock": {
      "name": "Mock",
      "package": "@opencode/ai/providers/openai-compatible",
      "settings": { "baseURL": "http://127.0.0.1:$MOCK_PORT/v1", "apiKey": "fixture" },
      "models": { "probe": { "name": "probe" } }
    }
  }
}
JSON
# A global config change makes the running service reload, avoiding the empty provider list from
# startup above.
run_opencode reload >/dev/null 2>&1 || true

mkdir -p "$PROJECT/book/manuscript" "$PROJECT/book/outline" "$PROJECT/book/tracking"
printf '# Writing Progress\n## Current Position\n' >"$PROJECT/book/tracking/context.md"
printf 'book\n' >"$PROJECT/.active-book"

# Have the mock model issue one scripted round of tool calls, then run one `opencode run`; the log
# keeps only the requests for this round.
run_case() {
  local label="$1" calls="$2" pid
  printf '%s\n' "$calls" >"$MOCK_SCRIPT"
  : >"$MOCK_LOG"
  (cd "$PROJECT" && run_opencode run --model mock/probe "$label" >"$TMP_ROOT/run.out" 2>"$TMP_ROOT/run.err") &
  pid=$!
  for _ in $(seq 1 120); do kill -0 "$pid" 2>/dev/null || break; sleep 1; done
  if kill -0 "$pid" 2>/dev/null; then
    kill "$pid" 2>/dev/null || true
    fail "$label: opencode run timed out"
  fi
  wait "$pid" || { cat "$TMP_ROOT/run.err" >&2; fail "$label: opencode run failed"; }
}

# Assert the last tool result content the model received matches the given regex.
assert_tool_result() {
  python3 - "$MOCK_LOG" "$1" "$2" <<'PY'
import json
import re
import sys

log, label, pattern = sys.argv[1:]
rows = [json.loads(line) for line in open(log, encoding="utf-8") if line.strip()]
results = [m for row in rows for m in row["body"].get("messages", []) if m.get("role") == "tool"]
if not results:
    raise SystemExit(f"{label}: model never received a tool result ({len(rows)} requests)")
content = results[-1].get("content")
text = content if isinstance(content, str) else json.dumps(content, ensure_ascii=False)
if not re.search(pattern, text):
    raise SystemExit(f"{label}: tool result did not match {pattern!r}: {text[:600]}")
PY
}

run_case block-write '[{"name":"write","arguments":{"path":"book/manuscript/chapter-001-opening.md","content":"Prose."}}]'
[ ! -e "$PROJECT/book/manuscript/chapter-001-opening.md" ] || fail "write without outline reached disk"
assert_tool_result block-write 'Blocked prose write: chapter 1 is missing an outline'

run_case block-shell '[{"name":"shell","arguments":{"command":"printf x > book/manuscript/chapter-002-bypass.md","description":"fixture"}}]'
[ ! -e "$PROJECT/book/manuscript/chapter-002-bypass.md" ] || fail "shell redirect without outline reached disk"
assert_tool_result block-shell 'Blocked prose write[\s\S]*Detected prose write target from Shell command'

run_case block-patch '[{"name":"patch","arguments":{"patchText":"*** Begin Patch\n*** Add File: book/manuscript/chapter-003-patch.md\n+Prose.\n*** End Patch\n"}}]'
[ ! -e "$PROJECT/book/manuscript/chapter-003-patch.md" ] || fail "patch without outline reached disk"
assert_tool_result block-patch 'Blocked prose write: chapter 3 is missing an outline'

# The outline must have content (at least 30 non-heading non-whitespace characters) before the
# prose guard allows writing.
printf '%s\n' '# Chapter 1 Outline' 'Ethan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.' >"$PROJECT/book/outline/chapter-001.md"
printf '{"schema_version": 4, "state_revision": 0, "last_committed_chapter": 0}\n' >"$PROJECT/book/tracking/_tracking-state.json"
printf '> Revision: 0\n' >"$PROJECT/book/tracking/context.md"
CALLS="$(python3 -c 'import json; print(json.dumps([{"name": "write", "arguments": {"path": "book/manuscript/chapter-001-opening.md", "content": "The streetlights flickered on one by one. " * 30 + "\nTODO fill in this scene"}}], ensure_ascii=False))')"
run_case after-write "$CALLS"
[ -s "$PROJECT/book/manuscript/chapter-001-opening.md" ] || fail "outlined write was blocked or not written"
assert_tool_result after-write 'Prose fallback check \(book/manuscript/chapter-001-opening\.md\)[\s\S]*placeholder marker \(TODO/TBD\)'
grep -q '\[story context\] Active book: book. Read book/tracking/context\.md before continuing long-form writing.' "$MOCK_LOG" ||
  fail "context hook did not inject session writing-context pointer into primary model request"

SHELL_CALLS="$(python3 -c 'import json; body = "The streetlights flickered on one by one. " * 30 + "\\nTODO fill in this scene\\n"; print(json.dumps([{"name": "shell", "arguments": {"command": f"printf \"%b\" \"{body}\" > book/manuscript/chapter-001-opening.md", "description": "fixture"}}], ensure_ascii=False))')"
run_case after-shell "$SHELL_CALLS"
assert_tool_result after-shell 'Prose fallback check \(book/manuscript/chapter-001-opening\.md\)[\s\S]*placeholder marker \(TODO/TBD\)'
echo "    OK write/shell/patch blocked without outline; outlined write & shell pass with after-write findings and session context"

SESSION_ID="$(cd "$PROJECT" && run_opencode session list --format json | python3 -c '
import json, sys
data = json.load(sys.stdin)
items = data.get("data", data) if isinstance(data, dict) else data
print(items[0]["id"])')"
: >"$MOCK_LOG"
run_opencode api session.compact --param "sessionID=$SESSION_ID" -d '{}' -H "x-opencode-directory:$PROJECT" >/dev/null
compacted=""
for _ in $(seq 1 60); do
  if grep -q 'Pre-Compact Summary' "$MOCK_LOG" 2>/dev/null; then compacted=1; break; fi
  sleep 1
done
[ -n "$compacted" ] || fail "compaction request never reached the model"
grep -q 'Writing context: book/tracking/context.md' "$MOCK_LOG" ||
  fail "compaction hook did not resolve the project from ctx.location"
echo "    OK compaction request carries the writing-context pointer"

echo ""
echo "OK: OpenCode CLI E2E passed"
