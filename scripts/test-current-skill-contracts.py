#!/usr/bin/env python3
"""Focused regressions for the hard runtime contract pins in lint-repo.py."""

from __future__ import annotations

import tempfile
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import REPO_ROOT, SCRIPTS_DIR, load_py_module, read_json, require, write_files, write_json

VALIDATOR = load_py_module("lint_repo_validator", SCRIPTS_DIR / "lint-repo.py")


def finding_codes(findings: list[object]) -> set[str]:
    return {finding.code for finding in findings}


def repository_manifest() -> object:
    manifest, findings = VALIDATOR.load_manifest(SCRIPTS_DIR / "current-contract.json")
    require(not findings and manifest is not None, f"repository manifest must load: {findings}")
    return manifest


def manifest_with(**overrides: object) -> object:
    raw = read_json(SCRIPTS_DIR / "current-contract.json")
    raw.update(overrides)
    with tempfile.TemporaryDirectory() as tmp:
        manifest, findings = VALIDATOR.load_manifest(write_json(Path(tmp) / "bumped.json", raw))
    require(not findings and manifest is not None, f"bumped manifest must stay well-formed: {findings}")
    return manifest


def flagged_paths(manifest: object, code: str) -> set[str]:
    return {
        finding.path.relative_to(REPO_ROOT).as_posix()
        for finding in VALIDATOR.validate_repository(REPO_ROOT, manifest)
        if finding.code == code and finding.path is not None
    }


def test_manifest_contract() -> None:
    manifest_path = SCRIPTS_DIR / "current-contract.json"
    manifest, findings = VALIDATOR.load_manifest(manifest_path)
    require(not findings and manifest is not None, f"repository manifest should validate: {findings}")
    require(not VALIDATOR.validate_repository(REPO_ROOT, manifest), "real repository contracts must pass")

    raw = read_json(manifest_path)
    with tempfile.TemporaryDirectory() as tmp:
        tmpdir = Path(tmp)
        for name, overrides, expected_code, msg in (
            ("wrong-type.json", {"agents_version": "44"}, "manifest-value-type", "string agents_version must be rejected"),
            ("legacy-topic_decision_phase.json", {"topic_decision_phase": 5}, "manifest-key-unknown", "removed key topic_decision_phase must be rejected"),
            (
                "legacy-required_outline_sections.json",
                {"required_outline_sections": [{"rule": "Story arc", "demo": "Story arc"}]},
                "manifest-key-unknown",
                "removed key required_outline_sections must be rejected",
            ),
            ("dup.json", {"primary_benchmark_artifacts": ["plot/pacing.md", "plot/pacing.md"]}, "manifest-artifact-duplicate", "duplicate primary artifacts must be rejected"),
        ):
            _, f = VALIDATOR.load_manifest(write_json(tmpdir / name, dict(raw, **overrides)))
            require(expected_code in finding_codes(f), msg)


def test_structured_sentinel_contract() -> None:
    manifest = repository_manifest()
    scattered = (
        f"agents_version: {manifest.agents_version}\n"
        f"setup_skill_version: {manifest.setup_skill_version}\n"
        "Narrative text mentions target_cli, resolver_strategy and references_dir.\n"
    )
    require(VALIDATOR.extract_sentinel_fields(scattered) is None, "scattered tokens must not satisfy sentinel block")
    require(
        "setup-sentinel-block"
        in finding_codes(VALIDATOR.sentinel_contract_findings(scattered, manifest, Path("fixture.md"))),
        "missing structured sentinel block must fail",
    )

    structured = f"""
### Step 8: Create the deployment sentinel

- Write the following fields:

```yaml
deployed_at: 2026-07-14T00:00:00Z
agents_version: {manifest.agents_version}
setup_skill_version: {manifest.setup_skill_version}
target_cli: codex
resolver_strategy: project-first
references_dir: .codex/skills/story-setup/references
```
"""
    require(not VALIDATOR.sentinel_contract_findings(structured, manifest, Path("fixture.md")), "well-formed structured sentinel must pass")
    incomplete = structured.replace("target_cli: codex\n", "")
    require(
        "setup-sentinel-fields"
        in finding_codes(VALIDATOR.sentinel_contract_findings(incomplete, manifest, Path("fixture.md"))),
        "missing generated sentinel fields must fail",
    )


def test_upgrading_version_contract() -> None:
    manifest = repository_manifest()
    structured = f"""
## Current version

- `setup_skill_version: {manifest.setup_skill_version}`
- `agents_version: {manifest.agents_version}`

## Next section
"""
    require(not VALIDATOR.upgrading_version_findings(structured, manifest, Path("UPGRADING.md")), "valid UPGRADING passes")
    scattered = f"setup_skill_version: {manifest.setup_skill_version}, agents_version: {manifest.agents_version}"
    require(
        "upgrading-current-version"
        in finding_codes(VALIDATOR.upgrading_version_findings(scattered, manifest, Path("UPGRADING.md"))),
        "scattered version strings must not satisfy current-version bullets",
    )
    stale_step = structured + f"\nConfirm `.story-deployed` has `agents_version: {manifest.agents_version - 1}`.\n"
    require(
        "upgrading-step-version"
        in finding_codes(VALIDATOR.upgrading_version_findings(stale_step, manifest, Path("UPGRADING.md"))),
        "stale agents_version step line must fail",
    )


def test_spawn_agents_version_pin() -> None:
    manifest = repository_manifest()
    stale = f"Read `agents_version: {manifest.agents_version - 1}` from `.story-deployed`.\n"
    require(
        "spawn-agents-version-pin"
        in finding_codes(VALIDATOR.spawn_version_findings(stale, manifest, Path("fixture.md"))),
        "stale agents_version must fail",
    )
    current = f"Read `agents_version: {manifest.agents_version}` from `.story-deployed`.\n"
    require(not VALIDATOR.spawn_version_findings(current, manifest, Path("fixture.md")), "current agents_version pin must pass")
    bumped = manifest_with(agents_version=manifest.agents_version + 1)
    stale_paths = flagged_paths(bumped, "spawn-agents-version-pin")
    require(
        stale_paths == set(VALIDATOR.SPAWN_CAPABLE_SKILLS),
        f"agents_version bump must flag all spawn-capable skills, got {sorted(stale_paths)}",
    )


def test_progress_schema_pins_are_repo_wide() -> None:
    current = repository_manifest().progress_schema_version
    stale = flagged_paths(manifest_with(progress_schema_version=current + 1), "progress-schema-version")
    for relative in (
        "skills/story-long-analyze/references/pipeline-ops.md",
        "skills/story-long-analyze/SKILL.md",
        "skills/story-import/references/deep-analysis.md",
        "skills/story-setup/UPGRADING.md",
        "demo/deconstructions/Ashfall/_progress.md",
    ):
        require(relative in stale, f"{relative} schema_version pin must follow manifest; got {sorted(stale)}")
    require("CHANGELOG.md" not in stale, "CHANGELOG.md history is not pinned")


def test_rubric_parity_guard() -> None:
    rubric = (
        "## Core dimensions\n\n"
        "| Dimension | PASS | WARN | FAIL |\n"
        "|---|---|---|---|\n"
        "| Commercial dealbreakers | a | b | c |\n"
        "| Punctuation rhythm | a | b | c |\n"
        "\n## Publishing recommendation thresholds\n\n"
        "| Overall condition | Verdict |\n"
        "|---|---|\n"
        "| No S1/S2 | PASS |\n"
    )
    embedded = "Generic fiction content rubric:\n- Commercial dealbreakers: x\n- Punctuation rhythm: y\n\nAI-tell fallback:\n"

    def build(root: Path, rubric_body: str, skill_body: str) -> None:
        write_files(root, {
            "skills/story-review/references/quality-rubric.md": rubric_body,
            "skills/story-review/SKILL.md": skill_body,
        })

    with tempfile.TemporaryDirectory() as tmp:
        root = Path(tmp)
        build(root, rubric, embedded)
        require(not VALIDATOR.rubric_parity_findings(root), "matching rubric dimensions must pass")
        table, _ = VALIDATOR.rubric_dimension_names(root)
        require(table == ["Commercial dealbreakers", "Punctuation rhythm"], f"only the Dimension table counts, got {table}")

        build(root, rubric.replace("| Punctuation rhythm |", "| Punctuation rhythmX |", 1), embedded)
        require(finding_codes(VALIDATOR.rubric_parity_findings(root)) == {"rubric-dimension-drift"}, "dimension only in embedded fallback must fail")
        build(root, rubric, embedded.replace("- Punctuation rhythm: y\n", "", 1))
        require(finding_codes(VALIDATOR.rubric_parity_findings(root)) == {"rubric-dimension-drift"}, "dimension only in quality-rubric.md must fail")
        build(root, rubric, "No built-in rubric anymore\n")
        require(finding_codes(VALIDATOR.rubric_parity_findings(root)) == {"rubric-parity-unreadable"}, "missing embedded rubric must not pass vacuously")


def main() -> int:
    test_manifest_contract()
    test_structured_sentinel_contract()
    test_upgrading_version_contract()
    test_spawn_agents_version_pin()
    test_progress_schema_pins_are_repo_wide()
    test_rubric_parity_guard()
    print("OK: hard runtime contract regressions passed")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
