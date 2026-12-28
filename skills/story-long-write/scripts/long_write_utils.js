'use strict';

/**
 * Shared internal FS, path, string, and Markdown helpers for story-long-write scripts.
 * Strictly intra-skill (no cross-skill imports).
 */

const fs = require('node:fs');
const path = require('node:path');

const WORK_ROOT = ['.story', 'work'];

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

function exists(p) {
  try {
    fs.statSync(p);
    return true;
  } catch {
    return false;
  }
}

function realOrResolve(p) {
  const abs = path.resolve(String(p));
  try {
    return fs.realpathSync(abs);
  } catch {
    return abs;
  }
}

function pad3(n) {
  return String(n).padStart(3, '0');
}

function chapterWorkDir(project, chapter) {
  const s = String(chapter);
  const padded = s.padStart(Math.max(3, s.length), '0');
  return path.join(project, ...WORK_ROOT, `chapter-${padded}`);
}

function readText(filePath) {
  try {
    const raw = fs.readFileSync(filePath);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    return text.replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  } catch {
    return null;
  }
}

// Benchmark structure material keeps only actions and analysis. Approved style samples go through a separate entry point.
function withoutQuotedText(text) {
  return text.replace(/“[^“”\n]*”|‘[^‘’\n]*’|"[^"\n]*"/g, '…');
}

function readBenchmarkStructure(filePath) {
  const text = readText(filePath);
  return text && withoutQuotedText(text);
}

function stripHtmlComments(text) {
  const src = text || '';
  let out = '';
  let cursor = 0;
  while (cursor < src.length) {
    const start = src.indexOf('<!--', cursor);
    if (start === -1) {
      out += src.slice(cursor);
      break;
    }
    out += src.slice(cursor, start);
    const end = src.indexOf('-->', start + 4);
    if (end === -1) {
      out += src.slice(start);
      break;
    }
    cursor = end + 3;
  }
  return out;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function isPlaceholder(val) {
  const t = String(val || '').trim();
  if (!t) return true;
  if (/^[-–—…·./]+$/.test(t)) return true;
  if (/^\{[^}]*\}$/.test(t)) return true;
  if (/^\[(?:TBD|To be filled|To be added|To be completed|Placeholder|Sample|Example)\]/i.test(t)) return true;
  if (/^(?:TBD|To be filled|Placeholder|Sample|Example|N\/A|None|TODO)$/i.test(t)) return true;
  return false;
}

function cleanOne(line) {
  return String(line || '')
    .replace(/^[-*+\d.)\s]+/, '')
    .replace(/\*\*/g, '')
    .replace(/[.;]+$/, '')
    .trim();
}

function splitPipeRow(line) {
  const trimmed = String(line || '').trim().replace(/^\|+|\|+$/g, '');
  const cells = [];
  let cur = '';
  for (let i = 0; i < trimmed.length; i += 1) {
    if (trimmed[i] === '\\' && trimmed[i + 1] === '|') {
      cur += '|';
      i += 1;
    } else if (trimmed[i] === '|') {
      cells.push(cur.trim());
      cur = '';
    } else {
      cur += trimmed[i];
    }
  }
  cells.push(cur.trim());
  return cells;
}

// Genre pack selection, pacing, and style borrowing are decided by the main session after reading the story.
// Only explicitly registered values are consumed; comments and examples are ignored.
function readProfile(project) {
  if (!project) return '';
  const text = stripHtmlComments(readText(path.join(project, 'settings', 'genre-positioning.md'))) || '';
  let fence = null;
  return text.split(/\r?\n/).filter((line) => {
    const marker = /^[ \t]*(`{3,}|~{3,})(.*)$/.exec(line);
    if (!marker) return !fence;
    if (!fence) fence = marker[1];
    else if (marker[1].startsWith(fence) && !marker[2].trim()) fence = null;
    return false;
  }).join('\n');
}

function profileValues(text, label) {
  const field = new RegExp(`^[ \\t]*[-*+]?[ \\t]*\\**${escapeRegExp(label)}[ \\t]*\\**[ \\t]*:[ \\t]*\\**(.*)$`, 'gm');
  return [...text.matchAll(field)].map((m) => m[1].trim().replace(/^\*\*(.*)\*\*$/, '$1').replace(/\*\*$/, '').trim().replace(/^`([^`]+)`$/, '$1'));
}

function profileChoice(text, label) {
  const values = profileValues(text, label);
  return values.length === 1 ? values[0] : '';
}

function usesRelaxedParagraphs(project) {
  return profileChoice(readProfile(project), 'Paragraph rhythm').toLowerCase() === 'relaxed';
}

function parseMarkdownTables(text) {
  if (!text) return [];
  const lines = String(text).split(/\r?\n/);
  const result = [];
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
      const header = splitPipeRow(line);
      const rows = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim().startsWith('|')) {
        rows.push(splitPipeRow(lines[j]));
        j += 1;
      }
      result.push({ header, rows });
      i = j;
    } else {
      i += 1;
    }
  }
  return result;
}

function extractMarkdownSection(text, headingRe) {
  if (!text) return '';
  const lines = text.split(/\r?\n/);
  let start = -1;
  let level = 2;
  for (let i = 0; i < lines.length; i += 1) {
    const m = /^(#{1,4})\s+(.+)$/.exec(lines[i]);
    if (m && headingRe.test(m[2].trim())) {
      start = i + 1;
      level = m[1].length;
      break;
    }
  }
  if (start < 0) return '';
  const out = [];
  for (let i = start; i < lines.length; i += 1) {
    const m = /^(#{1,4})\s+/.exec(lines[i]);
    if (m && m[1].length <= level) break;
    out.push(lines[i]);
  }
  return out.join('\n').trim();
}

function trimCap(text, maxChars) {
  const arr = Array.from(String(text || '').trim());
  if (arr.length <= maxChars) return arr.join('');
  return `${arr.slice(0, maxChars).join('').replace(/[.,;\s]+$/, '')}...`;
}

function cleanBulletLines(block, maxItems = 4) {
  if (!block) return [];
  return block
    .split(/\r?\n/)
    .map((ln) => ln.trim())
    .filter(
      (ln) =>
        ln &&
        !ln.startsWith('>') &&
        !ln.startsWith('<!--') &&
        !/^\s*[-*+]?\s*\{.*\}\s*$/.test(ln) &&
        !/^(?:none|n\/a|empty|tbd|todo)$/i.test(ln.replace(/^[-*+\d.)\s]+/, ''))
    )
    .slice(0, maxItems);
}

function scoreOverlap(text, hint) {
  if (!text || !hint) return 0;
  const hay = String(text).toLowerCase();
  const hintLower = String(hint).toLowerCase();
  const rawTokens = [
    ...new Set(hintLower.split(/[\s/,+|\-:;()[\]!?".…]+/).filter((t) => t.length >= 2)),
  ];
  let score = 0;
  for (const tok of rawTokens) {
    if (hay.includes(tok)) score += 3;
  }
  return score;
}

function formatTableCompact(text, maxRows = 6, maxRowChars = 130) {
  const out = [];
  for (const { header, rows } of parseMarkdownTables(text)) {
    if (!header.length || !rows.length) continue;
    for (const r of rows) {
      if (!r.length || isPlaceholder(r[0])) continue;
      const pairs = header
        .map((h, i) => {
          const v = (r[i] || '').replace(/\*\*/g, '').trim();
          return v && !isPlaceholder(v) ? `${h}: ${v}` : '';
        })
        .filter(Boolean);
      if (pairs.length) out.push(`- ${trimCap(pairs.join(' | '), maxRowChars)}`);
      if (out.length >= maxRows) return out;
    }
  }
  return out;
}

if (require.main === module) {
  if (process.argv.includes('--help') || process.argv.includes('-h')) {
    process.stdout.write('Internal helper library for story-long-write scripts.\n');
    process.exitCode = 0;
  }
}

module.exports = {
  WORK_ROOT,
  isFile,
  isDir,
  exists,
  realOrResolve,
  pad3,
  chapterWorkDir,
  readText,
  readBenchmarkStructure,
  withoutQuotedText,
  stripHtmlComments,
  readProfile,
  profileChoice,
  profileValues,
  usesRelaxedParagraphs,
  escapeRegExp,
  isPlaceholder,
  cleanOne,
  splitPipeRow,
  parseMarkdownTables,
  extractMarkdownSection,
  trimCap,
  cleanBulletLines,
  scoreOverlap,
  formatTableCompact,
};
