#!/usr/bin/env python3
"""Handoff contracts between analysis outputs, docs, templates, and the long/short write scripts."""
from __future__ import annotations

import json
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
NODE = "node"
LONG_GENRE_DIR = ROOT / "skills/story-long-write/references/genre-styles"
SHORT_GENRE_DIR = ROOT / "skills/story-short-write/references/genre-styles"
FLOW_OPENING = "skills/story-long-write/references/flow-opening-plan.md"
FLOW_OUTLINE = "skills/story-long-write/references/flow-outline.md"
TRACKING_PROTOCOL = "skills/story-long-write/references/tracking-protocol.md"
BENCHMARK_RECALL = "skills/story-long-write/references/benchmark-recall.md"
AUTHOR_FACING = "skills/story-long-analyze/references/author-facing.md"
STAGE3 = "skills/story-long-analyze/references/stage3-plot-rhythm.md"
STYLE_GENERATOR = "skills/story-long-analyze/references/style-profile-generator.md"
IMPORT_LONG = "skills/story-import/references/structure-mapping-long.md"
IMPORT_SHORT = "skills/story-import/references/structure-mapping-short.md"
SHORT_PLAN = "skills/story-short-write/references/short-plan.md"
SHORT_SKILL = "skills/story-short-write/SKILL.md"

CJK_RE = re.compile(r"[\u4e00-\u9fff\u3000-\u303f\uff00-\uffef]")


def read(rel: str) -> str:
    path = ROOT / rel
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def check(condition: bool, message: str, out: list[str]) -> None:
    if not condition:
        out.append(message)


def genre_pack_contracts(out: list[str]) -> None:
    long_urls = [
        "epic-fantasy", "progression-fantasy", "urban-fantasy", "science-fiction",
        "post-apocalyptic", "romantasy", "contemporary-romance", "dark-romance",
        "mystery", "thriller", "horror", "historical-fiction", "young-adult",
        "literary-fiction", "general-long",
    ]
    short_urls = [
        "meet-cute-romance", "second-chance-romance", "revenge-comeuppance",
        "thriller-short", "mystery-short", "horror-short", "fantasy-short",
        "sci-fi-short", "family-drama", "literary-short", "feel-good", "general-short",
    ]
    long_files = sorted(p.stem for p in LONG_GENRE_DIR.glob("*.md")) if LONG_GENRE_DIR.is_dir() else []
    short_files = sorted(p.stem for p in SHORT_GENRE_DIR.glob("*.md")) if SHORT_GENRE_DIR.is_dir() else []
    check(long_files == sorted(long_urls), f"long genre packs mismatch: {long_files}", out)
    check(short_files == sorted(short_urls), f"short genre packs mismatch: {short_files}", out)
    headings = [
        "## 1. Storyline Design",
        "## 2. Common Plot Patterns",
        "## 3. Character Design",
        "## 4. Prose Techniques",
        "## 5. Sample Excerpts",
    ]
    for folder, platform, files in ((LONG_GENRE_DIR, "long", long_urls), (SHORT_GENRE_DIR, "short", short_urls)):
        for slug in files:
            path = folder / f"{slug}.md"
            if not path.is_file():
                out.append(f"missing genre pack: {path.relative_to(ROOT)}")
                continue
            text = path.read_text(encoding="utf-8")
            check(not CJK_RE.search(text), f"CJK in genre pack {slug}", out)
            check(re.search(rf"^genre:\s*{re.escape(slug)}\s*$", text, re.MULTILINE) is not None, f"{slug}: frontmatter genre mismatch", out)
            check(re.search(rf"^platform:\s*{platform}\s*$", text, re.MULTILINE) is not None, f"{slug}: platform must be {platform}", out)
            check(re.search(r"^confidence:\s*(?:high|medium|low)\s*$", text, re.MULTILINE) is not None, f"{slug}: missing confidence", out)
            positions = [text.find(h) for h in headings]
            check(all(pos >= 0 for pos in positions), f"{slug}: missing standard five sections", out)
            check(positions == sorted(positions) and all(p > 0 for p in positions), f"{slug}: sections out of order", out)
    if (ROOT / "skills/story-long-write/scripts/slice_long_genre_pack.js").is_file():
        res = subprocess.run(
            [NODE, str(ROOT / "skills/story-long-write/scripts/slice_long_genre_pack.js"), "--list", "--json"],
            capture_output=True, text=True, encoding="utf-8", check=False,
        )
        if res.returncode == 0:
            data = json.loads(res.stdout)
            check(data.get("packs") == sorted(long_urls), f"slicer --list mismatch: {data.get('packs')}", out)


def flow_contracts(out: list[str]) -> None:
    opening = read(FLOW_OPENING)
    if opening:
        for label in [
            "Genre pack:", "Secondary genre pack:", "Primary benchmark:", "Author Decisions",
            "Author Decisions", "Genre Framework", "Key turning points",
        ]:
            check(label in opening, f"flow-opening-plan.md missing {label}", out)
        check("Benchmark Regist" in opening and ("Benchmark Register" in opening or "Benchmark Registry" in opening), "flow-opening-plan.md missing Benchmark Register/Registry", out)
        for target in [
            "settings/genre-positioning.md", "settings/synopsis.md", "settings/relationships.md",
            "settings/characters/{Name}.md", "outline/outline.md", "outline/volume-001.md",
        ]:
            check(target in opening, f"flow-opening-plan.md missing target {target}", out)
    outline = read(FLOW_OUTLINE)
    if outline:
        for label in [
            "Target emotion", "Protagonist goal / key choice", "Core event", "Story arc",
            "Opening hook", "Payoff", "How the chapter moves", "Plot threading",
            "Cast and relationships", "Beat sheet", "Verbatim lines", "### Chapter N:",
        ]:
            check(label in outline, f"flow-outline.md missing outline field {label}", out)
        for target in ["outline/chapter-001.md", "outline/chapter-001-010.md", ".story/outline-notes/{arc-id}.md"]:
            check(target in outline, f"flow-outline.md missing target {target}", out)
    tracking = read(TRACKING_PROTOCOL)
    if tracking:
        for heading in [
            "Current Position", "Long-term Constraints", "Core Character Status", "Active Foreshadowing",
            "Last Three Chapters", "Next Chapter Commitments", "Continuity Risks",
        ]:
            check(heading in tracking, f"tracking-protocol.md missing heading {heading}", out)
        for part in [
            "_tracking-state.json", "context.md", "chapter-records/", "character-status/",
            "foreshadowing.md", "timeline/", "Author Truth Timeline", "Reader Known Timeline",
        ]:
            check(part in tracking, f"tracking-protocol.md missing path part {part}", out)
        for value in ["planted", "paid_off", "hidden", "partial", "revealed"]:
            check(value in tracking, f"tracking-protocol.md missing status value {value}", out)


def benchmark_contracts(out: list[str]) -> None:
    recall = read(BENCHMARK_RECALL)
    if recall:
        for path in [
            "plot/emotion-modules.md", "plot/pacing.md", "style.md", "breakdown-report.md",
            "settings/genre-positioning.md", "settings/style.md", "deconstructions/",
        ]:
            check(path in recall, f"benchmark-recall.md missing path {path}", out)
    for rel, required in (
        (AUTHOR_FACING, ["quick-preview.md", "breakdown-report.md", "summary.md"]),
        (STAGE3, ["plot/storylines.md", "plot/pacing.md", "plot/emotion-modules.md", "plot/README.md"]),
        (STYLE_GENERATOR, ["style.md", "Metrics"]),
    ):
        text = read(rel)
        if text and not CJK_RE.search(text):
            for item in required:
                check(item in text, f"{Path(rel).name} missing {item}", out)


def import_and_short_contracts(out: list[str]) -> None:
    long_map = read(IMPORT_LONG)
    if long_map:
        for path in ["novels/", "settings/", "outline/", "manuscript/", "tracking/"]:
            check(path in long_map, f"structure-mapping-long.md missing {path}", out)
    short_map = read(IMPORT_SHORT)
    if short_map:
        for path in ["short-stories/", "setting.md", "section-outline.md", "draft.md"]:
            check(path in short_map, f"structure-mapping-short.md missing {path}", out)
    for rel in (SHORT_PLAN, SHORT_SKILL):
        text = read(rel)
        if text:
            check(not CJK_RE.search(text), f"CJK remains in {Path(rel).name}", out)
    short_plan = read(SHORT_PLAN)
    if short_plan:
        for label in ["setting.md", "section-outline.md", "Genre pack", "Verbatim lines"]:
            check(label in short_plan, f"short-plan.md missing {label}", out)
    short_skill = read(SHORT_SKILL)
    if short_skill:
        for label in ["setting.md", "section-outline.md", "draft.md"]:
            check(label in short_skill, f"short SKILL.md missing {label}", out)


def owned_scripts_have_no_cjk(out: list[str]) -> None:
    for path in [
        "skills/story-long-write/scripts/build_writer_prompt.js",
        "skills/story-long-write/scripts/build_architect_brief.js",
        "skills/story-long-write/scripts/recall_long_benchmark.js",
        "skills/story-long-write/scripts/slice_long_genre_pack.js",
        "skills/story-long-write/scripts/check-outline-copy.js",
    ]:
        text = read(path)
        check(not CJK_RE.search(text), f"CJK remains in {Path(path).name}", out)


def run_all() -> list[str]:
    out: list[str] = []
    genre_pack_contracts(out)
    flow_contracts(out)
    benchmark_contracts(out)
    import_and_short_contracts(out)
    owned_scripts_have_no_cjk(out)
    return out


def mutate(text: str, old: str, new: str) -> str | None:
    return text.replace(old, new, 1) if old in text else None


def negative_cases() -> list[str]:
    failures: list[str] = []
    opening = read(FLOW_OPENING)
    broken = mutate(opening, "Genre pack:", "Genre:")
    if broken is None or broken == opening:
        failures.append("negative: could not mutate Genre pack label")
    outline = read(FLOW_OUTLINE)
    broken = mutate(outline, "Target emotion", "Emotion goal")
    if broken is None or broken == outline:
        failures.append("negative: could not mutate outline field label")
    pack = LONG_GENRE_DIR / "epic-fantasy.md"
    if pack.is_file():
        broken_pack = mutate(pack.read_text(encoding="utf-8"), "## 1. Storyline Design", "## 1. Story Design")
        if broken_pack is None:
            failures.append("negative: could not mutate genre pack heading")
        with tempfile.TemporaryDirectory() as tmp:
            path = Path(tmp) / "broken.md"
            path.write_text(broken_pack or "", encoding="utf-8")
            slicer = ROOT / "skills/story-long-write/scripts/slice_long_genre_pack.js"
            res = subprocess.run(
                [NODE, str(slicer), "--stage", "write", "--file", str(path), "--no-examples"],
                capture_output=True, text=True, encoding="utf-8", check=False,
            )
            if res.returncode == 0:
                failures.append("negative: slicer accepted a pack without the standard first heading")
    return failures


def main() -> int:
    failures = run_all()
    failures.extend(negative_cases())
    for item in failures:
        print(item)
    if failures:
        print(f"FAILED ({len(failures)} issue(s))")
        return 1
    print("OK: handoff contracts hold")
    return 0


if __name__ == "__main__":
    sys.exit(main())
