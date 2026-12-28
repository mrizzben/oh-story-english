#!/usr/bin/env node
'use strict';
/**
 * build_outline_brief.js — assembles the long-form imported "batch chapter-outline reverse-engineering" task brief.
 *
 * Usage:
 *   node build_outline_brief.js --project <book dir> --chapters A-B [--analysis <deconstructions/Book>]
 * Exit: 0 = written; 2 = bad arguments, missing manuscript or volume outline, or unmeasurable length.
 */

const fs = require('node:fs');
const path = require('node:path');
const { isUnitCard, parse: parseVolume, unitChapterRange } = require('./outline_view.js');
const { METRIC, WordcountError, findChapterFile, measureWordcount, readUtf8Strict } = require('./wordcount_core.js');

const RULES = path.resolve(__dirname, '..', 'references', 'outline-reverse-rules.md');
const WORK_DIR = ['.story', 'work', 'outline-briefs'];
const MIN_BATCH = 10;
const MAX_BATCH = 20;
const LOAD_LIMIT = 25000;
const WORD_RE = /[\p{L}\p{N}]+(?:['\u2019-][\p{L}\p{N}]+)*/gu;

const SUMMARY_FIELDS = [
  ['Key events', ['Key event', 'Key actions']],
  ['Cause and effect', ['Cause/effect', 'Causal chain', 'Cause']],
  ['Outcome', ['Situation outcome', 'Situation result', 'Result']],
  ['Involved', ['Involved characters', 'Characters involved', 'Cast']],
  ['Information changes', ['Information change', 'Knowledge changes']],
  ['State changes', ['State change', 'Status changes']],
  ['Chapter-end hook', ['Chapter end hook', 'Chapter hook', 'Ending hook', 'Hook']],
];
const FIELD_ALIASES = new Map();
for (const [name, aliases] of SUMMARY_FIELDS) {
  for (const label of [name, ...aliases]) {
    FIELD_ALIASES.set(normalizeLabel(label), name);
  }
}
const POINT_HEADER_RE = /^P(\d+)\s+\*\*(.+?)\*\*\s*:\s*(.+)$/;
const POINT_TAG_RE = /^Theme tags?\b\s*:?\s*[^|]*?\s*\|\s*Tone\s*:?\s*(.*?)\s*$/i;

class OutlineBriefError extends Error {}

function fail(message) {
  throw new OutlineBriefError(message);
}

function normalizeLabel(label) {
  return String(label).replace(/\*\*/g, '').replace(/\s+/g, ' ').trim().replace(/:\s*$/, '').toLowerCase();
}

function weight(text) {
  const matches = String(text).match(WORD_RE);
  return matches ? matches.length : 0;
}

function rstrip(str) {
  return str.replace(/\s+$/, '');
}

function pad3(n) {
  return String(n).padStart(3, '0');
}

function parseRange(value) {
  const match = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(value || '');
  if (!match) {
    fail('ERROR: --chapters must be A-B, e.g. 1-20');
  }
  const first = Number(match[1]);
  const last = Number(match[2] || match[1]);
  if (first < 1 || last < first) {
    fail('ERROR: invalid --chapters range');
  }
  return [first, last];
}

function lastBodyChapter(project) {
  const manuscriptDir = path.join(project, 'manuscript');
  let entries;
  try {
    entries = fs.readdirSync(manuscriptDir);
  } catch {
    return 0;
  }
  let max = 0;
  for (const name of entries) {
    const m = /^chapter-0*(\d+)(?:[._-].*)?\.md$/i.exec(name);
    if (m) {
      const n = Number(m[1]);
      if (n > max) max = n;
    }
  }
  return max;
}

function hasExistingOutlines(project, first, last) {
  const outlineDir = path.join(project, 'outline');
  try {
    if (!fs.statSync(outlineDir).isDirectory()) return false;
  } catch {
    return false;
  }
  for (let chapter = first; chapter <= last; chapter += 1) {
    try {
      findChapterFile(outlineDir, chapter, { outline: true });
    } catch (err) {
      if (err instanceof WordcountError) return false;
      throw err;
    }
  }
  return true;
}

function checkBatchSize(project, first, last, final) {
  const size = last - first + 1;
  if (size > MAX_BATCH) {
    fail(`ERROR: a batch has at most ${MAX_BATCH} chapter outlines; split it into two batches`);
  }
  if (size < MIN_BATCH && last < final && !hasExistingOutlines(project, first, last)) {
    fail(
      `ERROR: a batch has at least ${MIN_BATCH} chapters (except the final batch or rework of existing outlines); widen the range to Chapters ${first}-${Math.min(final, first + MIN_BATCH - 1)}`
    );
  }
}

function shownPath(filePath, base) {
  const rel = path.relative(path.resolve(base), path.resolve(filePath));
  if (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel)) {
    return rel.split(path.sep).join('/');
  }
  return String(filePath);
}

function measure(project, chapter) {
  let body;
  let text;
  try {
    body = findChapterFile(path.join(project, 'manuscript'), chapter, { outline: false });
    ({ text } = readUtf8Strict(body));
  } catch (err) {
    fail(`ERROR: cannot read prose for Chapter ${chapter} (${err.message}); finish migrating the manuscript first`);
  }
  const result = measureWordcount(text, { chapter });
  if (result.status !== 'measured') {
    fail(`ERROR: cannot measure length of Chapter ${chapter} (${result.invalid_reason})`);
  }
  return { body, text, actual: result.actual };
}

function labelLine(line) {
  const trimmed = line.trim().replace(/^[-*+]\s+/, '');
  if (!trimmed) return null;
  let label;
  let rest;
  const bold = /^\*\*([^*]+?)\*\*\s*(.*)$/.exec(trimmed);
  if (bold) {
    label = bold[1];
    rest = bold[2].replace(/^\s*:\s*/, '');
    return { key: FIELD_ALIASES.get(normalizeLabel(label)) || null, rest };
  }
  const plain = /^([^:]+?)\s*:\s*(.*)$/.exec(trimmed);
  if (!plain) return null;
  label = plain[1];
  rest = plain[2];
  const key = FIELD_ALIASES.get(normalizeLabel(label));
  if (!key) return null;
  return { key, rest };
}

function labelBlocks(text) {
  const blocks = {};
  let current = null;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const stripped = line.trim();
    if (POINT_HEADER_RE.test(stripped) || stripped.startsWith('#')) {
      current = null;
      continue;
    }
    const match = labelLine(line);
    if (match) {
      current = match.key;
      if (current === null) continue;
      if (!blocks[current]) blocks[current] = [];
      blocks[current].push(match.rest);
      continue;
    }
    if (current !== null) {
      blocks[current].push(line);
    }
  }
  const out = {};
  for (const [name, lines] of Object.entries(blocks)) {
    out[name] = lines.join('\n').trim();
  }
  return out;
}

function flatten(value) {
  const rows = value
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);
  if (rows.length && rows.every((row) => row.startsWith('|'))) {
    const names = rows
      .slice(2)
      .map((row) => row.replace(/^\|+|\|+$/g, '').split('|')[0].trim())
      .filter(Boolean);
    return names.join(', ');
  }
  return rows.map((row) => row.replace(/^(?:\d+[.)]|[-*+])\s*/, '')).join(' ');
}

function summaryPoints(text) {
  const lines = text.replace(/\r\n/g, '\n').split('\n');
  const points = [];
  for (let index = 0; index < lines.length; index += 1) {
    const header = POINT_HEADER_RE.exec(lines[index].trim());
    if (!header) continue;
    let kind = header[3].split('|')[0].trim();
    kind = kind.replace(/^type\b\s*:?\s*/i, '').trim();
    let tone = '-';
    for (const follow of lines.slice(index + 1, index + 12)) {
      if (POINT_HEADER_RE.test(follow.trim())) break;
      const tag = POINT_TAG_RE.exec(follow.trim());
      if (tag) {
        tone = tag[1] || '-';
        break;
      }
    }
    points.push(`P${header[1]} ${header[2].trim()} | ${kind} | ${tone}`);
  }
  return points;
}

function summaryLines(text) {
  const blocks = labelBlocks(text);
  const out = [];
  for (const [name] of SUMMARY_FIELDS) {
    const raw = blocks[name] || '';
    out.push(`- ${name}: ${flatten(raw) || '(not in summary)'}`);
  }
  const points = summaryPoints(text);
  out.push(
    '- Plot points (title | type | tone): ' + (points.length ? points.join('; ') : '(no readable plot points in summary)')
  );
  return out;
}

function isFile(p) {
  try {
    return fs.statSync(p).isFile();
  } catch {
    return false;
  }
}

function findSummaryFile(analysis, chapter) {
  const chapterDir = path.join(analysis, 'chapters');
  const exact = path.join(chapterDir, `chapter-${pad3(chapter)}-summary.md`);
  if (isFile(exact)) return exact;
  let entries;
  try {
    entries = fs.readdirSync(chapterDir).sort();
  } catch {
    return null;
  }
  for (const name of entries) {
    const m = /^chapter-0*(\d+)-summary\.md$/i.exec(name);
    if (m && Number(m[1]) === chapter) {
      const candidate = path.join(chapterDir, name);
      if (isFile(candidate)) return candidate;
    }
  }
  return null;
}

function previousHook(analysis, chapter) {
  if (chapter <= 1) return null;
  const summary = findSummaryFile(analysis, chapter - 1);
  if (!summary) return null;
  const text = fs.readFileSync(summary, 'utf8').replace(/^\ufeff/, '');
  const blocks = labelBlocks(text);
  if (blocks['Chapter-end hook']) return flatten(blocks['Chapter-end hook']);
  return null;
}

function chapterBlock(project, analysis, chapter, first) {
  const { body, text: bodyText, actual } = measure(project, chapter);
  const projectParent = path.dirname(project);
  const head = [
    `### Chapter ${chapter}`,
    '',
    `- Manuscript: \`${shownPath(body, projectParent)}\`; Word target ${actual} (${METRIC})`,
  ];
  const hook = chapter === first ? previousHook(analysis, chapter) : null;
  if (hook) {
    head.push(`- Previous chapter (Chapter ${chapter - 1}) ending hook: ${hook}`);
  }
  const summary = findSummaryFile(analysis, chapter);
  if (summary) {
    const summaryText = fs.readFileSync(summary, 'utf8').replace(/^\ufeff/, '');
    const lines = [
      `- Summary highlights (extracted from \`${shownPath(summary, projectParent)}\`):`,
      ...summaryLines(summaryText).map((line) => `  ${line}`),
    ];
    return { block: [...head, ...lines].join('\n'), actual, extra: 0, absent: false };
  }
  const note = '- Summary: not found; reverse-engineer from this chapter\'s manuscript and mark unsupported details [to be filled]';
  return { block: [...head, note].join('\n'), actual, extra: weight(bodyText), absent: true };
}

function unitCards(project, first, last) {
  const dir = path.join(project, 'outline');
  let volumes = [];
  try {
    volumes = fs
      .readdirSync(dir)
      .filter((name) => /^volume-\d+\.md$/.test(name))
      .sort((a, b) => Number(/^volume-(\d+)/.exec(a)[1]) - Number(/^volume-(\d+)/.exec(b)[1]))
      .map((name) => path.join(dir, name));
  } catch {
    volumes = [];
  }
  if (!volumes.length) {
    fail('ERROR: no volume outline under outline/; write the volume outlines during structural migration first');
  }
  const out = [];
  const projectName = path.basename(project);
  for (const volumePath of volumes) {
    const volumeName = path.basename(volumePath);
    const content = fs.readFileSync(volumePath, 'utf8').replace(/^\ufeff/, '');
    const { lines, sections } = parseVolume(content);
    for (const sec of sections) {
      if (!isUnitCard(sec) || sec.retired || /retir/i.test(String(sec.status || ''))) continue;
      const span = unitChapterRange([sec], sec.unit);
      if (span === null || span[0] > last || span[1] < first) continue;
      const nextSame = sections.find((other) => other.start > sec.start && other.level <= sec.level);
      const end = nextSame ? nextSame.start : lines.length;
      out.push(`Source: \`${projectName}/outline/${volumeName}\``, '', ...lines.slice(sec.start, end), '');
    }
  }
  if (!out.length) {
    fail(
      `ERROR: no story-arc card in the volume outline covers Chapters ${first}-${last} ` +
        '(arc card headings end with a unit id comment such as "### Story arc 1: ... <!-- L1-01 -->" and include ' +
        'a "- Chapter range: Chapters A-B" field); add the card first, then verify with outline_view.js --check --strict'
    );
  }
  return out;
}

function render(project, first, last, blocks) {
  const projectName = path.basename(project);
  const projectParent = path.dirname(project);
  const head =
    `# Task brief: reverse-engineer chapter outlines for Chapters ${first}-${last} (import)\n\n` +
    `Deliver only \`${projectName}/outline/chapter-${pad3(first)}.md\` through \`outline/chapter-${pad3(last)}.md\`, one file per chapter ` +
    '(overwrite any existing files with the same names); do not change the manuscript, volume outlines, or `settings/`, ' +
    'and do not create `tracking/`. Use the summary highlights below as evidence, not entire deconstruction summaries; ' +
    'when a field is missing from the highlights and you must write real content, look back only at the relevant ' +
    `paragraphs of that chapter's manuscript. Author decisions are in \`${projectName}/.story/work/import-record.md\`; ` +
    'do not read writing-craft files outside this brief. When finished reply only with: which files you wrote, one core ' +
    'event per chapter, and points marked [to be filled] for lack of evidence (write "None" if none).\n\n' +
    'The main session runs any checks mentioned in this brief after you deliver; you do not execute commands. ' +
    'Every measurement you need is already in the brief.';
  const rulesText = fs.readFileSync(RULES, 'utf8').replace(/^\ufeff/, '').trim();
  const parts = [
    head,
    `\n## Chapters in this batch\n\nPaths are relative to the project root (\`${projectParent}\`).\n\n${blocks.join('\n\n')}`,
    `\n## Volume outline story-arc cards (covering this batch)\n\n${rstrip(unitCards(project, first, last).join('\n'))}`,
    `\n---\n\n<!-- Source document: outline-reverse-rules.md -->\n\n${rulesText}`,
  ];
  return `${parts.join('\n')}\n`;
}

function build(project, analysis, first, last) {
  if (!isFile(RULES)) {
    fail(`ERROR: missing reference file: ${RULES}`);
  }
  const fixed = weight(render(project, first, last, []));
  const blocks = [];
  const lengths = {};
  const missing = [];
  let load = fixed;
  let extraReading = 0;
  for (let chapter = first; chapter <= last; chapter += 1) {
    const { block, actual, extra, absent } = chapterBlock(project, analysis, chapter, first);
    const cost = weight(block) + extra;
    if (blocks.length && load + cost > LOAD_LIMIT) {
      break;
    }
    blocks.push(block);
    lengths[chapter] = actual;
    load += cost;
    extraReading += extra;
    if (absent) missing.push(chapter);
  }
  const end = first + blocks.length - 1;
  const text = render(project, first, end, blocks);
  return {
    text,
    end,
    lengths,
    missing,
    words: weight(text) + extraReading,
  };
}

const USAGE =
  'usage: node build_outline_brief.js --project <book dir> --chapters <A-B> [--analysis <deconstruction dir>]\n' +
  'Packs the reverse-outline task brief from deconstruction summaries and volume-outline story-arc cards\n' +
  '(written to <book dir>/.story/work/outline-briefs/).\n';

function parseCliArgs(argv) {
  const args = { project: null, chapters: null, analysis: null, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      return { help: true };
    }
    if (token === '--project') {
      if (i + 1 >= argv.length) return { error: '--project requires a value' };
      args.project = argv[++i];
    } else if (token.startsWith('--project=')) {
      args.project = token.slice('--project='.length);
    } else if (token === '--chapters') {
      if (i + 1 >= argv.length) return { error: '--chapters requires a value' };
      args.chapters = argv[++i];
    } else if (token.startsWith('--chapters=')) {
      args.chapters = token.slice('--chapters='.length);
    } else if (token === '--analysis') {
      if (i + 1 >= argv.length) return { error: '--analysis requires a value' };
      args.analysis = argv[++i];
    } else if (token.startsWith('--analysis=')) {
      args.analysis = token.slice('--analysis='.length);
    } else {
      return { error: `unrecognized argument: ${token}` };
    }
  }
  if (!args.project) return { error: 'missing required --project' };
  if (!args.chapters) return { error: 'missing required --chapters' };
  return args;
}

function defaultAnalysisDir(project) {
  const parent = path.dirname(project);
  const parentName = path.basename(parent);
  const root = parentName === 'novels' || parentName === 'short-stories' ? path.dirname(parent) : parent;
  return path.join(root, 'deconstructions', path.basename(project));
}

function main(argv = process.argv.slice(2)) {
  const args = parseCliArgs(argv);
  if (args.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (args.error) {
    process.stderr.write(`ERROR: ${args.error}\n`);
    return 2;
  }
  let project;
  let first;
  let final;
  let result;
  try {
    try {
      project = fs.realpathSync(path.resolve(args.project));
    } catch {
      project = path.resolve(args.project);
    }
    let isDir = false;
    try {
      isDir = fs.statSync(project).isDirectory();
    } catch {
      isDir = false;
    }
    if (!isDir) {
      fail(`ERROR: book directory does not exist: ${args.project}`);
    }
    const [f, last] = parseRange(args.chapters);
    first = f;
    final = lastBodyChapter(project);
    if (last > final) {
      fail(`ERROR: manuscript is migrated only through Chapter ${final}; range exceeds it`);
    }
    checkBatchSize(project, first, last, final);
    const analysis = path.resolve(args.analysis || defaultAnalysisDir(project));
    result = build(project, analysis, first, last);
  } catch (err) {
    if (err instanceof OutlineBriefError) {
      process.stderr.write(`${err.message}\n`);
      return 2;
    }
    throw err;
  }
  const end = result.end;
  const outDir = path.join(project, ...WORK_DIR);
  fs.mkdirSync(outDir, { recursive: true });
  const out = path.join(outDir, `import-outline-${pad3(first)}-${pad3(end)}.md`);
  fs.writeFileSync(out, result.text, 'utf8');
  const lengthsObj = {};
  for (const [k, v] of Object.entries(result.lengths)) {
    lengthsObj[String(k)] = v;
  }
  process.stdout.write(
    `${JSON.stringify({
      brief: out,
      chapters: `${first}-${end}`,
      next: end < final ? end + 1 : null,
      words: result.words,
      limit: LOAD_LIMIT,
      metric: METRIC,
      lengths: lengthsObj,
      missing_summaries: result.missing,
    })}\n`
  );
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { build, parseRange, labelBlocks, flatten, summaryPoints, summaryLines, main };
