#!/usr/bin/env python3
"""Regression gate for the single-state long-analysis runtime (English-market layout)."""

from __future__ import annotations

import codecs
import csv
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import (
    LONG_ANALYZE_SCRIPTS as RUNTIME,
    NODE,
    REPO_ROOT as ROOT,
    SHORT_ANALYZE_SCRIPTS,
    load_py_module,
    make_short_meta,
    node_eval,
    read_json,
    read_text,
    require,
    run_node,
    run_python,
    write_files,
    write_json,
    write_text,
)

INDEX = RUNTIME / "build_chapter_index.js"
INSPECT = RUNTIME / "inspect_existing_assets.js"
MANAGE = RUNTIME / "manage_analysis_run.js"
LONG_VALIDATOR = RUNTIME / "validate_long_output.js"
CHART = RUNTIME / "render_relation_chart.py"
SHORT_MEASURE = SHORT_ANALYZE_SCRIPTS / "measure-short-metrics.js"
SHORT_VALIDATOR = SHORT_ANALYZE_SCRIPTS / "validate-short-output.js"
SCENE_TABLE_HEADER = (
    "| Scene (chapter/section) | Signal / anomaly | Misread or first reaction | Pressure / block | Reveal and second reaction |\n"
    "|---|---|---|---|---|\n"
)


def run(script: Path, *args: object, extra_env: dict[str, str] | None = None) -> subprocess.CompletedProcess[str]:
    if script.suffix == ".js":
        require(bool(shutil.which("node")), "node binary required to run long-analyze runtime scripts")
        return run_node(script, *args, env=extra_env)
    return run_python(script, *args, env=extra_env, no_bytecode=True)


def run_json(script: Path, *args: object, extra_env: dict[str, str] | None = None) -> dict:
    return json.loads(run(script, *args, extra_env=extra_env).stdout)


def rows(path: Path) -> list[dict[str, str]]:
    with path.open("r", encoding="utf-8-sig", newline="") as handle:
        return list(csv.DictReader(handle))


def build_index(root: Path, *extra: str) -> subprocess.CompletedProcess[str]:
    return run(INDEX, "--source", root / "source" / "original.txt", "--output", root / "chapter_index.csv",
               "--locator-path", "source/original.txt", *extra)


def test_index_contract() -> None:
    with tempfile.TemporaryDirectory(prefix="long-index-refactor-") as temporary:
        root = Path(temporary)
        source = root / "original.txt"
        output = root / "chapter_index.csv"
        source.write_text(
            "Prologue: Rainy Night\nOne line\u2028still the same physical line\n\n"
            "Chapter 0: Start\nZero chapter body\n\n"
            "Chapter 5: Midpoint\nMidpoint body\n\n"
            "Epilogue: Home\nEpilogue body.",
            encoding="utf-8",
        )
        first = run(INDEX, "--source", source, "--output", output, "--locator-path", "source/original.txt")
        require(first.returncode == 0, first.stdout or first.stderr)
        indexed = rows(output)
        require(len(indexed) == 4, "Prologue, Chapter 0, arbitrary numbered body and Epilogue must each be a chapter")
        require(indexed[0]["start_line"] == "1" and indexed[1]["start_line"] == "4", "line numbers must count LF only")
        require(all(item.get("chapter_sha256") for item in indexed), "index must include per-chapter hashes")
        before = output.read_bytes()
        second = run(INDEX, "--source", source, "--output", output, "--locator-path", "source/original.txt")
        require(second.returncode == 0 and output.read_bytes() == before, "re-indexing the same source must be idempotent")
        old_hashes = [item["chapter_sha256"] for item in indexed]
        source.write_text(source.read_text(encoding="utf-8") + "\n\nAfterword: Goodbye\nAfterword body", encoding="utf-8")
        refused = run(INDEX, "--source", source, "--output", output, "--locator-path", "source/original.txt")
        require(refused.returncode != 0, "a changed source must refuse to overwrite silently")
        rebuilt = run(INDEX, "--source", source, "--output", output, "--locator-path", "source/original.txt", "--rebuild")
        require(rebuilt.returncode == 0, rebuilt.stdout or rebuilt.stderr)
        require([item["chapter_sha256"] for item in rows(output)[:4]] == old_hashes, "appending a chapter must not invalidate old hashes")

        moved = root / "renamed-original.txt"
        moved.write_bytes(source.read_bytes())
        moved_refused = run(INDEX, "--source", moved, "--output", output, "--locator-path", "source/renamed-original.txt")
        require(moved_refused.returncode != 0, "a changed source path must require an explicit rebuild")
        moved_rebuilt = json.loads(run(INDEX, "--source", moved, "--output", output,
                                       "--locator-path", "source/renamed-original.txt", "--rebuild").stdout)
        require(moved_rebuilt["pending_chapters"] == [], "renaming only the source path must not mark the whole book changed")

        large = root / "large.txt"
        large_index = root / "large.csv"
        large.write_text("Chapter 101: Start\nBody.\nChapter 102: Continue\nBody.\n", encoding="utf-8")
        large_result = run(INDEX, "--source", large, "--output", large_index, "--locator-path", "source/large.txt")
        require(large_result.returncode == 0, large_result.stdout or large_result.stderr)
        require([item["source_chapter"] for item in rows(large_index)] == ["101", "102"], "Chapter 101 must parse correctly")


def test_index_existing_supported_forms() -> None:
    with tempfile.TemporaryDirectory(prefix="long-index-forms-") as temporary:
        root = Path(temporary)
        cases = {
            "toc": "Contents\nChapter 1 One\nChapter 2 Two\nChapter 3 Three\n\nNotes.\nNotes.\nChapter 1 One\nBody one.\nChapter 2 Two\nBody two.\nChapter 3 Three\nBody three.\n",
            "volumes": "Volume 1 Chapter 1 Start\nBody.\nVolume 1 Chapter 2 Middle\nBody.\nVolume 2 Chapter 1 Turn\nBody.\nVolume 2 Chapter 2 End\nBody.\n",
            "empty": "Chapter 1 Start\nBody.\nChapter 2 Empty\n",
            "numbered_prose": "Chapter 1 Start\n1. This is a prose list\nBody.\nChapter 2 End\n2. This is still a prose list\nBody.\n",
        }
        indexed = {}
        for name, text in cases.items():
            source = root / f"{name}.txt"
            output = root / f"{name}.csv"
            source.write_text(text, encoding="utf-8")
            result = run(INDEX, "--source", source, "--output", output, "--locator-path", f"source/{name}.txt")
            require(result.returncode == 0, result.stdout or result.stderr)
            indexed[name] = rows(output)
        require(len(indexed["toc"]) == 3, "duplicated leading table of contents must be stripped")
        require([item["source_chapter"] for item in indexed["volumes"]] == ["1", "2", "1", "2"], "local chapter numbers across volumes must be kept")
        require(indexed["empty"][-1]["status"] == "empty", "empty chapters must be explicitly kept")
        require(len(indexed["numbered_prose"]) == 2, "numbered prose must not override explicit chapter headings")

        long_source = root / "long.txt"
        long_index = root / "long.csv"
        long_source.write_text("Chapter 1 Long\n" + ("word " * 13000) + "\nChapter 2 Short\nBody.\n", encoding="utf-8")
        require(run(INDEX, "--source", long_source, "--output", long_index, "--locator-path", "source/long.txt").returncode == 0, "long chapter index failed")
        project = root / "long-project"
        project.mkdir()
        shutil.copy2(long_index, project / "chapter_index.csv")
        long_plan = json.loads(run(MANAGE, "plan", "--root", project).stdout)
        require(long_plan["batches"][0]["chapter_range"] == [1, 1], "a chapter over the word cap must occupy a batch alone")


def write_source_and_index(root: Path, count: int, body_words: dict[int, int] | None = None) -> Path:
    root.mkdir(parents=True, exist_ok=True)
    source = root / "source" / "original.txt"
    source.parent.mkdir(parents=True, exist_ok=True)
    body = {}
    for chapter in range(1, count + 1):
        words = (body_words or {}).get(chapter, 0)
        body[chapter] = ("word " * words).strip() or f"Body {chapter}."
    source.write_text("\n".join(f"Chapter {chapter} Title{chapter}\n{body[chapter]}" for chapter in range(1, count + 1)), encoding="utf-8")
    result = build_index(root)
    require(result.returncode == 0, result.stdout or result.stderr)
    return source


def plot_points(chapter: int, count: int, *, tone: str, theme: str) -> str:
    points = []
    for number in range(1, count + 1):
        points.append(
            f"P{number} **Beat{number}**: Type: Action | Ethan takes step {number} in chapter {chapter}. | Characters: Ethan, Lena | Location: old town | Objects: none | Time: night\n\n"
            f"Theme tags: {theme} | Tone: {tone}"
        )
    return "\n\n---\n\n".join(points)


def compact_output(start: int, end: int, *, tone: str = "Tense", theme: str = "Suspense",
                   points: int | dict[int, int] = 10) -> str:
    blocks = []
    for chapter in range(start, end + 1):
        count = points.get(chapter, 10) if isinstance(points, dict) else points
        blocks.append(
            f"""<!-- CHAPTER_START:{chapter} -->
## Chapter {chapter} Title{chapter}

**Summary**: Ethan completes one checkable step in the chapter.
**Cause and effect**: Goal: uncover the ledger | Obstacle: the clerk hides it | Action: Ethan searches the archive | Result: the archive opens | Gain/loss: Ethan gains a clue.
**Key action**: Ethan opens the archive.
**Outcome**: The situation changes from blocked to a new lead.
**Characters involved**: Ethan, Lena
**Information changes**: The reader confirms the archive exists; Lena does not know the cost.
**State changes**: Ethan gains a lead; Lena takes the risk.
**Three-axis pacing**: Event strong | Emotion tense | Length normal.
**Chapter-end hook**: The cost appears next chapter.
**Evidence**: source anchor body {chapter}.
**Plot points**:

{plot_points(chapter, count, tone=tone, theme=theme)}
<!-- CHAPTER_END:{chapter} -->"""
        )
    return "\n\n".join(blocks) + """

<!-- BATCH_OBSERVATIONS_START -->
## Cross-Chapter Observations
- Causality continues; the next batch checks the cost.
<!-- BATCH_OBSERVATIONS_END -->
"""


def reuse_output(start: int, end: int) -> str:
    return f"""<!-- REUSED_CHAPTERS:{start}-{end} -->

<!-- BATCH_OBSERVATIONS_START -->
## Cross-Chapter Observations
- Normalized from existing results only; no source text read.
<!-- BATCH_OBSERVATIONS_END -->
"""


def protected_snapshot(root: Path) -> dict[str, bytes]:
    result = {}
    for name in ("chapters", "plot", "characters", "settings", "source"):
        directory = root / name
        if directory.is_dir():
            for path in directory.rglob("*"):
                if path.is_file():
                    result[path.relative_to(root).as_posix()] = path.read_bytes()
    for name in ("style.md", "breakdown-report.md"):
        path = root / name
        if path.is_file():
            result[name] = path.read_bytes()
    return result


def make_complete_legacy(root: Path, count: int = 4, final: str = "completed") -> None:
    root.mkdir(parents=True, exist_ok=True)
    (root / "_progress.md").write_text(f"# Progress\n- schema_version: 2\n- Total chapters: {count}\n- Final status: {final}\n", encoding="utf-8")
    for chapter in range(1, count + 1):
        write_text(root / "chapters" / f"chapter-{chapter:03d}-summary.md", f"## Chapter {chapter}\n\n**Summary**: Old summary {chapter}.\n")
    for rel in ("breakdown-report.md", "plot/storylines.md", "plot/emotion-modules.md", "plot/pacing.md", "style.md"):
        write_text(root / rel, "Valid content.\n")
    write_text(root / "characters" / "Ethan.md", "# Ethan\nProtagonist.\n")
    write_text(root / "characters" / "relationships.md", "| Source → Target | State after change |\n|---|---|\n| Ethan → Lena | Trust |\n")
    write_text(root / "settings" / "world" / "background.md", "# Background\nCity.\n")
    write_text(root / "plot" / "README.md", "# Plot\n")
    write_text(root / "plot" / "Sealed Ledger.md", "# Unit\n\n| Item | Content |\n|---|---|\n| Summary | Ledger |\n")


def test_inspection_legacy_and_partial() -> None:
    with tempfile.TemporaryDirectory(prefix="long-inspect-refactor-") as temporary:
        root = Path(temporary)
        complete = root / "complete"
        make_complete_legacy(complete)
        before = (complete / "_progress.md").read_bytes()
        checked = run(INSPECT, "--root", complete)
        payload = json.loads(checked.stdout)
        require(checked.returncode == 0 and payload["recommended_path"] == "direct_use", "schema 2 complete legacy project must be direct_use")
        require((complete / "_progress.md").read_bytes() == before, "inspector must be read-only and leave schema untouched")

        schema1_text = (complete / "_progress.md").read_text(encoding="utf-8").replace("schema_version: 2", "schema_version: 1")
        (complete / "_progress.md").write_text(schema1_text, encoding="utf-8")
        schema1_plan = json.loads(run(MANAGE, "plan", "--root", complete, "--intent", "enhance").stdout)
        schema1_model = root / "schema1-reuse.md"
        for batch in schema1_plan["batches"]:
            start, end = batch["chapter_range"]
            schema1_model.write_text(reuse_output(start, end), encoding="utf-8")
            require(run(MANAGE, "commit", "--root", complete, "--input", schema1_model,
                        "--batch-id", batch["batch_id"]).returncode == 0, "schema 1 legacy enhancement commit failed")
        require("schema_version: 1" in (complete / "_progress.md").read_text(encoding="utf-8"),
                "existing-results commit must not upgrade old schema")
        require(json.loads(run(INSPECT, "--root", complete).stdout)["recommended_path"] == "direct_use",
                "schema 1 complete legacy project must still be direct_use after enhancement")
        require(json.loads(run(MANAGE, "plan", "--root", complete, "--intent", "enhance").stdout)["batches"] == [],
                "schema 1 complete legacy project must not re-dispatch batches")

        (complete / "_progress.md").write_text("# Progress\n- schema_version: 2\n- Total chapters: 4\n- Final status: completed_with_errors\n", encoding="utf-8")
        (complete / "chapters" / "chapter-002-summary.md").unlink()
        payload = json.loads(run(INSPECT, "--root", complete).stdout)
        require(payload["missing_semantic_chapters"] == [2], "missing semantic chapters must be reported precisely")
        require(payload["recommended_path"] == "continue_partial", "partial legacy project must continue missing chapters only")

        golden = root / "golden"
        golden.mkdir()
        write_text(golden / "_progress.md", "# Progress\n- schema_version: 2\n- Total chapters: 6\n- Final status: paused_after_stage1\n")
        for chapter in range(1, 4):
            write_text(golden / "chapters" / f"chapter-{chapter:03d}-breakdown.md", "Opening chapter facts")
        payload = json.loads(run(INSPECT, "--root", golden).stdout)
        require(payload["missing_semantic_chapters"] == [4, 5, 6], "opening three chapters count as semantic coverage; missing starts at 4")


def test_plan_commit_repair_and_state_preservation() -> None:
    with tempfile.TemporaryDirectory(prefix="long-manage-refactor-") as temporary:
        root = Path(temporary) / "book"
        write_source_and_index(root, 2)
        progress = root / "_progress.md"
        prefix = codecs.BOM_UTF8 + "# Old progress\r\n- schema_version: 7\r\n- Author note: keep me\r\n".encode("utf-8")
        progress.write_bytes(prefix)
        planned = run(MANAGE, "plan", "--root", root)
        plan = json.loads(planned.stdout)
        require(planned.returncode == 0 and [b["batch_id"] for b in plan["batches"]] == ["RAW-1-2"], planned.stdout)
        require(plan["read_counts"]["raw_chapters"] == 2 and not plan["state_written"], "plan must be read-only and report source reads")
        require(progress.read_bytes() == prefix, "plan must not write progress")

        model = root / "model.md"
        model.write_text(compact_output(1, 2, tone="WeirdTone", theme="WeirdTheme"), encoding="utf-8")
        committed = run(MANAGE, "commit", "--root", root, "--input", model,
                        "--batch-id", "RAW-1-2", "--range-sha256", plan["batches"][0]["range_sha256"])
        require(committed.returncode == 0, committed.stdout or committed.stderr)
        require(progress.read_bytes().startswith(prefix), "BOM, newlines, and schema outside the managed state must be preserved byte for byte")
        summary = (root / "chapters" / "chapter-001-summary.md").read_text(encoding="utf-8")
        require("Theme tags: Other | Tone: Other" in summary, "unknown theme and tone must map to Other")
        require("P1 **Beat1**: Type: Action | " in summary and "P10 **Beat10**" in summary and "Location: old town" in summary,
                "plot points must be projected individually, enum-mapped, and keep location fields")
        require("**Involved**: Ethan, Lena" in summary, "chapter-level cast must remain compatible with legacy consumers")
        after_commit = progress.read_bytes()
        require(json.loads(run(MANAGE, "plan", "--root", root).stdout)["batches"] == [], "a successful batch must not be re-planned")
        require(progress.read_bytes() == after_commit, "re-running plan must stay read-only")
        repeated = run(MANAGE, "commit", "--root", root, "--input", model,
                       "--batch-id", "RAW-1-2", "--range-sha256", plan["batches"][0]["range_sha256"])
        require(repeated.returncode == 0 and progress.read_bytes() == after_commit, "committing the same batch again must be idempotent")

        source = root / "source" / "original.txt"
        source.write_text(source.read_text(encoding="utf-8").replace("Body 2.", "Body 2 changed."), encoding="utf-8")
        refused = build_index(root)
        require(refused.returncode != 0, "a local source change must be refused first")
        rebuilt = build_index(root, "--rebuild")
        require(json.loads(rebuilt.stdout)["pending_chapters"] == [2], "a local change must mark only affected chapters")
        stale_repair = run(MANAGE, "repair-progress", "--root", root, "--batch-id", "RAW-1-2")
        require(stale_repair.returncode != 0 and json.loads(stale_repair.stdout)["errors"][0]["error"] == "range_hash_mismatch",
                "old input cache must not repair progress for changed source")
        changed_plan = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        require([batch["batch_id"] for batch in changed_plan["batches"]] == ["RAW-1-2"], "source change must invalidate the whole batch cache")
        summary_before = (root / "chapters" / "chapter-002-summary.md").read_bytes()
        recommitted = json.loads(run(MANAGE, "commit", "--root", root, "--input", model, "--batch-id", "RAW-1-2",
                                     "--range-sha256", changed_plan["batches"][0]["range_sha256"]).stdout)
        require(recommitted["kept_existing_summary_chapters"] == [1, 2]
                and (root / "chapters" / "chapter-002-summary.md").read_bytes() == summary_before,
                "existing summaries are never overwritten and are listed in the commit result")
        (root / "chapters" / "chapter-002-summary.md").unlink()
        refresh_plan = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        require(refresh_plan["batches"] == [] and refresh_plan["recoverable_caches"][0]["missing_summary_chapters"] == [2],
                "a deleted summary must be restored from the current batch cache without rereading source")
        require(run(MANAGE, "repair-progress", "--root", root).returncode == 0
                and (root / "chapters" / "chapter-002-summary.md").read_bytes() != summary_before,
                "the restored summary must come from the changed source")

        interrupted = Path(temporary) / "interrupted"
        write_source_and_index(interrupted, 2)
        write_text(interrupted / "_progress.md", "# Old progress\n- schema_version: 2\n")
        failed_plan = json.loads(run(MANAGE, "plan", "--root", interrupted).stdout)
        failed_model = interrupted / "model.md"
        failed_model.write_text(compact_output(1, 2, tone="Tense", theme="Suspense"), encoding="utf-8")
        before_failure = (interrupted / "_progress.md").read_bytes()
        failed = run(MANAGE, "commit", "--root", interrupted, "--input", failed_model,
                     "--batch-id", "RAW-1-2", "--range-sha256", failed_plan["batches"][0]["range_sha256"],
                     extra_env={"STORY_ANALYZE_FAIL_AFTER_CACHE": "1"})
        require(failed.returncode != 0 and (interrupted / "_analysis_cache" / "batch-RAW-1-2.md").is_file(), "failure point must leave a complete cache")
        require((interrupted / "_progress.md").read_bytes() == before_failure, "cache-stage failure must not mark success early")
        repaired = run(MANAGE, "repair-progress", "--root", interrupted)
        require(repaired.returncode == 0 and all((interrupted / "chapters" / f"chapter-{n:03d}-summary.md").is_file() for n in (1, 2)), repaired.stdout)
        edited = interrupted / "chapters" / "chapter-001-summary.md"
        edited.write_text("User edit", encoding="utf-8")
        repaired_again = run(MANAGE, "repair-progress", "--root", interrupted)
        require(repaired_again.returncode == 0 and edited.read_text(encoding="utf-8") == "User edit", "repair only fills gaps and never overwrites user summaries")

        fresh = Path(temporary) / "fresh"
        write_source_and_index(fresh, 1)
        fresh_plan = json.loads(run(MANAGE, "plan", "--root", fresh).stdout)
        fresh_model = fresh / "model.md"
        fresh_model.write_text(compact_output(1, 1), encoding="utf-8")
        require(run(MANAGE, "commit", "--root", fresh, "--input", fresh_model,
                    "--batch-id", "RAW-1-1", "--range-sha256", fresh_plan["batches"][0]["range_sha256"]).returncode == 0,
                "fresh commit failed")
        require("schema_version: 2" in (fresh / "_progress.md").read_text(encoding="utf-8"), "new progress must write current schema")

        broken = Path(temporary) / "double-state"
        broken.mkdir()
        (broken / "_progress.md").write_text(
            "<!-- story-long-analyze:runtime-state:start -->\n"
            "<!-- story-long-analyze:runtime-state:end -->\n"
            "<!-- story-long-analyze:runtime-state:start -->\n"
            "<!-- story-long-analyze:runtime-state:end -->\n",
            encoding="utf-8",
        )
        rejected = run(MANAGE, "plan", "--root", broken, "--expected-chapters", "1")
        require(rejected.returncode != 0 and json.loads(rejected.stdout)["error"] == "progress_state_block_invalid",
                "duplicate managed state blocks must stop explicitly")

        partial = Path(temporary) / "partial-write"
        write_source_and_index(partial, 3)
        partial_plan = json.loads(run(MANAGE, "plan", "--root", partial).stdout)
        partial_model = partial / "model.md"
        partial_model.write_text(compact_output(1, 3), encoding="utf-8")
        failed_partial = run(
            MANAGE, "commit", "--root", partial, "--input", partial_model,
            "--batch-id", "RAW-1-3", "--range-sha256", partial_plan["batches"][0]["range_sha256"],
            extra_env={"STORY_ANALYZE_FAIL_AFTER_SUMMARIES": "1"},
        )
        require(failed_partial.returncode != 0 and (partial / "chapters" / "chapter-001-summary.md").is_file()
                and not (partial / "chapters" / "chapter-002-summary.md").exists(), "injected partial summary failure must work")
        recovery_plan = json.loads(run(MANAGE, "plan", "--root", partial).stdout)
        require(recovery_plan["batches"] == [] and recovery_plan["recoverable_caches"][0]["missing_summary_chapters"] == [2, 3],
                "plan must recover from complete cache without calling the model again")
        require(run(MANAGE, "repair-progress", "--root", partial).returncode == 0, "partial summary repair failed")


def test_split_survives_replanning() -> None:
    with tempfile.TemporaryDirectory(prefix="long-split-refactor-") as temporary:
        root = Path(temporary)
        write_source_and_index(root, 5)
        first = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        require(first["batches"][0]["batch_id"] == "RAW-1-3", "exactly 3 chapters must form a valid batch")
        split = run(MANAGE, "split", "--root", root, "--batch-id", "RAW-1-3", "--at", 1)
        require(split.returncode == 0 and json.loads(split.stdout)["children"] == ["RAW-1-1", "RAW-2-3"], split.stdout)
        second = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        ids = [batch["batch_id"] for batch in second["batches"]]
        require("RAW-1-1" in ids and "RAW-2-3" in ids and "RAW-1-3" not in ids, "split must be adjacent and replanning must not merge back")


def test_legacy_complete_pipeline_and_repairs() -> None:
    with tempfile.TemporaryDirectory(prefix="long-legacy-sample-") as temporary:
        area = Path(temporary)
        source_demo = area / "legacy_complete"
        make_complete_legacy(source_demo)
        complete = area / "complete-copy"
        shutil.copytree(source_demo, complete)
        before = protected_snapshot(complete)
        progress_before = (complete / "_progress.md").read_text(encoding="utf-8-sig")
        inspected = json.loads(run(INSPECT, "--root", complete).stdout)
        require(inspected["recommended_path"] == "direct_use", "legacy complete project must be direct_use")
        require(not (complete / "chapter_index.csv").exists(), "direct use must not build a new index")
        prepared = run(MANAGE, "mark-stage", "--root", complete, "--stage", "stage5", "--prepare")
        require(prepared.returncode == 0, prepared.stdout or prepared.stderr)
        require((complete / "_analysis_cache" / "legacy" / "breakdown-report.md").read_bytes() == before["breakdown-report.md"],
                "the old report must be backed up byte-for-byte before a new one is generated")
        (complete / "breakdown-report.md").write_text("Another rebuilt report", encoding="utf-8")
        second_prepared = json.loads(run(MANAGE, "mark-stage", "--root", complete, "--stage", "stage5", "--prepare").stdout)
        second_backup = complete / second_prepared["legacy_report_backup"]
        require(second_backup.name != "breakdown-report.md" and second_backup.read_text(encoding="utf-8") == "Another rebuilt report",
                "a different report version must save a hashed history backup")
        (complete / "breakdown-report.md").write_bytes(before["breakdown-report.md"])
        enhanced = json.loads(run(MANAGE, "plan", "--root", complete, "--intent", "enhance").stdout)
        require(enhanced["read_counts"]["raw_chapters"] == 0, "enhancing legacy output must read zero source chapters")
        reuse_file = area / "reuse.md"
        for batch in enhanced["batches"]:
            start, end = batch["chapter_range"]
            reuse_file.write_text(reuse_output(start, end), encoding="utf-8")
            committed = run(MANAGE, "commit", "--root", complete, "--input", reuse_file, "--batch-id", batch["batch_id"])
            require(committed.returncode == 0, committed.stdout or committed.stderr)
        require(protected_snapshot(complete) == before, "enhancement may only add caches and edit the managed progress block")
        progress_after = (complete / "_progress.md").read_text(encoding="utf-8-sig")
        require("schema_version: 2" in progress_before and "schema_version: 2" in progress_after, "old schema value must not change")
        require(progress_after.count("Final status") == progress_before.count("Final status"),
                "enhancing a legacy project must not add a second Final status line")
        require(json.loads(run(INSPECT, "--root", complete).stdout)["recommended_path"] == "direct_use", "enhanced legacy project must still be direct_use")
        require(json.loads(run(MANAGE, "plan", "--root", complete, "--intent", "enhance").stdout)["batches"] == [],
                "already committed enhancement batches must not run again")

        style_missing = area / "style-missing"
        shutil.copytree(source_demo, style_missing)
        (style_missing / "style.md").unlink()
        style_report = json.loads(run(INSPECT, "--root", style_missing).stdout)
        require(style_report["stage_repairs"] == ["stage6_style"], "missing style only must route to Stage 6")

        aggregate_missing = area / "aggregate-missing"
        shutil.copytree(source_demo, aggregate_missing)
        (aggregate_missing / "plot" / "emotion-modules.md").unlink()
        (aggregate_missing / "plot" / "pacing.md").unlink()
        aggregate_report = json.loads(run(INSPECT, "--root", aggregate_missing).stdout)
        require(aggregate_report["stage_repairs"] == ["stage3_emotion", "stage3_rhythm"], "missing emotion/pacing must route to Stage 3 separately")
        require(json.loads(run(MANAGE, "plan", "--root", aggregate_missing).stdout)["batches"] == [], "aggregate repair must create no Stage 2 source batches")


def test_golden_pause_and_mixed_sources() -> None:
    with tempfile.TemporaryDirectory(prefix="long-golden-mixed-") as temporary:
        area = Path(temporary)
        root = area / "golden"
        write_source_and_index(root, 8)
        for chapter in range(1, 9):
            write_text(root / "chapters" / f"chapter-{chapter:03d}-summary.md", f"## Chapter {chapter}\n\n**Summary**: Old {chapter}.\n")
        for chapter in range(1, 4):
            write_text(root / "chapters" / f"chapter-{chapter:03d}-breakdown.md", "Opening chapter facts")
        write_text(root / "_progress.md", "# Progress\n- schema_version: 2\n- Total chapters: 8\n- Final status: paused_after_stage1\n")
        for chapter in range(1, 9):
            (root / "chapters" / f"chapter-{chapter:03d}-summary.md").unlink()
        report = json.loads(run(INSPECT, "--root", root).stdout)
        require(report["missing_semantic_chapters"] == [4, 5, 6, 7, 8], "paused opening three must miss chapters 4-8")
        plan = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        require(plan["read_counts"]["raw_chapters"] == 5, "opening three chapters must not be reread; only 4-8 are read")
        require(any(batch["batch_id"] == "REUSE-1-3" for batch in plan["batches"]), "opening three chapters must be used to fill projections")

        mixed = area / "mixed"
        write_source_and_index(mixed, 6)
        write_files(mixed, {
            "plot/emotion-modules.md": "Valid.\n",
            "plot/pacing.md": "Valid.\n",
            "plot/storylines.md": "Valid.\n",
            "breakdown-report.md": "Valid.\n",
            "style.md": "Valid.\n",
        })
        for chapter in (2, 5):
            write_text(mixed / "chapters" / f"chapter-{chapter:03d}-summary.md", f"## Chapter {chapter}\n\n**Summary**: Old {chapter}.\n")
        for chapter in (1, 3, 4, 6):
            write_text(mixed / "chapters" / f"chapter-{chapter:03d}-summary.md", f"## Chapter {chapter}\n\n**Summary**: Old {chapter}.\n")
        write_text(mixed / "_progress.md", "# Progress\n- schema_version: 2\n- Total chapters: 6\n- Final status: completed_with_errors\n")
        for chapter in (2, 5):
            (mixed / "chapters" / f"chapter-{chapter:03d}-summary.md").unlink()
        missing_report = json.loads(run(INSPECT, "--root", mixed).stdout)
        require(missing_report["missing_semantic_chapters"] == [2, 5], "missing chapters must be exactly 2 and 5")
        missing_plan = json.loads(run(MANAGE, "plan", "--root", mixed).stdout)
        require(missing_plan["read_counts"]["raw_chapters"] == 2, "completed chapters must read zero source")
        require([batch["batch_id"] for batch in missing_plan["batches"]] == ["RAW-2-2", "RAW-5-5"], "only missing chapters 2 and 5 are planned")
        for batch in missing_plan["batches"]:
            start, end = batch["chapter_range"]
            model = area / f"raw-{start}.md"
            model.write_text(compact_output(start, end), encoding="utf-8")
            committed = run(MANAGE, "commit", "--root", mixed, "--input", model,
                            "--batch-id", batch["batch_id"], "--range-sha256", batch["range_sha256"])
            require(committed.returncode == 0, committed.stdout or committed.stderr)
        mixed_report = json.loads(run(INSPECT, "--root", mixed).stdout)
        require(mixed_report["mixed_sources"] and mixed_report["recommended_path"] == "direct_use", "mixed new/old sources must be usable and report sources")
        sources = mixed_report["chapter_sources"]["preferred_by_chapter"]
        require(sources["2"] == "three_script_projection" and sources["5"] == "three_script_projection" and sources["3"] == "upstream_summary",
                "source map must distinguish new projections from old summaries")


def test_audit_recovery_regressions() -> None:
    with tempfile.TemporaryDirectory(prefix="long-audit-recovery-") as temporary:
        area = Path(temporary)
        root = area / "truncated-cache"
        write_source_and_index(root, 2)
        first_plan = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        model = area / "model.md"
        model.write_text(compact_output(1, 2), encoding="utf-8")
        committed = run(MANAGE, "commit", "--root", root, "--input", model,
                        "--batch-id", "RAW-1-2", "--range-sha256", first_plan["batches"][0]["range_sha256"])
        require(committed.returncode == 0, committed.stdout or committed.stderr)
        cache = root / "_analysis_cache" / "batch-RAW-1-2.md"
        data = cache.read_bytes()
        cache.write_bytes(data[:len(data) // 2])
        retry = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        require([batch["batch_id"] for batch in retry["batches"]] == ["RAW-1-2"],
                "truncated cache must redo the batch; existing summaries must not mask failure")
        repaired = run(MANAGE, "commit", "--root", root, "--input", model,
                       "--batch-id", "RAW-1-2", "--range-sha256", retry["batches"][0]["range_sha256"])
        require(repaired.returncode == 0, repaired.stdout or repaired.stderr)

        state_only = area / "state-lost"
        shutil.copytree(root, state_only)
        progress_text = (state_only / "_progress.md").read_text(encoding="utf-8-sig")
        progress_text = re.sub(
            r"(?s)<!-- story-long-analyze:runtime-state:start -->.*?"
            r"<!-- story-long-analyze:runtime-state:end -->\n?",
            "",
            progress_text,
        )
        (state_only / "_progress.md").write_text(progress_text, encoding="utf-8")
        state_plan = json.loads(run(MANAGE, "plan", "--root", state_only).stdout)
        require(state_plan["batches"] == [] and state_plan["recoverable_caches"][0]["state_repair_required"],
                "complete cache with a lost state row must take state repair, not re-call the model")
        restored = run(MANAGE, "repair-progress", "--root", state_only)
        require(restored.returncode == 0
                and "| RAW-1-2 | 1-2 | raw-original |" in (state_only / "_progress.md").read_text(encoding="utf-8-sig"),
                "repair-progress must rebuild the single state table from complete cache")

        truncated_split = area / "truncated-split"
        write_source_and_index(truncated_split, 5)
        split_plan = json.loads(run(MANAGE, "plan", "--root", truncated_split).stdout)
        model.write_text(compact_output(1, 3), encoding="utf-8")
        require(run(MANAGE, "commit", "--root", truncated_split, "--input", model, "--batch-id", "RAW-1-3",
                    "--range-sha256", split_plan["batches"][0]["range_sha256"]).returncode == 0, "split sample commit failed")
        split_cache = truncated_split / "_analysis_cache" / "batch-RAW-1-3.md"
        split_cache.write_bytes(split_cache.read_bytes()[:200])
        require(run(MANAGE, "split", "--root", truncated_split, "--batch-id", "RAW-1-3", "--at", "1").returncode == 0, "split failed")
        after_split = json.loads(run(MANAGE, "plan", "--root", truncated_split).stdout)
        require([b["batch_id"] for b in after_split["batches"]][:2] == ["RAW-1-1", "RAW-2-3"],
                "invalid batch children must be planned after split even if summaries exist")
        for batch in after_split["batches"]:
            start, end = batch["chapter_range"]
            model.write_text(compact_output(start, end), encoding="utf-8")
            require(run(MANAGE, "commit", "--root", truncated_split, "--input", model, "--batch-id", batch["batch_id"],
                        "--range-sha256", batch["range_sha256"]).returncode == 0, "child commit failed")
        require(json.loads(run(MANAGE, "plan", "--root", truncated_split).stdout)["batches"] == []
                and run(MANAGE, "repair-progress", "--root", truncated_split).returncode == 0,
                "after children finish, no more batches are planned and superseded cache must not break repair-progress")

        oversized = area / "oversized"
        write_source_and_index(oversized, 4)
        oversized_model = area / "oversized.md"
        oversized_model.write_text(compact_output(1, 4), encoding="utf-8")
        index_rows = rows(oversized / "chapter_index.csv")
        payload = "range-v1\n" + "".join(f"{row['chapter']}:{row['chapter_sha256']}\n" for row in index_rows)
        range_hash = hashlib.sha256(payload.encode("ascii")).hexdigest()
        refused = run(MANAGE, "commit", "--root", oversized, "--input", oversized_model,
                      "--batch-id", "RAW-1-4", "--range-sha256", range_hash)
        require(refused.returncode != 0 and json.loads(refused.stdout)["error"] == "batch_too_large",
                "commit entry must reject a manual batch over 3 chapters")

        sparse = area / "sparse"
        write_source_and_index(sparse, 1, body_words={1: 2400})
        sparse_plan = json.loads(run(MANAGE, "plan", "--root", sparse).stdout)
        sparse_model = area / "sparse.md"
        sparse_model.write_text(compact_output(1, 1, points=1), encoding="utf-8")
        sparse_commit = run(MANAGE, "commit", "--root", sparse, "--input", sparse_model, "--batch-id", "RAW-1-1",
                            "--range-sha256", sparse_plan["batches"][0]["range_sha256"])
        require(sparse_commit.returncode != 0 and json.loads(sparse_commit.stdout)["error"] == "plot_point_count"
                and not (sparse / "chapters" / "chapter-001-summary.md").exists(),
                "a normal-length raw chapter with fewer than the floor of plot points must be rejected without writing")


def test_audit_stage_and_mapping_regressions() -> None:
    with tempfile.TemporaryDirectory(prefix="long-audit-stage-") as temporary:
        area = Path(temporary)
        root = area / "stage-gaps"
        write_source_and_index(root, 2)
        planned = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        model = area / "stage-model.md"
        model.write_text(compact_output(1, 2), encoding="utf-8")
        require(run(MANAGE, "commit", "--root", root, "--input", model,
                    "--batch-id", "RAW-1-2", "--range-sha256", planned["batches"][0]["range_sha256"]).returncode == 0,
                "stage sample commit failed")
        write_files(root, {"plot/emotion-modules.md": "Valid.\n", "plot/pacing.md": "Valid.\n", "style.md": "Valid.\n"})
        stage_plan = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        require({"stage4", "stage5"}.issubset(stage_plan["required_stages"]), "missing characters/settings and report must enter stage repair plan")
        premature = run(MANAGE, "mark-stage", "--root", root, "--stage", "stage4")
        require(premature.returncode != 0 and json.loads(premature.stdout)["error"] == "stage_output_missing",
                "Stage 4 without character and setting outputs must not mark completed")

        for chapter in (1, 2):
            write_text(root / "chapters" / f"chapter-{chapter:03d}-breakdown.md", "Valid breakdown")
        write_text(root / "quick-preview.md", "Valid quick preview")
        write_text(root / "characters" / "relationships.md", "| Relation ID | Source → Target |\n|---|---|\n")
        write_text(root / "settings" / "world" / "background.md", "Valid world setting")
        relation_only = run(MANAGE, "mark-stage", "--root", root, "--stage", "stage4")
        require(relation_only.returncode != 0 and "characters/*.md" in json.loads(relation_only.stdout).get("detail", ""),
                "only a relationship table without character profiles must not mark Stage 4 completed")
        require("stage4" in json.loads(run(MANAGE, "plan", "--root", root).stdout)["required_stages"],
                "inspector must still report Stage 4 repair when only relationships exist")
        write_text(root / "characters" / "Ethan.md", "Valid character profile")
        write_text(root / "breakdown-report.md", "Valid report")
        hook_core = ROOT / "skills" / "story-setup" / "references" / "templates" / "hooks" / "story_hook_core.js"

        def probe_analysis_incomplete(progress_path: Path) -> bool:
            require(bool(shutil.which("node")), "node binary required to probe story_hook_core.js")
            return bool(node_eval(
                "const { analysisIncomplete } = require(process.argv[1]);"
                "process.stdout.write(JSON.stringify(Boolean(analysisIncomplete(process.argv[2]))));",
                hook_core, progress_path, parse_json=True,
            ))

        require(probe_analysis_incomplete(root / "_progress.md") is True, "hooks must treat Stage 3-6 incomplete before marks")
        for stage in ("stage3", "stage4", "stage5", "stage6"):
            marked = run(MANAGE, "mark-stage", "--root", root, "--stage", stage)
            require(marked.returncode == 0, marked.stdout or marked.stderr)
        require("- Final status: completed" in (root / "_progress.md").read_text(encoding="utf-8-sig"),
                "marking Stages 3-6 once completes the run without Stage 1/2 rows")
        for stage in ("stage1", "stage2"):
            marked = run(MANAGE, "mark-stage", "--root", root, "--stage", stage)
            require(marked.returncode == 0, marked.stdout or marked.stderr)
        complete = json.loads(run(INSPECT, "--root", root).stdout)
        require(complete["classification"] == "current_complete" and complete["recommended_path"] == "direct_use",
                "all managed stages complete must classify current_complete/direct_use")
        require("- Final status: completed" in (root / "_progress.md").read_text(encoding="utf-8-sig"),
                "all six stages complete must write the final status hooks read")
        require(probe_analysis_incomplete(root / "_progress.md") is False, "hooks must treat a finished book as complete")

        csv_path = root / "chapter_index.csv"
        csv_lines = csv_path.read_text(encoding="utf-8-sig").splitlines()
        with_blanks = "\ufeff" + csv_lines[0] + "\n\n" + "\n\n".join(csv_lines[1:]) + "\n\n"
        csv_path.write_text(with_blanks, encoding="utf-8")
        re_inspect = json.loads(run(INSPECT, "--root", root).stdout)
        require(re_inspect["classification"] == "current_complete", f"inspector must skip csv blank lines: {re_inspect}")
        require(run(MANAGE, "plan", "--root", root).returncode == 0, "plan must succeed with csv blank lines")

        resumed = area / "legacy-resume"
        shutil.copytree(root, resumed)
        progress_text = (resumed / "_progress.md").read_text(encoding="utf-8-sig")
        progress_text = re.sub(r"(?s)<!-- story-long-analyze:runtime-state:start -->.*?<!-- story-long-analyze:runtime-state:end -->\n?", "", progress_text)
        (resumed / "_progress.md").write_text("# Old progress\n- Final status: paused_after_stage1\n" + progress_text, encoding="utf-8")
        require(run(MANAGE, "mark-stage", "--root", resumed, "--stage", "stage1").returncode == 0, "legacy mark failed")
        require("Final status: paused_after_stage1" in (resumed / "_progress.md").read_text(encoding="utf-8"),
                "incomplete run must not overwrite the legacy final status")
        for stage in ("stage2", "stage3", "stage4", "stage5", "stage6"):
            require(run(MANAGE, "mark-stage", "--root", resumed, "--stage", stage).returncode == 0, "legacy mark failed")
        resumed_text = (resumed / "_progress.md").read_text(encoding="utf-8")
        require(resumed_text.count("Final status") == 1 and "- Final status: completed" in resumed_text,
                "a resumed legacy project must rewrite only the existing final-status line")


PROLOGUE_BOOK = (
    "Test Book\n\nPrologue: Rainy Night\nPrologue body.\n\nChapter 1 Departure\nBody one.\n\nChapter 2 Encounter\nBody two.\n\n"
    "Chapter 3 Breakthrough\nBody three.\n\nChapter 4 Return\nBody four.\n\nChapter 5 Night Talk\nBody five.\n\nChapter 6 Journey\nBody six.\n"
)
OLD_BOUNDARIES = [(1, "Chapter 1 Departure", 6), (2, "Chapter 2 Encounter", 9), (3, "Chapter 3 Breakthrough", 12),
                  (4, "Chapter 4 Return", 15), (5, "Chapter 5 Night Talk", 18), (6, "Chapter 6 Journey", 21)]


def legacy_progress(boundary_rows: list[tuple[int, str, int]]) -> str:
    table = "".join(f"| {number} | {title} | {line} | 3 |\n" for number, title, line in boundary_rows)
    return (
        "# Deep Analysis Progress: Test Book\n- schema_version: 2\n- Final status: paused_after_stage1\n"
        "## Chapter Boundaries\n| Chapter | Title | Start line | Words |\n|---|---|---|---|\n" + table
    )


def make_legacy_stage1_library(root: Path, boundary_rows: list[tuple[int, str, int]]) -> None:
    source = root / "source" / "original.txt"
    source.parent.mkdir(parents=True, exist_ok=True)
    source.write_text(PROLOGUE_BOOK, encoding="utf-8")
    (root / "_progress.md").write_text(legacy_progress(boundary_rows), encoding="utf-8")
    for chapter in (1, 2, 3):
        write_text(root / "chapters" / f"chapter-{chapter:03d}-breakdown.md", f"About 3 words | Core event: old chapter {chapter}")
    write_text(root / "quick-preview.md", "# Quick Preview: Test Book\n")


def author_text_is_plain(message: str) -> bool:
    return bool(message) and not re.search(r"[A-Za-z]+_[A-Za-z_]+|RAW-|REUSE-|\.py|\.js|\.csv|--", message)


def test_legacy_prologue_alignment() -> None:
    with tempfile.TemporaryDirectory(prefix="long-legacy-prologue-") as temporary:
        area = Path(temporary)
        root = area / "legacy-stage1"
        make_legacy_stage1_library(root, OLD_BOUNDARIES)
        protected = protected_snapshot(root)

        blocked = build_index(root)
        payload = json.loads(blocked.stdout)
        require(blocked.returncode == 2 and payload["error"].startswith("chapter_mapping_ambiguous")
                and not (root / "chapter_index.csv").exists(),
                "legacy opening chapters mismatched with a new prologue must stop before writing the index")
        message = payload.get("author_message", "")
        require("Prologue" in message and "keep the old chapter numbers" in message and "new directory" in message,
                "stop message must offer actionable choices: " + message)
        require(author_text_is_plain(message), "author text must not leak fields, batch IDs, or script names: " + message)

        prebuilt = area / "prebuilt"
        (prebuilt / "source").mkdir(parents=True)
        (prebuilt / "source" / "original.txt").write_text(PROLOGUE_BOOK, encoding="utf-8")
        require(build_index(prebuilt).returncode == 0, "a fresh prologue book with no legacy output must build an index")
        shutil.copy2(prebuilt / "chapter_index.csv", root / "chapter_index.csv")
        inspected = json.loads(run(INSPECT, "--root", root, "--compact").stdout)
        require(inspected["chapter_mapping_conflicts"] and inspected["chapter_mapping_author_message"],
                "inspector must report legacy opening-chapter chapter mismatch")
        plan = run(MANAGE, "plan", "--root", root)
        plan_payload = json.loads(plan.stdout)
        require(plan.returncode == 2 and plan_payload["error"] == "chapter_mapping_ambiguous"
                and "Prologue" in plan_payload.get("author_message", ""),
                "plan must not silently map shifting batches: " + plan.stdout)
        (root / "chapter_index.csv").unlink()

        folded = build_index(root, "--fold-prologue")
        folded_payload = json.loads(folded.stdout)
        require(folded.returncode == 0 and folded_payload["folded_into_first_chapter"] == ["Prologue"],
                "choosing keep old chapter numbers must fold the prologue into Chapter 1")
        indexed = rows(root / "chapter_index.csv")
        require(indexed[0]["source_chapter"] == "1" and indexed[0]["start_line"] == "3"
                and indexed[0]["title"] == "Departure" and indexed[3]["title"] == "Return",
                "after folding, chapter numbers must line up chapter by chapter: " + json.dumps(indexed[:4]))
        aligned_plan = json.loads(run(MANAGE, "plan", "--root", root).stdout)
        require([batch["batch_id"] for batch in aligned_plan["batches"]] == ["REUSE-1-3", "RAW-4-6"],
                "after alignment, reuse opening chapters and read source only from Chapter 4")
        raw_batch = aligned_plan["batches"][1]
        require(raw_batch["source_files"][0] == indexed[3]["source_locator"] and indexed[3]["title"] == "Return",
                "RAW-4-6 must read Chapter 4 Return")
        require(protected_snapshot(root) == protected, "alignment must not modify legacy analysis files")

        counted = area / "legacy-prologue-counted"
        make_legacy_stage1_library(counted, [(1, "Prologue: Rainy Night", 3)] + [
            (number + 1, title, line) for number, title, line in OLD_BOUNDARIES[:5]])
        require(build_index(counted).returncode == 0, "a legacy table that already counts the prologue as Chapter 1 must not be blocked")

        restart = area / "prologue-own-chapter"
        make_legacy_stage1_library(restart, OLD_BOUNDARIES)
        backup = restart / "_analysis_cache" / "legacy" / "old-chapter-numbers"
        backup.mkdir(parents=True)
        for name in ("_progress.md", "quick-preview.md", "chapters"):
            shutil.move(str(restart / name), str(backup / name))
        require(build_index(restart).returncode == 0
                and rows(restart / "chapter_index.csv")[0]["source_chapter"] == "Prologue",
                "after moving old files aside, a new index must treat the prologue as Chapter 1")


def test_legacy_summaries_prologue_way_out() -> None:
    with tempfile.TemporaryDirectory(prefix="long-legacy-summaries-") as temporary:
        area = Path(temporary)
        for name, progress in (("with-table", legacy_progress(OLD_BOUNDARIES)), ("without-table", None)):
            root = area / name
            source = root / "source" / "original.txt"
            source.parent.mkdir(parents=True)
            source.write_text(PROLOGUE_BOOK, encoding="utf-8")
            if progress:
                (root / "_progress.md").write_text(progress, encoding="utf-8")
            for chapter in range(1, 7):
                write_text(root / "chapters" / f"chapter-{chapter:03d}-summary.md", f"**Summary**: Old chapter {chapter}")
            blocked = build_index(root)
            payload = json.loads(blocked.stdout)
            require(blocked.returncode == 2 and "keep the old chapter numbers" in payload.get("author_message", "")
                    and author_text_is_plain(payload["author_message"]),
                    f"{name}: prologue-opening legacy summaries must offer an executable way out")
            folded = build_index(root, "--fold-prologue")
            require(folded.returncode == 0, f"{name}: after folding the prologue an index must build")
            plan = run(MANAGE, "plan", "--root", root)
            require(plan.returncode == 0 and json.loads(plan.stdout)["batches"] == [],
                    f"{name}: after alignment all old summaries are reused without rereading")


def test_fold_prologue_survives_rebuild() -> None:
    with tempfile.TemporaryDirectory(prefix="long-fold-rebuild-") as temporary:
        area = Path(temporary)
        root = area / "folded-rebuild"
        make_legacy_stage1_library(root, OLD_BOUNDARIES)
        require(build_index(root, "--fold-prologue").returncode == 0, "fold prologue index failed")
        source = root / "source" / "original.txt"
        source.write_text(PROLOGUE_BOOK + "\nChapter 7 Return\nBody seven.\n", encoding="utf-8")
        rebuilt = build_index(root, "--rebuild")
        payload = json.loads(rebuilt.stdout)
        indexed = rows(root / "chapter_index.csv")
        require(rebuilt.returncode == 0 and payload["pending_chapters"] == [7]
                and payload["folded_into_first_chapter"] == ["Prologue"]
                and indexed[0]["source_chapter"] == "1" and indexed[6]["title"] == "Return",
                "rebuild must reuse the previous prologue-folding convention")
        source.write_text(PROLOGUE_BOOK.split("Chapter 5")[0], encoding="utf-8")
        shrunk = build_index(root, "--rebuild")
        message = json.loads(shrunk.stdout).get("author_message", "")
        require(shrunk.returncode == 2 and "new directory" in message and author_text_is_plain(message),
                "a shrinking rebuild must give the author a plain way out")

        unfolded = area / "unfolded"
        (unfolded / "source").mkdir(parents=True)
        (unfolded / "source" / "original.txt").write_text(PROLOGUE_BOOK, encoding="utf-8")
        require(build_index(unfolded).returncode == 0, "fresh prologue book must build an index")
        mismatch = build_index(unfolded, "--rebuild", "--fold-prologue")
        mismatch_payload = json.loads(mismatch.stdout)
        require(mismatch.returncode == 2 and mismatch_payload["error"] == "chapter_mapping_ambiguous:position=1"
                and author_text_is_plain(mismatch_payload.get("author_message", "")),
                "a rebuild that changes chapter numbering must stop and explain")

        prepended = area / "prepended"
        (prepended / "source").mkdir(parents=True)
        base_no_prologue = "Chapter 1 Departure\nBody one.\n\nChapter 2 Encounter\nBody two.\n"
        (prepended / "source" / "original.txt").write_text(base_no_prologue, encoding="utf-8")
        require(build_index(prepended).returncode == 0, "fresh book without prologue failed to index")
        (prepended / "source" / "original.txt").write_text("Prologue: Origin\nPrologue content.\n\n" + base_no_prologue, encoding="utf-8")
        prepended_res = build_index(prepended, "--rebuild")
        prepended_payload = json.loads(prepended_res.stdout)
        require(prepended_res.returncode == 2 and prepended_payload["error"] == "chapter_mapping_ambiguous:position=1"
                and author_text_is_plain(prepended_payload.get("author_message", "")),
                "prepending a prologue after building an index must be blocked instead of folded silently")


def test_unchaptered_source_and_cli_utf8() -> None:
    with tempfile.TemporaryDirectory(prefix="long-single-chapter-") as temporary:
        root = Path(temporary) / "unchaptered"
        (root / "source").mkdir(parents=True)
        (root / "source" / "original.txt").write_text(
            "Ethan pushed the courtyard door open and saw fresh footprints in the snow.\n\nHe carried the lantern to the well and found a broken jade token on the rim.\n",
            encoding="utf-8",
        )
        blocked = build_index(root)
        payload = json.loads(blocked.stdout)
        require(blocked.returncode == 2 and payload["error"] == "chapter_heading_not_found"
                and payload.get("author_message") and author_text_is_plain(payload["author_message"]),
                "unchaptered source must return a plain author_message")
        single = build_index(root, "--allow-single-chapter")
        single_payload = json.loads(single.stdout)
        require(single.returncode == 0 and single_payload["chapters"] == 1 and single_payload["pending_chapters"] == [1],
                "--allow-single-chapter must index the text as one chapter")
        plan = run(MANAGE, "plan", "--root", root)
        require(plan.returncode == 0 and len(json.loads(plan.stdout)["batches"]) == 1,
                "single-chapter index must be consumed by manage_analysis_run plan")

    with tempfile.TemporaryDirectory(prefix="long-cp1252-") as temporary:
        root = Path(temporary)
        env = {"PYTHONIOENCODING": "cp1252"}
        missing = run(INDEX, "--source", root / "missing-source.txt", "--output", root / "index.csv", extra_env=env)
        require(missing.returncode == 2 and "missing-source.txt" in json.loads(missing.stdout)["error"],
                "error path must emit UTF-8 JSON under legacy console encoding")
        inspected = run(INSPECT, "--root", root / "missing-dir", extra_env=env)
        require(inspected.returncode == 2 and "missing-dir" in json.loads(inspected.stdout)["error"],
                "inspector must emit UTF-8 under legacy console encoding")
        helped = run(INSPECT, "--help", extra_env=env)
        require(helped.returncode == 0 and "deconstructions" in helped.stdout,
                "inspector help must print under legacy console encoding")
        planned = run(MANAGE, "plan", "--root", root / "missing-dir", extra_env=env)
        require(planned.returncode == 2 and "missing-dir" in json.loads(planned.stdout)["detail"],
                "manage must emit UTF-8 under legacy console encoding")


def test_digest_reads_observations_and_fields_without_whole_caches() -> None:
    with tempfile.TemporaryDirectory(prefix="long-digest-") as temporary:
        root = Path(temporary) / "book"
        write_source_and_index(root, 6)
        plan = json.loads(run(MANAGE, "plan", "--root", root, "--intent", "continue").stdout)
        model = root / "_analysis_cache" / "input.md"
        model.parent.mkdir(parents=True, exist_ok=True)
        for batch in plan["batches"]:
            start, end = batch["chapter_range"]
            text = compact_output(start, end).replace("Causality continues; the next batch checks the cost.", f"Observation marker-{start}-{end}")
            model.write_text(text, encoding="utf-8")
            committed = run(MANAGE, "commit", "--root", root, "--input", model, "--batch-id", batch["batch_id"],
                            "--range-sha256", batch["range_sha256"])
            require(committed.returncode == 0, committed.stdout + committed.stderr)
        stray = root / "_analysis_cache" / "legacy" / "batch-RAW-1-3.old.md"
        stray.parent.mkdir(parents=True, exist_ok=True)
        stray.write_text("Stale observation", encoding="utf-8")

        observed = run(MANAGE, "digest", "--root", root, "--part", "observations")
        require(observed.returncode == 0, observed.stdout + observed.stderr)
        text = observed.stdout
        require(text.index("Observation marker-1-3") < text.index("Observation marker-4-6"), "observations must be ordered by chapter")
        require("## RAW-1-3 (Chapters 1-3)" in text, "each observation block must carry batch and chapter range")
        require("CHAPTER_START" not in text and "P1 " not in text and "Stale" not in text, "observations must not include chapter blocks or stray caches")
        windowed = run(MANAGE, "digest", "--root", root, "--part", "observations", "--chapters", "5-6").stdout
        require("Observation marker-4-6" in windowed and "Observation marker-1-3" not in windowed, "chapter window must filter by overlap")

        fields = run(MANAGE, "digest", "--root", root, "--part", "chapters", "--chapters", "2-3",
                     "--fields", "Involved,Three-axis pacing", "--points", "brief").stdout
        require("### Chapter 2" in fields and "### Chapter 3" in fields and "### Chapter 1" not in fields, "chapter window mismatch")
        require("- Involved: Ethan, Lena" in fields, "digest field must map alias to summary label")
        require("P1 Beat1 | Action | Tense" in fields, "brief plot points need title, mapped type, and tone")
        require("Ethan takes step" not in fields, "brief excludes the plain description")
        full = run(MANAGE, "digest", "--root", root, "--part", "chapters", "--chapters", "2", "--points", "full").stdout
        require("Ethan takes step" in full and "Tone: Tense" in full, "full includes description and tone")
        bad = run(MANAGE, "digest", "--root", root, "--part", "chapters", "--fields", "Nonexistent field")
        require(bad.returncode == 2 and json.loads(bad.stdout)["error"] == "unknown_summary_field", "unknown field must be rejected")
        empty = run(MANAGE, "digest", "--root", root, "--part", "chapters")
        require(empty.returncode == 2 and json.loads(empty.stdout)["error"] == "digest_empty_request", "empty request must be rejected")


def test_digest_reads_zero_padded_chapter_summaries() -> None:
    with tempfile.TemporaryDirectory(prefix="long-digest-padded-") as temporary:
        root = Path(temporary) / "padded"
        chapter_dir = root / "chapters"
        chapter_dir.mkdir(parents=True)
        (chapter_dir / "chapter-001-summary.md").write_text("## Chapter 1\n\n**Key events**:\n1. Ethan opens the old town gate\n", encoding="utf-8")
        (chapter_dir / "chapter-002-summary.md").write_text("## Chapter 2\n\n**Key events**:\n1. Lena hands over half a jade token\n", encoding="utf-8")
        res = run(MANAGE, "digest", "--root", root, "--part", "chapters", "--fields", "Key events", "--points", "none")
        require(res.returncode == 0, "zero-padded summary digest must not ENOENT: " + res.stdout + res.stderr)
        require("### Chapter 1" in res.stdout and "Ethan opens the old town gate" in res.stdout, "chapter-001 summary missing")
        require("### Chapter 2" in res.stdout and "Lena hands over half a jade token" in res.stdout, "chapter-002 summary missing")
        (chapter_dir / "chapter-1-summary.md").write_text("## Chapter 1\n\n**Key events**:\n1. Unpadded stale summary\n", encoding="utf-8")
        (chapter_dir / "chapter-001-summary.md").write_text("## Chapter 1\n\n**Key events**:\n1. Canonical padded summary overrides stale\n", encoding="utf-8")
        deduped = run(MANAGE, "digest", "--root", root, "--part", "chapters", "--fields", "Key events", "--points", "none")
        require(deduped.returncode == 0, deduped.stdout + deduped.stderr)
        require(deduped.stdout.count("### Chapter 1") == 1 and "Canonical padded summary overrides stale" in deduped.stdout,
                "same chapter summaries must dedupe and prefer canonical three-digit chapter-001-summary.md")


def test_plan_next_carries_dispatch_fields_and_window() -> None:
    with tempfile.TemporaryDirectory(prefix="long-plan-next-") as temporary:
        root = Path(temporary) / "book"
        write_source_and_index(root, 10)
        full = json.loads(run(MANAGE, "plan", "--root", root, "--intent", "continue").stdout)
        require(full["remaining_batches"] == len(full["batches"]) == 4, "default plan outputs all batches and total")
        require(full["summary_gaps"] == list(range(1, 11)), "default summary_gaps is a per-chapter list")
        nxt = json.loads(run(MANAGE, "plan", "--root", root, "--intent", "continue", "--next", "1").stdout)
        require([b["batch_id"] for b in nxt["batches"]] == [full["batches"][0]["batch_id"]], "--next 1 returns only the next batch")
        require(nxt["batches"][0] == full["batches"][0], "next batch content matches full plan")
        require(nxt["remaining_batches"] == 4 and nxt["summary_gaps"] == ["1-10"], "--next still reports total and compact gaps")
        count = json.loads(run(MANAGE, "plan", "--root", root, "--intent", "continue", "--next", "0").stdout)
        require(count["batches"] == [] and count["remaining_batches"] == 4, "--next 0 only reports progress")
        bad = run(MANAGE, "plan", "--root", root, "--intent", "continue", "--next", "-1")
        require(bad.returncode == 2 and json.loads(bad.stdout)["error"] == "invalid_next", "negative next must be rejected")

        ops = (ROOT / "skills" / "story-long-analyze" / "references" / "pipeline-ops.md").read_text(encoding="utf-8")
        dispatch = ops.split("## 4. Execute and commit one batch", 1)[1].split("The subagent finishes", 1)[0]
        fields = ("batch_id", "input_kind", "source_files", "chapter_words", "min_plot_points", "input_file", "handoff_cache")
        for name in fields:
            require(name in dispatch, f"pipeline-ops dispatch list missing {name}")
            require(all(name in batch for batch in full["batches"]), f"plan batch missing {name}")
        first = full["batches"][0]
        require(first["input_file"] == "_analysis_cache/input-RAW-1-3.md", first["input_file"])
        require(first["handoff_cache"] is None, "no handoff before any batch is committed")

        def commit(batch: dict) -> None:
            start, end = batch["chapter_range"]
            model = Path(temporary) / "model.md"
            model.write_text(compact_output(start, end), encoding="utf-8")
            result = run(MANAGE, "commit", "--root", root, "--input", model, "--batch-id", batch["batch_id"],
                         "--range-sha256", batch["range_sha256"])
            require(result.returncode == 0, result.stdout)

        commit(first)
        nxt3 = json.loads(run(MANAGE, "plan", "--root", root, "--next", "3").stdout)["batches"]
        require([b["handoff_cache"] for b in nxt3] == ["_analysis_cache/batch-RAW-1-3.md"] * 3,
                "same-round batches all read the latest committed batch before their start chapter")
        commit(next(b for b in nxt3 if b["batch_id"] == "RAW-7-9"))
        after = {b["batch_id"]: b["handoff_cache"] for b in json.loads(run(MANAGE, "plan", "--root", root).stdout)["batches"]}
        require(after == {"RAW-4-6": "_analysis_cache/batch-RAW-1-3.md", "RAW-10-10": "_analysis_cache/batch-RAW-7-9.md"},
                f"out-of-order commits resolve nearest prior batch: {after}")

        window = json.loads(run(MANAGE, "plan", "--root", root, "--chapters", "4-9").stdout)
        require([b["batch_id"] for b in window["batches"]] == ["RAW-4-6"], json.dumps(window["batches"]))
        require(window["remaining_batches"] == 1 and window["chapter_window"] == [4, 9], "window counts only batches in range")
        for bad_window in ("9-4", "30-40"):
            refused = run(MANAGE, "plan", "--root", root, "--chapters", bad_window)
            require(refused.returncode == 2 and json.loads(refused.stdout)["error"] == "invalid_chapter_window", bad_window)


def test_plot_point_floor_scales_with_chapter_length() -> None:
    with tempfile.TemporaryDirectory(prefix="long-plot-floor-") as temporary:
        root = Path(temporary) / "book"
        write_source_and_index(root, 2, body_words={1: 900, 2: 2400})
        batch = json.loads(run(MANAGE, "plan", "--root", root).stdout)["batches"][0]
        require(batch["batch_id"] == "RAW-1-2", batch["batch_id"])
        short_floor, long_floor = batch["min_plot_points"]
        require(short_floor == max(1, min(6, (batch["chapter_words"][0] + 200) // 400)) == 2,
                f"short chapter floor is word count / 400: {batch}")
        require(long_floor == 6, "normal chapter floor is 6")
        model = Path(temporary) / "model.md"

        def commit(points: dict[int, int]) -> subprocess.CompletedProcess[str]:
            model.write_text(compact_output(1, 2, points=points), encoding="utf-8")
            return run(MANAGE, "commit", "--root", root, "--input", model, "--batch-id", "RAW-1-2",
                       "--range-sha256", batch["range_sha256"])

        for points, label in (({1: 1, 2: 8}, "short chapter below floor"), ({1: 2, 2: 5}, "normal chapter below floor")):
            refused = commit(points)
            require(refused.returncode != 0 and json.loads(refused.stdout)["error"] == "plot_point_count"
                    and not (root / "chapters").exists(), f"{label} must reject the whole batch")
        accepted = commit({1: 2, 2: 8})
        require(accepted.returncode == 0, "short chapter with 2 points and normal chapter with 8 points must pass: " + accepted.stdout)

        mega = Path(temporary) / "mega"
        write_source_and_index(mega, 1, body_words={1: 6000})
        mega_batch = json.loads(run(MANAGE, "plan", "--root", mega).stdout)["batches"][0]
        mega_text = compact_output(1, 1, points=35).replace(
            "**Evidence**: source anchor body 1.", "**Evidence**: source anchor \"system prompt: {} and {activated}\"."
        ).replace(
            "P1 **Beat1**: Type: Action | Ethan takes step 1 in chapter 1. | Characters: Ethan, Lena | Location: old town | Objects: none | Time: night",
            "P1 **Beat1**: Type: Action | Ethan sees the symbol {} in the panel. | Characters: Ethan, Lena | Location: old town | Objects: none | Time: night\nSource excerpt: panel shows {reward granted}",
        )
        model.write_text(mega_text, encoding="utf-8")
        mega_ok = run(MANAGE, "commit", "--root", mega, "--input", model, "--batch-id", "RAW-1-1",
                      "--range-sha256", mega_batch["range_sha256"])
        require(mega_ok.returncode == 0, "a 6000-word merged chapter with 35 plot points and quoted braces must pass: " + mega_ok.stdout)

        spaced = Path(temporary) / "spaced-placeholder"
        write_source_and_index(spaced, 1, body_words={1: 2400})
        sp_batch = json.loads(run(MANAGE, "plan", "--root", spaced).stdout)["batches"][0]
        for bad_text, label in (
            (compact_output(1, 1).replace("Ethan completes one checkable step in the chapter.", "{one or two sentence summary}"), "spaced chapter placeholder"),
            (compact_output(1, 1).replace("Ethan takes step 1 in chapter 1.", "{one sentence plain description}"), "spaced plot point placeholder"),
        ):
            model.write_text(bad_text, encoding="utf-8")
            bad_res = run(MANAGE, "commit", "--root", spaced, "--input", model,
                          "--batch-id", "RAW-1-1", "--range-sha256", sp_batch["range_sha256"])
            require(bad_res.returncode != 0 and json.loads(bad_res.stdout)["error"] == "template_placeholder",
                    f"{label} must be blocked: " + bad_res.stdout)


def test_mixed_headings_relation_chart_and_prose_stats() -> None:
    with tempfile.TemporaryDirectory(prefix="long-headings-chart-") as temporary:
        area = Path(temporary)
        book = area / "mixed-headings"
        (book / "source").mkdir(parents=True)
        (book / "source" / "original.txt").write_text(
            "Prologue: Opening\nRain opens the story.\n\n"
            "Chapter 1: Start\nWind crosses the courtyard.\n\n"
            "Chapter 2: Empty Title\n\n"
            "Chapter 3: English Chapter\nA lantern lights the mountain road.\n\n"
            "4. Numeric continuation\nDawn finds the group at the north gate.\n",
            encoding="utf-8",
        )
        res = build_index(book)
        require(res.returncode == 0, res.stdout + res.stderr)
        payload = json.loads(res.stdout)
        require(payload["chapters"] == 5 and payload["empty_chapters"] == 1, payload)
        idx_rows = rows(book / "chapter_index.csv")
        require([r["source_chapter"] for r in idx_rows] == ["Prologue", "1", "2", "3", "4"], f"chapter numbers wrong: {idx_rows}")
        require(idx_rows[2]["status"] == "empty", f"empty chapter should be marked empty: {idx_rows[2]}")

        write_text(book / "characters" / "relationships.md",
                   "| Source → Target | Relationship action |\n|---|---|\n| Ethan → Lena | Mentor and rival |\n")
        chart_res = run(CHART, "--root", book)
        require(chart_res.returncode == 0, chart_res.stdout + chart_res.stderr)
        md_text = (book / "characters" / "relationship-chart.md").read_text(encoding="utf-8")
        require("Mentor and rival" in md_text, f"header column named Relationship should read the real edge label: {md_text}")

        sample = write_text(area / "onomatopoeia.txt", 'The bell gave a “ding” and stopped.\nEthan opened the door.\n“You came?”\n')
        ps = json.loads(run(MANAGE, "prose-stats", "--file", sample, "--format", "json").stdout)
        require(ps["aggregate"]["first_dialogue_word"] > 5, f"quoted onomatopoeia must not count as first dialogue: {ps}")
        lead_dialog = write_text(area / "first-dialogue.txt", '“Open the door!”\nHe turned and left.\n')
        ps2 = json.loads(run(MANAGE, "prose-stats", "--file", lead_dialog, "--format", "json").stdout)
        require(ps2["aggregate"]["first_dialogue_word"] == 1, f"first-line dialogue must be word 1: {ps2}")


def test_locator_path_normalization_and_prose_stats_index_hint() -> None:
    with tempfile.TemporaryDirectory(prefix="long-locator-") as temporary:
        area = Path(temporary)
        book = area / "book"
        (book / "source").mkdir(parents=True)
        src = book / "source" / "original.txt"
        src.write_text("Chapter 1 Start\nRain falls; he opens the door.\n\nChapter 2 Turn\n“You came?” she asks.\n", encoding="utf-8")
        out_csv = book / "chapter_index.csv"
        res_bare = run(INDEX, "--source", src, "--output", out_csv, "--locator-path", "original.txt")
        require(res_bare.returncode == 0, f"bare relative --locator-path must auto-prefix source/: {res_bare.stdout}{res_bare.stderr}")
        idx_rows = rows(out_csv)
        require(idx_rows[0]["source_locator"].startswith("source/original.txt:L"), f"locator prefix wrong: {idx_rows[0]}")
        for bad in ("../outside.txt", "source/../escape.txt", "/etc/passwd"):
            res_bad = run(INDEX, "--source", src, "--output", book / "bad.csv", "--locator-path", bad)
            require(res_bad.returncode != 0, f"out-of-bounds locator must be rejected ({bad}): {res_bad.stdout}")
            require(json.loads(res_bad.stdout).get("error") == "locator_path_must_stay_under_original", f"wrong error code ({bad})")

        meta_dir = book / "meta"
        meta_dir.mkdir(parents=True)
        meta_csv = meta_dir / "chapter_index.csv"
        out_csv.replace(meta_csv)
        res_missing = run(MANAGE, "prose-stats", "--root", book, "--chapters", "1-2")
        require(res_missing.returncode != 0, f"missing root index must exit non-zero: {res_missing.stdout}")
        miss_payload = json.loads(res_missing.stdout)
        require(miss_payload.get("error") == "chapter_index_required", miss_payload)
        require("chapter_index.csv" in (miss_payload.get("author_message") or "") and "--index" in (miss_payload.get("author_message") or ""), miss_payload)
        res_custom = run(MANAGE, "prose-stats", "--root", book, "--index", meta_csv, "--chapters", "1-2", "--format", "json")
        require(res_custom.returncode == 0, res_custom.stdout + res_custom.stderr)
        custom_payload = json.loads(res_custom.stdout)
        require(custom_payload.get("ok") is True and len(custom_payload.get("chapters") or []) == 2, custom_payload)


def test_subcommand_help_and_encoding_parity() -> None:
    prose_help = run(MANAGE, "prose-stats", "--help")
    require(prose_help.returncode == 0 and "--file PATH" in prose_help.stdout and "--format json|markdown" in prose_help.stdout, prose_help.stdout)
    plan_help = run(MANAGE, "plan", "--help")
    require(plan_help.returncode == 0 and "--expected-chapters N" in plan_help.stdout, plan_help.stdout)
    split_help = run(MANAGE, "split", "--help")
    require(split_help.returncode == 0 and "[--at CHAPTER]" in split_help.stdout, split_help.stdout)

    with tempfile.TemporaryDirectory(prefix="long-encoding-") as temporary:
        area = Path(temporary)
        text = (
            "Chapter 1 Cold Night\n\n“Are you sure you want to leave?” the old man asked in a low voice.\n\n"
            "Ethan did not turn back; he only tightened the bundle and stepped into the snow.\n\n"
            "Chapter 2 Old Ledger\n\nA dim oil lamp lit the account book on the inn counter.\n\n"
            "“Three hundred, not a coin less.” The innkeeper tapped the abacus.\n"
        )
        baseline = None
        for name, raw_bytes in _encoding_variants(text):
            root = area / f"enc-{name}"
            raw_path = root / "source" / "original.txt"
            write_files(root, {"source/original.txt": raw_bytes})
            idx_res = build_index(root)
            require(idx_res.returncode == 0 and json.loads(idx_res.stdout)["chapters"] == 2, f"{name} index failed: {idx_res.stdout}{idx_res.stderr}")
            ps_root = run(MANAGE, "prose-stats", "--root", root, "--chapters", "1-2")
            require(ps_root.returncode == 0, f"{name} prose-stats --root failed: {ps_root.stdout}{ps_root.stderr}")
            agg = json.loads(ps_root.stdout)["aggregate"]
            ps_file = run(MANAGE, "prose-stats", "--file", raw_path)
            require(ps_file.returncode == 0 and json.loads(ps_file.stdout)["ok"] is True, f"{name} prose-stats --file failed")
            if baseline is None:
                baseline = agg
            else:
                require(agg == baseline, f"{name} prose-stats metrics must match UTF-8 LF baseline")


def _encoding_variants(text: str) -> list[tuple[str, bytes]]:
    return [
        ("utf8_lf", text.encode("utf-8")),
        ("utf8_bom_crlf", b"\xef\xbb\xbf" + text.replace("\n", "\r\n").encode("utf-8")),
        ("utf8_crlf", text.replace("\n", "\r\n").encode("utf-8")),
        ("utf8_cr", text.replace("\n", "\r").encode("utf-8")),
    ]


def test_relation_chart_rendering_and_font_behavior() -> None:
    with tempfile.TemporaryDirectory(prefix="long-chart-") as temporary:
        root = Path(temporary) / "Test Book"
        (root / "characters").mkdir(parents=True)
        (root / "characters" / "relationships.md").write_text(
            "# Relationships\n\n| Relation ID | Source → Target | Relation action/type | Surface relationship | True relationship | Trigger event | Gains/losses | State after change | Evidence level | Evidence |\n"
            "|---|---|---|---|---|---|---|---|---|---|\n"
            "| REL-001 | Ethan → Lena | Protect | Guild mates | Quietly fond | Courtyard ambush | Ethan injured | Trust | A | Chapter 3 |\n"
            "| REL-002 | Lena → Ethan | Rely | Guild mates | Rely | Courtyard ambush | Lena escapes | Trust | A | Chapter 3 |\n"
            "| REL-003 | Ethan → Lena | Oppose | Guild mates | Rivals | Guild tournament | Both hurt | Rivalry | B | Chapter 9 |\n",
            encoding="utf-8",
        )
        for flags, env in (((), {}), (("--png",), {"STORY_ANALYZE_CHART_FONT": "none"})):
            result = run(CHART, "--root", root, *flags, extra_env=env)
            payload = json.loads(result.stdout)
            require(result.returncode == 0 and payload["ok"] and payload["png"] == [], "relationship chart failed: " + result.stdout + result.stderr)
            chart = (root / "characters" / "relationship-chart.md").read_text(encoding="utf-8")
            require("```mermaid" in chart and '["Ethan"]' in chart and '["Lena"]' in chart
                    and "Trust (Courtyard ambush) → Rivalry (Guild tournament)" in chart,
                    "Markdown chart must keep names and relationship evolution: " + chart)
            require(not list((root / "characters").glob("*.png")), "no PNG should be generated without a usable font")
        require("characters/relationship-chart.md" in (payload.get("author_message") or ""),
                "when PNG cannot be drawn, the author message must point to the Markdown chart")
        missing = run(CHART, "--root", Path(temporary))
        require(missing.returncode == 2 and json.loads(missing.stdout)["author_message"], "missing relationship table must explain the cause")


def load_chart_module():  # noqa: ANN201 - module object
    return load_py_module("render_relation_chart_under_test", CHART)


def test_relation_chart_font_and_mermaid_edges() -> None:
    chart = load_chart_module()

    class Face:
        def __init__(self, covered, family: str = "Test") -> None:
            self.covered = covered
            self.family_name = family

        def get_char_index(self, codepoint: int) -> int:
            return 1 if self.covered(chr(codepoint)) else 0

    def latin_only(char: str) -> bool:
        return char != "\U00020000" and ord(char) < 0x1F000 and char != "⚔"

    faces = {
        "/System/Library/Fonts/LastResort.otf": Face(lambda char: True, "LastResort"),
        "/fonts/AdobeBlank.otf": Face(lambda char: True, "Adobe Blank"),
        "/fonts/DejaVuSans.ttf": Face(latin_only),
    }
    chart.font_candidates = lambda: list(faces)
    chart.font_face = lambda path: faces[path]
    os.environ.pop("STORY_ANALYZE_CHART_FONT", None)
    path, missing = chart.find_font(chart.png_text("🐉 Dragon ⚔ → Ethan"))
    require(path == "/fonts/DejaVuSans.ttf" and not missing,
            "emoji and symbols should be removed from image text without giving up the font: %s %s" % (path, missing))
    path, missing = chart.find_font(chart.png_text("\U00020000 Ancestor Ethan"))
    require(path is None and missing == ["\U00020000"],
            "missing glyphs must not fall back to placeholder-box fonts: %s %s" % (path, missing))
    latin_face = faces.pop("/fonts/DejaVuSans.ttf")
    require(chart.find_font("Ethan") == (None, []), "with only fallback fonts, it behaves like no usable font")
    faces["/fonts/DejaVuSans.ttf"] = latin_face

    with tempfile.TemporaryDirectory(prefix="long-chart-font-") as temporary:
        root = Path(temporary) / "Test Book"
        (root / "characters").mkdir(parents=True)
        (root / "characters" / "relationships.md").write_text(
            "| Source → Target | State after change |\n|---|---|\n| \U00020000 Ancestor → Ethan | Mentor |\n", encoding="utf-8")
        chart.matplotlib_available = lambda: True
        payload = chart.render(root, True)
        require(payload["png"] == [] and "cannot display" in payload["author_message"]
                and "No installed font" not in payload["author_message"],
                "when the font is present but missing glyphs, report which characters: " + json.dumps(payload))
        faces["/fonts/DejaVuSans.ttf"] = Face(lambda char: True)

        def broken_draw(*_args: object) -> list[str]:
            raise RuntimeError("draw failed")

        chart.draw_png = broken_draw
        payload = chart.render(root, True)
        require(payload["ok"] and (root / "characters" / "relationship-chart.md").is_file() and payload["author_message"],
                "if PNG drawing fails, the Markdown chart must already be written: " + json.dumps(payload))

    with tempfile.TemporaryDirectory(prefix="long-chart-mermaid-") as temporary:
        root = Path(temporary) / "Test Book"
        (root / "characters").mkdir(parents=True)
        (root / "characters" / "relationships.md").write_text(
            "| Relation ID | Source → Target | Relation action/type | State after change |\n|---|---|---|---|\n"
            "| R1 | ** → Ethan | ** | %%{init: {}}%% |\n"
            "| R2 | Ethan ↔ Lena | Alliance | Alliance |\n"
            "| R4 | Only One | Hostile | Hostile |\n",
            encoding="utf-8")
        result = run(CHART, "--root", root)
        payload = json.loads(result.stdout)
        chart_md = (root / "characters" / "relationship-chart.md").read_text(encoding="utf-8")
        block = chart_md.split("```mermaid", 1)[1].split("```", 1)[0]
        require(result.returncode == 0 and '[""]' not in block and '|""|' not in block and "%%" not in block,
                "empty or %% Mermaid labels must be replaced by placeholders: " + block)
        require("Ethan → Lena: Alliance" in chart_md and "Lena → Ethan: Alliance" in chart_md,
                "bidirectional relations must render both ways: " + chart_md)
        require(payload["skipped_rows"] == 1 and "1 row" in (payload["author_message"] or ""),
                "unrecognized relation rows must be counted: " + result.stdout)


def write_clean_long_fixture(root: Path) -> None:
    excerpt = "Rain struck the slate roof while Ethan lifted the lantern beside the courthouse door and touched the fresh oil on the ring. He understood at once that the drowned body had not fallen by accident, that someone had changed the coat and hidden the ledger under the temple burner, and that the answer waited behind the sealed archive door. He stepped back into the shadows, counted the watchman's slow footsteps along the wet stones, and decided to wait until the bell rang before he forced the lock."
    write_files(root, {
        "plot/storylines.md": "# Storylines\n\n## Story Framework\n\n| Item | Content |\n|---|---|\n| Framework type | Investigation progression |\n| Core selling point and fresh angle | Classic 80: courtroom mystery + Fresh angle: ledger forgery |\n",
        "plot/emotion-modules.md": "# Emotion Modules\n\n### EM-001 Evidence-First Reversal\n\n| Field | Content |\n|---|---|\n| What readers want | An arrogant official undone by a concrete record |\n| Emotion chain | Accusation → quiet checking → public proof → collapse |\n| Dramatic unit | A dismissed outsider disproves a public accusation with a record |\n| Do not copy | Source names and objects |\n",
        "plot/pacing.md": (
            "# Pacing\n\n| Loop ID | Chapter range | Setup layer | Release layer | Reaction layer | Handoff |\n|---|---|---|---|---|---|\n"
            "| RH-001 | Chapters 1-3 | Frame-up pressure | Courtroom reversal | Room shocked | Higher official appears |\n\n"
            "| Touchpoint ID | Chapter | Trigger event | Target reader emotion | Peak | Aftermath | Replication note |\n|---|---|---|---|---|---|---|\n"
            "| TR-001 | Chapter 3 | Forensic proof at court | Satisfaction | Antagonist silenced | Official vindication | Keep the emotion chain |\n"
        ),
        "plot/README.md": (
            "# Plot Directory\n\n## Story Chain List\n\n| Chain ID | Chain name | Included units | Splittable | Escalation |\n|---|---|---|---|---|\n"
            "| CH-01 | Ledger chain | Unit One | inseparable | From county court to provincial office |\n\n"
            "## Plot Unit List\n\n| Plot unit | Type |\n|---|---|\n| `Sealed Ledger.md` | main line |\n"
        ),
        "plot/Sealed Ledger.md": "# Sealed Ledger\n\n| Item | Content |\n|---|---|\n| Summary | Courtroom forensic reversal |\n| Causal chain | Frame-up → proof → reversal |\n",
        "characters/relationships.md": (
            "| Relation ID | Source → Target | Relation action/type | Surface relationship | True relationship | State after change | Faction | Knowledge state |\n"
            "|---|---|---|---|---|---|---|---|\n"
            "| R1 | Ethan → Magistrate | Oppose / authority | Polite | Wary rivals | Distrust | Rival faction | One-sided knowledge |\n"
        ),
        "breakdown-report.md": (
            "# Breakdown Report\n\n## Basic Information\nBook: Test\n\n## Core Findings\n1. Finding\n\n## What Readers Chase\nSuspense\n\n"
            "## Foreshadowing & Conflict\nClue\n\n## Borrowable Tropes\n1. Pattern\n\n## Writing Techniques\n1. Technique\n\n"
            "## Do Not Imitate\n1. Pitfall\n\n## Style in One Sentence\nShort cold paragraphs.\n"
        ),
        "style.md": (
            "# Test Style\n\n- Style available: yes\n\n## Quantitative Style Metrics\n- Median paragraph length 18 words.\n\n"
            "## Common Scene Techniques\n| Scene | How to write it | Source example / reference | Applicable genres and cautions |\n|---|---|---|---|\n"
            "| Forensic proof | Show the object first | Chapter 3 | Mystery; change the object |\n\n"
            "## Source Excerpts\n"
            f"### Slice A — Tone: Tense | Scene: Rain investigation\n```\n{excerpt}\n```\n"
            f"### Slice B — Tone: Payoff | Scene: Courtroom reversal\n```\n{excerpt}\n```\n"
            f"### Slice C — Tone: Suspense | Scene: Chapter-end cliffhanger\n```\n{excerpt}\n```\n"
        ),
    })


def test_validate_long_output_and_managed_stage4_repair() -> None:
    with tempfile.TemporaryDirectory(prefix="long-validator-") as temporary:
        area = Path(temporary)
        vh = run(LONG_VALIDATOR, "--help")
        require(vh.returncode == 0 and "Usage" in vh.stdout, f"validate_long_output --help failed: {vh.stdout}")

        clean = area / "clean-long"
        write_clean_long_fixture(clean)
        v_clean = run(LONG_VALIDATOR, "--json", clean)
        v_payload = json.loads(v_clean.stdout)
        require(v_clean.returncode == 0 and v_payload["ok"] is True and not v_payload["errors"] and not v_payload["warnings"],
                f"valid long contract fixture must pass with zero errors and warnings: {v_clean.stdout}")
        snapshot = area / "clean-snapshot"
        shutil.copytree(clean, snapshot)

        short_tr = area / "short-tr"
        shutil.copytree(snapshot, short_tr)
        write_text(
            short_tr / "plot" / "pacing.md",
            "# Pacing\n\n| Loop ID | Chapter range | Setup | Release | Reaction | Handoff |\n|---|---|---|---|---|---|\n"
            "| RH-001 | Chapters 1-3 | Pressure | Reversal | Shock | Next |\n\n"
            "| Touchpoint ID | Chapter | Trigger event | Target emotion | Peak |\n|---|---|---|---|---|\n"
            "| TR-001 | Chapter 3 | Proof | Satisfaction | Silence |\n",
        )
        v_tr_short = run_json(LONG_VALIDATOR, "--json", "--stage", "stage3", short_tr)
        require(v_tr_short["ok"] is False and any("TR-xxx" in e and "7 columns" in e for e in v_tr_short["errors"]),
                f"a 5-column TR row silently skipped by writing recall must error: {v_tr_short}")

        broken = area / "broken-long"
        shutil.copytree(snapshot, broken)
        write_files(broken, {
            "plot/Sealed Ledger.md": "# Unit\n- Summary: plain list without key-value table\n",
            "characters/relationships.md": "| Relation ID | Source → Target | Relation action/type | Surface relationship | True relationship | State after change |\n|---|---|---|---|---|---|\n| R1 | Ethan and Magistrate | Oppose | Polite | Wary | Distrust |\n",
            "style.md": (
                "# Test Style\n- Style available: yes\n## Quantitative Style Metrics\n- 18 words\n## Common Scene Techniques\n- technique\n"
                "### Slice A — Tone: Tense | Scene: Test\n```\n{80–150 words of continuous source text}\n```\n"
                "### Slice B — Tone: Payoff | Scene: Test\n```\n\n```\n### Slice C — Tone: Suspense | Scene: Test\n```\nshort\n```\n"
            ),
        })
        v_broken = run(LONG_VALIDATOR, "--json", broken)
        require(v_broken.returncode == 1 and len(json.loads(v_broken.stdout)["errors"]) >= 3,
                f"silent-degradation defects (missing kv table, no-arrow relation, empty style slices) must all be caught: {v_broken.stdout}")

        managed = area / "managed-stage4"
        write_source_and_index(managed, 1)
        write_files(managed, {
            "chapters/chapter-001-summary.md": "## Chapter 1 Test\n\n**Summary**: Test.\n",
            "characters/Ethan.md": "# Ethan\nCore character.\n",
            "settings/world/background.md": "# Background\nCity.\n",
            "characters/relationship-chart.md": "# Chart\n```mermaid\ngraph LR\nA-->B\n```\n",
            "plot/emotion-modules.md": "Valid.\n",
            "plot/pacing.md": "Valid.\n",
            "plot/storylines.md": "Valid.\n",
            "breakdown-report.md": "Valid.\n",
            "style.md": "Valid.\n",
        })
        for stg, outs in [
            ("stage3", ["plot/emotion-modules.md", "plot/pacing.md"]),
            ("stage4", ["characters/relationships.md", "characters/relationship-chart.md", "settings/world/background.md"]),
            ("stage5", ["breakdown-report.md"]),
            ("stage6", ["style.md"]),
        ]:
            write_text(managed / "characters/relationships.md", "| Source → Target | State after change |\n|---|---|\n| Ethan → Lena | Trust |\n")
            out_flags = [arg for o in outs for arg in ("--output", o)]
            require(run(MANAGE, "mark-stage", "--root", managed, "--stage", stg, *out_flags).returncode == 0, f"mark-stage {stg} failed")
        ins_ok = run_json(INSPECT, "--root", managed, "--compact")
        require(ins_ok["recommended_path"] == "direct_use" and ins_ok["stage_repairs"] == [], f"complete managed library must be direct_use: {ins_ok}")
        (managed / "characters/relationship-chart.md").unlink()
        ins_chart_gone = run_json(INSPECT, "--root", managed, "--compact")
        require(ins_chart_gone["recommended_path"] == "repair_stages" and "stage4" in ins_chart_gone["stage_repairs"],
                f"deleting a recorded Stage 4 chart must route stage4 repair: {ins_chart_gone}")
        write_text(managed / "characters/relationship-chart.md", "# Chart\n```mermaid\ngraph LR\nA-->B\n```\n")
        ins_healed = run_json(INSPECT, "--root", managed, "--compact")
        require(ins_healed["recommended_path"] == "direct_use" and ins_healed["stage_repairs"] == [], f"restoring the chart must restore direct_use: {ins_healed}")
        (managed / "characters/Ethan.md").unlink()
        ins_char_gone = run_json(INSPECT, "--root", managed, "--compact")
        require(ins_char_gone["recommended_path"] == "repair_stages" and "stage4" in ins_char_gone["stage_repairs"],
                f"deleting all character profiles must route stage4 repair: {ins_char_gone}")


def test_corpus_driven_long_analyze_fixes() -> None:
    with tempfile.TemporaryDirectory(prefix="long-corpus-fixes-") as temporary:
        area = Path(temporary)
        book = area / "chapter-split"
        write_text(
            book / "source/original.txt",
            "Chapter 1 Pick a Path!\nHe closed the book and sighed.\nChapter one was not finished yet.\nThe prose continues.\n\nChapter 2 What Is He Up To?\nChapter two body.\n",
        )
        res = build_index(book)
        require(res.returncode == 0, f"index failed: {res.stdout}{res.stderr}")
        idx = rows(book / "chapter_index.csv")
        require(len(idx) == 2, f"prose sentence 'Chapter one...' must not split a chapter: {idx}")
        require(idx[0]["title"] == "Pick a Path!" and idx[1]["title"] == "What Is He Up To?", f"punctuation titles lost: {idx}")

        plan = run_json(MANAGE, "plan", "--root", book)
        model = write_text(area / "model.md", compact_output(1, 2))
        c_res = run(MANAGE, "commit", "--root", book, "--input", model,
                    "--batch-id", plan["batches"][0]["batch_id"],
                    "--range-sha256", plan["batches"][0]["range_sha256"])
        require(c_res.returncode == 0, f"commit failed: {c_res.stdout}{c_res.stderr}")
        sum1 = read_text(book / "chapters/chapter-001-summary.md")
        require("## Chapter 1 Title1" in sum1, f"projection lost chapter title: {sum1[:120]}")
        dg = run(MANAGE, "digest", "--root", book, "--part", "chapters", "--fields", "Key action,Characters involved")
        require(dg.returncode == 0 and "Key events:" in dg.stdout and "Involved:" in dg.stdout, f"digest alias failed: {dg.stdout}{dg.stderr}")

        ps_sample = write_text(
            area / "prose_parity.txt",
            "I pushed the door open and said coldly: “Who do you think you are? Get out! Do not let me see you again.”\n"
            "“Get out—!” he shouted, “I am sick of you!”\nBang—!\n"
            "[System: Quest activated]\nShe and he argued in the room while I stood by the door watching them; I knew she would not give up.\n"
            "A small line was written at the end of the letter.\nPS: Meet me at noon by the old place.\nI folded the letter and left.\n"
            "Rain tapped on the window.\nThe night deepened.\nI returned to my room and locked the door.\nThe lamp came on.\nEverything was only beginning.\n",
        )
        ps = run(MANAGE, "prose-stats", "--file", ps_sample, "--format", "json")
        require(ps.returncode == 0, f"prose-stats failed: {ps.stdout}{ps.stderr}")
        agg = json.loads(ps.stdout)["aggregate"]
        require(agg["em_dash_per_10k"] == 0, f"dialogue and onomatopoeia em dashes must not count as narration: {agg}")
        require(agg["single_sentence_para_pct"] < 90, f"multi-sentence dialogue paragraph must not all count single-sentence: {agg}")
        require(agg["pov_guess"] == "First person", f"first-person narration misread as third: {agg}")
        require(agg["author_note_lines"] == 0, f"mid-letter PS must not be mistaken for a trailing author note: {agg}")

        write_text(
            book / "characters/relationships.md",
            "| Relation ID | Source → Target | Relation action/type | Surface relationship | True relationship | Trigger event | Gains/losses | State after change | Evidence level | Evidence | Faction | Knowledge state | Evolution trail |\n"
            "|---|---|---|---|---|---|---|---|---|---|---|---|---|\n"
            "| R1 | Ethan → Lena | Mentor | Respect | Mutual caution | Guild tournament | Ethan wins | Rivalry | A | Chapter 9 | Mortal enemy | One-sided | Chapter 3: Trust → Chapter 9: Rivalry (Guild tournament) |\n",
        )
        ch_res = run(CHART, "--root", book)
        require(ch_res.returncode == 0, f"chart failed: {ch_res.stdout}{ch_res.stderr}")
        chart_md = read_text(book / "characters/relationship-chart.md")
        require("Trust" in chart_md and "Rivalry" in chart_md and "No relationship" not in chart_md,
                f"single-row evolution trail was not parsed: {chart_md}")

        write_files(book, {
            "plot/emotion-modules.md": "# Emotion Modules\nContent\n",
            "plot/pacing.md": "# Pacing\nContent\n",
            "plot/storylines.md": "# Storylines\nContent\n",
            "plot/README.md": "# Plot README\nContent\n",
        })
        ms_multi = run(
            MANAGE, "mark-stage", "--root", book, "--stage", "stage3",
            "--output", "plot/pacing.md", "--output", "plot/emotion-modules.md", "--output", "plot/README.md",
        )
        require(ms_multi.returncode == 0, f"multi --output mark-stage failed: {ms_multi.stdout}{ms_multi.stderr}")
        prog_text = read_text(book / "_progress.md")
        require("plot/pacing.md;plot/emotion-modules.md;plot/README.md" in prog_text,
                f"repeated --output must all be kept joined by semicolons: {prog_text}")
        ms_payload = json.loads(ms_multi.stdout)
        require(ms_payload["ok"] is True and len(ms_payload.get("contract_warnings", [])) >= 3,
                f"malformed Stage 3 output must report non-blocking contract_warnings: {ms_payload}")
        ins_bad = run_json(INSPECT, "--root", book, "--compact")
        require(len(ins_bad.get("contract_warnings", [])) >= 3, f"inspector must expose contract_warnings: {ins_bad}")

        clean_long = area / "clean_long"
        write_clean_long_fixture(clean_long)
        v_clean = run(LONG_VALIDATOR, "--json", clean_long)
        v_clean_payload = json.loads(v_clean.stdout)
        require(v_clean.returncode == 0 and v_clean_payload["ok"] is True and not v_clean_payload["errors"] and not v_clean_payload["warnings"],
                f"clean long contract must pass zero errors/warnings: {v_clean.stdout}")

        bad_row = area / "bad_row"
        shutil.copytree(area / "clean_long", bad_row)
        write_text(bad_row / "plot/pacing.md", read_text(bad_row / "plot/pacing.md")
                   + "\n| TR-002 | Chapter 2 | Missing columns | State | Evidence |\n| RH-002 | Chapter 2 | Missing columns | Evidence |\n")
        write_text(bad_row / "style.md", read_text(bad_row / "style.md") + "\n[TBD]\n")
        v_bad_rows = run_json(LONG_VALIDATOR, "--json", bad_row)
        require(v_bad_rows["ok"] is False
                and any("RH-xxx" in e and "6 columns" in e for e in v_bad_rows["errors"])
                and any("TR-xxx" in e and "7 columns" in e for e in v_bad_rows["errors"])
                and any("placeholder" in e for e in v_bad_rows["errors"]),
                f"degraded RH/TR rows beside valid rows and a [TBD] placeholder must error: {v_bad_rows}")

        sq_sample = write_text(area / "scare_quote.txt", "My grandmother was a “living saint” who fooled rich people. That night the neighbor smiled and said: “A true master can always tell.”\n")
        sq_agg = run_json(MANAGE, "prose-stats", "--file", sq_sample, "--format", "json")["aggregate"]
        require(sq_agg["first_dialogue_word"] is not None and sq_agg["first_dialogue_word"] > 10,
                f"a quoted noun inside a sentence must not set first dialogue word: {sq_agg}")

        dense_book = area / "dense_politics"
        dense_rows = [
            "| Relation ID | Source → Target | Relation type | Faction | Knowledge state | Surface/true state | Trigger event | State after change |",
            "|---|---|---|---|---|---|---|---|",
            "| R01 | Ethan ↔ Lena | Partners | Protagonist camp | Both know | Courtyard promise / real loyalty | Courtyard oath | Loyal partner [core] |",
            "| R02 | Ethan → Owen | Mortal enemies | Village conflict | Public opposition | Same village / real grudge | Match dispute | <Endless feud> first rival |",
            *(f"| R{idx:02d} | Ethan → Character{idx} | Game | Camp{(idx % 4) + 1} | One-sided | Probe | Chapter {idx} clash | Alliance {idx} |" for idx in range(3, 25)),
            *(f"| R{idx + 30} | Character{idx} → Character{idx + 1} | Balance | Camp{(idx % 4) + 1} | Mutual blind spot | Shadow struggle | Interest split | Hidden friction {idx} |" for idx in range(3, 13)),
        ]
        write_text(dense_book / "characters/relationships.md", "\n".join(dense_rows) + "\n")
        dense_chart = run_json(CHART, "--root", dense_book)
        require(dense_chart["ok"] is True and dense_chart["nodes"] == 25 and dense_chart["unique_edges"] == 35 and dense_chart["skipped_rows"] == 0,
                f"25-character 35-edge dense chart must parse with zero drops: {dense_chart}")
        dense_md = read_text(dense_book / "characters/relationship-chart.md")
        require("Loyal partner (core)" in dense_md and "‹Endless feud› first rival" in dense_md,
                f"state after change should enter the chart with brackets/angle escaped: {dense_md[:800]}")
        v_dense = run_json(LONG_VALIDATOR, "--json", "--stage", "stage4", dense_book)
        require(v_dense["ok"] is True and not v_dense["errors"] and not v_dense["warnings"],
                f"bidirectional and L4 columns in a 24-character relationship table must pass Stage 4: {v_dense}")

        inline_book = area / "inline_event_book"
        write_text(inline_book / "chapters/chapter-001-summary.md",
                   "## Chapter 1 Test\n\n**Summary**: Single-line summary.\n\n**Key events**: Ethan chooses Lena at the courtyard gate.\n")
        d_inline = run(MANAGE, "digest", "--root", inline_book, "--part", "chapters", "--fields", "Summary,Key events")
        require(d_inline.returncode == 0 and "Ethan chooses Lena" in d_inline.stdout,
                f"single-line **Key events**: must not be missed by digest: {d_inline.stdout}{d_inline.stderr}")

        desc_root = area / "desc_prose_stats"
        long_speech = "This is a deliberately very long dialogue speech that runs well beyond thirty words in order to test whether the mean dialogue length and the share of long dialogue lines are measured correctly without dropping any words at all today."
        long_para = "This is a deliberately long narrative paragraph that runs well beyond sixty words so the long paragraph share and the ninetieth percentile paragraph length can be checked reliably in a mixed sample; it also contains a semicolon to verify counting that happens on the same page as dialogue and narration. Extra clauses keep extending the sentence so the paragraph comfortably crosses the sixty-word boundary without relying on repeated words, and the punctuation stays natural enough to verify the counting logic."
        write_text(
            desc_root / "source/original.txt",
            f"Chapter 1 Midnight Guest\n\nWind stopped.\n\n“You came?”\n\n“I came.”\n\n“Bring it?”\n\n“Brought it.”\n\n“{long_speech}”\n\n"
            f"{long_para}\n\nChapter 2 Hidden Room, Split Accounts\n\nLight flickered... He sighed.\n\nChapter 3 Ash Rules\n\n“Let us go.”\n",
        )
        require(build_index(desc_root).returncode == 0, "desc_prose_stats index failed")
        ps_desc = run_json(MANAGE, "prose-stats", "--root", desc_root, "--chapters", "1-3")
        d_agg = ps_desc["aggregate"]
        require(d_agg["para_p50_words"] == d_agg["para_median_words"] and d_agg["para_p90_words"] > d_agg["para_p50_words"], f"p50/p90 paragraph length wrong: {d_agg}")
        require(d_agg["para_gt_60_pct"] > 0 and d_agg["semicolon_per_10k"] > 0, f">60-word share or semicolon density missing: {d_agg}")
        require(d_agg["bare_dialogue_max_run"] == 5, f"5 consecutive bare dialogue paragraphs must count bare_dialogue_max_run=5: {d_agg}")
        require(d_agg["dialogue_mean_words"] > 5 and d_agg["dialogue_ge_30_pct"] > 0, f"dialogue mean words or >=30-word share wrong: {d_agg}")
        ts = ps_desc["chapter_title_stats"]
        require(ts["count"] == 3 and ts["median_words"] == 2 and abs(ts["comma_split_pct"] - 33.3) < 0.2, f"chapter title baseline wrong: {ts}")
        require("Median / p90 paragraph length" in ps_desc["markdown_table"] and "Chapter title baseline" in ps_desc["markdown_table"], ps_desc["markdown_table"])


def test_short_analysis_scripts_and_validator() -> None:
    with tempfile.TemporaryDirectory(prefix="short-corpus-fixes-") as temporary:
        area = Path(temporary)
        src = write_text(
            area / "short.txt",
            "### 1.\n\n“You really thought I would sign?” I put the papers down and smiled.\n\n"
            "### 2.\n\nMy aunt stared at the red stamp while the room went quiet.\n\n"
            "### 3.\n\nI opened the final page and walked out into the rain.\n",
        )
        m1 = run_json(SHORT_MEASURE, "--json", src)
        require(m1["section_count"] == 3, f"sections not detected: {m1}")
        require(m1["paragraphs"]["count"] == 3, f"paragraph count wrong: {m1}")
        require(m1["sections"][-1]["cumulative_ratio"] == 1, f"last section cumulative ratio must be 1: {m1['sections']}")
        m_pay = run_json(SHORT_MEASURE, "--json", "--paywall-section", "2", src)
        require(m_pay["paywall"]["valid"] is True and m_pay["paywall_word_ratio"] < 1, f"paywall ratio wrong: {m_pay}")
        for marker in ("### Section 1", "### Chapter 1", "### Section 1: The Call", "### Chapter 1: The Call"):
            f = write_text(area / f"marker-{abs(hash(marker))}.md", f"{marker}\nFirst paragraph with enough words.\n\n### Section 2\nSecond paragraph with enough words.\n")
            mm = run_json(SHORT_MEASURE, "--json", f)
            require(mm["section_count"] == 2, f"marker {marker} not recognized: {mm}")

        scare = write_text(area / "scare.txt", 'Everyone called my aunt a “saint”, which made me laugh.\n\n“Fine, read it yourself,” I said.\n')
        ms = run_json(SHORT_MEASURE, "--json", scare)
        require(ms["dialogue"]["first_dialogue_word"] > 10, f"scare quote must not set first dialogue word: {ms['dialogue']}")

        help_res = run(SHORT_VALIDATOR, "--help")
        require(help_res.returncode == 0 and "usage" in help_res.stdout.lower(), f"validator --help failed: {help_res.stdout}")

        good = area / "valid_short"
        slice_body = (
            "I dropped the notarized deed on the glass table and let every relative in the room read the date stamped in red ink before I spoke. "
            "My aunt reached for the page, then stopped when my grandmother leaned forward. The laughter stopped one voice at a time, and the only sound left was the clock above the fireplace ticking through the long silence."
        )
        orig_craft = (
            "# Writing Techniques\n\n#### Quantitative Voice Metrics\n| Metric | Measured value |\n|---|---|\n| Total words | 7200 words |\n\n"
            "#### Source Voice Slices\n"
            f"**Slice 1 | Opening Hook**\n> {slice_body}\n- Rhythm note: Opens in conflict.\n"
            f"**Slice 2 | Argument Pushback**\n> {slice_body}\n- Rhythm note: Short replies.\n"
            f"**Slice 3 | Climax Payoff**\n> {slice_body}\n- Rhythm note: Public reversal.\n\n"
            "#### Core Techniques Breakdown\n| Dimension | Location | Practical method |\n|---|---|---|\n| Dialogue flip | Section 2 | Answer with evidence. |\n"
        )
        write_short_analysis_dir(good, craft=orig_craft, meta=make_short_meta(genre="family-drama"))
        v_ok = run(SHORT_VALIDATOR, "--json", good)
        require(v_ok.returncode == 0 and json.loads(v_ok.stdout)["ok"] is True, f"valid short output must pass: {v_ok.stdout}{v_ok.stderr}")
        write_text(good / "writing-techniques.md",
                   orig_craft.replace(f"**Slice 1 | Opening Hook**\n> {slice_body}", f"**Slice 1 | Opening Hook**\n> Showcase point: test\n```\n{slice_body}\n```"))
        v_fence = run(SHORT_VALIDATOR, "--json", good)
        require(v_fence.returncode == 1 and any("blockquote" in e for e in json.loads(v_fence.stdout)["errors"]),
                f"fenced slice must be blocked: {v_fence.stdout}")
        write_text(good / "writing-techniques.md", orig_craft)
        bad_meta = read_json(good / "_meta.json")
        bad_meta["genre_detected"] = "not-a-pack"
        del bad_meta["voice_metrics"]
        write_json(good / "_meta.json", bad_meta)
        v_bad = json.loads(run(SHORT_VALIDATOR, "--json", good).stdout)
        require(v_bad["ok"] is False and len(v_bad["errors"]) >= 2, f"invalid _meta.json must be blocked: {v_bad}")


def write_short_analysis_dir(root: Path, *, craft: str, meta: dict | None = None,
                             nodes: str | None = None) -> None:
    meta_doc = meta if meta is not None else make_short_meta(genre="family-drama")
    node_text = nodes or ("N1 **Opening**: Location Section 1, ~100 words | Function Conflict\n"
                          "N2 **Paywall**: Location Section 3, ~120 words | Function Turn\n"
                          "N3 **Climax**: Location Section 6, ~160 words | Function Turn\n")
    write_files(root, {
        "source/original.txt": "### 1.\nBody text.\n",
        "breakdown-report.md": "### Story Core\nOne-liner\n\n### Structure Breakdown\nTable\n\n### Five-Dimensional Evaluation\nTable\n\n### Reusable Structures\n1. Technique\n",
        "plot-beats.md": node_text,
        "writing-techniques.md": craft,
        "_meta.json": meta_doc,
    })


def _assert_scene_progression_matrix(
    validator: Path,
    extra_args: tuple[str, ...],
    project_dir: Path,
    target_path: Path,
    base_text: str,
    *,
    heading: str,
    empty_heading: str | None = None,
    valid_rows: str,
    bad_4col: str,
    stub_rows: str,
    five_rows: str,
    empty_err: str,
    many_warn: str,
    label: str,
) -> None:
    def check(content: str) -> dict:
        write_text(target_path, content)
        return run_json(validator, "--json", *extra_args, project_dir)

    res_legacy = check(base_text)
    require(res_legacy["ok"] is True and not res_legacy["errors"] and not res_legacy["warnings"], f"{label} legacy without scene section should have 0 err / 0 warn: {res_legacy}")
    res_ok = check(f"{base_text}\n{heading}\n\n{SCENE_TABLE_HEADER}{valid_rows}")
    require(res_ok["ok"] is True and not res_ok["errors"] and not res_ok["warnings"], f"{label} valid 2-row scene progression should have 0 err / 0 warn: {res_ok}")
    res_4col = check(f"{base_text}\n{heading}\n\n{bad_4col}")
    require(res_4col["ok"] is False and any("5 columns" in e for e in res_4col["errors"]), f"{label} short scene table must be a blocking error: {res_4col}")
    res_empty = check(f"{base_text}\n{empty_heading or heading}\n\n{SCENE_TABLE_HEADER}")
    require(res_empty["ok"] is False and any(empty_err in e for e in res_empty["errors"]), f"{label} empty scene table must be a blocking error: {res_empty}")
    res_stub = check(f"{base_text}\n{heading}\n\n{SCENE_TABLE_HEADER}{stub_rows}")
    require(res_stub["ok"] is False and any(empty_err in e for e in res_stub["errors"]), f"{label} placeholder rows must be a blocking error: {res_stub}")
    res_many = check(f"{base_text}\n{heading}\n\n{SCENE_TABLE_HEADER}{five_rows}\n")
    require(res_many["ok"] is True and not res_many["errors"] and any(many_warn in w and "1-3" in w for w in res_many["warnings"]),
            f"{label} >4 scene rows must be a non-blocking warning: {res_many}")


def test_scene_progression_validators_long_and_short() -> None:
    with tempfile.TemporaryDirectory(prefix="scene-prog-validators-") as temporary:
        area = Path(temporary)
        long_dir = area / "long_scene_prog"
        write_files(long_dir, {
            "plot/storylines.md": "# Storylines\n\n## Story Framework\n| Item | Content |\n|---|---|\n| Framework type | Court politics |\n| Core selling point and fresh angle | Classic 80: court reversal + Fresh angle: military ledger check |\n",
            "plot/emotion-modules.md": "# Emotion Modules\n\n### EM-001 Court Ledger Reversal\n| Field | Content |\n|---|---|\n| What readers want | Ledger reversal in court |\n| Emotion chain | Pressure → ledger → reversal |\n| Dramatic unit | Forced confession → red-ledger reveal → court pales |\n| Do not copy | Source names |\n",
            "plot/README.md": "# Plot Directory\n\n## Story Chain List\n| Chain ID | Chain name | Included units (in order) | Splittable | Escalation | Expectation handoff |\n|---|---|---|---|---|---|\n| CH-01 | Border ledger chain | Check ledger → capital reckoning | inseparable | From border town to court | Payoff aftermath brings a new trouble |\n\n## Plot Unit List\n| Plot unit | Type | Common tropes and payoffs |\n|---|---|---|\n| Ledger reversal | main line | Ledger reversal |\n",
            "plot/Ledger reversal.md": "# Ledger reversal\n\n| Item | Content |\n|---|---|\n| Summary | Court ledger reversal |\n| Causal chain | Check ledger → show proof → convict |\n",
        })
        base_rhythm = (
            "# Pacing\n\n| Loop ID | Chapter range | Setup layer | Release layer | Reaction layer | Handoff |\n|---|---|---|---|---|---|\n"
            "| RH-001 | Chapters 1-3 | Grain shortfall frame-up | Court ledger reversal | Camp shocked | Pull in capital officials |\n\n"
            "| Touchpoint ID | Chapter | Trigger event | Target emotion | Peak | Aftermath | Replication note |\n|---|---|---|---|---|---|---|\n"
            "| TR-001 | Chapter 3 | Sealed ledger shown in court | Satisfaction | Deputy silenced | Military turns to protagonist | Keep four-beat layers |\n"
        )
        _assert_scene_progression_matrix(
            LONG_VALIDATOR, ("--stage", "stage3"), long_dir, long_dir / "plot/pacing.md", base_rhythm,
            heading="## Core Scene Information",
            valid_rows=(
                "| Chapter 3 · Tents audit | Grain ledger seal looks new | Deputy scoffs at Ethan | Guards block the door demanding a signature | Original ledger shown; deputy sweats and the camp changes sides |\n"
                "| Chapter 9 · Court impeachment | Censor preemptively takes the witness | Officials assume no evidence remains | Three impeachment charges pressed in court | Courier receipts produced; chief judge reverses and arrests the censor |\n"
            ),
            bad_4col="| Scene | Signal | Reaction | Result |\n|---|---|---|---|\n| Chapter 3 · Audit | Fresh seal | Deputy scoffs | Ledger reversal |\n",
            stub_rows="| {Chapter N · scene} | {Anomaly} | {Dismissal} | {Counter} | {Reveal} |\n| Chapter 3 · example | TBD | TBD | TBD | — |\n",
            five_rows="\n".join(f"| Chapter {i} · Scene{i} | Finds anomaly {i} | Rival dismisses {i} | Sends guard {i} | Shows proof {i} |" for i in range(1, 6)),
            empty_err="valid non-placeholder row", many_warn="5 rows", label="long",
        )

        short_dir = area / "short_scene_prog"
        s_quote = (
            "At the family dinner everyone praised my aunt for handling the house fairly, but I did not argue; I simply placed the notarized deed and twelve years of transfer receipts "
            "on the table, flipped to the signature page, and watched my uncle spill half his tea while the whole room fell silent."
        )
        base_craft = (
            "# Writing Techniques\n\n#### Quantitative Voice Metrics\n| Metric | Measured value |\n|---|---|\n| Total words | 7200 words |\n\n"
            "#### Source Voice Slices\n"
            f"**Slice 1 | Opening Hook**\n> {s_quote}\n"
            f"**Slice 2 | Argument Pushback**\n> {s_quote}\n"
            f"**Slice 3 | Climax Payoff**\n> {s_quote}\n\n"
            "#### Core Techniques Breakdown\n| Dimension | Location |\n|---|---|\n| Receipt reversal | Section 7 |\n"
        )
        write_short_analysis_dir(
            short_dir, craft=base_craft,
            meta=make_short_meta(genre="family-drama", word_count=7200, created_at="2026-12-04T00:00:00Z"),
            nodes="N1 **Opening**: Location Section 1\nN2 **Turn**: Location Section 3\nN3 **Climax**: Location Section 7\n",
        )
        _assert_scene_progression_matrix(
            SHORT_VALIDATOR, (), short_dir, short_dir / "writing-techniques.md", base_craft,
            heading="#### Core Scene Information Progression", empty_heading="### Core Scene Information",
            valid_rows=(
                "| Section 1 · Dinner | Aunt avoids the deed and talks about verbal promises | Relatives laugh at Harper | Uncle hands over a waiver to force a signature | Deed and transfer records shown; room goes silent and aunt asks for mercy |\n"
                "| Section 7 · Court | Lawyer delays producing the original | Opponent assumes no proof exists | Accused of forging evidence in public | Notary archive produced; opponent breaks down and agrees to pay |\n"
            ),
            bad_4col="| Scene | Signal | Reaction | Result |\n|---|---|---|---|\n| Section 1 · Dinner | Avoids deed | Relatives laugh | Shows receipts |\n",
            stub_rows="| {Section N · scene} | {Anomaly} | {Dismissal} | {Counter} | {Reveal} |\n| Example scene | TBD | TBD | None | — |\n",
            five_rows="\n".join(f"| Section {i} · Scene{i} | Notices anomaly {i} | Aunt scoffs {i} | Uncle pushes waiver {i} | Produces notarized receipts {i} |" for i in range(1, 6)),
            empty_err="valid non-placeholder row", many_warn="5 rows", label="short",
        )


def main() -> int:
    test_index_contract()
    test_index_existing_supported_forms()
    test_inspection_legacy_and_partial()
    test_plan_commit_repair_and_state_preservation()
    test_split_survives_replanning()
    test_legacy_complete_pipeline_and_repairs()
    test_golden_pause_and_mixed_sources()
    test_audit_recovery_regressions()
    test_audit_stage_and_mapping_regressions()
    test_legacy_prologue_alignment()
    test_legacy_summaries_prologue_way_out()
    test_fold_prologue_survives_rebuild()
    test_unchaptered_source_and_cli_utf8()
    test_digest_reads_observations_and_fields_without_whole_caches()
    test_digest_reads_zero_padded_chapter_summaries()
    test_plan_next_carries_dispatch_fields_and_window()
    test_plot_point_floor_scales_with_chapter_length()
    test_mixed_headings_relation_chart_and_prose_stats()
    test_locator_path_normalization_and_prose_stats_index_hint()
    test_subcommand_help_and_encoding_parity()
    test_relation_chart_rendering_and_font_behavior()
    test_relation_chart_font_and_mermaid_edges()
    test_validate_long_output_and_managed_stage4_repair()
    test_corpus_driven_long_analyze_fixes()
    test_short_analysis_scripts_and_validator()
    test_scene_progression_validators_long_and_short()
    print("OK: single-state long-analyze runtime regressions passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
