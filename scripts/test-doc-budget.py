#!/usr/bin/env python3
"""Behavior regressions for the hot-path document budget CLI."""

from __future__ import annotations

import re
import subprocess
import tempfile
import unittest
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import REPO_ROOT, SCRIPTS_DIR, read_json, run_node, write_files, write_json

CHECKER = SCRIPTS_DIR / "check-doc-budget.mjs"


class DocBudgetCliTests(unittest.TestCase):
    def run_checker(self, files: dict[str, str], manifest: dict) -> subprocess.CompletedProcess[str]:
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            write_files(root, files)
            manifest_path = write_json(root / "budget.json", manifest)
            return run_node(CHECKER, "--root", root, "--manifest", manifest_path, merge_stderr=True)

    def test_computes_non_whitespace_sum_for_group_only_files(self) -> None:
        result = self.run_checker(
            {"a.md": "A B\nC", "nested/b.md": "1\t2 3 4"},
            {
                "files": [{"path": "a.md", "budget": 3, "why": "fixture"}],
                "paths": [{"label": "fixture route", "budget": 7, "files": ["a.md", "nested/b.md"]}],
            },
        )
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertRegex(result.stdout, re.compile(r"\b7\s*/\s*7\s+0\s+fixture route\s+\[ok\]"))

    def test_path_ceiling_blocks_branch_over_limit_unless_exempt(self) -> None:
        files = {"base.md": "A" * 6, "big.md": "B" * 5}
        paths = [
            {"label": "writing", "files": ["base.md"],
             "branches": [{"label": "plain", "files": [], "budget": 10},
                          {"label": "heavy", "files": ["big.md"], "budget": 10}]},
            {"label": "planning", "budget": 20, "files": ["base.md", "big.md"]},
        ]
        over = self.run_checker(files, {"files": [], "paths": paths,
                                        "path_ceiling": {"limit": 10, "exempt": ["planning"], "why": "fixture"}})
        self.assertEqual(over.returncode, 1, over.stdout)
        self.assertIn('path "writing (heavy)" exceeds hard ceiling 10 chars (actual 11, budget 10)', over.stdout)
        self.assertNotIn('writing (plain)" exceeds hard ceiling', over.stdout)
        self.assertNotIn('path "planning" exceeds hard ceiling', over.stdout)
        self.assertIn("planning  [ok, ceiling-exempt]", over.stdout)

        # Budget values themselves may not exceed the ceiling either: even when actual usage is under, an oversized budget is blocked.
        loose = self.run_checker(files, {"files": [], "paths": [{"label": "w", "budget": 11, "files": ["base.md"]}],
                                         "path_ceiling": {"limit": 10, "exempt": [], "why": "fixture"}})
        self.assertEqual(loose.returncode, 1, loose.stdout)
        self.assertIn('path "w" exceeds hard ceiling 10 chars (actual 6, budget 11)', loose.stdout)

    def test_path_ceiling_rejects_unknown_exempt_label(self) -> None:
        result = self.run_checker({"a.md": "A"}, {"files": [], "paths": [{"label": "w", "budget": 5, "files": ["a.md"]}],
                                                   "path_ceiling": {"limit": 10, "exempt": ["Nope"], "why": "fixture"}})
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("path_ceiling.exempt lists an unknown path: Nope", result.stdout)

    def test_agent_path_counts_preloaded_skill(self) -> None:
        agent = "skills/story-setup/references/templates/agents/w.md"
        result = self.run_checker(
            {agent: "---\nname: w\nskills: [pre]\n---\nBody", "skills/pre/SKILL.md": "Pre", "r.md": "Ref"},
            {"files": [], "paths": [{"label": "writer call", "agent": agent, "budget": 100, "files": ["r.md"]}]},
        )
        self.assertEqual(result.returncode, 0, result.stdout)
        # Whole template stripped + reference 3 chars + preloaded SKILL 3 chars
        weight = len("---name:wskills:[pre]---Body") + len("Ref") + len("Pre")
        self.assertRegex(result.stdout, re.compile(rf"\b{weight}\s*/\s*100\b.*writer call"))

    def test_preloading_agent_without_agent_path_fails(self) -> None:
        agent = "skills/story-setup/references/templates/agents/w.md"
        result = self.run_checker(
            {agent: "---\nname: w\nskills: [pre]\n---\nBody", "skills/pre/SKILL.md": "Pre"},
            {"files": [], "paths": []},
        )
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("preloads pre but has no registered agent path", result.stdout)

    def test_block_list_preload_is_counted_too(self) -> None:
        agent = "skills/story-setup/references/templates/agents/w.md"
        result = self.run_checker(
            {agent: "---\nname: w\nskills:\n  - pre\n---\nBody", "skills/pre/SKILL.md": "Pre"},
            {"files": [], "paths": []},
        )
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("preloads pre but has no registered agent path", result.stdout)

    def test_unreadable_preload_form_fails(self) -> None:
        agent = "skills/story-setup/references/templates/agents/w.md"
        result = self.run_checker({agent: "---\nname: w\nskills: pre\n---\nBody"}, {"files": [], "paths": []})
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("unrecognized skills preload form", result.stdout)

    def test_fails_when_path_sum_exceeds_budget(self) -> None:
        result = self.run_checker(
            {"a.md": "abc", "b.md": "1234"},
            {
                "files": [],
                "paths": [{"label": "overflow route", "budget": 6, "files": ["a.md", "b.md"]}],
            },
        )
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn('path "overflow route" is over budget by 1 chars (7 > 6)', result.stdout)

    def test_computes_each_branch_with_shared_files(self) -> None:
        result = self.run_checker(
            {"common.md": "abc", "left.md": "1234", "right.md": "A B"},
            {
                "files": [],
                "paths": [
                    {
                        "label": "branched route",
                        "files": ["common.md"],
                        "branches": [
                            {"label": "left", "budget": 7, "files": ["left.md"]},
                            {"label": "right", "budget": 5, "files": ["right.md"]},
                        ],
                    }
                ],
            },
        )
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertRegex(result.stdout, re.compile(r"\b7\s*/\s*7\s+0\s+branched route \(left\)\s+\[ok\]"))
        self.assertRegex(result.stdout, re.compile(r"\b5\s*/\s*5\s+0\s+branched route \(right\)\s+\[ok\]"))

    def stacking_manifest(self, slots: list[list[str]], budget: int = 12) -> dict:
        return {
            "files": [],
            "path_ceiling": {"limit": 12, "exempt": [], "why": "fixture"},
            "paths": [{
                "label": "solo",
                "files": ["base.md"],
                "branches": [
                    {"label": "tech-a", "budget": 12, "files": ["tech-a.md"]},
                    {"label": "tech-b", "budget": 12, "files": ["tech-b.md"]},
                    {"label": "fallback", "budget": 12, "files": ["fallback.md"]},
                ],
                "stacking": {"budget": budget, "slots": slots},
            }],
        }

    STACK_FILES = {"base.md": "B" * 5, "tech-a.md": "A" * 4, "tech-b.md": "C" * 3, "fallback.md": "D" * 4}

    def test_stacking_checks_the_worst_combination_of_co_occurring_branches(self) -> None:
        # Each branch alone stays within 12 (9/8/9), but tech and fallback stack in one call: 5+4+4=13.
        over = self.run_checker(self.STACK_FILES, self.stacking_manifest([["tech-a", "tech-b"], ["fallback"]]))
        self.assertEqual(over.returncode, 1, over.stdout)
        self.assertIn('path "solo (worst stacking: tech-a + fallback)" exceeds hard ceiling 12 chars (actual 13, budget 12)', over.stdout)
        # Mutation: treating the same branches as exclusive (no stacking registered) lets it pass - that is the hole stacking semantics closes.
        exclusive = self.stacking_manifest([])
        del exclusive["paths"][0]["stacking"]
        self.assertEqual(self.run_checker(self.STACK_FILES, exclusive).returncode, 0)
        # Mutation: two techniques in the same slot are exclusive, so they do not all count; splitting into two slots does.
        same_slot = self.run_checker(self.STACK_FILES, self.stacking_manifest([["tech-a", "tech-b"]]))
        self.assertEqual(same_slot.returncode, 0, same_slot.stdout)
        self.assertRegex(same_slot.stdout, re.compile(r"\b9\s*/\s*12\s+3\s+solo \(worst stacking: tech-a\)"))
        split = self.run_checker(self.STACK_FILES, self.stacking_manifest([["tech-a"], ["tech-b"]], budget=11))
        self.assertEqual(split.returncode, 1, split.stdout)
        self.assertIn('path "solo (worst stacking: tech-a + tech-b)" is over budget by 1 chars (12 > 11)', split.stdout)

    def test_stacking_counts_a_shared_file_once(self) -> None:
        files = {**self.STACK_FILES, "fallback.md": "A" * 1}
        manifest = self.stacking_manifest([["tech-a"], ["fallback"]])
        manifest["paths"][0]["branches"][2]["files"] = ["tech-a.md", "fallback.md"]
        result = self.run_checker(files, manifest)
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertRegex(result.stdout, re.compile(r"\b10\s*/\s*12\s+2\s+solo \(worst stacking: tech-a \+ fallback\)"))

    def test_stacking_rejects_unknown_or_repeated_branch(self) -> None:
        unknown = self.run_checker(self.STACK_FILES, self.stacking_manifest([["tech-c"]]))
        self.assertEqual(unknown.returncode, 1, unknown.stdout)
        self.assertIn('path "solo": stacking lists an unknown branch: tech-c', unknown.stdout)
        repeated = self.run_checker(self.STACK_FILES, self.stacking_manifest([["tech-a"], ["tech-a"]]))
        self.assertEqual(repeated.returncode, 1, repeated.stdout)
        self.assertIn("appears in two slots", repeated.stdout)

    def test_section_anchor_counts_only_that_section(self) -> None:
        doc = "# Manual\nPreface\n## Decision routing\nRoute\n### Detail\nDetail\n```\n## Not a heading inside fence\n```\n## Second section\nLong enough text\n"
        result = self.run_checker(
            {"m.md": doc},
            {"files": [], "paths": [{"label": "section reads", "budget": 100,
                                     "files": ["m.md#Decision routing", "m.md#Second section"]}]},
        )
        self.assertEqual(result.returncode, 0, result.stdout)
        routed = len(re.sub(r"\s", "", "## Decision routing\nRoute\n### Detail\nDetail\n```\n## Not a heading inside fence\n```"))
        second = len(re.sub(r"\s", "", "## Second section\nLong enough text"))
        self.assertRegex(result.stdout, re.compile(rf"\b{routed + second}\s*/\s*100\b.*section reads"))
        # When the whole file and its sections appear in one call, sections are not counted twice.
        whole = self.run_checker(
            {"m.md": doc},
            {"files": [], "paths": [{"label": "whole read", "budget": 100, "files": ["m.md", "m.md#Second section"]}]},
        )
        whole_weight = len(re.sub(r"\s", "", doc))
        self.assertRegex(whole.stdout, re.compile(rf"\b{whole_weight}\s*/\s*100\b.*whole read"))
        missing = self.run_checker(
            {"m.md": doc},
            {"files": [], "paths": [{"label": "typo", "budget": 100, "files": ["m.md#Missing section"]}]},
        )
        self.assertEqual(missing.returncode, 1, missing.stdout)
        self.assertIn('path "typo": registered section not found: m.md#Missing section', missing.stdout)

    def test_generated_brief_is_measured_by_running_its_script(self) -> None:
        script = "import json, sys\nassert sys.argv[1] == '--project'\nprint(json.dumps({'characters': int(sys.argv[3])}))\n"
        ok = self.run_checker(
            {"gen.py": script, "a.md": "AB"},
            {"files": [], "paths": [{"label": "task pack", "budget": 50, "files": ["a.md"],
                                     "generated": [{"script": "gen.py", "args": ["40"]}]}]},
        )
        self.assertEqual(ok.returncode, 0, ok.stdout)
        self.assertRegex(ok.stdout, re.compile(r"\b42\s*/\s*50\s+8\s+task pack"))
        broken = self.run_checker(
            {"gen.py": "import sys\nsys.exit(2)\n"},
            {"files": [], "paths": [{"label": "task pack", "budget": 50, "files": [],
                                     "generated": [{"script": "gen.py", "args": []}]}]},
        )
        self.assertEqual(broken.returncode, 1, broken.stdout)
        self.assertIn("did not return characters (exit 2)", broken.stdout)

    def test_path_ceiling_limit_must_be_a_positive_number(self) -> None:
        for limit in (None, 0, -5, "35000"):
            ceiling = {"exempt": [], "why": "fixture"}
            if limit is not None:
                ceiling["limit"] = limit
            result = self.run_checker({"a.md": "A"}, {"files": [], "path_ceiling": ceiling,
                                                       "paths": [{"label": "w", "budget": 5, "files": ["a.md"]}]})
            self.assertEqual(result.returncode, 1, f"{limit}: {result.stdout}")
            self.assertIn("path_ceiling.limit is missing or not a positive number", result.stdout)
        self.assertIn("hard ceiling", result.stdout)

    def test_fails_when_registered_file_is_missing(self) -> None:
        result = self.run_checker(
            {},
            {"files": [{"path": "missing.md", "budget": 10, "why": "fixture"}], "paths": []},
        )
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn("registered budget file does not exist: missing.md", result.stdout)

    def test_fails_when_group_only_file_is_missing(self) -> None:
        result = self.run_checker(
            {"present.md": "abc"},
            {
                "files": [],
                "paths": [{"label": "incomplete route", "budget": 10, "files": ["present.md", "missing.md"]}],
            },
        )
        self.assertEqual(result.returncode, 1, result.stdout)
        self.assertIn('path "incomplete route": registered file does not exist: missing.md', result.stdout)

    def test_repo_long_paths_pin_heaviest_genre_pack(self) -> None:
        manifest = read_json(SCRIPTS_DIR / "doc-budget.json")
        long_dir = REPO_ROOT / "skills" / "story-long-write" / "references" / "genre-styles"
        weights = {
            fp.name: len(re.sub(r"\s+", "", fp.read_text(encoding="utf-8")))
            for fp in long_dir.glob("*.md")
        }
        max_weight = max(weights.values())
        checked = 0
        for entry in manifest.get("paths", []):
            refs = list(entry.get("files", []))
            for branch in entry.get("branches", []):
                refs.extend(branch.get("files", []))
            for ref in refs:
                if "genre-styles/" in ref and ("story-long-write/" in ref or "agent-references/" in ref):
                    name = Path(ref.split("#", 1)[0]).name
                    self.assertIn(name, weights)
                    self.assertEqual(
                        weights[name],
                        max_weight,
                        f"path {entry['label']!r} pins {name} ({weights[name]} nws) < heaviest long pack ({max_weight} nws)",
                    )
                    checked += 1
        self.assertGreaterEqual(checked, 9)


if __name__ == "__main__":
    unittest.main()
