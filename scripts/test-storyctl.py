#!/usr/bin/env python3
from __future__ import annotations

import json
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from typing import ClassVar

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import (
    LONG_WRITE_SCRIPTS,
    make_tracking_init,
    node_call,
    node_eval,
    read_json,
    run_node,
    write_json,
    write_text,
)
from _test_helpers import (
    REPO_ROOT as ROOT,
)

STORYCTL_PATH = LONG_WRITE_SCRIPTS / "storyctl.js"
WORDCOUNT_PATH = LONG_WRITE_SCRIPTS / "wordcount_core.js"
TRACKING_PATH = LONG_WRITE_SCRIPTS / "tracking_commit.js"


def words(count: int) -> str:
    return " ".join(["word"] * count)


class WordcountError(ValueError):
    pass


def _node_call(module_path: Path, fn_name: str, args: list[object]) -> object:
    return node_call(module_path, fn_name, args, error_map={"WordcountError": WordcountError})


class _StoryctlProxy:
    WordcountError = WordcountError
    CHECK_EXIT_CODES: ClassVar[dict[str, int]] = {
        "ready": 0,
        "review_required": 0,
        "needs_decision": 0,
        "blocked": 1,
        "invalid": 1,
        "tool_unavailable": 3,
    }

    def count_visible_words(self, text: str) -> int:
        return int(_node_call(WORDCOUNT_PATH, "countVisibleWords", [text]))

    def measure_wordcount(self, text: str) -> dict[str, object]:
        return _node_call(WORDCOUNT_PATH, "measureWordcount", [text, {}])

    def compute_wordcount_bands(self, target: object, author_range: object = None) -> dict[str, object]:
        return _node_call(WORDCOUNT_PATH, "computeWordcountBands", [target, author_range])

    def evaluate_wordcount(self, body: str, target: object, *, chapter: object = None, author_range: object = None) -> dict[str, object]:
        return _node_call(WORDCOUNT_PATH, "evaluateWordcount", [body, target, {"chapter": chapter, "authorRange": author_range}])

    def checkpoint_wordcount(self, body: str, target: object, *, chapter: object = None, author_range: object = None) -> dict[str, object]:
        return _node_call(WORDCOUNT_PATH, "checkpointWordcount", [body, target, {"chapter": chapter, "authorRange": author_range}])

    def target_from_outline(self, text: str) -> int:
        return int(_node_call(WORDCOUNT_PATH, "targetFromOutline", [text]))

    def range_from_outline(self, text: str) -> object:
        return _node_call(WORDCOUNT_PATH, "rangeFromOutline", [text])

    def check_blocking_quality(self, outline: Path, body: Path) -> dict[str, object]:
        return _node_call(STORYCTL_PATH, "checkBlockingQuality", [str(outline), str(body)])

    def deslop_skipped(self, body: Path) -> bool:
        return bool(_node_call(STORYCTL_PATH, "deslopSkipped", [str(body)]))

    def _check_status(self, length: dict[str, object], quality: dict[str, object]) -> str:
        return str(_node_call(STORYCTL_PATH, "checkStatus", [length, quality]))

    def fragmentation(self, text: str) -> dict[str, object]:
        return _node_call(STORYCTL_PATH, "fragmentation", [text])

    def prose_balance(self, text: str) -> dict[str, object]:
        return _node_call(STORYCTL_PATH, "proseBalance", [text])

    def plain_report(self, result: dict[str, object]) -> list[str]:
        return _node_call(STORYCTL_PATH, "plainReport", [result])

    def chapter_check_with_pass_quality(self, project: Path, chapter: int) -> dict[str, object]:
        code = (
            'const mod = require(process.argv[1]);'
            'mod._hooks.checkBlockingQuality = () => ({ status: "pass", blocking_findings: [], advisories: [], semantic_advisories: 0, tool_errors: [] });'
            'process.stdout.write(JSON.stringify(mod.chapterCheck(process.argv[2], Number(process.argv[3]))));'
        )
        return node_eval(code, STORYCTL_PATH, project, chapter, parse_json=True)

    def _tracking_module(self):
        return self

    def initialize(self, project: Path, document: dict[str, object]) -> dict[str, object]:
        return _node_call(TRACKING_PATH, "initialize", [str(project), document])


storyctl = _StoryctlProxy()


def run_cli(*arguments: str) -> tuple[subprocess.CompletedProcess[str], dict[str, object]]:
    completed = run_node(STORYCTL_PATH, *arguments, cwd=ROOT)
    try:
        payload = json.loads(completed.stdout)
    except json.JSONDecodeError as error:
        raise AssertionError(
            f"CLI did not return JSON: exit={completed.returncode} stdout={completed.stdout!r} stderr={completed.stderr!r}"
        ) from error
    return completed, payload


class VisibleWordsTests(unittest.TestCase):
    def test_word_counting_contract(self) -> None:
        self.assertEqual(storyctl.count_visible_words("one\ntwo"), 2)
        self.assertEqual(storyctl.count_visible_words("one\r\ntwo"), 2)
        self.assertEqual(storyctl.count_visible_words("one\rtwo"), 2)
        self.assertEqual(storyctl.count_visible_words("hello world"), 2)
        self.assertEqual(storyctl.count_visible_words("don't"), 1)
        self.assertEqual(storyctl.count_visible_words("mother-in-law's"), 1)
        self.assertEqual(storyctl.count_visible_words("café naïve"), 2)
        self.assertEqual(storyctl.count_visible_words("e\u0301"), 1)
        self.assertEqual(storyctl.count_visible_words("\ufeffprose"), 1)
        self.assertEqual(storyctl.count_visible_words("prose\ufeff"), 1)
        self.assertEqual(storyctl.count_visible_words("prose, words!"), 2)
        self.assertEqual(storyctl.count_visible_words("word 😀 word"), 2)

        whitespace = "\t\n\r \u00a0\u2003\u202f\u3000"
        self.assertEqual(storyctl.count_visible_words(f"one{whitespace}two"), 2)

    def test_frontmatter_and_first_heading_are_not_body(self) -> None:
        body = "\ufeff---\r\ntitle: Chapter One\r\ntags:\r\n  - test\r\n---\r\n# Chapter One\r\nBody text here\r\n"
        self.assertEqual(storyctl.count_visible_words(body), 3)
        self.assertEqual(storyctl.count_visible_words("---\nnot frontmatter\n---\nBody text"), 4)
        self.assertEqual(storyctl.count_visible_words("# Chapter One\nBody text\n## Mid heading"), 4)

    def test_bands_and_status_boundaries(self) -> None:
        self.assertEqual(
            storyctl.compute_wordcount_bands(1200),
            {"internal": {"min": 1056, "max": 1344}, "user": {"min": 1020, "max": 1380}},
        )
        self.assertEqual(
            storyctl.compute_wordcount_bands(1001),
            {"internal": {"min": 881, "max": 1121}, "user": {"min": 851, "max": 1151}},
        )

        def status(actual: int) -> str:
            return storyctl.evaluate_wordcount(words(actual), 1200)["status"]

        self.assertEqual(status(1056), "internal_pass")
        self.assertEqual(status(1344), "internal_pass")
        self.assertEqual(status(1055), "borderline")
        self.assertEqual(status(1020), "borderline")
        self.assertEqual(status(1345), "borderline")
        self.assertEqual(status(1380), "borderline")
        self.assertEqual(status(1019), "under")
        self.assertEqual(status(1381), "over")
        self.assertEqual(storyctl.evaluate_wordcount("", 1200)["invalid_reason"], "EMPTY_BODY")
        self.assertEqual(storyctl.evaluate_wordcount("prose", "12.5")["invalid_reason"], "INVALID_TARGET")
        self.assertEqual(
            storyctl.evaluate_wordcount("prose", "9007199254740992")["invalid_reason"],
            "INVALID_TARGET",
        )

    def test_wordcount_line_metrics_use_words(self) -> None:
        body = "# Chapter One\n" + words(26) + "\n" + words(10) + "\n"
        measured = storyctl.measure_wordcount(body)
        self.assertEqual(measured["metric"], "visible_words_v1")
        self.assertEqual(measured["actual"], 36)
        self.assertEqual(measured["line_count"], 2)
        self.assertEqual(measured["mean_line_words"], 18)
        self.assertEqual(measured["long_line_count"], 1)
        self.assertNotIn("mean_line_chars", measured)
        self.assertNotIn("gt35_line_count", measured)


class OutlineTargetTests(unittest.TestCase):
    def test_outline_target_accepts_utf8_bom_and_crlf(self) -> None:
        plain = "- Word target: 1000 words\n- Word metric: visible_words_v1\n"
        self.assertEqual(storyctl.target_from_outline(plain), 1000)
        self.assertEqual(storyctl.target_from_outline("\ufeff" + plain), 1000)
        self.assertEqual(
            storyctl.target_from_outline("\ufeff" + plain.replace("\n", "\r\n")),
            1000,
        )

    def test_outline_target_rejections_remain_unchanged(self) -> None:
        with self.assertRaisesRegex(storyctl.WordcountError, "Word metric"):
            storyctl.target_from_outline(
                "- Word target: 1000 words\n- Word metric: VISIBLE_WORDS_V1\n"
            )
        with self.assertRaisesRegex(storyctl.WordcountError, "Word target"):
            storyctl.target_from_outline(
                "- Word target: 1000 words\n"
                "- Word target: 1200 words\n"
            )


OUTLINE_CONTRACT = ROOT / "skills/story-long-write/scripts/check-outline-contract.js"
CALIBER_LINE = "- Word metric: visible_words_v1\n"
# The same outline phrasing is fed to Python (storyctl / wordcount_core) and JS (check-outline-contract):
# both sides must accept the same Word target / Word range lines and read the same values.
GRAMMAR_CASES: list[tuple[str, int | None, dict[str, int] | None]] = [
    ("- Word target: 2300\n", 2300, None),
    ("- Word target: 2300 words\n", 2300, None),
    ("- Word target: 2300words\n", 2300, None),
    ("- Word target: about 2300\n", 2300, None),
    ("- Word target: about 2300 words\n", 2300, None),
    ("- Word target: approximately 2300 words\n", 2300, None),
    ("- Word target: 2,300\n", 2300, None),
    ("- Word target: 2,300 words (short chapter)\n", 2300, None),
    ("- Word target: 2300 words or so\n", 2300, None),
    ("- **Word target**: 2300 words\n", 2300, None),
    ("Word target: 2300\n", 2300, None),
    ("- Word target: 2300 words\n- Word target: 2300\n", 2300, None),
    ("- Word target: many words\n", None, None),
    ("- Word target: [TBD]\n", None, None),
    ("- Word target: 2000-2600\n", None, None),
    ("- Word target: 2300 words, short\n", None, None),
    ("- Word target: 0\n", None, None),
    ("- Word target: 23,00\n", None, None),
    ("- Word target: 2300 words\n- Word target: 2400 words\n", None, None),
    ("- Core event: no word count\n", None, None),
    ("- Word target: 2300 words\n- Word range: 2000-2600\n", 2300, {"min": 2000, "max": 2600}),
    ("- Word target: 2300 words\n- Word range: 2,000~2,600 words\n", 2300, {"min": 2000, "max": 2600}),
    ("- Word target: 2300 words\n- Word range: 2000 to 2600 words (author specified)\n", 2300, {"min": 2000, "max": 2600}),
    ("- Word target: 2300 words\n- Word range: 2000 words - 2600 words\n", 2300, {"min": 2000, "max": 2600}),
    ("- Word target: 2300 words\n- Word range: 2600-2000\n", 2300, "invalid"),
    ("- Word target: 2300 words\n- Word range: about 2000\n", 2300, "invalid"),
    ("- Word target: 2300 words\n- Word range: 2000-2600\n- Word range: 2100-2500\n", 2300, "invalid"),
    # Explanatory lines with no digits do not take part in parsing; multiple numeric values still conflict.
    ("- Word target: 2300 words\n- Word target: per volume plan\n", 2300, None),
    ("- Word target: per volume plan\n- Word target: 2300 words\n", 2300, None),
    ("- Word target: 2300 words\n- Word target: per volume plan\n- Word target: 2400 words\n", None, None),
    ("- Word target: 2300 words\n- Word range: as the author asks\n", 2300, None),
    ("- Word target: 2300 words\n- Word range: 2000-2600\n- Word range: varies\n", 2300, {"min": 2000, "max": 2600}),
]
# Word metric is optional; when written, both sides use the same line syntax and only accept visible_words_v1.
METRIC_CASES: list[tuple[str, bool]] = [
    ("- Word metric: visible_words_v1\n", True),
    ("Word metric: visible_words_v1\n", True),
    ("> Word metric: visible_words_v1\n", True),
    ("- **Word metric**: visible_words_v1\n", True),
    ("- **Word metric**: visible_words_v1 (visible words)\n", True),
    ("- Word metric: visible_words_v1\n- Word metric: visible_words_v1 (duplicate)\n", True),
    ("- Word metric: visible_words_v1 extra words\n", False),
    ("- Word metric: VISIBLE_WORDS_V1\n", False),
    ("- Word metric: visible_words_v1\n- Word metric: visible_words_v2\n", False),
    ("- Note: Word metric: visible_words_v1\n", True),
    ("- Core event: no metric\n", True),
    ("", True),
]


def python_grammar(text: str) -> dict[str, object]:
    try:
        target: object = storyctl.target_from_outline(text)
    except storyctl.WordcountError:
        target = None
    try:
        author_range: object = storyctl.range_from_outline(text)
    except storyctl.WordcountError:
        author_range = "invalid"
    return {"target": target, "range": author_range}


class WordcountGrammarParityTests(unittest.TestCase):
    def test_outline_contract_and_storyctl_accept_the_same_wordcount_lines(self) -> None:
        with tempfile.TemporaryDirectory(prefix="wordcount-grammar-") as directory:
            files = []
            for index, (lines, _, _) in enumerate(GRAMMAR_CASES):
                path = Path(directory) / f"case_{index:02d}.md"
                path.write_text(lines + CALIBER_LINE, encoding="utf-8")
                files.append(path)
            completed = subprocess.run(
                ["node", str(OUTLINE_CONTRACT), "--json", *map(str, files)],
                cwd=ROOT, text=True, encoding="utf-8", capture_output=True, check=False,
            )
            reports = json.loads(completed.stdout)
            for (lines, target, author_range), path, report in zip(GRAMMAR_CASES, files, reports, strict=True):
                text = path.read_text(encoding="utf-8")
                python_side = python_grammar(text)
                js_side = report.get("wordcount")
                self.assertIsNotNone(js_side, f"outline contract report has no wordcount block: {lines!r}")
                js_range = js_side["range"] if js_side["range_status"] != "invalid" else "invalid"
                self.assertEqual(python_side, {"target": target, "range": author_range}, lines)
                self.assertEqual({"target": js_side["target"], "range": js_range}, python_side, lines)
                check = next(item for item in report["checks"] if item["id"] == "outline.wordcount-target")
                self.assertEqual(check["ok"], target is not None and author_range != "invalid", lines)

    def test_outline_contract_and_storyctl_accept_the_same_metric_lines(self) -> None:
        with tempfile.TemporaryDirectory(prefix="wordcount-metric-") as directory:
            files = []
            for index, (lines, _) in enumerate(METRIC_CASES):
                path = Path(directory) / f"metric_{index:02d}.md"
                path.write_text("- Word target: 2300 words\n" + lines, encoding="utf-8")
                files.append(path)
            completed = subprocess.run(
                ["node", str(OUTLINE_CONTRACT), "--json", *map(str, files)],
                cwd=ROOT, text=True, encoding="utf-8", capture_output=True, check=False,
            )
            reports = json.loads(completed.stdout)
            for (lines, accepted), path, report in zip(METRIC_CASES, files, reports, strict=True):
                python_side = python_grammar(path.read_text(encoding="utf-8"))["target"] == 2300
                check = next(item for item in report["checks"] if item["id"] == "outline.wordcount-target")
                self.assertEqual(python_side, accepted, f"storyctl: {lines!r}")
                self.assertEqual(check["ok"], accepted, f"outline contract: {lines!r}")


class AuthorRangeTests(unittest.TestCase):
    def test_author_range_replaces_the_default_band_everywhere(self) -> None:
        author = {"min": 2000, "max": 2600}
        # 2000 words is borderline under the default ±12% internal band (2024 upward); with the author's 2000-2600 it is inside.
        result = storyctl.evaluate_wordcount(words(2000), 2300, author_range=author)
        self.assertEqual(result["status"], "internal_pass")
        self.assertEqual(result["band_source"], "author")
        self.assertEqual(result["user_band"], {"min": 2000, "max": 2600, "status": "pass"})
        self.assertEqual(storyctl.evaluate_wordcount(words(1999), 2300, author_range=author)["status"], "under")
        self.assertEqual(storyctl.evaluate_wordcount(words(2601), 2300, author_range=author)["status"], "over")
        self.assertEqual(storyctl.evaluate_wordcount(words(2000), 2300)["band_source"], "default")
        checkpoint = storyctl.checkpoint_wordcount(words(900), 2300, author_range=author)
        self.assertEqual(checkpoint["remaining_user_range"], {"min": 1100, "max": 1700})

    def test_checkpoint_cli_takes_min_and_max_chars(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-range-") as directory:
            segment = Path(directory) / "segment.md"
            segment.write_text("# Segment\n" + words(900), encoding="utf-8")
            completed, result = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--target", "2300",
                "--min-chars", "2000", "--max-chars", "2600",
            )
            self.assertEqual(completed.returncode, 0, completed.stdout)
            self.assertEqual(result["user_band"], {"min": 2000, "max": 2600})
            self.assertEqual(result["remaining_user_range"], {"min": 1100, "max": 1700})
            completed, result = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--target", "2300", "--min-chars", "2000",
            )
            self.assertEqual(completed.returncode, 2)
            self.assertEqual(result["invalid_reason"], "INVALID_ARGUMENT")


class CheckpointTests(unittest.TestCase):
    def test_checkpoint_reports_only_current_count_and_remaining_user_range(self) -> None:
        result = storyctl.checkpoint_wordcount(words(558), 2200, chapter=28)
        self.assertEqual(result["schema"], "story-wordcount-checkpoint/v1")
        self.assertEqual(result["actual"], 558)
        self.assertEqual(result["user_band"], {"min": 1870, "max": 2530})
        self.assertEqual(result["remaining_user_range"], {"min": 1312, "max": 1972})
        self.assertNotIn("beats", result)
        self.assertNotIn("resolution", result)


class StoryctlCliTests(unittest.TestCase):
    def test_chapter_check_cli_reads_bom_crlf_outline_target(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-bom-outline-") as directory:
            project = Path(directory)
            (project / "outline").mkdir()
            (project / "manuscript").mkdir()
            outline = project / "outline/chapter-001.md"
            with outline.open("w", encoding="utf-8", newline="") as output:
                output.write("\ufeff- Word target: 1000 words\r\n- Word metric: visible_words_v1\r\n")
            (project / "manuscript/chapter-001-test.md").write_text(
                "# Chapter One\n" + words(1000) + ".", encoding="utf-8"
            )
            _init_tracking(project, title="BOM outline test")
            # An original-manuscript backup under manuscript/ is not this chapter's prose; otherwise "more than one manuscript" would fail.
            (project / "manuscript/chapter-001-test_original_20260925.md").write_text(
                "# Chapter One\n" + words(500) + ".", encoding="utf-8"
            )
            completed, result = run_cli(
                "chapter", "check", "--project", str(project), "--chapter", "1"
            )

        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(result["schema"], "story-chapter-check/v1")
        self.assertEqual(result["length"]["target"], 1000)
        self.assertEqual(result["length"]["status"], "internal_pass")

    @unittest.skipUnless(shutil.which("node"), "node absent")
    def test_deslop_skip_marker_exempts_ai_patterns(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-deslop-skip-") as directory:
            root = Path(directory)
            outline = root / "chapter-001.md"
            outline.write_text("- Word target: 1000 words\n", encoding="utf-8")
            body = root / "chapter-001-test.md"
            prose = (
                "He turned—the door was shut. " * 10
                + "His voice was quiet, yet the room stilled. She spoke softly, yet every number landed clear.\n"
            )
            body.write_text("## Chapter 1 Test\n" + prose, encoding="utf-8")

            code = (
                'const fs = require("fs");'
                'const path = require("path");'
                'const mod = require(process.argv[1]);'
                'mod._hooks.runNodeScript = (scriptPath, args) => {'
                '  const name = path.basename(scriptPath);'
                '  if (name === "check-ai-patterns.js") {'
                '    const text = fs.readFileSync(String(args[args.length - 1]), "utf8");'
                '    const findings = (text.match(/—/g) || []).length >= 10 ? ['
                '      { type: "test-style", severity: "review_required", line: 2, message: "style trigger", excerpt: "—" },'
                '      { type: "test-voice", severity: "review_required", line: 3, message: "voice trigger", excerpt: "quiet" }'
                '    ] : [];'
                '    return { status: 0, stdout: JSON.stringify({ findings }), stderr: "" };'
                '  }'
                '  if (name === "check-degeneration.js") {'
                '    const text = fs.readFileSync(String(args[args.length - 1]), "utf8");'
                '    const findings = text.includes("As an AI") ? [{ type: "meta-leak", severity: "blocking", line: 1, message: "AI refusal" }] : [];'
                '    return { status: 0, stdout: JSON.stringify({ findings }), stderr: "" };'
                '  }'
                '  return { status: 0, stdout: "", stderr: "" };'
                '};'
                'process.stdout.write(JSON.stringify(mod.checkBlockingQuality(process.argv[2], process.argv[3])));'
            )

            def quality() -> dict[str, object]:
                return node_eval(code, STORYCTL_PATH, outline, body, parse_json=True)

            plain = quality()
            self.assertEqual(plain["status"], "review_required", plain)
            self.assertEqual(plain["blocking_findings"], [], plain)
            self.assertEqual(len(plain["review_required_items"]), 2, plain)
            self.assertEqual(storyctl._check_status({"status": "internal_pass"}, plain), "review_required")
            # Author says skip deslop for this chapter: the exemption marker downgrades AI patterns to advisories,
            # so no --ack is needed to commit.
            body.write_text("## Chapter 1 Test\n<!-- deslop: skip -->\n" + prose, encoding="utf-8")
            skipped = quality()
            self.assertEqual(skipped["status"], "pass", skipped)
            self.assertEqual(skipped["review_required_items"], [], skipped)
            self.assertTrue(any(item.get("exempted") for item in skipped["advisories"]), skipped)
            # Marker syntax matches hooks (JS core / codex py / bash guard): optional ASCII spaces/tabs inside the comment;
            # bare text (not in a comment) or a full-width space does not count.
            for marker, exempt in (
                ("<!--deslop :\tskip -->", True),
                ("deslop:skip", False),
                ("<!-- deslop\u3000:skip -->", False),
            ):
                body.write_text("## Chapter 1 Test\n" + marker + "\n" + prose, encoding="utf-8")
                self.assertEqual(storyctl.deslop_skipped(body), exempt, marker)
            # Exemption covers only AI patterns: degeneration (refusal / meta leak) still hard-blocks even with the marker.
            leak = "As an AI, I cannot continue writing this content.\n"
            body.write_text("## Chapter 1 Test\n<!-- deslop: skip -->\n" + prose + leak, encoding="utf-8")
            degenerate = quality()
            self.assertEqual(degenerate["status"], "fail", degenerate)
            self.assertEqual({row["source"] for row in degenerate["blocking_findings"]}, {"degeneration"}, degenerate)
            # Marker only works within the first 6 lines (same window as hooks): a marker on line 7 does not exempt.
            filler = "".join(f"Line {index}.\n" for index in range(1, 6))
            body.write_text("## Chapter 1 Test\n" + filler + "<!-- deslop: skip -->\n" + prose, encoding="utf-8")
            late = quality()
            self.assertFalse(storyctl.deslop_skipped(body))
            self.assertEqual(late["status"], "review_required", late)
            self.assertTrue(any(row["source"] == "ai-pattern" for row in late["review_required_items"]), late)

    def test_wordcount_measure_returns_actual_without_a_target(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-measure-") as directory:
            body = Path(directory) / "chapter.md"
            body.write_text("# Chapter One\nProse 😀 words", encoding="utf-8")
            completed, result = run_cli(
                "wordcount", "measure", "--file", str(body), "--chapter", "1"
            )

        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(result["schema"], "story-wordcount-measurement/v1")
        self.assertEqual(result["metric"], "visible_words_v1")
        self.assertEqual(result["actual"], 2)
        self.assertEqual(result["status"], "measured")

    def test_wordcount_check_returns_structured_result(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-check-") as directory:
            body = Path(directory) / "chapter.md"
            body.write_text("# Chapter One\n" + words(1020) + ".", encoding="utf-8")
            completed, result = run_cli(
                "wordcount",
                "check",
                "--file",
                str(body),
                "--target",
                "1200",
                "--chapter",
                "1",
                "--case-id",
                "boundary",
            )

        self.assertEqual(completed.returncode, 0, completed.stderr)
        self.assertEqual(result["schema"], "story-wordcount-result/v1")
        self.assertEqual(result["metric"], "visible_words_v1")
        self.assertEqual(result["chapter"], "1")
        self.assertEqual(result["case_id"], "boundary")
        self.assertEqual(result["actual"], 1020)
        self.assertEqual(result["status"], "borderline")
        self.assertEqual(result["internal_band"], {"min": 1056, "max": 1344, "status": "fail"})
        self.assertEqual(result["user_band"], {"min": 1020, "max": 1380, "status": "pass"})

    def test_cli_errors_are_json_and_nonzero(self) -> None:
        completed, result = run_cli("wordcount", "check", "--file", "missing.md", "--target", "1200")
        self.assertEqual(completed.returncode, 2)
        self.assertEqual(result["status"], "invalid")
        self.assertEqual(result["invalid_reason"], "INVALID_FILE")

        completed, result = run_cli("unknown-command")
        self.assertEqual(completed.returncode, 2)
        self.assertEqual(result["invalid_reason"], "INVALID_ARGUMENT")

    def test_imported_and_authored_outlines_use_the_same_metric(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-imported-") as directory:
            root = Path(directory)
            outline_text = "- Word target: 1200 words\n- Word metric: visible_words_v1\n"
            target = storyctl.target_from_outline(outline_text)
            self.assertEqual(target, 1200)
            imported = root / "chapter-001.md"
            imported.write_text("# Chapter One\n" + words(1200) + ".", encoding="utf-8")
            authored = root / "chapter-002.md"
            authored.write_text("# Chapter Two\n" + words(1100) + ".", encoding="utf-8")

            completed, result = run_cli(
                "wordcount", "check", "--file", str(imported), "--target", str(target), "--chapter", "1"
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            self.assertEqual(result["status"], "internal_pass")
            self.assertEqual(result["target"], result["actual"])

            completed, result = run_cli(
                "wordcount", "check", "--file", str(authored), "--target", str(target), "--chapter", "2"
            )
            self.assertEqual(completed.returncode, 0, completed.stderr)
            self.assertEqual(result["status"], "internal_pass")
            self.assertNotEqual(result["target"], result["actual"])


def _init_tracking(project: Path, *, title: str = "Test Book") -> None:
    storyctl._tracking_module().initialize(
        project,
        make_tracking_init(book_title=title),
    )


class ToolFailureTests(unittest.TestCase):
    """A crashed detector or broken output must not pass the chapter: always tool_unavailable (exit 3)."""

    def _quality_with(self, script: str, returncode: int, stdout: str) -> dict[str, object]:
        with tempfile.TemporaryDirectory(prefix="storyctl-tool-") as directory:
            outline = write_text(Path(directory) / "outline/chapter-001.md", "- Word target: 1000 words\n")
            body = write_text(
                Path(directory) / "manuscript/chapter-001-test.md",
                "## Chapter 1 Test\nHe pushed the door open; nobody was inside.\n",
            )
            code = (
                'const path = require("path");'
                'const mod = require(process.argv[1]);'
                'const orig = mod._hooks.runNodeScript;'
                'const targetScript = process.argv[2];'
                'const rc = Number(process.argv[3]);'
                'const out = process.argv[4];'
                'mod._hooks.runNodeScript = (scriptPath, args) => {'
                '  if (path.basename(scriptPath) === targetScript) return { status: rc, stdout: out, stderr: "boom" };'
                '  return orig(scriptPath, args);'
                '};'
                'process.stdout.write(JSON.stringify(mod.checkBlockingQuality(process.argv[5], process.argv[6])));'
            )
            return node_eval(code, STORYCTL_PATH, script, returncode, stdout, outline, body, parse_json=True)

    @unittest.skipUnless(shutil.which("node"), "node absent")
    def test_unparseable_detector_output_is_tool_unavailable(self) -> None:
        for script in ("check-ai-patterns.js", "check-degeneration.js"):
            for returncode, stdout in ((1, "Segmentation fault"), (0, ""), (1, '{"findings": "x"}')):
                quality = self._quality_with(script, returncode, stdout)
                self.assertEqual(quality["status"], "unavailable", (script, returncode, stdout, quality))
                self.assertIn(script, [row["tool"] for row in quality["tool_errors"]])
        self.assertEqual(storyctl._check_status({"status": "internal_pass"}, quality), "tool_unavailable")
        self.assertEqual(storyctl.CHECK_EXIT_CODES["tool_unavailable"], 3)

    @unittest.skipUnless(shutil.which("node"), "node absent")
    def test_punctuation_crash_is_tool_unavailable_not_blocked(self) -> None:
        crashed = self._quality_with("normalize-punctuation.js", 2, "")
        self.assertEqual(crashed["status"], "unavailable", crashed)
        self.assertEqual(crashed["blocking_findings"], [], crashed)
        unnormalized = self._quality_with("normalize-punctuation.js", 1, "x.md:1:1: ascii-comma: halfwidth comma")
        self.assertEqual(unnormalized["status"], "fail", unnormalized)
        self.assertEqual(unnormalized["blocking_findings"][0]["type"], "PUNCTUATION_NOT_NORMALIZED")

    @unittest.skipUnless(shutil.which("node"), "node absent")
    def test_outline_copy_crash_is_tool_unavailable_not_advisory(self) -> None:
        crashed = self._quality_with("check-outline-copy.js", 2, "")
        self.assertEqual(crashed["status"], "unavailable", crashed)
        self.assertEqual(crashed["advisories"], [], crashed)
        self.assertEqual(crashed["tool_errors"][0]["type"], "TOOL_ERROR", crashed)
        self.assertEqual(crashed["tool_errors"][0]["tool"], "check-outline-copy.js", crashed)
        self.assertEqual(storyctl._check_status({"status": "internal_pass"}, crashed), "tool_unavailable")
        overlap = self._quality_with("check-outline-copy.js", 1, "Found 1 overlap with the outline")
        self.assertEqual(overlap["status"], "pass", overlap)
        self.assertEqual(overlap["tool_errors"], [], overlap)
        self.assertEqual(overlap["advisories"][0]["type"], "OUTLINE_COPY_REVIEW", overlap)
        # --plain must not mislabel OUTLINE_COPY_REVIEW as AI-sounding.
        plain_text = "\n".join(storyctl.plain_report({
            "chapter": 1,
            "status": "ready",
            "length": {"actual": 2200, "status": "internal_pass", "user_band": {"min": 1870, "max": 2530}},
            "quality": overlap,
            "fragmentation": {},
        }))
        self.assertIn("1 overlaps with the outline to review", plain_text)
        self.assertNotIn("AI-sounding", plain_text)


class OutlineRangeOverrideTests(unittest.TestCase):
    def _project(self, directory: str, range_line: str) -> Path:
        project = Path(directory)
        (project / "outline").mkdir()
        (project / "manuscript").mkdir()
        (project / "outline/chapter-001.md").write_text(
            "- Word target: 2300 words\n- Word metric: visible_words_v1\n" + range_line, encoding="utf-8"
        )
        (project / "manuscript/chapter-001-test.md").write_text("# Chapter One\n" + words(2100) + ".", encoding="utf-8")
        _init_tracking(project)
        return project

    def test_cli_range_overrides_a_malformed_outline_range(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-range-override-") as directory:
            project = self._project(directory, "- Word range: 2600-2000\n")
            completed, result = run_cli("chapter", "check", "--project", str(project), "--chapter", "1")
            self.assertEqual(completed.returncode, 2, completed.stdout)
            self.assertEqual(result["error_code"], "CHECK_FAILED")
            completed, result = run_cli(
                "chapter", "check", "--project", str(project), "--chapter", "1",
                "--min-chars", "2000", "--max-chars", "2600",
            )
            self.assertNotEqual(result.get("status"), "error", result)
            self.assertEqual(result["length"]["band_source"], "author")
            self.assertEqual(result["length"]["user_band"]["min"], 2000)
            segment = project / "segment.md"
            segment.write_text("# Segment\n" + words(900), encoding="utf-8")
            completed, result = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "1",
                "--min-chars", "2000", "--max-chars", "2600",
            )
            self.assertEqual(completed.returncode, 0, completed.stdout)
            self.assertEqual(result["remaining_user_range"], {"min": 1100, "max": 1700})

    def test_checkpoint_reads_target_and_author_range_from_outline(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-checkpoint-outline-") as directory:
            project = self._project(directory, "- Word range: 2000-2600\n")
            segment = project / "segment.md"
            segment.write_text("# Segment\n" + words(900), encoding="utf-8")
            completed, result = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "1",
            )
            self.assertEqual(completed.returncode, 0, completed.stdout)
            self.assertEqual(result["target"], 2300)
            self.assertEqual(result["band_source"], "author")
            self.assertEqual(result["remaining_user_range"], {"min": 1100, "max": 1700})
            # CLI bounds take priority over the outline; an outline without a range falls back to the default band.
            completed, result = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "1",
                "--min-chars", "2100", "--max-chars", "2500",
            )
            self.assertEqual(result["remaining_user_range"], {"min": 1200, "max": 1600})
            (project / "outline/chapter-001.md").write_text(
                "- Word target: 2300 words\n- Word metric: visible_words_v1\n", encoding="utf-8"
            )
            completed, result = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "1",
            )
            self.assertEqual(result["band_source"], "default")
            completed, result = run_cli("wordcount", "checkpoint", "--file", str(segment))
            self.assertEqual(completed.returncode, 2)
            self.assertEqual(result["invalid_reason"], "INVALID_ARGUMENT")
            completed, result = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "9",
            )
            self.assertEqual(completed.returncode, 2)
            self.assertEqual(result["invalid_reason"], "INVALID_OUTLINE")


class FragmentationTests(unittest.TestCase):
    def test_short_paragraphs_count_dialogue_and_sentences_skip_quotes(self) -> None:
        text = (
            "## Chapter 1: Rainy Night\n"
            "“Who was here?”\n"
            "He leaned the umbrella against the door, rain running down its ribs and pooling on the floor. He stared at the puddle for a long time.\n"
            "Nobody answered.\n"
        )
        result = storyctl.fragmentation(text)
        # Lines starting with # do not count as paragraphs; dialogue paragraphs do.
        self.assertEqual(result["paragraphs"], 3)
        self.assertEqual(result["short_paragraphs"], 2)
        self.assertAlmostEqual(result["short_paragraph_ratio"], 0.667)
        # Strip the quote, split on .!?…, and count words per sentence: 17, 9, 2 → median 9.
        self.assertEqual(result["narrative_sentences"], 3)
        self.assertEqual(result["narrative_sentence_median"], 9)
        self.assertEqual(result["human_reference"]["short_paragraph_ratio"], 0.35)
        self.assertEqual(result["human_reference"]["narrative_sentence_median"], 14)
        self.assertEqual(result["human_reference"]["short_paragraph_range"], [0.15, 0.6])
        self.assertEqual(result["human_reference"]["narrative_sentence_range"], [9, 22])
        # Straight double quotes and curly quotes are stripped alike; unpunctuated lines break per line without joining.
        unpunctuated = storyctl.fragmentation('## Chapter 1\n"Don\'t move!" He pushed the door open.\nThe room was pitch dark.\n“Run!” She turned and ran... without looking back.\n')
        self.assertEqual(unpunctuated["narrative_sentences"], 4)
        # Complete HTML comments are stripped linearly and do not count as paragraphs/sentences; unclosed comments do not truncate following text.
        closed_comment = storyctl.fragmentation(
            "## Chapter 1\n<!-- deslop: skip -->\nHe pushed the door open.\n<!-- multiline\nnote -->\nThe room was pitch dark.\n"
        )
        self.assertEqual(closed_comment["paragraphs"], 2)
        self.assertEqual(closed_comment["narrative_sentences"], 2)
        unclosed_comment = storyctl.fragmentation(
            "## Chapter 1\n<!-- deslop: skip -->\nHe pushed the door open.\n<!-- unclosed note\nThe room was pitch dark.\n"
        )
        self.assertEqual(unclosed_comment["paragraphs"], 3)

    def test_plain_report_speaks_plainly_and_never_blocks_on_fragmentation(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-plain-") as directory:
            project = Path(directory)
            (project / "outline").mkdir()
            (project / "manuscript").mkdir()
            (project / "outline/chapter-001.md").write_text(
                "- Word target: 1000 words\n- Word metric: visible_words_v1\n", encoding="utf-8")
            (project / "manuscript/chapter-001-test.md").write_text("# Chapter One\n" + "Short.\n" * 10, encoding="utf-8")
            _init_tracking(project)
            result = storyctl.chapter_check_with_pass_quality(project, 1)
            lines = storyctl.plain_report(result)
            text = "\n".join(lines)
            self.assertIn("the author needs to decide", lines[0])
            self.assertIn("words short of the range", text)
            self.assertIn("Short paragraphs (18 words or fewer) make up 100% (human average about 35%, most chapters 15%–60%)", text)
            self.assertIn("for reference only; never a gate", text)
            for jargon in ("needs_decision", "blocking", "status", "advisory"):
                self.assertNotIn(jargon, text)
            completed = run_node(STORYCTL_PATH, "chapter", "check", "--project", project, "--chapter", "9", "--plain")
            self.assertEqual(completed.returncode, 2)
            self.assertIn("Chapter 9 has no outline", completed.stdout)

    def test_prose_balance_counts_narrative_channels_and_never_blocks(self) -> None:
        text = (
            "## Chapter 1: The Reckoning\n"
            "“I'm watching your fingers because I know your plan!”\n"
            "He reached for the old ledger on the table, his thumb rubbing the cover.\n"
            "It's not worth making a scene now, because the east wing still doesn't have the warehouse keys.\n"
            "The rain outside kept getting heavier.\n"
        )
        balance = storyctl.prose_balance(text)
        self.assertEqual(balance["narrative_sentences"], 3)
        self.assertEqual(balance["body_action_sentences"], 1)
        self.assertAlmostEqual(balance["body_action_sentence_ratio"], 0.333)
        self.assertEqual(balance["thought_causal_sentences"], 1)
        self.assertAlmostEqual(balance["thought_causal_sentence_ratio"], 0.333)
        self.assertEqual(balance["human_reference"]["body_action_sentence_ratio"], 0.12)
        self.assertEqual(balance["human_reference"]["thought_causal_sentence_ratio"], 0.15)

        with tempfile.TemporaryDirectory(prefix="storyctl-balance-") as directory:
            project = Path(directory)
            (project / "outline").mkdir()
            (project / "manuscript").mkdir()
            (project / "outline/chapter-001.md").write_text(
                "- Word target: 150 words\n- Word metric: visible_words_v1\n", encoding="utf-8")
            skewed = "# Chapter One\n" + "\n".join(
                f"He reached for the corner of the desk the {i}th time, his gaze fixed on the cup." for i in range(1, 10)
            ) + "\n"
            (project / "manuscript/chapter-001-test.md").write_text(skewed, encoding="utf-8")
            _init_tracking(project)
            result = storyctl.chapter_check_with_pass_quality(project, 1)
            self.assertEqual(result["status"], "ready")
            self.assertEqual(result["prose_balance"]["body_action_sentence_ratio"], 1.0)
            self.assertEqual(result["prose_balance"]["thought_causal_sentence_ratio"], 0.0)
            plain = "\n".join(storyctl.plain_report(result))
            self.assertIn("Action and inner voice (for reference only; never a gate)", plain)
            self.assertIn("action is dense and inner stakes are thin", plain)
            for jargon in ("needs_decision", "blocking", "status", "advisory", "prose_balance"):
                self.assertNotIn(jargon, plain)

    def test_vertical_screen_paragraph_metrics_and_help(self) -> None:
        # Vertical-screen paragraph metrics (paragraph_median_words / paragraphs_over_60): drop frontmatter, headings,
        # dividers, and closed HTML comments; count only body paragraphs; informational metrics never block.
        long_para = "He stared at the ledger and checked every entry from the March grain purchases through the autumn shipping losses, and the longer he counted the clearer it became that the east wing had never planned to hand over the warehouse, but had only waited for tonight to close the books and pin the entire shortfall on him and force him to surrender the seal and the keys."
        second = "He pushed the door open and turned the lock."
        text = (
            "---\n"
            "title: Chapter One Test\n"
            "---\n"
            "# Chapter One Test\n"
            "<!-- deslop: skip -->\n"
            "Short line.\n"
            "---\n"
            f"{second}\n"
            "***\n"
            f"{long_para}\n"
        )
        frag = storyctl.fragmentation(text)
        self.assertEqual(frag["paragraphs"], 3)
        self.assertEqual(frag["paragraph_median_words"], 9)
        self.assertEqual(frag["paragraphs_over_60"], 1)

        # Empty body returns null median and 0 over-60 count.
        empty_frag = storyctl.fragmentation("# Chapter One Empty\n<!-- comment -->\n---\n")
        self.assertEqual(empty_frag["paragraphs"], 0)
        self.assertIsNone(empty_frag["paragraph_median_words"])
        self.assertEqual(empty_frag["paragraphs_over_60"], 0)

        with tempfile.TemporaryDirectory(prefix="storyctl-vscreen-") as directory:
            project = Path(directory)
            (project / "outline").mkdir()
            (project / "manuscript").mkdir()
            (project / "outline/chapter-001.md").write_text(
                "- Word target: 200 words\n- Word metric: visible_words_v1\n", encoding="utf-8"
            )
            (project / "manuscript/chapter-001-test.md").write_text(text, encoding="utf-8")
            _init_tracking(project)
            result = storyctl.chapter_check_with_pass_quality(project, 1)
            self.assertEqual(result["fragmentation"]["paragraph_median_words"], 9)
            self.assertEqual(result["fragmentation"]["paragraphs_over_60"], 1)
            plain = "\n".join(storyctl.plain_report(result))
            self.assertIn("Paragraph median 9 words, 1 long paragraph over 60 words", plain)
            for jargon in ("paragraph_median_chars", "paragraphs_over_100"):
                self.assertNotIn(jargon, plain)

        for flag in ("--help", "-h"):
            completed = run_node(STORYCTL_PATH, flag, cwd=ROOT)
            self.assertEqual(completed.returncode, 0, completed.stderr)
            self.assertIn("storyctl.js", completed.stdout)
            self.assertEqual(completed.stderr, "")

    def test_range_outline_files_slice_target_and_pass_chapter_check(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-range-outline-") as directory:
            project = Path(directory)
            (project / "outline").mkdir()
            (project / "manuscript").mkdir()
            range_outline = (
                "## Chapters 1-5 Outline\n\n"
                "### Chapter 1: Arrival in the Capital\n"
                "- Word target: 2200 words\n"
                "- Word range: 2000-2500\n\n"
                "### Chapter 2: Night Search of the Warehouse\n"
                "- Word target: 2400 words\n\n"
                "### Chapter 003: The Public Hearing\n"
                "- Word target: 2600 words\n"
            )
            (project / "outline/chapter-001-005.md").write_text(range_outline, encoding="utf-8")
            from _test_helpers import english_filler

            (project / "manuscript/chapter-002-night-search.md").write_text(
                "# Chapter 2: Night Search of the Warehouse\n"
                + english_filler(2200),
                encoding="utf-8",
            )
            _init_tracking(project)

            completed, result = run_cli("chapter", "check", "--project", str(project), "--chapter", "2")
            self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)
            self.assertEqual(result["length"]["target"], 2400)
            self.assertEqual(result["length"]["band_source"], "default")

            # wordcount checkpoint also resolves target and author range from the range outline
            segment = project / "segment.md"
            segment.write_text("# Segment\n" + words(900), encoding="utf-8")
            cp_proc, cp_res = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "1"
            )
            self.assertEqual(cp_proc.returncode, 0, cp_proc.stdout + cp_proc.stderr)
            self.assertEqual(cp_res["target"], 2200)
            self.assertEqual(cp_res["band_source"], "author")
            self.assertEqual(cp_res["user_band"], {"min": 2000, "max": 2500})

            # A missing chapter section inside a range outline fails cleanly (never reads the whole file).
            miss_proc, miss_res = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "4"
            )
            self.assertEqual(miss_proc.returncode, 2)
            self.assertEqual(miss_res["invalid_reason"], "INVALID_OUTLINE")

            # A single-chapter outline file takes precedence over a range outline covering the same chapter.
            (project / "outline/chapter-002.md").write_text(
                "### Chapter 2: Night Search of the Warehouse\n- Word target: 2350 words\n", encoding="utf-8"
            )
            cp2_proc, cp2_res = run_cli(
                "wordcount", "checkpoint", "--file", str(segment), "--project", str(project), "--chapter", "2"
            )
            self.assertEqual(cp2_proc.returncode, 0, cp2_proc.stdout + cp2_proc.stderr)
            self.assertEqual(cp2_res["target"], 2350)

    def test_campaign4_readonly_check_without_tracking_and_allow_gap_strict(self) -> None:
        with tempfile.TemporaryDirectory(prefix="storyctl-c4-") as directory:
            project = Path(directory)
            (project / "outline").mkdir()
            (project / "manuscript").mkdir()
            (project / "outline/chapter-001.md").write_text(
                "### Chapter 1: Trial Run\n- Word target: 2000 words\n", encoding="utf-8"
            )
            (project / "manuscript/chapter-001-trial.md").write_text(
                "# Chapter 1: Trial Run\n\n" + "".join(
                    f"The batch {i} manifest lay on the corner of the desk, and he checked every figure before signing the receipt.\n"
                    for i in range(1, 101)
                ),
                encoding="utf-8",
            )
            # 1) Read-only chapter check degrades with a clear notice when _tracking-state.json is not initialized.
            completed, result = run_cli("chapter", "check", "--project", str(project), "--chapter", "1")
            self.assertEqual(completed.returncode, 0, completed.stdout + completed.stderr)
            self.assertTrue(result.get("tracking_state_missing"))
            self.assertIsNone(result["state_revision"])

            # 2) tracking_commit.js init --help returns 0, and an invalid schema_version reports the expected version.
            help_run = run_node(TRACKING_PATH, "init", "--help")
            self.assertEqual(help_run.returncode, 0, help_run.stderr)
            bad_init = write_json(project / "bad_init.json", {"schema_version": 4, "book_title": "Test"})
            bad_run = run_node(TRACKING_PATH, "init", "--project", project, "--input", bad_init)
            self.assertNotEqual(bad_run.returncode, 0)
            self.assertIn("schema_version=1", bad_run.stderr + bad_run.stdout)

            # 3) An --allow-gap skip persists skipped_chapters; check --strict passes with no warnings.
            _init_tracking(project)
            draft5 = project / "tx5.json"
            d_run = run_node(TRACKING_PATH, "draft", "--project", project, "--chapter", "5", "--allow-gap", "--out", draft5)
            self.assertEqual(d_run.returncode, 0, d_run.stderr)
            tx = read_json(draft5)
            tx["chapter_title"] = "Cross-volume skip"
            tx["delta"]["result"] = "Skipped to chapter 5 to advance the main plot."
            tx["context"]["position"]["story_time"] = "Day 5"
            tx["context"]["position"]["scene"] = "Dock"
            write_json(draft5, tx)
            c_run = run_node(TRACKING_PATH, "commit", "--project", project, "--input", draft5, "--allow-gap")
            self.assertEqual(c_run.returncode, 0, c_run.stderr)
            strict_run = run_node(TRACKING_PATH, "check", "--project", project, "--strict")
            self.assertEqual(strict_run.returncode, 0, strict_run.stdout + strict_run.stderr)
            state = read_json(project / "tracking/_tracking-state.json")
            self.assertEqual(state.get("skipped_chapters"), [1, 2, 3, 4])

    def test_ws4_prose_balance_telemetry_and_camera_report_advisory(self) -> None:
        # 1) Balanced human-style prose: new telemetry fields present, no advisory warning.
        balanced_lines = [
            "# Chapter 1: The Audit",
            "“Show me the old receipts. Don't dance around it.” She spoke flatly.",
            "Actually, she had already worked out the numbers, because the east wing had stalled this account for six months, so she finally laid it out tonight, anyway.",
            "“What's the rush? The clerk is still checking the books.” The steward smiled.",
            "Even so, he couldn't hide the panic in his face, though the missing stock could never be covered up, and luckily she had kept the backup invoices.",
        ] * 6
        bal = storyctl.prose_balance("\n".join(balanced_lines))
        self.assertIsNotNone(bal["pure_narr_median"])
        self.assertIsNotNone(bal["dlg_para_median"])
        self.assertGreater(bal["narr_conn_per_1k"], 10.0)
        self.assertGreater(bal["tc_ba_ratio"], 1.0)
        self.assertIsNone(bal["advisory"])

        # 2) Camera-report imbalanced long chapter: triggers non-blocking advisory + warnings + plain report.
        camera_lines = ["# Chapter 1: Camera Report"]
        for i in range(1, 20):
            camera_lines.append(
                f"On beat {i} he reached for the ledger on the desk, flipped two pages, pressed his thumb on the edge, stared at the doorframe without a word, and walked to the window."
            )
            if i % 3 == 0:
                camera_lines.append(f"“We'll settle entry {i} tomorrow,” the other said.")
        camera_text = "\n".join(camera_lines) + "\n"
        skew_bal = storyctl.prose_balance(camera_text)
        self.assertGreaterEqual(skew_bal["pure_narr_median"], 25)
        self.assertIsNotNone(skew_bal["dlg_para_median"])
        self.assertEqual(skew_bal["narr_conn_per_1k"], 0)
        self.assertLess(skew_bal["tc_ba_ratio"], 0.25)
        self.assertIsNotNone(skew_bal["advisory"])
        self.assertEqual(skew_bal["advisory"]["level"], "advisory")
        self.assertIn("Narration is mostly flat action beats", skew_bal["advisory"]["message"])

        with tempfile.TemporaryDirectory(prefix="storyctl-ws4-") as directory:
            project = Path(directory)
            (project / "outline").mkdir()
            (project / "manuscript").mkdir()
            (project / "outline/chapter-001.md").write_text(
                "- Word target: 600 words\n- Word metric: visible_words_v1\n", encoding="utf-8"
            )
            (project / "manuscript/chapter-001-camera-report.md").write_text(camera_text, encoding="utf-8")
            _init_tracking(project)
            result = storyctl.chapter_check_with_pass_quality(project, 1)
            self.assertEqual(result["status"], "ready")
            self.assertEqual(len(result.get("warnings", [])), 1)
            self.assertEqual(result["warnings"][0]["level"], "advisory")
            self.assertIn("Narration is mostly flat action beats", result["warnings"][0]["message"])
            plain = "\n".join(storyctl.plain_report(result))
            self.assertIn("Narration is mostly flat action beats", plain)
            self.assertIn("Pure narration paragraph median", plain)
            self.assertIn("Dialogue paragraph median", plain)
            for jargon in ("advisory", "prose_balance", "tc_ba_ratio", "camera-report-telegraph"):
                self.assertNotIn(jargon, plain)


if __name__ == "__main__":
    unittest.main()
