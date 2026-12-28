#!/usr/bin/env python3
"""Behavioral regression tests for the single-authority tracking state tool."""

from __future__ import annotations

import hashlib
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import (
    LONG_WRITE_SCRIPTS,
    NODE,
    node_eval,
    read_json,
    run_node,
    write_json,
    write_text,
)
from _test_helpers import (
    REPO_ROOT as ROOT,
)

TOOL = LONG_WRITE_SCRIPTS / "tracking_commit.js"
STORYCTL = LONG_WRITE_SCRIPTS / "storyctl.js"
WORDCOUNT = LONG_WRITE_SCRIPTS / "wordcount_core.js"


def make_tracking_position(
    *,
    volume: str = "Volume 1 - Publicity Overhaul",
    start: int = 1,
    story_time: str = "Two days after live-fire training",
    scene: str = "Rocket Force publicity unit screening",
) -> dict[str, object]:
    return {
        "volume": volume,
        "volume_start_chapter": start,
        "story_time": story_time,
        "scene": scene,
    }


def make_tracking_init(
    *,
    book_title: str = "Viral Cut",
    last_chapter: int = 0,
    position: dict[str, object] | None = None,
    long_term_constraints: list[str] | None = None,
    recent_summary_tpl: str = "Chapter {chapter} keeps expanding the publicity account.",
    next_commitment: str = "Advance the five-day million-follower task.",
) -> dict[str, object]:
    return {
        "schema_version": 1,
        "book_title": book_title,
        "last_chapter": last_chapter,
        "context": {
            "position": position or make_tracking_position(),
            "long_term_constraints": (
                long_term_constraints
                if long_term_constraints is not None
                else ["The military's follow-up plan for Harper is not yet revealed to readers."]
            ),
            "active_character_names": [],
            "continuity_risks": [],
            "recent_chapters": [
                {"chapter": chapter, "summary": recent_summary_tpl.format(chapter=chapter)}
                for chapter in range(max(1, last_chapter - 2), last_chapter + 1)
            ],
            "next_chapter_commitments": [next_commitment] if last_chapter else [],
        },
        "character_snapshots": {},
        "foreshadow": [],
        "timeline_events": [],
    }


def make_tracking_tx(
    chapter: int,
    *,
    mode: str = "append",
    expected_revision: int | None = None,
    chapter_title: str | None = None,
    result: str | None = None,
    position: dict[str, object] | None = None,
    long_term_constraints: list[str] | None = None,
    active_character_names: list[str] | None = None,
    character_changes: list[dict[str, object]] | None = None,
    foreshadow_changes: list[dict[str, object]] | None = None,
    timeline_events: list[dict[str, object]] | None = None,
    character_snapshots: dict[str, object] | None = None,
    next_commitment: str = "Settle the million-follower task and hand off to the veteran theme.",
) -> dict[str, object]:
    doc: dict[str, object] = {
        "schema_version": 1,
        "mode": mode,
        "chapter": chapter,
        "chapter_title": chapter_title or f"Viral Cut {chapter}",
        "delta": {
            "result": result or f"Harper keeps expanding the publicity project's reach in Chapter {chapter}.",
            "character_changes": character_changes or [],
            "foreshadow_changes": foreshadow_changes or [],
            "timeline_events": timeline_events or [],
            "constraints": [],
            "next_chapter_commitments": [next_commitment],
        },
        "context": {
            "position": position or make_tracking_position(),
            "long_term_constraints": (
                long_term_constraints
                if long_term_constraints is not None
                else ["The military's follow-up plan for Harper is not yet revealed to readers."]
            ),
            "active_character_names": active_character_names or [],
            "continuity_risks": [],
        },
        "character_snapshots": character_snapshots or {},
    }
    if expected_revision is not None:
        doc["expected_state_revision"] = expected_revision
    return doc


def write_chapter_contract(project: Path, chapter: int, *, actual: int = 800, target: int = 1000) -> bytes:
    width = max(3, len(str(chapter)))
    write_text(
        project / "outline" / f"chapter-{chapter:0{width}d}.md",
        f"- Word target: {target} words\n- Word metric: visible_words_v1\n",
    )
    body = f"# Title\n{' '.join(['word'] * actual)}\n".encode()
    body_path = project / "manuscript" / f"chapter-{chapter:0{width}d}.md"
    body_path.parent.mkdir(parents=True, exist_ok=True)
    body_path.write_bytes(body)
    return body


position = make_tracking_position
initial_document = make_tracking_init


def build_project_wordcount_record(project: Path, chapter: int, *, resolution: str) -> dict[str, object]:
    return node_eval(
        'const wc = require(process.argv[1]);'
        'process.stdout.write(JSON.stringify(wc.buildProjectWordcountRecord(process.argv[2], Number(process.argv[3]), { resolution: process.argv[4] })));',
        WORDCOUNT, project, chapter, resolution, parse_json=True,
    )


def snapshot(*, state: str = "Military recognition keeps rising", items: int = 1, repeat: int = 1) -> dict[str, object]:
    phrases = {
        "abilities_resources": "Veteran interview access and military publicity production resources are still in use",
        "relationships": "The working relationship with Lena and the arts troupe shapes the next decision",
        "knowledge": "The military publicity process and the work's reach are confirmed",
        "open_threads": "The unrevealed training plan and upcoming works still need progress",
    }
    return {
        "identity": "Rocket Force arts troupe publicity soldier",
        "location": "Rocket Force arts troupe senior screening",
        "goal": "Finish the five-day million-follower task",
        "state": state,
        **{field: [f"Item {index + 1}: {phrase * repeat}" for index in range(items)] for field, phrase in phrases.items()},
    }


def transaction(
    chapter: int,
    *,
    mode: str = "append",
    character: bool = False,
    foreshadow: bool = False,
    timeline: bool = False,
    next_commitment: str = "Settle the million-follower task and hand off to the veteran theme.",
) -> dict[str, object]:
    return make_tracking_tx(
        chapter,
        mode=mode,
        next_commitment=next_commitment,
        character_changes=[{"name": "Harper", "change": "The work's value is confirmed by military leadership"}] if character else [],
        foreshadow_changes=[{
            "action": "upsert", "id": "F027", "summary": "The professional team still cannot capture the soul of Harper's original.",
            "planted_chapter": chapter, "planned_resolution_chapter": chapter + 8, "status": "planted", "importance": "high",
        }] if foreshadow else [],
        timeline_events=[{
            "action": "upsert", "id": "E010", "story_time": "Two days after live-fire training",
            "objective_fact": "The military has another undisclosed follow-up plan for Harper.",
            "reader_knowledge": "Readers only know the professional remake was rejected, not the follow-up plan.",
            "reveal_status": "hidden", "reveal_chapter": None, "characters": ["Harper", "Lena"],
        }] if timeline else [],
        active_character_names=["Harper"] if character else [],
        character_snapshots={"Harper": snapshot()} if character else {},
    )


class TrackingCommitTests(unittest.TestCase):
    def setUp(self) -> None:
        self.temporary = tempfile.TemporaryDirectory()
        self.addCleanup(self.temporary.cleanup)
        self.project = Path(self.temporary.name) / "Viral Cut"
        self.project.mkdir()

    def run_tool(
        self,
        command: str,
        document: dict[str, object] | None = None,
        *,
        extra: list[str] | None = None,
        expect: int = 0,
    ) -> subprocess.CompletedProcess[str]:
        args: list[object] = [command, "--project", self.project, *(extra or [])]
        if document is not None:
            document = json.loads(json.dumps(document, ensure_ascii=False))
            if command == "commit" and "expected_state_revision" not in document:
                document["expected_state_revision"] = self.read_state()["state_revision"]
            input_path = write_json(Path(self.temporary.name) / f"{command}-{os.urandom(4).hex()}.json", document)
            args.extend(["--input", input_path])
        completed = run_node(TOOL, *args)
        self.assertEqual(completed.returncode, expect, msg=f"stdout:\n{completed.stdout}\nstderr:\n{completed.stderr}")
        return completed

    def init(self, *, last_chapter: int = 0) -> None:
        self.run_tool("init", initial_document(last_chapter=last_chapter))

    def write_chapter_contract(self, chapter: int, *, actual: int = 800, target: int = 1000) -> bytes:
        return write_chapter_contract(self.project, chapter, actual=actual, target=target)

    def bind_wordcount(self, document: dict[str, object], *, resolution: str = "accepted_current_length") -> dict[str, object]:
        chapter = int(document["chapter"])
        if "expected_state_revision" not in document:
            document["expected_state_revision"] = self.read_state()["state_revision"]
        document["wordcount"] = build_project_wordcount_record(self.project, chapter, resolution=resolution)
        return document

    def read_state(self) -> dict[str, object]:
        return read_json(self.project / "tracking/_tracking-state.json")

    def test_init_creates_one_structured_authority_and_only_derived_views(self) -> None:
        self.init()
        tracking = self.project / "tracking"
        state = self.read_state()

        self.assertEqual(state["schema_version"], 4)
        self.assertEqual(state["state_revision"], 0)
        self.assertEqual(state["characters"], {})
        self.assertEqual(state["foreshadow"], {})
        self.assertEqual(state["timeline"], {})
        self.assertEqual(state["wordcount_records"], {})
        self.assertNotIn("wordcount_policy", state)
        self.assertNotIn("wordcount_events", state)
        self.assertFalse((tracking / "_tracking-meta.json").exists())
        self.assertFalse((tracking / "timeline/events.json").exists())
        self.assertIn("Revision: 0", (tracking / "context.md").read_text(encoding="utf-8"))
        self.run_tool("check")

    def test_commit_updates_state_and_all_demo_derived_views(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, character=True, foreshadow=True, timeline=True))
        tracking = self.project / "tracking"
        state = self.read_state()

        self.assertEqual(state["last_committed_chapter"], 1)
        self.assertEqual(state["state_revision"], 1)
        self.assertIn("Harper", state["characters"])
        self.assertIn("F027", state["foreshadow"])
        self.assertIn("E010", state["timeline"])
        self.assertIn("Revision: 1", (tracking / "context.md").read_text(encoding="utf-8"))
        self.assertIn("F027 | The professional team still cannot capture the soul of Harper's original", (tracking / "context.md").read_text(encoding="utf-8"))
        self.assertIn("The military has another undisclosed follow-up plan for Harper", (tracking / "timeline/author-truth.md").read_text(encoding="utf-8"))
        self.assertNotIn("The military has another undisclosed follow-up plan for Harper", (tracking / "timeline/reader-known.md").read_text(encoding="utf-8"))
        self.assertTrue((tracking / "chapter-records/chapter-001.md").exists())
        self.run_tool("check")

    def test_simple_wordcount_record_commits_the_exact_current_body(self) -> None:
        self.init()
        original = self.write_chapter_contract(1, actual=800, target=1000)
        document = self.bind_wordcount(transaction(1))

        self.run_tool("commit", document)

        state = self.read_state()
        self.assertEqual(state["last_committed_chapter"], 1)
        self.assertEqual(state["state_revision"], 1)
        record = state["wordcount_records"]["1"]
        self.assertEqual(
            set(record),
            {"metric", "target", "actual", "status", "resolution", "body_sha256"},
        )
        self.assertEqual(record["status"], "under")
        self.assertEqual(record["resolution"], "accepted_current_length")
        self.assertEqual((self.project / "manuscript/chapter-001.md").read_bytes(), original)
        self.run_tool("check")

    def test_body_or_target_change_rejects_a_prepared_record_without_writes(self) -> None:
        self.init()
        original_body = self.write_chapter_contract(1, actual=800, target=1000)
        document = self.bind_wordcount(transaction(1))
        before = self.read_state()

        body_path = self.project / "manuscript/chapter-001.md"
        body_path.write_bytes(original_body + b"changed")
        changed_body = self.run_tool("commit", document, expect=2)
        self.assertIn("wordcount record is stale", changed_body.stderr)
        self.assertEqual(self.read_state(), before)

        body_path.write_bytes(original_body)
        (self.project / "outline/chapter-001.md").write_text(
            "- Word target: 1100 words\n- Word metric: visible_words_v1\n", encoding="utf-8"
        )
        changed_target = self.run_tool("commit", document, expect=2)
        self.assertIn("wordcount record is stale", changed_target.stderr)
        self.assertEqual(self.read_state(), before)

    def test_two_concurrent_different_commits_advance_only_one_revision(self) -> None:
        self.init()
        self.write_chapter_contract(1, actual=800, target=1000)
        first = self.bind_wordcount(transaction(1, next_commitment="A"))
        second = self.bind_wordcount(transaction(1, next_commitment="B"))

        paths = []
        for index, document in enumerate((first, second), start=1):
            path = Path(self.temporary.name) / f"concurrent-{index}.json"
            path.write_text(json.dumps(document, ensure_ascii=False), encoding="utf-8")
            paths.append(path)
        processes = [
            subprocess.Popen(
                [NODE, str(TOOL), "commit", "--project", str(self.project), "--input", str(path)],
                text=True,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                encoding="utf-8",
            )
            for path in paths
        ]
        results = [process.communicate(timeout=20) + (process.returncode,) for process in processes]

        self.assertEqual(sorted(result[2] for result in results), [0, 2], results)
        state = self.read_state()
        self.assertEqual(state["state_revision"], 1)
        self.assertEqual(set(state["wordcount_records"]), {"1"})
        self.assertEqual(len(list((self.project / "tracking/chapter-records").glob("chapter-001.md"))), 1)

    def test_character_snapshot_lists_are_not_limited_to_eight_items(self) -> None:
        self.init()
        document = transaction(1, character=True)
        document["character_snapshots"]["Harper"] = snapshot(items=12)

        completed = self.run_tool("commit", document)

        self.assertNotIn("at most 8 items", completed.stderr)
        self.assertEqual(len(self.read_state()["characters"]["Harper"]["relationships"]), 12)
        self.run_tool("check")

    def test_snapshot_target_warns_and_hard_cap_rejects_before_any_write(self) -> None:
        self.init()
        over_old_cap = transaction(1, character=True)
        over_old_cap["character_snapshots"]["Harper"] = snapshot(items=14, repeat=3)
        completed = self.run_tool("commit", over_old_cap)
        self.assertNotIn("WARNING: character snapshot Harper", completed.stderr)
        rendered_ch1 = (self.project / "tracking/character-status/Harper.md").read_bytes()
        self.assertGreater(len(rendered_ch1), 8192)
        self.assertLessEqual(len(rendered_ch1), 16384)
        self.assertEqual(len(self.read_state()["characters"]["Harper"]["knowledge"]), 14)
        self.assertLessEqual(len((self.project / "tracking/context.md").read_bytes()), 12288)
        self.run_tool("check")

        warning = transaction(2, character=True)
        warning["character_snapshots"]["Harper"] = snapshot(items=24, repeat=3)
        completed = self.run_tool("commit", warning)
        self.assertIn("WARNING: character snapshot Harper", completed.stderr)
        self.assertIn("does not block this commit", completed.stderr)
        self.assertEqual(self.read_state()["state_revision"], 2)
        self.run_tool("check")

        rejected = transaction(3, character=True)
        rejected["character_snapshots"]["Harper"] = snapshot(items=80, repeat=4)
        before = json.loads(json.dumps(self.read_state(), ensure_ascii=False))
        snapshot_before = (self.project / "tracking/character-status/Harper.md").read_bytes()
        completed = self.run_tool("commit", rejected, expect=2)
        self.assertIn("exceeds hard cap of 65536 bytes", completed.stderr)
        self.assertIn("Abilities & resources 80 items", completed.stderr)
        self.assertEqual(self.read_state(), before)
        self.assertEqual((self.project / "tracking/character-status/Harper.md").read_bytes(), snapshot_before)
        self.assertFalse((self.project / "tracking/chapter-records/chapter-003.md").exists())

    def test_missing_active_snapshot_is_rejected_before_any_write(self) -> None:
        self.init()
        document = transaction(1)
        document["context"]["active_character_names"] = ["MissingCoreCharacter"]
        before = self.read_state()

        result = self.run_tool("commit", document, expect=2)

        self.assertIn("has no current snapshot", result.stderr)
        self.assertEqual(self.read_state(), before)
        self.assertFalse((self.project / "tracking/chapter-records/chapter-001.md").exists())

    def test_partial_view_write_keeps_old_authority_and_same_transaction_can_retry(self) -> None:
        self.init()
        document = transaction(1, character=True, foreshadow=True, timeline=True)
        document["expected_state_revision"] = 0
        fail_script = (
            'const path = require("path");'
            'const mod = require(process.argv[1]);'
            'const doc = JSON.parse(process.argv[3]);'
            'const orig = mod._hooks.atomicWriteText;'
            'mod._hooks.atomicWriteText = (p, payload) => {'
            '  if (path.basename(p) === "foreshadowing.md") { const e = new Error("injected derived-view failure"); e.code = "EIO"; throw e; }'
            '  return orig(p, payload);'
            '};'
            'try { mod.applyTransaction(process.argv[2], doc); process.exit(1); }'
            'catch (err) { if (err.message !== "injected derived-view failure") throw err; }'
        )
        completed = node_eval(fail_script, TOOL, self.project, json.dumps(document, ensure_ascii=False), expect=None)
        self.assertEqual(completed.returncode, 0, completed.stderr)

        self.assertEqual(self.read_state()["state_revision"], 0)
        self.assertIn("Revision: 1", (self.project / "tracking/context.md").read_text(encoding="utf-8"))
        # An orphaned future chapter delta from a crashed transaction is a hard integrity error (exit 2).
        self.run_tool("check", expect=2)

        self.run_tool("commit", document)
        self.assertEqual(self.read_state()["state_revision"], 1)
        self.run_tool("check", extra=["--strict"])

    def test_stale_revision_cannot_overwrite_newer_state(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, foreshadow=True, timeline=True))
        stale = transaction(1, mode="revision", foreshadow=True, timeline=True)
        stale["expected_state_revision"] = 1
        self.run_tool("commit", transaction(2))

        result = self.run_tool("commit", stale, expect=2)

        self.assertIn("tracking state changed", result.stderr)
        self.assertEqual(self.read_state()["last_committed_chapter"], 2)
        self.assertEqual(self.read_state()["state_revision"], 2)

    def test_old_revision_preserves_current_next_chapter_commitment(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, next_commitment="Bring the professional team in for a remake."))
        self.run_tool("commit", transaction(2, next_commitment="Wait for the senior screening verdict."))
        self.run_tool("commit", transaction(3, next_commitment="Settle the five-day million-follower task."))
        self.run_tool("commit", transaction(1, mode="revision", next_commitment="Old commitment from the revision chapter."))

        context = (self.project / "tracking/context.md").read_text(encoding="utf-8")
        self.assertIn("Settle the five-day million-follower task", context)
        self.assertNotIn("Old commitment from the revision chapter", context)

    def test_old_revision_applies_current_rows_without_moving_update_chapter_back(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, foreshadow=True, timeline=True))
        chapter_two = transaction(2, foreshadow=True, timeline=True)
        chapter_two["delta"]["foreshadow_changes"][0].update(
            planted_chapter=1,
            planned_resolution_chapter=2,
            status="paid_off",
            summary="The verdict that the professional version lacks soul has been settled by leadership.",
        )
        chapter_two["delta"]["timeline_events"][0]["reader_knowledge"] = "Readers have seen Ethan adopt Harper's original version."
        self.run_tool("commit", chapter_two)

        revision = transaction(1, mode="revision", foreshadow=True, timeline=True)
        revision["delta"]["foreshadow_changes"][0].update(
            planted_chapter=1,
            planned_resolution_chapter=2,
            status="paid_off",
            summary="The verdict that the professional version lacks soul has been settled by leadership.",
        )
        revision["delta"]["timeline_events"][0]["reader_knowledge"] = "Readers have seen Ethan adopt Harper's original version."
        self.run_tool("commit", revision)

        state = self.read_state()
        self.assertEqual(state["foreshadow"]["F027"]["updated_chapter"], 2)
        self.assertEqual(state["timeline"]["E010"]["updated_chapter"], 2)
        self.run_tool("check")

    def test_imported_cutoff_requires_only_new_daily_records(self) -> None:
        self.init(last_chapter=27)
        self.run_tool("commit", transaction(28, character=True))
        tracking = self.project / "tracking"

        self.assertFalse((tracking / "chapter-records/chapter-027.md").exists())
        self.assertTrue((tracking / "chapter-records/chapter-028.md").exists())
        self.assertEqual(self.read_state()["imported_through_chapter"], 27)
        self.run_tool("check")

    def test_imported_chapter_revision_creates_an_overlay_record(self) -> None:
        self.init(last_chapter=20)
        self.run_tool("commit", transaction(10, mode="revision"))
        self.assertTrue((self.project / "tracking/chapter-records/chapter-010.md").exists())
        self.assertEqual(self.read_state()["imported_through_chapter"], 20)
        self.run_tool("check")

    def test_check_compares_derived_views_to_state_without_parsing_markdown(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, character=True, foreshadow=True, timeline=True))
        tracking = self.project / "tracking"

        path = tracking / "character-status/Harper.md"
        path.write_text("# Arbitrary hand-edited format\n", encoding="utf-8")
        # Default check softens manual edit to structured drift_warnings (exit 0) with author prompt.
        soft = self.run_tool("check", expect=0)
        payload = json.loads(soft.stdout)
        self.assertEqual(len(payload["drift_warnings"]), 1)
        self.assertEqual(payload["drift_warnings"][0]["type"], "view_drift")
        self.assertIn("derived view differs from _tracking-state.json", payload["drift_warnings"][0]["message"])
        self.assertIn("Ask the author", payload["drift_warnings"][0]["prompt"])
        # --strict explicitly enforces exit 2 on derived view drift.
        strict_res = self.run_tool("check", extra=["--strict"], expect=2)
        self.assertIn("derived view differs from _tracking-state.json", strict_res.stderr)

        self.run_tool("commit", transaction(2))
        self.run_tool("check", extra=["--strict"])

    def test_check_rejects_orphan_character_file(self) -> None:
        self.init()
        orphan = self.project / "tracking/character-status/CONFLICT.md"
        orphan.write_text("# orphan\n", encoding="utf-8")
        soft = self.run_tool("check", expect=0)
        payload = json.loads(soft.stdout)
        self.assertTrue(any(w["type"] == "character_files_drift" for w in payload["drift_warnings"]))
        result = self.run_tool("check", extra=["--strict"], expect=2)
        self.assertIn("character snapshot files differ", result.stderr)

    def test_draft_prefills_current_context_so_only_the_delta_is_written(self) -> None:
        self.init()
        write_text(self.project / "outline/chapter-001.md", "### Chapter 1: Screening\n")
        guide, draft_path = self.draft(1)
        self.assertEqual(draft_path, self.project / ".story/work/chapter-001/tracking.json")
        self.assertEqual(guide["mode"], "append")
        self.assertEqual(guide["limits_chars"]["delta.result"], 160)
        draft = read_json(draft_path)
        self.assertEqual(draft["chapter_title"], "Screening")
        self.assertEqual(draft["expected_state_revision"], self.read_state()["state_revision"])
        self.assertEqual(draft["context"]["long_term_constraints"],
                         self.read_state()["context"]["long_term_constraints"])
        # A new chapter does not inherit the previous story time and scene: leave them blank so they are filled for this chapter end; previous values are given for reference.
        previous = self.read_state()["context"]["position"]
        self.assertEqual((draft["context"]["position"]["story_time"], draft["context"]["position"]["scene"]), ("", ""))
        self.assertEqual(guide["previous_position"], {"story_time": previous["story_time"], "scene": previous["scene"]})
        self.assertEqual(draft["context"]["position"]["volume"], previous["volume"])
        draft["delta"]["result"] = "Harper kept the original version at the screening."
        self.run_tool("commit", draft, expect=2)
        self.assertEqual(self.read_state()["last_committed_chapter"], 0)
        draft["context"]["position"].update({"story_time": "Screening night", "scene": "Editing room"})
        write_json(draft_path, draft)
        # Rerunning draft only refreshes the revision number and does not erase filled content.
        again_guide, _ = self.draft(1)
        self.assertIn("kept as-is", again_guide["fill"])
        draft = read_json(draft_path)
        self.assertEqual(draft["delta"]["result"], "Harper kept the original version at the screening.")
        self.run_tool("commit", draft)
        self.assertEqual(self.read_state()["last_committed_chapter"], 1)
        self.assertEqual(self.read_state()["context"]["position"]["scene"], "Editing room")

    def test_common_model_spellings_commit_on_first_try(self) -> None:
        # Measured (v0.8.1 solo A/B, 10 chapters): first commits were all rejected: chapter number as string, homemade planned_chapter,
        # action add, new-book snapshot identity as list. These spellings are clear; accept and normalize them.
        self.init()
        document = transaction(1, character=True, foreshadow=True, timeline=True)
        row = document["delta"]["foreshadow_changes"][0]
        row["action"] = "add"
        row["planted_chapter"] = "1"
        row["planned_chapter"] = row.pop("planned_resolution_chapter")
        event = document["delta"]["timeline_events"][0]
        event["action"] = "create"
        document["character_snapshots"]["Harper"]["identity"] = ["Rocket Force arts troupe publicity soldier", "military-viral creator"]
        document["character_snapshots"]["Harper"]["relationships"] = "Works with Lena"
        self.run_tool("commit", document)
        state = self.read_state()
        self.assertEqual(state["foreshadow"]["F027"]["planted_chapter"], 1)
        self.assertEqual(state["foreshadow"]["F027"]["planned_resolution_chapter"], 9)
        self.assertEqual(state["characters"]["Harper"]["identity"], "Rocket Force arts troupe publicity soldier; military-viral creator")
        self.assertEqual(state["characters"]["Harper"]["relationships"], ["Works with Lena"])

    def test_status_verbs_fill_a_missing_status_and_reject_a_contradicting_one(self) -> None:
        # When resolve maps to upsert, the verb itself means "paid_off": fill status when missing, and reject a contradiction with a clear hint.
        self.init()
        document = transaction(1, foreshadow=True)
        row = document["delta"]["foreshadow_changes"][0]
        row["action"] = "resolve"
        row.pop("status")
        self.run_tool("commit", document)
        self.assertEqual(self.read_state()["foreshadow"]["F027"]["status"], "paid_off")

        for verb, status, hint in (("resolve", "planted", "status=paid_off"),
                                   ("advance", "paid_off", "status=planted")):
            document = transaction(2, foreshadow=True)
            document["delta"]["foreshadow_changes"][0].update({"action": verb, "status": status})
            stderr = self.run_tool("commit", document, expect=2).stderr
            self.assertIn(f"action={verb} contradicts status={status}", stderr)
            self.assertIn(hint, stderr)
        self.assertEqual(self.read_state()["last_committed_chapter"], 1)

        document = transaction(2, foreshadow=True)
        document["delta"]["foreshadow_changes"][0].update({"action": "advance", "status": "planted",
                                                           "planted_chapter": "1"})
        self.run_tool("commit", document)
        self.assertEqual(self.read_state()["foreshadow"]["F027"]["status"], "planted")

    def test_superscript_chapter_is_a_clean_rejection_not_a_traceback(self) -> None:
        self.init()
        document = transaction(1, foreshadow=True)
        document["delta"]["foreshadow_changes"][0]["planted_chapter"] = "²"
        completed = self.run_tool("commit", document, expect=2)
        self.assertIn("planted_chapter must be an integer", completed.stderr)
        self.assertNotIn("Traceback", completed.stderr)

    def test_rejections_name_the_fix(self) -> None:
        self.init()
        document = transaction(1, foreshadow=True)
        document["delta"]["foreshadow_changes"][0]["payoff_note"] = "after the screening"
        completed = self.run_tool("commit", document, expect=2)
        self.assertIn("contains unsupported fields: payoff_note", completed.stderr)
        self.assertIn("accepted: action, id, importance, planned_resolution_chapter, planted_chapter, status, summary",
                      completed.stderr)
        document = transaction(1, foreshadow=True)
        document["delta"]["foreshadow_changes"][0]["action"] = "merge"
        self.assertIn("action is invalid: use upsert or delete", self.run_tool("commit", document, expect=2).stderr)
        self.run_tool("commit", transaction(1, character=True))
        document = transaction(2, character=True)
        document["character_snapshots"] = {}
        self.assertIn("current_snapshots", self.run_tool("commit", document, expect=2).stderr)

    def test_draft_shows_entry_shapes_from_the_validator_constants(self) -> None:
        self.init()
        guide, _ = self.draft(1)
        shapes = guide["shapes"]
        foreshadow = shapes["delta.foreshadow_changes[]"]
        self.assertEqual(foreshadow["planted_chapter"], 1)
        self.assertEqual(foreshadow["status"], "planted|paid_off|expired|abandoned")
        self.assertEqual(set(foreshadow), {"action", "id", "summary", "planted_chapter",
                                           "planned_resolution_chapter", "status", "importance"})
        self.assertEqual(shapes["delta.timeline_events[]"]["reveal_status"], "hidden|partial|revealed")
        snapshot_shape = shapes["character_snapshots.{Character name}"]
        self.assertEqual(snapshot_shape["identity"], "One sentence")
        self.assertEqual(snapshot_shape["open_threads"], ["One sentence each"])

    def test_redraft_with_stale_revision_rebuilds_context_and_keeps_filled_parts(self) -> None:
        self.init()
        write_text(self.project / "outline/chapter-001.md", "### Chapter 1: Screening\n")
        _, draft_path = self.draft(1)
        state = self.read_state()
        # Stale draft: after another transaction changed state, the old draft revision and context are stale.
        stale = read_json(draft_path)
        stale["expected_state_revision"] = state["state_revision"] + 7
        stale["context"]["position"]["volume"] = "Old Volume"
        stale["delta"]["result"] = "Harper kept the original version."
        stale["context"]["position"].update({"story_time": "That night", "scene": "Editing room"})
        write_json(draft_path, stale)
        again_guide, _ = self.draft(1)
        self.assertIn("context rebuilt from current state", again_guide["fill"])
        rebuilt = read_json(draft_path)
        self.assertEqual(rebuilt["expected_state_revision"], state["state_revision"])
        self.assertEqual(rebuilt["context"]["position"]["volume"], state["context"]["position"]["volume"])
        self.assertEqual(rebuilt["delta"]["result"], "Harper kept the original version.")
        self.assertEqual((rebuilt["context"]["position"]["story_time"], rebuilt["context"]["position"]["scene"]),
                         ("That night", "Editing room"))
        self.run_tool("commit", rebuilt)
        self.assertEqual(self.read_state()["last_committed_chapter"], 1)

    def test_redraft_merge_keeps_the_drafts_own_additions_and_retirements(self) -> None:
        self.init()
        write_text(self.project / "outline/chapter-001.md", "### Chapter 1: Screening\n")
        _, draft_path = self.draft(1)
        state = self.read_state()
        old = state["context"]["long_term_constraints"][0]
        stale = read_json(draft_path)
        stale["expected_state_revision"] = state["state_revision"] + 7
        stale["context"]["long_term_constraints"] = ["A constraint established in this chapter."]  # remove old item, add new item
        stale["delta"]["retired_context_items"] = [old]
        stale["delta"]["result"] = "Harper kept the original version."
        stale["context"]["position"].update({"story_time": "That night", "scene": "Editing room", "volume": "Old Volume"})
        write_json(draft_path, stale)
        guide, _ = self.draft(1)
        self.assertIn("Volume info differs from current state", guide["fill"])
        rebuilt = read_json(draft_path)
        # This chapter additions stay; retired items do not come back.
        self.assertEqual(rebuilt["context"]["long_term_constraints"], ["A constraint established in this chapter."])
        self.run_tool("commit", rebuilt)
        self.assertEqual(self.read_state()["context"]["long_term_constraints"], ["A constraint established in this chapter."])

    def test_redraft_revision_and_names_are_not_merged_back_silently(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1))
        # Revision draft: a new chapter may have been inserted and items retired; extra draft items must not be carried back automatically.
        guide, draft_path = self.draft(1)
        self.assertEqual(guide["mode"], "revision")
        state = self.read_state()
        stale = read_json(draft_path)
        stale["expected_state_revision"] = state["state_revision"] + 7
        stale["context"]["long_term_constraints"].append("An item retired by a later chapter.")
        stale["context"]["active_character_names"].append("Mia")
        stale["character_snapshots"] = {"Mia": {"name": "Mia"}}  # old snapshot of a character retired by a later chapter
        write_json(draft_path, stale)
        again_guide, _ = self.draft(1)
        fill = again_guide["fill"]
        rebuilt = read_json(draft_path)
        self.assertEqual(rebuilt["context"]["long_term_constraints"], state["context"]["long_term_constraints"])
        self.assertNotIn("Mia", rebuilt["context"]["active_character_names"])
        for needle in ("were not carried back automatically", "An item retired by a later chapter.", "active character Mia", "character snapshot Mia"):
            self.assertIn(needle, fill)
        self.assertEqual(rebuilt["character_snapshots"], {})

    def draft(self, chapter: int, *extra: str) -> tuple[dict[str, object], Path]:
        completed = run_node(TOOL, "draft", "--project", self.project, "--chapter", chapter, *extra)
        self.assertEqual(completed.returncode, 0, completed.stderr)
        guide = json.loads(completed.stdout)
        return guide, Path(guide["draft"])

    def test_revision_draft_keeps_commitments_that_contain_the_separator(self) -> None:
        # Commitment text contains ";": a revision draft for a non-latest chapter reads commitments back from the chapter record and must not split one item into two.
        self.init()
        commitment = "Harper promises to deliver the cut; but only the original version, not the edited version."
        self.run_tool("commit", transaction(1, next_commitment=commitment))
        self.run_tool("commit", transaction(2))
        _, draft_path = self.draft(1)
        draft = json.loads(draft_path.read_text(encoding="utf-8"))
        self.assertEqual(draft["delta"]["next_chapter_commitments"], [commitment])
        # Submit prefilled, then read back: still one item (render and parse are inverse).
        self.run_tool("commit", draft)
        (self.project / ".story/work/chapter-001/tracking.json").unlink()
        _, draft_path = self.draft(1)
        again = json.loads(draft_path.read_text(encoding="utf-8"))
        self.assertEqual(again["delta"]["next_chapter_commitments"], [commitment])

    def test_revision_draft_without_a_record_does_not_claim_it_prefilled(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1))
        self.run_tool("commit", transaction(2))
        (self.project / "tracking/chapter-records/chapter-001.md").unlink()
        guide, _ = self.draft(1)
        self.assertEqual(guide["mode"], "revision")
        self.assertNotIn("prefilled from the existing chapter record", guide["fill"])
        self.assertIn("chapter record is missing or unreadable", guide["fill"])

    def test_revision_draft_prefills_the_committed_record_so_nothing_is_wiped(self) -> None:
        self.init()
        first = transaction(1, character=True, foreshadow=True, timeline=True)
        first["delta"]["constraints"] = ["The original video cannot be replaced again."]
        self.run_tool("commit", first)
        self.run_tool("commit", transaction(2, character=True))
        record_path = self.project / "tracking/chapter-records/chapter-001.md"
        before = record_path.read_text(encoding="utf-8")

        guide, draft_path = self.draft(1)
        self.assertEqual(guide["mode"], "revision")
        # A revision delta is the full post-revision record, not "only fill changes".
        self.assertNotIn("Fill only this chapter's changes in delta", guide["fill"])
        self.assertIn("full record", guide["fill"])
        draft = json.loads(draft_path.read_text(encoding="utf-8"))
        delta = draft["delta"]
        self.assertEqual(delta["result"], first["delta"]["result"])
        self.assertEqual(delta["character_changes"], first["delta"]["character_changes"])
        self.assertEqual([item["id"] for item in delta["foreshadow_changes"]], ["F027"])
        self.assertEqual([item["id"] for item in delta["timeline_events"]], ["E010"])
        self.assertEqual(delta["constraints"], ["The original video cannot be replaced again."])
        self.assertEqual(delta["next_chapter_commitments"], first["delta"]["next_chapter_commitments"])
        self.assertIn("Harper", draft["character_snapshots"])

        # Change only what the revision really changes and submit the rest prefilled: the chapter record changes only the result; check passes.
        delta["result"] = "Harper kept the original version at the screening and cut a new trailer on the spot."
        self.run_tool("commit", draft)
        after = record_path.read_text(encoding="utf-8")
        self.assertEqual(after, before.replace(first["delta"]["result"], delta["result"]))
        self.run_tool("check")

    def test_revision_keeps_the_chapter_retirement_log(self) -> None:
        self.init()
        constraint = "The military's follow-up plan for Harper is not yet revealed to readers."
        declared = transaction(1)
        declared["context"]["long_term_constraints"] = []
        declared["delta"]["retired_context_items"] = [constraint]
        self.run_tool("commit", declared)
        _, draft_path = self.draft(1)
        draft = json.loads(draft_path.read_text(encoding="utf-8"))
        self.run_tool("commit", draft)
        record = (self.project / "tracking/chapter-records/chapter-001.md").read_text(encoding="utf-8")
        self.assertIn("## Chapter retirement log", record)
        self.assertIn(constraint, record)
        self.run_tool("check")

    def test_revision_recounts_a_body_edited_after_commit(self) -> None:
        # Deslop or review edits prose after commit: revision still commits; the wordcount record recounts the current body, without making the author switch tools.
        self.init()
        body = self.write_chapter_contract(1, actual=1000, target=1000)
        self.run_tool("commit", self.bind_wordcount(transaction(1), resolution="within_user_band"))
        committed_actual = self.read_state()["wordcount_records"]["1"]["actual"]
        body_path = self.project / "manuscript/chapter-001.md"
        body_path.write_bytes(body.replace(b"word ", b"", 50))
        self.run_tool("commit", transaction(1, mode="revision"))
        record = self.read_state()["wordcount_records"]["1"]
        self.assertEqual(record["actual"], committed_actual - 50)
        self.assertEqual(record["body_sha256"], hashlib.sha256(body_path.read_bytes()).hexdigest())
        self.run_tool("check")
        # Only stop when the target leaves the author range so the author decides; report which item changed and leave the record untouched.
        outline = self.project / "outline/chapter-001.md"
        outline.write_text(outline.read_text(encoding="utf-8").replace("1000 words", "1200 words"), encoding="utf-8")
        before = self.read_state()
        result = self.run_tool("commit", transaction(1, mode="revision"), expect=2)
        self.assertIn("Chapter 1", result.stderr)
        self.assertNotIn("manuscript", result.stderr.split(";")[0])
        self.assertIn("accept-current-length", result.stderr)
        self.assertEqual(self.read_state(), before)

    def test_tracking_only_revision_survives_a_later_author_range_line(self) -> None:
        # At commit time the outline had no Word range (record has no author_range); the author adds a range line later. Body and target are unchanged,
        # so a tracking-only revision must not be rejected as "body or word target changed".
        self.init()
        self.write_chapter_contract(1, actual=1000, target=1000)
        self.run_tool("commit", self.bind_wordcount(transaction(1), resolution="within_user_band"))
        outline = self.project / "outline/chapter-001.md"
        outline.write_text(outline.read_text(encoding="utf-8") + "- Word range: 1500-2000 words\n", encoding="utf-8")
        self.run_tool("commit", transaction(1, mode="revision"))
        self.run_tool("check")

    def test_tracking_only_revision_survives_a_non_numeric_target_note(self) -> None:
        # An old outline had a note like "Word target: per-volume plan" next to the numeric target: lines without a number are notes,
        # so a tracking-only revision of a committed chapter still verifies and passes; conflicting numeric values are still rejected.
        self.init()
        self.write_chapter_contract(1, actual=1000, target=1000)
        self.run_tool("commit", self.bind_wordcount(transaction(1), resolution="within_user_band"))
        outline = self.project / "outline/chapter-001.md"
        original = outline.read_text(encoding="utf-8")
        outline.write_text(original + "- Word target: per-volume plan\n", encoding="utf-8")
        self.run_tool("commit", transaction(1, mode="revision"))
        outline.write_text(original + "- Word target: 1200 words\n", encoding="utf-8")
        result = self.run_tool("commit", transaction(1, mode="revision"), expect=2)
        self.assertIn("Unable to verify the word count record", result.stderr)

    def test_retired_item_still_in_context_is_rejected(self) -> None:
        self.init()
        document = transaction(1)
        document["delta"]["retired_context_items"] = list(document["context"]["long_term_constraints"])
        result = self.run_tool("commit", document, expect=2)
        self.assertIn("lists items that are still in context", result.stderr)

    def test_all_over_length_fields_are_reported_at_once_in_characters(self) -> None:
        self.init()
        document = transaction(1, foreshadow=True)
        document["delta"]["result"] = "x" * 600
        document["delta"]["foreshadow_changes"][0]["summary"] = "x" * 420
        result = self.run_tool("commit", document, expect=0)
        payload = json.loads(result.stdout)
        self.assertEqual(self.read_state()["last_committed_chapter"], 1)
        self.assertIn("delta.result exceeds 480 bytes (currently 600 chars; suggested cap about 480 chars", result.stderr)
        self.assertIn("summary exceeds 360 bytes (currently 420 chars; suggested cap about 360 chars", result.stderr)
        self.assertTrue(any("delta.result exceeds 480 bytes" in w for w in payload["warnings"]))
        self.assertTrue(any("summary exceeds 360 bytes" in w for w in payload["warnings"]))
        self.run_tool("check", extra=["--strict"])

    def test_unknown_fields_are_rejected(self) -> None:
        invalid_init = initial_document()
        invalid_init["baseline"] = {}
        self.run_tool("init", invalid_init, expect=2)

        self.init()
        state = self.read_state()
        state["status"] = "clean"
        (self.project / "tracking/_tracking-state.json").write_text(
            json.dumps(state, ensure_ascii=False), encoding="utf-8"
        )
        result = self.run_tool("check", expect=2)
        self.assertIn("unsupported fields", result.stderr)

    def test_init_archives_a_pre_transaction_tracking_directory(self) -> None:
        tracking = self.project / "tracking"
        tracking.mkdir()
        (tracking / "character-status.md").write_text("# Old character status\n", encoding="utf-8")
        (tracking / "timeline.md").write_text("# Old timeline\n", encoding="utf-8")
        (tracking / "_tracking-meta.json").write_text("{}\n", encoding="utf-8")

        result = self.run_tool("init", initial_document())
        self.assertIn("_legacy-tracking-archive", result.stderr)
        archive = tracking / "_legacy-tracking-archive"
        self.assertEqual((archive / "character-status.md").read_text(encoding="utf-8"), "# Old character status\n")
        self.assertEqual((archive / "timeline.md").read_text(encoding="utf-8"), "# Old timeline\n")
        self.assertFalse((tracking / "character-status.md").exists())
        self.assertTrue((tracking / "character-status").is_dir())
        self.run_tool("check")

    def test_failed_init_leaves_the_old_tracking_directory_untouched(self) -> None:
        tracking = self.project / "tracking"
        tracking.mkdir()
        (tracking / "character-status.md").write_text("# Old character status\n", encoding="utf-8")
        invalid = initial_document()
        invalid["baseline"] = {}

        self.run_tool("init", invalid, expect=2)
        self.assertTrue((tracking / "character-status.md").exists())
        self.assertFalse((tracking / "_legacy-tracking-archive").exists())

    def test_commit_and_check_still_refuse_a_retired_layout(self) -> None:
        self.init()
        (self.project / "tracking/timeline.md").write_text("# Old timeline\n", encoding="utf-8")
        result = self.run_tool("check", expect=2)
        self.assertIn("retired tracking files", result.stderr)
        result = self.run_tool("commit", transaction(1), expect=2)
        self.assertIn("retired tracking files", result.stderr)

    def test_dropping_a_context_item_without_declaring_it_is_rejected(self) -> None:
        self.init()
        silent = transaction(1)
        silent["context"]["long_term_constraints"] = []
        result = self.run_tool("commit", silent, expect=2)
        self.assertIn("retired_context_items", result.stderr)
        self.assertEqual(self.read_state()["state_revision"], 0)
        self.assertFalse((self.project / "tracking/chapter-records/chapter-001.md").exists())

    def test_declared_context_retirement_is_recorded_in_the_chapter_delta(self) -> None:
        self.init()
        declared = transaction(1)
        constraint = "The military's follow-up plan for Harper is not yet revealed to readers."
        declared["context"]["long_term_constraints"] = []
        declared["delta"]["retired_context_items"] = [constraint]
        self.run_tool("commit", declared)

        self.assertEqual(self.read_state()["context"]["long_term_constraints"], [])
        delta_text = (self.project / "tracking/chapter-records/chapter-001.md").read_text(encoding="utf-8")
        self.assertIn("## Chapter retirement log", delta_text)
        self.assertIn(constraint, delta_text)
        self.run_tool("check")

    def test_retiring_a_core_character_removes_its_derived_view(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, character=True))
        self.assertTrue((self.project / "tracking/character-status/Harper.md").exists())

        retire = transaction(2)
        retire["delta"]["retired_characters"] = ["Harper"]
        self.run_tool("commit", retire)

        self.assertNotIn("Harper", self.read_state()["characters"])
        self.assertFalse((self.project / "tracking/character-status/Harper.md").exists())
        self.assertIn("Character status: Harper", (self.project / "tracking/chapter-records/chapter-002.md").read_text(encoding="utf-8"))
        self.run_tool("check")

    def test_an_interrupted_archive_can_be_resumed(self) -> None:
        tracking = self.project / "tracking"
        (tracking / "_legacy-tracking-archive").mkdir(parents=True)
        (tracking / "character-status.md").write_text("# Not fully moved\n", encoding="utf-8")
        (tracking / "_legacy-tracking-archive/timeline.md").write_text("# Previously moved\n", encoding="utf-8")

        self.run_tool("init", initial_document())
        archive = tracking / "_legacy-tracking-archive"
        self.assertEqual((archive / "character-status.md").read_text(encoding="utf-8"), "# Not fully moved\n")
        self.assertEqual((archive / "timeline.md").read_text(encoding="utf-8"), "# Previously moved\n")
        self.run_tool("check")

    def test_archive_never_clobbers_an_already_archived_file(self) -> None:
        tracking = self.project / "tracking"
        (tracking / "_legacy-tracking-archive").mkdir(parents=True)
        (tracking / "character-status.md").write_text("active\n", encoding="utf-8")
        (tracking / "_legacy-tracking-archive/character-status.md").write_text("archived\n", encoding="utf-8")

        result = self.run_tool("init", initial_document(), expect=2)
        self.assertIn("already exists", result.stderr)
        self.assertEqual((tracking / "character-status.md").read_text(encoding="utf-8"), "active\n")
        self.assertEqual((tracking / "_legacy-tracking-archive/character-status.md").read_text(encoding="utf-8"), "archived\n")

    def test_a_character_can_die_and_retire_in_one_transaction(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, character=True))
        farewell = transaction(2)
        farewell["delta"]["character_changes"] = [{"name": "Harper", "change": "dies in the final battle and exits for good"}]
        farewell["delta"]["retired_characters"] = ["Harper"]
        self.run_tool("commit", farewell)

        record = (self.project / "tracking/chapter-records/chapter-002.md").read_text(encoding="utf-8")
        self.assertIn("Harper | core | dies in the final battle and exits for good", record)
        self.assertIn("Character status: Harper", record)
        self.assertNotIn("Harper", self.read_state()["characters"])
        self.run_tool("check")

    def test_retirement_rules_in_a_revision(self) -> None:
        self.init(last_chapter=20)
        # retired_characters remains append-only; revision must reject it
        retire = transaction(10, mode="revision")
        retire["delta"]["retired_characters"] = ["Harper"]
        result = self.run_tool("commit", retire, expect=2)
        self.assertIn("append transaction", result.stderr)

        # silent deletion not declared in retired_context_items is still rejected
        silent_drop = transaction(10, mode="revision")
        silent_drop["context"]["long_term_constraints"] = []
        result = self.run_tool("commit", silent_drop, expect=2)
        self.assertIn("retired_context_items", result.stderr)
        self.assertEqual(self.read_state()["state_revision"], 0)

        # A revision explicitly retiring a fulfilled long-term constraint via delta.retired_context_items passes and writes the retirement log
        constraint = "The military's follow-up plan for Harper is not yet revealed to readers."
        drop = transaction(10, mode="revision")
        drop["context"]["long_term_constraints"] = []
        drop["delta"]["retired_context_items"] = [constraint]
        self.run_tool("commit", drop, expect=0)
        self.assertEqual(self.read_state()["state_revision"], 1)
        self.assertEqual(self.read_state()["context"]["long_term_constraints"], [])
        record_text = (self.project / "tracking/chapter-records/chapter-010.md").read_text(encoding="utf-8")
        self.assertIn("## Chapter retirement log", record_text)
        self.assertIn(constraint, record_text)
        self.run_tool("check", extra=["--strict"])

    def test_retiring_a_still_active_character_is_rejected(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, character=True))
        still_listed = transaction(2)
        still_listed["delta"]["retired_characters"] = ["Harper"]
        still_listed["context"]["active_character_names"] = ["Harper"]
        result = self.run_tool("commit", still_listed, expect=2)
        self.assertIn("retired character Harper is still listed in context.active_character_names", result.stderr)
        self.assertEqual(self.read_state()["state_revision"], 1)

    def test_retiring_and_updating_a_character_in_one_transaction_is_rejected(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1, character=True))
        updated = transaction(2, character=True)
        updated["delta"]["retired_characters"] = ["Harper"]
        updated["context"]["active_character_names"] = []
        result = self.run_tool("commit", updated, expect=2)
        self.assertIn("character Harper cannot be retired and updated in the same transaction", result.stderr)
        self.assertEqual(self.read_state()["state_revision"], 1)

    def test_windows_reserved_character_name_is_rejected(self) -> None:
        self.init()
        invalid = transaction(1, character=True)
        invalid["delta"]["character_changes"][0]["name"] = "CON"
        invalid["context"]["active_character_names"] = ["CON"]
        invalid["character_snapshots"] = {"CON": invalid["character_snapshots"]["Harper"]}
        result = self.run_tool("commit", invalid, expect=2)
        self.assertIn("is reserved on Windows", result.stderr)
        self.assertEqual(self.read_state()["state_revision"], 0)

    def cast_document(self, count: int, *, long_fields: bool = False) -> dict[str, object]:
        document = initial_document()
        names = [f"Lead{index:02d}" for index in range(1, count + 1)]
        document["context"]["active_character_names"] = names
        for name in names:
            entry = snapshot()
            if long_fields:
                entry.update(identity="i" * 300, state="s" * 400, goal="g" * 400)
            document["character_snapshots"][name] = entry
        return document

    def test_twenty_active_characters_pass_and_above_twenty_warns_without_blocking(self) -> None:
        # >20 active characters and >6 constraints / >5 risks now emit structured warnings instead of hard exit 2.
        over_init = self.cast_document(21)
        over_init["context"]["long_term_constraints"] = [f"constraint {i}" for i in range(7)]
        over_init["context"]["continuity_risks"] = [f"risk {i}" for i in range(6)]
        result = self.run_tool("init", over_init, expect=0)
        payload = json.loads(result.stdout)
        self.assertTrue(any("active_character_names has 21 names" in w for w in payload["warnings"]))
        self.assertTrue(any("long_term_constraints has 7 items" in w for w in payload["warnings"]))
        self.assertTrue(any("continuity_risks has 6 items" in w for w in payload["warnings"]))
        self.run_tool("check", extra=["--strict"])

        overflow = transaction(1, character=True)
        overflow["context"]["active_character_names"] = self.read_state()["context"]["active_character_names"] + ["Harper"]
        overflow["context"]["long_term_constraints"] = self.read_state()["context"]["long_term_constraints"]
        overflow["context"]["continuity_risks"] = self.read_state()["context"]["continuity_risks"]
        commit_res = self.run_tool("commit", overflow, expect=0)
        self.assertTrue(any("active_character_names has 22 names" in w for w in json.loads(commit_res.stdout)["warnings"]))
        self.run_tool("check", extra=["--strict"])

    def test_existing_state_with_six_to_twenty_active_characters_still_checks_drafts_and_commits(self) -> None:
        # Old versions allowed only 6 characters; a state with 7-20 active characters edited by the author must still check / draft / commit after upgrade.
        for count in (6, 7, 20):
            with self.subTest(count=count):
                self.project = Path(self.temporary.name) / f"ensemble-{count}"
                self.project.mkdir()
                self.run_tool("init", self.cast_document(count))
                self.run_tool("check")
                (self.project / "outline").mkdir()
                (self.project / "outline" / "chapter-001.md").write_text("### Chapter 1: Family Dinner\n", encoding="utf-8")
                drafted = subprocess.run(
                    [NODE, str(TOOL), "draft", "--project", str(self.project), "--chapter", "1"],
                    text=True, capture_output=True, check=False, encoding="utf-8")
                self.assertEqual(drafted.returncode, 0, drafted.stderr)
                draft_path = Path(json.loads(drafted.stdout)["draft"])
                draft = json.loads(draft_path.read_text(encoding="utf-8"))
                self.assertEqual(len(draft["context"]["active_character_names"]), count)
                draft["delta"]["result"] = "Everyone hides their own motives at the family dinner."
                draft["context"]["position"].update({"story_time": "Family dinner night", "scene": "Main hall"})
                self.run_tool("commit", draft)
                state = self.read_state()
                self.assertEqual(state["last_committed_chapter"], 1)
                self.assertEqual(len(state["context"]["active_character_names"]), count)
                self.run_tool("check")

    def test_hot_context_soft_warns_above_12kb_and_hard_rejects_above_64kb(self) -> None:
        # >12288B hot context now succeeds with structured warning; >65536B safety cap hard-rejects before any write.
        soft_res = self.run_tool("init", self.cast_document(20, long_fields=True), expect=0)
        self.assertIn("hot context is", soft_res.stderr)
        self.assertIn("12288 bytes", soft_res.stderr)
        self.assertTrue(any("12288 bytes" in w for w in json.loads(soft_res.stdout)["warnings"]))
        self.run_tool("check", extra=["--strict"])

        # >65536B hot context still hard-rejects before writing anything.
        huge = transaction(1)
        names = self.read_state()["context"]["active_character_names"]
        huge["context"]["active_character_names"] = names
        huge["context"]["long_term_constraints"] = self.read_state()["context"]["long_term_constraints"] + [
            "very long constraint " * 3000 for _ in range(3)
        ]
        before = self.read_state()
        context_before = (self.project / "tracking/context.md").read_bytes()
        result = self.run_tool("commit", huge, expect=2)
        self.assertIn("exceeds hard cap of 65536 bytes", result.stderr)
        self.assertEqual(self.read_state(), before)
        self.assertEqual((self.project / "tracking/context.md").read_bytes(), context_before)
        self.assertFalse((self.project / "tracking/chapter-records/chapter-001.md").exists())

    def test_snapshot_utf8_multibyte_boundary_and_list_item_limit(self) -> None:
        self.init()
        # List items >600 bytes degrade to a warning instead of blocking the commit.
        long_item = transaction(1, character=True)
        long_item["character_snapshots"]["Harper"]["abilities_resources"] = ["x" * 601]
        warned_item = self.run_tool("commit", long_item, expect=0)
        self.assertIn("exceeds 600 bytes (currently 601 chars; suggested cap about 600 chars", warned_item.stderr)
        self.assertEqual(self.read_state()["state_revision"], 1)

        # Construct a snapshot that renders to exactly 65536 UTF-8 bytes; one byte more is rejected.
        base_snap = {
            "identity": "Sword-bearing disciple of Taixu Sect",
            "location": "Stone chamber at Cold Crow Pass",
            "goal": "Escort the damaged scroll back to the sect",
            "state": "Sixty percent spiritual power remaining",
            "abilities_resources": ["x" * 200 for _ in range(100)],
            "relationships": ["ally" * 10],
            "knowledge": ["secret" * 10],
            "open_threads": ["debt" * 10],
        }
        probe = transaction(2, character=True)
        probe["character_snapshots"]["Harper"] = json.loads(json.dumps(base_snap, ensure_ascii=False))
        self.run_tool("commit", probe)
        current_bytes = len((self.project / "tracking/character-status/Harper.md").read_bytes())
        # Chapter 3 commit moves revision from 2 to 3 (same digit count; byte difference comes only from the new list item).
        remaining = 65536 - current_bytes
        exact_snap = json.loads(json.dumps(base_snap, ensure_ascii=False))
        while remaining > 500:
            exact_snap["knowledge"].append("x" * 200)
            remaining -= 203
        self.assertGreater(remaining, 10)
        exact_item = "x" * (remaining - 3)
        exact_snap["knowledge"].append(exact_item)
        exact_tx = transaction(3, character=True)
        exact_tx["character_snapshots"]["Harper"] = exact_snap
        self.run_tool("commit", exact_tx)
        snapshot_file = self.project / "tracking/character-status/Harper.md"
        self.assertEqual(len(snapshot_file.read_bytes()), 65536)
        self.assertEqual(len(snapshot_file.read_text(encoding="utf-8")), 65536)
        self.run_tool("check", extra=["--strict"])

        over_by_one_byte = json.loads(json.dumps(exact_snap, ensure_ascii=False))
        over_by_one_byte["open_threads"][0] = over_by_one_byte["open_threads"][0] + "M"
        over_tx = transaction(4, character=True)
        over_tx["character_snapshots"]["Harper"] = over_by_one_byte
        before = self.read_state()
        rejected = self.run_tool("commit", over_tx, expect=2)
        self.assertIn("65537 bytes", rejected.stderr)
        self.assertIn("exceeds hard cap of 65536 bytes", rejected.stderr)
        self.assertEqual(self.read_state(), before)
        self.assertEqual(len(snapshot_file.read_bytes()), 65536)
        self.assertFalse((self.project / "tracking/chapter-records/chapter-004.md").exists())

    def test_multi_character_accumulation_draft_files_revision_and_reactivation_across_copies(self) -> None:
        # 1. init aggregates all schema errors at once; after fixing, import a 60-chapter legacy project with large snapshots and non-active core characters.
        def rich_snapshot(tag: str, count: int) -> dict[str, object]:
            return {
                "identity": f"{tag} - Northern Demon-Suppression Office enforcer",
                "location": "Stone chamber of the ancient array beneath Cold Crow Pass",
                "goal": f"{tag} uncover why the array core is corroded and stabilize the foundation",
                "state": f"{tag} cold poison presses through the meridians but combat power remains at seventy percent",
                "abilities_resources": [f"{tag} technique and artifact {i:02d}: Iron Sword Art form {i} and spirit ore dossier (gained in Chapter {i}, three uses left)" for i in range(1, count + 1)],
                "relationships": [f"{tag} key relationship {i:02d}: allied with border commanders and hidden agent {i} for mutual protection but keeping a hidden card" for i in range(1, count + 1)],
                "knowledge": [f"{tag} known intel {i:02d}: confirmed tampering on page {i} of the grain ledger links to the minister's smuggling chain" for i in range(1, count + 1)],
                "open_threads": [f"{tag} open thread {i:02d}: verify the {i}th batch of missing scouts and return the ancient array plate before month end" for i in range(1, max(4, count // 2) + 1)],
            }

        bad_init = initial_document(last_chapter=60)
        bad_init["schema_version"] = 99
        bad_res = self.run_tool("init", bad_init, expect=2)
        self.assertIn("schema_version is unsupported", bad_res.stderr)
        self.assertFalse((self.project / "tracking/_tracking-state.json").exists())

        init_doc = initial_document(last_chapter=60)
        init_doc["context"]["active_character_names"] = ["Harper", "Ethan"]
        init_doc["character_snapshots"] = {
            "Harper": rich_snapshot("Harper", 40),
            "Ethan": rich_snapshot("Ethan", 28),
            "Lena": rich_snapshot("Lena", 28),  # long-absent non-active core character
        }
        self.run_tool("init", init_doc)
        self.assertGreater(len((self.project / "tracking/character-status/Harper.md").read_bytes()), 12000)
        self.assertGreater(len((self.project / "tracking/character-status/Lena.md").read_bytes()), 8192)
        self.run_tool("check")

        # 2. Chapter 61 keeps growing Harper past the 16 KiB inline threshold; Chapter 62 draft checks bounded stdout and long-absent Lena retrieved from snapshot_files.
        ch61 = transaction(61)
        grown_shen = rich_snapshot("Harper", 70)
        ch61["delta"]["character_changes"] = [{"name": "Harper", "change": "Breaks into the deep chamber and learns new array-line clues"}]
        ch61["context"]["active_character_names"] = ["Harper", "Ethan"]
        ch61["character_snapshots"] = {"Harper": grown_shen}
        self.run_tool("commit", ch61)
        self.assertGreater(len((self.project / "tracking/character-status/Harper.md").read_bytes()), 20000)

        (self.project / "outline").mkdir(exist_ok=True)
        (self.project / "manuscript").mkdir(exist_ok=True)
        (self.project / "outline/chapter-062.md").write_text(
            "### Chapter 62: Relief at West Camp\n- Word target: 1000 words\n- Word metric: visible_words_v1\n",
            encoding="utf-8",
        )
        guide62, draft62_path = self.draft(62)
        self.assertIn("Harper", guide62.get("omitted_active_snapshots", []))
        self.assertNotIn("Harper", guide62["current_snapshots"])
        self.assertIn("Ethan", guide62["current_snapshots"])
        snapshot_files = guide62["snapshot_files"]
        self.assertEqual(set(snapshot_files), {"Harper", "Ethan", "Lena"})
        gu_from_disk = json.loads(Path(snapshot_files["Lena"]).read_text(encoding="utf-8"))
        self.assertEqual(gu_from_disk, init_doc["character_snapshots"]["Lena"])

        # Long-absent core character Lena changes this chapter but omits her snapshot: error points to current_snapshots / snapshot_files and writes nothing.
        draft62 = json.loads(draft62_path.read_text(encoding="utf-8"))
        draft62["delta"]["result"] = "Lena relieves Cold Crow Pass and cracks the demon-clan mole with Harper."
        draft62["delta"]["character_changes"] = [{"name": "Lena", "change": "Relieves Cold Crow Pass and delivers the southern secret letter"}]
        draft62["context"]["position"].update({"story_time": "Fourth night of snow", "scene": "West Camp at Cold Crow Pass"})
        draft62["context"]["active_character_names"] = ["Harper", "Ethan", "Lena"]
        missing_gu = self.run_tool("commit", draft62, expect=2)
        self.assertIn("snapshot_files", missing_gu.stderr)
        self.assertEqual(self.read_state()["last_committed_chapter"], 61)

        # Commit Chapter 62 through storyctl.js chapter commit; the work directory and snapshots/ are cleaned up automatically.
        (self.project / "manuscript/chapter-062-relief-west-camp.md").write_text(
            "# Chapter 62 Relief at West Camp\n"
            + "\n".join(
                f"Harper checks the armory ledger at West Camp while Lena corroborates the {i}th testimony about the Northern hidden agents and the missing scouts on the snow route."
                for i in range(1, 39)
            )
            + "\n",
            encoding="utf-8",
        )
        gu_from_disk["knowledge"].append("Lena new intel: the demon clans discovered the secret door of the West Camp armory")
        draft62["character_snapshots"] = {"Lena": gu_from_disk}
        draft62_path.write_text(json.dumps(draft62, ensure_ascii=False), encoding="utf-8")
        storyctl_commit = run_node(STORYCTL, "chapter", "commit", "--project", self.project, "--chapter", "62", "--input", draft62_path)
        self.assertEqual(storyctl_commit.returncode, 0, storyctl_commit.stdout + storyctl_commit.stderr)
        self.assertFalse((self.project / ".story/work/chapter-062").exists())
        self.assertEqual(len(self.read_state()["characters"]["Lena"]["knowledge"]), 29)

        # 3. Revise Chapter 61: prefill a full >20KB snapshot without losing any item; an accidental emptied list warns without blocking; finishing open_threads does not warn.
        _, rev61_path = self.draft(61)
        rev61 = json.loads(rev61_path.read_text(encoding="utf-8"))
        self.assertEqual(len(rev61["character_snapshots"]["Harper"]["abilities_resources"]), 70)
        rev61["character_snapshots"]["Harper"]["open_threads"] = []
        ok_clear_threads = self.run_tool("commit", rev61)
        self.assertNotIn("into an empty list", ok_clear_threads.stderr)

        rev61_wipe = json.loads(json.dumps(rev61, ensure_ascii=False))
        rev61_wipe["expected_state_revision"] = self.read_state()["state_revision"]
        rev61_wipe["character_snapshots"]["Harper"]["knowledge"] = []
        warned_wipe = self.run_tool("commit", rev61_wipe)
        self.assertIn(
            'WARNING: Character snapshot "Harper" emptied Known information (had 70 items) into an empty list',
            warned_wipe.stderr,
        )
        # Restore the full snapshot to keep later round-trip fidelity
        rev61["expected_state_revision"] = self.read_state()["state_revision"]
        rev61["character_snapshots"]["Harper"]["open_threads"] = grown_shen["open_threads"]
        self.run_tool("commit", rev61)
        self.assertEqual(self.read_state()["characters"]["Harper"], grown_shen)

        # 4. Retire Ethan, reactivate with a >10KB snapshot, and all three deployed script copies pass check.
        retire63 = transaction(63)
        retire63["delta"]["character_changes"] = [{"name": "Ethan", "change": "Ordered to secretly report in the capital, temporarily leaving the northern front"}]
        retire63["delta"]["retired_characters"] = ["Ethan"]
        retire63["context"]["active_character_names"] = ["Harper", "Lena"]
        self.run_tool("commit", retire63)
        self.assertFalse((self.project / "tracking/character-status/Ethan.md").exists())
        guide64, _ = self.draft(64)
        self.assertNotIn("Ethan", guide64["snapshot_files"])
        self.assertFalse((self.project / ".story/work/chapter-064/snapshots/Ethan.json").exists())

        reactivate64 = transaction(64)
        returned_zhongli = rich_snapshot("Ethan Returns to Capital", 36)
        reactivate64["delta"]["character_changes"] = [{"name": "Ethan", "change": "Returns to Cold Crow Pass with a secret decree from the Minister of War"}]
        reactivate64["context"]["active_character_names"] = ["Harper", "Lena", "Ethan"]
        reactivate64["character_snapshots"] = {"Ethan": returned_zhongli}
        self.run_tool("commit", reactivate64)
        self.assertGreater(len((self.project / "tracking/character-status/Ethan.md").read_bytes()), 11000)

        for copy_rel in (
            "skills/story-long-write/scripts/tracking_commit.js",
            "skills/story-import/scripts/tracking_commit.js",
            "skills/story-review/scripts/tracking_commit.js",
        ):
            checked = run_node(ROOT / copy_rel, "check", "--project", self.project)
            self.assertEqual(checked.returncode, 0, f"{copy_rel}: {checked.stderr}")

    def test_crlf_derived_views_and_idempotent_append_retry(self) -> None:
        self.init()
        tx = transaction(1, character=True)
        self.run_tool("commit", tx)
        # Simulate Windows CRLF line endings in derived views and delta file
        ctx_path = self.project / "tracking/context.md"
        ctx_crlf = ctx_path.read_text(encoding="utf-8").replace("\n", "\r\n")
        ctx_path.write_bytes(ctx_crlf.encode("utf-8"))
        self.run_tool("check")

        # Also simulate CRLF on an already-written chapter delta during append retry
        state_before_ch2 = (self.project / "tracking/_tracking-state.json").read_bytes()
        delta_path = self.project / "tracking/chapter-records/chapter-002.md"
        tx2 = transaction(2, character=True)
        self.run_tool("commit", tx2)
        delta_crlf = delta_path.read_text(encoding="utf-8").replace("\n", "\r\n")
        # Restore state to before chapter 2 while leaving CRLF delta for chapter 2 on disk
        (self.project / "tracking/_tracking-state.json").write_bytes(state_before_ch2)
        delta_path.write_bytes(delta_crlf.encode("utf-8"))
        tx2_retry = transaction(2, character=True)
        self.run_tool("commit", tx2_retry)
        self.run_tool("check")

    def test_draft_matches_unpadded_outline_and_writes_atomically(self) -> None:
        self.init()
        (self.project / "outline").mkdir(exist_ok=True)
        (self.project / "outline/chapter-001.md").write_text(
            "### Chapter 1: Night Rain Visitor\n- Word target: 2000 words\n",
            encoding="utf-8",
        )
        _, draft_path = self.draft(1)
        doc = json.loads(draft_path.read_text(encoding="utf-8"))
        self.assertEqual(doc["chapter_title"], "Night Rain Visitor")
        leftovers = list(draft_path.parent.glob("*.tmp"))
        self.assertEqual(leftovers, [], f"atomic draft write left temp files: {leftovers}")

    def test_delta_soft_warns_above_2kb_and_3584b_and_hard_rejects_above_64kb(self) -> None:
        self.init()
        # 1800B (<2048B) -> no delta size warning
        under_2k = transaction(1)
        under_2k["delta"]["result"] = "x" * 1500  # ~1350B + headers ~1600B < 2048B
        res_ok = self.run_tool("commit", under_2k, expect=0)
        self.assertFalse(any("chapter delta is" in w for w in json.loads(res_ok.stdout)["warnings"]))

        # ~2600B (2048B < size <= 3584B) -> warns target 2048B without hitting 3584B cap
        mid_2k = transaction(2)
        mid_2k["delta"]["result"] = "x" * 2800  # ~2400B + headers ~2650B
        res_mid = self.run_tool("commit", mid_2k, expect=0)
        mid_warnings = json.loads(res_mid.stdout)["warnings"]
        self.assertTrue(any("2048 bytes" in w and "soft cap 3584" in w for w in mid_warnings), mid_warnings)

        # >3584B -> warns recommended cap 3584B
        over_cap = transaction(3)
        over_cap["delta"]["result"] = "x" * 3600  # ~3600B + headers ~3850B > 3584B
        res = self.run_tool("commit", over_cap, expect=0)
        payload = json.loads(res.stdout)
        self.assertTrue(any("3584 bytes" in w for w in payload["warnings"]), payload["warnings"])
        self.assertIn("WARNING: chapter delta is", res.stderr)
        self.run_tool("check", extra=["--strict"])

        over_64k = transaction(4)
        over_64k["delta"]["result"] = "x" * 70000  # ~69000 bytes > 65536B
        before = self.read_state()
        rejected = self.run_tool("commit", over_64k, expect=2)
        self.assertIn("exceeds hard cap of 65536 bytes", rejected.stderr)
        self.assertEqual(self.read_state(), before)

    def test_check_emits_soft_stale_snapshot_warning_for_active_char_in_two_timeline_chapters(self) -> None:
        self.init()
        # Ch1: Harper & Lena both initialized with snapshots
        ch1 = transaction(1, character=True)
        ch1["delta"]["character_changes"].append({"name": "Lena", "change": "Takes over publicity directing coordination"})
        ch1["context"]["active_character_names"] = ["Harper", "Lena"]
        ch1["character_snapshots"]["Lena"] = snapshot(state="Initially joins the project")
        self.run_tool("commit", ch1)

        # Ch2: Lena appears in timeline E011 without snapshot update -> only 1 chapter, no stale warning yet
        ch2 = transaction(2)
        ch2["context"]["active_character_names"] = ["Harper", "Lena"]
        ch2["delta"]["timeline_events"] = [{
            "action": "upsert", "id": "E011", "story_time": "Morning of day two",
            "objective_fact": "Lena checks playback data", "reader_knowledge": "Lena watches the data in the control room",
            "reveal_status": "revealed", "reveal_chapter": 2, "characters": ["Lena"],
        }]
        self.run_tool("commit", ch2)
        chk2 = json.loads(self.run_tool("check", extra=["--strict"]).stdout)
        self.assertFalse(any("stale character snapshot" in w for w in chk2["warnings"]), chk2["warnings"])

        # Ch3: Lena appears in timeline E012 without snapshot update -> >=2 chapters -> soft stale warning (still exit 0 even --strict)
        ch3 = transaction(3)
        ch3["context"]["active_character_names"] = ["Harper", "Lena"]
        ch3["delta"]["timeline_events"] = [{
            "action": "upsert", "id": "E012", "story_time": "Afternoon of day three",
            "objective_fact": "Lena joins the senior review", "reader_knowledge": "Lena speaks at the meeting",
            "reveal_status": "revealed", "reveal_chapter": 3, "characters": ["Lena"],
        }]
        self.run_tool("commit", ch3)
        chk3_res = self.run_tool("check", extra=["--strict"], expect=0)
        chk3 = json.loads(chk3_res.stdout)
        self.assertTrue(
            any("stale character snapshot" in w and "Lena" in w for w in chk3["warnings"]),
            chk3["warnings"],
        )

        # Ch4: Updating Lena's snapshot clears the stale warning
        ch4 = transaction(4)
        ch4["context"]["active_character_names"] = ["Harper", "Lena"]
        ch4["delta"]["character_changes"] = [{"name": "Lena", "change": "Promoted to coordination lead"}]
        ch4["character_snapshots"] = {"Lena": snapshot(state="Coordinating the whole team's progress")}
        self.run_tool("commit", ch4)
        chk4 = json.loads(self.run_tool("check", extra=["--strict"]).stdout)
        self.assertFalse(any("stale character snapshot" in w for w in chk4["warnings"]), chk4["warnings"])

    def test_draft_and_revision_support_range_outline_files(self) -> None:
        self.init()
        (self.project / "outline").mkdir(exist_ok=True)
        (self.project / "manuscript").mkdir(exist_ok=True)
        (self.project / "outline/chapter-001-005.md").write_text(
            "### Chapter 1: Misty Night Visitor\n- Word target: 1000 words\n\n### Chapter 2: Rising Dark Tide\n- Word target: 1200 words\n",
            encoding="utf-8",
        )
        (self.project / "manuscript/chapter-001-misty-night-guest.md").write_text(
            "# Chapter 1 Misty Night Visitor\n" + " ".join(["word"] * 1000) + "\n", encoding="utf-8"
        )
        _, draft1_path = self.draft(1)
        draft1 = json.loads(draft1_path.read_text(encoding="utf-8"))
        self.assertEqual(draft1["chapter_title"], "Misty Night Visitor")
        draft1["delta"]["result"] = "Harper takes the mission on the misty night."
        draft1["context"]["position"].update({"story_time": "Misty night", "scene": "Guard post"})
        self.run_tool("commit", self.bind_wordcount(draft1, resolution="within_user_band"))
        # Mode=revision recount via wordcountRecordDrift works cleanly against range-outline file
        self.run_tool("commit", transaction(1, mode="revision"))
        self.run_tool("check", extra=["--strict"])

    def test_allow_gap_permits_intentional_out_of_order_append_while_default_guards_typos(self) -> None:
        self.init()
        self.run_tool("commit", transaction(1))
        # Default append rejects chapter 3 after chapter 1 (typo protection).
        blocked = self.run_tool("commit", transaction(3), expect=2)
        self.assertIn("append chapter must be 2, got 3", blocked.stderr)
        self.assertIn("--allow-gap", blocked.stderr)

        # With --allow-gap, draft & commit for chapter 3 succeed with a clear gap warning.
        draft3_guide, _ = self.draft(3, "--allow-gap")
        self.assertEqual(draft3_guide["mode"], "append")

        gap_commit = self.run_tool("commit", transaction(3), extra=["--allow-gap"], expect=0)
        gap_payload = json.loads(gap_commit.stdout)
        self.assertEqual(gap_payload["last_committed_chapter"], 3)
        self.assertTrue(any("Skipped-chapter commit" in w for w in gap_payload["warnings"]))

        # Intentional --allow-gap records skipped_chapters so both check and check --strict stay clean.
        state_after_gap = json.loads((self.project / "tracking/_tracking-state.json").read_text(encoding="utf-8"))
        self.assertEqual(state_after_gap.get("skipped_chapters"), [2])
        soft_check = json.loads(self.run_tool("check", expect=0).stdout)
        self.assertFalse(any(w["type"] == "missing_delta" and w["chapter"] == 2 for w in soft_check["drift_warnings"]))
        self.run_tool("check", extra=["--strict"], expect=0)

        # Backfilling skipped chapter 2 via --allow-gap clears skipped_chapters cleanly.
        backfill = self.run_tool("commit", transaction(2), extra=["--allow-gap"], expect=0)
        self.assertEqual(json.loads(backfill.stdout)["last_committed_chapter"], 3)
        state_after_backfill = json.loads((self.project / "tracking/_tracking-state.json").read_text(encoding="utf-8"))
        self.assertNotIn("skipped_chapters", state_after_backfill)
        self.run_tool("check", extra=["--strict"])

        # Deleting an unskipped committed delta still raises missing_delta drift and fails --strict.
        (self.project / "tracking" / "chapter-records" / "chapter-002.md").unlink()
        drift_check = json.loads(self.run_tool("check", expect=0).stdout)
        self.assertTrue(any(w["type"] == "missing_delta" and w["chapter"] == 2 for w in drift_check["drift_warnings"]))
        self.run_tool("check", extra=["--strict"], expect=2)

    def test_init_archives_all_legacy_unmanaged_tracking_files_without_overwriting(self) -> None:
        # NEW-BUG-01: legacy hand-written tracking/context.md, tracking/foreshadowing.md, tracking/character-status/*.md (even without character-status.md)
        # must be archived into tracking/_legacy-tracking-archive/ before init writes new managed views.
        tracking = self.project / "tracking"
        (tracking / "character-status").mkdir(parents=True)
        (tracking / "context.md").write_text("# Handwritten old context\nMust not be overwritten or lost\n", encoding="utf-8")
        (tracking / "foreshadowing.md").write_text("# Handwritten old foreshadowing\nOld foreshadowing clue\n", encoding="utf-8")
        (tracking / "character-status" / "OldLead.md").write_text("# Old lead handwritten card\n", encoding="utf-8")

        result = self.run_tool("init", initial_document())
        self.assertIn("_legacy-tracking-archive", result.stderr)
        archive = tracking / "_legacy-tracking-archive"
        self.assertEqual((archive / "context.md").read_text(encoding="utf-8"), "# Handwritten old context\nMust not be overwritten or lost\n")
        self.assertEqual((archive / "foreshadowing.md").read_text(encoding="utf-8"), "# Handwritten old foreshadowing\nOld foreshadowing clue\n")
        self.assertEqual((archive / "character-status" / "OldLead.md").read_text(encoding="utf-8"), "# Old lead handwritten card\n")
        self.assertNotIn("Must not be overwritten or lost", (tracking / "context.md").read_text(encoding="utf-8"))
        self.assertFalse((archive / ".tracking-commit.lock").exists())
        self.run_tool("check", extra=["--strict"])

    def test_wave7a_empty_managed_subdir_help_and_retired_guidance(self) -> None:
        # 1) Pre-created empty tracking/chapter-records/ must NOT trigger _legacy-tracking-archive/.
        tracking = self.project / "tracking"
        (tracking / "chapter-records").mkdir(parents=True)
        res = self.run_tool("init", initial_document())
        self.assertNotIn("_legacy-tracking-archive", res.stderr)
        self.assertFalse((tracking / "_legacy-tracking-archive").exists())

        # 2) --help shows per-subcommand usage and init --force gives clear draft-only error.
        help_res = run_node(TOOL, "--help")
        self.assertEqual(help_res.returncode, 0)
        self.assertIn("init   --project DIR --input FILE", help_res.stdout)
        self.assertIn("draft  --project DIR --chapter N", help_res.stdout)

        init_force = run_node(TOOL, "init", "--project", self.project, "--input", "x.json", "--force")
        self.assertEqual(init_force.returncode, 2)
        self.assertIn("only supported by draft", init_force.stderr)

        # 3) Undeclared dropped constraint keeps English prefix and appends draft guidance.
        tx1 = transaction(1)
        tx1["context"]["long_term_constraints"] = []
        drop_res = self.run_tool("commit", tx1, expect=2)
        self.assertIn("retired_context_items", drop_res.stderr)
        self.assertIn("draft", drop_res.stderr)

    def test_r091_init_aggregates_all_schema_errors_and_init_draft_template_works(self) -> None:
        # 1) Hand-written init JSON with multiple typos & missing fields reports ALL issues at once.
        bad_init = {
            "schema_version": 1,
            "book": "The Immortality Ledger in the Herb Shop",
            "context": {
                "position": {
                    "volume": "Volume 1",
                    "chapter": 0,
                    "story_time": "Third day of mid-autumn",
                },
                "extra_ctx_key": True,
            },
        }
        res = self.run_tool("init", bad_init, expect=2)
        for expected in [
            "init input contains unsupported fields: book",
            "missing required field book_title",
            "missing required field last_chapter",
            "context contains unsupported fields: extra_ctx_key",
            "context.position contains unsupported fields: chapter",
            "missing required field context.position.volume_start_chapter",
            "missing required field context.position.scene",
            "init-draft",
        ]:
            self.assertIn(expected, res.stderr)

        # 2) init --init-example prints a minimal valid template without --project/--input.
        ex = run_node(TOOL, "init", "--init-example")
        self.assertEqual(ex.returncode, 0, ex.stderr)
        ex_doc = json.loads(ex.stdout)
        self.assertEqual(ex_doc["schema_version"], 1)
        self.assertEqual(ex_doc["last_chapter"], 0)
        self.assertIn("volume_start_chapter", ex_doc["context"]["position"])

        # 3) init-draft --project --out prefills book_title from settings/genre-positioning.md and passes init cleanly.
        write_text(self.project / "settings/genre-positioning.md", "- **Book title**: The Immortality Ledger in the Herb Shop\n")
        out_path = self.project / ".story/work/init.json"
        draft_res = run_node(TOOL, "init-draft", "--project", self.project, "--out", out_path)
        self.assertEqual(draft_res.returncode, 0, draft_res.stderr)
        self.assertEqual(json.loads(draft_res.stdout)["template"]["book_title"], "The Immortality Ledger in the Herb Shop")
        self.assertTrue(out_path.is_file())

        init_res = run_node(TOOL, "init", "--project", self.project, "--input", out_path)
        self.assertEqual(init_res.returncode, 0, init_res.stderr)
        self.assertEqual(self.read_state()["book_title"], "The Immortality Ledger in the Herb Shop")

    def test_r092_check_strict_detects_body_sha256_drift_and_delta_compression_guidance(self) -> None:
        self.init()
        # 1) Legacy committed chapter without wordcount_records / body_sha256 -> 0 false-positive drift warnings.
        self.run_tool("commit", transaction(1))
        legacy_chk = json.loads(self.run_tool("check", extra=["--strict"], expect=0).stdout)
        self.assertEqual(legacy_chk["drift_warnings"], [])

        # 2) Draft append fill guidance includes multi-character compression priority hint.
        draft2_guide, _ = self.draft(2)
        self.assertIn("first retired supporting characters and settled foreshadowing", draft2_guide["fill"])

        # 3) Commit Ch2 with wordcount record (body_sha256); unmodified prose stays clean.
        body = self.write_chapter_contract(2, actual=1000, target=1000)
        tx2 = self.bind_wordcount(transaction(2), resolution="within_user_band")
        tx2["delta"]["result"] = "x" * 2800  # also trigger >2048B soft warning with compression guidance
        commit2 = self.run_tool("commit", tx2, expect=0)
        commit2_warnings = json.loads(commit2.stdout)["warnings"]
        self.assertTrue(any("first retired supporting characters and settled foreshadowing" in w for w in commit2_warnings), commit2_warnings)

        clean_chk = json.loads(self.run_tool("check", extra=["--strict"], expect=0).stdout)
        self.assertEqual(clean_chk["drift_warnings"], [])

        # 4) Edit Ch2 prose after commit -> check --strict reports explicit body_sha256_drift warning.
        body_path = self.project / "manuscript/chapter-002.md"
        body_path.write_bytes(body + b"patch edits")
        drift_res = self.run_tool("check", extra=["--strict"], expect=0)
        drift_payload = json.loads(drift_res.stdout)
        sha_drifts = [w for w in drift_payload["drift_warnings"] if w["type"] == "body_sha256_drift"]
        self.assertEqual(len(sha_drifts), 1, drift_payload)
        self.assertEqual(sha_drifts[0]["chapter"], 2)
        self.assertEqual(sha_drifts[0]["current_sha256"], hashlib.sha256(body_path.read_bytes()).hexdigest())
        self.assertIn("body_sha256", drift_res.stderr)

        # 5) Re-committing Ch2 in revision mode recounts body_sha256 and clears drift_warnings.
        self.run_tool("commit", transaction(2, mode="revision"), expect=0)
        cleared_chk = json.loads(self.run_tool("check", extra=["--strict"], expect=0).stdout)
        self.assertEqual(cleared_chk["drift_warnings"], [])


if __name__ == "__main__":
    unittest.main(verbosity=2)
