#!/usr/bin/env python3
"""Behavior regression for the two-level author-memory transaction tool."""

from __future__ import annotations

import json
import random
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path
from typing import Any

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import (
    LONG_WRITE_SCRIPTS,
    NODE,
    node_eval,
    read_json,
    run_node,
)
from _test_helpers import (
    REPO_ROOT as REPO,
)
from _test_helpers import (
    make_memory_event as event,
)
from _test_helpers import (
    make_memory_pref as preference,
)
from _test_helpers import (
    make_memory_remember as remember,
)
from _test_helpers import (
    make_memory_tx as transaction,
)
from _test_helpers import (
    snapshot_tree as snapshot,
)
from _test_helpers import (
    write_json as _write_json,
)

TOOL = LONG_WRITE_SCRIPTS / "author_memory_commit.js"


def run(*args: str, expect: int = 0) -> subprocess.CompletedProcess[str]:
    return run_node(TOOL, *args, cwd=REPO, expect=expect)


def write_json(path: Path, document: object) -> None:
    _write_json(path, document, indent=2, trailing_newline=True)


def replacement(assertion: str, quote: str, **scope: Any) -> dict[str, Any]:
    document = preference(assertion, quote, **scope)
    document.pop("status")
    document.pop("conflicts_with")
    return document


def memory_dir(root: Path) -> Path:
    return root / ".story" / "author-memory"


def state(root: Path) -> dict[str, Any]:
    return read_json(memory_dir(root) / "_author-memory-state.json")


def save_state(root: Path, document: dict[str, Any]) -> None:
    _write_json(memory_dir(root) / "_author-memory-state.json", document, indent=1, trailing_newline=True)


def commit(workspace: Path, input_path: Path, document: dict[str, Any], *extra: str, expect: int = 0) -> subprocess.CompletedProcess[str]:
    write_json(input_path, document)
    return run("commit", "--workspace", str(workspace), "--input", str(input_path), *extra, expect=expect)


def record(workspace: Path, input_path: Path, document: dict[str, Any], *extra: str, expect: int = 0) -> subprocess.CompletedProcess[str]:
    write_json(input_path, document)
    return run("record", "--workspace", str(workspace), "--input", str(input_path), *extra, expect=expect)


def query(workspace: Path, *args: str, expect: int = 0) -> dict[str, Any]:
    result = run("query", "--workspace", str(workspace), *args, expect=expect)
    if expect:
        return {"stderr": result.stderr}
    document = json.loads(result.stdout)
    assert sum(len((line + "\n").encode("utf-8")) for line in document["lines"]) <= 2048, "lines handed to the executor are always <= 2048 bytes"
    return document


def run_node_check(js_code: str, payload: object = None) -> dict[str, Any]:
    return node_eval(js_code, TOOL, cwd=REPO, json_input=payload, parse_json=True)


KINDS = ("prose_style", "story_design", "workflow", "delivery", "interaction")


def synthetic_state(generator: random.Random, *, book: str | None, books: list[str], genres: list[str], workflows: list[str]) -> dict[str, Any]:
    """Synthesize a store: book=None is project-level (with legacy book items), otherwise that book's book-level store."""
    values = {"book": books, "genre": genres, "workflow": workflows}
    prefix = "BP" if book is not None else "AP"
    items = {}
    for number in range(1, generator.randint(1, 60) + 1):
        if book is None:
            level = generator.choice(["global", "global", "book", "genre", "workflow"])
            value = None if level == "global" else generator.choice(values[level])
        else:
            level, value = "book", book
        items[f"{prefix}{number:03d}"] = {
            "id": f"{prefix}{number:03d}",
            "kind": generator.choice(KINDS),
            "scope": {"level": level, "value": value},
            "assertion": "x" * generator.randint(1, 135),
            "status": generator.choice(["active"] * 6 + ["pending", "superseded"]),
            "importance": generator.choice(["low", "medium", "high"]),
            "updated_revision": generator.randint(1, 500),
            "confirmation_count": generator.randint(0, 9),
        }
    document: dict[str, Any] = {"items": items, "state_revision": generator.randint(1, 9999), "journal": []}
    if book is not None:
        document["book"] = book
    return document


def assert_no_false_negatives() -> None:
    """Core invariant: no warning on write receipt implies no real query drops an item."""
    books = ["BookA", "Lucky", "lucky", "LUCKY", "BookB"]
    genres = ["Mystery", "Urban", "urban"]
    workflows = ["novels", "short", "SHORT"]
    generator = random.Random(4290918)
    cases = []
    for _ in range(300):
        project_state = synthetic_state(generator, book=None, books=books, genres=genres, workflows=workflows)
        visible_book = generator.choice(books + [None])
        book_state = None if visible_book is None else synthetic_state(generator, book=visible_book, books=books, genres=genres, workflows=workflows)
        cases.append({"project_state": project_state, "book_state": book_state})
    js = r"""
const fs = require('fs');
const assert = require('assert');
const mod = require(process.argv[1]);
const { cases, genres, workflows } = JSON.parse(fs.readFileSync(0, 'utf8'));
let warnedLibraries = 0;
for (const { project_state, book_state } of cases) {
  const warnings = mod.queryBudgetWarnings(project_state, book_state);
  if (warnings.some((w) => w.includes('worst-case query'))) warnedLibraries += 1;
  for (const [task, kinds] of Object.entries(mod.QUERY_COMBOS)) {
    if (warnings.some((w) => w.includes(task))) continue;
    for (const genre of [...genres, null]) {
      for (const workflow of [...workflows, null]) {
        const requested = { genre, workflow };
        const visList = book_state ? [book_state, null] : [null];
        for (const visible of visList) {
          const { omittedIds } = mod.mergedQuery(project_state, visible, new Set(kinds), requested);
          assert.equal(omittedIds.length, 0,
            `write side did not warn "${task}", but query(book_root=${visible ? 'yes' : 'no'}, genre=${genre}, workflow=${workflow}) dropped ${omittedIds}`);
        }
      }
    }
  }
}
assert(warnedLibraries > 20, `warnedLibraries=${warnedLibraries} <= 20`);
process.stdout.write(JSON.stringify({ warnedLibraries }));
"""
    run_node_check(js, {"cases": cases, "genres": genres, "workflows": workflows})


def assert_slice_weight_uses_rendered_lines() -> None:
    """Choosing the heaviest slice must measure the lines the executor reads, same ruler as filling."""
    js = r"""
const assert = require('assert');
const mod = require(process.argv[1]);
const item = (number, value, assertion) => ({
  id: `AP${String(number).padStart(3, '0')}`, kind: 'prose_style',
  scope: { level: 'genre', value }, assertion, status: 'active',
  importance: 'medium', updated_revision: 400, confirmation_count: 1,
});
const items = {};
for (let i = 0; i < 12; i++) items[`AP${String(i + 1).padStart(3, '0')}`] = item(i + 1, 'GroupA'.repeat(60), `Ashort${i}`);
for (let i = 0; i < 12; i++) items[`AP${String(i + 100).padStart(3, '0')}`] = item(i + 100, 'GroupB', `Bpref${i}: ` + 'x'.repeat(165));
const heavyJson = Object.values(items).filter((e) => e.scope.value.startsWith('GroupA'));
const heavyLines = Object.values(items).filter((e) => e.scope.value === 'GroupB');
const jsonWeight = (arr) => arr.reduce((a, e) => a + Buffer.byteLength(JSON.stringify(mod.compactItem(e)), 'utf8'), 0);
assert(jsonWeight(heavyJson) > jsonWeight(heavyLines));
assert(mod.sliceWeight(heavyJson) < mod.sliceWeight(heavyLines));
assert.equal(mod.fitItems([...heavyJson].sort(mod.compareQueryItems), 700).omittedIds.length, 0);
assert(mod.fitItems([...heavyLines].sort(mod.compareQueryItems), 700).omittedIds.length > 0);
const warnings = mod.queryBudgetWarnings({ items, state_revision: 700, journal: [] }, null);
assert(warnings.some((w) => w.includes('worst-case query')));

const entry = (number, level, value, chars) => ({ ...item(number, value || '', 'x'.repeat(chars)), scope: { level, value } });
const mixed = {};
for (let i = 0; i < 12; i++) mixed[`AP${String(i + 1).padStart(3, '0')}`] = entry(i + 1, 'global', null, 130);
mixed['AP013'] = entry(13, 'global', null, 18);
for (let i = 0; i < 3; i++) mixed[`AP${String(i + 20).padStart(3, '0')}`] = entry(i + 20, 'genre', 'GroupA', 122);
for (let i = 0; i < 5; i++) mixed[`AP${String(i + 30).padStart(3, '0')}`] = entry(i + 30, 'genre', 'GroupB', 72);
const fewLong = Object.values(mixed).filter((e) => e.scope.value === 'GroupA');
const manyShort = Object.values(mixed).filter((e) => e.scope.value === 'GroupB');
assert(fewLong.reduce((a, e) => a + Buffer.byteLength(e.assertion, 'utf8'), 0) > manyShort.reduce((a, e) => a + Buffer.byteLength(e.assertion, 'utf8'), 0));
assert(mod.sliceWeight(fewLong) < mod.sliceWeight(manyShort));
const library = { items: mixed, state_revision: 700, journal: [] };
assert(mod.mergedQuery(library, null, new Set(['prose_style']), { genre: 'GroupB', workflow: null }).omittedIds.length > 0);
assert(mod.queryBudgetWarnings(library, null).some((w) => w.includes('worst-case query')));
"""
    run_node_check(js)


def assert_omitted_follow_priority_and_lines_fit() -> None:
    """Fill measures only the lines the executor reads; all omitted items are listed, in candidate priority, with the start of the assertion."""
    js = r"""
const assert = require('assert');
const mod = require(process.argv[1]);
const items = Array.from({ length: 40 }, (_, idx) => {
  const number = idx + 1;
  return {
    id: `AP${String(number).padStart(3, '0')}`, kind: 'prose_style',
    scope: { level: 'global', value: null }, assertion: `item${number}` + 'x'.repeat(110),
    importance: 'medium', updated_revision: 100 - number, confirmation_count: 1,
  };
});
items.sort(mod.compareQueryItems);
const { result, omittedIds: omitted } = mod.fitItems(items.map((x) => ({ ...x })), 500);
const order = Object.fromEntries(items.map((item, idx) => [item.id, idx]));
assert(omitted.length > 20);
assert.equal(result.items.length + result.omitted, items.length);
assert.deepEqual(result.omitted_ids, omitted);
assert.deepEqual(omitted, [...omitted].sort((a, b) => order[a] - order[b]));
assert.deepEqual(new Set(Object.keys(result.omitted_summaries)), new Set(omitted));
assert(Object.values(result.omitted_summaries).every((s) => Array.from(s).length <= 15));
assert.deepEqual(result.lines, result.items.map((item) => `- ${item.assertion} (${item.id})`));
const used = result.lines.reduce((a, line) => a + Buffer.byteLength(line + '\n', 'utf8'), 0);
assert(used <= mod.QUERY_MAX_BYTES);
const firstDropped = items.find((item) => item.id === omitted[0]);
assert(used + mod.lineBytes(firstDropped) > mod.QUERY_MAX_BYTES);
const full = items.slice(0, 15).map((item) => ({ ...item, assertion: 'x'.repeat(120) }));
assert.equal(mod.fitItems(full, 500).omittedIds.length, 0);
assert.deepEqual(new Set(Object.keys(result.omitted_importance)), new Set(omitted));
const exact = [...full, { ...items[15], assertion: 'x'.repeat(72) }];
assert.equal(exact.reduce((a, item) => a + mod.lineBytes(item), 0), mod.QUERY_MAX_BYTES);
assert.equal(mod.fitItems(exact, 500).omittedIds.length, 0);
const over = [...full, { ...items[15], assertion: 'x'.repeat(72) + 'x' }];
assert.deepEqual(mod.fitItems(over, 500).omittedIds, [items[15].id]);
const queue = [...full.slice(0, 14), { ...items[20], assertion: 'long'.repeat(250) }, { ...items[21], assertion: 'short' }];
const { result: skippedResult, omittedIds: skipped } = mod.fitItems(queue, 500);
assert.deepEqual(skipped, [items[20].id]);
assert.equal(skippedResult.items[skippedResult.items.length - 1].id, items[21].id);
"""
    run_node_check(js)


def assert_single_root_layout(temporary: Path, input_path: Path) -> None:
    """Single-book layout (book root is the workspace): the two stores would share a default path, so book-level memory moves into book/."""
    # ---- Fresh workspace: write one project-level and one book-level item; query returns both ----
    fresh = temporary / "SingleBook"
    fresh.mkdir()
    root_args = ("--book-root", str(fresh))
    book_pref = preference("This book moves with short dialogue", "Keep dialogue shorter throughout this book.", scope_level="book", scope_value="SingleBook")
    first = json.loads(record(fresh, input_path, remember("sr-global", preference("Global: verbs carry weight", "Remember: verbs carry weight.")), *root_args).stdout)
    assert first["store"] == "project" and first["receipt"] == "Author Memory Receipt: r1 · AP001"
    booked = json.loads(record(fresh, input_path, remember("sr-book", book_pref), *root_args).stdout)
    assert booked["store"] == "book" and booked["book"] == "SingleBook" and booked["receipt"] == "Author Memory Receipt: r1 · BP001"
    book_dir = memory_dir(fresh) / "book"
    assert Path(booked["root"]) == book_dir.resolve(), "book-level store must live in a subdirectory and not share state with project-level"
    assert "book" not in state(fresh) and list(state(fresh)["items"]) == ["AP001"]
    assert json.loads((book_dir / "_author-memory-state.json").read_text(encoding="utf-8"))["book"] == "SingleBook"
    # After writing to book-level memory, project-level writes and queries still work (previously this always reported state.book)
    second = json.loads(record(fresh, input_path, remember("sr-global-2", preference("Global: no lyrical paragraph endings", "Remember: no lyrical paragraph endings.")), *root_args).stdout)
    assert second["item_ids"] == ["AP002"] and second["warnings"] == []
    assert [item["id"] for item in query(fresh, "--kind", "prose_style", *root_args)["items"]] == ["BP001", "AP002", "AP001"]
    assert [item["id"] for item in query(fresh, "--kind", "prose_style")["items"]] == ["AP002", "AP001"], "without --book-root, book-level items are not visible"
    forgot = json.loads(record(fresh, input_path, event("sr-forget", {"action": "forget", "item_id": "BP001", "quote": "x", "reason": "x"}), *root_args).stdout)
    assert forgot["store"] == "book" and forgot["item_ids"] == ["BP001"]
    run("check", "--workspace", str(fresh), *root_args)

    # ---- v0.7.10 single-root legacy store: query / book-level record / migrate all work; book name comes from legacy items ----
    legacy = temporary / "novel-root"  # directory name is not the book name
    legacy.mkdir()
    legacy_args = ("--book-root", str(legacy))
    record(legacy, input_path, remember("v710-global", preference("Global: use fewer exclamation marks", "Remember: use fewer exclamation marks.")))
    seeded = state(legacy)
    old_item = json.loads(json.dumps(seeded["items"]["AP001"], ensure_ascii=False))
    old_item.update({"id": "AP002", "scope": {"level": "book", "value": "Harbor-Letters"}, "assertion": "Harbor Letters: leave a hook at chapter end", "confirmation_count": 2})
    seeded["items"]["AP002"] = old_item
    seeded["next_item_number"] = 3
    save_state(legacy, seeded)
    run("init", "--workspace", str(legacy))
    assert [item["id"] for item in query(legacy, "--kind", "prose_style", *legacy_args)["items"]] == ["AP001"], "legacy book items do not enter queries before migrate"
    fresh_book = json.loads(record(legacy, input_path, remember("v710-book", preference(
        "Harbor Letters: short dialogue", "Keep dialogue shorter throughout this book.", scope_level="book", scope_value="Harbor-Letters",
    )), *legacy_args).stdout)
    assert fresh_book["book"] == "Harbor-Letters" and fresh_book["item_ids"] == ["BP001"], "in single-book layout the book name defaults to the sole legacy book name, not the directory name"
    moved = json.loads(run("migrate", "--workspace", str(legacy), *legacy_args).stdout)
    assert moved["migrated"] == [{"from": "AP002", "to": "BP002"}] and moved["book"] == "Harbor-Letters"
    after = state(legacy)
    assert "book" not in after and after["items"]["AP002"]["status"] == "superseded"
    moved_book = json.loads((memory_dir(legacy) / "book" / "_author-memory-state.json").read_text(encoding="utf-8"))
    assert moved_book["items"]["BP002"]["confirmation_count"] == 2
    assert [item["id"] for item in query(legacy, "--kind", "prose_style", *legacy_args)["items"]] == ["BP002", "BP001", "AP001"]
    assert json.loads(run("migrate", "--workspace", str(legacy), *legacy_args).stdout)["migrated"] == []
    run("check", "--workspace", str(legacy), *legacy_args)

    # ---- Workspace corrupted by an older version: project-level path holds book-level state; running with a book root self-heals ----
    donor = temporary / "donor-workspace"
    donor_root = donor / "novels" / "Harbor-Letters"
    donor_root.mkdir(parents=True)
    record(donor, input_path, remember("donor-book", preference(
        "Harbor Letters: short dialogue", "Keep dialogue shorter throughout this book.", scope_level="book", scope_value="Harbor-Letters",
    )), "--book-root", str(donor_root))
    broken = temporary / "broken-store"
    shutil.copytree(memory_dir(donor_root), memory_dir(broken))
    broken_args = ("--book-root", str(broken))
    assert "--book-root" in query(broken, "--kind", "prose_style", expect=2)["stderr"], "the error must explain how to self-heal"
    before_failure = snapshot(memory_dir(broken))
    record(broken, input_path, remember("broken-global", preference("Global: short titles", "Remember: short titles.")), expect=2)
    assert snapshot(memory_dir(broken)) == before_failure
    healed = query(broken, "--kind", "prose_style", *broken_args)
    assert [item["id"] for item in healed["items"]] == ["BP001"] and healed["book_revision"] == 1
    assert "book" not in state(broken) and state(broken)["state_revision"] == 0, "write an empty state at the project-level path"
    relocated = json.loads((memory_dir(broken) / "book" / "_author-memory-state.json").read_text(encoding="utf-8"))
    assert relocated["book"] == "Harbor-Letters" and list(relocated["items"]) == ["BP001"], "relocation does not change state content"
    run("check", "--workspace", str(broken), *broken_args)
    assert json.loads(record(broken, input_path, remember("healed-global", preference("Global: short titles", "Remember: short titles."))).stdout)["item_ids"] == ["AP001"]
    booked_again = json.loads(record(broken, input_path, remember("healed-book", preference(
        "Harbor Letters: fewer metaphors", "Use fewer metaphors in this book.", scope_level="book", scope_value="Harbor-Letters",
    )), *broken_args).stdout)
    assert booked_again["item_ids"] == ["BP002"]
    # When both locations hold book-level state, do not guess; name both files in the error
    shutil.copy(memory_dir(donor_root) / "_author-memory-state.json", memory_dir(broken) / "_author-memory-state.json")
    assert "cannot auto-relocate" in query(broken, "--kind", "prose_style", *broken_args, expect=2)["stderr"]


def error_text(stderr: str) -> str:
    """Errors are JSON (ensure_ascii), so Windows path backslashes are escaped; extract the field text before comparing."""
    try:
        return str(json.loads(stderr)["error"])
    except (ValueError, KeyError, TypeError):
        return stderr


def assert_book_dir_is_not_single_root(temporary: Path, input_path: Path) -> None:
    """A book directory in a multi-book workspace is mistakenly passed as --workspace (the book directory also has .story/author-memory/):
    do not move book-level state as if this were single-book layout; error with zero writes; the correct call still works."""
    workspace = temporary / "multi-book-workspace"
    book_root = workspace / "novels" / "BookA"
    book_root.mkdir(parents=True)
    book_args = ("--book-root", str(book_root))
    record(workspace, input_path, remember("mb-global", preference("Global: verbs carry weight", "Remember: verbs carry weight.")))
    record(workspace, input_path, remember("mb-book", preference(
        "BookA: short dialogue", "Keep dialogue shorter throughout this book.", scope_level="book", scope_value="BookA",
    )), *book_args)
    before = snapshot(workspace)
    mistaken = ("--workspace", str(book_root), *book_args)
    for command in (("query", "--kind", "prose_style"), ("init",), ("check",), ("migrate",)):
        failed = run(command[0], *mistaken, *command[1:], expect=2)
        assert f"pass --workspace {workspace.resolve()}" in error_text(failed.stderr), failed.stderr
    record(book_root, input_path, remember("mb-book-2", preference(
        "BookA: fewer metaphors", "Use fewer metaphors in this book.", scope_level="book", scope_value="BookA",
    )), *book_args, expect=2)
    assert snapshot(workspace) == before, "passing a book directory as workspace must not modify any file"
    assert not (memory_dir(book_root) / "book").exists()
    # When passed without --book-root, the hint must not only say "rerun with --book-root {workspace}"
    hint = query(book_root, "--kind", "prose_style", expect=2)["stderr"]
    assert "pass the creative workspace root" in hint and "single-book layout" in hint, hint
    # The correct call still works
    assert [item["id"] for item in query(workspace, "--kind", "prose_style", *book_args)["items"]] == ["BP001", "AP001"]
    run("check", "--workspace", str(workspace), *book_args)

    # Two other signs: an ancestor has .active-book, or an ancestor has a project-level store (book dir not under novels/ or short-stories/)
    marked = temporary / "marked-workspace"
    (marked / "drafts" / "BookB").mkdir(parents=True)
    (marked / ".active-book").write_text("drafts/BookB\n", encoding="utf-8")
    nested = marked / "drafts" / "BookB"
    assert f"pass --workspace {marked.resolve()}" in error_text(run("init", "--workspace", str(nested), "--book-root", str(nested), expect=2).stderr)
    stored = temporary / "project-workspace"
    (stored / "BookC").mkdir(parents=True)
    run("init", "--workspace", str(stored))
    nested = stored / "BookC"
    assert f"pass --workspace {stored.resolve()}" in error_text(run("init", "--workspace", str(nested), "--book-root", str(nested), expect=2).stderr)
    assert not memory_dir(nested).exists()


def assert_write_lock_blocks_busy_and_serializes_writes(temporary: Path, input_path: Path) -> None:
    """The write lock times out when the lock file is busy and serializes concurrent record writes without losing updates."""
    lock_ws = temporary / "lock-workspace"
    lock_ws.mkdir()
    run("init", "--workspace", str(lock_ws))
    lock_file = memory_dir(lock_ws) / ".author-memory.lock"
    lock_file.write_text("pid=99999\n", encoding="utf-8")
    try:
        probe = node_eval(
            "const mod = require(process.argv[1]);"
            "const store = mod.projectStore(process.argv[2]);"
            "try { mod.withStoreWriteLock(store, () => {}, { timeoutSeconds: 0.15 }); process.exit(1); }"
            "catch (err) {"
            "  if (!(err instanceof mod.AuthorMemoryError) || !/lock is busy or stale/.test(err.message)) process.exit(3);"
            "  process.stdout.write(err.message);"
            "}",
            TOOL, lock_ws, expect=None,
        )
        assert probe.returncode == 0, f"busy lock must throw AuthorMemoryError: {probe.returncode} {probe.stdout} {probe.stderr}"
    finally:
        lock_file.unlink(missing_ok=True)

    # Four concurrent record processes write the same workspace: all succeed, revision advances to 4, no lock file left.
    race_ws = temporary / "race-workspace"
    race_ws.mkdir()
    procs = []
    for idx in range(4):
        ev_file = temporary / f"race-ev-{idx}.json"
        ev_file.write_text(
            json.dumps(
                remember(f"race-{idx}", preference(f"Concurrent preference {idx}: keep short-sentence rhythm", f"The author said item {idx}.")),
                ensure_ascii=False,
            ),
            encoding="utf-8",
        )
        procs.append(
            subprocess.Popen(
                [NODE, str(TOOL), "record", "--workspace", str(race_ws), "--input", str(ev_file)],
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
                encoding="utf-8",
            )
        )
    for proc in procs:
        out, err = proc.communicate(timeout=30)
        assert proc.returncode == 0, f"concurrent record failed: {out} {err}"
    race_state = state(race_ws)
    assert race_state["state_revision"] == 4, f"expected revision 4, got {race_state['state_revision']}"
    assert len(race_state["items"]) == 4, f"expected 4 items, got {len(race_state['items'])}"
    assert not (memory_dir(race_ws) / ".author-memory.lock").exists(), "lockfile must be cleaned up"
    run("check", "--workspace", str(race_ws))


def assert_single_root_case_insensitive_path(temporary: Path, input_path: Path) -> None:
    """On a case-insensitive filesystem (macOS APFS default), book roots differing only by case are the same directory."""
    probe = temporary / "CaseProbe"
    probe.mkdir()
    if not (temporary / "caseprobe").exists():
        return  # no such alias on case-sensitive filesystems
    workspace = temporary / "Book"
    workspace.mkdir()
    alias = ("--book-root", str(temporary / "book"))
    record(workspace, input_path, remember("ci-global", preference("Global: verbs carry weight", "Remember: verbs carry weight.")), *alias)
    booked = json.loads(record(workspace, input_path, remember("ci-book", preference(
        "Short dialogue in this book", "Keep dialogue shorter throughout this book.", scope_level="book", scope_value="Book",
    )), *alias).stdout)
    assert booked["item_ids"] == ["BP001"] and Path(booked["root"]).name == "book", "a book root differing only by case also uses the single-book subdirectory"
    assert "book" not in state(workspace), "project-level state must not be occupied by book-level items"
    assert [item["id"] for item in query(workspace, "--kind", "prose_style", *alias)["items"]] == ["BP001", "AP001"]


def assert_other_store_failure_is_nonfatal(temporary: Path, input_path: Path) -> None:
    """After the write lands, failing to read the other store only degrades to a warning: an error would make the agent tell the author "not remembered",
    and retrying with a new event_id would create duplicate items."""
    workspace = temporary / "read-failure-workspace"
    book_root = workspace / "novels" / "BookA"
    book_root.mkdir(parents=True)
    missing = ("--book-root", str(workspace / "novels" / "missing-book"))
    global_event = remember("nf-global", preference("Global: verbs carry weight", "Remember: verbs carry weight."))
    written = json.loads(record(workspace, input_path, global_event, *missing).stdout)
    assert written["ok"] and written["receipt"] == "Author Memory Receipt: r1 · AP001"
    assert any("reading the" in warning and "book root does not exist" in warning for warning in written["warnings"])
    assert state(workspace)["state_revision"] == 1
    replayed = json.loads(record(workspace, input_path, global_event, *missing).stdout)
    assert replayed["replayed"] is True and len(state(workspace)["items"]) == 1, "retry must not create duplicate items"
    committed = json.loads(commit(workspace, input_path, transaction("nf-tx", 1, [
        {"action": "remember", "preference": preference("Global: no lyrical paragraph endings", "Remember: no lyrical paragraph endings.")},
    ]), *missing).stdout)
    assert committed["item_ids"] == ["AP002"] and any("reading the" in warning for warning in committed["warnings"])

    record(workspace, input_path, remember("nf-book", preference(
        "BookA: short dialogue", "Keep dialogue shorter throughout this book.", scope_level="book", scope_value="BookA",
    )), "--book-root", str(book_root))
    mismatched = json.loads(record(workspace, input_path, remember("nf-global-2", preference("Global: short titles", "Remember: short titles.")),
                                   "--book-root", str(book_root), "--book", "BookB").stdout)
    assert mismatched["item_ids"] == ["AP003"] and any("does not match" in warning for warning in mismatched["warnings"])

    (memory_dir(workspace) / "_author-memory-state.json").write_text("{broken", encoding="utf-8")
    book_written = json.loads(record(workspace, input_path, remember("nf-book-2", preference(
        "BookA: fewer metaphors", "Use fewer metaphors in this book.", scope_level="book", scope_value="BookA",
    )), "--book-root", str(book_root)).stdout)
    assert book_written["item_ids"] == ["BP002"] and any("reading the project-level store failed" in warning for warning in book_written["warnings"])
    assert state(book_root)["state_revision"] == 2


def main() -> None:
    with tempfile.TemporaryDirectory(prefix="author-memory-test-") as temporary:
        workspace = Path(temporary) / "creative-workspace"
        workspace.mkdir()
        input_path = Path(temporary) / "transaction.json"
        memory = memory_dir(workspace)

        empty_query = query(workspace, "--kind", "prose_style")
        assert empty_query["items"] == []
        assert not memory.exists(), "a read-only query must not initialize author memory"

        init_result = json.loads(run("init", "--workspace", str(workspace)).stdout)
        assert init_result["revision"] == 0 and init_result["store"] == "project"
        assert {path.name for path in memory.iterdir()} == {
            "_author-memory-state.json",
            "author-profile.md",
            "change-log.md",
        }
        run("check", "--workspace", str(workspace))

        first = transaction(
            "tx-active",
            0,
            [{"action": "remember", "preference": preference(
                "Keep dialogue short and carry emotion through action, without long explanations",
                "Keep dialogue shorter from now on; put emotion in action, do not make characters explain at length.",
            )}],
        )
        commit(workspace, input_path, first)
        current = state(workspace)
        assert current["state_revision"] == 1
        assert current["items"]["AP001"]["status"] == "active"
        assert "AP001" in (memory / "author-profile.md").read_text(encoding="utf-8")

        replay = commit(workspace, input_path, first)
        assert json.loads(replay.stdout)["replayed"] is True
        assert state(workspace)["state_revision"] == 1

        reused = json.loads(json.dumps(first, ensure_ascii=False))
        reused["operations"][0]["preference"]["quote"] = "different content for the same ID"
        before_failure = snapshot(memory)
        error = commit(workspace, input_path, reused, expect=2)
        assert "different content" in error.stderr
        assert snapshot(memory) == before_failure

        # ---- 0.10: pending/conflict candidates and decide are gone; inference no longer writes (#436) ----
        for status, conflicts in (("pending", None), ("conflict", ["AP001"])):
            candidate_pref = preference(
                "candidates are no longer stored", "Something like that, I guess.", status=status
            )
            if conflicts is not None:
                candidate_pref["conflicts_with"] = conflicts
            candidate = transaction(f"tx-{status}-rejected", 1, [{"action": "remember", "preference": candidate_pref}])
            before_failure = snapshot(memory)
            error = commit(workspace, input_path, candidate, expect=2)
            assert "pending or conflicting candidates are no longer stored" in error.stderr, "rejection must tell the agent to ask the author first"
            assert snapshot(memory) == before_failure
        second = transaction(
            "tx-second",
            1,
            [{"action": "remember", "preference": preference(
                "Prefer concrete object details over direct psychological exposition",
                "From now on, ground inner thoughts in objects.",
            )}],
        )
        commit(workspace, input_path, second)
        assert state(workspace)["items"]["AP002"]["status"] == "active"

        for inferred_source in ("inferred_pattern", "repeated_correction"):
            inferred = transaction(
                f"tx-{inferred_source}",
                2,
                [{"action": "remember", "preference": preference(
                    "inferred habits are no longer stored",
                    "It looks that way from the drafts.",
                    status="pending",
                    source=inferred_source,
                )}],
            )
            before_failure = snapshot(memory)
            error = commit(workspace, input_path, inferred, expect=2)
            assert "is no longer written" in error.stderr and "explicit_user" in error.stderr, "rejection must tell the agent how to fix it"
            assert snapshot(memory) == before_failure

        restate = transaction(
            "tx-restate",
            2,
            [{"action": "remember", "preference": preference(
                "Prefer concrete object details over direct psychological exposition",
                "Yes, this is also a long-term habit of mine.",
            )}],
        )
        commit(workspace, input_path, restate)
        assert state(workspace)["items"]["AP002"]["confirmation_count"] == 2

        third = transaction(
            "tx-third",
            3,
            [{"action": "remember", "preference": preference(
                "Allow longer tentative dialogue",
                "Let dialogue slow down and probe for several more rounds.",
            )}],
        )
        commit(workspace, input_path, third)
        # Directly edit state to simulate a legacy conflict candidate (conflicting with AP001): excluded from query, only replace / forget can remove it.
        legacy_conflict = state(workspace)
        legacy_conflict["items"]["AP003"]["status"] = "conflict"
        legacy_conflict["items"]["AP003"]["conflicts_with"] = ["AP001"]
        save_state(workspace, legacy_conflict)
        run("init", "--workspace", str(workspace))
        assert "AP003" not in [item["id"] for item in query(workspace, "--kind", "prose_style")["items"]]

        illegal_activation = transaction(
            "tx-illegal-conflict-activation",
            4,
            [{
                "action": "decide",
                "item_id": "AP003",
                "decision": "activate",
                "quote": "Activate it.",
                "reason": "decide is gone",
            }],
        )
        before_failure = snapshot(memory)
        error = commit(workspace, input_path, illegal_activation, expect=2)
        assert "decide is no longer supported" in error.stderr
        assert snapshot(memory) == before_failure

        replace = transaction(
            "tx-replace",
            4,
            [{
                "action": "replace",
                "old_ids": ["AP001", "AP003"],
                "preference": replacement(
                    "Allow longer tentative dialogue, but avoid explaining the setting",
                    "Dialogue can slow down and probe more, but still do not explain the setting through lines.",
                ),
            }],
        )
        commit(workspace, input_path, replace)
        current = state(workspace)
        assert current["items"]["AP001"]["status"] == "superseded"
        assert current["items"]["AP003"]["status"] == "superseded"
        assert current["items"]["AP004"]["status"] == "active"
        assert current["items"]["AP001"]["superseded_by"] == "AP004"

        forget = transaction(
            "tx-forget",
            5,
            [{
                "action": "forget",
                "item_id": "AP002",
                "quote": "Forget this preference.",
                "reason": "author withdrew it",
            }],
        )
        commit(workspace, input_path, forget)
        assert state(workspace)["items"]["AP002"]["status"] == "superseded"

        reinforce_preference = replacement(
            "Allow longer tentative dialogue, but avoid explaining the setting",
            "Keep going with slower dialogue and less explanation.",
        )
        reinforce_preference["status"] = "active"
        reinforce_preference["conflicts_with"] = []
        reinforce = transaction(
            "tx-reinforce",
            6,
            [{"action": "remember", "preference": reinforce_preference}],
        )
        commit(workspace, input_path, reinforce)
        current = state(workspace)
        assert current["next_item_number"] == 5
        assert current["items"]["AP004"]["confirmation_count"] == 2
        assert len(current["items"]["AP004"]["evidence"]) == 2

        stale = transaction(
            "tx-stale",
            5,
            [{"action": "forget", "item_id": "AP004", "quote": "stale transaction", "reason": "stale"}],
        )
        before_failure = snapshot(memory)
        error = commit(workspace, input_path, stale, expect=2)
        assert "stale state revision" in error.stderr
        assert snapshot(memory) == before_failure

        partial_failure = transaction(
            "tx-partial-failure",
            7,
            [
                {"action": "remember", "preference": preference("must not be written", "This transaction will fail later.")},
                {"action": "forget", "item_id": "AP999", "quote": "missing-book", "reason": "force rollback"},
            ],
        )
        before_failure = snapshot(memory)
        error = commit(workspace, input_path, partial_failure, expect=2)
        assert "unknown item AP999" in error.stderr
        assert snapshot(memory) == before_failure

        unknown_field = transaction(
            "tx-unknown-field",
            7,
            [{"action": "forget", "item_id": "AP004", "quote": "x", "reason": "x", "extra": True}],
        )
        before_failure = snapshot(memory)
        error = commit(workspace, input_path, unknown_field, expect=2)
        assert "unsupported fields" in error.stderr
        assert snapshot(memory) == before_failure

        profile = memory / "author-profile.md"
        profile.write_text(profile.read_text(encoding="utf-8") + "manual pollution\n", encoding="utf-8")
        # Default check emits drift_warnings (exit 0); --strict exits 2.
        soft_check = json.loads(run("check", "--workspace", str(workspace)).stdout)
        assert soft_check["ok"] is True and len(soft_check["drift_warnings"]) == 1
        assert "stale or edited" in soft_check["drift_warnings"][0]["message"]
        assert "Ask the author" in soft_check["drift_warnings"][0]["prompt"]
        check_error = run("check", "--workspace", str(workspace), "--strict", expect=2)
        assert "stale or edited" in check_error.stderr
        replay = commit(workspace, input_path, reinforce)
        assert json.loads(replay.stdout)["replayed"] is True
        run("check", "--workspace", str(workspace), "--strict")
        assert "manual pollution" not in profile.read_text(encoding="utf-8")

        record_event = remember("conversation-message-42", preference(
            "Use concrete objects to carry emotion globally",
            "From now on, let emotion land on concrete objects.",
        ))
        recorded = json.loads(record(workspace, input_path, record_event).stdout)
        assert recorded["receipt"] == "Author Memory Receipt: r8 · AP005"
        assert recorded["replayed"] is False and recorded["store"] == "project"

        queried = query(workspace, "--kind", "prose_style", "--book", "Harbor-Letters")
        assert [item["id"] for item in queried["items"]] == ["AP005", "AP004"], "same importance and scope: most recently written comes first"
        assert all(item["id"] not in {"AP001", "AP002", "AP003"} for item in queried["items"])
        assert "book_revision" not in queried

        forget_event = event("conversation-message-43", {
            "action": "forget",
            "item_id": "AP005",
            "quote": "Forget this global preference for now.",
            "reason": "author withdrew the newly recorded preference",
        })
        forgotten = json.loads(record(workspace, input_path, forget_event).stdout)
        assert forgotten["receipt"] == "Author Memory Receipt: r9 · AP005"
        replayed_record = json.loads(record(workspace, input_path, record_event).stdout)
        assert replayed_record["replayed"] is True
        assert replayed_record["applied_revision"] == 8
        assert state(workspace)["items"]["AP005"]["status"] == "superseded"

        final = state(workspace)
        assert final["state_revision"] == 9
        assert set(final["applied_transactions"]) == {
            "tx-active", "tx-second", "tx-restate", "tx-third", "tx-replace", "tx-forget", "tx-reinforce",
            "record:conversation-message-42", "record:conversation-message-43",
        }
        assert all(record["item_ids"] for record in final["applied_transactions"].values())

        # ---- #436: legacy inferred-source items in state remain readable and can still be forgotten ----
        legacy_source = state(workspace)
        legacy_source["items"]["AP002"]["source"] = "repeated_correction"
        legacy_source["items"]["AP004"]["source"] = "inferred_pattern"
        save_state(workspace, legacy_source)
        run("check", "--workspace", str(workspace))
        assert [item["id"] for item in query(workspace, "--kind", "prose_style")["items"]] == ["AP004"]
        legacy_forget = json.loads(record(workspace, input_path, event("legacy-source-forget", {
            "action": "forget", "item_id": "AP004", "quote": "Forget this one too.", "reason": "legacy inferred items can still be retired",
        })).stdout)
        assert legacy_forget["item_ids"] == ["AP004"]

        # ================= #435: project-level / book-level two-tier stores =================
        book_root = workspace / "novels" / "Harbor-Letters"
        book_root.mkdir(parents=True)
        book_memory = memory_dir(book_root)
        book_pref = preference(
            "Book dialogue may be more tentative, but avoid explaining the setting",
            "This book can slow dialogue and probe more, but still do not explain through lines.",
            scope_level="book", scope_value="Harbor-Letters",
        )

        # book item without --book-root: reject and point to the fix; zero writes to project-level store
        before_failure = snapshot(memory)
        routed = record(workspace, input_path, remember("book-without-root", book_pref), expect=2)
        assert "--book-root" in routed.stderr and "travels with the book" in routed.stderr
        assert snapshot(memory) == before_failure
        assert not book_memory.exists()

        # With --book-root: lands in the book directory, BP ids, book name defaults to the directory name
        book_recorded = json.loads(record(workspace, input_path, remember("book-with-root", book_pref), "--book-root", str(book_root)).stdout)
        assert book_recorded["receipt"] == "Author Memory Receipt: r1 · BP001"
        assert book_recorded["store"] == "book" and book_recorded["book"] == "Harbor-Letters"
        assert {path.name for path in book_memory.iterdir()} == {"_author-memory-state.json", "author-profile.md", "change-log.md"}
        book_state = state(book_root)
        assert book_state["book"] == "Harbor-Letters" and book_state["items"]["BP001"]["scope"] == {"level": "book", "value": "Harbor-Letters"}
        assert "BP001" in (book_memory / "author-profile.md").read_text(encoding="utf-8")
        assert "Harbor-Letters" in (book_memory / "author-profile.md").read_text(encoding="utf-8"), "book-level profile must name which book it is"
        assert "BP001" not in (memory / "author-profile.md").read_text(encoding="utf-8"), "book-level items do not enter the project-level profile"
        assert state(workspace)["state_revision"] == 10, "writing the book-level store does not advance the project-level revision"

        # Items from another book cannot be placed in this book directory
        wrong_book = preference("BookB preference", "BookB quote.", scope_level="book", scope_value="BookB")
        error = record(workspace, input_path, remember("wrong-book", wrong_book), "--book-root", str(book_root), expect=2)
        assert "does not match" in error.stderr
        # --book mismatching the book recorded in the store is also rejected
        error = record(workspace, input_path, remember("wrong-name", book_pref), "--book-root", str(book_root), "--book", "OtherBook", expect=2)
        assert "does not match" in error.stderr

        # Same assertion and scope.value differing only by case reinforces; does not create a second item
        for value in ("Urban", "urban"):
            genre_result = json.loads(record(workspace, input_path, remember(f"genre-{value}", preference(
                "Combine urban fiction with short sentences", "Urban fiction uses short sentences.", scope_level="genre", scope_value=value,
            ))).stdout)
        assert genre_result["item_ids"] == ["AP006"] and "Reinforced" in genre_result["summaries"][0], "scope.value folds by case"
        assert state(workspace)["items"]["AP006"]["confirmation_count"] == 2
        record(workspace, input_path, event("genre-forget", {"action": "forget", "item_id": "AP006", "quote": "x", "reason": "x"}))
        # Global items route to project-level even when --book-root is passed
        global_via_book = json.loads(record(workspace, input_path, remember("global-with-book-root", preference(
            "No lyrical line at paragraph end", "Remember: do not end paragraphs with lyrical lines.",
        )), "--book-root", str(book_root)).stdout)
        assert global_via_book["store"] == "project" and global_via_book["item_ids"] == ["AP007"]

        # Merged query: project + book; the book exception ranks first among equal importance
        merged = query(workspace, "--kind", "prose_style", "--book-root", str(book_root))
        assert [item["id"] for item in merged["items"]] == ["BP001", "AP007"]
        assert merged["book_revision"] == 1 and merged["revision"] == 14
        # Without the book directory book-level items are unavailable - the book-level store is read only from the book directory
        assert [item["id"] for item in query(workspace, "--kind", "prose_style")["items"]] == ["AP007"]
        # Book directory exists but has no book-level store yet: still returns project-level only
        other_root = workspace / "novels" / "No-Memory-Book"
        other_root.mkdir()
        assert [item["id"] for item in query(workspace, "--kind", "prose_style", "--book-root", str(other_root))["items"]] == ["AP007"]
        assert not memory_dir(other_root).exists(), "a read-only query must not initialize a book-level store"

        # One transaction writes one store only; replace and conflicts_with cannot cross stores
        run("init", "--workspace", str(workspace), "--book-root", str(book_root))
        mixed = transaction("tx-mixed-stores", 1, [
            {"action": "forget", "item_id": "BP001", "quote": "x", "reason": "x"},
            {"action": "forget", "item_id": "AP007", "quote": "x", "reason": "x"},
        ])
        error = commit(workspace, input_path, mixed, "--book-root", str(book_root), expect=2)
        assert "can write only one store" in error.stderr
        cross_replace = transaction("tx-cross-replace", 1, [{
            "action": "replace", "old_ids": ["AP007"],
            "preference": replacement("This book may end paragraphs with lyrical lines", "This book can end paragraphs lyrically.", scope_level="book", scope_value="Harbor-Letters"),
        }])
        error = commit(workspace, input_path, cross_replace, "--book-root", str(book_root), expect=2)
        assert "cannot cross stores" in error.stderr and "forget" in error.stderr
        cross_conflict = remember("cross-conflict", preference(
            "This book allows lyrical paragraph endings", "This book is an exception.", status="conflict", scope_level="book", scope_value="Harbor-Letters", conflicts_with=["AP007"],
        ))
        error = record(workspace, input_path, cross_conflict, "--book-root", str(book_root), expect=2)
        assert "pending or conflicting candidates are no longer stored" in error.stderr
        assert state(book_root)["state_revision"] == 1 and state(workspace)["state_revision"] == 14

        # decide / forget route by id prefix: BP without --book-root rejects; with it goes to book-level
        error = record(workspace, input_path, event("bp-forget-no-root", {
            "action": "forget", "item_id": "BP001", "quote": "x", "reason": "x",
        }), expect=2)
        assert "--book-root" in error.stderr
        book_commit = json.loads(commit(workspace, input_path, transaction("tx-book-replace", 1, [{
            "action": "replace", "old_ids": ["BP001"],
            "preference": replacement("This book may use slow dialogue, but not explain the setting in lines", "Reword it.", scope_level="book", scope_value="Harbor-Letters"),
        }]), "--book-root", str(book_root)).stdout)
        assert book_commit["store"] == "book" and book_commit["item_ids"] == ["BP001", "BP002"]
        assert state(book_root)["items"]["BP001"]["superseded_by"] == "BP002"

        # check verifies both levels; hand-edited book profile emits drift_warnings by default, exit 2 only with --strict
        checked = json.loads(run("check", "--workspace", str(workspace), "--book-root", str(book_root)).stdout)
        assert checked["project"]["revision"] == 14 and checked["book"]["revision"] == 2 and checked["book"]["name"] == "Harbor-Letters"
        assert checked["drift_warnings"] == []
        book_profile = book_memory / "author-profile.md"
        book_profile.write_text(book_profile.read_text(encoding="utf-8") + "manual pollution\n", encoding="utf-8")
        book_soft = json.loads(run("check", "--workspace", str(workspace), "--book-root", str(book_root)).stdout)
        assert len(book_soft["drift_warnings"]) == 1 and "stale or edited" in book_soft["drift_warnings"][0]["message"]
        assert "stale or edited" in run("check", "--workspace", str(workspace), "--book-root", str(book_root), "--strict", expect=2).stderr
        assert json.loads(commit(workspace, input_path, transaction("tx-book-replace", 1, [{
            "action": "replace", "old_ids": ["BP001"],
            "preference": replacement("This book may use slow dialogue, but not explain the setting in lines", "Reword it.", scope_level="book", scope_value="Harbor-Letters"),
        }]), "--book-root", str(book_root)).stdout)["replayed"] is True, "idempotent replay also rewrites the snapshot"
        assert len(state(book_root)["items"]) == 2, "replay must not create items"
        run("check", "--workspace", str(workspace), "--book-root", str(book_root), "--strict")

        # After renaming the book directory, the book name comes from state, unaffected by the directory name
        renamed_root = workspace / "novels" / "Harbor-Letters-Renamed"
        book_root.rename(renamed_root)
        renamed = query(workspace, "--kind", "prose_style", "--book-root", str(renamed_root))
        assert [item["id"] for item in renamed["items"]] == ["BP002", "AP007"]
        renamed_root.rename(book_root)

        # ---- Legacy migration: book items written to project-level before upgrading no longer enter query or budget; only migrate brings them back ----
        legacy_workspace = Path(temporary) / "legacy-workspace"
        legacy_workspace.mkdir()
        legacy_root = legacy_workspace / "novels" / "BookA"
        legacy_root.mkdir(parents=True)
        record(legacy_workspace, input_path, remember("seed-global", preference("Global: verbs carry weight", "Remember: verbs carry weight.")))
        record(legacy_workspace, input_path, remember("seed-second", preference("BookA candidate: leave a hook at chapter end", "Remember: leave a hook at chapter end.")))
        legacy_state = state(legacy_workspace)
        # Directly edit state to simulate a pre-upgrade store: AP002 is BookA active, AP003 is BookA conflict (conflicting with global AP001),
        # AP004 is BookA pending, AP005 is BookB active.
        template = legacy_state["items"]["AP001"]

        def legacy_item(number: int, value: str, status: str, assertion: str, **fields: Any) -> dict[str, Any]:
            item = json.loads(json.dumps(template, ensure_ascii=False))
            item.update({"id": f"AP{number:03d}", "scope": {"level": "book", "value": value}, "status": status, "assertion": assertion, "confirmation_count": 3, "evidence": [{"quote": f"quote {number}", "source_ref": None}, {"quote": f"said again {number}", "source_ref": None}]})
            item.update(fields)
            return item

        legacy_state["items"]["AP002"] = legacy_item(2, "BookA", "active", "BookA: short dialogue drives it")
        legacy_state["items"]["AP003"] = legacy_item(3, "BookA", "conflict", "BookA: nouns carry weight, not verbs", conflicts_with=["AP001"])
        legacy_state["items"]["AP004"] = legacy_item(4, "BookA", "pending", "BookA: leave a hook at chapter end")
        legacy_state["items"]["AP005"] = legacy_item(5, "BookB", "active", "BookB: prefer longer sentences")
        legacy_state["next_item_number"] = 6
        save_state(legacy_workspace, legacy_state)
        run("init", "--workspace", str(legacy_workspace))  # Rebuild derived views after direct state edit
        run("check", "--workspace", str(legacy_workspace))

        assert [item["id"] for item in query(legacy_workspace, "--kind", "prose_style")["items"]] == ["AP001"], "legacy book items do not enter queries"
        with_root = query(legacy_workspace, "--kind", "prose_style", "--book-root", str(legacy_root))
        assert [item["id"] for item in with_root["items"]] == ["AP001"] and "book_revision" not in with_root
        seeded_write = json.loads(record(legacy_workspace, input_path, remember("seed-global-2", preference("Global: no lyrical paragraph endings", "Remember: no lyrical paragraph endings."))).stdout)
        assert seeded_write["warnings"] == [], "legacy book items do not enter budget estimation"

        migrate_error = run("migrate", "--workspace", str(legacy_workspace), expect=2)
        assert "--book-root" in migrate_error.stderr
        migrated = json.loads(run("migrate", "--workspace", str(legacy_workspace), "--book-root", str(legacy_root)).stdout)
        assert migrated["migrated"] == [{"from": "AP002", "to": "BP001"}, {"from": "AP003", "to": "BP002"}, {"from": "AP004", "to": "BP003"}]
        assert migrated["book"] == "BookA" and migrated["revision"] == 3
        moved = state(legacy_root)
        assert moved["book"] == "BookA" and moved["state_revision"] == 3, "one transaction per migrated source item in book-level store"
        assert set(moved["applied_transactions"]) == {"migrate:AP002", "migrate:AP003", "migrate:AP004"}
        assert moved["items"]["BP001"]["status"] == "active" and moved["items"]["BP001"]["confirmation_count"] == 3
        assert len(moved["items"]["BP001"]["evidence"]) == 2, "evidence moves with the item"
        assert moved["items"]["BP002"]["status"] == "pending" and moved["items"]["BP002"]["conflicts_with"] == [], "conflict with the global item no longer holds; returns to pending"
        assert moved["items"]["BP003"]["status"] == "pending"
        after = state(legacy_workspace)
        assert all(after["items"][item_id]["status"] == "superseded" for item_id in ("AP002", "AP003", "AP004"))
        assert "BP001" in after["items"]["AP002"]["reason"] and after["items"]["AP002"]["superseded_by"] is None
        assert after["items"]["AP005"]["status"] == "active", "legacy items of other books stay untouched"
        assert any("Moved out AP002 -> BP001" in summary for summary in after["journal"][-1]["summaries"])
        run("check", "--workspace", str(legacy_workspace), "--book-root", str(legacy_root))
        after_query = query(legacy_workspace, "--kind", "prose_style", "--book-root", str(legacy_root))
        assert [item["id"] for item in after_query["items"]] == ["BP001", "AP006", "AP001"], "after migration book-level items are back; global items sort by latest update"
        again = json.loads(run("migrate", "--workspace", str(legacy_workspace), "--book-root", str(legacy_root)).stdout)
        assert again["migrated"] == [] and again["warnings"] == [] and again["revision"] == 3, "output shape is unchanged when there is nothing to migrate"
        assert state(legacy_workspace)["state_revision"] == after["state_revision"], "repeat migrate writes nothing at project level"
        book_profile_a = memory_dir(legacy_root) / "author-profile.md"
        book_profile_a.write_text(book_profile_a.read_text(encoding="utf-8") + "manual pollution\n", encoding="utf-8")
        run("migrate", "--workspace", str(legacy_workspace), "--book-root", str(legacy_root))
        assert "manual pollution" not in book_profile_a.read_text(encoding="utf-8"), "rerunning migrate also repairs derived views"
        # Workspace without a project-level store: migrate is a no-op, not an error
        fresh = Path(temporary) / "no-project-store"
        (fresh / "novels" / "book").mkdir(parents=True)
        assert json.loads(run("migrate", "--workspace", str(fresh), "--book-root", str(fresh / "novels" / "book")).stdout)["migrated"] == []
        assert not memory_dir(fresh / "novels" / "book").exists()

        # Rerun after mid-way failure: book-level written, project-level missing -> only complete project-level, do not recreate BP items.
        # The author may also decide legacy items during the failure window; rerun must not lock because summaries changed.
        b_root = legacy_workspace / "novels" / "BookB"
        b_root.mkdir()
        seeded = state(legacy_workspace)  # Directly edit state to simulate BookB items written before upgrade
        seeded["items"]["AP007"] = legacy_item(7, "BookB", "pending", "BookB addendum: leave chapter-end blank space")
        seeded["items"]["AP008"] = legacy_item(8, "BookB", "active", "BookB addendum: use fewer exclamation marks")
        seeded["next_item_number"] = 9
        save_state(legacy_workspace, seeded)
        run("init", "--workspace", str(legacy_workspace))
        before_project = state(legacy_workspace)
        run("migrate", "--workspace", str(legacy_workspace), "--book-root", str(b_root))
        assert [item["id"] for item in state(b_root)["items"].values()] == ["BP001", "BP002", "BP003"]
        # Roll project-level back before migration to simulate step-two write failure; in the window the author confirmed AP007 and retired AP008
        save_state(legacy_workspace, before_project)
        run("init", "--workspace", str(legacy_workspace))
        window = state(legacy_workspace)  # Legacy tool confirmed AP007 during the window
        window["items"]["AP007"]["status"] = "active"
        save_state(legacy_workspace, window)
        run("init", "--workspace", str(legacy_workspace))
        resumed = json.loads(run("migrate", "--workspace", str(legacy_workspace), "--book-root", str(b_root)).stdout)
        assert resumed["migrated"] == [{"from": "AP005", "to": "BP001"}, {"from": "AP007", "to": "BP002"}, {"from": "AP008", "to": "BP003"}], "rerun reuses created ids, does not duplicate items, and does not lock when source item status changes"
        b_state = state(b_root)
        assert len(b_state["items"]) == 3 and b_state["state_revision"] == 3, "zero new writes at book level"
        assert b_state["items"]["BP002"]["status"] == "pending", "reused-id copies keep migration-time status; confirmation in the window is redone by the author on the copy"
        assert all(state(legacy_workspace)["items"][item_id]["status"] == "superseded" for item_id in ("AP005", "AP007", "AP008"))
        run("check", "--workspace", str(legacy_workspace), "--book-root", str(b_root))
        assert [item["id"] for item in query(legacy_workspace, "--kind", "prose_style", "--book-root", str(b_root))["items"]][:2] == ["BP003", "BP001"]
        # Legacy pending items do not enter query; saying the same sentence again makes it active.
        assert "BP002" not in [item["id"] for item in query(legacy_workspace, "--kind", "prose_style", "--book-root", str(b_root))["items"]]
        restated = json.loads(record(legacy_workspace, input_path, remember("restate-legacy-pending", preference(
            "BookB addendum: leave chapter-end blank space", "Yes, leave chapter-end blank space.", scope_level="book", scope_value="BookB")), "--book-root", str(b_root)).stdout)
        assert restated["item_ids"] == ["BP002"] and state(b_root)["items"]["BP002"]["status"] == "active"

        # ---- Budget warnings across two-level stores ----
        auto_workspace = Path(temporary) / "auto-init-workspace"
        auto_workspace.mkdir()
        auto_result = json.loads(record(auto_workspace, input_path, remember("first-explicit-memory", preference("Prefer short titles", "Remember: keep titles short."))).stdout)
        assert auto_result["receipt"] == "Author Memory Receipt: r1 · AP001"
        assert state(auto_workspace)["state_revision"] == 1
        # A batch within budget is stored with no receipt warning
        fitting = transaction(
            "tx-query-budget-fit",
            1,
            [
                {
                    "action": "remember",
                    "preference": preference(
                        f"Short preference {index}: verbs carry weight, avoid passive voice.",
                        f"Short preference number {index}.",
                    ),
                }
                for index in range(2)
            ] + [{
                "action": "remember",
                "preference": preference(
                    "Mystery stories let clues change character relationships first",
                    "In mystery I value how clues change relationships.",
                    scope_level="genre",
                    scope_value="Mystery",
                    kind="story_design",
                ),
            }],
        )
        assert json.loads(commit(auto_workspace, input_path, fitting).stdout)["warnings"] == []
        assert query(auto_workspace, "--kind", "prose_style")["omitted_ids"] == []
        matching_design = query(auto_workspace, "--kind", "story_design", "--genre", "Mystery")
        assert [item["id"] for item in matching_design["items"]] == ["AP004"]
        assert query(auto_workspace, "--kind", "story_design", "--genre", "Sweet-Romance")["items"] == []
        run("check", "--workspace", str(auto_workspace))

        # Assertion over 120 bytes becomes a soft warning (writes succeed with warning), no longer blocking
        long_assertion = transaction(
            "tx-assertion-too-long",
            state(auto_workspace)["state_revision"],
            [{"action": "remember", "preference": preference("x" * 130, "A long assertion should warn rather than hard-block.")}],
        )
        long_res = json.loads(commit(auto_workspace, input_path, long_assertion).stdout)
        assert long_res["ok"] is True
        assert any("120 bytes" in w for w in long_res["warnings"]), long_res["warnings"]
        # Remove this test preference so later budget warning cases stay exact
        commit(auto_workspace, input_path, transaction("tx-forget-long", state(auto_workspace)["state_revision"], [{
            "action": "forget", "item_id": long_res["item_ids"][0], "quote": "withdraw test item", "reason": "cleanup",
        }]))

        # Warning mode: pushing the "Prose draft / continuation" combo over budget still succeeds, receipt carries warnings
        before_revision = state(auto_workspace)["state_revision"]
        crowding = transaction(
            "tx-query-budget-crowding",
            before_revision,
            [
                {
                    "action": "remember",
                    "preference": preference(
                        f"Long preference {index}: action before judgment, no lyrical paragraph endings, at most one metaphor per scene.",
                        f"Item {index} used to fill the injection budget.",
                    ),
                }
                for index in range(24)
            ],
        )
        crowded = json.loads(commit(auto_workspace, input_path, crowding).stdout)
        assert crowded["warnings"], "over-budget writes must carry a budget warning"
        assert any("tidy author memory" in warning for warning in crowded["warnings"])
        assert state(auto_workspace)["state_revision"] == before_revision + 1

        # Reducing cleanup: forgetting one-by-one in an over-budget workspace must still succeed (rejecting writes would deadlock)
        cleaned = json.loads(record(auto_workspace, input_path, event("cleanup-step-1", {
            "action": "forget",
            "item_id": crowded["item_ids"][0],
            "quote": "Retire this item first.",
            "reason": "tidy: retire one by one",
        })).stdout)
        assert cleaned["replayed"] is False
        assert cleaned["warnings"], "while still over budget the warning persists, but writes do not fail"

        # kind-less query errors directly; no longer returns all kinds by default
        assert "--kind" in query(auto_workspace, expect=2)["stderr"]

        # Query sort includes recency: at equal importance the most recently written item comes first; skipped items are older
        recency_query = query(auto_workspace, "--kind", "prose_style")
        assert len(recency_query["items"]) > 0
        assert recency_query["items"][0]["id"] == crowded["item_ids"][1], "most recently written comes first (first item retired)"
        assert recency_query["omitted_ids"], "over-budget query must report omitted items"
        assert recency_query["omitted"] == len(recency_query["omitted_ids"])

        # Exact book-level accounting: book-level writes warn against global + this book store, excluding other books;
        # project-level writes with --book-root also include this book.
        ruler_workspace = Path(temporary) / "two-book-workspace"
        ruler_workspace.mkdir()
        root_a = ruler_workspace / "novels" / "BookA"
        root_b = ruler_workspace / "novels" / "BookB"
        root_a.mkdir(parents=True)
        root_b.mkdir(parents=True)
        for index in range(3):
            record(ruler_workspace, input_path, remember(f"book-a-{index}", preference(
                f"BookA short preference {index}", "BookA quote explains the background, " * 10, scope_level="book", scope_value="BookA",
            )), "--book-root", str(root_a))
        for index in range(4):
            record(ruler_workspace, input_path, remember(f"global-{index}", preference(
                f"Global preference {index}: verbs carry weight without passive voice, no lyrical paragraph endings, only one metaphor per scene.",
                f"Global preference number {index}.",
            )))
        last_b = None
        for index in range(16):
            last_b = json.loads(record(ruler_workspace, input_path, remember(f"book-b-{index}", preference(
                f"BookB preference {index}: emotion lands on concrete objects, short dialogue drives it, end with action not exclamation. Keep every paragraph intentional and avoid extra commentary or repetition.",
                f"BookB preference number {index}.",
                scope_level="book", scope_value="BookB",
            )), "--book-root", str(root_b)).stdout)
        assert last_b is not None
        assert any("Prose draft / continuation" in warning for warning in last_b["warnings"]), "BookB over-budget itself must be named"
        book_a = query(ruler_workspace, "--kind", "prose_style", "--kind", "story_design", "--book-root", str(root_a))
        assert book_a["omitted_ids"] == [] and {item["id"][:2] for item in book_a["items"]} == {"AP", "BP"}, "memory from different books must not be summed"
        book_b = query(ruler_workspace, "--kind", "prose_style", "--kind", "story_design", "--book-root", str(root_b))
        assert book_b["omitted_ids"], "BookB slice over-budget must appear as query omissions"
        # Project-level write: without book directory no book store is visible -> no warning; passing BookB includes BookB
        blind = json.loads(record(ruler_workspace, input_path, remember("global-blind", preference("Global: short titles", "Remember: short titles."))).stdout)
        assert blind["warnings"] == [], "no warning without a visible book-level store"
        sighted = json.loads(record(ruler_workspace, input_path, remember("global-sighted", preference("Global: use fewer exclamation marks", "Remember: use fewer exclamation marks.")), "--book-root", str(root_b)).stdout)
        assert sighted["store"] == "project" and any("Prose draft / continuation" in warning for warning in sighted["warnings"]), "project-level write with --book-root includes this book in warnings"

        # Extreme over-budget (direct state edit simulates legacy long assertions): list all omitted items with a summary; injected lines stay <= 2048,
        # never error the whole response; 768B legacy assertions still validate
        flood = state(ruler_workspace)
        base_item = json.loads(json.dumps(flood["items"]["AP001"], ensure_ascii=False))
        for number in range(100, 140):
            clone = json.loads(json.dumps(base_item, ensure_ascii=False))
            clone["id"] = f"AP{number}"
            clone["assertion"] = f"Very long assertion injected directly into state {number}: " + "x" * 200
            clone["scope"] = {"level": "global", "value": None}
            flood["items"][f"AP{number}"] = clone
        flood["next_item_number"] = 200
        save_state(ruler_workspace, flood)
        flooded_document = query(ruler_workspace, "--kind", "prose_style")
        assert flooded_document["items"], "skip without aborting - items that fit still return"
        assert flooded_document["omitted"] > 20
        assert len(flooded_document["omitted_ids"]) == flooded_document["omitted"], "omitted list does not enter prompt and is not capped"
        assert set(flooded_document["omitted_summaries"]) == set(flooded_document["omitted_ids"])
        assert sum(len((line + "\n").encode("utf-8")) for line in flooded_document["lines"]) <= 2048

        # ---- Importance priority: high global rules must not be crowded out by low book trivia (book items live in book store) ----
        priority_workspace = Path(temporary) / "importance-workspace"
        priority_root = priority_workspace / "novels" / "Harbor-Letters"
        priority_root.mkdir(parents=True)
        for index, rule in enumerate((
            "Iron rule one: never use second-person narration under any circumstances.",
            "Iron rule two: no sexual content involving minors, a platform red line.",
        )):
            record(priority_workspace, input_path, remember(f"rule-{index}", preference(rule, f"Author quote: {rule}", importance="high")))
        crowd_out = None
        for index in range(24):
            crowd_out = json.loads(record(priority_workspace, input_path, remember(f"trivia-{index}", preference(
                f"Temporary book note {index}: use short sentences in this volume, no transition paragraphs between scenes.",
                f"Temporary preference {index} for this volume.",
                scope_level="book", scope_value="Harbor-Letters", importance="low",
            )), "--book-root", str(priority_root)).stdout)
        priority_query = query(priority_workspace, "--kind", "prose_style", "--kind", "story_design", "--book-root", str(priority_root))
        kept_ids = [item["id"] for item in priority_query["items"]]
        assert priority_query["omitted_ids"], "filling the budget must produce omissions, otherwise this test tests nothing"
        assert "AP001" in kept_ids and "AP002" in kept_ids, "high global rules must not be displaced by low book items"
        assert all(item_id.startswith("BP") for item_id in priority_query["omitted_ids"]), "dropped items must be low importance first"
        assert crowd_out is not None
        assert crowd_out["warnings"], "over-budget writes must carry a warning"
        assert any('"' in warning for warning in crowd_out["warnings"]), "warnings must include the assertion start; ids alone are opaque to the author"

        # ---- Injection payload is a contract: executor reads only lines (assertion + id); items carry four fields for the main session ----
        assert all(set(item) == {"id", "kind", "scope", "assertion"} for item in priority_query["items"]), \
            "query items carry only id/kind/scope/assertion; reason, evidence, etc. never leave the store"
        assert priority_query["lines"] == [f"- {item['assertion']} ({item['id']})" for item in priority_query["items"]], \
            "lines correspond one-to-one with items and are the raw text handed to the executor"

        # ---- author-profile.md must show importance: it guides what to keep when tidying author memory ----
        priority_profile = (memory_dir(priority_workspace) / "author-profile.md").read_text(encoding="utf-8")
        assert "importance high" in priority_profile, "profile must show importance, otherwise tidying cannot choose what to retire"
        assert "importance low" in (memory_dir(priority_root) / "author-profile.md").read_text(encoding="utf-8")

        # ---- Legacy long assertion: restating verbatim reinforces, is not rejected by the new limit, and creates no duplicate ----
        legacy_long_workspace = Path(temporary) / "legacy-long-workspace"
        legacy_long_workspace.mkdir()
        legacy_assertion = "Legacy long assertion: " + "When writing dialogue do not use an em dash to show interruption; use ellipsis, but keep em dashes for parentheticals in narration." * 2
        assert len(legacy_assertion.encode("utf-8")) > 120
        record(legacy_long_workspace, input_path, remember("legacy-seed", preference("Placeholder short assertion.", "Original quote.")))
        legacy_long_state = state(legacy_long_workspace)
        legacy_long_state["items"]["AP001"]["assertion"] = legacy_assertion
        save_state(legacy_long_workspace, legacy_long_state)
        reinforced = json.loads(record(legacy_long_workspace, input_path, remember("legacy-restate", preference(legacy_assertion, "The author said it again."))).stdout)
        assert reinforced["item_ids"] == ["AP001"], "restating a legacy long assertion verbatim must reinforce the original, not create a new item"
        after_legacy = state(legacy_long_workspace)
        assert len(after_legacy["items"]) == 1, "reinforce path must not create duplicates"
        assert after_legacy["items"]["AP001"]["confirmation_count"] == 2
        run("check", "--workspace", str(legacy_long_workspace))
        # CRLF regression: derived views rewritten with \r\n (e.g. git autocrlf=true on Windows) must still pass check
        profile_path = memory_dir(legacy_long_workspace) / "author-profile.md"
        profile_path.write_bytes(profile_path.read_text(encoding="utf-8").replace("\n", "\r\n").encode("utf-8"))
        run("check", "--workspace", str(legacy_long_workspace))
        new_long = json.loads(record(legacy_long_workspace, input_path, remember("legacy-new-long", preference(legacy_assertion + " One more sentence.", "New long assertion."))).stdout)
        assert new_long["ok"] is True
        assert any("120 bytes" in w for w in new_long["warnings"]), "new long assertion emits a soft warning without blocking"

        # ---- Soft view limit (>12KB author profile warns but passes) vs 64 KiB safety hard cap (rejects with zero writes) ----
        soft_view_ws = Path(temporary) / "soft-view-workspace"
        soft_view_ws.mkdir()
        run("init", "--workspace", str(soft_view_ws))
        big_batch = [
            {"action": "remember", "preference": preference(
                f"Preference {i:03d}: " + "n" * 400,
                f"quote {i}",
            )}
            for i in range(30)
        ]
        soft_view_res = json.loads(commit(soft_view_ws, input_path, transaction("tx-soft-profile", 0, big_batch)).stdout)
        assert soft_view_res["ok"] is True
        assert len((memory_dir(soft_view_ws) / "author-profile.md").read_bytes()) > 12288
        assert any("12288 bytes" in w for w in soft_view_res["warnings"]), soft_view_res["warnings"]
        run("check", "--workspace", str(soft_view_ws), "--strict")

        # Exceeding the 65536-byte hard cap must reject with zero changes
        hit_hard_cap = False
        for batch_idx in range(1, 6):
            rev = state(soft_view_ws)["state_revision"]
            extra_batch = [
                {"action": "remember", "preference": preference(
                    f"Over-limit {batch_idx}-{i:03d}: " + "n" * 500,
                    f"quote {batch_idx}-{i}",
                )}
                for i in range(25)
            ]
            before_snap = snapshot(memory_dir(soft_view_ws))
            write_json(input_path, transaction(f"tx-hard-{batch_idx}", rev, extra_batch))
            res_proc = run_node(TOOL, "commit", "--workspace", soft_view_ws, "--input", input_path, cwd=REPO)
            if res_proc.returncode == 2:
                assert "exceeds hard cap of 65536 bytes" in res_proc.stderr, res_proc.stderr
                assert snapshot(memory_dir(soft_view_ws)) == before_snap
                hit_hard_cap = True
                break
            assert res_proc.returncode == 0, res_proc.stderr
        assert hit_hard_cap, "must eventually hit the 65536 bytes hard cap"

        assert_single_root_layout(Path(temporary), input_path)
        assert_book_dir_is_not_single_root(Path(temporary), input_path)
        assert_single_root_case_insensitive_path(Path(temporary), input_path)
        assert_write_lock_blocks_busy_and_serializes_writes(Path(temporary), input_path)
        assert_other_store_failure_is_nonfatal(Path(temporary), input_path)
        assert_no_false_negatives()
        assert_omitted_follow_priority_and_lines_fit()
        assert_slice_weight_uses_rendered_lines()

    # Anchor only the prompt/runtime CLI/slot integration fragments, not exact wording
    injection_contracts = {
        # Chapter fill-slot instructions moved to agent-calls.md with "only use when handing to the writer" (v0.8.2).
        REPO / "skills/story-long-write/scripts/build_writer_prompt.js": (
            "--- Author preferences (",
        ),
        # Queried preferences must enter the subagent prompt slot, otherwise query runs but results never reach the writer.
        # The short-story writer prompt also moved to agent-calls.md with "only use when handing to the writer" (v0.8.2).
        REPO / "skills/story-short-write/references/agent-calls.md": (
            "author-preference query",
            "\nAuthor preferences: {",
        ),
        # The deslop writer prompt merged into story-deslop/SKILL.md.
        REPO / "skills/story-deslop/SKILL.md": (
            "\nAuthor preferences: {",
        ),
        REPO / "skills/story-short-write/SKILL.md": (
            "query --workspace {workspace} --book-root {short-story dir} --kind prose_style --kind story_design",
            "quote anything not captured",
        ),
        # Habits that did not fit must be reported to the author verbatim (dsh#61): the assembly script builds the sentence; single-chapter and daily reports each have a line for it.
        REPO / "skills/story-long-write/references/flow-drafting.md": ("author preference was not applied",),
    }
    for path, required_fragments in injection_contracts.items():
        # Single-line escaped prompts and fenced multi-line prompts must actually pass the same field.
        content = path.read_text(encoding="utf-8").replace("\\n", "\n")
        for fragment in required_fragments:
            assert fragment in content, f"missing author-memory injection contract in {path}: {fragment}"
    # Only writing skills own the memory protocol and tool; other skills receive the decision through the caller.
    owners = ("story-long-write", "story-short-write")
    expected_protocols = {REPO / "skills" / owner / "references" / name
                          for owner in owners
                          for name in ("author-memory.md",)}
    assert set((REPO / "skills").glob("*/references/author-memory*.md")) == expected_protocols
    assert set((REPO / "skills").glob("*/scripts/author_memory_commit.js")) == {
        REPO / "skills" / owner / "scripts/author_memory_commit.js" for owner in owners}
    # #436: writing entries and protocols no longer instruct inferred writes.
    for path in sorted(expected_protocols) + [REPO / "skills" / owner / "SKILL.md" for owner in owners]:
        content = path.read_text(encoding="utf-8")
        assert "repeated_correction" not in content and "inferred_pattern" not in content, f"{path} still instructs inferred writes"
    # 0.10: two protocols merged into one; anchor sections and commands to prevent silent rule removal; pending, conflict, and decide are gone.
    for path in sorted(expected_protocols):
        content = path.read_text(encoding="utf-8")
        for fragment in ("## Receipt to the Author", "## What to Store and How", "## Changing, Forgetting, and Organizing", "record  --workspace",
                         "query   --workspace", "migrate --workspace", "check   --workspace", "12288"):
            assert fragment in content, f"{path} is missing author-memory anchor: {fragment}"
        for gone in ('"status": "pending"', '"action":"decide"', "author-memory-maintenance.md", "Technical notes"):
            assert gone not in content, f"{path} still instructs a removed author-memory mechanism: {gone}"

    print("OK: author-memory transaction behavior")


if __name__ == "__main__":
    main()
