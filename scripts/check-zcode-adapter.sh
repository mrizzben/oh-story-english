#!/usr/bin/env bash
# Deterministic checks for the ZCode plugin and story-setup deployment surface.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

fail() { echo "FAIL: $*" >&2; exit 1; }
assert_file() { [ -f "$1" ] || fail "required file missing: $1"; }
assert_dir() { [ -d "$1" ] || fail "required directory missing: $1"; }
assert_grep() { grep -Eq "$1" "$2" || fail "$3 ($2)"; }

ROOT="skills/story-setup/references/zcode"
HOOK="$ROOT/hooks/story_zcode_hook.js"
HOOK_CORE="skills/story-setup/references/templates/hooks/story_hook_core.js"

echo "ZCode adapter check"
echo "==================="
echo "Repo: $REPO_ROOT"

for file in \
  .zcode-plugin/plugin.json \
  marketplace.json \
  "$ROOT/AGENTS.md.tmpl" \
  "$ROOT/config.json.patch" \
  "$ROOT/hooks/hooks.json" \
  "$HOOK" \
  "$HOOK_CORE" \
  scripts/generate-zcode-agents.py \
  scripts/test-zcode-agents.py; do
  assert_file "$file"
done
assert_dir "$ROOT/agents"

for file in .zcode-plugin/plugin.json marketplace.json "$ROOT/config.json.patch" "$ROOT/hooks/hooks.json"; do
  python3 -m json.tool "$file" >/dev/null
done
node --check "$HOOK"
node --check "$HOOK_CORE"
# Verify ZCode plugin direct execution resolves canonical story_hook_core.js without a sibling copy.
printf '{"tool_name":"Write","tool_input":{"file_path":"notes.md"}}\n' | node "$HOOK" pre-tool-prose-guard >/dev/null
echo "  OK JSON/JavaScript syntax (and direct plugin hook core resolution)"

python3 - <<'PY'
import json
from pathlib import Path

plugin = json.loads(Path('.zcode-plugin/plugin.json').read_text())
assert plugin['commands'] == 'skills/story-setup/references/zcode/commands'
assert plugin['agents'] == 'skills/story-setup/references/zcode/agents'
assert plugin['hooks'] == 'skills/story-setup/references/zcode/hooks/hooks.json'
for key in ('channels', 'lspServers', 'outputStyles', 'settings'):
    assert key not in plugin, f'non-runnable ZCode component declared: {key}'

market = json.loads(Path('marketplace.json').read_text())
assert market['version'] == 1
PY
# Both catalog paths vs both native manifests (#390) and the exact root skill set are
# checked by check-plugin-packaging.py, which check-claude-adapter.sh runs in the same CI job.
echo "  OK native plugin/marketplace manifest"

python3 - <<'PY'
import re
from pathlib import Path

skills = sorted(Path('skills').glob('*/SKILL.md'))
commands = sorted(Path('skills/story-setup/references/zcode/commands').glob('*.md'))
expected = {p.parent.name for p in skills}
assert {p.stem for p in commands} == expected

for skill in skills:
    text = skill.read_text(encoding='utf-8')
    front = text.split('---', 2)[1]
    name = re.search(r'^name:\s*["\']?([^"\'\n]+)', front, re.M)
    desc = re.search(r'^description:\s*(.+)$', front, re.M)
    assert name and name.group(1).strip() == skill.parent.name, skill
    assert desc, f'{skill}: missing description'
    value = desc.group(1).strip().strip('"\'')
    assert len(value) <= 1024, f'{skill}: description too long'

allowed = {'description', 'argument-hint', 'allowed-tools', 'model', 'skills', 'disable-noninteractive'}
for command in commands:
    assert re.fullmatch(r'[a-z0-9][a-z0-9_:-]{0,63}', command.stem), command
    text = command.read_text(encoding='utf-8')
    assert text.startswith('---\n'), command
    front, body = text.split('---', 2)[1:]
    keys = {line.split(':', 1)[0] for line in front.splitlines() if ':' in line}
    assert keys <= allowed, f'{command}: unsupported keys {keys - allowed}'
    assert 'description' in keys and 'skills' in keys
    assert '$ARGUMENTS' in body
PY
echo "  OK Skills + Commands (schema and one-to-one names; skill set pinned by check-plugin-packaging.py)"

python3 scripts/generate-zcode-agents.py --check
python3 scripts/test-zcode-agents.py
python3 - <<'PY'
import importlib.util
from pathlib import Path

root = Path('skills/story-setup/references/zcode/agents')
expected = {
    'chapter-extractor', 'character-designer', 'consistency-checker',
    'narrative-writer', 'story-architect', 'story-explorer', 'story-researcher',
}
files = sorted(root.glob('*.md'))
assert {path.stem for path in files} == expected

generator_path = Path('scripts/generate-zcode-agents.py')
spec = importlib.util.spec_from_file_location('zcode_agent_generator_check', generator_path)
assert spec and spec.loader
module = importlib.util.module_from_spec(spec)
spec.loader.exec_module(module)

allowed = {'name', 'description', 'model', 'tools', 'disallowedTools', 'maxTurns', 'injectAgentsMd'}
for path in files:
    meta, body = module.parse_frontmatter(path.read_text(encoding='utf-8'))
    assert set(meta) <= allowed, (path, set(meta) - allowed)
    assert {'name', 'description', 'model', 'tools', 'maxTurns', 'injectAgentsMd'} <= set(meta), path
    assert meta['name'] == path.stem
    assert meta['model'] == 'inherit'
    assert meta['injectAgentsMd'] == 'false', (path, meta.get('injectAgentsMd'))
    assert module.parse_tool_list(meta['tools'], 'tools'), path
    assert 'hooks' not in meta
    assert '.claude/skills/' not in body and 'current Claude deployment' not in body
    assert 'Agent(subagent_type' not in body

for name in ('consistency-checker', 'story-explorer'):
    meta, _ = module.parse_frontmatter((root / f'{name}.md').read_text(encoding='utf-8'))
    assert module.parse_tool_list(meta['tools'], 'tools') == {'Read', 'Glob', 'Grep'}
    assert module.parse_tool_list(meta['disallowedTools'], 'disallowedTools') == {'Write', 'Edit', 'Bash'}

chapter = (root / 'chapter-extractor.md').read_text(encoding='utf-8')
assert 'does not provide Claude inline-hook per-agent write isolation' in chapter
assert 'You may only Write/Edit the single caller-specified' in chapter
PY
echo "  OK plugin Agents (7 generated roles; bounded tools; no Claude-only inline hooks)"

python3 - <<'PY'
import json
from pathlib import Path

supported = {'SessionStart', 'UserPromptSubmit', 'PreToolUse', 'PermissionRequest', 'PostToolUse', 'PostToolUseFailure', 'Stop'}
# Event -> allowed handlers. Checking handler names only as a set ("the name is in the allowlist")
# would let a copy-paste block where args[1] was not changed through: e.g. SessionStart wired to
# post-tool-prose-check. story_zcode_hook.js dispatches only on process.argv[2] and never compares
# hook_event_name, so at runtime the session start silently injects no context and the after-write
# check receives the wrong payload and reports nothing. Lock the mapping per event.
EVENT_HANDLERS = {
    'SessionStart': {'session-start'},
    'PreToolUse': {'pre-tool-prose-guard', 'pre-tool-commit-advisory'},
    'PostToolUse': {'post-tool-prose-check'},
}
plugin = json.loads(Path('skills/story-setup/references/zcode/hooks/hooks.json').read_text())['hooks']
config = json.loads(Path('skills/story-setup/references/zcode/config.json.patch').read_text())['hooks']
assert config['enabled'] is True
assert set(plugin) == set(EVENT_HANDLERS)
assert set(config['events']) == set(plugin)
assert set(plugin) <= supported

def flatten(events):
    # Keep the event name alongside each hook: without the event key no handler can be tied back to its event.
    return [(event, hook) for event, groups in events.items() for group in groups for hook in group['hooks']]

plugin_hooks = flatten(plugin)
workspace_hooks = flatten(config['events'])
assert len(plugin_hooks) == len(workspace_hooks) == 4
expected_routes = {(event, handler) for event, handlers in EVENT_HANDLERS.items() for handler in handlers}
# Check both registrations independently: changing only hooks.json without config.json.patch (or
# vice versa) must also fail; the two are maintained by hand, and sync-shared-assets.py deliberately
# excludes hooks.json from byte-parity checks.
for source, pairs in (('hooks.json', plugin_hooks), ('config.json.patch', workspace_hooks)):
    for event, hook in pairs:
        assert set(hook) <= {'type', 'command', 'args', 'timeoutMs'}
        assert hook['type'] == 'process' and hook['command'] == 'node'
        assert hook['args'][1] in EVENT_HANDLERS[event], (
            f'{source}: {event} routed to the wrong handler', hook['args'][1], sorted(EVENT_HANDLERS[event]))
    routes = {(event, hook['args'][1]) for event, hook in pairs}
    assert routes == expected_routes, (
        f'{source}: event -> handler registration drift', sorted(expected_routes - routes), sorted(routes - expected_routes))
post_groups = plugin['PostToolUse']
assert len(post_groups) == 1 and post_groups[0]['matcher'] == 'Bash|Write|Edit|ApplyPatch'
# Routing test (guards against the "call the runner directly, bypassing the matcher" false green):
# the pre-tool-prose-guard matcher must match between plugin and workspace config and route every
# tool test-zcode-hooks feeds it -- including ApplyPatch (apply-patch prose targets must actually
# reach the handler through the matcher, not merely be blockable via a direct runner call).
import re
def prose_guard_matcher(events):
    for group in events['PreToolUse']:
        if any(h['args'][1] == 'pre-tool-prose-guard' for h in group['hooks']):
            return group['matcher']
    return None
mc = prose_guard_matcher(config['events'])
mp = prose_guard_matcher(plugin)
assert mc is not None and mc == mp, ('pre-tool-prose-guard matcher drift between config and plugin', mc, mp)
for tool in ('Bash', 'Write', 'Edit', 'ApplyPatch'):
    assert re.search(mc, tool), ('pre-tool-prose-guard matcher does not route tool', tool, mc)
for _event, hook in plugin_hooks:
    assert hook['args'][0].startswith('${ZCODE_PLUGIN_ROOT}/')
for _event, hook in workspace_hooks:
    assert hook['args'][0] == '${ZCODE_PROJECT_DIR}/.zcode/hooks/story_zcode_hook.js'
PY
echo "  OK supported events + strict process-hook shape"

if grep -RqsE 'PreCompact|PostCompact|SessionEnd|SubagentStop|Notification' "$ROOT/hooks" "$ROOT/config.json.patch"; then
  fail "ZCode adapter contains unsupported hook events"
fi
[ ! -e "$ROOT/rules" ] || fail "ZCode has no .zcode/rules discovery surface"

assert_grep '\$story-long-write|\$story-setup' "$ROOT/AGENTS.md.tmpl" 'ZCode AGENTS template must document $skill invocation'
assert_grep 'target_cli = zcode|target_cli.*zcode' skills/story-setup/SKILL.md "story-setup must document zcode target_cli"
assert_grep 'references/deploy-zcode\.md' skills/story-setup/SKILL.md "story-setup entry must route zcode to its deploy file"
assert_grep 'references/zcode/config\.json\.patch' skills/story-setup/references/deploy-zcode.md "story-setup manifest missing ZCode config patch"
# Composite-install verification proxy (no ZCode runtime in CI): plugin manifest and workspace config
# register the same hooks, so the deployment algorithm must record that they are mutually exclusive
# (skip the config hooks merge when the plugin is installed); otherwise PreToolUse/PostToolUse fire twice.
assert_grep 'Mutually exclusive hooks' skills/story-setup/references/deploy-zcode.md "story-setup must document the plugin/workspace hooks mutex (skip config hooks merge when plugin installed, avoid double-firing)"
assert_grep 'config_project_hooks_ignored' skills/story-setup/references/deploy-zcode.md "story-setup must document that ZCode 3.7+ ignores project-level .zcode/config.json hooks unless plugin or user-level config is used"
assert_grep 'injectAgentsMd: false' skills/story-setup/references/deploy-zcode.md "story-setup must document injectAgentsMd: false for ZCode plugin subagents"
assert_grep '\.zcode/skills/story-setup/references/agent-references' skills/story-setup/references/deploy-zcode.md "story-setup missing ZCode reference path"
assert_grep 'updated plugin copy' skills/story-setup/references/deploy-zcode.md "ZCode upgrade must choose the updated plugin setup, not its workspace snapshot"
assert_grep 'updated plugin copy' skills/story-setup/UPGRADING.md "ZCode upgrade guide must explain the setup source priority"

python3 - <<'PY'
from pathlib import Path

# Markdown is the runtime contract: prevent an old host-version check from bypassing actual plugin
# registration state again.
for skill in ('story', 'story-long-write', 'story-short-write', 'story-long-analyze', 'story-import', 'story-deslop', 'story-review'):
    path = Path('skills') / skill / 'SKILL.md'
    text = path.read_text(encoding='utf-8')
    lower = text.lower()
    assert 'zcode' in lower and 'plugin' in lower and 'register' in lower, path
    assert 'ZCode 3.3.4' not in text, f'{path}: stale fixed-version solo routing'
deep = Path('skills/story-import/references/deep-analysis.md').read_text(encoding='utf-8')
assert 'or ZCode' not in deep, 'import must not override capability detection with host-based solo'
PY

echo "  OK deployment instructions + explicit capability boundaries"
echo ""
echo "OK: ZCode adapter checks passed"
