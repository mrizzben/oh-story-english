#!/usr/bin/env node
"use strict";
/**
 * Inspect reusable long-analysis assets without changing user files.
 *
 * Only the upstream directory contract is recognized: `chapters/chapter-NNN-summary.md`,
 * opening-three-chapter breakdowns, and the aggregate files. Missing chapters are
 * reported exactly so a run only fills gaps.
 */

const fs = require("fs");
const path = require("path");
const {
  decodeUtf8Strict,
  parseCsvRows,
  parseStrictInt,
  isAsciiDigits,
  isDir,
  isNonEmptyFile: nonempty,
  existsPath,
  readNonEmptyUtf8: readText,
  countOccurrences,
} = require("./build_chapter_index.js");
const { validateLongOutput } = require("./validate_long_output.js");

const SUMMARY_RE = /^chapter-0*(\d+)-summary\.md$/;
const GOLDEN_RE = /^chapter-0*(\d+)-breakdown\.md$/;
const SCHEMA_RE = /schema_version\s*[:=]\s*v?(\d+)/i;
const TOTAL_RE = /Total chapters\s*(?::|\|)\s*(\d+)/i;
const TOTAL_FALLBACK_RE = /Total chapters\s+(\d+)/i;
const TABLE_CHAPTER_TOTAL_RE = /\|\s*Total chapters\s*\|\s*(\d+)\s*\|/i;
const COVERAGE_TOTAL_RE = /(?:Input coverage\s*:\s*full text|Close reading coverage\s*:\s*Chapter\s*1\s*[—–-]\s*)(\d+)/i;
const FINAL_RE = /(?:Final status|Current status)\s*[:=]\s*([a-z0-9_]+)/i;
const SOURCE_HASH_RE = /(?:Input version|SHA-256|source_sha256)\s*(?::|\|)\s*([0-9a-f]{64})/i;
const PROJECTION_RE = /<!--\s*story-long-analyze:projection\s+runtime=(?<runtime>[^\s]+)\s+source=(?<source>[^\s]+)(?:\s+[^>]*?)?\s*-->/;
const STATE_START = "<!-- story-long-analyze:runtime-state:start -->";
const STATE_END = "<!-- story-long-analyze:runtime-state:end -->";
const BOUNDARY_HEADING_RE = /^#{1,6}\s*Chapter Boundaries/i;
const TITLE_LABEL_RE = new RegExp(
  "^\\s*(?:Chapter\\s*(?<english>[0-9]+)|(?<numeric>[0-9]+)[.)](?![0-9])" +
  "|(?<special>Prologue|Epilogue|Prelude|Interlude|Afterword|Foreword|Appendix|Author'?s Note|Side Story(?:\\s*[0-9]+)?))",
  "i"
);
const TITLE_NOTE_RE = /[(\[][^()\[\]]*[)\]]\s*$/;
const TITLE_NOISE_RE = /[\s\-—:,.;!?\"'()\[\]]+/g;

function toPosix(filePath) {
  return String(filePath).replace(/\\/g, "/");
}

function resolveReal(targetPath) {
  try {
    return fs.realpathSync(targetPath);
  } catch {
    return path.resolve(targetPath);
  }
}

function anyNonempty(paths) {
  for (const p of paths) {
    if (nonempty(p)) return true;
  }
  return false;
}

function readProgress(filePath) {
  const text = readText(filePath);
  if (text === null) {
    return [null, null, existsPath(filePath) ? "unreadable" : null];
  }
  const schemaMatch = SCHEMA_RE.exec(text);
  const totalMatch = TOTAL_RE.exec(text) || COVERAGE_TOTAL_RE.exec(text);
  const finalMatch = FINAL_RE.exec(text);
  return [
    schemaMatch ? parseInt(schemaMatch[1], 10) : null,
    totalMatch ? parseInt(totalMatch[1], 10) : null,
    finalMatch ? finalMatch[1].toLowerCase() : null,
  ];
}

function readDeclaredTotal(paths) {
  for (const p of paths) {
    const text = readText(p);
    if (text === null) continue;
    const match = TOTAL_RE.exec(text) || TOTAL_FALLBACK_RE.exec(text) || TABLE_CHAPTER_TOTAL_RE.exec(text);
    if (match && parseInt(match[1], 10) > 0) {
      return [parseInt(match[1], 10), toPosix(p)];
    }
  }
  return [null, null];
}

function readSourceHash(paths) {
  for (const p of paths) {
    const text = readText(p);
    if (text === null) continue;
    const match = SOURCE_HASH_RE.exec(text);
    if (match) {
      return [match[1].toLowerCase(), toPosix(p)];
    }
  }
  return [null, null];
}

function readIndexChapters(filePath) {
  if (!nonempty(filePath)) {
    return [[], []];
  }
  const errors = [];
  const chapters = [];
  try {
    const text = decodeUtf8Strict(fs.readFileSync(filePath));
    const { fieldnames, rows } = parseCsvRows(text);
    const required = ["chapter", "word_count", "source_locator", "status", "source_sha256"];
    const fieldSet = new Set(fieldnames);
    const missing = required.filter((col) => !fieldSet.has(col)).sort();
    if (missing.length) {
      return [[], [`chapter_index.csv is missing columns: ${missing.join(", ")}`]];
    }
    for (let i = 0; i < rows.length; i += 1) {
      const rowNumber = i + 2;
      const val = parseStrictInt(rows[i].chapter);
      if (val === null) {
        errors.push(`chapter_index.csv row ${rowNumber} has an invalid chapter number`);
      } else {
        chapters.push(val);
      }
    }
  } catch (err) {
    return [[], [`chapter_index.csv is unreadable: ${err.message}`]];
  }
  const unique = Array.from(new Set(chapters)).sort((a, b) => a - b);
  if (chapters.length !== unique.length) {
    errors.push("chapter_index.csv contains duplicate chapter numbers");
  }
  if (unique.length) {
    const maxCh = unique[unique.length - 1];
    let continuous = unique.length === maxCh;
    if (continuous) {
      for (let i = 0; i < unique.length; i += 1) {
        if (unique[i] !== i + 1) {
          continuous = false;
          break;
        }
      }
    }
    if (!continuous) {
      errors.push("chapter_index.csv chapter numbers are not continuous");
    }
  }
  return [unique, errors];
}

function readIndexIdentities(filePath) {
  if (!nonempty(filePath)) {
    return [];
  }
  try {
    const text = decodeUtf8Strict(fs.readFileSync(filePath));
    return parseCsvRows(text).rows.map((row) => ({ ...row }));
  } catch {
    return [];
  }
}

function readManagedStages(text) {
  if (!text || countOccurrences(text, STATE_START) !== 1 || countOccurrences(text, STATE_END) !== 1) {
    return [false, {}];
  }
  const startIdx = text.indexOf(STATE_START);
  const endIdx = text.indexOf(STATE_END, startIdx + STATE_START.length);
  if (endIdx === -1) {
    return [false, {}];
  }
  const block = text.slice(startIdx + STATE_START.length, endIdx);
  const stages = {};
  let section = null;
  for (const line of block.split("\n")) {
    const stripped = line.trim();
    if (stripped === "### Stage Status") {
      section = "stages";
      continue;
    }
    if (line.startsWith("### ")) {
      section = null;
      continue;
    }
    if (section !== "stages" || !line.trimStart().startsWith("|")) {
      continue;
    }
    const cells = stripped.replace(/^\|+|\|+$/g, "").split("|").map((cell) => cell.trim());
    if (cells.length >= 3 && cells[0] !== "Stage" && cells[0] !== "---") {
      stages[cells[0].toLowerCase()] = { status: cells[1].toLowerCase(), output: cells[2] };
    }
  }
  return [true, stages];
}

function collectNumberedFiles(directory, pattern) {
  const chapters = [];
  const sources = new Map();
  const duplicates = [];
  if (!isDir(directory)) {
    return [chapters, sources, duplicates];
  }
  const entries = fs.readdirSync(directory).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  for (const name of entries) {
    const match = pattern.exec(name);
    if (!match) continue;
    const fullPath = path.join(directory, name);
    if (!nonempty(fullPath)) continue;
    const chapter = parseInt(match[1], 10);
    if (sources.has(chapter)) {
      duplicates.push(`Chapter ${chapter}: ${toPosix(sources.get(chapter))} / ${toPosix(fullPath)}`);
      continue;
    }
    chapters.push(chapter);
    sources.set(chapter, fullPath);
  }
  chapters.sort((a, b) => a - b);
  return [chapters, sources, duplicates];
}

function compactRanges(chapters) {
  const values = Array.from(new Set(chapters)).sort((a, b) => a - b);
  if (!values.length) {
    return [];
  }
  const ranges = [];
  let start = values[0];
  let previous = values[0];
  for (let i = 1; i < values.length; i += 1) {
    const chapter = values[i];
    if (chapter === previous + 1) {
      previous = chapter;
      continue;
    }
    ranges.push(start === previous ? String(start) : `${start}-${previous}`);
    start = previous = chapter;
  }
  ranges.push(start === previous ? String(start) : `${start}-${previous}`);
  return ranges;
}

function relativePosix(root, targetPath) {
  try {
    const rel = path.relative(resolveReal(root), resolveReal(targetPath));
    if (rel !== ".." && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)) {
      return toPosix(rel);
    }
  } catch {
    // fallback below
  }
  return toPosix(targetPath);
}

function summaryKind(filePath) {
  const text = readText(filePath) || "";
  return PROJECTION_RE.test(text.slice(0, 1000)) ? "three_script_projection" : "upstream_summary";
}

function readLegacyBoundaries(text) {
  if (!text) return [];
  const rows = [];
  let inSection = false;
  let header = null;
  for (const line of text.split("\n")) {
    const stripped = line.trim();
    if (stripped.startsWith("#")) {
      if (inSection && rows.length) {
        break;
      }
      inSection = BOUNDARY_HEADING_RE.test(stripped);
      header = null;
      continue;
    }
    if (!inSection || !stripped.startsWith("|")) {
      continue;
    }
    const cells = stripped.replace(/^\|+|\|+$/g, "").split("|").map((cell) => cell.trim());
    if (header === null) {
      if (cells.includes("Chapter")) {
        header = cells;
      }
      continue;
    }
    if (!cells.join("").replace(/^[-: ]+|[-: ]+$/g, "")) {
      continue;
    }
    const record = {};
    for (let i = 0; i < Math.min(header.length, cells.length); i += 1) {
      record[header[i]] = cells[i];
    }
    const numberMatch = /\d+/.exec(record["Chapter"] || "");
    const startMatch = /\d+/.exec(record["Start line"] || "");
    if (!numberMatch) continue;
    rows.push({
      chapter: parseInt(numberMatch[0], 10),
      title: record["Title"] || "",
      start_line: startMatch ? parseInt(startMatch[0], 10) : null,
    });
  }
  return rows;
}

function titleParts(title) {
  let text = String(title || "").normalize("NFKC").trim();
  let label = "";
  for (let i = 0; i < 3; i += 1) {
    const match = TITLE_LABEL_RE.exec(text);
    if (!match || !match[0].trim()) {
      break;
    }
    for (const group of ["number", "english", "numeric", "special"]) {
      if (match.groups && match.groups[group]) {
        label = match.groups[group];
      }
    }
    text = text.slice(match[0].length);
  }
  const strict = text.replace(TITLE_NOISE_RE, "");
  let loose = text;
  while (TITLE_NOTE_RE.test(loose)) {
    loose = loose.replace(TITLE_NOTE_RE, "");
  }
  return [label, strict, loose.replace(TITLE_NOISE_RE, "") || strict];
}

function labelMatches(label, row) {
  const source = String(row.source_chapter ?? "").trim();
  if (!label || !source) return false;
  if (label === source) return true;
  try {
    const { parseNumber } = require("./build_chapter_index.js");
    return isAsciiDigits(source) && parseNumber(label) === parseInt(source, 10);
  } catch {
    return false;
  }
}

function titleCandidates(title, indexRows) {
  const [label, strict, loose] = titleParts(title);
  if (strict) {
    const keys = indexRows.map((row) => [row, titleParts(String(row.title ?? ""))]);
    const strictTier = keys.filter(([, [, rowStrict]]) => rowStrict === strict).map(([row]) => row);
    if (strictTier.length) return strictTier;
    const looseTier = keys
      .filter(([, [, , rowLoose]]) => rowLoose && (rowLoose === loose || loose.includes(rowLoose) || rowLoose.includes(loose)))
      .map(([row]) => row);
    if (looseTier.length) return looseTier;
  }
  return indexRows.filter((row) => labelMatches(label, row));
}

function mapLegacyRow(old, indexRows) {
  const start = old.start_line;
  if (typeof start === "number" && Number.isInteger(start)) {
    for (const row of indexRows) {
      if (parseInt(row.start_line, 10) === start) {
        return parseInt(row.chapter, 10);
      }
    }
  }
  let matches = titleCandidates(String(old.title ?? ""), indexRows);
  if (typeof start !== "number" || !Number.isInteger(start)) {
    return matches.length === 1 ? parseInt(matches[0].chapter, 10) : null;
  }
  const [label, strict] = titleParts(String(old.title ?? ""));
  if (!matches.length && !label && !strict) {
    matches = indexRows.filter(
      (row) => parseInt(row.start_line, 10) <= start && start <= parseInt(row.end_line, 10)
    );
  }
  const distance = (row) => {
    const first = parseInt(row.start_line, 10);
    const last = parseInt(row.end_line, 10);
    return first <= start && start <= last ? 0 : Math.min(Math.abs(start - first), Math.abs(start - last));
  };
  const ranked = [...matches].sort((a, b) => distance(a) - distance(b));
  if (!ranked.length || (ranked.length > 1 && distance(ranked[0]) === distance(ranked[1]))) {
    return null;
  }
  return parseInt(ranked[0].chapter, 10);
}

function leadingSpecialLabels(indexRows) {
  const labels = [];
  for (const row of indexRows) {
    const source = String(row.source_chapter ?? "").trim();
    if (isAsciiDigits(source) && parseInt(source, 10) >= 1) {
      break;
    }
    labels.push(source === "0" ? "Prologue" : source);
  }
  return labels;
}

function mappingAuthorMessage(detail, labels, done) {
  if (labels.length) {
    const prologue = labels.join(", ");
    return (
      `Pausing: ${detail}. Re-detecting chapters treated the opening ${prologue} as a separate chapter. ` +
      `Continuing would shift existing analysis by one chapter: ${prologue} would be skipped and some chapters analyzed twice. Choose one: ` +
      `(1) keep the old chapter numbers (recommended if the previous analysis did not count ${prologue} as a chapter): merge ${prologue} into Chapter 1, reuse the existing ${done} as-is, and do not analyze ${prologue} separately; ` +
      `(2) treat ${prologue} as its own chapter: move existing analysis results into a backup directory (without deleting them) and re-analyze using the new chapter numbers; ` +
      `(3) use a new directory and re-analyze the whole book.`
    );
  }
  return (
    `Pausing: ${detail}; cannot confirm which chapters the existing ${done} correspond to. Choose one: ` +
    `(1) use a new directory and re-analyze the whole book (recommended); (2) if the source was replaced or edited, switch back to the source used for the analysis and continue.`
  );
}

function legacyMappingCheck(root, indexRows) {
  if (!indexRows || !indexRows.length) {
    return null;
  }
  const progressText = readText(path.join(root, "_progress.md"));
  const boundaries = readLegacyBoundaries(progressText);
  const legacyProgress = progressText !== null && (boundaries.length > 0 || !progressText.includes(STATE_START));
  const [, summarySources] = collectNumberedFiles(path.join(root, "chapters"), SUMMARY_RE);
  const oldChapters = new Set();
  for (const [chapter, filePath] of summarySources.entries()) {
    if (summaryKind(filePath) === "upstream_summary") {
      oldChapters.add(chapter);
    }
  }
  const oldKinds = oldChapters.size ? ["per-chapter summaries"] : [];
  if (legacyProgress) {
    const [golden] = collectNumberedFiles(path.join(root, "chapters"), GOLDEN_RE);
    if (golden.length) {
      for (const ch of golden) oldChapters.add(ch);
      oldKinds.unshift("opening three chapter breakdowns");
    }
  }
  if (!oldChapters.size) {
    return null;
  }
  const rows = [...indexRows].sort((a, b) => parseInt(a.chapter, 10) - parseInt(b.chapter, 10));
  const labels = leadingSpecialLabels(rows);
  const done = oldKinds.join(", ");
  let detail;
  let code;
  if (boundaries.length) {
    const byOld = new Map();
    let maxOld = 0;
    for (const row of boundaries) {
      byOld.set(row.chapter, row);
      if (row.chapter > maxOld) maxOld = row.chapter;
    }
    const sortedOld = Array.from(oldChapters).sort((a, b) => a - b);
    const inTable = sortedOld.filter((ch) => ch <= maxOld);
    const checked = inTable.length ? inTable : sortedOld;
    const shifted = [];
    const unknown = [];
    for (const chapter of checked) {
      const old = byOld.get(chapter);
      const mapped = old ? mapLegacyRow(old, rows) : null;
      if (mapped === null) {
        unknown.push(chapter);
      } else if (mapped !== chapter) {
        shifted.push([chapter, mapped]);
      }
    }
    if (!shifted.length && !unknown.length) {
      return null;
    }
    if (shifted.length) {
      const [oldNumber, newNumber] = shifted[0];
      const targetRow = rows.find((row) => parseInt(row.chapter, 10) === newNumber);
      const title = targetRow ? String(targetRow.title ?? "") : "";
      detail = `previous analysis Chapter ${oldNumber} ("${title}") maps to Chapter ${newNumber} in the new index`;
    } else {
      detail = `the chapter table in the previous progress file does not match the source (cannot find chapter ${compactRanges(unknown)[0]})`;
    }
    code = shifted.length ? "legacy_boundary_shift" : "legacy_boundary_unmatched";
  } else {
    const firstSource = String(rows[0].source_chapter ?? "").trim();
    if (isAsciiDigits(firstSource) && parseInt(firstSource, 10) === 1) {
      return null;
    }
    detail = `the source starts with "${firstSource || "unknown"}", and the previous analysis left no chapter table to verify chapter numbers`;
    code = "legacy_identity_unverifiable";
  }
  return {
    code,
    conflict: `Previous analysis chapter numbers disagree with the current index: ${detail}`,
    author_message: mappingAuthorMessage(detail, labels, done),
    fold_prologue_available: labels.length > 0,
    legacy_chapters: Array.from(oldChapters).sort((a, b) => a - b),
  };
}

function listMdFiles(dirPath, recursive) {
  const results = [];
  if (!isDir(dirPath)) return results;
  const walk = (current) => {
    let entries;
    try {
      entries = fs.readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    entries.sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
    for (const entry of entries) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) {
        if (recursive) walk(full);
      } else if (entry.name.endsWith(".md")) {
        results.push(full);
      }
    }
  };
  walk(dirPath);
  return results;
}

function inspect(rootArg, expectedOverride) {
  const root = resolveReal(rootArg);
  const [schema, progressTotal, finalState] = readProgress(path.join(root, "_progress.md"));
  const progressText = readText(path.join(root, "_progress.md"));
  const [indexChapters, indexErrors] = readIndexChapters(path.join(root, "chapter_index.csv"));
  const indexIdentities = readIndexIdentities(path.join(root, "chapter_index.csv"));
  const [managedStatePresent, managedStages] = readManagedStages(progressText);

  const [summaries, summarySources, duplicateSummaries] = collectNumberedFiles(path.join(root, "chapters"), SUMMARY_RE);
  const [golden, goldenSources, duplicateGolden] = collectNumberedFiles(path.join(root, "chapters"), GOLDEN_RE);

  let preferredPaths = new Map();
  let preferredKinds = new Map();
  for (const [chapter, filePath] of summarySources.entries()) {
    preferredPaths.set(chapter, relativePosix(root, filePath));
    preferredKinds.set(chapter, summaryKind(filePath));
  }
  for (const [chapter, filePath] of goldenSources.entries()) {
    if (!preferredPaths.has(chapter)) {
      preferredPaths.set(chapter, relativePosix(root, filePath));
      preferredKinds.set(chapter, "golden_analysis");
    }
  }

  let expected = expectedOverride !== null && expectedOverride !== undefined ? expectedOverride : null;
  let expectedSource = expected !== null ? "argument" : null;
  if (expected === null && indexChapters.length && !indexErrors.length) {
    expected = indexChapters[indexChapters.length - 1];
    expectedSource = "chapter_index.csv";
  }
  if (expected === null && progressTotal !== null && (finalState === "completed" || finalState === "completed_with_errors")) {
    expected = progressTotal;
    expectedSource = "_progress.md";
  }
  if (expected === null) {
    const [declared, source] = readDeclaredTotal([
      path.join(root, "breakdown-report.md"),
      path.join(root, "summary.md"),
      path.join(root, "quick-preview.md"),
    ]);
    expected = declared;
    expectedSource = source ? path.basename(source) : null;
  }
  if (expected === null && progressTotal !== null) {
    expected = progressTotal;
    expectedSource = "_progress.md";
  }

  const expectedSet = new Set();
  if (expected) {
    for (let ch = 1; ch <= expected; ch += 1) expectedSet.add(ch);
  }
  const unionSemanticSet = new Set(preferredPaths.keys());
  const summarySet = new Set(summaries);
  const missingSemantic = Array.from(expectedSet).filter((ch) => !unionSemanticSet.has(ch)).sort((a, b) => a - b);
  const outOfRangeSemantic = expected ? Array.from(unionSemanticSet).filter((ch) => !expectedSet.has(ch)).sort((a, b) => a - b) : [];
  const missingSummaries = Array.from(expectedSet).filter((ch) => !summarySet.has(ch)).sort((a, b) => a - b);
  const outOfRangeSummaries = expected ? Array.from(summarySet).filter((ch) => !expectedSet.has(ch)).sort((a, b) => a - b) : [];

  const primary = {
    emotion_module: nonempty(path.join(root, "plot", "emotion-modules.md")),
    rhythm: nonempty(path.join(root, "plot", "pacing.md")),
  };
  const plotDir = path.join(root, "plot");
  const excludedPlotNames = new Set(["README.md", "storylines.md", "pacing.md", "emotion-modules.md", "scattered-plot.md"]);
  const assets = {
    report: nonempty(path.join(root, "breakdown-report.md")),
    style: nonempty(path.join(root, "style.md")),
    storyline: nonempty(path.join(plotDir, "storylines.md")),
    plot_units: isDir(plotDir)
      ? anyNonempty(listMdFiles(plotDir, false).filter((p) => !excludedPlotNames.has(path.basename(p))))
      : false,
    characters: isDir(path.join(root, "characters"))
      ? anyNonempty(listMdFiles(path.join(root, "characters"), false).filter((p) => !["relationships.md", "relationship-chart.md"].includes(path.basename(p))))
      : false,
    settings: isDir(path.join(root, "settings"))
      ? anyNonempty(listMdFiles(path.join(root, "settings"), true))
      : false,
    batch_cache: isDir(path.join(root, "_analysis_cache"))
      ? anyNonempty(listMdFiles(path.join(root, "_analysis_cache"), false).filter((p) => path.basename(p).startsWith("batch-")))
      : false,
    chapter_index: nonempty(path.join(root, "chapter_index.csv")),
  };

  const hasAny =
    unionSemanticSet.size > 0 ||
    Object.values(assets).some(Boolean) ||
    Object.values(primary).some(Boolean) ||
    nonempty(path.join(root, "_progress.md"));

  const semanticCoverageComplete =
    unionSemanticSet.size > 0 &&
    ((expected !== null && !missingSemantic.length && !outOfRangeSemantic.length) ||
      (expected === null && (finalState === "completed" || finalState === "completed_with_errors")));
  const summaryCoverageComplete =
    summaries.length > 0 && expected !== null && !missingSummaries.length && !outOfRangeSummaries.length;
  const standardCoverageComplete =
    unionSemanticSet.size > 0 &&
    expected !== null &&
    unionSemanticSet.size === expectedSet.size &&
    Array.from(unionSemanticSet).every((ch) => expectedSet.has(ch));
  const legacyCore = assets.report && summaryCoverageComplete && (assets.storyline || assets.plot_units);
  const managedPipelineComplete = ["stage1", "stage2", "stage3", "stage4", "stage5", "stage6"].every(
    (stage) => managedStages[stage] && managedStages[stage].status === "completed"
  );
  const usableUpstreamComplete =
    Object.values(primary).every(Boolean) &&
    assets.report &&
    standardCoverageComplete &&
    (managedPipelineComplete ||
      ((finalState === "completed" || finalState === "completed_with_errors") && (assets.storyline || assets.plot_units)));

  if (expected) {
    preferredPaths = new Map(Array.from(preferredPaths.entries()).filter(([ch]) => expectedSet.has(ch)));
    preferredKinds = new Map(Array.from(preferredKinds.entries()).filter(([ch]) => expectedSet.has(ch)));
  }
  const semanticSet = new Set(preferredPaths.keys());

  const fullResultAvailable = usableUpstreamComplete || legacyCore;
  const mixedSources = new Set(preferredKinds.values()).size > 1;

  const mappingConflicts = [];
  let mappingBlockedChapters = [];
  const mapping = indexIdentities.length ? legacyMappingCheck(root, indexIdentities) : null;
  if (mapping) {
    const blockedSource = expectedSet.size ? expectedSet : new Set(indexChapters);
    mappingBlockedChapters = Array.from(blockedSource).sort((a, b) => a - b);
    mappingConflicts.push(String(mapping.conflict));
  }

  const stageRepairs = [];
  if (semanticCoverageComplete) {
    const legacyCompleted = finalState === "completed" || finalState === "completed_with_errors";
    if (!primary.emotion_module) stageRepairs.push("stage3_emotion");
    if (!primary.rhythm) stageRepairs.push("stage3_rhythm");
    if ((!legacyCompleted || Boolean(managedStages.stage4)) && (!assets.characters || !assets.settings)) stageRepairs.push("stage4");
    if (!assets.report) stageRepairs.push("stage5");
    if (!assets.style) stageRepairs.push("stage6_style");
    for (const stage of ["stage3", "stage4", "stage5", "stage6"]) {
      const row = managedStages[stage];
      const hasRepair = () => stageRepairs.includes(stage) || stageRepairs.some((item) => item.startsWith(stage + "_"));
      if (row && row.status !== "completed" && !hasRepair()) {
        stageRepairs.push(stage);
      } else if (row && row.status === "completed" && row.output && !hasRepair()) {
        const recordedOutputs = row.output.split(";").map((item) => item.trim()).filter(Boolean);
        if (recordedOutputs.some((relPath) => !nonempty(path.join(root, relPath)))) {
          stageRepairs.push(stage);
        }
      } else if (managedStatePresent && !legacyCompleted && !row) {
        if (!hasRepair()) {
          stageRepairs.push(stage);
        }
      }
    }
  }

  let classification;
  let recommendedPath;
  if (!hasAny) {
    classification = "empty";
    recommendedPath = "new_analysis";
  } else if (usableUpstreamComplete) {
    classification = "current_complete";
    recommendedPath = stageRepairs.length ? "repair_stages" : "direct_use";
  } else if (legacyCore) {
    classification = "legacy_complete";
    recommendedPath = stageRepairs.length ? "repair_stages" : "direct_use";
  } else if (semanticCoverageComplete) {
    classification = "partial_or_mixed";
    recommendedPath = stageRepairs.length ? "repair_stages" : "enhance_existing";
  } else {
    classification = "partial_or_mixed";
    recommendedPath = expected && missingSemantic.length ? "continue_partial" : "enhance_existing";
  }

  const conflicts = [...indexErrors];
  for (const item of duplicateSummaries) conflicts.push(`Duplicate summary: ${item}`);
  for (const item of duplicateGolden) conflicts.push(`Duplicate opening breakdown: ${item}`);
  conflicts.push(...mappingConflicts);
  if (finalState === "completed" && !usableUpstreamComplete) {
    conflicts.push("Progress marks completed, but primary artifacts or per-chapter coverage are incomplete");
  }
  if (finalState === "completed_with_errors" && !semanticCoverageComplete) {
    conflicts.push("Progress marks completed_with_errors; confirm usable scope from failures and pending-verification notes");
  }
  if (indexChapters.length && expected && indexChapters[indexChapters.length - 1] !== expected) {
    conflicts.push("Mechanical index chapter count does not match expected chapter count");
  }

  const [sourceHash, sourceHashPath] = readSourceHash([path.join(root, "_progress.md")]);
  const contractAudit = validateLongOutput(root);
  const contractWarnings = contractAudit.errors || [];

  const preferredByChapterObj = {};
  for (const ch of Array.from(preferredKinds.keys()).sort((a, b) => a - b)) {
    preferredByChapterObj[String(ch)] = preferredKinds.get(ch);
  }
  const preferredPathsObj = {};
  for (const ch of Array.from(preferredPaths.keys()).sort((a, b) => a - b)) {
    preferredPathsObj[String(ch)] = preferredPaths.get(ch);
  }

  return {
    root: String(root),
    classification,
    recommended_path: recommendedPath,
    schema_version: schema,
    final_state: finalState,
    expected_chapters: expected,
    expected_chapters_source: expectedSource,
    completed_summary_chapters: summaries,
    missing_summary_chapters: missingSummaries,
    out_of_range_summary_chapters: outOfRangeSummaries,
    completed_semantic_chapters: Array.from(semanticSet).sort((a, b) => a - b),
    missing_semantic_chapters: missingSemantic,
    out_of_range_semantic_chapters: outOfRangeSemantic,
    semantic_coverage_complete: semanticCoverageComplete,
    full_result_available: fullResultAvailable,
    chapter_sources: {
      priority: ["upstream_summary", "three_script_projection", "golden_analysis"],
      upstream_summary: { chapters: summaries, ranges: compactRanges(summaries) },
      golden_analysis: { chapters: golden, ranges: compactRanges(golden) },
      preferred_by_chapter: preferredByChapterObj,
      preferred_paths: preferredPathsObj,
    },
    source_hash: sourceHash,
    source_hash_source: sourceHashPath,
    primary_artifacts: primary,
    reusable_assets: assets,
    legacy_capabilities: {
      benchmark_reference: fullResultAvailable || assets.report || assets.plot_units || semanticSet.size > 0,
      import_facts: semanticSet.size > 0,
      writing_style_reference: assets.style,
    },
    current_capabilities: {
      emotion_module_recall: primary.emotion_module,
      rhythm_reference_recall: primary.rhythm,
      source_location: assets.chapter_index,
    },
    mixed_sources: mixedSources,
    stage_repairs: stageRepairs,
    managed_stage_status: managedStages,
    chapter_mapping_conflicts: mappingConflicts,
    chapter_mapping_blocked_chapters: mappingBlockedChapters,
    chapter_mapping_author_message: mapping ? mapping.author_message : null,
    provenance_requires_review: mixedSources || (hasAny && schema === null),
    contract_warnings: contractWarnings,
    conflicts,
    notes: [
      "This check scans only the standard upstream paths inside the supplied book directory; it does not scan other projects or disks.",
      "Routing must use completed_semantic_chapters; missing per-chapter summary files do not mean semantic results are missing.",
      "direct_use means reuse by default; re-extract existing results only when the user explicitly asks to enhance them.",
      "Use a new directory for a full re-analysis; this check does not offer an in-place redo entry.",
    ],
  };
}

function compactPayload(payload) {
  const result = { ...payload };
  const semantic = result.completed_semantic_chapters;
  const missing = result.missing_semantic_chapters;
  delete result.completed_semantic_chapters;
  delete result.missing_semantic_chapters;
  result.semantic_coverage = {
    completed_count: semantic.length,
    completed_ranges: compactRanges(semantic),
    missing_count: missing.length,
    missing_ranges: compactRanges(missing),
  };
  delete result.completed_summary_chapters;
  delete result.missing_summary_chapters;
  delete result.out_of_range_summary_chapters;
  delete result.out_of_range_semantic_chapters;
  const sourceInfo = { ...result.chapter_sources };
  delete sourceInfo.preferred_by_chapter;
  delete sourceInfo.preferred_paths;
  for (const key of ["upstream_summary", "golden_analysis"]) {
    const entry = { ...sourceInfo[key] };
    entry.count = entry.chapters.length;
    delete entry.chapters;
    sourceInfo[key] = entry;
  }
  result.chapter_sources = sourceInfo;
  return result;
}

function sortKeysDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = sortKeysDeep(value[key]);
    }
    return out;
  }
  return value;
}

function printHelp() {
  process.stdout.write(
    "usage: inspect_existing_assets.js --root ROOT [--expected-chapters N] [--compact]\n\n" +
    "Inspect reusable long-analysis assets without changing user files.\n\n" +
    "options:\n" +
    "  --root ROOT                deconstructions/{Book} directory\n" +
    "  --expected-chapters N      Known total chapter count; inferred from standard paths when omitted\n" +
    "  --compact                  Omit per-chapter arrays and print a range summary for runtime routing\n" +
    "  -h, --help                 show this help message and exit\n"
  );
}

function parseArgs(argv) {
  const args = { root: null, expectedChapters: null, compact: false };
  for (let i = 0; i < argv.length; i += 1) {
    const tok = argv[i];
    if (tok === "-h" || tok === "--help") {
      printHelp();
      return { help: true };
    }
    let flag = tok;
    let inlineVal = null;
    const eqIdx = tok.indexOf("=");
    if (tok.startsWith("--") && eqIdx !== -1) {
      flag = tok.slice(0, eqIdx);
      inlineVal = tok.slice(eqIdx + 1);
    }
    const nextVal = () => {
      if (inlineVal !== null) return inlineVal;
      if (i + 1 >= argv.length) throw new Error(`missing_argument:${flag}`);
      i += 1;
      return argv[i];
    };
    if (flag === "--root") {
      args.root = nextVal();
    } else if (flag === "--expected-chapters") {
      const raw = nextVal();
      const parsed = parseStrictInt(raw);
      if (parsed === null) throw new Error(`invalid_int:${raw}`);
      args.expectedChapters = parsed;
    } else if (flag === "--compact") {
      args.compact = true;
    } else {
      throw new Error(`unknown_argument:${tok}`);
    }
  }
  if (!args.root) {
    throw new Error("--root is required");
  }
  if (args.expectedChapters !== null && args.expectedChapters < 1) {
    throw new Error("--expected-chapters must be greater than 0");
  }
  return args;
}

function main(argv = process.argv.slice(2)) {
  let args;
  try {
    args = parseArgs(argv);
    if (args.help) return 0;
  } catch (err) {
    process.stderr.write(`error: ${err.message}\n`);
    return 2;
  }
  try {
    if (!existsPath(args.root)) {
      throw new Error(`root_not_found:${args.root}`);
    }
    if (!isDir(args.root)) {
      throw new Error(`root_is_not_directory:${args.root}`);
    }
    // Force a directory read here so an unreadable path fails before it can
    // be mistaken for an empty new-analysis project.
    fs.readdirSync(args.root);
    let payload = inspect(args.root, args.expectedChapters);
    if (args.compact) {
      payload = compactPayload(payload);
    }
    process.stdout.write(JSON.stringify(sortKeysDeep(payload), null, 2) + "\n");
    return 0;
  } catch (err) {
    process.stdout.write(JSON.stringify({ ok: false, error: err && err.message ? err.message : String(err) }) + "\n");
    return 2;
  }
}

module.exports = {
  inspect,
  compactPayload,
  legacyMappingCheck,
  legacy_mapping_check: legacyMappingCheck,
  sortKeysDeep,
  listMdFiles,
  resolveReal,
  toPosix,
  main,
};

if (require.main === module) {
  process.exitCode = main();
}
