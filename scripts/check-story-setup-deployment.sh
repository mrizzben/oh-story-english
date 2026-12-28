#!/bin/bash
# check-story-setup-deployment.sh — story-setup deployment/runtime regression checks
# Covers hook lib deployment, reference bundle integrity, root-aware hooks,
# short-project non-mutation, commit-hook self-gating, and deployed-behavior anchors.
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "$0")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
SKILL_DIR="$REPO_ROOT/skills/story-setup"
HOOKS_DIR="$SKILL_DIR/references/templates/hooks"
AGENT_REFS_DIR="$SKILL_DIR/references/agent-references"
SKILL_FILE="$SKILL_DIR/SKILL.md"
# The entrypoint keeps only the shared flow; each host's deployment manifest/algorithm/validation
# lives in references/deploy-<target_cli>.md, and the entrypoint reads only one per host.
DEPLOY_HOSTS="claude-code opencode codex antigravity zcode openclaw reasonix generic"
deploy_file() { printf '%s/references/deploy-%s.md' "$SKILL_DIR" "$1"; }
DEPLOY_CLAUDE="$(deploy_file claude-code)"
DEPLOY_OPENCODE="$(deploy_file opencode)"
DEPLOY_CODEX="$(deploy_file codex)"
DEPLOY_ANTIGRAVITY="$(deploy_file antigravity)"
DEPLOY_ZCODE="$(deploy_file zcode)"
DEPLOY_OPENCLAW="$(deploy_file openclaw)"
DEPLOY_REASONIX="$(deploy_file reasonix)"
DEPLOY_GENERIC="$(deploy_file generic)"
SETTINGS_FILE="$SKILL_DIR/references/templates/settings-hooks.json"
CLAUDE_MERGE="$SKILL_DIR/scripts/merge-hooks.js"
COPY_PATH_SAFETY="$SKILL_DIR/scripts/copy-path-safety.js"
TMP_DIR="$(mktemp -d)"
CURRENT_AGENTS_VERSION="$(node -e 'process.stdout.write(String(require(process.argv[1]).agents_version))' "$SCRIPT_DIR/current-contract.json")"
CURRENT_SETUP_VERSION="$(node -e 'process.stdout.write(String(require(process.argv[1]).setup_skill_version))' "$SCRIPT_DIR/current-contract.json")"
PREVIOUS_AGENTS_VERSION=$((CURRENT_AGENTS_VERSION - 1))
NEXT_AGENTS_VERSION=$((CURRENT_AGENTS_VERSION + 1))

cleanup() {
  rm -rf "$TMP_DIR"
}
trap cleanup EXIT

fail() {
  echo "FAIL: $*" >&2
  exit 1
}

# The outline must have content (at least 30 non-heading, non-whitespace characters) before the
# prose guard allows writing; an empty file is blocked as an empty outline.
write_outline() { printf '%s\n' '# Chapter Outline' 'Ethan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.' > "$1"; }

assert_file() {
  [ -f "$1" ] || fail "required file missing: $1"
}

assert_grep() {
  local pattern="$1"
  local file="$2"
  local message="$3"
  grep -Eq "$pattern" "$file" || fail "$message ($file)"
}

assert_no_grep() {
  local pattern="$1"
  local file="$2"
  local message="$3"
  if grep -Eq "$pattern" "$file"; then
    fail "$message ($file)"
  fi
}

copy_hooks() {
  local root="$1"
  mkdir -p "$root/.claude"
  cp -R "$HOOKS_DIR" "$root/.claude/hooks"
  chmod +x "$root/.claude/hooks"/*.sh
}

copy_agent_refs() {
  local root="$1"
  mkdir -p "$root/.claude/skills/story-setup/references"
  cp -R "$AGENT_REFS_DIR" "$root/.claude/skills/story-setup/references/agent-references"
}

write_sentinel() {
  local root="$1"
  cat > "$root/.story-deployed" <<SENTINEL
deployed_at: 2026-05-24T00:00:00Z
agents_version: $CURRENT_AGENTS_VERSION
setup_skill_version: $CURRENT_SETUP_VERSION
target_cli: claude-code
resolver_strategy: project-local-skill-reference
references_dir: .claude/skills/story-setup/references/agent-references
SENTINEL
}

run_from_nested() {
  local root="$1"
  local event="$2"
  local nested="$root/nested/a/b"
  mkdir -p "$nested"
  (cd "$nested" && CLAUDE_PROJECT_DIR="$root" bash "$root/.claude/hooks/run-story-hook.sh" "$event")
}

run_from_nested_no_project_dir() {
  local root="$1"
  local event="$2"
  local nested="$root/nested/a/b"
  mkdir -p "$nested"
  (cd "$nested" && unset CLAUDE_PROJECT_DIR && bash "$root/.claude/hooks/run-story-hook.sh" "$event")
}

setup_git_repo() {
  local root="$1"
  git -C "$root" init -q
  git -C "$root" config user.email story-setup@example.invalid
  git -C "$root" config user.name story-setup-test
}

run_commit_hook_command() {
  local root="$1"
  local command_text="$2"
  (cd "$root" && CLAUDE_PROJECT_DIR="$root" STORY_COMMIT_COMMAND="$command_text" bash .claude/hooks/run-story-hook.sh pre-tool-commit-advisory 2>&1 || true)
}

assert_commit_warns() {
  local root="$1"
  local command_text="$2"
  local label="$3"
  local out
  out="$(run_commit_hook_command "$root" "$command_text")"
  echo "$out" | grep -q 'Story Commit Warnings' || fail "validate-story-commit did not warn for $label: $command_text"
  echo "$out" | grep -q 'prose hard-codes character attributes' || fail "validate-story-commit did not inspect staged markdown for $label"
}

echo "Story setup deployment check"
echo "============================"
echo "Repo: $REPO_ROOT"

# TS1 — Hook dependency completeness
assert_file "$HOOKS_DIR/run-story-hook.sh"
assert_file "$HOOKS_DIR/story_hook_core.js"
assert_file "$HOOKS_DIR/story_hook_cli.js"
runtime_artifacts="$(find "$HOOKS_DIR" -maxdepth 4 \( -path '*/.omc*' -o -name '.DS_Store' -o -name '*.tmp' -o -name '*.log' \) -print 2>/dev/null || true)"
[ -z "$runtime_artifacts" ] || fail "hook templates contain runtime artifacts that would be recursively deployed: $runtime_artifacts"
bash -n "$HOOKS_DIR/run-story-hook.sh" || fail "run-story-hook.sh bash syntax invalid"
if command -v node >/dev/null 2>&1; then
  node --check "$HOOKS_DIR/story_hook_core.js" || fail "story_hook_core.js node syntax invalid"
  node --check "$HOOKS_DIR/story_hook_cli.js" || fail "story_hook_cli.js node syntax invalid"
fi
assert_grep 'story_hook_cli\.js' "$HOOKS_DIR/run-story-hook.sh" "run-story-hook.sh must delegate to story_hook_cli.js"
assert_grep 'recursive' "$DEPLOY_CLAUDE" "Claude deploy file must require recursive hook deployment"
assert_grep 'run-story-hook\.sh' "$DEPLOY_CLAUDE" "Claude deploy file must mention run-story-hook.sh"
assert_grep 'story_hook_cli\.js' "$DEPLOY_CLAUDE" "Claude deploy file must mention story_hook_cli.js"
echo "  OK TS1 hook dependency completeness"

# TS1b — The SessionStart deployment self-check list must cover every hook file, and the
# settings-hooks.json event tokens must match the run-story-hook.sh / story_hook_cli.js allowlists.
python3 - "$HOOKS_DIR" "$SETTINGS_FILE" <<'PY' || fail "Claude hook self-check or event allowlist drifted"
import json, re, sys
from pathlib import Path

hooks_dir = Path(sys.argv[1])
settings = json.loads(Path(sys.argv[2]).read_text(encoding="utf-8"))["hooks"]
cli_text = (hooks_dir / "story_hook_cli.js").read_text(encoding="utf-8")
launcher_text = (hooks_dir / "run-story-hook.sh").read_text(encoding="utf-8")

m = re.search(r"const REQUIRED_HOOK_FILES = \[([^\]]+)\]", cli_text)
assert m, "story_hook_cli.js missing REQUIRED_HOOK_FILES"
listed = set(re.findall(r'"([^"]+)"', m.group(1)))
actual = {p.name for p in hooks_dir.iterdir() if p.is_file() and p.suffix in (".sh", ".js")}
assert listed == actual, f"REQUIRED_HOOK_FILES mismatch: listed={sorted(listed)}, actual={sorted(actual)}"

registered = []
for blocks in settings.values():
    for block in blocks:
        for h in block.get("hooks", []):
            cmd = h["command"]
            assert "/.claude/hooks/run-story-hook.sh " in cmd, cmd
            registered.append(cmd.rsplit(" ", 1)[-1])
assert len(registered) == len(set(registered)), f"duplicate Claude hook events: {registered}"

case_block = re.search(r'case[ \t]+"\$EVENT"[ \t]+in(.*?)esac', launcher_text, re.S)
assert case_block, "run-story-hook.sh missing EVENT case allowlist"
sh_tokens = set()
for arm in re.findall(r'^[ \t]*([a-z0-9|-]+)\)', case_block.group(1), re.M):
    sh_tokens.update(arm.split("|"))
cli_tokens = set(re.findall(r'command === "([a-z0-9-]+)"', cli_text)) - {"analysis-input-guard"}
assert sh_tokens == set(registered), f"launcher allowlist drift: {sh_tokens} vs {set(registered)}"
assert cli_tokens == set(registered), f"story_hook_cli allowlist drift: {cli_tokens} vs {set(registered)}"
PY
echo "  OK TS1b session-start self-check and event allowlists match all hook files"

# TS2a — Split per host: the entrypoint routes to each host's deploy file, and each file has a
# complete manifest/validation/report hint. A missing file or unrouted host leaves that host's
# author without deployment steps; a missing section drops that host's behavior.
for host in $DEPLOY_HOSTS; do
  host_file="$(deploy_file "$host")"
  assert_file "$host_file"
  assert_grep "references/deploy-$host\.md" "$SKILL_FILE" "story-setup entry must route target_cli $host to its deploy file"
  assert_grep "^# " "$host_file" "deploy file must have a title: $host"
  assert_grep "\`target_cli\` includes \`$host\`" "$host_file" "deploy file must state which target_cli reads it: $host"
  for section in '^## Deployment manifest' '^## Validation' '^## Installation report must mention'; do
    assert_grep "$section" "$host_file" "deploy file $host missing section: $section"
  done
  # The self-copy detector below recognizes deployment manifest tables by these two headers;
  # renaming a header would silently make the manifest row check a no-op.
  for header in 'Source path' 'Target path'; do
    assert_grep "$header" "$host_file" "deployment manifest header the self-copy detector keys on is missing in $host: $header"
  done
done
extra_deploy_files="$(find "$SKILL_DIR/references" -maxdepth 1 -name 'deploy-*.md' | wc -l | tr -d ' ')"
[ "$extra_deploy_files" = "8" ] || fail "story-setup must ship exactly 8 host deploy files, found $extra_deploy_files"
# Detect the current host from the runtime instead of asking; ask in plain language, and stop
# asking for the deploy location.
assert_grep 'ask the author only if it cannot be determined' "$SKILL_FILE" "story-setup must detect the current host before asking the author"
assert_no_grep 'let (?:the )?(?:user|author) choose the target environment' "$SKILL_FILE" "story-setup must not ask first-time authors to pick among all hosts when the host is detectable"
assert_no_grep 'AskUserQuestion' "$SKILL_FILE" "story-setup must not ask for the deploy location by default"
echo "  OK TS2a host deploy files"

# TS2 — Deployment checklist/manifest parseability
for group in 'templates/hooks/' 'templates/rules' 'templates/agents' 'agent-references' 'settings-hooks\.json' 'CLAUDE\.md' '\.story-deployed'; do
  assert_grep "$group" "$DEPLOY_CLAUDE" "deployment manifest missing asset group: $group"
done
assert_grep '\.agents-pending-restart' "$DEPLOY_CLAUDE" "Claude deploy must create the one-shot restart marker"
assert_file "$SKILL_DIR/references/openclaw/AGENTS.md.tmpl"
assert_file "$SKILL_DIR/references/generic/AGENTS.md.tmpl"
assert_file "$SKILL_DIR/references/reasonix/AGENTS.md.tmpl"
assert_file "$SKILL_DIR/references/zcode/AGENTS.md.tmpl"
assert_file "$SKILL_DIR/references/zcode/config.json.patch"
assert_file "$SKILL_DIR/references/zcode/hooks/hooks.json"
assert_file "$SKILL_DIR/references/zcode/hooks/story_zcode_hook.js"
assert_file "$SKILL_DIR/references/antigravity/rules/oh-story.md"
assert_file "$SKILL_DIR/references/antigravity/hooks/hooks.json"
assert_file "$SKILL_DIR/references/antigravity/hooks/story_antigravity_hook.js"
assert_file "$SKILL_DIR/scripts/agent-gen-utils.mjs"
assert_file "$SKILL_DIR/scripts/generate-antigravity-agents.mjs"
assert_file "$SKILL_DIR/scripts/generate-codex-agents.mjs"
assert_file "$SKILL_DIR/scripts/generate-opencode-assets.mjs"
assert_file "$SKILL_DIR/scripts/deploy-antigravity-skills.js"
assert_file "$SKILL_DIR/scripts/merge-hooks.js"
# OpenCode/Codex/Antigravity/ZCode share the single canonical story_hook_core.js under templates/hooks/
# and deploy it to each host's runtime hook directory (.opencode/plugins/lib/, .codex/hooks/, etc.).
assert_grep 'templates/hooks/story_hook_core\.js' "$DEPLOY_OPENCODE" "deployment manifest missing OpenCode shared prose-guard core"
assert_grep 'templates/hooks/story_hook_core\.js' "$DEPLOY_CODEX" "deployment manifest missing Codex shared prose-guard core"
assert_grep 'templates/hooks/story_hook_core\.js' "$DEPLOY_ANTIGRAVITY" "deployment manifest missing Antigravity shared prose-guard core"
assert_grep 'templates/hooks/story_hook_core\.js' "$DEPLOY_ZCODE" "deployment manifest missing ZCode shared prose-guard core"
assert_grep 'generate-codex-agents\.mjs' "$DEPLOY_CODEX" "Codex deploy doc must invoke deploy-time generate-codex-agents.mjs"
assert_grep 'generate-opencode-assets\.mjs' "$DEPLOY_OPENCODE" "OpenCode deploy doc must invoke deploy-time generate-opencode-assets.mjs"
assert_grep 'references/openclaw/AGENTS\.md\.tmpl' "$DEPLOY_OPENCLAW" "deployment manifest missing OpenClaw AGENTS template"
assert_grep 'OpenClaw skills-only' "$DEPLOY_OPENCLAW" "story-setup must document OpenClaw skills-only deployment"
assert_grep 'references/generic/AGENTS\.md\.tmpl' "$DEPLOY_GENERIC" "deployment manifest missing generic AGENTS template"
assert_grep 'Generic Web AI / other agent deployment' "$DEPLOY_GENERIC" "story-setup must document generic Web AI deployment"
assert_grep 'references/reasonix/AGENTS\.md\.tmpl' "$DEPLOY_REASONIX" "deployment manifest missing Reasonix AGENTS template"
assert_grep 'Reasonix skills-only' "$DEPLOY_REASONIX" "story-setup must document Reasonix skills-only deployment"
assert_grep '\.agents/skills -> \.\./skills' "$DEPLOY_REASONIX" "Reasonix deploy must link .agents/skills to skills/"
assert_grep 'references/zcode/AGENTS\.md\.tmpl' "$DEPLOY_ZCODE" "deployment manifest missing ZCode AGENTS template"
assert_grep 'target_cli = zcode' "$SKILL_FILE" "story-setup must detect ZCode projects"
assert_grep '\.zcode/config\.json' "$DEPLOY_ZCODE" "story-setup must document ZCode config merge"
assert_grep 'does not deploy.*\.zcode/agents' "$DEPLOY_ZCODE" "story-setup must document ZCode agent boundary"
# The three skills-only paths each document their AGENTS template in their own deploy file; they
# must not cross-reference each other's templates.
for pair in "openclaw:$DEPLOY_OPENCLAW" "reasonix:$DEPLOY_REASONIX" "generic:$DEPLOY_GENERIC"; do
  host="${pair%%:*}"; file="${pair#*:}"
  for other in openclaw reasonix generic zcode opencode codex; do
    [ "$other" = "$host" ] && continue
    assert_no_grep "references/$other/AGENTS\.md\.tmpl" "$file" "deploy-$host.md must not deploy the $other AGENTS template"
  done
done
assert_grep 'references_dir' "$SKILL_FILE" "sentinel references_dir must be documented"
assert_grep 'resolver_strategy' "$SKILL_FILE" "sentinel resolver_strategy must be documented"
assert_grep 'target_cli' "$SKILL_FILE" "sentinel target_cli must be documented"

# Deployment manifest Source is relative to the skill package and Target relative to the project
# root; on skills-only endpoints the two base directories coincide. Any row written as the bare
# same path would make the deployer copy directories into themselves.
assert_grep 'copy-path-safety\.js' "$SKILL_FILE" "deployment must invoke the recursive-copy path safety helper"
assert_grep 'Path\.resolve.*realpath' "$SKILL_FILE" "deployment must canonicalize copy paths through symlinks"
assert_grep 'samefile' "$SKILL_FILE" "deployment must compare existing source/target filesystem identity"
assert_grep 'target-descendant' "$SKILL_FILE" "deployment must reject recursive-copy targets inside their source"
assert_grep 'Clean self-nested leftovers' "$SKILL_FILE" "story-setup must clean self-nested copies before deploying"
assert_grep '[-][-]prune-orphans' "$SKILL_FILE" "story-setup must prune retired files inside exclusively-managed directories before overwriting"
assert_file "$COPY_PATH_SAFETY"

# Exercise the real helper to verify symlink aliasing, same directory, subdirectory and safe
# siblings; this cannot lock wording in SKILL.md alone.
path_fixture="$TMP_DIR/copy-path-safety"
mkdir -p "$path_fixture/project/skills/story-setup/references/agent-references" \
  "$path_fixture/project/.agents" "$path_fixture/source" "$path_fixture/sibling"

python3 - "$COPY_PATH_SAFETY" "$path_fixture" <<'PY' || fail "copy path safety helper behavior regressed"
import json
import subprocess
import sys
from pathlib import Path

helper = sys.argv[1]
root = Path(sys.argv[2])


def run(source, target):
    proc = subprocess.run(
        ["node", helper, str(source), str(target)],
        text=True,
        capture_output=True,
    )
    payload = json.loads(proc.stdout)
    return proc.returncode, payload


project = root / "project"
alias = project / ".agents/skills/story-setup/references/agent-references"
direct = project / "skills/story-setup/references/agent-references"
try:
    (project / ".agents/skills").symlink_to("../skills", target_is_directory=True)
except OSError as exc:
    # Windows runners without symlink privileges still exercise the other real helper paths.
    print("SKIP: symlink alias fixture unavailable: {}".format(exc))
else:
    code, payload = run(alias, direct)
    assert code == 0
    assert payload["status"] == "same"
    assert payload["copy_allowed"] is False
    assert payload["source_realpath"] == payload["target_realpath"]

source = root / "source"
code, payload = run(source, source / "nested/target")
assert code != 0
assert payload["status"] == "unsafe_target_within_source"
assert payload["copy_allowed"] is False
assert not (source / "nested").exists()

code, payload = run(source, root / "sibling/target")
assert code == 0
assert payload["status"] == "safe"
assert payload["copy_allowed"] is True
assert not (root / "sibling/target").exists()

code, payload = run(root / "missing", root / "sibling/target")
assert code != 0
assert payload["status"] == "source_missing"
assert payload["copy_allowed"] is False

identity_check = subprocess.run(
    [
        "node",
        "-e",
        (
            "const m = require(process.argv[1]);"
            "m.ops.sameFile = () => { throw new Error('identity unavailable'); };"
            "const p = m.classifyCopy(process.argv[2], process.argv[3]);"
            "if (p.status !== 'filesystem_identity_error' || p.copy_allowed !== false || m.statusExitCode(p.status) === 0) {"
            "  console.error(JSON.stringify(p)); process.exit(1);"
            "}"
        ),
        helper,
        str(source),
        str(root / "sibling"),
    ],
    text=True,
    capture_output=True,
)
assert identity_check.returncode == 0, identity_check.stderr

# --prune-orphans cleans retired reference files (e.g. deleted style-craft.md / emotion-on-page.md),
# preserving files still in the source and sibling user directories; zero deletion when status ==
# same or the destination itself is a symlink.
prune_src = root / "prune-src"
prune_dst = root / "prune-parent/agent-references"
user_sibling = root / "prune-parent/user-custom-skill"
(prune_src / "genre-prose-cards").mkdir(parents=True)
(prune_src / "writing-craft.md").write_text("current", encoding="utf-8")
(prune_src / "genre-prose-cards/slice-of-life.md").write_text("card", encoding="utf-8")
(prune_dst / "genre-prose-cards").mkdir(parents=True)
(prune_dst / "retired-sub").mkdir(parents=True)
(prune_dst / "writing-craft.md").write_text("old", encoding="utf-8")
(prune_dst / "style-craft.md").write_text("retired", encoding="utf-8")
(prune_dst / "emotion-on-page.md").write_text("retired", encoding="utf-8")
(prune_dst / "retired-sub/legacy.md").write_text("retired", encoding="utf-8")
user_sibling.mkdir(parents=True)
(user_sibling / "SKILL.md").write_text("user", encoding="utf-8")

proc = subprocess.run(
    ["node", helper, "--prune-orphans", str(prune_src), str(prune_dst)],
    text=True,
    capture_output=True,
)
assert proc.returncode == 0, proc.stderr
pruned_payload = json.loads(proc.stdout)
assert pruned_payload["status"] == "safe"
assert pruned_payload["copy_allowed"] is True
assert pruned_payload["pruned"] == [
    "emotion-on-page.md",
    "retired-sub/",
    "retired-sub/legacy.md",
    "style-craft.md",
], pruned_payload["pruned"]
assert (prune_dst / "writing-craft.md").exists()
assert not (prune_dst / "style-craft.md").exists()
assert not (prune_dst / "emotion-on-page.md").exists()
assert not (prune_dst / "retired-sub").exists()
assert (user_sibling / "SKILL.md").exists()

# status == same means zero changes.
(prune_src / "only-in-same.md").write_text("keep", encoding="utf-8")
proc_same = subprocess.run(
    ["node", helper, "--prune-orphans", str(prune_src), str(prune_src)],
    text=True,
    capture_output=True,
)
assert proc_same.returncode == 0
same_payload = json.loads(proc_same.stdout)
assert same_payload["status"] == "same"
assert same_payload["pruned"] == []
assert (prune_src / "only-in-same.md").exists()

# A symlink destination must refuse to delete through to the external directory.
ext_dir = root / "external-target"
ext_dir.mkdir(parents=True)
(ext_dir / "do-not-delete.md").write_text(" precious ", encoding="utf-8")
sym_target = root / "symlink-target"
try:
    sym_target.symlink_to(ext_dir, target_is_directory=True)
except OSError:
    pass
else:
    proc_sym = subprocess.run(
        ["node", helper, "--prune-orphans", str(prune_src), str(sym_target)],
        text=True,
        capture_output=True,
    )
    assert proc_sym.returncode != 0
    sym_payload = json.loads(proc_sym.stdout)
    assert sym_payload["status"] == "unsafe_target_symlink"
    assert sym_payload["copy_allowed"] is False
    assert (ext_dir / "do-not-delete.md").exists()
PY
# Write the detector once, self-check it against positive and negative fixtures, then scan the real
# SKILL.md.
cat > "$TMP_DIR/detect-self-copy.py" <<'PY'
import re
import sys

path = sys.argv[1]
lines = open(path, encoding='utf-8').read().splitlines()
bad = []
in_manifest = False
# In "copy A to B" only a few characters separate the two paths; a distant pair is narrative, not
# a copy instruction.
MAX_GAP = 16


def norm(cell):
    return cell.strip().strip('`').rstrip('/')


copy_verb_re = re.compile(r'\b(?:copy|copies|cp)\b', re.I)
connector_re = re.compile(r'\b(?:to|into)\b')

for idx, line in enumerate(lines, 1):
    stripped = line.strip()
    is_row = stripped.startswith('|') and stripped.endswith('|')
    if is_row and 'Source path' in stripped and 'Target path' in stripped:
        in_manifest = True
        continue
    if not is_row:
        in_manifest = False
    elif in_manifest:
        if set(stripped) <= set('|-: '):
            continue
        cells = [c.strip() for c in stripped.strip('|').split('|')]
        # A source written as `repository ...` explicitly declares the repo/skill-package side;
        # its target on the project-root side differs, so only bare identical strings are flagged.
        if len(cells) >= 2 and norm(cells[0]) == norm(cells[1]):
            bad.append((idx, f'manifest row copies {cells[0]} onto itself'))
        continue
    if not copy_verb_re.search(stripped):
        continue
    # Only inspect immediately adjacent backtick paths: same path with just a "to" between them
    # means the copy target is the source itself. Other paths or long narration in between do not
    # count (e.g. "copy from A to B; A is the only source").
    spans = [(m.start(), m.end(), m.group(1)) for m in re.finditer(r'`([^`]+)`', stripped)]
    for (_, left_end, left), (right_start, _, right) in zip(spans, spans[1:]):
        gap = stripped[left_end:right_start]
        if '/' not in left or norm(left) != norm(right):
            continue
        if connector_re.search(gap) and len(gap) <= MAX_GAP:
            bad.append((idx, f'copy instruction names `{left}` as both source and target'))

for idx, msg in bad:
    print(f'{path}:{idx}: {msg}', file=sys.stderr)
sys.exit(1 if bad else 0)
PY

cat > "$TMP_DIR/self-copy-fixtures.md" <<'FIXTURE'
- Copy all files under `references/opencode/agents/` to `.opencode/agents/`; `references/opencode/agents/` is the only source.
- Copy `a/b/` to `a/b/`.
- Recursively copy `a/b/` to `a/b/`.
- Copy `x/y/` to `.codex/x/y/`.
- Copy `a/b/` to `a/b`.
- Copy all `.md` under `skills/story-setup/references/agent-references/` to the project's `.claude/skills/story-setup/references/agent-references/`.
- `a/b/` and `a/b/` both exist; mentions copy but no "to" between them.
- Deconstruction output is copied into `benchmarks/`; the author sees benchmark content matching their own settings; only external works go into `benchmarks/`.
- Copy `p/q/` to `r/s/`; keep `p/q/`.
- Copying chapters keeps the `Chapter N` to `Chapter N` numbering unchanged.

| Role A | Role B | Relationship Type | Emotional Lean | Current State | Start Chapter |
|--------|--------|-------------------|----------------|---------------|---------------|
| {name} | {name} | {type} | {lean} | {description} | Chapter {N} |

| Source path | Target path | Owner class | Merge mode | Validation check |
|-------------|-------------|-------------|------------|------------------|
| `a/b/` | `a/b` | story-setup managed | replace | resolves | condition |
| repository `a/b/` | `a/b/` | story-setup managed | replace | resolves | condition |
| `a/b/` | `.codex/a/b/` | story-setup managed | replace | resolves | condition |
FIXTURE

# The detector exits 1 when it finds something; `|| true` must be inside the pipeline, otherwise
# pipefail aborts the assignment before the fail message below can print.
fixture_hits="$({ python3 "$TMP_DIR/detect-self-copy.py" "$TMP_DIR/self-copy-fixtures.md" 2>&1 >/dev/null || true; } | sed 's/.*fixtures\.md:\([0-9]*\):.*/\1/' | tr '\n' ',')"
[ "$fixture_hits" = "2,3,5,18," ] \
  || fail "self-copy detector fixtures regressed: expected lines 2,3,5,18 got [$fixture_hits]"

for setup_doc in "$SKILL_FILE" "$SKILL_DIR"/references/deploy-*.md; do
  python3 "$TMP_DIR/detect-self-copy.py" "$setup_doc" \
    || fail "story-setup declares a copy whose source and target are the same path ($setup_doc)"
done

# Claude Code Bash prose writes must enter the same pre-guard; registering only Write/Edit would
# let cat>/tee/cp bypass it.
python3 - "$SKILL_DIR/references/templates/settings-hooks.json" <<'PY' || fail "Claude Bash prose pre-guard is not registered"
import json, sys
from pathlib import Path
hooks = json.loads(Path(sys.argv[1]).read_text(encoding="utf-8"))["hooks"]["PreToolUse"]
assert any(
    "Bash" in block.get("matcher", "").split("|")
    and any("run-story-hook.sh pre-tool-prose-guard" in hook.get("command", "") for hook in block.get("hooks", []))
    for block in hooks
)
PY
# Real v24/v44 -> v45 migration: remove all old standalone script registrations and replace them
# with run-story-hook.sh; keep user hooks mixed into old blocks; rerun is idempotent.
assert_file "$CLAUDE_MERGE"
cat > "$TMP_DIR/claude-v24.json" <<'JSON'
{
  "permissions": {"allow": ["Read"]},
  "customTop": "keep",
  "hooks": {
    "PreToolUse": [
      {
        "matcher": "Write|Edit|MultiEdit",
        "hooks": [
          {"type": "command", "command": "bash \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-outline-before-prose.sh", "timeout": 7},
          {"type": "command", "command": "bash ./user-pre-hook.sh", "timeout": 99}
        ]
      }
    ],
    "PostToolUse": [
      {"matcher": "Bash", "hooks": [{"type": "command", "command": "bash \"$CLAUDE_PROJECT_DIR\"/.claude/hooks/guard-outline-before-prose.sh", "timeout": 3}]}
    ]
  }
}
JSON
node "$CLAUDE_MERGE" --host claude --existing "$TMP_DIR/claude-v24.json" --template "$SETTINGS_FILE" --output "$TMP_DIR/claude-v25.json"
python3 - "$TMP_DIR/claude-v25.json" <<'PY' || fail "Claude v24/v44->v45 hook migration failed"
import json, sys
doc=json.load(open(sys.argv[1],encoding="utf-8"))
assert doc["permissions"] == {"allow":["Read"]} and doc["customTop"] == "keep"
hits=[]; legacy=[]; user=[]
for event, blocks in doc["hooks"].items():
    if not isinstance(blocks,list): continue
    for block in blocks:
        for hook in block.get("hooks",[]):
            cmd=hook.get("command","")
            if "run-story-hook.sh pre-tool-prose-guard" in cmd: hits.append((event,block.get("matcher"),hook))
            if "guard-outline-before-prose.sh" in cmd: legacy.append(cmd)
            if "user-pre-hook.sh" in cmd: user.append((event,block.get("matcher"),hook))
assert not legacy, f"legacy Claude hook registrations survived upgrade: {legacy}"
assert len(hits)==1, hits
assert hits[0][0]=="PreToolUse" and hits[0][1]=="Bash|Write|Edit|MultiEdit", hits
assert hits[0][2].get("timeout")==10, hits
assert len(user)==1 and user[0][0]=="PreToolUse" and user[0][1]=="Write|Edit|MultiEdit", user
PY
node "$CLAUDE_MERGE" --host claude --existing "$TMP_DIR/claude-v25.json" --template "$SETTINGS_FILE" --output "$TMP_DIR/claude-v25-again.json"
cmp -s "$TMP_DIR/claude-v25.json" "$TMP_DIR/claude-v25-again.json" \
  || fail "Claude settings merge is not idempotent"

# Project instruction merging: one managed block per host. A legacy unmarked file migrates once,
# author sections stay outside blocks; reruns replace the whole block byte-identically; common
# author section names without oh-story traces are not deleted as an old deployment.
INSTR_MERGE="$SKILL_DIR/scripts/merge-project-instructions.js"
assert_file "$INSTR_MERGE"
python3 - "$INSTR_MERGE" "$SKILL_DIR/references" "$TMP_DIR/instr-merge" <<'PY' || fail "project instruction managed-block merge regressed"
import json, subprocess, sys
from pathlib import Path
helper, refs, root = sys.argv[1], Path(sys.argv[2]), Path(sys.argv[3])
root.mkdir(parents=True)
templates = {
    "claude-code": refs / "templates/CLAUDE.md.tmpl",
    "opencode": refs / "opencode/AGENTS.md.tmpl",
    **{h: refs / h / "AGENTS.md.tmpl" for h in ("codex", "zcode", "openclaw", "reasonix", "generic")},
}
def run(host, path, name="My Book"):
    proc = subprocess.run(["node", helper, "--host", host, "--template", str(templates[host]),
                           "--existing", str(path), "--output", str(path), "--project-name", name],
                          capture_output=True, text=True)
    assert proc.returncode == 0, proc.stdout + proc.stderr
    return json.loads(proc.stdout)
# New file: every host renders a closed block, replacing only {Project Name}; {Book Title} wildcards stay as-is.
for host in templates:
    target = root / f"new-{host}.md"
    assert run(host, target)["status"] == "created"
    text = target.read_text(encoding="utf-8")
    assert text.startswith(f"<!-- oh-story:{host} begin") and f"<!-- oh-story:{host} end -->" in text, host
    assert "{Project Name}" not in text and "My Book" in text and "{Book Title}" in text, host
# Legacy unmarked multi-host file: migrate Codex + ZCode once each, keep author sections, strip retired Collaboration Rules.
legacy = root / "AGENTS.md"
legacy.write_text("""# My Book — Story Writing Toolkit (Codex)

## Skill Routing

| `$story-long-write` | story-long-write |

## Codex Project Conventions

- Codex custom agents live in `.codex/agents/*.toml`

## My Rules

- Write two chapters a day.

## ZCode Project Conventions

- Write the matching chapter outline before prose

## Collaboration Rules

Agent boundaries and escalation paths live in `.codex/agents/*.toml`.
""", encoding="utf-8")
assert run("codex", legacy)["status"] == "migrated"
assert run("zcode", legacy)["status"] == "migrated"
first = legacy.read_bytes()
text = first.decode("utf-8")
assert text.count("## My Rules") == 1 and "Write two chapters a day" in text
assert "## Collaboration Rules" not in text
assert text.count("<!-- oh-story:codex begin") == 1 and text.count("<!-- oh-story:zcode begin") == 1
for host in ("zcode", "codex", "zcode"):
    assert run(host, legacy)["status"] == "replaced"
assert legacy.read_bytes() == first, "redeploy must be byte-idempotent"
# Author's own same-named common section (no oh-story traces) is not an old deployment: append only, original unchanged.
user = root / "user-AGENTS.md"
original = "# My project\n\n## File structure\n\n- docs/ holds notes\n"
user.write_text(original, encoding="utf-8")
assert run("generic", user)["status"] == "appended"
merged = user.read_text(encoding="utf-8")
assert merged.startswith(original.rstrip("\n")) and "Story Writing Toolkit (Generic Agent / Web AI)" in merged
# An author file without the oh-story title line is not an old deployment even when section names and prose
# carry "deconstructions" / "outline".
own = root / "own-CLAUDE.md"
original = "# My novel project\n\n## File structure\n\n- deconstructions/ holds my own analysis notes\n- outline notes live in notes/\n\n## Working with the Author\n\n- Discuss first, then draft\n"
own.write_text(original, encoding="utf-8")
report = run("claude-code", own)
assert report["status"] == "appended" and report["removed_legacy_sections"] == [], report
assert own.read_text(encoding="utf-8").startswith(original.rstrip("\n"))
# When another host's block already exists, an author's shared section name outside blocks is not this host's old deployment.
shared = root / "shared-AGENTS.md"
assert run("codex", shared)["status"] == "created"
shared.write_text(shared.read_text(encoding="utf-8") + "\n## Working with the Author\n\n- Discuss first, then draft\n", encoding="utf-8")
report = run("zcode", shared)
assert report["status"] == "appended" and report["removed_legacy_sections"] == [], report
assert "Discuss first, then draft" in shared.read_text(encoding="utf-8")
PY

# On redeploy the sentinel's target_cli is authoritative: ignoring it would re-ask every time, and
# skills-only targets cannot be probed at all.
assert_grep 'already-deployed project, the value in the sentinel is authoritative' "$SKILL_FILE" "story-setup must reuse the deployed target_cli on redeploy"
# But reusing the sentinel must not skip current-host detection: when the author switches tools and
# redeploys, the new host must get a chance to install.
assert_no_grep 'skip[^.\n]{0,40}(?:step 4|host detection)' "$SKILL_FILE" "story-setup must still detect the current host when the sentinel already lists targets"
assert_grep 'step 4 still determines the current host' "$SKILL_FILE" "story-setup must detect the current host on redeploy"
assert_grep 'you are now using .*Install it alongside the others' "$SKILL_FILE" "story-setup must offer to add a new current host missing from the sentinel"
# When the host cannot be determined, project markers only say who it was installed for last time,
# not which app is running this time.
assert_grep 'project markers point to exactly one host.*ask' "$SKILL_FILE" "story-setup must confirm a lone project marker with the author"
assert_no_grep 'exactly one host[^.\n]{0,40}use it' "$SKILL_FILE" "story-setup must not silently treat a lone project marker as the current host"
# metadata.openclaw is on all 14 skills; using it for detection misclassifies reasonix/generic as OpenClaw.
assert_grep 'metadata\.openclaw.*not an OpenClaw signal' "$SKILL_FILE" "story-setup must explain why metadata.openclaw is not a detection signal"
assert_no_grep 'metadata\.openclaw.*->.*target_cli' "$SKILL_FILE" "story-setup must not detect OpenClaw from the skills bundle it deploys itself"
# The three skills-only hosts are distinguished only by their AGENTS.md title line; the marker
# SKILL.md references must actually exist in the templates.
assert_grep 'Story Writing Toolkit \(Reasonix\)' "$SKILL_FILE" "story-setup must detect a deployed Reasonix project from AGENTS.md"
assert_grep 'Story Writing Toolkit \(Generic Agent / Web AI\)' "$SKILL_FILE" "story-setup must detect a deployed generic project from AGENTS.md"
assert_grep 'Story Writing Toolkit \(Reasonix\)' "$SKILL_DIR/references/reasonix/AGENTS.md.tmpl" "Reasonix AGENTS template must carry the marker story-setup detects"
assert_grep 'Story Writing Toolkit \(Generic Agent / Web AI\)' "$SKILL_DIR/references/generic/AGENTS.md.tmpl" "generic AGENTS template must carry the marker story-setup detects"
assert_grep 'Story Writing Toolkit \(OpenClaw\)' "$SKILL_DIR/references/openclaw/AGENTS.md.tmpl" "OpenClaw AGENTS template must carry the marker story-setup detects"
echo "  OK TS2 deployment manifest"

# TS3 — Agent reference bundle integrity
refs_tmp="$TMP_DIR/deployed-reference-bundle"
copy_agent_refs "$refs_tmp"
while IFS= read -r ref; do
  [ -n "$ref" ] || continue
  assert_file "$AGENT_REFS_DIR/$ref"
  assert_file "$refs_tmp/.claude/skills/story-setup/references/agent-references/$ref"
done < <(grep -RhoE 'story-setup/references/agent-references/[A-Za-z0-9_-]+\.md' \
  "$SKILL_DIR/references/templates/agents" "$AGENT_REFS_DIR" "$SKILL_DIR/references/templates/rules" 2>/dev/null \
  | sed 's|.*/||' | sort -u)

echo "  OK TS3 agent reference integrity"

# TS4 — Hook root resolution from nested cwd
root="$TMP_DIR/root-aware"
mkdir -p "$root/book/tracking" "$root/book/manuscript" "$root/book/settings" "$root/book/outline" "$root/deconstructions/sample"
setup_git_repo "$root"
copy_hooks "$root"
copy_agent_refs "$root"
write_sentinel "$root"
printf 'book\n' > "$root/.active-book"
cat > "$root/book/tracking/context.md" <<'CTX'
# Writing Progress
## Current Position
- Chapter: Chapter 1
CTX
touch "$root/deconstructions/sample/_progress.md"
# Negative fixture: a completed deconstruction must not be reported as incomplete (bare counting of
# _progress.md would report forever).
mkdir -p "$root/deconstructions/done"
printf '# Deep analysis progress: done\n\n- Final status: completed\n- schema_version: 2\n' > "$root/deconstructions/done/_progress.md"

out_start="$(run_from_nested "$root" session-start || true)"
echo "$out_start" | grep -q 'Current Position' || fail "session-start did not resolve active book from project root"
echo "$out_start" | grep -q 'incomplete analyses in deconstructions/' || fail "session-start did not resolve deconstructions/ from project root"
echo "$out_start" | grep -q '1 incomplete analyses' || fail "session-start counted completed deconstruction as unfinished"
if echo "$out_start" | grep -q 'reference packs are missing or empty'; then
  fail "session-start reported missing reference bundle after deployed refs were copied"
fi

out_pre="$(run_from_nested "$root" pre-compact || true)"
echo "$out_pre" | grep -q 'Writing context: book/tracking/context.md' || fail "pre-compact did not resolve context from project root"

out_post="$(run_from_nested "$root" post-compact || true)"
echo "$out_post" | grep -q 'Read book/tracking/context.md' || fail "post-compact did not resolve context from project root"

out_gaps="$(run_from_nested "$root" detect-story-gaps || true)"
if [ -n "$out_gaps" ] && echo "$out_gaps" | grep -q "$root/nested"; then
  fail "detect-story-gaps leaked nested cwd paths"
fi
# Same criteria as session-start: report incomplete, never report completed (both read deconstructions/ separately, so pin both).
echo "$out_gaps" | grep -q 'Incomplete analysis: deconstructions/sample/_progress.md' || fail "detect-story-gaps missed unfinished deconstruction"
if echo "$out_gaps" | grep -q 'deconstructions/done/_progress.md'; then
  fail "detect-story-gaps counted completed deconstruction as unfinished"
fi

fallback_root="$TMP_DIR/git-fallback"
mkdir -p "$fallback_root/book/tracking" "$fallback_root/book/manuscript" "$fallback_root/book/outline"
setup_git_repo "$fallback_root"
copy_hooks "$fallback_root"
copy_agent_refs "$fallback_root"
write_sentinel "$fallback_root"
printf 'book\n' > "$fallback_root/.active-book"
printf '# Writing Progress\n' > "$fallback_root/book/tracking/context.md"
out_fallback="$(run_from_nested_no_project_dir "$fallback_root" pre-compact || true)"
echo "$out_fallback" | grep -q 'Writing context: book/tracking/context.md' || fail "pre-compact did not resolve context via git root fallback without CLAUDE_PROJECT_DIR"

echo "  OK TS4 hook root resolution"

# TS5 — Sentinel / broken deployment diagnostics
broken_root="$TMP_DIR/broken-libs"
mkdir -p "$broken_root"
setup_git_repo "$broken_root"
copy_hooks "$broken_root"
write_sentinel "$broken_root"
rm -f "$broken_root/.claude/hooks/story_hook_core.js"
broken_out="$(run_from_nested "$broken_root" session-start 2>&1 || true)"
echo "$broken_out" | grep -q 'oh-story hook runtime missing' || fail "session-start did not explain missing hook runtime files: $broken_out"

bad_sentinel_root="$TMP_DIR/bad-sentinel"
mkdir -p "$bad_sentinel_root"
setup_git_repo "$bad_sentinel_root"
copy_hooks "$bad_sentinel_root"
cat > "$bad_sentinel_root/.story-deployed" <<SENTINEL
deployed_at: 2026-05-24T00:00:00Z
agents_version: $CURRENT_AGENTS_VERSION
setup_skill_version: $CURRENT_SETUP_VERSION
resolver_strategy: project-local-skill-reference
references_dir: .claude/skills/story-setup/references/agent-references
SENTINEL
bad_sentinel_out="$(run_from_nested "$bad_sentinel_root" session-start 2>&1 || true)"
echo "$bad_sentinel_out" | grep -q 'missing the target_cli field' || fail "session-start did not warn for missing sentinel target_cli"
echo "$bad_sentinel_out" | grep -q 'reference packs are missing or empty' || fail "session-start did not warn for missing deployed reference bundle"

stale_previous_root="$TMP_DIR/stale-previous"
mkdir -p "$stale_previous_root/.claude/skills/story-setup/references/agent-references"
setup_git_repo "$stale_previous_root"
copy_hooks "$stale_previous_root"
cat > "$stale_previous_root/.story-deployed" <<SENTINEL
deployed_at: 2026-05-24T00:00:00Z
agents_version: $PREVIOUS_AGENTS_VERSION
setup_skill_version: $CURRENT_SETUP_VERSION
target_cli: claude-code
resolver_strategy: project-local-skill-reference
references_dir: .claude/skills/story-setup/references/agent-references
SENTINEL
stale_previous_out="$(run_from_nested "$stale_previous_root" session-start 2>&1 || true)"
echo "$stale_previous_out" | grep -q "is older than v$CURRENT_AGENTS_VERSION" || fail "session-start did not warn for agents_version $PREVIOUS_AGENTS_VERSION stale v$CURRENT_AGENTS_VERSION deployment"

newer_project_root="$TMP_DIR/newer-project"
mkdir -p "$newer_project_root/.claude/skills/story-setup/references/agent-references"
setup_git_repo "$newer_project_root"
copy_hooks "$newer_project_root"
cat > "$newer_project_root/.story-deployed" <<SENTINEL
deployed_at: 2026-05-24T00:00:00Z
agents_version: $NEXT_AGENTS_VERSION
setup_skill_version: 1.3.0
target_cli: claude-code
resolver_strategy: project-local-skill-reference
references_dir: .claude/skills/story-setup/references/agent-references
SENTINEL
newer_project_out="$(run_from_nested "$newer_project_root" session-start 2>&1 || true)"
echo "$newer_project_out" | grep -q "is newer than this hook supports (v$CURRENT_AGENTS_VERSION)" || fail "session-start did not reject agents_version $NEXT_AGENTS_VERSION downgrade"
echo "$newer_project_out" | grep -q 'Do not downgrade' || fail "session-start did not explain future-version safety"

mixed_version_root="$TMP_DIR/mixed-version"
mkdir -p "$mixed_version_root/.claude/skills/story-setup/references/agent-references"
setup_git_repo "$mixed_version_root"
copy_hooks "$mixed_version_root"
touch "$mixed_version_root/.claude/skills/story-setup/references/agent-references/dummy.md"
cat > "$mixed_version_root/.story-deployed" <<SENTINEL
deployed_at: 2026-05-24T00:00:00Z
agents_version: $CURRENT_AGENTS_VERSION
setup_skill_version: 1.2.6
target_cli: claude-code
resolver_strategy: project-local-skill-reference
references_dir: .claude/skills/story-setup/references/agent-references
SENTINEL
mixed_version_out="$(run_from_nested "$mixed_version_root" session-start 2>&1 || true)"
# agents_version is the sole runtime staleness authority; a lagging setup_skill_version does not
# trigger redeploy (by design).
if echo "$mixed_version_out" | grep -q "is older than v$CURRENT_AGENTS_VERSION"; then
  fail "session-start incorrectly nagged 'is older than v$CURRENT_AGENTS_VERSION' for current agents_version=$CURRENT_AGENTS_VERSION just because setup_skill_version lags"
fi
if echo "$mixed_version_out" | grep -q 'is newer than this hook'; then
  fail "session-start incorrectly nagged 'is newer than this hook' for current agents_version=$CURRENT_AGENTS_VERSION just because setup_skill_version lags"
fi

# Multi-host references_dir is a comma-separated list. Treating the whole string as one path would
# falsely report missing on every session start and would also miss the one end that is actually
# missing; pin both directions.
multi_end_root="$TMP_DIR/multi-end-refs"
mkdir -p "$multi_end_root/.claude/skills/story-setup/references/agent-references"
mkdir -p "$multi_end_root/.codex/skills/story-setup/references/agent-references"
setup_git_repo "$multi_end_root"
copy_hooks "$multi_end_root"
touch "$multi_end_root/.claude/skills/story-setup/references/agent-references/dummy.md"
touch "$multi_end_root/.codex/skills/story-setup/references/agent-references/dummy.md"
cat > "$multi_end_root/.story-deployed" <<SENTINEL
deployed_at: 2026-05-24T00:00:00Z
agents_version: $CURRENT_AGENTS_VERSION
setup_skill_version: $CURRENT_SETUP_VERSION
target_cli: claude-code,codex
resolver_strategy: project-local-skill-reference
references_dir: .claude/skills/story-setup/references/agent-references,.codex/skills/story-setup/references/agent-references
SENTINEL
multi_end_out="$(run_from_nested "$multi_end_root" session-start 2>&1 || true)"
if echo "$multi_end_out" | grep -q 'reference packs are missing or empty'; then
  fail "session-start falsely reported missing references for a complete multi-end deployment"
fi

rm -rf "$multi_end_root/.codex"
multi_end_partial_out="$(run_from_nested "$multi_end_root" session-start 2>&1 || true)"
echo "$multi_end_partial_out" | grep -q 'reference packs are missing or empty' \
  || fail "session-start did not warn when one end of a multi-end references_dir is missing"
echo "$multi_end_partial_out" | grep -q '\.codex/skills/story-setup/references/agent-references' \
  || fail "session-start did not name the missing end in a multi-end references_dir"
if echo "$multi_end_partial_out" | grep -q '\.claude/skills/story-setup/references/agent-references,'; then
  fail "session-start reported the whole comma-joined references_dir instead of only the missing end"
fi

echo "  OK TS5 sentinel diagnostics"

# TS6 — Short project non-mutation
short_root="$TMP_DIR/short-project"
mkdir -p "$short_root/story"
setup_git_repo "$short_root"
copy_hooks "$short_root"
write_sentinel "$short_root"
printf 'story\n' > "$short_root/.active-book"
cat > "$short_root/story/draft.md" <<'TXT'
Prose
TXT
run_from_nested "$short_root" session-end >"$TMP_DIR/story-session-end.out" 2>&1 || true
[ ! -d "$short_root/story/tracking" ] || fail "session-end created tracking/ for short project without opt-in"
(cd "$short_root/nested/a/b" && CLAUDE_PROJECT_DIR="$short_root" STORY_SESSION_LOG=1 bash "$short_root/.claude/hooks/run-story-hook.sh" session-end) >"$TMP_DIR/story-session-end-opt.out" 2>&1 || true
[ ! -d "$short_root/story/tracking" ] || fail "session-end created tracking/ for short project even with STORY_SESSION_LOG=1"
echo "  OK TS6 short project non-mutation"

# TS7 — Commit hook self-gating
commit_root="$TMP_DIR/commit-hook"
mkdir -p "$commit_root/book/manuscript" "$commit_root/book/settings/characters" "$commit_root/short"
setup_git_repo "$commit_root"
copy_hooks "$commit_root"
cat > "$commit_root/book/manuscript/chapter-1.md" <<'TXT'
Age: 18
TXT
cat > "$commit_root/short/draft.md" <<'TXT'
height: 180
TXT
cat > "$commit_root/book/settings/characters/hero.md" <<'TXT'
Hero profile
TXT
git -C "$commit_root" add "book/manuscript/chapter-1.md" "short/draft.md" "book/settings/characters/hero.md"
for cmd in \
  'git commit -m test' \
  'git -c user.name=x commit -m test' \
  "git -C $commit_root commit -m test" \
  'command git commit -m test' \
  'env X=1 git commit -m test' \
  'git add .; git commit -m test' \
  $'git add .\ngit commit -m test' \
  '(git commit -m test)' \
  'if true; then git commit -m test; fi' \
  'noglob git commit -m test'; do
  assert_commit_warns "$commit_root" "$cmd" "$cmd"
done
for cmd in 'echo git commit docs' 'grep "git commit" file'; do
  non_commit_out="$(run_commit_hook_command "$commit_root" "$cmd")"
  [ -z "$non_commit_out" ] || fail "validate-story-commit warned for non-commit command '$cmd': $non_commit_out"
done
stdin_out="$(cd "$commit_root" && unset STORY_COMMIT_COMMAND CLAUDE_TOOL_INPUT && printf '%s' '{"tool_name":"Bash","tool_input":{"command":"git commit -m test"}}' | CLAUDE_PROJECT_DIR="$commit_root" bash .claude/hooks/run-story-hook.sh pre-tool-commit-advisory 2>&1 || true)"
echo "$stdin_out" | grep -q 'Story Commit Warnings' || fail "validate-story-commit did not read stdin hook payload"
echo "$stdin_out" | grep -q 'short/draft.md' || fail "validate-story-commit did not inspect short-story draft.md"
echo "$stdin_out" | grep -q 'book/settings/characters/hero.md' || fail "validate-story-commit did not inspect staged setting markdown"

mono_root="$TMP_DIR/mono-root"
project_root="$mono_root/story-project"
mkdir -p "$project_root/book/manuscript"
setup_git_repo "$mono_root"
copy_hooks "$project_root"
cat > "$project_root/book/manuscript/chapter-1.md" <<'TXT'
height: 181
TXT
git -C "$mono_root" add "story-project/book/manuscript/chapter-1.md"
mono_out="$(cd "$project_root" && CLAUDE_PROJECT_DIR="$project_root" STORY_COMMIT_COMMAND='git commit -m test' bash .claude/hooks/run-story-hook.sh pre-tool-commit-advisory 2>&1 || true)"
echo "$mono_out" | grep -q 'prose hard-codes character attributes' || fail "validate-story-commit missed staged files when CLAUDE_PROJECT_DIR differs from git root"
echo "  OK TS7 commit hook self-gating"

# TS8 — detect-story-gaps multi-book traversal
multi_root="$TMP_DIR/multi-book"
mkdir -p "$multi_root/long/tracking" "$multi_root/long/manuscript" "$multi_root/short"
setup_git_repo "$multi_root"
copy_hooks "$multi_root"
printf 'long\n' > "$multi_root/.active-book"
printf 'Long prose\n' > "$multi_root/long/manuscript/chapter-1.md"
printf 'Short prose\n' > "$multi_root/short/draft.md"
multi_out="$(run_from_nested "$multi_root" detect-story-gaps || true)"
echo "$multi_out" | grep -q '^Check: long$' || fail "detect-story-gaps did not inspect long project when .active-book is set"
echo "$multi_out" | grep -q '^Check: short$' || fail "detect-story-gaps did not inspect short project alongside long project"
long_count="$(printf '%s\n' "$multi_out" | grep -c '^Check: long$' || true)"
[ "$long_count" -eq 1 ] || fail "detect-story-gaps reported long project $long_count times; expected exactly once"
echo "  OK TS8 multi-book gap detection"

# TS10 — Version threshold + deployed-behavior anchors
# Anchor only what breaks at runtime: agents_version thresholds must align across files, and
# deployed agent templates must carry key behavior rules. The session-start old/new version
# branches are covered by real execution in TS5; story-review preflight and frontmatter version
# are guarded by lint-repo.py --only contracts, not repeated here.
assert_grep "agents_version.*below \`$CURRENT_AGENTS_VERSION\`" "$SKILL_DIR/SKILL.md" "story-setup redeploy branch must treat agents_version $PREVIOUS_AGENTS_VERSION as stale"
assert_grep "agents_version.*above \`$CURRENT_AGENTS_VERSION\`" "$SKILL_DIR/SKILL.md" "story-setup must stop before downgrading a newer deployment"

# The Phase 1 self-check directory list is hardcoded and must match the actual references/
# subdirectory set. Missing one -> a half-installed bundle passes the check; naming a deleted
# directory -> a complete bundle is judged incomplete, failing closed and blocking all deploys.
selfcheck_line="$(grep -n 'First check the reference directory' "$SKILL_FILE" | head -1 | cut -d: -f1)"
[ -n "$selfcheck_line" ] || fail "story-setup Phase 1 reference self-check paragraph not found"
selfcheck_text="$(sed -n "${selfcheck_line}p" "$SKILL_FILE")"
for ref_dir in "$SKILL_DIR"/references/*/; do
  ref_name="$(basename "$ref_dir")"
  case "$selfcheck_text" in
    *"\`$ref_name\`"*) ;;
    *) fail "story-setup Phase 1 self-check list is missing reference dir: $ref_name" ;;
  esac
done
case "$selfcheck_text" in
  *'`references/deploy-*.md`'*) ;;
  *) fail "story-setup Phase 1 self-check must also require the host deploy files" ;;
esac
listed_ref_dirs="$(printf '%s\n' "$selfcheck_text" | grep -oE '`[a-z][a-z-]*`' | tr -d '`')"
[ -n "$listed_ref_dirs" ] || fail "story-setup Phase 1 self-check list names no reference dirs"
for ref_name in $listed_ref_dirs; do
  [ -d "$SKILL_DIR/references/$ref_name" ] || fail "story-setup Phase 1 self-check lists a reference dir that does not exist: $ref_name"
done
assert_grep 'plot/emotion-modules\.md.*missing_primary_contract' "$AGENT_REFS_DIR/benchmark-style-load.md" "story-explorer must require the current emotion-module artifact"
assert_grep 'plot/pacing\.md.*missing_primary_contract' "$AGENT_REFS_DIR/benchmark-style-load.md" "story-explorer must require the current rhythm artifact"
assert_grep 'missing_primary_contract: true|missing_primary_contract": true' "$AGENT_REFS_DIR/benchmark-style-load.md" "story-explorer must emit missing_primary_contract for broken canonical artifacts"
assert_grep 'repair_action.*rerun /story-long-analyze Stage 3' "$AGENT_REFS_DIR/benchmark-style-load.md" "story-explorer must provide a repair action instead of silent fallback"
# Benchmark recall flow is read only on benchmark_style_load, and the template keeps only a pointer;
# context_load has no callers and was removed.
assert_grep 'agent-references/benchmark-style-load\.md' "$SKILL_DIR/references/templates/agents/story-explorer.md" "story-explorer must route benchmark_style_load to its agent reference"
assert_no_grep 'missing_primary_contract|context_load' "$SKILL_DIR/references/templates/agents/story-explorer.md" "story-explorer template must not inline the benchmark recall flow or the removed context_load"
# Handoff relies only on on-disk files: agents carry no cross-task persistent memory (memory would
# silently enable Write/Edit too).
for agent_template in "$SKILL_DIR"/references/templates/agents/*.md; do
  assert_no_grep '^memory:' "$agent_template" "agent templates must not enable persistent agent memory"
done
# Since 0.10 "what if benchmark material is missing" is defined only in benchmark-recall (project-files
# keeps only the directory tree and artifact table).
assert_grep 'missing_primary_contract' "$REPO_ROOT/skills/story-long-write/references/benchmark-recall.md" "story-long-write must not silently fallback for missing primary artifacts"
assert_grep 'how the chapter moves|plot threading|cast and relationships|ending setup and hook' "$SKILL_DIR/references/templates/agents/story-architect.md" "story-architect must output current chapter blueprint fields"
assert_grep 'How the chapter moves|Beat sheet|Causal chain|action cost and who gains the benefit' "$SKILL_DIR/references/templates/agents/consistency-checker.md" "consistency-checker must consume current outline blueprint fields"
assert_grep 'Tonal Punctuation Spectrum|Tone punctuation spectrum' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must enforce current tone punctuation"
assert_grep 'ellipsis.*never spammed|no stacked ellipses in narration' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must guard ellipsis punctuation"
assert_grep 'malformed dashes|no em-dash spam in narration|never spammed' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must guard em-dash punctuation"
assert_grep 'Tone punctuation spectrum' "$AGENT_REFS_DIR/format-and-structure.md" "agent references must include tone punctuation format rules"
assert_grep 'no stacked ellipses in narration' "$AGENT_REFS_DIR/format-and-structure.md" "agent references must guard ellipsis pause punctuation"
assert_grep 'no em-dash spam in narration; repair malformed dashes' "$AGENT_REFS_DIR/format-and-structure.md" "agent references must guard em-dash punctuation"
# Deslop methods were merged into deslop-guide.md (three layers: expression, scene craft, story) plus
# short-deslop.md (short-form coverage matrix), published from the same source; behavior criteria are
# checked by methods and real rewrite evaluation, while the deploy guard only checks readable
# interfaces and source parity.
for deslop_method in deslop-guide short-deslop; do
  assert_grep "agent-references/$deslop_method\\.md" "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must load the $deslop_method method"
  cmp -s "$AGENT_REFS_DIR/$deslop_method.md" "$REPO_ROOT/skills/story-deslop/references/$deslop_method.md" || fail "deployed deslop method is stale: $deslop_method"
done
assert_grep 'Expression layer' "$AGENT_REFS_DIR/deslop-guide.md" "deslop-guide must cover expression layer"
assert_grep 'Scene craft' "$AGENT_REFS_DIR/deslop-guide.md" "deslop-guide must cover narrative-focus layer"
assert_grep 'Story layer' "$AGENT_REFS_DIR/deslop-guide.md" "deslop-guide must cover story-logic layer"
assert_no_grep 'anti-ai-writing\.md' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must not load the removed deslop guide"
assert_grep 'check-ai-patterns\.js --check' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must require detector rescan handoff"
assert_grep 'never auto-enter prose drafting' "$REPO_ROOT/skills/story-long-write/SKILL.md" "story-long-write bare invocation must not auto-write prose"
assert_grep 'never default an existing project to a 3-chapter daily batch' "$REPO_ROOT/skills/story-long-write/SKILL.md" "story-long-write must not default existing projects to daily 3 chapters on bare invocation"
assert_grep 'stop at chapter-outline delivery' "$REPO_ROOT/skills/story-long-write/SKILL.md" "story-long-write opening flow must stop after outline by default"
assert_grep 'at most 3 chapters per turn' "$REPO_ROOT/skills/story-long-write/references/flow-drafting.md" "daily workflow must bound batch size to 3 chapters"
assert_grep 'stop when the batch is full' "$REPO_ROOT/skills/story-long-write/references/flow-drafting.md" "daily workflow must stop after bounded batch"
assert_grep 'outline/chapter-outline boundary|never go past the chapter-outline boundary' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must enforce the outline boundary"
# Anchored on the source template; OpenCode/Codex deploy via generate-opencode-assets.mjs /
# generate-codex-agents.mjs, generated directly from the source template.
assert_grep 'under.*don.t pad.*over.*compress-once' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must keep asymmetric wordcount handling"
assert_grep 'single over-length compression.*delete net content without adding meaning' "$SKILL_DIR/references/templates/agents/narrative-writer.md" "narrative-writer must keep one-pass semantic-preserving compression"
assert_grep 'recommend `/story-setup` first' "$REPO_ROOT/skills/story-import/SKILL.md" "story-import must answer setup-vs-import order before asking for source"
assert_grep 'do not rerun whole-book deconstruction; rebuild tracking directly' "$REPO_ROOT/skills/story-import/SKILL.md" "story-import must rebuild legacy tracking without re-analyzing the book"
assert_grep '\.story/work/import-record\.md' "$REPO_ROOT/skills/story-import/SKILL.md" "story-import must persist author decisions to the import record"
assert_grep 'exceeds about 25,000 words.*schedules fewer chapters' "$REPO_ROOT/skills/story-import/references/outline-reverse.md" "story-import must reverse outlines in bounded batches"
echo "  OK TS10 version + behavior anchors"

# TS11 — Outline-before-prose write guard (BLOCKING PreToolUse hook)
guard_root="$TMP_DIR/outline-guard"
mkdir -p "$guard_root/book/manuscript" "$guard_root/book/outline" "$guard_root/book/settings" \
         "$guard_root/short" "$guard_root/docs" \
         "$guard_root/impbook/manuscript" "$guard_root/deconstructions/impbook" \
         "$guard_root/impshort" "$guard_root/deconstructions/impshort"
setup_git_repo "$guard_root"
copy_hooks "$guard_root"
assert_file "$guard_root/.claude/hooks/run-story-hook.sh"

run_guard() {
  # $1 = file_path ; prints the hook exit code (0 allow, 2 block)
  local fp="$1" ec=0
  printf '{"tool_name":"Write","tool_input":{"file_path":"%s","content":"x"}}' "$fp" \
    | CLAUDE_PROJECT_DIR="$guard_root" bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard >/dev/null 2>&1 || ec=$?
  printf '%s' "$ec"
}

run_bash_guard() {
  # $1 = Bash command ; prints the hook exit code (0 allow, 2 block)
  local command_text="$1" ec=0 payload
  payload="$(python3 - "$command_text" <<'PY'
import json, sys
print(json.dumps({"tool_name": "Bash", "tool_input": {"command": sys.argv[1]}}, ensure_ascii=False))
PY
)"
  printf '%s' "$payload" \
    | CLAUDE_PROJECT_DIR="$guard_root" bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard >/dev/null 2>&1 || ec=$?
  printf '%s' "$ec"
}

# Long-form authorized flow: block missing outline / allow existing outline / tolerate chapter-number padding.
[ "$(run_guard 'book/manuscript/chapter-1-opening.md')" = "2" ] || fail "guard did not BLOCK long prose when outline missing"
write_outline "$guard_root/book/outline/chapter-1.md"
mkdir -p "$guard_root/book/tracking"
printf '{"schema_version":4,"state_revision":0,"last_committed_chapter":200}\n' > "$guard_root/book/tracking/_tracking-state.json"
printf '> Revision: 0\n' > "$guard_root/book/tracking/context.md"
[ "$(run_guard 'book/manuscript/chapter-1-opening.md')" = "0" ] || fail "guard wrongly blocked long prose when outline present"
mv "$guard_root/book/tracking/_tracking-state.json" "$guard_root/book/tracking/_state.bak"
[ "$(run_guard 'book/manuscript/chapter-1-opening.md')" = "2" ] || fail "guard did not BLOCK long prose when tracking state missing"
printf '{corrupt-json\n' > "$guard_root/book/tracking/_tracking-state.json"
[ "$(run_guard 'book/manuscript/chapter-1-opening.md')" = "2" ] || fail "guard did not BLOCK long prose when tracking state is corrupt JSON"
mv "$guard_root/book/tracking/_state.bak" "$guard_root/book/tracking/_tracking-state.json"
[ "$(run_guard 'book/manuscript/chapter-001-opening.md')" = "0" ] || fail "guard did not tolerate chapter-number zero padding (chapter-001 vs outline chapter-1)"
write_outline "$guard_root/book/outline/chapter-7-surprise.md"
[ "$(run_guard 'book/manuscript/chapter-7-x.md')" = "0" ] || fail "guard did not tolerate title-suffixed outline (chapter-7-surprise.md)"
# Soft gate: chapter jump / manual context revision / prior-chapter possible AI-tell allow (exit 0) with non-blocking advisory JSON.
printf '{"schema_version":4,"state_revision":1,"last_committed_chapter":1}\n' > "$guard_root/book/tracking/_tracking-state.json"
printf '> Revision: 0\n' > "$guard_root/book/tracking/context.md"
printf '# Chapter 1\nHis voice was low, yet it carried weight. His tone was low, yet it filled the room.\n' > "$guard_root/book/manuscript/chapter-1-old.md"
write_outline "$guard_root/book/outline/chapter-2.md"
soft_ec=0
soft_out="$(printf '{"tool_name":"Write","tool_input":{"file_path":"book/manuscript/chapter-2-new.md","content":"x"}}' \
  | CLAUDE_PROJECT_DIR="$guard_root" bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard 2>/dev/null)" || soft_ec=$?
[ "$soft_ec" = "0" ] || fail "softened pre-write warnings must allow write (exit 0), got $soft_ec"
printf '%s' "$soft_out" | grep -q 'Pre-write prose reminder' || fail "softened pre-write warnings did not emit advisory JSON: $soft_out"
printf '%s' "$soft_out" | grep -q 'voice-contrast' || fail "prior-chapter toxic prose advisory missing: $soft_out"
printf '%s' "$soft_out" | grep -q 'state_revision' || fail "manual context revision advisory missing: $soft_out"
printf '{"schema_version":4,"state_revision":0,"last_committed_chapter":200}\n' > "$guard_root/book/tracking/_tracking-state.json"
printf '> Revision: 0\n' > "$guard_root/book/tracking/context.md"
rm -f "$guard_root/book/manuscript/chapter-1-old.md" "$guard_root/book/outline/chapter-2.md"
# Short-form authorized flow: setting.md signal + missing section-outline -> block; add section-outline -> allow.
: > "$guard_root/short/setting.md"
[ "$(run_guard 'short/draft.md')" = "2" ] || fail "guard did not BLOCK short prose when section-outline.md missing"
: > "$guard_root/short/section-outline.md"
[ "$(run_guard 'short/draft.md')" = "0" ] || fail "guard wrongly blocked short prose when section-outline.md present"
# Non-story file / no short project signal -> allow (prefer missing a block to false blocking).
[ "$(run_guard 'book/settings/characters/hero.md')" = "0" ] || fail "guard wrongly blocked a non-prose file"
[ "$(run_guard 'docs/draft.md')" = "0" ] || fail "guard wrongly blocked a non-story draft.md (no setting.md signal)"
# Existing prose -> allow (continuation/rewrite/deslop).
: > "$guard_root/book/manuscript/chapter-9-x.md"
[ "$(run_guard 'book/manuscript/chapter-9-x.md')" = "0" ] || fail "guard wrongly blocked rewrite of an existing prose file"
# story-import migration flow: deconstructions/{book}/ source exists -> prose migrates before outline/section-outline, allow.
[ "$(run_guard 'impbook/manuscript/chapter-1-x.md')" = "0" ] || fail "guard wrongly blocked story-import LONG prose migration (deconstructions source present)"
: > "$guard_root/impshort/setting.md"
[ "$(run_guard 'impshort/draft.md')" = "0" ] || fail "guard wrongly blocked story-import SHORT prose migration (deconstructions source present)"
# Bash command surface: block only real prose writes; a read-only mention must not false-block. Chapter 8 has no outline, so writing blocks.
if command -v node >/dev/null 2>&1; then
  [ "$(run_bash_guard 'cat draft.md > book/manuscript/chapter-8-x.md')" = "2" ] \
    || fail "Claude Bash write bypassed prose pre-guard"
  [ "$(run_bash_guard 'grep -n book/manuscript/chapter-8-x.md notes.md')" = "0" ] \
    || fail "Claude Bash read-only mention was wrongly blocked"
  pad_err="$(printf '{"tool_name":"Write","tool_input":{"file_path":"book/manuscript/chapter-8-x.md","content":"x"}}' \
    | CLAUDE_PROJECT_DIR="$guard_root" bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard 2>&1 >/dev/null || true)"
  printf '%s' "$pad_err" | grep -q 'chapter-008\.md' || fail "missing-outline block must name the zero-padded outline file: $pad_err"
  var_payload="$(python3 - <<'PY'
import json
print(json.dumps({"tool_name": "Bash", "tool_input": {"command": 'PROJ=$PWD/book; cat draft.md > "$PROJ/manuscript/chapter-8-x.md"'}}, ensure_ascii=False))
PY
)"
  var_ec=0
  var_err="$(printf '%s' "$var_payload" \
    | CLAUDE_PROJECT_DIR="$guard_root" bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard 2>&1 >/dev/null)" || var_ec=$?
  [ "$var_ec" = "2" ] || fail "Claude Bash write behind an unexpanded shell variable must stay blocked"
  printf '%s' "$var_err" | grep -q 'unexpanded shell variable' || fail "shell-variable target block must say the path was not resolved: $var_err"

  write_outline "$guard_root/book/outline/chapter-8.md"
  mkdir -p "$guard_root/nested/book/manuscript"
  cwd_payload="$(python3 - "$guard_root/nested" <<'PY'
import json, sys
print(json.dumps({"cwd": sys.argv[1], "tool_name": "Bash", "tool_input": {"command": "cat > book/manuscript/chapter-8-x.md"}}, ensure_ascii=False))
PY
)"
  cwd_ec=0
  printf '%s' "$cwd_payload" \
    | CLAUDE_PROJECT_DIR="$guard_root" bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard >/dev/null 2>&1 || cwd_ec=$?
  [ "$cwd_ec" = "2" ] || fail "Claude Bash relative target ignored hook cwd"

  # When the shared core is broken, stay fail-open, but warn explicitly; never disguise a runtime
  # error as "no write target".
  cp "$guard_root/.claude/hooks/story_hook_core.js" "$guard_root/.claude/hooks/story_hook_core.js.bak"
  printf '%s\n' 'throw new Error("broken core fixture")' > "$guard_root/.claude/hooks/story_hook_core.js"
  broken_payload="$(python3 - <<'PY'
import json
print(json.dumps({"tool_name": "Bash", "tool_input": {"command": "cat > book/manuscript/chapter-8-x.md"}}, ensure_ascii=False))
PY
)"
  broken_ec=0
  broken_err="$(printf '%s' "$broken_payload" \
    | CLAUDE_PROJECT_DIR="$guard_root" bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard 2>&1 >/dev/null)" || broken_ec=$?
  mv "$guard_root/.claude/hooks/story_hook_core.js.bak" "$guard_root/.claude/hooks/story_hook_core.js"
  [ "$broken_ec" = "0" ] || fail "broken Bash guard core must preserve documented fail-open behavior"
  printf '%s' "$broken_err" | grep -q 'fail-open' \
    || fail "broken Bash guard core was silently ignored: $broken_err"
fi
echo "  OK TS11 outline-before-prose guard"

# TS11b — All hosts require Node.js 18+ (see the unified Node core note):
# when Node is absent, run-story-hook.sh emits an explicit warning and fails open (session-start
# prints a single-line install guide; pre-tool-prose-guard writes stderr warning and exits 0).
nonode_shim="$TMP_DIR/nonode-shim"
mkdir -p "$nonode_shim"
printf '#!/bin/sh\nexit 1\n' > "$nonode_shim/node"
chmod +x "$nonode_shim/node"
if ! PATH="$nonode_shim:$PATH" node -e "" >/dev/null 2>&1; then
  nonode_start="$(CLAUDE_PROJECT_DIR="$guard_root" PATH="$nonode_shim:$PATH" \
    bash "$guard_root/.claude/hooks/run-story-hook.sh" session-start 2>&1 || true)"
  echo "$nonode_start" | grep -q 'Node.js 18+' \
    || fail "session-start must emit a clear Node.js 18+ missing warning when node is unavailable: $nonode_start"
  nonode_ec=0
  nonode_err="$(printf '{"tool_name":"Write","tool_input":{"file_path":"book/manuscript/chapter-123-no-outline.md","content":"x"}}' \
    | CLAUDE_PROJECT_DIR="$guard_root" PATH="$nonode_shim:$PATH" \
      bash "$guard_root/.claude/hooks/run-story-hook.sh" pre-tool-prose-guard 2>&1 >/dev/null)" || nonode_ec=$?
  [ "$nonode_ec" = "0" ] || fail "pre-tool-prose-guard must fail open when node is absent (got $nonode_ec)"
  echo "$nonode_err" | grep -q 'Node.js 18+' \
    || fail "pre-tool-prose-guard must warn on stderr when node is absent: $nonode_err"
  echo "  OK TS11b unified Node.js 18+ missing fail-open + warning"
else
  echo "  SKIP TS11b (fake node shim could not shadow real node; skipping no-node regression)"
fi

# TS12 — Agents-pending-restart one-shot confirmation
restart_root="$TMP_DIR/restart-flag"
mkdir -p "$restart_root/.claude"
setup_git_repo "$restart_root"
copy_hooks "$restart_root"
copy_agent_refs "$restart_root"
write_sentinel "$restart_root"
touch "$restart_root/.claude/.agents-pending-restart"
# compact / clear are not new sessions: must not claim agents reloaded, and must not consume the flag.
for restart_source in compact clear; do
  restart_out="$(printf '{"hook_event_name":"SessionStart","source":"%s"}' "$restart_source" \
    | run_from_nested "$restart_root" session-start || true)"
  if echo "$restart_out" | grep -q 'are now registered and available'; then
    fail "session-start claimed agents reloaded on source=$restart_source"
  fi
  [ -f "$restart_root/.claude/.agents-pending-restart" ] || fail "session-start cleared the restart flag on source=$restart_source"
done
restart_out="$(printf '{"hook_event_name":"SessionStart","source":"startup"}' \
  | run_from_nested "$restart_root" session-start || true)"
echo "$restart_out" | grep -q 'are now registered and available' || fail "session-start did not confirm agents registered after restart flag"
[ ! -f "$restart_root/.claude/.agents-pending-restart" ] || fail "session-start did not clear the one-shot .agents-pending-restart flag"
echo "  OK TS12 restart-flag confirmation"

echo ""
echo "OK: story-setup deployment checks passed"
