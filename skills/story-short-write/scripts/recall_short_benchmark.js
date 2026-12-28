#!/usr/bin/env node
'use strict';

/**
 * Short-benchmark recall and batch state-check tool for story-short-write (zero dependencies).
 *
 * Usage:
 *   node skills/story-short-write/scripts/recall_short_benchmark.js --stage plan|opening|mid|climax|revise|state-check|all [--project <short-story dir>] [--benchmark <book title or deconstruction dir>] [--json]
 *
 * Conventions:
 *   - plan        : planning/outline stage; extracts _meta.json, five-part structure and emotion curve/expectations, story core (core emotional movement and 80/20 old-new mix), opening/ending, plot segments and linked sequences (with three checks before borrowing), full cast/relationships and hook payoffs, core scene progression and pitfalls
 *   - opening     : Phase 3 opening batch; same-genre source excerpt 1 (opening hook) + voice reference data + opening focus + this segment's plot segment + memorable-line reference + core techniques + pitfalls (different genre skips excerpts and lines)
 *   - mid         : Phase 3 middle confrontation/paywall batch; same-genre source excerpt 2 (dialogue clash or antagonist pressure) + voice reference data + middle plot segment + confrontation lines reference + core techniques + pitfalls
 *   - climax      : Phase 3 climax payoff batch; same-genre source excerpt 3 (climax payoff or settled account) + voice reference data + ending echo + climax plot segment + climax lines reference + core techniques + pitfalls
 *   - revise      : Phase 4 polish/deslop/delivery check; outputs pacing and paywall share reference, voice reference data, pitfalls and weaknesses, same-genre line reference, and auto-runs state-check across sections
 *   - state-check : lightweight Phase 3/4 batch state check (scans written draft.md sections for character names, amounts, time points and key prop movement to catch contradictions)
 *   - all         : output plan + three source excerpts + revise information at once (for quick benchmark review)
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { readProjectSettings, stripProjectExamples } = require('./slice-genre-pack.js');

const VALID_STAGES = new Set(['plan', 'opening', 'mid', 'climax', 'revise', 'state-check', 'all']);
const STAGE_SLICE_INDEX = { opening: 1, mid: 2, climax: 3 };
const WORKSPACE_MARKERS = ['.story-deployed', '.active-book', 'novels', 'short-stories', 'deconstructions'];

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu;

const USAGE =
  'Usage: node recall_short_benchmark.js --stage plan|opening|mid|climax|revise|state-check|all [--project <short-story dir>] [--benchmark <book title or deconstruction dir>] [--json]\n';

function visibleWords(text) {
  const matches = String(text || '').match(WORD_RE);
  return matches ? matches.length : 0;
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function isDir(p) {
  try {
    return fs.statSync(p).isDirectory();
  } catch {
    return false;
  }
}

function readUtf8(filePath) {
  try {
    if (!isFile(filePath)) return null;
    return fs.readFileSync(filePath, 'utf8').replace(/^\ufeff/, '').replace(/\r\n?/g, '\n');
  } catch {
    return null;
  }
}

function trimCap(text, maxChars) {
  const arr = Array.from(String(text || '').trim());
  if (arr.length <= maxChars) return arr.join('');
  return `${arr.slice(0, maxChars).join('').replace(/[,.;:\s]+$/, '')}...`;
}

function findWorkspaceRoot(projectDir) {
  if (!projectDir) return null;
  let cur = path.resolve(projectDir);
  let home = null;
  try {
    home = path.resolve(os.homedir());
  } catch {
    home = null;
  }
  for (let depth = 0; depth < 6; depth += 1) {
    if (home && cur === home) break;
    if (WORKSPACE_MARKERS.some((m) => isFile(path.join(cur, m)) || isDir(path.join(cur, m)))) {
      return cur;
    }
    const parent = path.dirname(cur);
    if (parent === cur) break;
    cur = parent;
  }
  return path.resolve(projectDir);
}

function ownBookNames(projectDir) {
  const names = new Set();
  if (!projectDir) return names;
  names.add(path.basename(path.resolve(projectDir)));
  const settings = readProjectSettings(projectDir);
  const m = /^[ \t]*[-*+]?[ \t]*(?:Working title|Title)(?:[ \t]*\([^)]*\))?[ \t]*:[ \t]*(.+)$/im.exec(settings);
  if (m && !m[1].includes('{')) {
    const cleaned = m[1]
      .replace(/\s*\([^)]*\)/g, '')
      .replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, '')
      .trim();
    if (cleaned) names.add(cleaned);
  }
  return names;
}

function searchRoots(projectDir) {
  const roots = [];
  const pushUnique = (d) => {
    if (d && !roots.includes(d)) roots.push(d);
  };
  if (projectDir) {
    const abs = path.resolve(projectDir);
    pushUnique(path.join(abs, 'benchmarks'));
    pushUnique(path.join(abs, 'deconstructions'));
    pushUnique(path.join(path.dirname(abs), 'deconstructions'));
    const ws = findWorkspaceRoot(abs);
    if (ws) pushUnique(path.join(ws, 'deconstructions'));
  }
  return roots;
}

function parseBenchmarkTable(settingsText) {
  if (!settingsText) return { primary: null, secondaries: [], disabled: false };
  const secMatch = /^#{2,3}[ \t]*(?:Reference books|References)[^\n]*\n([\s\S]*?)(?=^#{1,3}[ \t]|$(?![\r\n]))/m.exec(stripProjectExamples(settingsText));
  if (!secMatch) return { primary: null, secondaries: [], disabled: false };
  const body = secMatch[1];
  const primaries = [];
  const secondaries = [];
  let disabled = body.split('\n').some((line) =>
    /^(?:[-*+]\s*)?(?:(?:Main reference|Reference books|References)\s*:\s*)?(?:None|No|No benchmarks?|Skip|Not applicable|N\/A)(?:$|[,.;(])/i.test(line.trim()),
  );
  for (const { header, rows } of parseMarkdownTables(body)) {
    const title = header.findIndex((h) => /^book$/i.test(h.trim()));
    const role = header.findIndex((h) => /main\s*\/\s*secondary\s*reference/i.test(h));
    const relation = header.findIndex((h) => /same genre\s*\/\s*different genre/i.test(h));
    const note = header.findIndex((h) => /techniques to learn/i.test(h));
    if (title < 0 || new Set(header).size !== header.length) continue;
    for (const row of rows) {
      const name = (row[title] || '').replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, '').trim();
      if (!name || name.startsWith('{')) continue;
      if (/^(?:None|No|No benchmarks?|Not applicable|N\/A|Skip)$/i.test(name)) {
        disabled = true;
        continue;
      }
      const roleValue = row[role] || '';
      const book = { name, note: row[note] || '', sameTag: row.length === header.length ? (row[relation] || '') : '' };
      if (/^Main reference$/i.test(roleValue.trim())) primaries.push(book);
      if (/^Secondary reference$/i.test(roleValue.trim())) secondaries.push(book);
    }
  }
  const primary = !disabled && primaries.length === 1 ? primaries[0] : null;
  if (primary && secondaries.some((book) => book.name === primary.name)) primary.sameTag = '';
  return { primary, secondaries, disabled };
}

function isShortAnalysisDir(dir) {
  return (
    isFile(path.join(dir, '_meta.json')) ||
    isFile(path.join(dir, 'writing-techniques.md')) ||
    isFile(path.join(dir, 'plot-beats.md')) ||
    isFile(path.join(dir, 'breakdown-report.md'))
  );
}

function locateBenchmarkDir(projectDir, explicitBenchmark) {
  const mine = ownBookNames(projectDir);
  const roots = searchRoots(projectDir);
  const settings = projectDir ? readProjectSettings(projectDir) : '';
  const { primary: regPrimary, secondaries: regSecondaries, disabled } = parseBenchmarkTable(settings);

  const resolveByName = (name) => {
    if (!name || mine.has(name)) return null;
    for (const root of roots) {
      const cand = path.join(root, name);
      if (isDir(cand) && isShortAnalysisDir(cand)) return cand;
    }
    return null;
  };

  if (disabled) return { primary: null, secondaries: [], disabled: true };
  if (explicitBenchmark) {
    const cleanName = explicitBenchmark.replace(/^["'“”‘’«»]+|["'“”‘’«»]+$/g, '').trim();
    const asPath = path.resolve(explicitBenchmark);
    const dir = isDir(asPath) ? asPath : resolveByName(cleanName);
    if (!dir) return { primary: null, secondaries: [], error: `Benchmark directory or book title not found: ${explicitBenchmark}` };
    const registeredDir = regPrimary && resolveByName(regPrimary.name);
    const registered = registeredDir && fs.realpathSync(registeredDir) === fs.realpathSync(dir) ? regPrimary : null;
    return { primary: { ...registered, dir, name: registered ? registered.name : path.basename(dir) }, secondaries: [] };
  }

  let primary = null;
  if (regPrimary) {
    const dir = resolveByName(regPrimary.name);
    if (dir) {
      primary = { dir, name: regPrimary.name, sameTag: regPrimary.sameTag || '', note: regPrimary.note || '' };
    } else {
      // The author registered a main reference but no deconstruction directory exists; never silently swap books.
      return { primary: null, secondaries: [], missingRegistered: regPrimary.name };
    }
  }
  if (!primary) return { primary: null, secondaries: [] };

  const secondaries = [];
  for (const sec of regSecondaries.slice(0, 2)) {
    const dir = resolveByName(sec.name);
    if (dir && (!primary || dir !== primary.dir)) {
      secondaries.push({ dir, name: sec.name, sameTag: sec.sameTag || '', note: sec.note || '' });
    }
  }
  return { primary, secondaries };
}

function extractSection(text, headingRe) {
  if (!text) return '';
  const lines = text.split('\n');
  let start = -1;
  let level = 3;
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(#{1,6})\s+(.+)$/.exec(lines[i]);
    if (m && headingRe.test(m[2].trim())) {
      start = i + 1;
      level = m[1].length;
      break;
    }
  }
  if (start < 0) return '';
  const out = [];
  for (let i = start; i < lines.length; i += 1) {
    const m = /^(#{1,6})\s+/.exec(lines[i]);
    if (m && m[1].length <= level) break;
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}

function compactLines(block, maxLines = 6, maxChars = 260) {
  if (!block) return '';
  const lines = block
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('<!--') && !/^```/.test(l) && !/^\{.*\}$/.test(l))
    .slice(0, maxLines);
  return trimCap(lines.join('\n'), maxChars);
}

function isScenePlaceholder(val) {
  const t = String(val || '').trim();
  if (!t) return true;
  if (/^[-—–…·./]+$/.test(t)) return true;
  if (/^\{[^}]*\}$/.test(t) || /\{[^}]{1,40}\}/.test(t)) return true;
  if (/^\[?(?:to be filled|to fill|incomplete|example|sample|TODO|TBD|placeholder)\]?$/i.test(t)) return true;
  if (/^(?:to be filled|to fill|example|sample|placeholder|none|N\/A|TODO|TBD)\b/i.test(t)) return true;
  return false;
}

function parseSectionNumber(sceneLabel) {
  const s = String(sceneLabel || '').trim();
  if (!s) return null;
  const section = /Section\s*(\d+)/i.exec(s);
  if (section) return Number(section[1]);
  const chapter = /Chapter\s*(\d+)/i.exec(s);
  if (chapter) return Number(chapter[1]);
  const lead = /^(\d+)\s*[.\-–—:]/.exec(s);
  if (lead) return Number(lead[1]);
  return null;
}

function parseSceneProgression(content) {
  if (!content) return [];
  const sec = extractSection(withoutQuotedText(content), /^(?:Core\s+)?Scene (?:Information )?(?:Progression|Expansion|Development|Unfolding)(?:\s|$|\()/i);
  if (!sec) return [];
  const lines = sec.split('\n');
  const rows = [];
  let inFence = false;
  let i = 0;
  while (i < lines.length) {
    const line = lines[i].trim();
    if (/^```/.test(line)) {
      inFence = !inFence;
      i += 1;
      continue;
    }
    if (
      !inFence &&
      line.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim()) &&
      lines[i + 1].includes('-')
    ) {
      const parseRow = (rowLine) =>
        rowLine
          .trim()
          .replace(/^\|+|\|+$/g, '')
          .split('|')
          .map((c) => c.trim());
      const header = parseRow(line);
      i += 2;
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = parseRow(lines[i]);
        if (header.length >= 5 && cells.length >= 5 && cells.slice(0, 5).every((c) => !isScenePlaceholder(c))) {
          rows.push({
            scene: cells[0],
            signal: cells[1],
            initial_reaction: cells[2],
            pressure: cells[3],
            reveal: cells[4],
          });
        }
        i += 1;
      }
      continue;
    }
    i += 1;
  }
  return rows;
}

function formatSceneProgressionRow(row) {
  if (!row) return '';
  return trimCap(
    `- **${row.scene}**: Signal "${row.signal}" -> First reaction "${row.initial_reaction}" -> Pressure "${row.pressure}" -> Reveal and second reaction "${row.reveal}"`,
    220
  );
}

function selectSceneProgressionForStage(rows, stage) {
  if (!Array.isArray(rows) || !rows.length) return null;
  if (rows.length === 1) return rows[0];
  const nums = rows.map((r) => parseSectionNumber(r.scene));
  const validNums = nums.filter((n) => n !== null);
  const maxNum = validNums.length ? Math.max(...validNums) : null;
  const midIdx = Math.floor(rows.length / 2);

  let bestRow = rows[0];
  let bestScore = -Infinity;
  rows.forEach((row, idx) => {
    const label = row.scene || '';
    const num = nums[idx];
    let score = 0;
    if (stage === 'opening') {
      if (/opening|hook|start|begin|first|inciting|intro|setup/i.test(label)) score += 4;
      if (num !== null && num <= 2) score += num === 1 ? 3.5 : 3;
      if (/climax|payoff|ending|finale|resolution/i.test(label)) score -= 3;
      score -= idx * 0.01;
    } else if (stage === 'mid') {
      if (/mid|middle|paywall|confront|pressure|escalat|turn|twist/i.test(label)) score += 4;
      if (num !== null && num >= 3 && num <= 6) score += 3;
      if (/opening|hook|start|ending|finale|resolution/i.test(label)) score -= 2;
      score -= Math.abs(idx - midIdx) * 0.01;
    } else if (stage === 'climax') {
      if (/climax|payoff|ending|resolution|twist|comeuppance|finale|showdown|reveal/i.test(label)) score += 4;
      if (num !== null && num >= 7) score += 3.5;
      else if (num !== null && maxNum !== null && num === maxNum && num >= 4) score += 3;
      if (/opening|hook|start|first/i.test(label)) score -= 3;
      score += idx * 0.01;
    }
    if (score > bestScore) {
      bestScore = score;
      bestRow = row;
    }
  });
  return bestRow;
}

function parseVoiceSlices(craftText) {
  if (!craftText) return [];
  const sec = extractSection(craftText, /^(?:Source\s+)?(?:Prose\s+)?Voice Slices(?:\s|$|\()/i);
  if (!sec) return [];
  const lines = sec.split('\n');
  const slices = [];
  let cur = null;
  for (const raw of lines) {
    const line = raw.trim();
    const hm = /^\*{2}(?:Voice\s+)?Slice\s*(\d+)\s*[|:.\-–—]\s*([^*]+)\*{2}(.*)$/i.exec(line) ||
      /^#{3,5}\s+(?:Voice\s+)?Slice\s*(\d+)\s*[|:.\-–—]\s*(.+)$/i.exec(line);
    if (hm) {
      if (cur) slices.push(cur);
      cur = {
        index: Number(hm[1]),
        title: hm[2].trim(),
        posNote: (hm[3] || '').trim(),
        quoteLines: [],
        rhythmNote: '',
      };
      continue;
    }
    if (!cur) continue;
    if (/^>\s?/.test(line)) {
      const body = line.replace(/^>\s?/, '').trim();
      if (body && !/^\{.*\}$/.test(body)) cur.quoteLines.push(body);
    } else if (/^[-*+]\s*Rhythm note\s*:/i.test(line)) {
      cur.rhythmNote = line.replace(/^[-*+]\s*Rhythm note\s*:\s*/i, '').trim();
    }
  }
  if (cur) slices.push(cur);
  return slices.map((s) => ({
    index: s.index,
    title: s.title,
    pos_note: s.posNote,
    text: s.quoteLines.join('\n').trim(),
    rhythm_note: s.rhythmNote,
  }));
}

function compressPlotNodes(nodesText, maxNodes = 24) {
  if (!nodesText) return '';
  const lines = nodesText.split('\n');
  const out = [];
  let nodeCount = 0;
  for (const raw of lines) {
    const line = raw.trim();
    if (/^###\s+/.test(line)) {
      out.push(line);
      continue;
    }
    if (/^N\d+\s+\*\*/.test(line)) {
      nodeCount += 1;
      if (nodeCount <= maxNodes) {
        out.push(`- ${trimCap(line.replace(/\*\*/g, ''), 95)}`);
      }
    }
  }
  if (nodeCount > maxNodes) {
    out.push(`(${nodeCount} nodes total; showing the first ${maxNodes})`);
  }
  return trimCap(out.join('\n'), 1000);
}

function parseMeta(benchDir) {
  const raw = readUtf8(path.join(benchDir, '_meta.json'));
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function resolveSameGenre(primary) {
  const tag = String(primary.sameTag || '').trim();
  if (/^Same genre$/i.test(tag)) return true;
  if (/^Different genre$/i.test(tag)) return false;
  return null;
}

function withoutQuotedText(text) {
  return text.replace(/“[^“”\n]*”|‘[^‘’\n]*’|"[^"\n]*"|«[^«»\n]*»/g, '...');
}

// Quoted columns and style remarks in the breakdown report also respect the same-genre permit.
function reportStructureOnly(report) {
  return withoutQuotedText(report).split('\n').filter((line) =>
    !/^\s*(?:>|(?:[-*+]\s+)?\*{0,2}(?:Opening\s*\/\s*first\s+\d+\s+source\s+sentences?|Last paragraph|Source quote|Original quote|Original excerpt|Excerpt)\*{0,2}\s*:|\|\s*(?:Narrative Voice[^|]*|Memorable Point|Shareability[^|]*|Memorable Line|Source Quote)\s*\|)/i.test(line))
    .map((line) => line.replace(/,\s*(?:source|original)\s+(?:quote|line)s?\s*:\s*[^|]*/gi, ''))
    .join('\n');
}

function parseMarkdownTables(text) {
  if (!text) return [];
  const lines = String(text).split('\n');
  const tables = [];
  let inFence = false;
  let i = 0;
  while (i < lines.length - 1) {
    const line = lines[i].trim();
    if (/^```/.test(line)) {
      inFence = !inFence;
      i += 1;
      continue;
    }
    const sep = lines[i + 1].trim();
    if (!inFence && line.startsWith('|') && sep.includes('|') && sep.includes('-') && /^[\s:|-]+$/.test(sep)) {
      const splitRow = (raw) =>
        raw
          .trim()
          .replace(/^\|+|\|+$/g, '')
          .split('|')
          .map((c) => c.trim());
      const header = splitRow(line);
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        rows.push(splitRow(lines[j]));
        j += 1;
      }
      tables.push({ header, rows });
      i = j;
    } else {
      i += 1;
    }
  }
  return tables;
}

function compactTableRows(text, maxRows = 6, maxRowChars = 120, includeQuotes = true) {
  const out = [];
  for (const { header, rows } of parseMarkdownTables(text)) {
    if (!header.length || !rows.length) continue;
    for (const r of rows) {
      if (!r.length || isScenePlaceholder(r[0])) continue;
      const pairs = header
        .map((h, idx) => {
          if (!includeQuotes && /iconic quote|memorable line|source quote|original quote|original excerpt/i.test(h)) return '';
          const val = (r[idx] || '').replace(/\*\*/g, '').trim();
          return val && !isScenePlaceholder(val) && !/^(?:None|N\/A)$/i.test(val) ? `${h}: ${val}` : '';
        })
        .filter(Boolean);
      if (pairs.length) out.push(`- ${trimCap(pairs.join(' | '), maxRowChars)}`);
      if (out.length >= maxRows) return out;
    }
  }
  return out;
}

function extractStoryCoreStructured(report) {
  const coreSec = extractSection(report, /^Story Core/i);
  const legacyInnov = compactLines(extractSection(report, /^(?:Core Hook and 80\/20 Innovation|Core Hook and 80-20 Innovation|80\/20 Innovation)/i), 6, 260);
  if (!coreSec) {
    return {
      digest: legacyInnov,
      fields: { one_liner: '', hook_model: '', classic_80: '', innovation_20: '' },
    };
  }
  const coreLines = coreSec
    .split('\n')
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('<!--') && !/^```/.test(l) && !/^\{.*\}$/.test(l));
  const pickLabeled = (re) => {
    const hit = coreLines.find((l) => re.test(l));
    if (!hit) return '';
    return hit.replace(/^(?:[-*+]\s*)?\*{0,2}[^:*]+?\*{0,2}:\s*/, '').trim();
  };
  const oneLiner = pickLabeled(/^(?:[-*+]\s*)?\*{0,2}(?:One[- ]liner|One[- ]line pitch|Logline)/i);
  const hookModel = pickLabeled(/^(?:[-*+]\s*)?\*{0,2}(?:Core emotional movement|Core hook model|Core Hook Emotional Model|Hook model)/i);
  const classic80 = pickLabeled(/^(?:[-*+]\s*)?\*{0,2}(?:Classic 80|Genre conventions|Conventions kept)/i);
  const innovation20 = pickLabeled(/^(?:[-*+]\s*)?\*{0,2}(?:Innovation 20|Fresh angle|New angle|Micro-innovation|Twist angle)/i);
  const keyTagRe = /^(?:[-*+]\s*)?\*{0,2}(?:Core emotional movement|Core hook model|Core Hook Emotional Model|Hook model|Classic 80|Genre conventions|Conventions kept|Innovation 20|Fresh angle|New angle|Micro-innovation|Twist angle)/i;
  const keyLines = coreLines.filter((l) => keyTagRe.test(l));
  const baseLines = coreLines.filter((l) => !keyLines.includes(l));
  const parts = [
    baseLines.length ? trimCap(baseLines.slice(0, 6).join('\n'), 320) : '',
    keyLines.length ? trimCap(keyLines.slice(0, 5).join('\n'), 360) : '',
    legacyInnov,
  ].filter(Boolean);
  return {
    digest: parts.join('\n'),
    fields: {
      one_liner: oneLiner,
      hook_model: hookModel,
      classic_80: classic80,
      innovation_20: innovation20,
    },
  };
}

function buildStoryCoreDigest(report) {
  return extractStoryCoreStructured(report).digest;
}

function parseShortPlotUnitsAndChains(nodesText) {
  if (!nodesText) return { units: [], chains: [] };
  const container = extractSection(nodesText, /^(?:Plot Segments and Linked Sequences|Plot Units and Plot Chains)/i) || nodesText;
  const unitSec = extractSection(container, /^(?:Plot Segments|Plot Units)(?:\s|$|\()/i);
  const chainSec = extractSection(container, /^(?:Linked Sequences|Plot Chains)(?:\s|$|\()/i);
  const units = [];
  const chains = [];

  if (unitSec) {
    for (const { header, rows } of parseMarkdownTables(unitSec)) {
      if (header.length < 4) continue;
      const pick = (re, fb) => {
        const idx = header.findIndex((h) => re.test(h));
        return idx >= 0 ? idx : fb;
      };
      const idIdx = pick(/unit\s*id|^id$|^unit$/i, 0);
      const stageIdx = pick(/where in the story|segment|stage|part|position|five[- ]part/i, 1);
      const nodesIdx = pick(/nodes?|beats?|events?/i, 2);
      const arcIdx = pick(/develop|arc|summary|causal|progression/i, 3);
      const payoffIdx = pick(/payoff|twist|emotion/i, 4);
      const impactIdx = pick(/story progression|impact|goal|state change|ending/i, 5);
      const roleIdx = pick(/characters? needed|role|cast/i, 6);
      const sceneIdx = pick(/setting and premise|setting|scene|precondition|condition|premise/i, 7);
      for (const r of rows) {
        if (r.length < 4 || isScenePlaceholder(r[idIdx])) continue;
        const val = (i) => (i >= 0 && i < r.length && !isScenePlaceholder(r[i]) ? r[i].replace(/\*\*/g, '').trim() : '');
        units.push({
          id: val(idIdx),
          stage: val(stageIdx),
          nodes: val(nodesIdx),
          arc: val(arcIdx),
          payoff_type: val(payoffIdx),
          impact: val(impactIdx),
          role_req: val(roleIdx),
          scene_req: val(sceneIdx),
        });
      }
    }
  }

  if (chainSec) {
    for (const { header, rows } of parseMarkdownTables(chainSec)) {
      if (header.length < 3) continue;
      const pick = (re, fb) => {
        const idx = header.findIndex((h) => re.test(h));
        return idx >= 0 ? idx : fb;
      };
      const idIdx = pick(/chain\s*id|^id$|^chain$/i, 0);
      const nameIdx = pick(/sequence name|chain name|^name$/i, 1);
      const seqIdx = pick(/segments included|unit sequence|included units|segments|units|order/i, 2);
      const splitIdx = pick(/splittable|can (?:it )?split|separable|link strength/i, 3);
      const escIdx = pick(/handoff|escalat|expectation|how .*connect/i, 4);
      for (const r of rows) {
        if (r.length < 3 || isScenePlaceholder(r[idIdx])) continue;
        const val = (i) => (i >= 0 && i < r.length && !isScenePlaceholder(r[i]) ? r[i].replace(/\*\*/g, '').trim() : '');
        chains.push({
          id: val(idIdx),
          name: val(nameIdx),
          units: val(seqIdx),
          splittable: val(splitIdx),
          escalation_handoff: val(escIdx),
        });
      }
    }
  }
  return { units, chains };
}

function selectShortUnitsForStage(units, stage) {
  if (!Array.isArray(units) || !units.length) return [];
  const stageMap = {
    opening: /opening|start|begin|hook|setup|free/i,
    mid: /setup|free|paywall|pressure|confront|escalat|turn|twist/i,
    climax: /counter|comeuppance|twist|ending|resolution|payoff|climax|finale|cleanup|reveal/i,
  };
  const re = stageMap[stage];
  if (!re) return [];
  const matched = units.filter((u) => re.test(`${u.stage} ${u.payoff_type}`));
  if (matched.length) return matched.slice(0, 2);
  if (stage === 'opening') return [units[0]];
  if (stage === 'climax') return [units[units.length - 1]];
  return [units[Math.floor(units.length / 2)]];
}

function formatShortPlotUnit(u) {
  const bits = [
    u.stage ? `[${u.stage}]` : '',
    u.nodes ? `Nodes: ${u.nodes}` : '',
    u.arc ? `Arc: ${trimCap(u.arc, 75)}` : '',
    u.payoff_type ? `Payoff/Twist: ${u.payoff_type}` : '',
    u.impact ? `Impact: ${trimCap(u.impact, 65)}` : '',
    u.role_req ? `Characters: ${trimCap(u.role_req, 50)}` : '',
    u.scene_req ? `Setting/premise: ${trimCap(u.scene_req, 55)}` : '',
  ].filter(Boolean);
  return `- **${u.id}** ${bits.join(' | ')}`;
}

function buildShortMatchEvaluation(units, chains, projectSettingsText) {
  if (!units.length && !chains.length) return '';
  const noVillain = /Antagonist\s*:\s*(?:None|No|Not applicable|N\/A)/i.test(projectSettingsText || '');
  const paywallM = /Paywall point\s*:\s*(?:Section\s+)?(\d+)/i.exec(projectSettingsText || '');
  const lockedChains = chains.filter((c) => /inseparable|locked|cannot (?:be )?split/i.test(c.splittable));
  const lines = [
    `- 1. **Check plot progression**: compare each segment's "Story progression" with this story's pacing${paywallM ? ` (paywall set at the end of Section ${paywallM[1]})` : ''}; the free portion only builds conflict and plants hooks, while heavy payoffs stay in the middle-to-late sections.`,
    `- 2. **Check cast**: compare "Characters needed" with the character sketch in \`setting.md\`${noVillain ? ' (no fixed antagonist; skip pure antagonist-bullying beats and drive conflict with rules or misunderstanding)' : ' (confirm the pressurer, supporters, witnesses and conflict trigger all line up and their motives do not clash)'}.`,
    '- 3. **Check setting and premise**: compare "Setting and premise" with this story\'s era and genre; when borrowing, replace all names, objects, amounts and beat order.',
  ];
  if (lockedChains.length) {
    lines.push(
      `- 4. **Inseparable linked sequences**: ${lockedChains.map((c) => `${c.id} "${c.name}" (${c.units})`).join('; ')} are marked [Inseparable]; rewrite the whole sequence in order if used.`
    );
  }
  return lines.join('\n');
}

function isTemplateCellPlaceholder(val) {
  const t = String(val || '').trim();
  if (!t) return true;
  if (/^[-—–…·./]+$/.test(t)) return true;
  if (/^\{[^}]*\}$/.test(t)) return true;
  if (/^\[?(?:to be filled|to fill|incomplete|example|sample|TODO|TBD|placeholder)\]?$/i.test(t)) return true;
  if (/^(?:to be filled|to fill|example|sample|placeholder|none|N\/A|TODO|TBD)$/i.test(t)) return true;
  return false;
}

function parseGoldenQuotes(craftText, reportText) {
  const quotes = [];
  if (craftText) {
    const qSec = extractSection(craftText, /^(?:Memorable Lines and Standout Dialogue|Golden Lines and High-Resonance Material|Memorable Lines|Golden Quotes)/i);
    if (qSec) {
      for (const { header, rows } of parseMarkdownTables(qSec)) {
        if (header.length < 2) continue;
        const pick = (re, fb) => {
          const idx = header.findIndex((h) => re.test(h));
          return idx >= 0 ? idx : fb;
        };
        const tagIdx = pick(/scene|stage|tag|position|use|where/i, 0);
        const quoteIdx = pick(/source quote|memorable|golden|original quote|quote|line/i, 1);
        const effIdx = pick(/why .*catch|effect|emotion|resonance|impact|pull/i, 2);
        const tplIdx = pick(/how to adapt|adaptation|template|pattern|transfer|reuse/i, 3);
        for (const r of rows) {
          if (r.length < 2 || isTemplateCellPlaceholder(r[quoteIdx])) continue;
          const val = (i) =>
            i >= 0 && i < r.length && !isTemplateCellPlaceholder(r[i]) ? r[i].replace(/\*\*/g, '').trim() : '';
          quotes.push({
            stage_tag: val(tagIdx) || 'Memorable line',
            quote: val(quoteIdx),
            effect: val(effIdx),
            template: val(tplIdx),
            source: 'writing-techniques.md',
          });
        }
      }
    }
  }
  // Older v2.1 analysis libraries: fall back to Burst Analysis "Memorable Point".
  if (!quotes.length && reportText) {
    const burstSec = extractSection(reportText, /^B\.\s*Burst Analysis|^Burst Analysis/i);
    for (const { rows } of parseMarkdownTables(burstSec)) {
      for (const r of rows) {
        if (r.length >= 2 && /Memorable Point/i.test(r[0]) && !isScenePlaceholder(r[1])) {
          quotes.push({
            stage_tag: 'Climax payoff',
            quote: r[1].replace(/\*\*/g, '').trim(),
            effect: 'Memorable and shareable',
            template: 'Keep the emotional contrast and short closing line; change the event and wording completely.',
            source: 'breakdown-report.md (Memorable Point)',
          });
        }
      }
    }
  }
  return quotes;
}

function selectGoldenQuotesForStage(quotes, stage) {
  if (!Array.isArray(quotes) || !quotes.length) return [];
  if (stage === 'revise') return quotes.slice(0, 4);
  const stageRe = {
    opening: /opening|hook|first|heart-hit|emotional/i,
    mid: /argument|confront|pushback|pressure|paywall|heart-hit|emotional/i,
    climax: /climax|payoff|comeuppance|twist|argument|confront|heart-hit|emotional/i,
  }[stage];
  if (!stageRe) return quotes.slice(0, 2);
  const hits = quotes.filter((q) => stageRe.test(q.stage_tag));
  return (hits.length ? hits : quotes).slice(0, 2);
}

function formatGoldenQuote(q) {
  const parts = [
    `[${q.stage_tag}]`,
    trimCap(q.quote, 90),
    q.effect ? `Catch: ${trimCap(q.effect, 45)}` : '',
    q.template ? `Adaptation: ${trimCap(q.template, 70)}` : '',
  ].filter(Boolean);
  return `- ${parts.join(' | ')}`;
}

function formatDraftQuote(q) {
  const quote = trimCap(q.quote, 55);
  const effect = q.effect ? ` (${trimCap(q.effect, 26)})` : '';
  return `- [${q.stage_tag}] ${quote}${effect}`;
}

function formatDraftUnitCompact(u) {
  const bits = [
    u.stage ? `[${u.stage}]` : '',
    u.arc ? trimCap(u.arc, 60) : '',
    u.payoff_type ? `Paywall/Payoff: ${trimCap(u.payoff_type, 24)}` : '',
    u.impact ? `Impact: ${trimCap(u.impact, 45)}` : '',
  ].filter(Boolean);
  return `- ${bits.join(' | ')}`;
}

function extractEmotionalCurveDigest(report) {
  const sec = extractSection(report, /^(?:A\.\s*)?(?:Emotion Curve|Emotional Curve)/i);
  if (!sec) return '';
  const featureLine = sec
    .split('\n')
    .map((l) => l.trim())
    .find((l) => /^\*{0,2}(?:Curve Features?|Emotional Features?)\*{0,2}\s*:/i.test(l));
  const rows = compactTableRows(sec, 6, 110);
  const parts = [];
  if (featureLine) parts.push(`- ${trimCap(featureLine.replace(/\*\*/g, ''), 220)}`);
  if (rows.length) parts.push(...rows);
  return trimCap(parts.join('\n'), 520);
}

function extractReversalDigest(report) {
  const sec = extractSection(report, /^(?:A\.\s*)?(?:Twist Analysis|Twist Mechanism|Emotion Curve and Twist|Reversal Analysis)/i);
  if (!sec) return '';
  const mainPart =
    extractSection(sec, /^Main Twist|^Comeuppance Design|^Twist Chain/i) ||
    [
      extractSection(sec, /^Comeuppance Design/i),
      extractSection(sec, /^Twist Chain|^Main Twist/i),
    ]
      .filter(Boolean)
      .join('\n');
  const prePart = extractSection(sec, /^Pre-Twist Check/i);
  const mainClean = mainPart ? compactLines(mainPart, 10, 380) : '';
  const preClean = prePart && !/^(?:None|Pre-Twist\s*:\s*None)$/i.test(prePart.trim()) ? compactLines(prePart, 4, 160) : '';
  if (mainClean || preClean) {
    return [mainClean, preClean ? `Pre-Twist:\n${preClean}` : ''].filter(Boolean).join('\n');
  }
  return compactLines(sec, 10, 420);
}

function extractCharactersAndRelations(report, includeQuotes) {
  const sec =
    extractSection(report, /^(?:A\.\s*)?Characters?(?: Analysis| Categories| and Opening\/Ending)?/i) ||
    extractSection(report, /^(?:A\.\s*)?Cast(?: Analysis| Categories| and Opening\/Ending)?/i);
  if (!sec) return { characters: '', relations: '' };
  const relMarkerIdx = sec.search(/\*{0,2}Character Relationships\*{0,2}\s*:?\s*(?:\n|$)/i);
  const charBlock = relMarkerIdx >= 0 ? sec.slice(0, relMarkerIdx) : sec;
  const relBlock = relMarkerIdx >= 0 ? sec.slice(relMarkerIdx) : '';
  const charRows = compactTableRows(charBlock, 6, 130, includeQuotes);
  const relRows = compactTableRows(relBlock, 5, 130);
  const charText = charRows.length ? trimCap(charRows.join('\n'), 520) : compactLines(charBlock, 8, 420);
  const relText = relRows.length ? trimCap(relRows.join('\n'), 420) : '';
  return {
    characters: [charText, relText ? `**Character Relationships**:\n${relText}` : ''].filter(Boolean).join('\n'),
    relations: relText,
  };
}

function extractOpeningOrEndingDigest(report, headingRe, maxChars, sameGenre) {
  const sec = extractSection(report, headingRe);
  if (!sec) return '';
  if (!sameGenre) {
    const allowed = /^(?:Opening hook form and opening pattern|First conflict and first dialogue|Opening stakes and handoff|Ending type|Cost and payoff landing)$/i;
    const summary = [];
    for (const { header, rows } of parseMarkdownTables(sec)) {
      if (!/^(?:Dimension|Aspect)$/i.test((header[0] || '').trim()) || !/^(?:Analysis|Details?|Notes?)$/i.test((header[1] || '').trim())) continue;
      for (const [label, value] of rows) {
        if (allowed.test((label || '').trim()) && value) summary.push(`${label}: ${value}`);
      }
    }
    return trimCap(summary.join('\n'), maxChars);
  }
  const rows = compactTableRows(sec, 5, 120);
  if (rows.length) return trimCap(rows.join('\n'), maxChars);
  return compactLines(sec, 6, maxChars);
}

function extractDeduplicatedPitfalls(craftText, reportText) {
  const parseBullets = (block) => {
    if (!block) return [];
    const items = [];
    for (const rawLine of block.split('\n')) {
      const line = rawLine.trim();
      if (!line || line.startsWith('<!--') || /^\{.*\}$/.test(line) || /^\|?[\s:|-]+\|$/.test(line)) continue;
      const cleaned = line.replace(/^[-*+\d.)\s]+/, '').replace(/\*\*/g, '').trim();
      if (!cleaned || /^(?:None|No obvious weaknesses|No issues found)$/i.test(cleaned)) continue;
      items.push(cleaned);
    }
    return items;
  };
  const craftItems = parseBullets(extractSection(craftText, /^(?:Pitfalls|Pitfall Reminders)/i));
  const reportItems = parseBullets(extractSection(reportText, /^(?:Source Weaknesses|Source Weak Points|Not Recommended to Imitate)/i));
  // Newer Stage 6 already backfills top weaknesses into writing-techniques.md "Pitfalls"; avoid restating "Source Weaknesses".
  const sourceList = craftItems.length >= 2 ? craftItems : [...craftItems, ...reportItems];
  if (!sourceList.length) return '';
  const seen = new Set();
  const kept = [];
  for (const cleaned of sourceList) {
    const key = cleaned.replace(/[\s,.;:!?()\[\]"'“”‘’]/g, '').slice(0, 18);
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(`- ${trimCap(cleaned, 130)}`);
    if (kept.length >= 4) break;
  }
  return trimCap(kept.join('\n'), 480);
}

function buildVoiceTargets(meta, craftText) {
  const vm = meta && meta.voice_metrics ? meta.voice_metrics : null;
  if (vm) {
    const medianPara = vm.median_para_words ?? vm.median_para_chars;
    const firstDialogue = vm.first_dialogue_word ?? vm.first_dialogue_char;
    const bits = [
      medianPara != null ? `Median paragraph: ${medianPara} words` : '',
      vm.single_sentence_para_rate != null ? `Single-sentence paragraphs: ${Math.round(vm.single_sentence_para_rate * 100)}%` : '',
      vm.dialogue_ratio != null ? `Dialogue share: ${Math.round(vm.dialogue_ratio * 100)}%` : '',
      firstDialogue != null ? `First dialogue: word ${firstDialogue}` : '',
      vm.hook_rate != null ? `Section-end hook rate: ${Math.round(vm.hook_rate * 100)}%` : '',
      vm.paywall_ratio != null ? `Paywall break: ${Math.round(vm.paywall_ratio * 100)}%` : '',
      vm.ending_type ? `Ending: ${vm.ending_type}` : '',
    ].filter(Boolean);
    if (bits.length) return bits.join(' | ');
  }
  const metricsSec = extractSection(craftText, /^(?:Quantitative Voice Metrics|Quantitative Voice Check|Quantitative Voice Table|Voice Metrics)/i);
  const rows = compactTableRows(metricsSec, 5, 90);
  return rows.length ? trimCap(rows.join('\n'), 260) : '';
}

function buildPlanPayload(primary, secondaries, projectSettingsText = '') {
  const meta = parseMeta(primary.dir);
  const fullReport = readUtf8(path.join(primary.dir, 'breakdown-report.md')) || '';
  const craft = readUtf8(path.join(primary.dir, 'writing-techniques.md')) || '';
  const nodes = withoutQuotedText(readUtf8(path.join(primary.dir, 'plot-beats.md')) || '');

  const genreDetected = (meta && meta.genre_detected) || '';
  const sameGenre = resolveSameGenre(primary);
  const report = sameGenre ? fullReport : reportStructureOnly(fullReport);

  const metaSummary = meta
    ? {
        word_count: meta.word_count ?? null,
        genre_detected: genreDetected || null,
        same_genre: sameGenre,
        reversal_type: meta.structure_counts ? meta.structure_counts.reversal_type || null : null,
        structure_counts: meta.structure_counts || null,
        voice_metrics: sameGenre ? meta.voice_metrics || null
          : (meta.voice_metrics ? {
              ending_type: meta.voice_metrics.ending_type ?? null,
              paywall_ratio: meta.voice_metrics.paywall_ratio ?? null,
              hook_rate: meta.voice_metrics.hook_rate ?? null,
            } : null),
      }
    : {
        word_count: null,
        genre_detected: null,
        same_genre: sameGenre,
        reversal_type: null,
        structure_counts: null,
        voice_metrics: null,
      };

  const coreParsed = extractStoryCoreStructured(report);
  const charParsed = extractCharactersAndRelations(report, sameGenre === true);
  const { units: plotUnits, chains: plotChains } = parseShortPlotUnitsAndChains(nodes);
  const matchEval = buildShortMatchEvaluation(plotUnits, plotChains, projectSettingsText);
  const specialMech = [
    compactLines(extractSection(report, /^Core Mechanics/i), 5, 220),
    compactLines(extractSection(report, /^(?:E\.\s*)?Suspense and Information (?:Gap|Asymmetry)/i), 5, 220),
  ]
    .filter(Boolean)
    .join('\n');

  const sections = {
    story_core: coreParsed.digest,
    story_core_fields: coreParsed.fields,
    five_beats: compactLines(extractSection(report, /^(?:Structure Breakdown|Structure Division|Structural Breakdown|Five[- ]Part Structure|Structure)\b/i), 8, 420),
    emotional_curve: extractEmotionalCurveDigest(report),
    expectations: compactLines(extractSection(report, /^(?:C\.\s*)?Expectation Analysis/i), 8, 280),
    burst_and_paywall: [
      compactLines(extractSection(report, /^B\.\s*Burst Analysis|^Burst Analysis/i), 8, 320),
      compactLines(extractSection(report, /^D\.\s*Hooks? and Paywall Breakpoints?|^Hooks? and Paywall Breakpoints?/i), 6, 260),
    ]
      .filter(Boolean)
      .join('\n'),
    opening_analysis: extractOpeningOrEndingDigest(report, /^(?:B\.\s*)?Opening Analysis/i, 320, sameGenre),
    ending_analysis: extractOpeningOrEndingDigest(report, /^(?:C\.\s*)?Ending Analysis/i, 260, sameGenre),
    reversal: extractReversalDigest(report),
    characters: charParsed.characters,
    character_relations: charParsed.relations,
    hook_recovery: trimCap(compactTableRows(extractSection(report, /^(?:D\.\s*)?Hook (?:Payoff|Recovery) Check/i), 6, 100).join('\n'), 320),
    ...(specialMech ? { special_mechanics: specialMech } : {}),
    main_structure: compactLines(extractSection(report, /^Main Structure/i), 6, 260),
    reusable_structures: compactLines(extractSection(report, /^Reusable Structures/i), 5, 320),
    pitfalls: sameGenre ? extractDeduplicatedPitfalls(craft, report) : '',
    plot_nodes_skeleton: compressPlotNodes(nodes, 20),
  };

  if (plotUnits.length) {
    sections.plot_units = plotUnits.map(formatShortPlotUnit).join('\n');
  }
  if (plotChains.length) {
    sections.plot_chains = plotChains
      .map(
        (c) =>
          `- **${c.id} ${c.name}**${/inseparable|locked|cannot (?:be )?split/i.test(c.splittable) ? ' [Inseparable]' : ` [${c.splittable || 'replaceable'}]`}: ${c.units}${c.escalation_handoff ? ` (${trimCap(c.escalation_handoff, 90)})` : ''}`
      )
      .join('\n');
  }
  if (matchEval) {
    sections.unit_match_evaluation = matchEval;
  }

  const sceneProgressionRows = parseSceneProgression(craft).slice(0, 3);
  if (sceneProgressionRows.length) {
    sections.scene_progression = sceneProgressionRows.map(formatSceneProgressionRow).join('\n');
  }

  const secondarySummaries = secondaries.map((sec) => {
    const secReport = reportStructureOnly(readUtf8(path.join(sec.dir, 'breakdown-report.md')) || '');
    const reuse = compactLines(extractSection(secReport, /^Reusable Structures/i), 2, 160);
    return {
      name: sec.name,
      note: sec.note || '',
      reusable: reuse || '(No standalone reusable-structures section)',
    };
  });

  return {
    benchmark: primary.name,
    dir: primary.dir,
    meta: metaSummary,
    plot_units: plotUnits,
    plot_chains: plotChains,
    sections,
    secondaries: secondarySummaries,
  };
}

function buildDraftPayload(primary, stage) {
  const meta = parseMeta(primary.dir);
  const craft = readUtf8(path.join(primary.dir, 'writing-techniques.md')) || '';
  const fullReport = readUtf8(path.join(primary.dir, 'breakdown-report.md')) || '';
  const nodes = withoutQuotedText(readUtf8(path.join(primary.dir, 'plot-beats.md')) || '');

  const genreDetected = (meta && meta.genre_detected) || '';
  const sameGenre = resolveSameGenre(primary) === true;
  const report = sameGenre ? fullReport : reportStructureOnly(fullReport);

  const slices = parseVoiceSlices(craft);
  const wantedIdx = STAGE_SLICE_INDEX[stage] || 1;
  const matchedSlice = slices.find((s) => s.index === wantedIdx) || slices[wantedIdx - 1] || slices[0] || null;

  const techniquesBlock = extractSection(craft, /^Core Techniques Breakdown/i);
  const top3Line = techniquesBlock
    .split('\n')
    .find((l) => /Core Techniques Top ?3|Technique Totals|Total Techniques/i.test(l));
  const techniques = top3Line
    ? top3Line.replace(/\*\*/g, '').trim()
    : compactLines(techniquesBlock, 4, 220);

  const pitfalls = sameGenre ? extractDeduplicatedPitfalls(craft, report) : '';

  const sceneRows = parseSceneProgression(craft);
  const selectedScene = selectSceneProgressionForStage(sceneRows, stage);
  const { units } = parseShortPlotUnitsAndChains(nodes);
  const stageUnits = selectShortUnitsForStage(units, stage).slice(0, 1);
  const voiceTargets = sameGenre ? buildVoiceTargets(meta, craft) : '';
  const allQuotes = sameGenre ? parseGoldenQuotes(craft, report) : [];
  const stageQuotes = selectGoldenQuotesForStage(allQuotes, stage).slice(0, 2);

  let stageFocus = '';
  if (stage === 'opening') {
    const core = extractStoryCoreStructured(report).fields;
    const openingDigest = extractOpeningOrEndingDigest(report, /^(?:B\.\s*)?Opening Analysis/i, 220, sameGenre);
    stageFocus = [
      core.hook_model ? `- Core emotional movement: ${trimCap(core.hook_model, 120)}` : '',
      openingDigest,
    ]
      .filter(Boolean)
      .join('\n');
  } else if (stage === 'climax') {
    stageFocus = extractOpeningOrEndingDigest(report, /^(?:C\.\s*)?Ending Analysis/i, 220, sameGenre);
  }

  return {
    benchmark: primary.name,
    stage,
    genre_detected: genreDetected || null,
    same_genre: sameGenre,
    use_benchmark_slice: Boolean(sameGenre && matchedSlice && matchedSlice.text),
    slice: sameGenre ? matchedSlice : null,
    rhythm_hint: !sameGenre && matchedSlice ? withoutQuotedText(matchedSlice.rhythm_note || '') : null,
    voice_targets: voiceTargets || null,
    stage_focus: stageFocus || null,
    stage_plot_units: stageUnits,
    scene_progression: selectedScene,
    golden_quotes: stageQuotes,
    techniques: sameGenre ? techniques : null,
    pitfalls,
    guardrail: sameGenre ? 'Borrow spoken rhythm and paragraph breaks only; never copy names, objects or source lines.' : 'Borrow only conflict progression and hook timing.',
  };
}

function buildRevisePayload(primary, projectDir) {
  const meta = parseMeta(primary.dir);
  const craft = readUtf8(path.join(primary.dir, 'writing-techniques.md')) || '';
  const fullReport = readUtf8(path.join(primary.dir, 'breakdown-report.md')) || '';
  const genreDetected = (meta && meta.genre_detected) || '';
  const sameGenre = resolveSameGenre(primary) === true;
  const report = sameGenre ? fullReport : reportStructureOnly(fullReport);

  const voiceTargets = sameGenre ? buildVoiceTargets(meta, craft) : '';
  const endingAnalysis = extractOpeningOrEndingDigest(report, /^(?:C\.\s*)?Ending Analysis/i, 240, sameGenre);
  const paywallNote = compactLines(extractSection(report, /^D\.\s*Hooks? and Paywall Breakpoints?|^Hooks? and Paywall Breakpoints?/i), 5, 220);
  const pitfalls = sameGenre ? extractDeduplicatedPitfalls(craft, report) : '';
  const goldenQuotes = sameGenre ? selectGoldenQuotesForStage(parseGoldenQuotes(craft, report), 'revise') : [];
  const stateCheck = projectDir ? buildStateCheck(projectDir) : null;

  return {
    benchmark: primary.name,
    stage: 'revise',
    genre_detected: genreDetected || null,
    same_genre: sameGenre,
    voice_targets: voiceTargets || null,
    paywall_and_pacing: paywallNote || null,
    ending_analysis: endingAnalysis || null,
    pitfalls: pitfalls || null,
    golden_quotes: goldenQuotes,
    state_check: stateCheck && stateCheck.ok && stateCheck.has_body ? stateCheck : null,
    guardrail: sameGenre
      ? 'Use voice reference data and pitfalls for polish and deslop; learn contrast and closing rhythm from memorable lines, never copy source lines.'
      : 'Different genre: borrow rhythm and paywall ratio only; do not copy benchmark voice or memorable lines.',
  };
}

function buildStateCheck(projectDir) {
  if (!projectDir) {
    return { ok: false, error: 'state-check requires --project <short-story dir>' };
  }
  const abs = path.resolve(projectDir);
  const body = readUtf8(path.join(abs, 'draft.md'));
  const settings = readProjectSettings(abs);
  if (!body) {
    return { ok: true, stage: 'state-check', has_body: false, message: 'draft.md has not been created yet; no batched state to check.' };
  }

  // Extract core character names from setting.md "Character sketch".
  const declaredChars = [];
  const charSec = extractSection(settings, /^Character sketch/i);
  if (charSec) {
    const charStopRe =
      /^(?:Relationships?|Protagonist|Antagonist|Characters?|Key props?|Key evidence|Core objects?|Key items?|Key tokens?|Genre pack|Platform tone|Target emotion|Target platform|Word target|Story notes|Premise|Tropes?|Style agreement)$/i;
    for (const line of charSec.split('\n')) {
      const m = /^[-*+]\s*([^:\n(]{2,40})(?:\([^)]*\))?:/.exec(line.trim());
      if (m) {
        const rawName = m[1].replace(/\*\*/g, '').trim();
        const parts = /[\/&,]|\band\b/i.test(rawName)
          ? rawName.split(/\s*(?:[\/&,]|\band\b)\s*/i).map((s) => s.trim()).filter((s) => s.length >= 2 && s.length <= 30)
          : [rawName];
        for (const name of parts) {
          if (name && name.length <= 30 && !charStopRe.test(name) && !declaredChars.includes(name)) {
            declaredChars.push(name);
          }
        }
      }
    }
  }

  // Split draft.md by section markers aligned with the delivery contract.
  const markerRe =
    /^(?:#{2,3}\s*\d+\.?|#{2,3}\s*(?:Section|Chapter)\s+\d+(?:[.:\s\-–—].{0,60})?|(?:Section|Chapter)\s+\d+(?:[.:\s\-–—].{0,60})?|\d{1,2}\.\s*)$/i;
  const lines = body.split('\n');
  const sections = [];
  let cur = { label: 'Opening hook / before Section 1', lines: [] };
  for (const line of lines) {
    const trimmed = line.trim();
    if (markerRe.test(trimmed)) {
      if (cur.lines.some((l) => l.trim())) sections.push(cur);
      cur = { label: trimmed, lines: [] };
    } else {
      cur.lines.push(line);
    }
  }
  if (cur.lines.some((l) => l.trim())) sections.push(cur);

  const moneyRe =
    /\$\s?\d[\d,]*(?:\.\d+)?(?:\s?(?:million|billion|thousand|k|m|bn))?|(?:USD|GBP|EUR|CAD|AUD)\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:dollars?|pounds?|euros?|bucks?|grand|cents?|%)/gi;
  const monthPat = '(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|Jun(?:e)?|Jul(?:y)?|Aug(?:ust)?|Sep(?:tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)';
  const timeRes = [
    new RegExp(`\\b${monthPat}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,\\s*\\d{4})?\\b`, 'gi'),
    new RegExp(`\\b\\d{1,2}(?:st|nd|rd|th)?\\s+${monthPat}(?:\\s+\\d{4})?\\b`, 'gi'),
    /\b\d{4}-\d{1,2}-\d{1,2}\b/g,
    /\b\d{1,2}:\d{2}\s?(?:a\.?m\.?|p\.?m\.?)?\b/gi,
    /\b\d{1,2}\s?(?:a\.?m\.?|p\.?m\.?)\b/gi,
    /\b(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day(?:\s+(?:morning|afternoon|evening|night))?\b/gi,
    /\b(?:one|two|three|four|five|six|seven|eight|nine|ten|a|an|\d+)\s+(?:day|days|week|weeks|month|months|year|years|hour|hours|minute|minutes|night|nights|morning|mornings)\b(?:\s+(?:ago|later|earlier|before|after))?/gi,
    /\b(?:yesterday|tomorrow|today|tonight|the next (?:day|morning|night|week|month|year)|that (?:night|morning|afternoon|evening|day)|last (?:night|week|month|year)|next (?:morning|week|month|year))\b/gi,
  ];
  const objectRe =
    /\b(?:wedding ring|engagement ring|ring|keys?|keycard|badge|letter|envelope|folder|file|notebook|diary|journal|medical record|diagnosis|lab result|test result|report|photo|photograph|picture|video|recording|recorder|USB drive|flash drive|phone|laptop|tablet|contract|will|testament|passport|deed|ledger|invoice|receipt|check|cheque|bank statement|statement|bank card|credit card|ID card|bracelet|necklace|watch|earring|pendant|pill bottle|locket|token|seal|map|blueprint|manuscript|sticky note|note)\b/gi;
  const actionTagRe =
    /(pocketed|took|grabbed|kept|hid|hidden|threw|tossed|dropped|tore|torn|burned|burnt|destroyed|shattered|smashed|stole|stolen|left|stuffed|placed|laid|handed|gave|showed|revealed|pulled out|opened|unfolded|held|holding|locked|unlocked|sealed|stamped|signed|photographed|copied|ripped)/i;
  const stripObjLead = (raw) =>
    raw
      .replace(/^(?:(?:the|a|an|my|his|her|their|our|your|this|that|these|those|some|all|old|new|original|missing|folded|photocopied|unsigned|signed|bloodstained)\s+)+/i, '')
      .trim();

  // Extract key props/evidence declared in setting.md.
  const declaredProps = [];
  const propLineRe = /^[-*+]?\s*\*{0,2}(?:Key props?|Key evidence|Core objects?|Key items?|Key tokens?|Critical items?)\*{0,2}:\s*(.+)$/gim;
  for (const m of settings.matchAll(propLineRe)) {
    const cleanedLine = m[1].replace(/\([^)]*\)/g, '');
    for (const rawItem of cleanedLine.split(/[,/|;]+/)) {
      const item = rawItem.replace(/[`“”‘’"']/g, '').trim();
      if (item.length >= 2 && item.length <= 40 && !declaredProps.some((x) => x.label === item)) {
        const escaped = item.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        declaredProps.push({ label: item, re: new RegExp(escaped, 'gi') });
      }
    }
  }

  const propOccurrences = new Map();
  const sectionLedgers = sections.map((sec, secIdx) => {
    const text = sec.lines.join('\n');
    const words = visibleWords(text);
    const names = declaredChars
      .map((n) => {
        const count = text.split(n).length - 1;
        return count > 0 ? `${n}(${count})` : null;
      })
      .filter(Boolean);
    const amounts = [...new Set((text.match(moneyRe) || []).map((s) => s.trim()))].slice(0, 16);
    const timeHits = [];
    for (const timeRe of timeRes) {
      for (const match of text.matchAll(timeRe)) timeHits.push(match[0].trim());
    }
    const times = [...new Set(timeHits)].slice(0, 12);

    // Track key props/evidence possession and disposition in this section.
    const secProps = new Map();
    const recordProp = (norm, line, idx, len) => {
      let winStart = Math.max(0, idx - 60);
      let winEnd = Math.min(line.length, idx + len + 60);
      for (let k = idx - 1; k >= winStart; k -= 1) {
        if (/[,!?.;:]/.test(line[k])) {
          winStart = k + 1;
          break;
        }
      }
      for (let k = idx + len; k < winEnd; k += 1) {
        if (/[,!?.;:]/.test(line[k])) {
          winEnd = k;
          break;
        }
      }
      const actM = actionTagRe.exec(line.slice(winStart, winEnd));
      const tag = actM ? actM[1].toLowerCase() : 'mentioned';
      if (!secProps.has(norm) || (secProps.get(norm) === 'mentioned' && tag !== 'mentioned')) {
        secProps.set(norm, tag);
      }
    };
    for (const rawLine of sec.lines) {
      const line = rawLine.trim();
      if (!line) continue;
      const declaredSpans = [];
      for (const dp of declaredProps) {
        for (const dm of line.matchAll(dp.re)) {
          recordProp(dp.label, line, dm.index, dm[0].length);
          declaredSpans.push([dm.index, dm.index + dm[0].length]);
        }
      }
      for (const m of line.matchAll(objectRe)) {
        const mStart = m.index;
        const mEnd = m.index + m[0].length;
        if (declaredSpans.some(([s, e]) => mStart < e && mEnd > s)) continue;
        const norm = stripObjLead(m[0]);
        if (norm.length < 2 || /^(?:phone|contract|agreement)$/i.test(norm)) continue;
        recordProp(norm.toLowerCase(), line, mStart, m[0].length);
      }
    }
    for (const [prop, tag] of secProps.entries()) {
      if (!propOccurrences.has(prop)) propOccurrences.set(prop, new Map());
      const bySec = propOccurrences.get(prop);
      if (!bySec.has(secIdx) || (bySec.get(secIdx).tag === 'mentioned' && tag !== 'mentioned')) {
        bySec.set(secIdx, { label: sec.label, tag });
      }
    }
    return {
      section: sec.label,
      words,
      declared_names: names,
      amounts,
      times,
    };
  });

  // Merge suffix-contained prop fragments; keep declared prop labels intact.
  const declaredSet = new Set(declaredProps.map((x) => x.label.toLowerCase()));
  const rawProps = [...propOccurrences.entries()].sort((a, b) => a[0].length - b[0].length);
  const mergedProps = new Map();
  for (const [name, bySec] of rawProps) {
    let key = name;
    if (!declaredSet.has(name)) {
      const declaredParent = [...declaredSet].find((d) => d !== name && d.endsWith(name));
      if (declaredParent) {
        key = declaredParent;
      } else {
        const shorter = rawProps.find(([other]) => other !== name && other.length >= 2 && name.endsWith(other));
        if (shorter) key = shorter[0];
      }
    }
    if (!mergedProps.has(key)) mergedProps.set(key, new Map());
    const target = mergedProps.get(key);
    for (const [secIdx, info] of bySec.entries()) {
      if (!target.has(secIdx) || (target.get(secIdx).tag === 'mentioned' && info.tag !== 'mentioned')) {
        target.set(secIdx, info);
      }
    }
  }
  const propLedger = [...mergedProps.entries()]
    .filter(([, bySec]) => bySec.size >= 2)
    .sort((a, b) => b[1].size - a[1].size)
    .slice(0, 10)
    .map(([item, bySec]) => ({
      item,
      traces: [...bySec.entries()]
        .sort((a, b) => a[0] - b[0])
        .map(([, info]) => `${info.label}(${info.tag})`),
    }));

  const totalWords = sectionLedgers.reduce((sum, s) => sum + s.words, 0);
  const paraLengths = sections
    .flatMap((s) => s.lines)
    .map((l) => l.trim())
    .filter((l) => l && !/^#{1,6}\s/.test(l) && !/^[-—…·.*_=~]{2,}$/.test(l))
    .map((l) => visibleWords(l))
    .filter((n) => n > 0);
  const avgParaWords = paraLengths.length ? Number((paraLengths.reduce((a, b) => a + b, 0) / paraLengths.length).toFixed(1)) : 0;
  const short18Ratio = paraLengths.length
    ? Number((paraLengths.filter((n) => n <= 18).length / paraLengths.length).toFixed(3))
    : 0;
  const rhythmHint =
    paraLengths.length >= 20 && short18Ratio > 0.83
      ? `Paragraphs of <=18 words make up ${Math.round(short18Ratio * 100)}% (average ${avgParaWords} words), which is choppy; use short lines for emotional peaks, but keep 25-45 word complete paragraphs for scene setting, item lists or confrontations.`
      : null;
  return {
    ok: true,
    stage: 'state-check',
    has_body: true,
    total_words: totalWords,
    section_count: sectionLedgers.length,
    declared_characters: declaredChars,
    sections: sectionLedgers,
    prop_ledger: propLedger,
    paragraph_rhythm: {
      paragraph_count: paraLengths.length,
      avg_words: avgParaWords,
      short_18_ratio: short18Ratio,
      hint: rhythmHint,
    },
    checklist: 'After-draft checks (3 required): (1) cross-section foreshadowing, timeline days and prop accounting close (evidence, outside help or reversal cards needed for the climax reveal must be planted with concrete preparation in the middle — never conjured on the spot; do not let the villain panic early before the reveal); (2) characters present, POV and testimony consistent (no mid-story hard cut into a villain POV; no knowledge without being present); (3) region, period and industry common sense hold (if unfamiliar with a profession, write everyday stakes; do not fake expertise).',
  };
}

function renderPlanText(plan) {
  const lines = [
    `<!-- short-benchmark: ${plan.benchmark} (stage=plan) -->`,
    `# Short-Benchmark Planning Pack: "${plan.benchmark}"`,
    '',
  ];
  const m = plan.meta;
  const metaBits = [
    m.genre_detected ? `Benchmark genre: ${m.genre_detected}` : '',
    m.same_genre === true ? 'Same genre registered' : 'Structure and hook timing only',
    m.word_count ? `Words: ${m.word_count}` : '',
    m.reversal_type ? `Twist: ${m.reversal_type}` : '',
    m.voice_metrics && m.voice_metrics.ending_type ? `Ending: ${m.voice_metrics.ending_type}` : '',
    m.voice_metrics && m.voice_metrics.paywall_ratio != null ? `Paywall break: ${Math.round(m.voice_metrics.paywall_ratio * 100)}%` : '',
    m.voice_metrics && m.voice_metrics.hook_rate != null ? `Hook rate: ${Math.round(m.voice_metrics.hook_rate * 100)}%` : '',
  ].filter(Boolean);
  if (metaBits.length) lines.push(`- Metadata: ${metaBits.join(' | ')}`);
  const s = plan.sections;
  const pushSec = (title, body) => {
    if (body) lines.push('', `## ${title}`, body);
  };
  pushSec('Story Core and 80/20 Old-New Mix', s.story_core);
  pushSec('Opening and Ending Techniques', [s.opening_analysis ? `[Opening]\n${s.opening_analysis}` : '', s.ending_analysis ? `[Ending]\n${s.ending_analysis}` : ''].filter(Boolean).join('\n'));
  pushSec('Five-Part Structure and Emotional Arc', [s.five_beats, s.emotional_curve ? `[Emotion Curve]\n${s.emotional_curve}` : '', s.expectations ? `[Expectations]\n${s.expectations}` : ''].filter(Boolean).join('\n'));
  pushSec('Bursts and Paywall Breakpoints', s.burst_and_paywall);
  pushSec('Plot Segments and Linked Sequences', [s.plot_chains ? `### Linked Sequences\n${s.plot_chains}` : '', s.plot_units ? `### Plot Segments\n${s.plot_units}` : '', s.unit_match_evaluation ? `### Three Checks Before Borrowing (Plot, Cast, Setting)\n${s.unit_match_evaluation}` : ''].filter(Boolean).join('\n\n'));
  pushSec('Twist and Comeuppance Techniques', s.reversal);
  pushSec('Character Contrast, Relationships and Hook Payoffs', [s.characters, s.hook_recovery ? `[Hook Payoff]\n${s.hook_recovery}` : '', s.special_mechanics ? `[Core Mechanics / Suspense Gap]\n${s.special_mechanics}` : ''].filter(Boolean).join('\n'));
  pushSec('Main Structure and Reusable Structures', [s.main_structure, s.reusable_structures].filter(Boolean).join('\n'));
  pushSec('Core Scene Progression', s.scene_progression);
  pushSec('Condensed Plot Beats', s.plot_nodes_skeleton);
  pushSec('Source Weaknesses and Pitfalls', s.pitfalls);
  if (plan.secondaries.length) {
    lines.push(
      '',
      '## Secondary References (borrow only 1-2 structural moves, never voice)',
      ...plan.secondaries.map((sec) => `- "${sec.name}": ${sec.reusable}`)
    );
  }
  lines.push('', '> Usage: pick structure and hook timing for this story\'s reader expectations. Rewrite characters, names, objects and beat order.');
  return `${lines.join('\n')}\n`;
}

function renderDraftText(draft) {
  const stageLabels = { opening: 'Opening Hook Batch', mid: 'Mid Confrontation/Paywall Batch', climax: 'Climax Payoff/Comeuppance Batch' };
  const lines = [
    `<!-- short-benchmark: ${draft.benchmark} (stage=${draft.stage}, same_genre=${draft.same_genre}) -->`,
    `# Short-Benchmark Draft Anchors (${stageLabels[draft.stage] || draft.stage}): "${draft.benchmark}"`,
    `> ${draft.guardrail}`,
  ];
  if (draft.use_benchmark_slice && draft.slice) {
    lines.push(
      '',
      `## Source Excerpt ${draft.slice.index} | ${draft.slice.title}${draft.slice.pos_note ? ` ${draft.slice.pos_note}` : ''}`,
      draft.slice.text,
      ...(draft.slice.rhythm_note ? [`- Rhythm note: ${trimCap(draft.slice.rhythm_note, 90)}`] : [])
    );
  } else if (!draft.same_genre) {
    lines.push(
      '',
      '- This benchmark lends conflict rhythm only; source excerpts and dialogue samples are skipped.',
      ...(draft.rhythm_hint ? [`- Rhythm hint: ${trimCap(draft.rhythm_hint, 90)}`] : [])
    );
  } else {
    lines.push('', '- Note: no matching source excerpt found in benchmark writing-techniques.md; use sections 4-5 of this story\'s genre pack to calibrate voice.');
  }
  if (Array.isArray(draft.stage_plot_units) && draft.stage_plot_units.length) {
    lines.push('', `## This Segment's Conflict and Hook\n${formatDraftUnitCompact(draft.stage_plot_units[0])}`);
  } else if (draft.scene_progression) {
    lines.push('', `## Core Scene Progression Reference\n${formatSceneProgressionRow(draft.scene_progression)}`);
  }
  if (draft.same_genre && Array.isArray(draft.golden_quotes) && draft.golden_quotes.length) {
    lines.push(
      '',
      `## Dialogue and Irony Samples (max 2; borrow punch, never copy lines)\n${draft.golden_quotes.slice(0, 2).map(formatDraftQuote).join('\n')}`
    );
  }
  return `${lines.join('\n')}\n`;
}

function renderReviseText(rev) {
  const lines = [
    `<!-- short-benchmark: ${rev.benchmark} (stage=revise, same_genre=${rev.same_genre}) -->`,
    `# Short-Benchmark Polish and Deslop Check: "${rev.benchmark}"`,
    `> ${rev.guardrail}`,
  ];
  if (rev.voice_targets) lines.push('', `## Voice Reference Data\n- ${rev.voice_targets}`);
  if (rev.paywall_and_pacing) lines.push('', `## Paywall Breakpoint and Pacing Check\n${rev.paywall_and_pacing}`);
  if (rev.ending_analysis) lines.push('', `## Ending and Opening-Closing Echo Check\n${rev.ending_analysis}`);
  if (rev.pitfalls) lines.push('', `## Source Weaknesses and Pitfall Red Lines\n${rev.pitfalls}`);
  if (Array.isArray(rev.golden_quotes) && rev.golden_quotes.length) {
    lines.push('', `## Memorable Lines and Emotional Polish Reference (learn rhythm and contrast only; never copy)\n${rev.golden_quotes.map(formatGoldenQuote).join('\n')}`);
  } else if (!rev.same_genre) {
    lines.push('', '- This benchmark lends rhythm and paywall ratio only; memorable lines skipped.');
  }
  if (rev.state_check) {
    lines.push('', renderStateCheckText(rev.state_check).trim());
  }
  return `${lines.join('\n')}\n`;
}

function renderStateCheckText(res) {
  if (!res.has_body) return `${res.message}\n`;
  const lines = [
    `# Short-Story Batch State Self-Check (${res.section_count} sections written, ${res.total_words} words)`,
    res.declared_characters.length ? `- Characters declared in setting: ${res.declared_characters.join(', ')}` : '- Characters declared in setting: none parsed from setting.md',
    '',
    '| Section | Words | Characters (count) | Amounts and numbers | Time points |',
    '|---|---:|---|---|---|',
  ];
  for (const s of res.sections) {
    lines.push(
      `| ${s.section} | ${s.words} | ${s.declared_names.join(', ') || '-'} | ${s.amounts.join(', ') || '-'} | ${s.times.join(', ') || '-'} |`
    );
  }
  if (Array.isArray(res.prop_ledger) && res.prop_ledger.length) {
    lines.push('', '## Key Props and Evidence Movement (catch items taken or cleared earlier and reappearing later)');
    for (const p of res.prop_ledger) {
      lines.push(`- **${p.item}**: ${p.traces.join(' -> ')}`);
    }
  }
  if (res.paragraph_rhythm && res.paragraph_rhythm.hint) {
    lines.push('', `## Paragraph Rhythm Notes (reference only, non-blocking)\n- ${res.paragraph_rhythm.hint}`);
  }
  lines.push('', `> ${res.checklist}`);
  return `${lines.join('\n')}\n`;
}

function parseArgs(argv) {
  const opts = { stage: '', project: '', benchmark: '', json: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--stage' && argv[i + 1]) opts.stage = argv[++i];
    else if (arg.startsWith('--stage=')) opts.stage = arg.slice('--stage='.length);
    else if (arg === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (arg.startsWith('--project=')) opts.project = arg.slice('--project='.length);
    else if (arg === '--benchmark' && argv[i + 1]) opts.benchmark = argv[++i];
    else if (arg.startsWith('--benchmark=')) opts.benchmark = arg.slice('--benchmark='.length);
    else if (arg === '--json') opts.json = true;
    else return { error: `Unknown argument: ${arg}` };
  }
  return opts;
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (opts.error || !VALID_STAGES.has(opts.stage)) {
    process.stderr.write(`Argument error: ${opts.error || '--stage plan|opening|mid|climax|revise|state-check|all is required'}\n${USAGE}`);
    return 2;
  }

  if (opts.stage === 'state-check') {
    const res = buildStateCheck(opts.project);
    if (!res.ok) {
      process.stderr.write(`${res.error}\n`);
      return 2;
    }
    if (opts.json) process.stdout.write(`${JSON.stringify(res, null, 2)}\n`);
    else process.stdout.write(renderStateCheckText(res));
    return 0;
  }

  const located = locateBenchmarkDir(opts.project || null, opts.benchmark || null);
  if (located.error) {
    process.stderr.write(`${located.error}\n`);
    return 2;
  }
  if (!located.primary) {
    const message = located.disabled
      ? 'The author declared no benchmark in setting.md; skipping benchmark recall and using the genre pack directly.'
      : located.missingRegistered
        ? `Registered main reference "${located.missingRegistered}" has no usable deconstruction in benchmarks/ or deconstructions/; skipping auto-switch. Check the title or deconstruct it first.`
        : 'No single main reference registered. Have the main session compare and register one, or use the genre pack directly.';
    const payload = {
      ok: true,
      found: false,
      disabled: Boolean(located.disabled),
      ...(located.missingRegistered ? { missing_registered: located.missingRegistered } : {}),
      stage: opts.stage,
      message,
    };
    if (opts.json) process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    else process.stdout.write(`${payload.message}\n`);
    return 0;
  }

  const projectSettingsText = opts.project ? readProjectSettings(path.resolve(opts.project)) : '';

  if (opts.stage === 'plan') {
    const plan = buildPlanPayload(located.primary, located.secondaries, projectSettingsText);
    if (opts.json) process.stdout.write(`${JSON.stringify({ ok: true, found: true, stage: 'plan', ...plan }, null, 2)}\n`);
    else process.stdout.write(renderPlanText(plan));
    return 0;
  }

  if (opts.stage === 'revise') {
    const rev = buildRevisePayload(located.primary, opts.project || null);
    if (opts.json) process.stdout.write(`${JSON.stringify({ ok: true, found: true, ...rev }, null, 2)}\n`);
    else process.stdout.write(renderReviseText(rev));
    return 0;
  }

  if (opts.stage === 'all') {
    const plan = buildPlanPayload(located.primary, located.secondaries, projectSettingsText);
    const slices = ['opening', 'mid', 'climax'].map((st) => buildDraftPayload(located.primary, st));
    const rev = buildRevisePayload(located.primary, opts.project || null);
    if (opts.json) {
      process.stdout.write(`${JSON.stringify({ ok: true, found: true, stage: 'all', plan, drafts: slices, revise: rev }, null, 2)}\n`);
    } else {
      process.stdout.write(`${renderPlanText(plan)}\n${slices.map(renderDraftText).join('\n')}\n${renderReviseText(rev)}`);
    }
    return 0;
  }

  const draft = buildDraftPayload(located.primary, opts.stage);
  if (opts.json) process.stdout.write(`${JSON.stringify({ ok: true, found: true, ...draft }, null, 2)}\n`);
  else process.stdout.write(renderDraftText(draft));
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  locateBenchmarkDir,
  parseVoiceSlices,
  parseSceneProgression,
  selectSceneProgressionForStage,
  parseShortPlotUnitsAndChains,
  selectShortUnitsForStage,
  parseGoldenQuotes,
  selectGoldenQuotesForStage,
  compressPlotNodes,
  buildPlanPayload,
  buildDraftPayload,
  buildRevisePayload,
  buildStateCheck,
  main,
};
