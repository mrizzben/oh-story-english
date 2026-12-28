#!/usr/bin/env python3
"""Render character-relationship charts from characters/relationships.md.

The Markdown file ``characters/relationship-chart.md`` (Mermaid graphs plus a
plain list) is always written, so it shows in any Markdown viewer. PNG files
are optional (``--png``) and are drawn only when matplotlib and a font that
contains every drawn character are available. Emoji and other symbols are left
out of the pictures; without a usable font no PNG is written, and names are
never replaced by initials or empty boxes.
"""

from __future__ import annotations

import argparse
import json
import math
import os
import re
import shutil
import subprocess
import sys
import tempfile
import unicodedata
from pathlib import Path
from typing import Dict, List, Optional, Tuple


RELATION_FILE = Path("characters") / "relationships.md"
CHART_DIR = Path("characters")
CHART_MD = CHART_DIR / "relationship-chart.md"
CORE_PNG = CHART_DIR / "relationship-core.png"
EVOLUTION_PNG = CHART_DIR / "relationship-evolution.png"
# "A → B", "A ↔ B" (both ways) and chains such as "A → B → C".
# Literal longest-first tokens (no regex) to avoid HTML-comment regex false positives.
ARROW_TOKENS = ("<->", "<=>", "-->", "↔", "⇔", "→", "->", "⇒", "=>", "—>")
BOTH_WAYS = {"↔", "<->", "⇔", "<=>"}
PLACEHOLDER_VALUES = {"", "-", "—", "none", "n/a", "na", "null"}


def split_arrows(text: str) -> Tuple[List[str], List[str]]:
    """Split a relation or evolution string by literal arrow tokens (longest-first)."""
    parts = []
    arrows = []
    buf = []
    idx = 0
    length = len(text)
    while idx < length:
        matched = ""
        for token in ARROW_TOKENS:
            if text.startswith(token, idx):
                matched = token
                break
        if matched:
            parts.append("".join(buf).strip())
            arrows.append(matched)
            buf = []
            idx += len(matched)
        else:
            buf.append(text[idx])
            idx += 1
    parts.append("".join(buf).strip())
    return parts, arrows


# Common Latin fonts on macOS, Windows and Linux.
FONT_NAMES = (
    "DejaVu Sans", "Arial", "Helvetica", "Helvetica Neue", "Liberation Sans",
    "Noto Sans", "Segoe UI", "SF Pro Text", "Verdana", "Tahoma",
)
# Fonts that answer every character with a placeholder box; they never count.
FALLBACK_FONT_RE = re.compile(r"last\s*resort|adobe\s*blank", re.IGNORECASE)
BASE_TEXT = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz→…"
MD_VIEW = "The relationship chart is written to characters/relationship-chart.md; open it in any Markdown viewer."
NO_FONT_MESSAGE = (
    "No installed font can render the relationship chart text, so no PNG was drawn. "
    + MD_VIEW + " Install a standard Latin font (such as DejaVu Sans or Arial) and regenerate to get the image version."
)
MISSING_GLYPH_MESSAGE = (
    "The installed font cannot display these characters from the relationship chart: %s. No PNG was drawn. "
    + MD_VIEW
)
PNG_FAILED_MESSAGE = "The PNG chart could not be drawn this time. " + MD_VIEW
NO_MATPLOTLIB_MESSAGE = "Matplotlib is not available in this environment, so no PNG was drawn. " + MD_VIEW


class ChartError(ValueError):
    def __init__(self, code: str, author_message: str) -> None:
        super().__init__(code)
        self.code = code
        self.author_message = author_message


def atomic_write(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    fd, temporary = tempfile.mkstemp(prefix=".%s." % path.name, suffix=".tmp", dir=str(path.parent))
    try:
        with os.fdopen(fd, "wb") as handle:
            handle.write(data)
        os.replace(temporary, str(path))
    except BaseException:
        try:
            os.unlink(temporary)
        except OSError:
            pass
        raise


def cells(line: str) -> List[str]:
    """Table cells; an escaped "\\|" stays inside its cell."""
    stripped = line.strip()
    stripped = stripped[1:] if stripped.startswith("|") else stripped
    stripped = stripped[:-1] if stripped.endswith("|") and not stripped.endswith("\\|") else stripped
    return [cell.strip().replace("\\|", "|") for cell in re.split(r"(?<!\\)\|", stripped)]


def is_placeholder(value: str) -> bool:
    return value.strip().lower() in PLACEHOLDER_VALUES


def pick(row: Dict[str, str], *needles: str) -> str:
    for needle in needles:
        for key, value in row.items():
            if needle.lower() in key.lower() and value and not is_placeholder(value):
                return value
    return ""


def exact(row: Dict[str, str], keys: Tuple[str, ...]) -> str:
    lowered = {key.strip().lower(): value for key, value in row.items()}
    for key in keys:
        value = lowered.get(key.lower(), "")
        if value and not is_placeholder(value):
            return value
    return ""


SOURCE_KEYS = ("Source", "Character A", "A", "From")
TARGET_KEYS = ("Target", "Character B", "B", "To")


def is_pair_header(name: str) -> bool:
    lower = name.lower()
    return ("source" in lower and "target" in lower) or lower in {"relation direction", "relationship direction"}


def is_source_header(name: str) -> bool:
    return name.strip().lower() in {key.lower() for key in SOURCE_KEYS}


def is_target_header(name: str) -> bool:
    return name.strip().lower() in {key.lower() for key in TARGET_KEYS}


def parse_relations(text: str) -> Tuple[List[Dict[str, str]], int]:
    """Relations of a relationship table, plus the number of rows left out.

    Current files use one "Source → Target" column; older ones use separate
    Source/Target or A/B columns. Any table with such a pair of columns counts.
    """
    relations = []
    skipped = 0
    header = None
    for line in text.splitlines():
        stripped = line.strip()
        if not stripped.startswith("|"):
            header = None
            continue
        row_cells = cells(stripped)
        if header is None:
            if not "".join(row_cells).strip("-: "):
                continue
            names = row_cells
            if (
                any(is_pair_header(cell) for cell in names)
                or (any(is_source_header(cell) for cell in names) and any(is_target_header(cell) for cell in names))
            ):
                header = row_cells
            continue
        if not "".join(row_cells).strip("-: "):
            continue
        row = dict(zip(header, row_cells))
        pair = next((value for key, value in row.items() if is_pair_header(key)), "")
        names, arrows = split_arrows(pair) if pair else ([], [])
        if len(names) < 2:
            names = [exact(row, SOURCE_KEYS), exact(row, TARGET_KEYS)]
            arrows = ["→"]
        names = [name for name in names if name and not is_placeholder(name)]
        if len(names) < 2:
            skipped += 1
            continue
        fields = {
            "id": pick(row, "Relation ID", "ID"),
            "label": pick(row, "Relation action", "Relation type", "Type", "Surface relationship", "Relationship") or pick(row, "State after change", "State after"),
            "state": pick(row, "State after change", "State after", "Current state", "True relationship", "Surface/true state", "Surface relationship", "State"),
            "trigger": pick(row, "Trigger event", "Trigger"),
            "evolution": pick(row, "Evolution", "Evolution trail"),
            "faction": pick(row, "Faction", "Relationship faction", "Camp"),
        }
        for index, arrow in enumerate(arrows):
            if index + 1 >= len(names):
                break
            ends = [(names[index], names[index + 1])]
            if arrow in BOTH_WAYS:
                ends.append((names[index + 1], names[index]))
            for source, target in ends:
                relations.append(dict(fields, source=source, target=target))
    return relations, skipped


def mermaid_text(value: str, placeholder: str) -> str:
    value = re.sub(r"[`*]|%{2,}", "", value)
    value = (
        value.replace('"', "'")
        .replace("|", "/")
        .replace("[", "(")
        .replace("]", ")")
        .replace("<", "‹")
        .replace(">", "›")
        .replace("\n", " ")
        .strip()
    )
    return value or placeholder


def latest_by_pair(relations: List[Dict[str, str]]) -> List[Dict[str, str]]:
    latest = {}
    for relation in relations:
        latest[(relation["source"], relation["target"])] = relation
    return list(latest.values())


def _parse_inline_evolution(text: str) -> List[Dict[str, str]]:
    """Expand a single-row evolution trail such as "Chapter 3: Trust → Chapter 9: Rivalry (Tournament)"."""
    if not text:
        return []
    chunks, arrows = split_arrows(text)
    if not arrows:
        return []
    steps = []
    for part in chunks:
        if not part:
            continue
        trigger = ""
        m_trig = re.search(r"[(]([^)]+)[)]\s*$", part)
        if m_trig:
            trigger = m_trig.group(1).strip()
            part = part[:m_trig.start()].strip()
        m_ch = re.match(r"^((?:Chapter|Ch\.?)\s*\d+)\s*:\s*(.+)$", part, re.IGNORECASE)
        if m_ch:
            trigger = f"{m_ch.group(1)} · {trigger}" if trigger else m_ch.group(1)
            part = m_ch.group(2).strip()
        if part:
            steps.append({"state": part, "label": part, "trigger": trigger})
    return steps if len(steps) > 1 else []


def evolutions(relations: List[Dict[str, str]]) -> List[Tuple[Tuple[str, str], List[Dict[str, str]]]]:
    history = {}
    for relation in relations:
        history.setdefault((relation["source"], relation["target"]), []).append(relation)
    result = []
    for pair, rows in history.items():
        if len(rows) > 1:
            result.append((pair, rows))
        elif rows:
            inline_steps = _parse_inline_evolution(rows[0].get("evolution") or "")
            if not inline_steps and rows[0].get("state"):
                inline_steps = _parse_inline_evolution(rows[0].get("state") or "")
            if inline_steps:
                result.append((pair, inline_steps))
    return result


def render_markdown(book: str, relations: List[Dict[str, str]], png_note: str) -> str:
    names = []
    for relation in relations:
        for name in (relation["source"], relation["target"]):
            if name not in names:
                names.append(name)
    node = {name: "p%s" % index for index, name in enumerate(names, start=1)}
    lines = ["# Character Relationship Chart: %s" % book, "",
             "> Generated from characters/relationships.md; that file remains the source of truth. %s" % png_note, "",
             "## Core Character Relationships", "", "```mermaid", "graph LR"]
    lines.extend('    %s["%s"]' % (node[name], mermaid_text(name, "Unnamed")) for name in names)
    for relation in latest_by_pair(relations):
        label = relation["state"] or relation["label"] or "Relationship"
        lines.append('    %s -->|"%s"| %s' % (node[relation["source"]], mermaid_text(label, "Relationship"),
                                             node[relation["target"]]))
    lines.extend(["```", ""])
    for relation in latest_by_pair(relations):
        label = relation["state"] or relation["label"] or "Relationship"
        lines.append("- %s → %s: %s" % (relation["source"], relation["target"], label))
    lines.extend(["", "## Key Relationship Evolution", ""])
    changes = evolutions(relations)
    if not changes:
        lines.append("No relationship in this book records a change over time.")
    for (source, target), rows in changes:
        steps = []
        for row in rows:
            state = row["state"] or row["label"] or "Relationship"
            steps.append("%s (%s)" % (state, row["trigger"]) if row["trigger"] else state)
        lines.append("- %s → %s: %s" % (source, target, " → ".join(steps)))
    return "\n".join(lines) + "\n"


def png_text(value: str, placeholder: str = "") -> str:
    """Text as drawn in the pictures: emoji and other symbols are left out."""
    kept = "".join(char for char in value
                   if char in BASE_TEXT or not unicodedata.category(char).startswith(("S", "C", "M")))
    return re.sub(r"\s+", " ", kept).strip() or placeholder


def font_face(path: str):  # noqa: ANN201 - matplotlib type
    from matplotlib.ft2font import FT2Font
    return FT2Font(path)


def missing_glyphs(path: str, text: str) -> Optional[List[str]]:
    """Characters of text the font (face 0) lacks; None when the font is unusable."""
    if FALLBACK_FONT_RE.search(os.path.basename(path)):
        return None
    try:
        font = font_face(path)
        if FALLBACK_FONT_RE.search(str(getattr(font, "family_name", ""))):
            return None
        return sorted({char for char in text if not char.isspace() and not font.get_char_index(ord(char))})
    except Exception:  # noqa: BLE001 - any font loading failure means "not usable"
        return None


def font_candidates() -> List[str]:
    """Installed fonts worth trying, common Latin fonts first."""
    try:
        from matplotlib import font_manager
    except ImportError:
        return []
    by_name = {}
    for entry in font_manager.fontManager.ttflist:
        paths = by_name.setdefault(entry.name, [])
        if entry.fname not in paths:
            paths.append(entry.fname)
    candidates = [path for name in FONT_NAMES for path in by_name.get(name, [])]
    if shutil.which("fc-list"):
        try:
            listed = subprocess.run(["fc-list", ":lang=en", "file"], capture_output=True, text=True,
                                    timeout=10, check=False).stdout
        except (OSError, subprocess.SubprocessError):
            listed = ""
        candidates.extend(line.split(":", 1)[0].strip() for line in listed.splitlines())
    return candidates


def find_font(text: str) -> Tuple[Optional[str], List[str]]:
    """(font that draws every character of text, []) or (None, missing characters)."""
    text = text + BASE_TEXT
    override = os.environ.get("STORY_ANALYZE_CHART_FONT")
    if override == "none":
        return None, []
    fewest = None
    seen = set()
    for path in [override] if override else font_candidates():
        if not path or path in seen:
            continue
        seen.add(path)
        missing = missing_glyphs(path, text)
        if missing is None:
            continue
        if not missing:
            return path, []
        if fewest is None or len(missing) < len(fewest):
            fewest = missing
    return None, fewest or []


def matplotlib_available() -> bool:
    try:
        import matplotlib  # noqa: F401
    except ImportError:
        return False
    return True


def short_label(value: str, limit: int = 16) -> str:
    value = png_text(re.sub(r"[`*]|\[[^\]]*\]", "", value), "Relationship")
    return value if len(value) <= limit else value[:limit - 1] + "…"


def draw_png(relations: List[Dict[str, str]], font_path: str, root: Path) -> List[str]:
    import matplotlib
    matplotlib.use("Agg")
    from matplotlib import font_manager
    import matplotlib.pyplot as plt

    font = font_manager.FontProperties(fname=font_path)
    (root / CHART_DIR).mkdir(parents=True, exist_ok=True)
    written = []
    core = latest_by_pair(relations)
    degree = {}
    for relation in core:
        for name in (relation["source"], relation["target"]):
            degree[name] = degree.get(name, 0) + 1
    names = sorted(degree, key=lambda name: -degree[name])
    positions = {}
    if len(names) > 14:
        positions[names[0]] = (0.0, 0.0)
        inner_count = min(8, max(5, len(names) // 3))
        inner_ring = names[1:1 + inner_count]
        outer_ring = names[1 + inner_count:]
        for index, name in enumerate(inner_ring):
            angle = 2 * math.pi * index / len(inner_ring)
            positions[name] = (0.78 * math.cos(angle), 0.78 * math.sin(angle))
        for index, name in enumerate(outer_ring):
            angle = 2 * math.pi * index / len(outer_ring) + (math.pi / len(outer_ring))
            positions[name] = (1.42 * math.cos(angle), 1.42 * math.sin(angle))
        axis_limit = 1.8
        node_font_size = 10 if len(names) > 22 else 11
        edge_font_size = 7.5 if len(core) > 25 else 8.5
    else:
        ring = names[1:] if len(names) > 2 else names
        positions = {name: (math.cos(2 * math.pi * index / len(ring)), math.sin(2 * math.pi * index / len(ring)))
                     for index, name in enumerate(ring)}
        if len(names) > 2:
            positions[names[0]] = (0.0, 0.0)
        axis_limit = 1.4
        node_font_size = 13
        edge_font_size = 9
    size = min(18, 8 + 0.35 * len(names))
    figure, axis = plt.subplots(figsize=(size, size))
    axis.set_axis_off()
    bend = 0.18
    for relation in core:
        (x1, y1), (x2, y2) = positions[relation["source"]], positions[relation["target"]]
        axis.annotate("", xy=(x2, y2), xytext=(x1, y1),
                      arrowprops={"arrowstyle": "->", "color": "#666666", "shrinkA": 22, "shrinkB": 22,
                                  "connectionstyle": "arc3,rad=%s" % bend})
        label_x = (x1 + x2) / 2 + bend * (y2 - y1) / 2
        label_y = (y1 + y2) / 2 - bend * (x2 - x1) / 2
        axis.text(label_x, label_y, short_label(relation["state"] or relation["label"] or "Relationship"),
                  fontproperties=font, fontsize=edge_font_size, ha="center", va="center", color="#333333",
                  bbox={"boxstyle": "round", "fc": "white", "ec": "none", "alpha": 0.8})
    for name, (x, y) in positions.items():
        axis.text(x, y, png_text(name, "Unnamed"), fontproperties=font, fontsize=node_font_size, ha="center", va="center",
                  bbox={"boxstyle": "round,pad=0.5", "fc": "#e8eef7", "ec": "#4a6fa5"})
    axis.set_aspect("equal")
    axis.set_xlim(-axis_limit, axis_limit)
    axis.set_ylim(-axis_limit, axis_limit)
    figure.savefig(str(root / CORE_PNG), dpi=150, bbox_inches="tight")
    plt.close(figure)
    written.append(CORE_PNG.as_posix())

    changes = evolutions(relations)
    if changes:
        figure, axis = plt.subplots(figsize=(10, 1.2 + 0.8 * len(changes)))
        axis.set_axis_off()
        for row_index, ((source, target), rows) in enumerate(changes):
            y = len(changes) - row_index
            pair = "%s → %s" % (png_text(source, "Unnamed"), png_text(target, "Unnamed"))
            axis.text(0, y, pair, fontproperties=font, fontsize=11, ha="left", va="center")
            for step, row in enumerate(rows):
                x = 3 + step * 2.2
                if step:
                    axis.annotate("", xy=(x - 0.6, y), xytext=(x - 1.6, y),
                                  arrowprops={"arrowstyle": "->", "color": "#a58a4a"})
                axis.text(x, y, png_text(row["state"] or row["label"], "Relationship"), fontproperties=font,
                          fontsize=10, ha="center", va="center",
                          bbox={"boxstyle": "round", "fc": "#f3efe6", "ec": "#a58a4a"})
                if row["trigger"]:
                    axis.text(x, y - 0.32, png_text(row["trigger"]), fontproperties=font, fontsize=8,
                              ha="center", va="center", color="#666666")
        axis.set_xlim(-0.2, 3 + 2.2 * max(len(rows) for _, rows in changes))
        axis.set_ylim(0.3, len(changes) + 0.7)
        figure.savefig(str(root / EVOLUTION_PNG), dpi=150, bbox_inches="tight")
        plt.close(figure)
        written.append(EVOLUTION_PNG.as_posix())
    return written


def render(root: Path, want_png: bool) -> Dict[str, object]:
    source = root / RELATION_FILE
    try:
        text = source.read_text(encoding="utf-8-sig")
    except OSError:
        raise ChartError("relation_file_missing", "characters/relationships.md is missing; organize the relationships first, then render the chart.")
    relations, skipped = parse_relations(text)
    if not relations:
        raise ChartError("relation_table_empty", "characters/relationships.md has no recognizable relationship table (expects a \"Source → Target\" column); the chart was not generated.")
    atomic_write(root / CHART_MD, render_markdown(root.name, relations, "").encode("utf-8"))
    png_written = []
    messages = []
    if skipped:
        messages.append("characters/relationships.md has %s row(s) that could not be matched to two characters; they were left out of the chart." % skipped)
    if want_png:
        if not matplotlib_available():
            messages.append(NO_MATPLOTLIB_MESSAGE)
        else:
            drawn = "".join(png_text(value) for relation in relations
                            for value in (relation["source"], relation["target"], relation["state"],
                                          relation["label"], relation["trigger"]))
            font_path, missing = find_font(drawn)
            if not font_path:
                messages.append(MISSING_GLYPH_MESSAGE % "".join(missing[:5]) if missing else NO_FONT_MESSAGE)
            else:
                try:
                    png_written = draw_png(relations, font_path, root)
                except Exception:  # noqa: BLE001 - the Markdown chart is already written
                    messages.append(PNG_FAILED_MESSAGE)
                if png_written:
                    atomic_write(root / CHART_MD,
                                 render_markdown(root.name, relations, "Image versions are saved alongside in the same directory.").encode("utf-8"))
    core = latest_by_pair(relations)
    unique_nodes = {name for rel in relations for name in (rel["source"], rel["target"])}
    return {
        "ok": True, "markdown": CHART_MD.as_posix(), "png": png_written,
        "relations": len(relations), "unique_edges": len(core), "nodes": len(unique_nodes),
        "skipped_rows": skipped,
        "author_message": "".join(messages) or None,
    }


def main() -> int:
    for stream in (sys.stdout, sys.stderr):
        if hasattr(stream, "reconfigure"):
            stream.reconfigure(encoding="utf-8")
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--root", required=True, type=Path, help="deconstructions/{Book} directory")
    parser.add_argument("--png", action="store_true", help="also draw PNG charts when a usable font exists")
    args = parser.parse_args()
    try:
        if not args.root.is_dir():
            raise ChartError("root_not_found", "Analysis directory not found; check the book title or path.")
        payload = render(args.root.resolve(), args.png)
    except ChartError as exc:
        payload = {"ok": False, "error": exc.code, "author_message": exc.author_message}
    except (OSError, UnicodeError) as exc:
        payload = {"ok": False, "error": "io_error", "detail": str(exc),
                   "author_message": "Could not write the relationship chart; check that the analysis directory is writable."}
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0 if payload.get("ok") else 2


if __name__ == "__main__":
    raise SystemExit(main())
