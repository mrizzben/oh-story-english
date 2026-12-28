#!/usr/bin/env node
"use strict";
/**
 * Deterministic downstream-contract validator for story-long-analyze outputs.
 *
 * Detects silent-degradation defects that pass basic non-empty checks yet cause
 * `build_architect_brief.js`, `build_writer_prompt.js`, or `render_relation_chart.py`
 * to silently extract empty recall or drop relationship edges.
 *
 * Usage:
 *   node scripts/validate_long_output.js [--json] [--stage stage1|stage3|stage4|stage5|stage6] <analysis-dir>
 *
 * Exit: 0 = pass, 1 = contract errors found, 2 = invalid arguments.
 */

const fs = require("fs");
const path = require("path");
const {
  isDir,
  isNonEmptyFile,
  readNonEmptyUtf8: readUtf8,
  wordCount,
} = require("./build_chapter_index.js");

const USAGE =
  "Usage: node scripts/validate_long_output.js [--json] [--stage stage1|stage3|stage4|stage5|stage6] <analysis-dir>\n";

const EXCLUDED_PLOT_FILES = new Set(["README.md", "storylines.md", "pacing.md", "emotion-modules.md", "scattered-plot.md"]);

const REPORT_REQUIRED_SECTIONS = [
  "Basic Information",
  "Core Findings",
  "What Readers Chase",
  "Foreshadowing & Conflict",
  "Borrowable Tropes",
  "Writing Techniques",
  "Do Not Imitate",
  "Style in One Sentence",
];

const STUB_PLACEHOLDER_RE = /(?:^|[\s>])\[(?:to be filled|to fill|example|placeholder|TODO|TBD)\](?:[\s]|$)/im;
const SCENE_PLACEHOLDER_RE =
  /^(?:\{[^}]*\}|\[(?:to be filled|to fill|example|placeholder|TODO|TBD)\]|(?:to fill|example|placeholder|TODO|TBD)|…+|\.{3,}|[-—–]+)$/i;

function isPlaceholder(val) {
  const t = String(val || "").trim();
  return !t || /^\{[^}]+\}$/.test(t) || /^\[(?:to be filled|to fill|example|placeholder|TODO|TBD)\]$/i.test(t);
}

function isScenePlaceholderCell(val) {
  const t = String(val || "").trim();
  if (!t) return true;
  if (isPlaceholder(t) || SCENE_PLACEHOLDER_RE.test(t)) return true;
  if (/\{[^}]+\}/.test(t)) return true;
  return false;
}

function extractMarkdownSection(text, headingRe) {
  if (!text) return "";
  const lines = text.split("\n");
  let start = -1;
  let level = 2;
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(#{1,6})\s+(.+)$/.exec(lines[i].trim());
    if (m && headingRe.test(m[2].trim())) {
      start = i + 1;
      level = m[1].length;
      break;
    }
  }
  if (start === -1) return "";
  const out = [];
  for (let i = start; i < lines.length; i += 1) {
    const m = /^(#{1,6})\s+/.exec(lines[i].trim());
    if (m && m[1].length <= level) break;
    out.push(lines[i]);
  }
  return out.join("\n").trim();
}

function parseMarkdownTables(text) {
  if (!text) return [];
  const lines = text.split("\n");
  const tables = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    const sep = i + 1 < lines.length ? lines[i + 1].trim() : "";
    if (
      line.startsWith("|") &&
      sep.includes("|") &&
      sep.includes("-") &&
      /^[\s:|-]+$/.test(sep)
    ) {
      const parseRow = (rowLine) =>
        rowLine
          .trim()
          .replace(/^\|+|(?<!\\)\|+$/g, "")
          .split(/(?<!\\)\|/)
          .map((c) => c.trim().replace(/\\\|/g, "|"));
      const header = parseRow(line);
      const rows = [];
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith("|")) {
        const cells = parseRow(lines[i]);
        if (cells.some(Boolean)) rows.push(cells);
        i += 1;
      }
      tables.push({ header, rows });
      continue;
    }
    i += 1;
  }
  return tables;
}

function extractStyleSlices(text) {
  if (!text) return [];
  const lines = text.split("\n");
  const slices = [];
  let i = 0;
  while (i < lines.length) {
    const h = /^###\s+(.+)$/.exec(lines[i].trim());
    if (h && /(?:Slice|Excerpt|Sample|Anchor)/i.test(h[1])) {
      const title = h[1].trim();
      let j = i + 1;
      const fencedLines = [];
      const plainLines = [];
      let inFence = false;
      let sawFence = false;
      while (j < lines.length && (inFence || !/^#{1,3}\s+/.test(lines[j].trim()))) {
        const ln = lines[j];
        if (/^\s*```/.test(ln)) {
          inFence = !inFence;
          sawFence = true;
          j += 1;
          continue;
        }
        if (inFence) fencedLines.push(ln);
        else if (!sawFence) plainLines.push(ln);
        j += 1;
      }
      const rawLines = sawFence
        ? fencedLines
        : plainLines.filter((ln) => !/^\s*\*{0,2}(?:Source|Example|Reference|Tone|Scene|Takeaway)\*{0,2}\s*:/.test(ln));
      const cleaned = rawLines
        .map((ln) => ln.replace(/^>\s?/, "").trim())
        .filter((ln) => ln && !/^\{[^}]+\}$/.test(ln))
        .join("\n")
        .trim();
      slices.push({ title, words: wordCount(cleaned) });
      i = j;
      continue;
    }
    i += 1;
  }
  return slices;
}

function validateStage1(root, errors, _warnings, checked, requirePresent = false) {
  const ch1Candidates = ["chapters/chapter-001-breakdown.md", "chapters/chapter-1-breakdown.md"];
  let ch1Rel = ch1Candidates[0];
  let ch1Text = null;
  for (const rel of ch1Candidates) {
    const text = readUtf8(path.join(root, rel));
    if (text !== null) {
      ch1Text = text;
      ch1Rel = rel;
      break;
    }
  }
  if (ch1Text === null) {
    if (requirePresent) {
      errors.push("Stage 1 is missing a primary artifact: chapters/chapter-001-breakdown.md");
    }
  } else {
    checked.push(ch1Rel);
    const goldenLabels = ["Opening hook", "Payoff analysis", "Chapter-end hook", "Borrowable elements"];
    let hits = 0;
    for (const label of goldenLabels) {
      const m = new RegExp(`\\*{2}${label}\\*{2}[^:\\n]*:\\s*([^\\n]+)`).exec(ch1Text);
      if (m && !isPlaceholder(m[1])) hits += 1;
    }
    if (hits < 2) {
      errors.push(`${ch1Rel} is missing bold core fields that downstream extraction reads (**Opening hook**/**Payoff analysis**/**Chapter-end hook**/**Borrowable elements**; at least 2 required)`);
    }
    const coreHookMatch = /\*{2}(?:Opening emotional arc|Opening core trope emotion model)\*{2}:\s*([^\n]+)/.exec(ch1Text);
    if (coreHookMatch && isPlaceholder(coreHookMatch[1])) {
      errors.push(`${ch1Rel} still has a template placeholder in "**Opening emotional arc**"`);
    }
  }
  const previewPath = path.join(root, "quick-preview.md");
  const previewText = readUtf8(previewPath);
  if (previewText === null) {
    if (requirePresent) {
      errors.push("Stage 1 is missing a primary artifact: quick-preview.md");
    }
  } else {
    checked.push("quick-preview.md");
    for (const sec of ["Basic Information", "Golden Three Chapters Score"]) {
      if (!new RegExp(`^#{2,3}\\s+${sec}(?:\\s|$|\\()`, "m").test(previewText)) {
        errors.push(`quick-preview.md is missing a required section: ${sec}`);
      }
    }
    if (STUB_PLACEHOLDER_RE.test(previewText)) {
      errors.push("quick-preview.md still contains an unfilled template placeholder");
    }
  }
}

function validateStage3(root, errors, warnings, checked, requirePresent = false) {
  const plotDir = path.join(root, "plot");

  // 1) plot/emotion-modules.md
  const emPath = path.join(plotDir, "emotion-modules.md");
  const emText = readUtf8(emPath);
  if (emText === null) {
    if (requirePresent) {
      errors.push("Stage 3 is missing a primary artifact: plot/emotion-modules.md");
    }
  }
  if (emText !== null) {
    checked.push("plot/emotion-modules.md");
    const cards = [];
    let cur = null;
    for (const raw of emText.split("\n")) {
      const hm = /^###\s+(EM-\d+[^\n]*)$/.exec(raw.trim());
      if (hm) {
        if (cur) cards.push(cur);
        cur = { title: hm[1].trim(), lines: [] };
        continue;
      }
      if (cur && /^#{1,2}\s+/.test(raw.trim())) {
        cards.push(cur);
        cur = null;
        continue;
      }
      if (cur) cur.lines.push(raw);
    }
    if (cur) cards.push(cur);
    if (!cards.length) {
      errors.push("plot/emotion-modules.md is missing `### EM-001 ...` module cards that downstream recall reads (build_writer_prompt.js would silently return an empty list)");
    } else {
      const coreLabels = ["What readers want", "Emotion chain", "Dramatic unit", "Replaceable elements", "Do not copy"];
      for (const card of cards) {
        const body = card.lines.join("\n");
        let filled = 0;
        for (const label of coreLabels) {
          const mTbl = new RegExp(`^\\|\\s*\\*{0,2}${label}\\*{0,2}\\s*\\|\\s*([^|\\n]+)`, "m").exec(body);
          const mLst = new RegExp(`^\\s*[-*+]\\s*\\*{0,2}${label}\\*{0,2}\\s*:\\s*(.+)$`, "m").exec(body);
          const val = (mTbl && mTbl[1]) || (mLst && mLst[1]) || "";
          if (!isPlaceholder(val)) filled += 1;
        }
        if (filled < 2) {
          errors.push(`plot/emotion-modules.md card "${card.title}" is missing valid core fields (What readers want/Emotion chain/Dramatic unit/Do not copy)`);
        }
      }
    }
  }

  // 2) plot/pacing.md
  const rhPath = path.join(plotDir, "pacing.md");
  const rhText = readUtf8(rhPath);
  if (rhText === null) {
    if (requirePresent) {
      errors.push("Stage 3 is missing a primary artifact: plot/pacing.md");
    }
  }
  if (rhText !== null) {
    checked.push("plot/pacing.md");
    let rhCount = 0;
    let trCount = 0;
    let badRhRows = 0;
    let badTrRows = 0;
    for (const raw of rhText.split("\n")) {
      const trimmed = raw.trim();
      if (/^\|\s*RH-\d+\s*\|/.test(trimmed)) {
        if (/^\|\s*RH-\d+\s*\|([^|\n]+\|){5,}/.test(trimmed)) rhCount += 1;
        else badRhRows += 1;
      }
      if (/^\|\s*TR-\d+\s*\|/.test(trimmed)) {
        if (/^\|\s*TR-\d+\s*\|([^|\n]+\|){6,}/.test(trimmed)) trCount += 1;
        else badTrRows += 1;
      }
    }
    if (rhCount === 0 && trCount === 0 && badRhRows === 0 && badTrRows === 0) {
      errors.push("plot/pacing.md is missing standard table rows RH-xxx (>=6 columns) or TR-xxx (>=7 columns); downstream pacing recall would be silently empty");
    } else {
      if (badRhRows > 0) errors.push(`plot/pacing.md has ${badRhRows} RH-xxx rows with fewer than 6 columns; downstream pacing recall would silently skip them`);
      if (badTrRows > 0) errors.push(`plot/pacing.md has ${badTrRows} TR-xxx rows with fewer than 7 columns; build_writer_prompt.js would silently skip them`);
      if (rhCount === 0 && badRhRows === 0) warnings.push("plot/pacing.md has no RH-xxx (>=6 columns) payoff-loop table rows");
      if (trCount === 0 && badTrRows === 0) warnings.push("plot/pacing.md has no TR-xxx (>=7 columns) emotional-touchpoint table rows (build_writer_prompt.js would silently skip them)");
    }
    const hasSceneProgHeading = /^#{2,3}\s+Core Scene Information(?:\s|$|\(?)/m.test(rhText);
    if (hasSceneProgHeading) {
      const spSec = extractMarkdownSection(rhText, /^Core Scene Information(?:\s|$|\(?)/);
      const spTables = parseMarkdownTables(spSec).filter((t) => t.header.length >= 5);
      if (!spTables.length) {
        errors.push("plot/pacing.md has a \"## Core Scene Information\" section but no Markdown table with >=5 columns");
      } else {
        const validRows = spTables
          .flatMap((t) => t.rows)
          .filter((r) => r.length >= 5 && r.slice(0, 5).every((c) => !isScenePlaceholderCell(c)));
        if (!validRows.length) {
          errors.push("plot/pacing.md \"## Core Scene Information\" needs at least 1 valid non-placeholder row (fill all 5 columns, no placeholders)");
        } else if (validRows.length > 4) {
          warnings.push(`plot/pacing.md \"## Core Scene Information\" has ${validRows.length} rows (recommended: only 1-3 key scenes, not every chapter)`);
        }
      }
    }
    if (/^#{2,3}\s+Key Information Progression(?:\s|$|\(?)/m.test(rhText)) {
      const infoSec = extractMarkdownSection(rhText, /^Key Information Progression(?:\s|$|\(?)/);
      const infoTables = parseMarkdownTables(infoSec);
      if (infoTables.length && infoTables[0].header.length < 7) {
        warnings.push("plot/pacing.md \"## Key Information Progression\" has fewer than 7 columns (include a reader/character knowledge-gap column to avoid downstream column-position mismatches)");
      }
    }
    if (/^#{2,3}\s+Foreshadowing Cross-Chapter Table(?:\s|$|\(?)/m.test(rhText)) {
      const fsSec = extractMarkdownSection(rhText, /^Foreshadowing Cross-Chapter Table(?:\s|$|\(?)/);
      const fsTables = parseMarkdownTables(fsSec).filter((t) => t.header.length >= 5);
      const fsRows = fsTables.flatMap((t) => t.rows).filter((r) => r.length >= 5 && !isPlaceholder(r[0]) && !isPlaceholder(r[1]));
      if (!fsTables.length || !fsRows.length) {
        errors.push("plot/pacing.md has a \"## Foreshadowing Cross-Chapter Table\" section but no valid non-placeholder rows with >=5 columns");
      }
    }
  }

  // 3) plot/storylines.md
  const slPath = path.join(plotDir, "storylines.md");
  const slText = readUtf8(slPath);
  if (slText !== null) {
    checked.push("plot/storylines.md");
    const fwSec = extractMarkdownSection(slText, /^(?:Story Framework|Macro Skeleton|Macro Framework|Story Skeleton)/) || slText;
    const fwTables = parseMarkdownTables(fwSec);
    const dataRows = fwTables.flatMap((t) => t.rows).filter((r) => r.length >= 2 && !isPlaceholder(r[1]));
    if (dataRows.length < 2) {
      errors.push("plot/storylines.md is missing a valid Story Framework table (at least 2 non-placeholder rows); downstream setup reads would miss the main framework and core selling point");
    } else if (!/Core selling point|Fresh angle|Core trope template|Micro-innovation/i.test(slText)) {
      warnings.push("plot/storylines.md does not state the core selling point and fresh angle (recommended: classic template + fresh angle)");
    }
    if (/^#{2,3}\s+(?:How Each Stage Advances|Stage Pacing Skeleton)(?:\s|$|\(?)/m.test(slText)) {
      const stSec = extractMarkdownSection(slText, /^(?:How Each Stage Advances|Stage Pacing Skeleton)(?:\s|$|\(?)/);
      const stTables = parseMarkdownTables(stSec).filter((t) => t.header.length >= 4);
      const stRows = stTables.flatMap((t) => t.rows).filter((r) => r.length >= 4 && !isPlaceholder(r[0]) && !isPlaceholder(r[2]));
      if (!stTables.length || !stRows.length) {
        errors.push("plot/storylines.md has a \"## How Each Stage Advances\" section but no valid non-placeholder stage rows with >=4 columns");
      }
    }
  }

  // 4) plot/README.md + linked unit cards
  const readmePath = path.join(plotDir, "README.md");
  const readmeText = readUtf8(readmePath);
  if (readmeText !== null) {
    checked.push("plot/README.md");
    const chainSec = extractMarkdownSection(readmeText, /^Story Chain List/);
    if (!chainSec) {
      warnings.push("plot/README.md is missing a \"Story Chain List\" section (outline planning will not see linked plot chains)");
    } else {
      const chainRows = parseMarkdownTables(chainSec)
        .flatMap((t) => t.rows)
        .filter((r) => r.length >= 4 && !isPlaceholder(r[0]));
      if (!chainRows.length) {
        errors.push("plot/README.md \"Story Chain List\" needs valid rows with >=4 columns");
      }
    }
    const unitSec = extractMarkdownSection(readmeText, /^Plot Unit List/);
    if (!unitSec) {
      errors.push("plot/README.md is missing a \"Plot Unit List\" section; downstream outline recall cannot enumerate plot units");
    } else {
      const unitRows = parseMarkdownTables(unitSec)
        .flatMap((t) => t.rows)
        .filter((r) => r.length >= 2 && !isPlaceholder(r[0]));
      if (!unitRows.length) {
        errors.push("plot/README.md \"Plot Unit List\" has no valid unit rows");
      } else {
        const plotDirResolved = path.resolve(plotDir);
        const plotDirPrefix = `${plotDirResolved}${path.sep}`;
        for (const r of unitRows) {
          const rawCell = r[0].trim();
          const mdLink = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(rawCell);
          const fileName = (mdLink ? mdLink[2] : rawCell)
            .replace(/`/g, "")
            .replace(/^\.\//, "")
            .replace(/^plot\//, "")
            .trim();
          if (!fileName) continue;
          const unitFile = path.resolve(plotDirResolved, fileName.endsWith(".md") ? fileName : `${fileName}.md`);
          if (!unitFile.startsWith(plotDirPrefix)) {
            errors.push(`plot/README.md unit path escapes the plot/ directory: ${rawCell}`);
            continue;
          }
          if (!isNonEmptyFile(unitFile)) {
            errors.push(`plot/README.md references a missing or empty unit file: plot/${path.basename(unitFile)}`);
            continue;
          }
          const unitText = readUtf8(unitFile) || "";
          const hasKvTable = parseMarkdownTables(unitText).some(
            (t) => t.header.length >= 2 && /^(?:Item|Field|Project)$/.test(t.header[0]) && t.rows.some((row) => row.length >= 2 && !isPlaceholder(row[1]))
          );
          if (!hasKvTable) {
            errors.push(`plot/${path.basename(unitFile)} is missing an "| Item | Content |" key-value table; build_architect_brief.js outline recall would silently return empty`);
          }
        }
      }
    }
  } else if (isDir(plotDir)) {
    const unitFiles = fs
      .readdirSync(plotDir)
      .filter((n) => n.endsWith(".md") && !EXCLUDED_PLOT_FILES.has(n));
    for (const name of unitFiles) {
      const unitText = readUtf8(path.join(plotDir, name)) || "";
      const hasKvTable = parseMarkdownTables(unitText).some(
        (t) => t.header.length >= 2 && /^(?:Item|Field|Project)$/.test(t.header[0]) && t.rows.some((row) => row.length >= 2 && !isPlaceholder(row[1]))
      );
      if (!hasKvTable) {
        warnings.push(`plot/${name} is missing an "| Item | Content |" key-value table`);
      }
    }
  }
}

function validateStage4(root, errors, warnings, checked, requirePresent = false) {
  const relPath = path.join(root, "characters", "relationships.md");
  const relText = readUtf8(relPath);
  if (relText === null && requirePresent) {
    errors.push("Stage 4 is missing a primary artifact: characters/relationships.md");
  }
  if (relText !== null) {
    checked.push("characters/relationships.md");
    const isRelationTable = (t) => {
      if (t.header.length < 5) return false;
      const hasPairCol = t.header.some((h) => (/Source/i.test(h) && /Target/i.test(h)) || /^Relation direction$/i.test(h));
      const hasSrc = t.header.some((h) => /^(?:Source|Character A|A)$/i.test(h));
      const hasTgt = t.header.some((h) => /^(?:Target|Character B|B)$/i.test(h));
      return hasPairCol || (hasSrc && hasTgt);
    };
    const tables = parseMarkdownTables(relText).filter(isRelationTable);
    if (!tables.length) {
      errors.push("characters/relationships.md needs a standard relationship table with >=5 columns (a \"Source → Target\" column or paired Source/Target headers); the relationship chart and downstream tension recall would fail");
    } else {
      const ARROW_TOKENS = ["<->", "<=>", "-->", "↔", "⇔", "→", "->", "⇒", "=>", "—>", "->"];
      const splitByArrows = (text) => {
        const parts = [];
        let buf = "";
        for (let i = 0; i < text.length; ) {
          const tok = ARROW_TOKENS.find((t) => text.startsWith(t, i));
          if (tok) {
            parts.push(buf.trim());
            buf = "";
            i += tok.length;
          } else {
            buf += text[i];
            i += 1;
          }
        }
        parts.push(buf.trim());
        return parts;
      };
      const hasValidArrowPair = (text) => {
        const parts = splitByArrows(text);
        return parts.length >= 2 && parts.every((p) => p.length > 0 && !isPlaceholder(p));
      };
      let validEdges = 0;
      let badPairRows = 0;
      let hasFaction = false;
      let hasKnowledge = false;
      for (const tbl of tables) {
        const hdrJoined = tbl.header.join("|");
        if (/faction/i.test(hdrJoined)) hasFaction = true;
        if (/knowledge/i.test(hdrJoined)) hasKnowledge = true;
        const pairIdx = tbl.header.findIndex((h) => (/Source/i.test(h) && /Target/i.test(h)) || /^Relation direction$/i.test(h));
        const srcIdx = tbl.header.findIndex((h) => /^(?:Source|Character A|A)$/i.test(h));
        const tgtIdx = tbl.header.findIndex((h) => /^(?:Target|Character B|B)$/i.test(h));
        for (const r of tbl.rows) {
          if (pairIdx >= 0) {
            const pair = (r[pairIdx] || "").trim();
            if (isPlaceholder(pair)) continue;
            if (hasValidArrowPair(pair)) {
              validEdges += 1;
            } else {
              badPairRows += 1;
            }
          } else if (srcIdx >= 0 && tgtIdx >= 0) {
            const src = (r[srcIdx] || "").trim();
            const tgt = (r[tgtIdx] || "").trim();
            if (isPlaceholder(src) && isPlaceholder(tgt)) continue;
            if (!isPlaceholder(src) && !isPlaceholder(tgt)) validEdges += 1;
            else badPairRows += 1;
          }
        }
      }
      if (validEdges === 0) {
        errors.push("characters/relationships.md has no valid relationship rows with a `→`/`↔` direction arrow; render_relation_chart.py would render an empty chart");
      } else if (badPairRows > 0) {
        errors.push(`characters/relationships.md has ${badPairRows} \"Source → Target\" rows missing an arrow or one side (expected e.g. A → B); the relationship chart script would silently drop them`);
      }
      if (!hasFaction || !hasKnowledge) {
        warnings.push("characters/relationships.md does not include the recommended Faction and Knowledge columns");
      }
    }
  }
  const cheatPath = path.join(root, "settings", "world", "protagonist-edge.md");
  const cheatText = readUtf8(cheatPath);
  if (cheatText !== null && !/no notable protagonist edge|no special golden finger/i.test(cheatText)) {
    checked.push("settings/world/protagonist-edge.md");
    const kvTables = parseMarkdownTables(cheatText).filter(
      (t) => t.header.length >= 2 && /^(?:Item|Field)/i.test(t.header[0])
    );
    if (kvTables.length) {
      const validRows = kvTables.flatMap((t) => t.rows).filter((r) => r.length >= 2 && !isPlaceholder(r[1]));
      if (validRows.length < 2) {
        errors.push("settings/world/protagonist-edge.md has a key-value table but fewer than 2 valid non-placeholder rows");
      }
    }
  }
}

function validateStage5(root, errors, _warnings, checked, requirePresent = false) {
  const reportPath = path.join(root, "breakdown-report.md");
  const reportText = readUtf8(reportPath);
  if (reportText === null && requirePresent) {
    errors.push("Stage 5 is missing a primary artifact: breakdown-report.md");
  }
  if (reportText !== null) {
    checked.push("breakdown-report.md");
    const missing = REPORT_REQUIRED_SECTIONS.filter(
      (sec) => !new RegExp(`^#{2,3}\\s+${sec}(?:\\s|$|\\()`, "m").test(reportText)
    );
    if (missing.length) {
      errors.push(`breakdown-report.md is missing required downstream sections: ${missing.join(", ")}`);
    }
    if (/\{(?:what keeps readers hooked|trope name|technique name|total chapters|genre)\}/i.test(reportText) || STUB_PLACEHOLDER_RE.test(reportText)) {
      errors.push("breakdown-report.md still contains an unfilled template placeholder");
    }
  }
}

function validateStage6(root, errors, warnings, checked, requirePresent = false) {
  const stylePath = path.join(root, "style.md");
  const styleText = readUtf8(stylePath);
  if (styleText === null && requirePresent) {
    errors.push("Stage 6 is missing a primary artifact: style.md");
  }
  if (styleText !== null) {
    checked.push("style.md");
    if (!/Style available\s*:\s*yes/i.test(styleText)) {
      errors.push("style.md is missing the \"Style available: yes\" marker; writing-side recall will treat it as unavailable");
    }
    if (!/^#{2,3}\s+(?:Quantitative Style Metrics|Web-Feel Metrics)/m.test(styleText)) {
      errors.push("style.md is missing the \"## Quantitative Style Metrics\" section");
    }
    const hasFormula = /^#{2,3}\s+(?:Common Scene Techniques|High-Web-Feel Technique Card)/m.test(styleText);
    const hasLegacyTech = /^#{2,3}\s+Methods Worth Studying/m.test(styleText);
    if (!hasFormula && !hasLegacyTech) {
      errors.push("style.md is missing the \"## Common Scene Techniques\" section (or legacy \"## High-Web-Feel Technique Card\" / \"## Methods Worth Studying\")");
    } else if (!hasFormula) {
      warnings.push("style.md does not yet include the \"## Common Scene Techniques\" table");
    }
    const slices = extractStyleSlices(styleText);
    if (slices.length < 3) {
      errors.push(`style.md has fewer than 3 source excerpt slices for downstream extraction (found ${slices.length}; expected headings like \`### Slice A — Tone: ... | Scene: ...\`)`);
    } else {
      const weak = slices.filter((s) => s.words < 60);
      if (weak.length) {
        errors.push(`style.md has ${weak.length} source excerpt slices whose body is under 60 words or still a placeholder (${weak.map((w) => w.title).join(", ")}); downstream would receive empty paragraphs`);
      }
      const untagged = slices.filter((s) => !/Tone|Scene/i.test(s.title));
      if (untagged.length === slices.length) {
        warnings.push("style.md excerpt headings should state \"Tone: ... | Scene: ...\" so writing-time recall can match scenes precisely");
      }
    }
    if (/^#{2,3}\s+(?:Good Lines (?:&|and) Memorable Dialogue|Resonant Quotes)(?:\s|$|\(?)/m.test(styleText)) {
      const qSec = extractMarkdownSection(styleText, /^(?:Good Lines (?:&|and) Memorable Dialogue|Resonant Quotes)(?:\s|$|\(?)/);
      const qTables = parseMarkdownTables(qSec).filter((t) => t.header.length >= 4);
      const qRows = qTables
        .flatMap((t) => t.rows)
        .filter(
          (r) =>
            r.length >= 4 &&
            r.slice(0, 3).every((c) => !isScenePlaceholderCell(c)) &&
            !isPlaceholder(r[3]) &&
            !SCENE_PLACEHOLDER_RE.test(String(r[3] || "").trim())
        );
      if (!qTables.length || !qRows.length) {
        errors.push("style.md has a \"## Good Lines & Memorable Dialogue\" section but no valid non-placeholder rows with >=4 columns");
      }
    }
    if (/\{(?:150–250\s*words? of continuous source|median paragraph length|dialogue push-and-pull style)\}/i.test(styleText) || STUB_PLACEHOLDER_RE.test(styleText)) {
      errors.push("style.md still contains an unfilled template placeholder");
    }
  }
}

function validateLongOutput(dirPath, options = {}) {
  const root = path.resolve(dirPath);
  const errors = [];
  const warnings = [];
  const checked = [];
  if (!isDir(root)) {
    return { ok: false, root, errors: [`Directory does not exist: ${root}`], warnings, checked };
  }
  const stage = options && options.stage ? String(options.stage).toLowerCase() : null;
  const requirePresent = Boolean(options && options.requirePresent);
  if (stage === "stage1") validateStage1(root, errors, warnings, checked, requirePresent);
  if (!stage || stage === "stage3") validateStage3(root, errors, warnings, checked, requirePresent);
  if (!stage || stage === "stage4") validateStage4(root, errors, warnings, checked, requirePresent);
  if (!stage || stage === "stage5") validateStage5(root, errors, warnings, checked, requirePresent);
  if (!stage || stage === "stage6") validateStage6(root, errors, warnings, checked, requirePresent);
  return { ok: errors.length === 0, root, errors, warnings, checked };
}

function main(argv) {
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write(USAGE);
    return 0;
  }
  let wantJson = false;
  let stage = null;
  const positional = [];
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === "--json") wantJson = true;
    else if (arg === "--stage") {
      if (i + 1 >= argv.length) {
        process.stderr.write(`Missing --stage value\n${USAGE}`);
        return 2;
      }
      i += 1;
      stage = argv[i];
      if (!["stage1", "stage3", "stage4", "stage5", "stage6"].includes(stage)) {
        process.stderr.write(`Invalid --stage value: ${stage}\n${USAGE}`);
        return 2;
      }
    } else if (arg.startsWith("--")) {
      process.stderr.write(`Unknown argument: ${arg}\n${USAGE}`);
      return 2;
    } else {
      positional.push(arg);
    }
  }
  if (positional.length !== 1) {
    process.stderr.write(`Exactly one analysis directory path is required.\n${USAGE}`);
    return 2;
  }
  const result = validateLongOutput(positional[0], { stage, requirePresent: Boolean(stage) });
  if (wantJson) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else if (result.ok) {
    process.stdout.write(
      `PASS: ${result.root} (checked ${result.checked.length} files${
        result.warnings.length ? `; warnings: ${result.warnings.join("; ")}` : ""
      })\n`
    );
  } else {
    process.stdout.write(`FAIL: ${result.root}\n${result.errors.map((e) => `- ${e}`).join("\n")}\n`);
  }
  return result.ok ? 0 : 1;
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2));
}

module.exports = {
  validateLongOutput,
  extractStyleSlices,
  REPORT_REQUIRED_SECTIONS,
};
