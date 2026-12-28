#!/usr/bin/env node
'use strict';
/**
 * build_writer_prompt.js — deterministically assembles the narrative-writer spawn prompt skeleton.
 *
 * Usage:
 *   node build_writer_prompt.js --project <book dir> --chapter N [--out [<file>]]
 * With no path, `--out` archives to `<book dir>/.story/work/chapter-NNN/writer_prompt.md`.
 * stdout has two zones: above the `===` divider is the prompt body, below is the check report (not in prompt).
 * Exit: 0 = skeleton written; 2 = required input missing or invalid.
 */

const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const {
  CHAPTER_UNIT_FIELDS,
  UNIT_FIELD_NAMES: UNIT_CARD_FIELDS,
  chapterUnitInVolume,
  isUnitCard,
  parse: parseVolume,
} = require('./outline_view.js');
const { WordcountError, resolveBookDir } = require('./wordcount_core.js');
const {
  isFile,
  isDir,
  exists,
  realOrResolve,
  pad3,
  chapterWorkDir,
  readText,
  readBenchmarkStructure,
  stripHtmlComments,
  readProfile,
  profileChoice,
  profileValues,
  usesRelaxedParagraphs,
  escapeRegExp,
  parseMarkdownTables,
  extractMarkdownSection,
  trimCap,
  cleanBulletLines,
  scoreOverlap,
} = require('./long_write_utils.js');

const OUTLINE_MUST = {
  'Target emotion': ['Target emotion', 'What readers should feel in this chapter'],
  'Protagonist goal / key choice': ['Protagonist goal / key choice', 'Protagonist goal/key choice', 'What the protagonist wants and chooses this chapter'],
};
const PLACEHOLDER_RE = /^\{[^{}]*\}$|^\[?(?:TBD|To be filled|TODO)\]?$|^(?:None|TBD|todo|TODO|…+|\.{3,})$/i;
const UNIT_FIELD_NAMES = [...CHAPTER_UNIT_FIELDS, 'Story arc', 'Arc ID', 'Arc'];
const UNIT_CARD_KEYS = Object.keys(UNIT_CARD_FIELDS || {});
const ENGINE_FIELD_NAMES = [...(UNIT_CARD_FIELDS[UNIT_CARD_KEYS[0]] || []), 'What readers want from this arc', 'What readers want here', 'Unit emotion engine'];
const TEMPO_FIELD_NAMES = [...(UNIT_CARD_FIELDS[UNIT_CARD_KEYS[1]] || []), 'How this arc is structured', 'How this arc is paced', 'Unit pacing / chapter function', 'Unit pacing'];
const TAIL_WORDS = 320;
const TIMELINE_ANCHOR_MAX_EVENTS = 5;
const TIMELINE_ANCHOR_MAX_CHARS = 220;
const TIMELINE_ANCHOR_MIN_FACT_CHARS = 4;
const STATE_SECTIONS = ['Current Position', 'Long-term Constraints', 'Core Character Status', 'Active Foreshadowing', 'Last Three Chapters', 'Next Chapter Commitments', 'Continuity Risks'];
const SLOT_MARK = '[MAIN SESSION FILLS]';
const AUTHOR_DECIDED_WORDS = 140;
const MEMORY_KINDS = ['prose_style', 'story_design'];
const IMPORTANCE_RANK = { low: 1, medium: 2, high: 3 };
const MISSED_SHOWN = 8;
const LONG_WRITE_WORKFLOWS = new Set([
  'long', 'longform', 'long-form', 'long fiction', 'long-form fiction', 'novel', 'story-long-write',
]);
const WORKSPACE_MARKERS = ['.active-book', 'novels', 'short-stories', 'deconstructions'];
const GENRE_CARD_DIR = path.resolve(__dirname, '..', 'references', 'genre-styles');

function substantive(text) {
  if (!text) return false;
  let body = text.replace(/^#{1,6}[^\n]*/gm, '');
  body = body.replace(/TBD|TODO|to be filled|to be decided|none yet|n\/a/gi, '');
  return Boolean(body.replace(/[\s_#*\[\]{}:;,.!?'"()—–…-]/g, ''));
}

function hasCustomStyle(text) {
  return substantive(stripHtmlComments(text));
}

const RANGE_OUTLINE_RE = /^chapter-(\d+)[-–—~](\d+)(?:-.*)?\.md$/i;

function findChapterFile(directory, chapter) {
  if (!isDir(directory)) return null;
  const pattern = new RegExp(`^chapter[-_]?0*${chapter}(?:-.*)?\\.md$`, 'i');
  for (const name of fs.readdirSync(directory).sort()) {
    const full = path.join(directory, name);
    if (isFile(full) && pattern.test(name) && !RANGE_OUTLINE_RE.test(name) && !name.includes('_draft_')) {
      return full;
    }
  }
  return null;
}

function extractChapterSlice(text, chapter) {
  const lines = text.split(/\r?\n/);
  const targetRe = new RegExp(`^#{2,3}\\s*Chapter\\s+0*${chapter}(?:\\s*[:—–|·-]|\\s|$)`, 'i');
  const anyChapterRe = /^#{2,3}\s*Chapter\s+\d+(?:\s*[:—–|·-]|\s|$)/i;
  const start = lines.findIndex((line) => targetRe.test(line));
  if (start === -1) return null;
  let end = lines.length;
  for (let i = start + 1; i < lines.length; i += 1) {
    if (anyChapterRe.test(lines[i])) {
      end = i;
      break;
    }
  }
  return lines.slice(start, end).join('\n');
}

function findOutlineFile(outlineDir, chapter) {
  const directPattern = new RegExp(`^chapter-0*${chapter}(?:-.*)?\\.md$`, 'i');
  if (isDir(outlineDir)) {
    for (const name of fs.readdirSync(outlineDir).sort()) {
      const full = path.join(outlineDir, name);
      if (isFile(full) && directPattern.test(name) && !RANGE_OUTLINE_RE.test(name) && !name.includes('_draft_')) {
        return { file: full, fromRangeFile: false };
      }
    }
    for (const name of fs.readdirSync(outlineDir).sort()) {
      const full = path.join(outlineDir, name);
      if (!isFile(full) || name.includes('_draft_')) continue;
      const match = RANGE_OUTLINE_RE.exec(name);
      if (!match) continue;
      const start = Number(match[1]);
      const end = Number(match[2]);
      if (Number.isInteger(start) && Number.isInteger(end) && start <= chapter && chapter <= end) {
        return { file: full, fromRangeFile: true };
      }
    }
  }
  return null;
}

function extractField(outlineText, field) {
  const lines = outlineText.split(/\r?\n/);
  const pattern = new RegExp(`^([ \\t]*)[-*+]\\s+\\*{0,2}${escapeRegExp(field)}\\*{0,2}[ \\t]*:[ \\t]*(.*)$`);
  for (let index = 0; index < lines.length; index += 1) {
    const match = pattern.exec(lines[index]);
    if (!match) continue;
    const values = [match[2]];
    for (const following of lines.slice(index + 1)) {
      const bullet = /^([ \t]*)[-*+]\s/.exec(following);
      if (/^#{1,6}\s/.test(following) || (bullet && bullet[1].length <= match[1].length)) {
        break;
      }
      values.push(following);
    }
    return values.join('\n').trim();
  }
  return null;
}

function extractAny(text, names) {
  for (const name of names) {
    const value = extractField(text, name);
    if (value !== null) return value;
  }
  return null;
}

function outlineGaps(outlineText) {
  const missing = [];
  for (const [name, labels] of Object.entries(OUTLINE_MUST)) {
    const raw = (extractAny(outlineText, labels) || '').replace(/\*\*/g, '');
    const cleaned = raw.replace(/\s+/g, ' ').trim();
    if (!cleaned || PLACEHOLDER_RE.test(cleaned)) {
      missing.push(name);
    }
  }
  return missing;
}

function unitIdFrom(field) {
  const match =
    /[A-Za-z]+\d+(?:-\d+)+/.exec(field) ||
    /^([A-Za-z0-9-]+)/.exec(field);
  return match ? match[1] || match[0] : null;
}

function ownNames(project) {
  const names = new Set([path.basename(project)]);
  const text = readProfile(project);
  const match = /^[ \t]*[-*+]?[ \t]*\**(?:Book title|Title)\**[ \t]*:[ \t]*(.+)$/mi.exec(text);
  if (match && !match[1].includes('{')) {
    const cleaned = match[1].replace(/\([^)]*\)/g, '').trim().replace(/^["“”']+|["“”']+$/g, '');
    if (cleaned) names.add(cleaned);
  }
  return new Set([...names].filter(Boolean));
}

function benchmarkRegistry(project) {
  const text = readProfile(project);
  const values = [];
  for (const label of ['Primary benchmark book', 'Primary benchmark', 'Benchmark']) {
    const re = new RegExp(`^[ \\t>]*(?:[-*+][ \\t]*)?\\**${escapeRegExp(label)}\\**[ \\t]*:[ \\t]*(.*)$`, 'gmi');
    let m;
    while ((m = re.exec(text)) !== null) {
      const v = m[1].trim();
      if (v && !v.startsWith('{')) {
        values.push(v);
      }
    }
  }
  if (values.some((v) => /^(?:none|no benchmark|not benchmarked|skip|none\.?)/i.test(v))) {
    return 'none';
  }
  const secMatch = /^##[ \t]*Benchmark Regist(?:ry|er)[^\n]*\n([\s\S]*?)(?=^##[ \t]|$(?![\r\n]))/mi.exec(text);
  const rows = [];
  if (secMatch) {
    for (const line of secMatch[1].split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('|')) continue;
      const cells = trimmed.replace(/^\|+|\|+$/g, '').split('|').map((c) => c.trim());
      if (
        cells.length &&
        cells[0] &&
        !/^(?:book|title)$/i.test(cells[0]) &&
        !/^[-:\s]+$/.test(cells[0]) &&
        !cells[0].startsWith('{')
      ) {
        rows.push(cells[0]);
      }
    }
  }
  return values.length || rows.length ? 'registered' : 'missing';
}

function extractTitle(outlineText, chapter) {
  const match = new RegExp(`^#{1,4}\\s*Chapter\\s+0*${chapter}\\s*(?:[:—–|·-]\\s*)?(.+?)\\s*$`, 'mi').exec(outlineText);
  return match ? match[1].trim() : null;
}

function extractUnitBlock(volumeText, unitId) {
  const { lines, sections } = parseVolume(volumeText);
  for (const sec of sections) {
    if (sec.unit !== unitId || !isUnitCard(sec) || sec.status === 'retired') continue;
    const nextSame = sections.find((o) => o.start > sec.start && o.level <= sec.level);
    const end = nextSame ? nextSame.start : lines.length;
    return lines.slice(sec.start, end).join('\n').trim();
  }
  return null;
}

function extractStateSections(stateText) {
  const found = {};
  for (const sec of STATE_SECTIONS) {
    const re = new RegExp(`^##\\s*${escapeRegExp(sec)}\\s*$([\\s\\S]*?)(?=^##\\s|$(?![\\r\\n]))`, 'm');
    const match = re.exec(stateText);
    if (match && match[1].trim()) {
      found[sec] = match[1].trim();
    }
  }
  return found;
}

function truncateChars(text, maxChars) {
  const chars = Array.from(String(text || '').trim().replace(/\s+/g, ' '));
  if (chars.length <= maxChars) return chars.join('');
  return maxChars > 1 ? `${chars.slice(0, maxChars - 1).join('')}…` : chars.slice(0, maxChars).join('');
}

function recentTimelineAnchors(project) {
  const stateFile = path.join(project, 'tracking', '_tracking-state.json');
  if (!isFile(stateFile)) return null;
  const raw = readText(stateFile);
  if (!raw) return { error: 'tracking/_tracking-state.json is empty or unreadable; fix it or re-run /story-import before writing prose' };
  let state;
  try {
    state = JSON.parse(raw);
  } catch (err) {
    return { error: `tracking/_tracking-state.json cannot be parsed (${err.message}); fix it or re-run /story-import before writing prose` };
  }
  if (!state || typeof state !== 'object' || Array.isArray(state)) {
    return { error: 'tracking/_tracking-state.json top level is not a valid object; fix it or re-run /story-import' };
  }
  let events = [];
  if (state.timeline && typeof state.timeline === 'object' && !Array.isArray(state.timeline)) {
    events = Object.values(state.timeline);
  } else if (Array.isArray(state.timeline_events)) {
    events = state.timeline_events;
  }
  const valid = events
    .filter((ev) => ev && typeof ev === 'object' && typeof ev.story_time === 'string' && ev.story_time.trim())
    .map((ev) => {
      const ch = Number.isInteger(ev.reveal_chapter) && ev.reveal_chapter >= 1
        ? ev.reveal_chapter
        : Number.isInteger(ev.first_recorded_chapter) && ev.first_recorded_chapter >= 1
          ? ev.first_recorded_chapter
          : Number.isInteger(ev.updated_chapter)
            ? ev.updated_chapter
            : 0;
      const id = typeof ev.id === 'string' ? ev.id.trim() : '';
      const storyTime = ev.story_time.trim().replace(/\s+/g, ' ');
      const unrevealed = ev.reveal_status === 'hidden' || ev.reveal_status === 'unrevealed';
      const rawFact = unrevealed
        ? (typeof ev.reader_knowledge === 'string' ? ev.reader_knowledge : '')
        : (typeof ev.objective_fact === 'string' && ev.objective_fact.trim()
            ? ev.objective_fact
            : (typeof ev.reader_knowledge === 'string' ? ev.reader_knowledge : ''));
      return { id, ch, unrevealed, storyTime, fact: rawFact.trim().replace(/\s+/g, ' ') };
    })
    .sort((a, b) => (a.ch !== b.ch ? a.ch - b.ch : a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  if (!valid.length) return null;

  const recent = valid.slice(-TIMELINE_ANCHOR_MAX_EVENTS);
  const posTime =
    state.context &&
    state.context.position &&
    typeof state.context.position.story_time === 'string'
      ? state.context.position.story_time.trim().replace(/\s+/g, ' ')
      : '';
  const lastCh = Number.isInteger(state.last_committed_chapter) ? state.last_committed_chapter : 0;
  const headerPrefix = posTime
    ? `Now (${lastCh > 0 ? `end of chapter ${lastCh}` : 'start'}): ${truncateChars(posTime, 24)}`
    : '';

  const picked = [];
  let used = Array.from(headerPrefix).length;
  for (let i = recent.length - 1; i >= 0; i -= 1) {
    const ev = recent[i];
    const chLabel = ev.unrevealed ? 'hidden · ' : ev.ch > 0 ? `revealed ch. ${ev.ch} · ` : '';
    const baseTag = `${ev.id ? `${ev.id}` : ''}(${chLabel}${truncateChars(ev.storyTime, 22)})`;
    const sepLen = picked.length > 0 ? 1 : 0;
    const baseLen = Array.from(baseTag).length;
    if (ev.fact) {
      const fullFact = truncateChars(ev.fact, 22);
      const withFact = `${baseTag}${fullFact}`;
      const withFactLen = Array.from(withFact).length;
      const availForFact = TIMELINE_ANCHOR_MAX_CHARS - used - sepLen - baseLen;
      if (used + sepLen + withFactLen <= TIMELINE_ANCHOR_MAX_CHARS) {
        picked.push(withFact);
        used += sepLen + withFactLen;
      } else if (availForFact >= TIMELINE_ANCHOR_MIN_FACT_CHARS) {
        const fitted = `${baseTag}${truncateChars(ev.fact, availForFact)}`;
        picked.push(fitted);
        used += sepLen + Array.from(fitted).length;
      } else if (picked.length === 0) {
        const budget = Math.max(8, TIMELINE_ANCHOR_MAX_CHARS - used - sepLen);
        picked.push(truncateChars(withFact, budget));
        used = TIMELINE_ANCHOR_MAX_CHARS;
        break;
      } else {
        break;
      }
    } else if (used + sepLen + baseLen <= TIMELINE_ANCHOR_MAX_CHARS) {
      picked.push(baseTag);
      used += sepLen + baseLen;
    } else if (picked.length === 0) {
      const budget = Math.max(8, TIMELINE_ANCHOR_MAX_CHARS - used - sepLen);
      picked.push(truncateChars(baseTag, budget));
      used = TIMELINE_ANCHOR_MAX_CHARS;
      break;
    } else {
      break;
    }
  }
  picked.reverse();
  const body = headerPrefix ? `${headerPrefix}\n${picked.join('; ')}` : picked.join('; ');
  return { text: body, count: picked.length };
}

function previousChapterTail(project, chapter) {
  const prev = findChapterFile(path.join(project, 'manuscript'), chapter - 1);
  const text = prev ? readText(prev) : null;
  if (!text) return { prev, tail: null };
  const nonEmpty = text.replace(/\s+$/, '').split(/\r?\n/).filter((ln) => ln.trim());
  const picked = [];
  let total = 0;
  for (let i = nonEmpty.length - 1; i >= 0; i -= 1) {
    picked.push(nonEmpty[i]);
    total += (nonEmpty[i].match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
    if (total >= TAIL_WORDS) break;
  }
  return { prev, tail: picked.reverse().join('\n') };
}

function scopedMemoryValues(workspace) {
  const values = { genre: new Set(), workflow: new Set() };
  const state = readText(path.join(workspace, '.story', 'author-memory', '_author-memory-state.json'));
  let items = [];
  try {
    const parsed = state ? JSON.parse(state) : {};
    if (parsed && typeof parsed === 'object' && parsed.items && typeof parsed.items === 'object') {
      items = Object.values(parsed.items);
    }
  } catch {
    return values;
  }
  for (const item of items) {
    if (!item || typeof item !== 'object') continue;
    const scope = item.scope && typeof item.scope === 'object' ? item.scope : {};
    if (
      item.status === 'active' &&
      MEMORY_KINDS.includes(item.kind) &&
      Object.prototype.hasOwnProperty.call(values, scope.level) &&
      scope.value
    ) {
      values[scope.level].add(scope.value);
    }
  }
  return values;
}

function memoryStateKind(directory) {
  const text = readText(path.join(directory, '.story', 'author-memory', '_author-memory-state.json'));
  if (!text) return null;
  let document;
  try {
    document = JSON.parse(text);
  } catch {
    return null;
  }
  if (!document || typeof document !== 'object' || Array.isArray(document)) return null;
  return typeof document.book === 'string' && document.book.trim() ? 'book' : 'project';
}

function ancestors(dirPath) {
  const list = [];
  let prev = dirPath;
  let cur = path.dirname(dirPath);
  while (cur !== prev) {
    list.push(cur);
    prev = cur;
    cur = path.dirname(cur);
  }
  return list;
}

function findWorkspace(project) {
  const resolved = realOrResolve(project);
  const chain = [resolved, ...ancestors(resolved)];
  const deployed = chain.find((d) => isFile(path.join(d, '.story-deployed')));
  if (deployed) return { workspace: deployed, recognised: true };
  const parent = path.dirname(resolved);
  if (parent !== resolved && ['novels', 'short-stories'].includes(path.basename(parent))) {
    return { workspace: path.dirname(parent), recognised: true };
  }
  if (memoryStateKind(resolved) === 'project' || isDir(path.join(resolved, '.story', 'author-memory', 'book'))) {
    return { workspace: resolved, recognised: true };
  }
  let home = null;
  try {
    home = realOrResolve(os.homedir());
  } catch {
    home = null;
  }
  for (const ancestor of ancestors(resolved)) {
    if (home && ancestor === home) break;
    if (
      WORKSPACE_MARKERS.some((marker) => exists(path.join(ancestor, marker))) ||
      memoryStateKind(ancestor) === 'project'
    ) {
      return { workspace: ancestor, recognised: true };
    }
  }
  return { workspace: resolved, recognised: false };
}

function selectedGenreCards(project) {
  const text = readProfile(project);
  const primary = profileChoice(text, 'Genre pack');
  const secondary = profileChoice(text, 'Secondary genre pack');
  if (!primary || !isDir(GENRE_CARD_DIR)) return [];
  const available = new Set(fs.readdirSync(GENRE_CARD_DIR));
  const cards = [];
  for (const name of new Set([primary, secondary])) {
    if (!name || !available.has(name + '.md')) break;
    const file = path.join(GENRE_CARD_DIR, name + '.md');
    if (!isFile(file)) break;
    const meta = (readText(file) || '').split('---')[1] || '';
    cards.push([file, /^confidence:[ \t]*(\w+)/m.exec(meta)?.[1] || 'low']);
  }
  return cards;
}

// Explain why no primary pack loaded: missing, duplicated, or not an existing pack. Returns null on success.
function genreCardWarning(project) {
  if (selectedGenreCards(project).length) return null;
  const text = readProfile(project);
  const values = profileValues(text, 'Genre pack');
  const primary = profileChoice(text, 'Genre pack');
  const where = 'settings/genre-positioning.md';
  const how = `official pack slugs are the .md filenames under ${GENRE_CARD_DIR} (without .md); fill exactly one`;
  let problem;
  if (values.length > 1) problem = `${where} has ${values.length} "Genre pack" lines`;
  else if (!primary || PLACEHOLDER_RE.test(primary)) problem = `${where} has no "Genre pack"`;
  else problem = `${where} "Genre pack: ${primary}" is not an existing long-form pack`;
  return `Warning: this chapter prompt has no genre pack — ${problem}. ${how}; rebuild the prompt after fixing.`;
}

function isPrimaryBenchmarkCrossGenre(project, primaryBench) {
  const isolated = { cross: true, reason: 'primary benchmark is not uniquely registered as same-genre style borrowing; structure only' };
  if (!project || !primaryBench?.dir || benchmarkRegistry(project) === 'none') return isolated;
  const selected = findPrimaryBenchmarkDir(project);
  if (!selected || realOrResolve(selected.dir) !== realOrResolve(primaryBench.dir)) return isolated;
  const section = extractMarkdownSection(readProfile(project), /^Benchmark Regist(?:ry|er)/i);
  const decisions = [];
  let listed = 0;
  for (const { header, rows } of parseMarkdownTables(section)) {
    const title = header.findIndex((h) => /^(?:book|title)$/i.test(h));
    const strength = header.findIndex((h) => /^(?:citation |usage )?strength$/i.test(h));
    const style = header.findIndex((h) => /style borrowing/i.test(h));
    if (title < 0) continue;
    if (new Set(header).size !== header.length) return isolated;
    for (const row of rows) {
      const sameBook = row[title]?.replace(/^["“](.*)["”]$/, '$1') === selected.name;
      if (sameBook) listed++;
      if (strength >= 0 && ['primary', 'high', 'main'].includes(String(row[strength] || '').trim().toLowerCase())) {
        decisions.push(sameBook && row.length === header.length && /same genre/i.test(row[style] || ''));
      }
    }
  }
  return listed === 1 && decisions.length === 1 && decisions[0] ? { cross: false, reason: '' } : isolated;
}

function benchmarkSearchRoots(project) {
  const { workspace } = findWorkspace(project);
  const roots = [
    path.join(project, 'benchmarks'),
    path.join(project, 'deconstructions'),
    path.join(workspace, 'deconstructions'),
  ];
  const parentLib = path.join(path.dirname(project), 'deconstructions');
  if (!roots.includes(parentLib)) roots.push(parentLib);
  return [...new Set(roots)];
}

function benchmarkNameCandidates(raw) {
  const full = String(raw || '')
    .replace(/\([^)]*\)/g, '')
    .trim()
    .replace(/^["“”']+|["“”']+$/g, '')
    .trim();
  const candidates = [];
  if (full) candidates.push(full);
  const splitFirst = full
    .split(/[,;/|]/)[0]
    .trim()
    .replace(/^["“”']+|["“”']+$/g, '')
    .trim();
  if (splitFirst && splitFirst !== full) candidates.push(splitFirst);
  return candidates;
}

function rawPrimaryBenchmarkValues(project) {
  const text = readProfile(project);
  const explicit = /^[ \t>]*(?:[-*+][ \t]*)?\**(?:Primary benchmark(?: book)?|Benchmark)\**[ \t]*:[ \t]*(.*)$/mi.exec(text);
  if (explicit) {
    const v = explicit[1].trim();
    if (/^(?:none|no benchmark|not benchmarked|skip)/i.test(v)) {
      return [];
    }
    if (v && !v.startsWith('{')) {
      return [v];
    }
  }
  const values = [];
  const secMatch = /^##[ \t]*Benchmark Regist(?:ry|er)[^\n]*\n([\s\S]*?)(?=^##[ \t]|$(?![\r\n]))/mi.exec(text);
  if (secMatch) {
    let strengthCol = -1;
    let sawHeader = false;
    for (const line of secMatch[1].split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed.startsWith('|')) continue;
      const cells = trimmed.replace(/^\|+|\|+$/g, '').split('|').map((c) => c.trim());
      if (!cells.length || !cells[0] || /^[-:\s]+$/.test(cells[0])) continue;
      const looksHeader = /^(?:book|title)$/i.test(cells[0]) || cells.some((c) => /strength/i.test(c));
      if (!sawHeader && looksHeader) {
        sawHeader = true;
        strengthCol = cells.findIndex((c) => /strength/i.test(c));
        continue;
      }
      if (/^(?:book|title)$/i.test(cells[0]) || cells[0].startsWith('{')) continue;
      if (strengthCol >= 0) {
        const strength = (cells[strengthCol] || '').toLowerCase();
        if (!/^(?:primary|main|high)/.test(strength)) continue;
      } else if (cells.length >= 3) {
        const fallbackStrength = (cells[2] || '').toLowerCase();
        if (/^(?:secondary|supporting|reference)/.test(fallbackStrength)) continue;
      }
      values.push(cells[0]);
    }
  }
  return values;
}

function findPrimaryBenchmarkName(project) {
  const mine = ownNames(project);
  const roots = benchmarkSearchRoots(project);
  let fallbackName = null;
  for (const raw of rawPrimaryBenchmarkValues(project)) {
    const candidates = benchmarkNameCandidates(raw).filter((name) => name && !mine.has(name));
    if (!candidates.length) continue;
    for (const name of candidates) {
      if (roots.some((root) => isDir(path.join(root, name)))) {
        return name;
      }
    }
    if (!fallbackName) fallbackName = candidates[0];
  }
  return fallbackName;
}

function findPrimaryBenchmarkDir(project) {
  const mine = ownNames(project);
  const roots = benchmarkSearchRoots(project);
  for (const raw of rawPrimaryBenchmarkValues(project)) {
    const candidates = benchmarkNameCandidates(raw).filter((name) => name && !mine.has(name));
    for (const name of candidates) {
      for (const root of roots) {
        const dir = path.join(root, name);
        if (isDir(dir)) {
          const styleFile = path.join(dir, 'style.md');
          return { dir, name, file: isFile(styleFile) ? styleFile : null };
        }
      }
    }
  }
  return null;
}

function findBenchmarkStyleFile(project) {
  const hit = findPrimaryBenchmarkDir(project);
  return hit && hit.file ? { file: hit.file, name: hit.name, dir: hit.dir } : null;
}

function findSecondaryBenchmarkDirs(project, maxCount = 2) {
  const mine = ownNames(project);
  const primary = findPrimaryBenchmarkDir(project);
  const primaryName = primary ? primary.name : findPrimaryBenchmarkName(project);
  const roots = benchmarkSearchRoots(project);
  const text = readProfile(project);
  const secMatch = /^##[ \t]*Benchmark Regist(?:ry|er)[^\n]*\n([\s\S]*?)(?=^##[ \t]|$(?![\r\n]))/mi.exec(text);
  if (!secMatch) return [];
  const entries = [];
  let strengthCol = -1;
  let usageCol = -1;
  let sawHeader = false;
  for (const line of secMatch[1].split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed.startsWith('|')) continue;
    const cells = trimmed.replace(/^\|+|\|+$/g, '').split('|').map((c) => c.trim());
    if (!cells.length || !cells[0] || /^[-:\s]+$/.test(cells[0])) continue;
    const looksHeader = /^(?:book|title)$/i.test(cells[0]) || cells.some((c) => /strength/i.test(c));
    if (!sawHeader && looksHeader) {
      sawHeader = true;
      strengthCol = cells.findIndex((c) => /strength/i.test(c));
      usageCol = cells.findIndex((c) => /^(?:use|usage|purpose)$/i.test(c));
      continue;
    }
    if (/^(?:book|title)$/i.test(cells[0]) || cells[0].startsWith('{')) continue;
    const strength = (strengthCol >= 0 ? (cells[strengthCol] || '') : (cells[2] || '')).toLowerCase();
    if (!/^(?:secondary|supporting|reference)/.test(strength)) continue;
    const rank = /^(?:secondary|supporting)/.test(strength) ? 0 : 1;
    const usage = usageCol >= 0 ? (cells[usageCol] || '') : (cells[3] || '');
    entries.push({ raw: cells[0], strength, usage, rank });
  }
  entries.sort((a, b) => a.rank - b.rank);
  const found = [];
  const seen = new Set();
  for (const item of entries) {
    if (found.length >= maxCount) break;
    const candidates = benchmarkNameCandidates(item.raw).filter(
      (name) => name && !mine.has(name) && name !== primaryName && !seen.has(name)
    );
    for (const name of candidates) {
      let matchedDir = null;
      for (const root of roots) {
        const dir = path.join(root, name);
        if (isDir(dir)) {
          matchedDir = dir;
          break;
        }
      }
      if (matchedDir) {
        seen.add(name);
        // benchmark-recall.md section 3: secondary benchmarks never expose style paths.
        found.push({ dir: matchedDir, name, strength: item.strength, usage: item.usage });
        break;
      }
    }
  }
  return found;
}

function extractBenchmarkStyleMetrics(styleText) {
  if (!styleText) return null;
  const sec = extractMarkdownSection(styleText, /^(?:Quantitative .*?(?:Metrics|Indicators)|Vertical[- ]?(?:Drama|Web|Serial) .*?(?:Metrics|Indicators)|Engagement (?:Metrics|Indicators)|Style Metrics|Pacing Metrics)/i);
  if (!sec) return null;
  const cleanVal = (raw) =>
    String(raw || '')
      .replace(/\*\*/g, '')
      .replace(/\([^()]{0,120}(?:measured|line-break habit|Appendix 1[–-]2|no index)[^()]*\)/gi, '')
      .replace(/\s+/g, ' ')
      .replace(/[;.,\s]+$/, '')
      .trim();
  const isUsable = (v) => Boolean(v) && !/\{[A-Z0-9_]+\}/.test(v) && !/^insufficient sample/i.test(v);
  let para = '';
  let dlg = '';
  let punct = '';
  let title = '';
  for (const rawLine of sec.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!/^[-*+]/.test(line)) continue;
    const body = line.replace(/^[-*+\s]+/, '').replace(/\*\*/g, '').trim();
    if (/^(?:Based on|Basis|Evidence):/i.test(body)) continue;
    const mPara = /^(?:Paragraphs? (?:&|and) line breaks|Paragraphing & line breaks):\s*(.+)$/i.exec(body);
    if (mPara) {
      const v = cleanVal(mPara[1]);
      if (isUsable(v)) para = v;
      continue;
    }
    const mDlg = /^(?:Dialogue (?:&|and) POV|Dialogue & perspective):\s*(.+)$/i.exec(body);
    if (mDlg) {
      const v = cleanVal(mDlg[1]);
      if (isUsable(v)) dlg = v;
      continue;
    }
    const mPunct = /^(?:Emotion punctuation (?:&|and) spoken voice|Punctuation & spoken register):\s*(.+)$/i.exec(body);
    if (mPunct) {
      const v = cleanVal(mPunct[1]);
      if (isUsable(v)) punct = v;
      continue;
    }
    const mTitle = /^(?:Chapter-title style baseline|Chapter title baseline):\s*(.+)$/i.exec(body);
    if (mTitle) {
      const v = cleanVal(mTitle[1]);
      if (isUsable(v) && !/insufficient sample/i.test(v)) title = v;
    }
  }
  const tableProseBits = [];
  for (const { rows } of parseMarkdownTables(sec)) {
    for (const r of rows) {
      if (r.length < 2) continue;
      const key = String(r[0] || '').replace(/\*\*/g, '').trim();
      const val = cleanVal(r[1]);
      if (!key || !isUsable(val)) continue;
      if (/^chapter[- ]title (?:style )?baseline/i.test(key)) {
        if (!title && !/insufficient sample/i.test(val)) {
          title = `${key.replace(/\([^)]*\)/g, '')}: ${val}`.replace(/^chapter[- ]title (?:style )?baseline:\s*/i, '');
        }
        continue;
      }
      if (/paragraph|sentence length|≤\s*30|≤\s*50|>\s*60|>\s*80|single-sentence|dialogue|exclamation|em[- ]?dash|semicolon|ellipsis|word count/i.test(key)) {
        const shortKey = key
          .replace(/(?:field share|field)/i, 'paragraphs')
          .replace(/\s*(?:per (?:1,?000 )?words|\/1,?000 words|\/10k words)\s*/gi, '')
          .replace(/\s*\/\s*/g, ' / ')
          .trim();
        tableProseBits.push(`${shortKey} ${val}`);
      }
    }
  }
  const bulletProseBits = [para, dlg, punct].filter(Boolean);
  const proseBits = bulletProseBits.length ? bulletProseBits : tableProseBits;
  const proseSummary = proseBits.length ? trimCap(proseBits.join('; '), 300) : null;
  const titleBaseline = title ? trimCap(title, 120) : null;
  if (!proseSummary && !titleBaseline) return null;
  return { proseSummary, titleBaseline };
}

function extractBenchmarkEmotionAlternation(styleText) {
  if (!styleText) return null;
  const sec = extractMarkdownSection(styleText, /^(?:Emotion(?:al)? alternation(?: pattern)?|Emotion switching pattern)/i);
  if (!sec) return null;
  const cleanOne = (l) =>
    l
      .replace(/^[-*+\d.)\s]+/, '')
      .replace(/\*\*/g, '')
      .replace(/\(\s*(?:Based on|Basis):[^)]*\)/gi, '')
      .replace(/[;.,\s]+$/, '')
      .trim();
  let intra = '';
  let cross = '';
  for (const raw of cleanBulletLines(sec, 6)) {
    if (/^[-*+]?\s*(?:Based on|Basis):/i.test(raw)) continue;
    const body = cleanOne(raw);
    if (!body || /\{[^}]+\}/.test(body)) continue;
    if (/^(?:Within-chapter shifts?|Intra-chapter shifts?|In-chapter switches?):/i.test(body)) intra = body.replace(/^(?:Within-chapter shifts?|Intra-chapter shifts?):\s*/i, '').trim();
    else if (/^Cross-chapter (?:cycle|rhythm|pattern):/i.test(body)) cross = body.replace(/^Cross-chapter (?:cycle|rhythm):\s*/i, '').trim();
  }
  if (!intra && !cross) return null;
  return { intra: intra ? trimCap(intra, 150) : '', cross: cross ? trimCap(cross, 170) : '' };
}

function isQuoteCellPlaceholder(val) {
  const t = String(val || '').trim();
  if (!t) return true;
  if (PLACEHOLDER_RE.test(t)) return true;
  if (/^\{[^}]*\}$/.test(t)) return true;
  if (/^(?:\[(?:TBD|To fill|To be filled|To complete|Example|TODO)\]|(?:TBD|To fill|Example|TODO)|[-—–]+)$/i.test(t)) {
    return true;
  }
  return false;
}

function extractBenchmarkGoldenQuotes(styleText, outlineToneHint = '', options = {}) {
  if (!styleText) return [];
  const maxItems = Number.isInteger(options.maxItems) && options.maxItems > 0 ? options.maxItems : 3;
  const chapter = Number.isInteger(options.chapter) ? options.chapter : null;
  const sec = extractMarkdownSection(styleText, /^(?:(?:Standout|Memorable|Great|Good|Killer|Gold(?:en)?) .*?(?:Lines?|Quotes?)(?: .*?(?:Dialogue|Resonance))?|Golden quotes)(?:\s|$|[(])/i);
  if (!sec) return [];
  const items = [];
  for (const { header, rows } of parseMarkdownTables(sec)) {
    if (header.length < 2) continue;
    const pick = (re, fb) => {
      const idx = header.findIndex((h) => re.test(h));
      return idx >= 0 ? idx : fb;
    };
    const tagIdx = pick(/scene|tag|usage|where/i, 0);
    const quoteIdx = pick(/quote|line|original/i, 1);
    const mechIdx = pick(/why it works|resonance|payoff|trigger|mechanism|effect/i, 2);
    const tplIdx = pick(/adapt|template|pattern|how to use/i, 3);
    for (const r of rows) {
      if (r.length < 2) continue;
      const quote = String(r[quoteIdx] || '').replace(/\*\*/g, '').trim();
      if (!quote || isQuoteCellPlaceholder(quote)) continue;
      const val = (idx) => {
        if (idx < 0 || idx >= r.length) return '';
        const v = String(r[idx] || '').replace(/\*\*/g, '').trim();
        return isQuoteCellPlaceholder(v) ? '' : v;
      };
      const tag = val(tagIdx) || 'Climax reveal';
      const mechanism = val(mechIdx);
      const template = val(tplIdx);
      let score = outlineToneHint ? scoreOverlap(`${tag} ${quote} ${mechanism} ${template}`, outlineToneHint) : 0;
      if (chapter !== null && chapter <= 3 && /opening|hook/i.test(tag)) score += 3;
      items.push({ tag, quote, mechanism, template, score, _idx: items.length });
    }
  }
  if (!items.length) return [];
  items.sort((a, b) => (b.score - a.score) || (a._idx - b._idx));
  return items.slice(0, maxItems).map(({ _idx, ...rest }) => rest);
}

function extractBenchmarkGuardrails(benchDir, styleText, outlineToneHint = '', options = {}) {
  const compact = options.compact !== false;
  const parts = [];
  const styleMetrics = extractBenchmarkStyleMetrics(styleText);
  if (styleMetrics && styleMetrics.proseSummary) {
    parts.push(trimCap(`Benchmark pacing reference: ${styleMetrics.proseSummary}`, compact ? 160 : 300));
  }
  let avoidBlock = extractMarkdownSection(styleText, /^(?:Avoid imitating|Do not imitate|What not to imitate)/i);
  if (!avoidBlock && benchDir) {
    const reportText =
      readBenchmarkStructure(path.join(benchDir, 'breakdown-report.md')) || readBenchmarkStructure(path.join(benchDir, 'quick-preview.md'));
    avoidBlock = extractMarkdownSection(reportText, /^(?:Avoid imitating|Do not imitate|What not to imitate)/i);
  }
  const cleanOne = (l) => l.replace(/^[-*+\d.)\s]+/, '').replace(/\*\*/g, '').replace(/[;.,]+$/, '').trim();
  const avoidLines = cleanBulletLines(avoidBlock, compact ? 2 : 3).map(cleanOne).filter(Boolean);
  if (avoidLines.length) {
    parts.push(trimCap(`Avoid imitating: ${avoidLines.join('; ')}`, compact ? 150 : 250));
  }
  const suggestBlock = extractMarkdownSection(styleText, /^(?:Layered|Tiered) imitation (?:advice|suggestions?)/i);
  const suggestLines = cleanBulletLines(suggestBlock, compact ? 2 : 3)
    .filter((l) => /foundation|adaptation|advanced/i.test(l))
    .map((l) => (compact ? trimCap(cleanOne(l), 75) : cleanOne(l)))
    .filter(Boolean);
  if (suggestLines.length) {
    parts.push(trimCap(`Layered imitation: ${suggestLines.join('; ')}`, compact ? 160 : 300));
  }
  const dialogueBlock = extractMarkdownSection(styleText, /^(?:Dialogue dynamics and reaction patterns|Dialogue push-pull and (?:face-slap )?reaction patterns|Dialogue push-pull)/i);
  const dialogueLines = cleanBulletLines(dialogueBlock, 6)
    .filter((l) => !/^[-*+]?\s*(?:Based on|Basis):/i.test(l))
    .map(cleanOne)
    .filter(Boolean)
    .slice(0, compact ? 2 : 3);
  if (dialogueLines.length) {
    parts.push(trimCap(`Dialogue and reactions: ${dialogueLines.join('; ')}`, compact ? 160 : 340));
  }
  if (!compact) {
    const emotionAlt = extractBenchmarkEmotionAlternation(styleText);
    if (emotionAlt && emotionAlt.intra) {
      parts.push(trimCap(`Within-chapter emotional shifts: ${emotionAlt.intra}`, 170));
    }
  }
  // Prefer Common scene writing patterns; accept older High-engagement formula cards / Borrowable techniques.
  const formulaBlock = extractMarkdownSection(styleText, /^(?:Common scene (?:writing )?(?:patterns|techniques)|High-engagement technique formula cards)/i);
  let techText = '';
  if (formulaBlock) {
    const formulaRows = [];
    for (const { header, rows } of parseMarkdownTables(formulaBlock)) {
      if (header.length >= 2 && /scene/i.test(header[0])) {
        for (const r of rows) {
          if (r.length >= 2 && r[0] && r[1] && !/^\{.*\}$/.test(r[0])) {
            const line = `[${r[0]}] ${r[1]}${!compact && r[3] ? ` (note: ${r[3]})` : ''}`;
            formulaRows.push({ line, score: scoreOverlap(r.join(' '), outlineToneHint) });
          }
        }
      }
    }
    if (formulaRows.length) {
      formulaRows.sort((a, b) => b.score - a.score);
      techText = formulaRows.slice(0, compact ? 1 : 2).map((x) => x.line).join('; ');
    }
  }
  if (!techText) {
    const legacyTech = extractMarkdownSection(styleText, /^(?:Borrowable techniques|Techniques worth borrowing)/i);
    const legacyLines = cleanBulletLines(legacyTech, compact ? 1 : 2).map(cleanOne).filter(Boolean);
    if (legacyLines.length) {
      techText = legacyLines.join('; ');
    }
  }
  if (techText) {
    parts.push(trimCap(`Common patterns: ${techText}`, compact ? 130 : 250));
  }
  const joined = parts.join('\n').trim();
  return joined || null;
}

function pickEmField(body, label) {
  const mTable = new RegExp(`^\\|\\s*\\*{0,2}${escapeRegExp(label)}\\*{0,2}\\s*\\|\\s*([^|\\n]+)`, 'mi').exec(body);
  if (mTable && !/^\{.*\}$/.test(mTable[1].trim())) return mTable[1].trim();
  const lines = body.split(/\r?\n/);
  const listRe = new RegExp(`^([ \\t]*)[-*+]\\s*\\*{0,2}${escapeRegExp(label)}\\*{0,2}\\s*:\\s*(.*)$`, 'i');
  for (let i = 0; i < lines.length; i += 1) {
    const m = listRe.exec(lines[i]);
    if (!m) continue;
    const baseIndent = m[1].length;
    const inline = m[2].trim();
    const collected = [];
    if (inline && !/^\{.*\}$/.test(inline)) collected.push(inline);
    for (let j = i + 1; j < lines.length; j += 1) {
      const nxt = lines[j];
      if (!nxt.trim()) break;
      if (/^#{1,4}\s+/.test(nxt) || /^\|/.test(nxt.trim())) break;
      const bm = /^([ \t]*)[-*+]\s+(.*)$/.exec(nxt);
      if (bm && bm[1].length <= baseIndent) break;
      const val = (bm ? bm[2] : nxt.trim()).trim();
      if (val && !/^\{.*\}$/.test(val)) collected.push(val);
    }
    if (collected.length) return collected.join('; ');
  }
  return '';
}

function isSceneProgressionPlaceholder(val) {
  const t = String(val || '').trim();
  if (!t) return true;
  if (PLACEHOLDER_RE.test(t)) return true;
  if (/\{[^}]+\}/.test(t)) return true;
  if (/^(?:\[(?:TBD|To fill|To be filled|To complete|Example|TODO)\]|(?:TBD|To fill|Example|TODO)|[-—–]+)$/i.test(t)) {
    return true;
  }
  return false;
}

function extractBenchmarkSceneProgression(benchmarkDir, options = {}) {
  if (!benchmarkDir) return [];
  const opts = typeof options === 'string' ? { outlineHint: options } : (options || {});
  const outlineHint = String(opts.outlineHint || opts.hint || '');
  const maxItems =
    Number.isInteger(opts.maxItems) && opts.maxItems > 0
      ? opts.maxItems
      : Number.isInteger(opts.limit) && opts.limit > 0
        ? opts.limit
        : null;
  const rhPath = path.join(benchmarkDir, 'plot', 'pacing.md');
  const rhText = readBenchmarkStructure(rhPath);
  if (!rhText) return [];
  const spSec = extractMarkdownSection(rhText, /^(?:Core scene information (?:reveal|expansion|development)|Core scene reveal)(?:\s|$|[(])/i);
  if (!spSec) return [];
  const items = [];
  for (const { header, rows } of parseMarkdownTables(spSec)) {
    if (header.length < 5) continue;
    for (const r of rows) {
      if (r.length < 5) continue;
      const cells = r.slice(0, 5).map((c) => String(c || '').trim());
      if (cells.some((c) => isSceneProgressionPlaceholder(c))) continue;
      const [scene, cue, misread, pressure, reveal] = cells;
      const summary = `Cue: ${cue} → Misread/initial reaction: ${misread} → Pressure/block: ${pressure} → Reveal and second reaction: ${reveal}`;
      const score = outlineHint ? scoreOverlap(cells.join(' '), outlineHint) : 0;
      items.push({ scene, cue, misread, pressure, reveal, summary, score, _idx: items.length });
    }
  }
  if (!items.length) return [];
  items.sort((a, b) => (b.score - a.score) || (a._idx - b._idx));
  const cleaned = items.map(({ _idx, ...rest }) => rest);
  return maxItems ? cleaned.slice(0, maxItems) : cleaned;
}

function extractBenchmarkPlotRecall(benchDir, chapter, outlineHint, options = {}) {
  if (!benchDir) return null;
  const out = [];
  const tags = [];
  const linkedRhythmIds = new Set();

  const emPath = path.join(benchDir, 'plot', 'emotion-modules.md');
  const emText = readBenchmarkStructure(emPath);
  if (emText) {
    const cards = [];
    const lines = emText.split(/\r?\n/);
    let cur = null;
    for (const ln of lines) {
      const hm = /^###\s+(EM-\d+[^\n]*)$/i.exec(ln.trim());
      if (hm) {
        if (cur) cards.push(cur);
        cur = { title: hm[1].trim(), lines: [] };
        continue;
      }
      if (cur && /^#{1,2}\s+/.test(ln.trim())) {
        cards.push(cur);
        cur = null;
        continue;
      }
      if (cur) cur.lines.push(ln);
    }
    if (cur) cards.push(cur);
    if (cards.length) {
      const start = (Math.max(1, Number(chapter) || 1) - 1) % cards.length;
      const ranked = cards
        .map((c, idx) => ({ c, score: scoreOverlap(`${c.title}\n${c.lines.join('\n')}`, outlineHint), rot: (idx - start + cards.length) % cards.length }))
        .sort((a, b) => (b.score - a.score) || (a.rot - b.rot));
      const best = ranked[0].c;
      const body = best.lines.join('\n');
      const linked = pickEmField(body, 'Linked pacing') || pickEmField(body, 'Linked rhythm');
      if (linked) {
        for (const m of linked.matchAll(/\b(?:RH|TR)-\d+\b/g)) {
          linkedRhythmIds.add(m[0]);
        }
      }
      const fields = [
        ['What readers want', pickEmField(body, 'What readers want')],
        ['Emotion chain', pickEmField(body, 'Emotion chain')],
        ['Dramatic unit', pickEmField(body, 'Dramatic unit')],
        ['Swappable', pickEmField(body, 'Swappable elements') || pickEmField(body, 'Swappable')],
        ['Do not copy', pickEmField(body, 'Do not copy')],
      ]
        .filter(([, v]) => v)
        .map(([k, v]) => `${k}: ${v}`);
      if (fields.length) {
        out.push(`  Emotion module (${best.title}): ${trimCap(fields.join(' | '), 340)}`);
        tags.push(best.title.split(/\s+/)[0]);
      }
    }
  }

  const rhPath = path.join(benchDir, 'plot', 'pacing.md');
  const rhText = readBenchmarkStructure(rhPath);
  if (rhText) {
    const rhRows = [];
    const trRows = [];
    for (const ln of rhText.split(/\r?\n/)) {
      const mRh = /^\|\s*(RH-\d+)\s*\|([^|\n]+)\|([^|\n]+)\|([^|\n]+)\|([^|\n]+)\|([^|\n]+)/i.exec(ln.trim());
      if (mRh) {
        rhRows.push({
          id: mRh[1].trim(),
          summary: `Setup: ${mRh[3].trim()} → Release: ${mRh[4].trim()} → Reaction: ${mRh[5].trim()} → Transition: ${mRh[6].trim()}`,
        });
        continue;
      }
      const mTr = /^\|\s*(TR-\d+)\s*\|([^|\n]+)\|([^|\n]+)\|([^|\n]+)\|([^|\n]+)\|([^|\n]+)\|([^|\n]+)/i.exec(ln.trim());
      if (mTr) {
        trRows.push({
          id: mTr[1].trim(),
          summary: `Trigger: ${mTr[3].trim()} | Emotion: ${mTr[4].trim()} | Climax: ${mTr[5].trim()} | Aftermath: ${mTr[6].trim()} | Recurrence: ${mTr[7].trim()}`,
        });
      }
    }
    if (rhRows.length) {
      const start = (Math.max(1, Number(chapter) || 1) - 1) % rhRows.length;
      const ranked = rhRows
        .map((r, idx) => ({
          r,
          score: scoreOverlap(r.summary, outlineHint) + (linkedRhythmIds.has(r.id) ? 5 : 0),
          rot: (idx - start + rhRows.length) % rhRows.length,
        }))
        .sort((a, b) => (b.score - a.score) || (a.rot - b.rot));
      const best = ranked[0].r;
      out.push(`  Pacing loop (${best.id}): ${trimCap(best.summary, 180)}`);
      tags.push(best.id);
    }
    if (trRows.length) {
      const rankedTr = trRows
        .map((r, idx) => ({
          r,
          score: scoreOverlap(r.summary, outlineHint) + (linkedRhythmIds.has(r.id) ? 5 : 0),
          idx,
        }))
        .sort((a, b) => (b.score - a.score) || (a.idx - b.idx));
      if (rankedTr[0].score > 0 || trRows.length <= 2) {
        const bestTr = rankedTr[0].r;
        out.push(`  Emotional beat (${bestTr.id}): ${trimCap(bestTr.summary, 180)}`);
        tags.push(bestTr.id);
      }
    }
    // Key information progression table (info-gap beats; aligns with benchmark-recall.md rhythm_reference)
    const infoSec = extractMarkdownSection(rhText, /^(?:Key|Critical) information progression table/i);
    if (infoSec) {
      const infoRows = [];
      for (const { header, rows } of parseMarkdownTables(infoSec)) {
        if (header.length >= 6 && /(?:key|critical) information/i.test(header[1] || '')) {
          for (const r of rows) {
            if (r.length >= 6 && r[1] && !/^\{.*\}$/.test(r[1])) {
              const gapStr = r[3] && !/^(?:none|n\/a|-)$/i.test(r[3].trim()) ? ` (info gap: ${r[3]})` : '';
              const summary = `${r[1]}${gapStr} → Expand: ${r[2]} → Function: ${r[4]} → Effect: ${r[5]}`;
              infoRows.push({ summary, score: scoreOverlap(r.join(' '), outlineHint) });
            }
          }
        }
      }
      if (infoRows.length) {
        infoRows.sort((a, b) => b.score - a.score);
        if (infoRows[0].score > 0) {
          out.push(`  Information progression reference: ${trimCap(infoRows[0].summary, 180)}`);
          tags.push('Information progression');
        }
      }
    }
    if (!options || options.includeSceneProgression !== false) {
      const sceneRows = extractBenchmarkSceneProgression(benchDir, { outlineHint, maxItems: 1 });
      if (sceneRows.length) {
        const bestScene = sceneRows[0];
        out.push(`  Core scene information reveal (${bestScene.scene}): ${trimCap(bestScene.summary, 260)}`);
        tags.push('Core scene reveal');
      }
    }
  }
  return out.length ? { text: out.join('\n'), tags } : null;
}

function extractSecondaryBenchmarkHints(project, chapter, outlineHint) {
  const secondaries = findSecondaryBenchmarkDirs(project, 2);
  if (!secondaries.length) return null;
  const lines = [];
  for (const sec of secondaries) {
    const rec = extractBenchmarkPlotRecall(sec.dir, chapter, outlineHint);
    if (rec && rec.text) {
      const firstLine = rec.text.split('\n')[0].trim();
      lines.push(`  Secondary benchmark "${sec.name}" (${sec.strength} · structure only, no style): ${trimCap(firstLine, 180)}`);
    } else if (sec.usage) {
      lines.push(`  Secondary benchmark "${sec.name}" (${sec.strength} · structure only, no style): ${trimCap(sec.usage, 110)}`);
    }
  }
  return lines.length ? lines.join('\n') : null;
}

function extractGoldenChapterBenchmark(benchDir, chapter) {
  if (!benchDir || chapter > 3) return null;
  const candidates = [
    path.join(benchDir, 'chapters', `chapter-${String(chapter).padStart(3, '0')}-breakdown.md`),
    path.join(benchDir, 'chapters', `chapter-${chapter}-breakdown.md`),
    path.join(benchDir, 'chapters', 'chapter-001-breakdown.md'),
    path.join(benchDir, 'chapters', 'chapter-1-breakdown.md'),
  ];
  let deepText = null;
  let usedChapter = chapter;
  for (let i = 0; i < candidates.length; i += 1) {
    const t = readBenchmarkStructure(candidates[i]);
    if (t && substantive(t)) {
      deepText = t;
      usedChapter = i < 2 ? chapter : 1;
      break;
    }
  }
  if (!deepText) return null;
  const grabAny = (labels, allowFollowingTable = false) => {
    for (const label of labels) {
      const m = new RegExp(`\\*{2}${escapeRegExp(label)}\\*{2}[^:\\n]*:[ \\t]*([^\\n]*)`, 'i').exec(deepText);
      if (!m) continue;
      let val = m[1]
        .split(/\s*[|]\s*\*{2}[^*\n]+\*{2}[ \t]*:/)[0]
        .replace(/\*\*/g, '')
        .trim();
      if (val && !val.startsWith('|') && !/^\{.*\}$/.test(val)) return val;
      if (allowFollowingTable) {
        const tail = deepText.slice(m.index + m[0].length).replace(/^\r?\n/, '');
        const tableLines = [];
        for (const ln of tail.split(/\r?\n/)) {
          if (/^\s*\|/.test(ln)) tableLines.push(ln);
          else if (tableLines.length) break;
          else if (ln.trim()) break;
        }
        if (tableLines.length >= 3) {
          const parsed = parseMarkdownTables(tableLines.join('\n'));
          if (parsed.length && parsed[0].rows.length) {
            const summary = parsed[0].rows
              .slice(0, 3)
              .map((r) => {
                const c0 = (r[0] || '').trim();
                const c1 = (r[1] || '').trim();
                const c2 = (r[2] || '').trim();
                if (c0 && c1 && c2) return `${c0} (${c1}: ${c2})`;
                return [c0, c1, c2].filter(Boolean).join(' · ');
              })
              .filter((s) => s && !/^\{.*\}$/.test(s))
              .join(' → ');
            if (summary) return summary;
          }
        }
      }
    }
    return '';
  };
  const items = [
    ['Opening hook', grabAny(['Opening hook', 'Opening cut', 'Opening'])],
    ['Payoff / progression', grabAny(['Payoff analysis', 'Payoff and progression', 'Core payoff', 'Conflict and pacing', 'Conflict & pacing'])],
    ['Reaction layer', grabAny(['Reaction layer breakdown', 'Reaction layer', 'Reaction layers'], true)],
    ['Ending hook', grabAny(['Ending hook', 'Chapter-end hook', 'Closing hook'])],
    ['Borrowable / foreshadowing', grabAny(['Borrowable elements', 'Information and foreshadowing', 'Information & foreshadowing', 'Borrowable points'])],
  ].filter(([, v]) => v);
  if (!items.length) return null;
  const body = items.map(([k, v]) => `- ${k}: ${trimCap(v, 80)}`).join('\n');
  return { chapter: usedChapter, text: trimCap(body, 340) };
}

function stripLeadingYamlFrontmatter(text) {
  const src = String(text || '').replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  if (!src.startsWith('---\n')) return src;
  const end = src.indexOf('\n---\n', 4);
  if (end === -1) return src;
  return src.slice(end + 5);
}

/**
 * Slice a genre pack by the standard five-section structure
 * (`## 1. Storyline Design` ... `## 5. Sample Excerpts`):
 * - keep the # title and > lead after YAML, plus numbered ## sections in wantedNums;
 * - non-standard or legacy custom packs (no `## 1. Storyline Design`) fall back to the full text (sliced: false).
 */
function sliceGenrePack(rawText, wantedNums = [1, 2, 3], options = {}) {
  const src = String(rawText || '').replace(/^\ufeff/, '').replace(/\r\n/g, '\n');
  const includeHeader = options.includeHeader !== false;
  const body = stripLeadingYamlFrontmatter(src);
  const lines = body.split('\n');
  let fence = null;
  const h2Marks = [];
  for (let i = 0; i < lines.length; i += 1) {
    const ln = lines[i];
    const mFence = /^\s{0,3}(`{3,}|~{3,})/.exec(ln);
    if (mFence) {
      if (fence === null) fence = mFence[1];
      else if (mFence[1][0] === fence[0] && mFence[1].length >= fence.length) fence = null;
      continue;
    }
    if (fence) continue;
    const mH2 = /^##\s+(.*\S)\s*$/.exec(ln);
    if (mH2) {
      const title = mH2[1].trim();
      const mNum = /^(\d+)\.\s*(.*)$/.exec(title);
      h2Marks.push({ index: i, title, num: mNum ? Number(mNum[1]) : null });
    }
  }
  const isStandardV5 = h2Marks.some((h) => /^1\.\s*Storyline Design$/i.test(h.title));
  if (!isStandardV5) {
    return { text: src, sliced: false };
  }
  const wanted = new Set(wantedNums);
  const parts = [];
  if (includeHeader && h2Marks.length) {
    const preamble = lines.slice(0, h2Marks[0].index).join('\n').trim();
    if (preamble) parts.push(preamble);
  }
  for (let idx = 0; idx < h2Marks.length; idx += 1) {
    const mark = h2Marks[idx];
    if (!wanted.has(mark.num)) continue;
    const end = idx + 1 < h2Marks.length ? h2Marks[idx + 1].index : lines.length;
    const chunk = lines.slice(mark.index, end).join('\n').trim();
    if (chunk) parts.push(chunk);
  }
  if (!parts.length) {
    return { text: src, sliced: false };
  }
  return { text: parts.join('\n\n'), sliced: true };
}

function extractGenreProseTechniques(rawText) {
  const res = sliceGenrePack(rawText, [4], { includeHeader: false });
  if (!res.sliced) return null;
  const lines = res.text.split('\n');
  const body = /^##\s+4\.\s*Prose Techniques/i.test(lines[0] || '') ? lines.slice(1).join('\n').trim() : res.text.trim();
  return body || null;
}

function collectProseSlices(text, { allowUnheadedFence = true } = {}) {
  if (!text) return [];
  const lines = text.split('\n');
  const slices = [];
  const metaRe = /^\s*\*{0,2}(?:Source|Showcase point|Origin|Tone|Scene|What to learn)\*{0,2}\s*:/i;
  let i = 0;
  while (i < lines.length) {
    const h = /^###\s+(.+)$/.exec(lines[i]);
    if (h && /(?:slice|excerpt|original|anchor|sample)/i.test(h[1])) {
      const title = h[1].trim();
      let j = i + 1;
      const fencedLines = [];
      const plainLines = [];
      let inFence = false;
      let sawFence = false;
      while (j < lines.length && (inFence || !/^#{1,3}\s+/.test(lines[j]))) {
        const ln = lines[j];
        if (/^\s*```/.test(ln)) {
          inFence = !inFence;
          sawFence = true;
          j += 1;
          continue;
        }
        if (inFence) {
          fencedLines.push(ln);
        } else if (!sawFence) {
          plainLines.push(ln);
        }
        j += 1;
      }
      const metaLines = plainLines.filter((ln) => metaRe.test(ln));
      const rawLines = sawFence
        ? fencedLines
        : plainLines.filter((ln) => !metaRe.test(ln));
      const cleaned = rawLines
        .map((ln) => ln.replace(/^>\s?/, ''))
        .join('\n')
        .trim();
      if (cleaned) {
        slices.push({ title, meta: metaLines.join(' '), body: cleaned });
      }
      i = j;
      continue;
    }
    i += 1;
  }
  if (!slices.length) {
    // Accept imported books and `settings/style.md` using `## Original voice anchor slices` + ```text blocks.
    let k = 0;
    while (k < lines.length) {
      const h2 = /^##\s+(.+)$/.exec(lines[k]);
      if (h2 && /(?:slice|excerpt|original|anchor|sample|example)/i.test(h2[1])) {
        const title = h2[1].trim();
        let j = k + 1;
        let inFence = false;
        let current = [];
        let blockIdx = 0;
        while (j < lines.length && (inFence || !/^##\s+/.test(lines[j]))) {
          const ln = lines[j];
          if (/^\s*```/.test(ln)) {
            if (inFence) {
              const cleaned = current.map((x) => x.replace(/^>\s?/, '')).join('\n').trim();
              if (cleaned) {
                blockIdx += 1;
                slices.push({ title: blockIdx === 1 ? title : `${title} (${blockIdx})`, body: cleaned });
              }
              current = [];
            }
            inFence = !inFence;
          } else if (inFence) {
            current.push(ln);
          }
          j += 1;
        }
        k = j;
        continue;
      }
      k += 1;
    }
  }
  if (!slices.length && allowUnheadedFence) {
    // Accept `settings/style.md` with bare ```text blocks and no ## / ### slice heading.
    let inFence = false;
    let current = [];
    let blockIdx = 0;
    for (let j = 0; j < lines.length; j += 1) {
      const ln = lines[j];
      if (/^\s*```/.test(ln)) {
        if (inFence) {
          const cleaned = current.map((x) => x.replace(/^>\s?/, '')).join('\n').trim();
          if (cleaned) {
            blockIdx += 1;
            slices.push({ title: `Original voice slice ${blockIdx}`, body: cleaned });
          }
          current = [];
        }
        inFence = !inFence;
      } else if (inFence) {
        current.push(ln);
      }
    }
  }
  return slices;
}

function extractProseSlices(text, chapter = 1, maxSlices = 2, opts = {}) {
  const slices = collectProseSlices(text, opts);
  if (!slices.length) return null;
  // Rotate candidates by chapter; the writer decides whether to consult them for the current scene.
  const start = slices.length <= maxSlices ? 0 : (Math.max(1, Number(chapter) || 1) - 1) % slices.length;
  const picked = Array.from({ length: Math.min(maxSlices, slices.length) }, (_, i) => slices[(start + i) % slices.length]);
  return picked.map((s) => `[${s.title}]\n${s.body}`).join('\n\n');
}

function deriveCharacterLastActiveChapter(project, state, name, snap) {
  let maxCh = null;
  const bump = (ch) => {
    if (Number.isInteger(ch) && ch >= 1 && (maxCh === null || ch > maxCh)) {
      maxCh = ch;
    }
  };
  if (state && state.timeline && typeof state.timeline === 'object' && !Array.isArray(state.timeline)) {
    for (const ev of Object.values(state.timeline)) {
      if (ev && Array.isArray(ev.characters) && ev.characters.includes(name)) {
        bump(ev.updated_chapter);
        bump(ev.first_recorded_chapter);
      }
    }
  }
  const deltaDir = path.join(project, 'tracking', 'chapter-records');
  if (isDir(deltaDir)) {
    const entries = fs
      .readdirSync(deltaDir)
      .map((f) => {
        const m = /^chapter-0*(\d+)\.md$/i.exec(f);
        return m ? { file: f, ch: Number(m[1]) } : null;
      })
      .filter(Boolean)
      .sort((a, b) => b.ch - a.ch);
    for (const entry of entries) {
      if (maxCh !== null && entry.ch <= maxCh) break;
      const body = readText(path.join(deltaDir, entry.file));
      if (
        body &&
        (body.includes(`- ${name}|`) ||
          body.includes(`| ${name} |`) ||
          body.includes(`- ${name}:`) ||
          body.includes(`- ${name} —`))
      ) {
        bump(entry.ch);
        break;
      }
    }
  }
  // Fall back to recent_chapters only when neither structured timeline nor chapter records matched
  // (avoids counting an off-page mention as active presence).
  if (maxCh === null && state && state.context && Array.isArray(state.context.recent_chapters)) {
    for (const item of state.context.recent_chapters) {
      if (item && typeof item.summary === 'string' && item.summary.includes(name)) {
        bump(item.chapter);
      }
    }
  }
  if (maxCh === null && snap && Number.isInteger(snap.updated_chapter)) {
    bump(snap.updated_chapter);
  }
  return maxCh;
}

function recallEntityStateContext(project, chapter, outlineText, unitBlock) {
  const outlineOnly = String(outlineText || '');
  const unitOnly = String(unitBlock || '');
  const haystack = `${outlineOnly}\n${unitOnly}`;
  const stateFile = path.join(project, 'tracking', '_tracking-state.json');
  let state = null;
  if (isFile(stateFile)) {
    const raw = readText(stateFile);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) state = parsed;
      } catch {
        state = null;
      }
    }
  }

  const sections = [];
  const stats = { characters: 0, returning: 0, foreshadow: 0, relations: 0, settings: 0 };

  // 1. Identify characters on stage or mentioned this chapter (chapter outline hits first, volume fallback second;
  //    keeps old off-page characters from crowding out debuts and leads).
  const roleDir = path.join(project, 'settings', 'characters');
  const staticRoleFiles = new Map();
  if (isDir(roleDir)) {
    for (const f of fs.readdirSync(roleDir).filter((n) => n.endsWith('.md')).sort()) {
      const stem = f.slice(0, -3);
      if (stem.length >= 1) staticRoleFiles.set(stem, path.join(roleDir, f));
    }
  }
  const trackedChars =
    state && state.characters && typeof state.characters === 'object' && !Array.isArray(state.characters)
      ? state.characters
      : {};
  const activeNames = new Set(
    state && state.context && Array.isArray(state.context.active_character_names)
      ? state.context.active_character_names
      : []
  );
  const lastCommitted = state && Number.isInteger(state.last_committed_chapter) ? state.last_committed_chapter : 0;

  const countOccurrences = (text, needle) => {
    if (!text || !needle) return 0;
    let count = 0;
    let pos = 0;
    while (true) {
      const idx = text.indexOf(needle, pos);
      if (idx < 0) break;
      count += 1;
      pos = idx + needle.length;
    }
    return count;
  };
  const sceneCastBlock = outlineOnly
    .split(/\r?\n/)
    .filter((ln) => /(?:cast|scene|relationship|information gap|order of appearance)/i.test(ln))
    .join('\n');

  const rankedCandidates = [];
  for (const name of new Set([...Object.keys(trackedChars), ...staticRoleFiles.keys()])) {
    if (name.length < 1) continue;
    const outlineHits = countOccurrences(outlineOnly, name);
    const unitHits = countOccurrences(unitOnly, name);
    if (outlineHits === 0 && unitHits === 0) continue;
    const inCast = sceneCastBlock.includes(name) ? 1 : 0;
    const isTracked = Object.prototype.hasOwnProperty.call(trackedChars, name);
    const isDebut = outlineHits > 0 && !isTracked && staticRoleFiles.has(name);
    const score =
      outlineHits > 0
        ? 100 + inCast * 30 + Math.min(outlineHits, 10) * 5 + (activeNames.has(name) ? 1 : 0)
        : 10 + Math.min(unitHits, 5);
    rankedCandidates.push({ name, outlineHits, unitHits, inCast, isTracked, isDebut, score });
  }
  rankedCandidates.sort((a, b) => b.score - a.score || b.outlineHits - a.outlineHits || a.name.localeCompare(b.name, 'en'));

  const outlineSceneNames = new Set(rankedCandidates.filter((c) => c.outlineHits > 0).map((c) => c.name));
  const inSceneNames = outlineSceneNames.size > 0
    ? outlineSceneNames
    : new Set(rankedCandidates.map((c) => c.name));

  // 1a. Full snapshot for tracked on-stage leads (chapter outline hits first; volume fallback only if < 2 tracked hits)
  const charLines = [];
  const trackedInOutline = rankedCandidates.filter((c) => c.isTracked && c.outlineHits > 0);
  const trackedFallback = rankedCandidates.filter((c) => c.isTracked && c.outlineHits === 0);
  const inSceneTracked = (
    trackedInOutline.length >= 2
      ? trackedInOutline
      : [...trackedInOutline, ...trackedFallback]
  )
    .slice(0, 4)
    .map((c) => c.name);
  for (const name of inSceneTracked) {
    const snap = trackedChars[name];
    if (!snap || typeof snap !== 'object') continue;
    const lastActive = deriveCharacterLastActiveChapter(project, state, name, snap);
    const isReturning =
      !activeNames.has(name) ||
      (lastActive !== null && lastCommitted > 0 && lastCommitted - lastActive >= 5);
    if (isReturning) stats.returning += 1;
    const tag = isReturning
      ? `[Long absent${lastActive !== null ? ` · last active ch. ${lastActive}` : ''}]`
      : '';
    const bits = [];
    if (snap.identity) bits.push(`Identity: ${snap.identity}`);
    if (snap.location) bits.push(`Location: ${snap.location}`);
    if (snap.state) bits.push(`State: ${snap.state}`);
    if (snap.goal) bits.push(`Goal: ${snap.goal}`);
    const listField = (arr, label, max = 3) => {
      if (!Array.isArray(arr) || !arr.length) return;
      bits.push(`${label}: ${arr.slice(0, max).join('; ')}`);
    };
    listField(snap.abilities_resources, 'Abilities/assets', 3);
    listField(snap.relationships, 'Current relationships', 3);
    listField(snap.knowledge, 'Known information', 3);
    listField(snap.open_threads, 'Open threads', 2);
    charLines.push(`- ${name}${tag}: ${trimCap(bits.join(' | '), 300)}`);
    stats.characters += 1;
  }
  if (charLines.length) {
    sections.push(`Recent status of characters in this chapter (abilities/relationships/known information/open threads):\n${charLines.join('\n')}`);
  }

  // 2. Multi-signal foreshadowing recall (due within chapter+3, entity match, keyword overlap, importance)
  const foreshadowObj =
    state && state.foreshadow && typeof state.foreshadow === 'object' && !Array.isArray(state.foreshadow)
      ? state.foreshadow
      : {};
  const impScore = { high: 3, medium: 2, low: 1 };
  const scoredFs = [];
  for (const row of Object.values(foreshadowObj)) {
    if (!row || row.status !== 'planted' || !row.summary) continue;
    const planned = Number.isInteger(row.planned_resolution_chapter) ? row.planned_resolution_chapter : null;
    const approaching = planned !== null && planned <= chapter + 3;
    const entityHit = [...inSceneNames].some((n) => row.summary.includes(n));
    const kwScore = scoreOverlap(row.summary, haystack);
    const score = (approaching ? 12 : 0) + (entityHit ? 6 : 0) + kwScore + (impScore[row.importance] || 1);
    if (approaching || entityHit || kwScore >= 3) {
      scoredFs.push({ row, score, approaching, planned });
    }
  }
  scoredFs.sort((a, b) => b.score - a.score || (a.planned || 1e9) - (b.planned || 1e9));
  if (scoredFs.length) {
    const fsLines = scoredFs.slice(0, 5).map(({ row, approaching, planned }) => {
      const isFutureOnly = planned !== null && planned > chapter + 1;
      const due = planned ? `planned payoff ch. ${planned}${approaching ? ' · due soon' : ''}` : 'payoff chapter undecided';
      const safeText =
        isFutureOnly && (row.constraint || row.reader_visible)
          ? String(row.constraint || row.reader_visible)
          : row.summary;
      const guardTag = isFutureOnly ? ' | not paid off this chapter · do not reveal early' : '';
      return `- ${row.id} (${row.importance} | planted ch. ${row.planted_chapter} | ${due}${guardTag}): ${trimCap(safeText, 130)}`;
    });
    stats.foreshadow = fsLines.length;
    sections.push(`Foreshadowing related to or nearing payoff (reminder only; do not reveal early):\n${fsLines.join('\n')}`);
  }

  // 3. Relationships among on-stage characters (rank from settings/relationships.md by outline mention weight and this-chapter changes)
  if (inSceneNames.size > 0) {
    const relText = readText(path.join(project, 'settings', 'relationships.md'));
    if (relText) {
      const outlineCountMap = new Map(rankedCandidates.map((c) => [c.name, c.outlineHits || 0]));
      const debutSet = new Set(rankedCandidates.filter((c) => c.isDebut).map((c) => c.name));
      const chRe = new RegExp(`(?:Chapter|ch\.)\s*0*${chapter}\b`, 'i');
      const filterFutureRelationNotes = (rawNote) => {
        if (!rawNote) return '';
        const segs = String(rawNote)
          .split(/[;→]/)
          .map((s) => s.trim())
          .filter(Boolean);
        const kept = segs.filter((seg) => {
          const chNums = [...seg.matchAll(/(?:Chapter|ch\.)\s*(\d+)/gi)].map((m) => Number(m[1]));
          return chNums.length === 0 || chNums.some((n) => n <= chapter);
        });
        return kept.join(' → ');
      };
      const relHits = [];
      for (const { header, rows } of parseMarkdownTables(relText)) {
        if (header.length >= 4 && /character|role/i.test(header[0])) {
          for (const r of rows) {
            if (r.length < 4 || !r[0] || /^\{.*\}$/.test(r[0])) continue;
            const hitA = inSceneNames.has(r[0]);
            const hitB = inSceneNames.has(r[1]);
            if (hitA || hitB) {
              const dual = hitA && hitB;
              const weight =
                Math.min(8, outlineCountMap.get(r[0]) || 0) +
                Math.min(8, outlineCountMap.get(r[1]) || 0);
              const visibleChange = filterFutureRelationNotes(r[4]);
              const chBonus = visibleChange && chRe.test(visibleChange) ? 12 : 0;
              const debutBonus = (debutSet.has(r[0]) ? 3 : 0) + (debutSet.has(r[1]) ? 3 : 0);
              relHits.push({
                dual,
                score: (hitA ? 10 : 0) + (hitB ? 10 : 0) + weight + chBonus + debutBonus,
                line: `- ${r[0]} ↔ ${r[1]} (${r[2]}): ${r[3]}${visibleChange ? ` | Change: ${visibleChange}` : ''}`,
              });
            }
          }
        } else if (header.length >= 3 && /party|subject|entity/i.test(header[0])) {
          for (const r of rows) {
            if (r.length < 3 || !r[0] || /^\{.*\}$/.test(r[0])) continue;
            const matched = [...inSceneNames].filter((n) => r[0].includes(n));
            if (matched.length > 0) {
              const weight = matched.reduce((acc, n) => acc + Math.min(8, outlineCountMap.get(n) || 0), 0);
              const visibleCols = r.slice(1, 4).map((c) => filterFutureRelationNotes(c)).filter(Boolean);
              const chBonus = visibleCols.some((c) => chRe.test(c)) ? 12 : 0;
              relHits.push({
                dual: matched.length >= 2,
                score: matched.length * 10 + weight + chBonus,
                line: `- ${r[0]}: ${visibleCols.join(' | ')}`,
              });
            }
          }
        }
      }
      relHits.sort((a, b) => Number(b.dual) - Number(a.dual) || b.score - a.score);
      if (relHits.length) {
        const dualHits = relHits.filter((x) => x.dual);
        const chosen = (dualHits.length ? dualHits : relHits).slice(0, 4);
        const picked = chosen.map((x) => trimCap(x.line, 130));
        stats.relations = picked.length;
        sections.push(`Character relationships in this chapter (settings/relationships.md):\n${picked.join('\n')}`);
      }
    }
  }

  // 4. Static role-card voice + settings referenced by the outline or by filename hits
  //    (debut cards without snapshots are pinned first and never crowded out or truncated by budget).
  const debutLines = [];
  const settingLines = [];
  const coveredRoleFiles = new Set();
  const debutCands = rankedCandidates.filter((c) => c.isDebut);
  const outlineRoleCands = rankedCandidates.filter((c) => !c.isDebut && c.outlineHits > 0 && staticRoleFiles.has(c.name));
  const fallbackRoleCands = rankedCandidates.filter((c) => !c.isDebut && c.outlineHits === 0 && staticRoleFiles.has(c.name));
  const roleCardOrder = (
    debutCands.length + outlineRoleCands.length > 0
      ? [...debutCands, ...outlineRoleCands]
      : fallbackRoleCands
  ).slice(0, 5);
  for (const cand of roleCardOrder) {
    const name = cand.name;
    const fp = staticRoleFiles.get(name);
    if (!fp) continue;
    const raw = stripHtmlComments(readText(fp) || '');
    if (!raw) continue;
    const pick = (re) => {
      const m = re.exec(raw);
      return m && !/^\{.*\}$/.test(m[1].trim()) ? m[1].trim() : '';
    };
    const identity = cand.isDebut ? (pick(/^\s*(?:[-*+]\s*)?(?:\*\*)?Identity(?::|\b)[^:\n]{0,12}:\s*(.+)$/mi)) : '';
    const voice =
      pick(/^\s*(?:[-*+]\s*)?(?:\*\*)?(?:Speaking style|Speech style|Voice|Dialogue voice|Verbal tics and voice)(?:\*\*)?\s*:\s*(.+)$/mi);
    const trait =
      pick(/^\s*(?:[-*+]\s*)?(?:\*\*)?Personality contrast(?:\*\*)?\s*:\s*(.+)$/mi) ||
      pick(/^\s*(?:[-*+]\s*)?(?:\*\*)?Personality core(?:\*\*)?\s*:\s*(.+)$/mi) ||
      pick(/^\s*(?:[-*+]\s*)?(?:\*\*)?Role(?:\*\*)?\s*:\s*(.+)$/mi) ||
      pick(/^\s*(?:[-*+]\s*)?(?:\*\*)?Personality(?:\*\*)?\s*:\s*(.+)$/mi);
    const bits = [identity ? `Identity: ${identity}` : '', trait, voice ? `Voice: ${voice}` : ''].filter(Boolean);
    if (bits.length) {
      if (cand.isDebut) {
        debutLines.push(`- ${name} [Chapter debut]: ${trimCap(bits.join(' | '), 160)}`);
      } else {
        settingLines.push(`- Role card "${name}": ${trimCap(bits.join(' | '), 130)}`);
      }
      coveredRoleFiles.add(realOrResolve(fp));
    }
  }
  if (debutLines.length) {
    stats.settings += debutLines.length;
    sections.splice(charLines.length ? 1 : 0, 0, `Characters debuting this chapter (no prior records):\n${debutLines.join('\n')}`);
  }
  const settingsRoot = realOrResolve(path.join(project, 'settings'));
  const settingsPrefix = `${settingsRoot}${path.sep}`;
  const seenSettingPaths = new Set();
  for (const m of (outlineText || '').matchAll(/`(settings\/[^`\n]+\.md)`/g)) {
    const rel = m[1].trim();
    if (seenSettingPaths.has(rel)) continue;
    const resolvedFull = realOrResolve(path.join(project, rel));
    if (!resolvedFull.startsWith(settingsPrefix)) continue;
    if (coveredRoleFiles.has(resolvedFull)) continue;
    const content = stripHtmlComments(readText(resolvedFull) || '');
    if (content && substantive(content)) {
      seenSettingPaths.add(rel);
      const flat = content.replace(/^#+\s*/gm, '').replace(/\s+/g, ' ').trim();
      settingLines.push(`- Chapter outline reference \`${rel}\`: ${trimCap(flat, 130)}`);
    }
  }
  for (const subDir of ['world', 'factions']) {
    const dir = path.join(project, 'settings', subDir);
    if (!isDir(dir)) continue;
    for (const f of fs.readdirSync(dir).filter((n) => n.endsWith('.md')).sort()) {
      const stem = f.slice(0, -3);
      const rel = `settings/${subDir}/${f}`;
      if (stem.length < 1 || seenSettingPaths.has(rel)) continue;
      if (haystack.includes(stem)) {
        const content = stripHtmlComments(readText(path.join(dir, f)) || '');
        if (content && substantive(content)) {
          seenSettingPaths.add(rel);
          const flat = content.replace(/^#+\s*/gm, '').replace(/\s+/g, ' ').trim();
          settingLines.push(`- Related setting \`${rel}\`: ${trimCap(flat, 120)}`);
        }
      }
    }
  }
  if (settingLines.length) {
    const pickedSettings = settingLines.slice(0, 6);
    stats.settings += pickedSettings.length;
    sections.push(`Character voice and settings relevant to this chapter:\n${pickedSettings.join('\n')}`);
  }

  if (!sections.length) return null;
  return { text: trimCap(sections.join('\n'), 2000), stats };
}

function authorDecided(project) {
  const text = readProfile(project);
  const match = /^##[ \t]*(?:Author decisions|Author's decisions|Decided by author)[^\n]*\n([\s\S]*?)(?=^#{1,2}[ \t]|$(?![\r\n]))/mi.exec(text);
  if (!match) return { decided: null, cut: false };
  const lines = match[1]
    .split(/\r?\n/)
    .map((line) => line.replace(/\s+$/, ''))
    .filter((line) => line.trim() && !/^\s*[-*+]?\s*\{.*\}\s*$/.test(line));
  const kept = [];
  let used = 0;
  let cut = false;
  for (const line of lines) {
    const size = (line.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length;
    if (used + size > AUTHOR_DECIDED_WORDS) {
      cut = true;
      break;
    }
    kept.push(line);
    used += size;
  }
  return { decided: kept.join('\n'), cut };
}

function queryAuthorMemory(project) {
  const { workspace, recognised } = findWorkspace(project);
  const scriptPath = path.join(__dirname, 'author_memory_commit.js');
  if (!isFile(scriptPath)) {
    return { lines: null, missed: [], skipped: {}, error: 'author_memory_commit.js is missing' };
  }
  if (!recognised && memoryStateKind(project) === 'book') {
    return {
      lines: null,
      missed: [],
      skipped: {},
      error:
        'Cannot identify a writing workspace (no .active-book, novels/, short-stories/, deconstructions/, or project-level author memory in the book dir or its ancestors), ' +
        'yet the book dir holds book-level memory; set --workspace per author-memory.md "Storage and routing" first',
    };
  }
  let authorMemory;
  try {
    authorMemory = require(scriptPath);
  } catch (err) {
    return { lines: null, missed: [], skipped: {}, error: err.message || 'query failed' };
  }
  const scoped = scopedMemoryValues(workspace);
  const requested = profileChoice(readProfile(project), 'Memory genre scope').split(/[,;|]/).map((v) => v.trim()).filter(Boolean);
  const matchedGenres = [...scoped.genre].filter((v) => requested.includes(v)).sort();
  const genres = matchedGenres.length ? matchedGenres : [null];
  const longLower = new Set([...LONG_WRITE_WORKFLOWS].map((w) => w.toLowerCase()));
  const workflows = [...scoped.workflow].filter((v) => longLower.has(v.toLowerCase())).sort();
  const skipped = {
    genre: [...scoped.genre].filter((v) => !genres.includes(v)).sort(),
    workflow: [...scoped.workflow].filter((v) => !workflows.includes(v)).sort(),
  };
  const lines = [];
  const omitted = [];
  const summaries = {};
  const importance = {};
  const seen = new Set();
  for (const genre of genres) {
    for (const workflow of workflows.length ? workflows : [null]) {
      let result;
      try {
        result = authorMemory.commandQuery(workspace, project, MEMORY_KINDS, null, genre, workflow);
      } catch (err) {
        return { lines: null, missed: [], skipped: {}, error: err.message || 'query failed' };
      }
      if (!result || !result.ok) {
        return { lines: null, missed: [], skipped: {}, error: (result && result.error) || 'query failed' };
      }
      const items = result.items || [];
      const rendered = result.lines || [];
      if (items.length !== rendered.length) {
        return {
          lines: null,
          missed: [],
          skipped: {},
          error: 'query output is missing lines (author-memory script and prompt builder versions differ)',
        };
      }
      for (let i = 0; i < items.length; i += 1) {
        const id = items[i].id;
        if (!seen.has(id)) {
          seen.add(id);
          lines.push(rendered[i]);
        }
      }
      for (const id of result.omitted_ids || []) {
        if (!omitted.includes(id)) omitted.push(id);
      }
      Object.assign(summaries, result.omitted_summaries || {});
      Object.assign(importance, result.omitted_importance || {});
    }
  }
  const omittedFiltered = omitted.filter((id) => !seen.has(id));
  const ranked = [...omittedFiltered].sort((a, b) => {
    const rankDiff = (IMPORTANCE_RANK[importance[b]] || 0) - (IMPORTANCE_RANK[importance[a]] || 0);
    if (rankDiff !== 0) return rankDiff;
    return omitted.indexOf(a) - omitted.indexOf(b);
  });
  const nonEmptySkipped = {};
  for (const [k, v] of Object.entries(skipped)) {
    if (v.length) nonEmptySkipped[k] = v;
  }
  return {
    lines,
    missed: ranked.map((id) => [id, summaries[id] || '']),
    skipped: nonEmptySkipped,
    error: null,
  };
}

function learnHeadingForm(project, chapter, title) {
  const body = path.join(project, 'manuscript');
  if (!isDir(body)) {
    return {
      headingLine: null,
      how: chapter === 1 ? 'No prior chapter heading to mirror; use the default format' : 'manuscript/ directory does not exist',
    };
  }
  const pattern = /^(#*)([ 	]*)Chapter([ 	]+)(0*\d+)([ 	]*(?:[:—–|·-][ 	]*)?)(.*)$/i;
  let best = null;
  for (const name of fs.readdirSync(body).filter((n) => n.endsWith('.md')).sort()) {
    const num = /^chapter-0*(\d+)/i.exec(name);
    if (!num || Number(num[1]) === chapter) continue;
    const chNum = Number(num[1]);
    const content = (readText(path.join(body, name)) || '').trimStart();
    const firstLine = content ? content.split(/\r?\n/)[0].trim() : '';
    const hit = firstLine ? pattern.exec(firstLine) : null;
    if (hit && chNum < chapter && (best === null || chNum > best[0])) {
      best = [chNum, hit];
    }
  }
  if (best === null) {
    return { headingLine: null, how: 'No existing chapter in manuscript/ has a parseable heading; writer uses its default rule' };
  }
  const hit = best[1];
  const [, level, gap1, gapWord, digits, separator] = hit;
  const padded = digits.startsWith('0');
  const number = padded ? String(chapter).padStart(digits.length, '0') : String(chapter);
  const how = padded ? `${digits.length}-digit zero-padded` : 'unpadded';
  const levelPrefix = level ? `${level}${gap1}` : '';
  const levelLabel = level || 'no #';
  const sep = separator && separator.includes(':') ? ': ' : separator && separator.trim() ? ' — ' : ': ';
  return {
    headingLine: `${levelPrefix}Chapter${gapWord || ' '}${number}${sep}${title}`,
    how: `mirrors existing chapter heading (${levelLabel} + ${how} chapter number)`,
  };
}

function build(project, chapter, report, options = {}) {
  const allowGap = Boolean(options && options.allowGap);
  const errors = [];
  const outlineDir = path.join(project, 'outline');
  const outlineHit = findOutlineFile(outlineDir, chapter);
  if (outlineHit === null) {
    return { prompt: null, errors: [`Missing required block: no chapter ${chapter} outline under ${outlineDir}`] };
  }
  const outlineFile = outlineHit.file;
  const rawOutlineText = readText(outlineFile);
  if (!rawOutlineText || !rawOutlineText.trim()) {
    return { prompt: null, errors: [`Missing required block: ${outlineFile} is empty`] };
  }
  let outlineText = rawOutlineText;
  if (outlineHit.fromRangeFile) {
    const slice = extractChapterSlice(rawOutlineText, chapter);
    if (slice === null) {
      return { prompt: null, errors: [`Missing required block: chapter ${chapter} not found in range outline ${outlineFile}`] };
    }
    outlineText = slice;
  }

  const title = extractTitle(outlineText, chapter);
  if (!title) {
    return { prompt: null, errors: [`Chapter outline is missing a title: ${outlineFile}; expected ### Chapter N: Title`] };
  }
  if (title.includes('/') || title.includes('\\')) {
    return { prompt: null, errors: ['Chapter title cannot contain path separators'] };
  }

  const parts = [
    `Task: write chapter ${chapter}, the whole chapter in one pass. Before starting, independently check every line against the reference-file system and read every hit; hits are required reads, misses are not preloaded. Report in the delivery summary which ones you read.`,
    `Project directory: ${project}`,
    `Chapter: Chapter ${chapter}`,
    `Final output path: ${path.join(project, 'manuscript', `chapter-${pad3(chapter)}.md`)}`,
  ];
  const { headingLine, how } = learnHeadingForm(project, chapter, title);
  if (headingLine) {
    parts.push(`Heading line (copy verbatim; do not derive from general rules): ${headingLine}`);
    report.push(`Heading line: ${headingLine} — ${how}`);
  } else {
    report.push(`Heading line: not injected — ${how}`);
  }
  parts.push(`Chapter outline file (read fully to EOF before drafting): ${outlineFile}`);

  const stateFile = path.join(project, 'tracking', 'context.md');
  const stateText = readText(stateFile);
  if (!stateText) {
    errors.push(`Missing required block: cannot read ${stateFile}`);
  } else {
    const sections = extractStateSections(stateText);
    const missing = STATE_SECTIONS.filter((s) => !Object.prototype.hasOwnProperty.call(sections, s));
    if (missing.length) {
      errors.push(`Missing required block: ${stateFile} lacks section(s) ${missing.join(', ')} (run tracking_commit.js to rebuild derived views)`);
    } else {
      report.push('Continuity state: all seven sections validated; main session filters to "Quick notes for this section" as needed');
    }
  }

  const styleFile = path.join(project, 'settings', 'style.md');
  const customStyle = hasCustomStyle(readText(styleFile));
  const registry = benchmarkRegistry(project);
  const mine = ownNames(project);
  let hasBooks = false;
  for (const base of benchmarkSearchRoots(project)) {
    if (!isDir(base)) continue;
    for (const entry of fs.readdirSync(base)) {
      if (isDir(path.join(base, entry)) && !mine.has(entry)) {
        hasBooks = true;
        break;
      }
    }
    if (hasBooks) break;
  }
  const matchedCards = selectedGenreCards(project);
  const secondary = profileChoice(readProfile(project), 'Secondary genre pack');
  if (secondary && matchedCards.length < 2) report.push('Secondary genre pack is invalid or duplicates the primary; main session should pick again or delete that line.');
  const primaryGenreName = matchedCards.length ? path.basename(matchedCards[0][0], '.md') : null;
  const noBenchmark = registry === 'none' || (registry === 'missing' && !hasBooks);
  const primaryBench = !noBenchmark ? findPrimaryBenchmarkDir(project) : null;
  const primaryCrossGenre = primaryBench
    ? isPrimaryBenchmarkCrossGenre(project, primaryBench)
    : { cross: false, reason: '' };
  if (customStyle) {
    parts.push(`Style: read ${styleFile} in full (this book’s style; when expression conflicts with general guidance, follow it; do not override outline facts or information boundaries)`);
    report.push('Style: book has settings/style.md; path supplied');
  } else if (noBenchmark) {
    if (primaryGenreName) {
      parts.push(`Style: this book has no settings/style.md and no benchmark — write to the author’s request this round and the voice of the book’s genre pack (${primaryGenreName})`);
    } else {
      parts.push('Style: this book has no settings/style.md and no benchmark — write to the author’s request this round and general craft');
    }
    report.push(`Style: no style file, no benchmark${registry === 'none' ? ' (author registered no benchmark)' : ''}`);
  } else if (primaryCrossGenre.cross) {
    parts.push(
      `Style: this book has no settings/style.md; primary benchmark "${primaryBench.name}" (${primaryCrossGenre.reason}), so do not read its style — write to this round's request and the book’s genre pack (${primaryGenreName || 'chosen by main session'})`
    );
    report.push(`Style: no style file; primary benchmark "${primaryBench.name}" style isolated, book genre pack fallback`);
  } else {
    parts.push(`--- Style ---\n${SLOT_MARK} This book has no settings/style.md: load the primary benchmark style per benchmark-recall.md, fill path and points`);
    report.push('Style: no style file, has benchmark — main session fills primary benchmark style');
  }

  if (chapter > 1) {
    const { prev: prevFile, tail } = previousChapterTail(project, chapter);
    if (prevFile === null || !tail) {
      if (allowGap) {
        report.push(`Previous chapter ending: prose for chapter ${chapter - 1} not found (--allow-gap enabled; skipping tail injection)`);
      } else {
        errors.push(`Missing required block: cannot find or read chapter ${chapter - 1} prose (if intentionally skipping an unwritten prior chapter, pass --allow-gap; use it on commit too)`);
      }
    } else {
      parts.push(`--- Previous chapter ending (for continuity only; do not rewrite; no full chapter path) ---\n${tail}`);
      report.push(`Previous chapter ending: ${path.basename(prevFile)} last ${(tail.match(/[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g) || []).length} words (whole-line fallback)`);
    }
  }

  const unitField = extractAny(outlineText, UNIT_FIELD_NAMES);
  const volumeFiles = isDir(outlineDir)
    ? fs
        .readdirSync(outlineDir)
        .filter((n) => /^volume-0*\d+\.md$/i.test(n))
        .sort((a, b) => {
          const ma = /^volume-0*(\d+)/i.exec(a);
          const mb = /^volume-0*(\d+)/i.exec(b);
          const na = ma ? Number(ma[1]) : Number.MAX_SAFE_INTEGER;
          const nb = mb ? Number(mb[1]) : Number.MAX_SAFE_INTEGER;
          return na - nb || a.localeCompare(b, 'en');
        })
        .map((n) => path.join(outlineDir, n))
    : [];
  const volumes = volumeFiles.map((v) => readText(v) || '');
  const candidates = [unitField ? unitIdFrom(unitField) : null, ...volumes.map((t) => chapterUnitInVolume(t, chapter))];
  let unitId = null;
  let unitBlock = null;
  for (const candidate of candidates) {
    if (!candidate) continue;
    const block = volumes.map((t) => extractUnitBlock(t, candidate)).find(Boolean) || null;
    if (block) {
      unitId = candidate;
      unitBlock = block;
      break;
    }
  }

  const gaps = outlineGaps(outlineText);
  if (gaps.length) {
    report.push(
      `Outline required lines: missing ${gaps.join(', ')} — do not refuse to write: fill these two lines from the volume arc into the outline, say "filled these two lines" in the report, then rerun this script; if the volume outline has nothing for this chapter, stop and ask the author`
    );
  } else {
    report.push('Outline required lines: Target emotion and Protagonist goal / key choice are present');
  }

  const targetEmotion = extractAny(outlineText, OUTLINE_MUST['Target emotion']);
  const legacyCardPath = path.join(project, 'settings', 'genre-prose-card.md');
  const cardText = readText(legacyCardPath);
  const hasLegacyCard = substantive(cardText);
  const engine = extractAny(unitBlock || '', ENGINE_FIELD_NAMES);
  const tempo = extractAny(unitBlock || '', TEMPO_FIELD_NAMES);
  const needs = {
    'Target emotion': targetEmotion,
    'What readers want from this arc': engine,
    'How this arc is structured': tempo,
  };
  const why = Object.entries(needs)
    .filter(([, value]) => !substantive(value))
    .map(([name]) => `${name} has no valid content`);
  if (!matchedCards.length && !hasLegacyCard) {
    why.unshift('genre pack missing');
  }
  if (!customStyle && !noBenchmark && !primaryCrossGenre.cross) {
    why.push('custom_style=false');
  }

  const outlineToneHint = [
    targetEmotion || '',
    extractAny(outlineText, ['Core event']) || '',
    extractAny(outlineText, ['Opening hook', 'Chapter opening hook']) || '',
    extractAny(outlineText, ['Payoff', 'Chapter payoff']) || '',
    chapter === 1 ? 'opening hook' : '',
  ]
    .filter(Boolean)
    .join(' ');
  const benchPlotRecall = primaryBench ? extractBenchmarkPlotRecall(primaryBench.dir, chapter, outlineToneHint) : null;
  const secondaryHints = !noBenchmark ? extractSecondaryBenchmarkHints(project, chapter, outlineToneHint) : null;
  const goldenBench = primaryBench && chapter <= 3 ? extractGoldenChapterBenchmark(primaryBench.dir, chapter) : null;

  let slotRecall;
  if (!why.length) {
    const lines = [
      'selected_emotion_module: downgraded (source: outline "Target emotion" + this arc\'s "What readers want from this arc")',
      `  Outline target emotion: ${targetEmotion}`,
      ...(engine ? [`  What readers want from this arc: ${engine}`] : []),
      'rhythm_reference: downgraded (source: this arc\'s "How this arc is structured")',
      ...(tempo ? [`  ${tempo}`] : []),
      ...(benchPlotRecall
        ? [
            `Primary benchmark structure reference ("${primaryBench.name}"; borrow emotional trajectory and progression only; never copy proper names, lines, or beats):`,
            benchPlotRecall.text,
          ]
        : []),
      ...(secondaryHints ? [secondaryHints] : []),
    ];
    slotRecall = `--- Emotion & pacing recall ---\n${lines.join('\n')}`;
    report.push(
      `Recall downgrade: valid; ${noBenchmark && !customStyle ? 'no benchmark, ' : 'style, '}genre pack, target emotion, and arc ${unitId} emotion/beat are usable`
    );
  } else {
    slotRecall = `--- Emotion & pacing recall ---\n${SLOT_MARK} Downgrade invalid (${why.join(', ')}); run full benchmark recall per benchmark-recall.md then fill this slot${
      benchPlotRecall
        ? `\n(candidate reference pre-extracted from primary benchmark "${primaryBench.name}"; borrow emotional trajectory and progression only, never copy names/beats):\n${benchPlotRecall.text}`
        : ''
    }${secondaryHints ? `\n${secondaryHints}` : ''}`;
    report.push(`Recall downgrade: invalid (${why.join(', ')}) — main session performs full recall`);
  }
  if (benchPlotRecall) {
    report.push(`Primary benchmark structure reference: extracted candidate ${benchPlotRecall.tags.join(' + ')} from "${primaryBench.name}"`);
  }
  if (secondaryHints) {
    report.push('Secondary benchmark structure reference: supplied single-point structure only (no secondary style)');
  }
  if (goldenBench) {
    report.push(`Primary benchmark golden-three reference: injected core elements from "${primaryBench.name}" chapter ${goldenBench.chapter} deep breakdown`);
  }

  const { workspace: wsRoot } = findWorkspace(project);
  const isDeployedPack = (base) => {
    const deployedRel = `agent-references/genre-styles/${base}`;
    const skillRel = path.join('skills', 'story-setup', 'references', 'agent-references', 'genre-styles', base);
    return [
      path.join(wsRoot, '.claude', skillRel),
      path.join(wsRoot, '.agents', skillRel),
      path.join(wsRoot, '.codex', skillRel),
      path.join(wsRoot, '.zcode', skillRel),
      path.join(wsRoot, skillRel),
      path.join(wsRoot, '.claude', deployedRel),
      path.join(wsRoot, '.agents', deployedRel),
      path.join(wsRoot, '.codex', deployedRel),
      path.join(wsRoot, '.opencode', deployedRel),
      path.join(wsRoot, deployedRel),
    ].some((p) => isFile(p));
  };
  let genreProseTech = null;
  let genreProseTechName = null;
  if (matchedCards.length) {
    const primaryCard = matchedCards[0][0];
    const primaryRaw = readText(primaryCard);
    const tech = primaryRaw ? extractGenreProseTechniques(primaryRaw) : null;
    if (tech) {
      genreProseTech = tech;
      genreProseTechName = path.basename(primaryCard, '.md');
    }
  }

  const genrePackLines = matchedCards.length
    ? matchedCards
        .map(
          ([card, level], i) => {
            const base = path.basename(card);
            const deployed = isDeployedPack(base);
            const sectionHint =
              i === 0
                ? (genreProseTech ? ' (read only sections 4. Prose Techniques and 5. Sample Excerpts; both are injected below — use them directly, no need to Read the pack file)' : ' (for drafting read only sections 4. Prose Techniques and 5. Sample Excerpts)')
                : ' (read the primary pack; consult the secondary pack sections 4-5 only on cross-genre conflict)';
            const undeployedHint = deployed ? '' : ' (if this relative path is unreadable in an undeployed workspace, use the local path in the main session report or the injected techniques and excerpts below)';
            return `${i === 0 ? 'Main' : 'Secondary'} genre pack: agent-references/genre-styles/${base} (confidence ${level})${sectionHint}${undeployedHint}`;
          }
        )
        .join('\n')
    : `${SLOT_MARK} Main session: read the story, fill the single "Genre pack" official slug in settings/genre-positioning.md, then rebuild the prompt`;

  let proseSliceText = null;
  let proseSliceSource = null;
  let benchGuardrailsText = null;
  let benchGuardrailsName = null;
  const bench = !noBenchmark ? findBenchmarkStyleFile(project) : null;
  if (primaryBench) {
    const bStyleRaw = bench && !primaryCrossGenre.cross ? readText(bench.file) : '';
    const guardrails = extractBenchmarkGuardrails(primaryBench.dir, bStyleRaw, outlineToneHint, { compact: true });
    if (guardrails) {
      benchGuardrailsText = guardrails;
      benchGuardrailsName = primaryBench.name;
    }
  }
  if (customStyle) {
    const ownSlices = extractProseSlices(readText(styleFile), chapter, 2, {
      allowUnheadedFence: !bench || primaryCrossGenre.cross,
    });
    if (ownSlices) {
      proseSliceText = ownSlices;
      proseSliceSource = `book style (${styleFile}) original excerpts`;
    }
  }
  if (!proseSliceText && bench && !primaryCrossGenre.cross) {
    const benchSlices = extractProseSlices(readText(bench.file), chapter, 2);
    if (benchSlices) {
      proseSliceText = benchSlices;
      proseSliceSource = `primary benchmark "${bench.name}" style excerpts (${bench.file})`;
    }
  } else if (bench && primaryCrossGenre.cross) {
    report.push(
      `Primary benchmark style isolation: primary benchmark "${bench.name}" (${primaryCrossGenre.reason}); skipped its style excerpts and dialogue templates, voice falls back to book style/primary genre pack`
    );
  }
  if (!proseSliceText && matchedCards.length) {
    const primaryCard = matchedCards[0][0];
    proseSliceText = extractProseSlices(readText(primaryCard), chapter, 2);
    if (proseSliceText) proseSliceSource = `genre pack "${path.basename(primaryCard, '.md')}" built-in excerpts`;
  }
  if (genreProseTech) {
    report.push(`Genre prose techniques: injected "${genreProseTechName}" 4. Prose Techniques (skipped sections 1-3 design)`);
  }
  if (proseSliceText) {
    report.push(`Voice anchor excerpts: injected (source: ${proseSliceSource}; always passed even on recall downgrade)`);
  } else {
    report.push('Voice anchor excerpts: no usable original excerpts found (supply 1-2 excerpts from this book, the chosen genre pack, or an authorized primary benchmark)');
  }
  if (benchGuardrailsText) {
    report.push(`Primary benchmark pitfalls: injected compact pacing anchors and pitfalls from "${benchGuardrailsName}"`);
  }

  const timelineAnchorRaw = recentTimelineAnchors(project);
  let timelineAnchor = null;
  if (timelineAnchorRaw && timelineAnchorRaw.error) {
    errors.push(`Tracking state error: ${timelineAnchorRaw.error}`);
    report.push(`Tracking state: error (${timelineAnchorRaw.error})`);
  } else if (timelineAnchorRaw) {
    timelineAnchor = timelineAnchorRaw;
    report.push(`Recent timeline anchors: injected ${timelineAnchor.count} (<= ${TIMELINE_ANCHOR_MAX_CHARS} chars; prevents relative-time day drift)`);
  }

  const entityState = !errors.length ? recallEntityStateContext(project, chapter, outlineText, unitBlock) : null;
  if (entityState) {
    const s = entityState.stats;
    const summaryParts = [
      s.characters ? `${s.characters} character(s) on stage${s.returning ? ` (${s.returning} long absent)` : ''}` : '',
      s.foreshadow ? `${s.foreshadow} related/due foreshadowing item(s)` : '',
      s.relations ? `${s.relations} relationship(s)` : '',
      s.settings ? `${s.settings} related setting(s)` : '',
    ].filter(Boolean);
    report.push(`Chapter cast and setting digest: auto-included ${summaryParts.join(', ')}`);
  }

  parts.push(
    `--- Chapter intent (one sentence) ---\n${SLOT_MARK}`,
    `--- Author request for this round ---\n${SLOT_MARK} Word range, must-happen, must-not-happen, stopping point, and chapter-ending requirement for this round; write "none" if none.`,
    slotRecall,
    ...(goldenBench
      ? [
          `--- Primary benchmark "${primaryBench.name}" golden three chapters reference (ch. ${goldenBench.chapter}; learn entry and hook mechanics only; never copy names or beats) ---\n${goldenBench.text}`,
        ]
      : []),
    `--- Genre packs for this chapter ---\n${genrePackLines}`,
    ...(genreProseTech
      ? [
          `--- Genre prose techniques (${genreProseTechName} · 4. Prose Techniques) ---\n${genreProseTech}`,
        ]
      : []),
    ...(proseSliceText
      ? [
          `--- Voice anchor excerpts (learn conversational flow, sentence length, line breaks, and dialogue momentum only; never copy names, lines, or beats) ---\n${proseSliceText}`,
        ]
      : []),
    ...(benchGuardrailsText
      ? [
          `--- Primary benchmark "${benchGuardrailsName}" pitfalls and craft notes (learn pacing and moves only; never copy proper names or beats) ---\n${benchGuardrailsText}`,
        ]
      : []),
    ...(timelineAnchor
      ? [
          `--- Recent timeline anchors (relative time such as "last night/yesterday" must align with this table and current story time) ---\n${timelineAnchor.text}`,
        ]
      : []),
    ...(entityState
      ? [
          `--- Character, foreshadowing, and setting reminders for this chapter (auto-selected from the outline; never reveal early) ---\n${entityState.text}`,
        ]
      : []),
    `--- Quick notes for this section ---\n${SLOT_MARK} Filtered from \`tracking/context.md\`: next chapter commitments, continuity risks, and volume-level prohibitions relevant here (on-stage character status and due foreshadowing are already injected above; add only omissions, do not pass down author-side unrevealed truth).`,
    `--- Characters involved ---\n${SLOT_MARK} List character cards still to read for this chapter (do not repeat those whose status and voice are above).`
  );

  if (matchedCards.length) {
    const named = matchedCards
      .map(([card, level], i) => `${i === 0 ? 'main' : 'secondary'} genre ${card} (confidence ${level})`)
      .join('; ');
    report.push(`Genre packs: loaded as registered by main session: ${named}`);
  } else {
    report.push('Genre packs: none selected or invalid slug; main session should select from the story and rebuild');
  }
  if (hasLegacyCard) {
    parts.push(
      `--- Legacy genre prose card (optional supplement) ---\nThis book has ${legacyCardPath}; use it as optional calibration; if it conflicts with this chapter’s genre pack, follow the author’s request this round and settings/style.md.`
    );
  }
  parts.push(
    `--- Required settings ---\n${SLOT_MARK} Copy the exact setting sentences used in this chapter (explicit outline references plus implied terms/procedures/number anchors); write "none" if none.`
  );

  const { decided, cut } = authorDecided(project);
  if (decided) {
    const note = cut
      ? `\n(Truncated after ${AUTHOR_DECIDED_WORDS} words; read the rest under "Author decisions" in ${path.join(project, 'settings', 'genre-positioning.md')} before drafting)`
      : '';
    parts.push(
      `--- Author decisions (book-level decisions, above author memory; if they conflict with the outline, the outline wins — say so in the delivery summary) ---\n${decided}${note}`
    );
    report.push(`Author decisions: injected${cut ? ' (truncated; writer must read full original)' : ''}`);
  } else {
    report.push('Author decisions: absent or empty in genre-positioning.md, not injected');
  }

  const { lines: memLines, missed, skipped, error: memoryError } = queryAuthorMemory(project);
  let memoryBlock;
  if (memoryError) {
    memoryBlock = `${SLOT_MARK} Prompt builder failed to query author memory (${memoryError}); run query prose_style + story_design per author-memory.md and fill; write "none" if none`;
    report.push(`Author memory: script query failed — ${memoryError}; main session must query manually; at chapter end report any missed items in the author’s own words`);
  } else {
    memoryBlock = memLines.length ? memLines.join('\n') : 'none';
    report.push(
      memLines.length || missed.length ? `Author memory: injected ${memLines.length} item(s)` : 'Author memory: no relevant active items'
    );
  }
  if (missed.length) {
    const shown = missed
      .slice(0, MISSED_SHOWN)
      .map(([itemId, summary]) => `"${summary || itemId}"`)
      .join('');
    const more = missed.length > MISSED_SHOWN ? ' and more' : '';
    report.push(
      `Author memory: ${missed.length} item(s) did not fit and were omitted this chapter (${missed.map(([i]) => i).join(', ')}); report to the author in these words at chapter end — ` +
        `you have ${missed.length} recorded writing habit(s) that did not make it into this chapter: ${shown}${more}; say "organize author memory" to merge similar ones or lower the priority of rarely used ones.`
    );
  }
  if (Object.keys(skipped).length && !memoryError) {
    const named = Object.entries(skipped)
      .map(([k, v]) => `${k === 'genre' ? 'genre' : 'workflow'}: ${v.join(', ')}`)
      .join('; ');
    memoryBlock += `\n${SLOT_MARK} Scoped author memory was not auto-queried (${named}); if relevant, run query with --genre/--workflow and fill`;
    report.push(`Author memory: scoped items not auto-queried (${named}); main session decides relevance`);
  }
  const paraRhythmRule = usesRelaxedParagraphs(project)
    ? '1. Keep interior thinking and natural spoken voice: relaxed chapters can have paragraphs up to ~60 words; avoid 100+ word walls; give action, dialogue, and reaction their own paragraphs; avoid semicolons; favor plain spoken idiom and immediate reactions over formal summary.\n'
    : '1. Keep interior thinking and natural spoken voice: most paragraphs 1–2 sentences, average 20–40 words, use single-sentence paragraphs, give action, dialogue, and reaction their own paragraphs, avoid back-to-back 60+ word walls and semicolons; favor plain spoken idiom and immediate reactions over formal summary.\n';
  parts.push(
    `--- Author preferences (recorded writing habits; low-priority tendencies, not a checklist) ---\n${memoryBlock}`,
    '--- Hard writing floor ---\n' +
      paraRhythmRule +
      '2. Short dialogue lines clash directly (3–6 quick turns without tags are fine; avoid 30+ word speeches), and avoid canned stage business like lifting a cup, tugging a cuff, not looking up, or half-beat pauses.\n' +
      '3. Keep only props and evidence that change the situation, plus 1–2 concrete numbers; cut decorative outfit or empty-scenery shots; antagonists should push back from self-interest instead of acting as cardboard obstacles.\n' +
      '4. Play key scenes in four beats (cue → first reaction → pressure/block → reveal and second reaction); light daily or transition chapters are exempt.\n' +
      '5. Before finishing, check cross-chapter continuity and hard errors: (a) timeline day arithmetic lines up (yesterday / two days ago / countdown do not collide); (b) props, accounts, and lines planted or withheld in the previous chapter connect without inventing unplanted old debts or objects; (c) limited POV, on-stage cast, and place/era/profession common sense agree; do not invent uncertain technical details.',
    'Check split: the writer handles structure, content coverage, and format self-check; the main session handles semantic de-slopping and final file scan, so the writer does not repeat a full de-slop pass.',
    'Follow your iron rules 1-8 and the invocation protocol for this run (outline boundaries, prose shape, three tiers of new additions, and three delivery attachments all follow your definitions).',
    `Follow the outline's word target; write the whole chapter in one pass directly to the final output path (temporary files only under ${chapterWorkDir(project, chapter)}, never /tmp); do not split per-beat quotas or self-count.`
  );

  if (errors.length) {
    return { prompt: null, errors };
  }
  return { prompt: `${parts.join('\n\n')}\n`, errors: [] };
}

const USAGE = 'Usage: node build_writer_prompt.js --project DIR --chapter N [--out [FILE]] [--allow-gap]\n';

function parseCliArgs(argv) {
  const args = { project: null, chapter: null, out: null, allowGap: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      return { help: true };
    } else if (token === '--allow-gap') {
      args.allowGap = true;
    } else if (token === '--project') {
      if (i + 1 >= argv.length) return { error: '--project requires a value' };
      args.project = argv[++i];
    } else if (token.startsWith('--project=')) {
      args.project = token.slice('--project='.length);
    } else if (token === '--chapter') {
      if (i + 1 >= argv.length) return { error: '--chapter requires an integer' };
      const raw = argv[++i];
      if (!/^-?\d+$/.test(raw)) return { error: `invalid --chapter: ${raw}` };
      args.chapter = Number(raw);
    } else if (token.startsWith('--chapter=')) {
      const raw = token.slice('--chapter='.length);
      if (!/^-?\d+$/.test(raw)) return { error: `invalid --chapter: ${raw}` };
      args.chapter = Number(raw);
    } else if (token === '--out') {
      if (i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        args.out = argv[++i];
      } else {
        args.out = '';
      }
    } else if (token.startsWith('--out=')) {
      args.out = token.slice('--out='.length);
    } else {
      return { error: `unrecognized argument: ${token}` };
    }
  }
  if (!args.project) return { error: 'missing required --project' };
  if (args.chapter === null) return { error: 'missing required --chapter' };
  return args;
}

function main(argv = process.argv.slice(2)) {
  const args = parseCliArgs(argv);
  if (args.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (args.error) {
    process.stderr.write(`error: ${args.error}\n`);
    return 2;
  }
  if (args.chapter < 1) {
    process.stderr.write('error: --chapter must be greater than 0\n');
    return 2;
  }
  let project = realOrResolve(args.project);
  if (!isDir(project)) {
    process.stderr.write(`Project directory does not exist: ${project}\n`);
    return 2;
  }
  try {
    project = resolveBookDir(project);
  } catch (err) {
    if (err instanceof WordcountError) {
      process.stderr.write(`${err.message}\n`);
      return 2;
    }
    throw err;
  }

  const report = [];
  const { prompt, errors } = build(project, args.chapter, report, { allowGap: args.allowGap });
  const genreWarning = prompt === null ? null : genreCardWarning(project);
  if (genreWarning) process.stderr.write(`${genreWarning}\n`);
  if (prompt === null) {
    process.stderr.write('Assembly stopped; fix the data and rerun (do not hand-assemble a fallback):\n');
    for (const item of errors) {
      process.stderr.write(`  - ${item}\n`);
    }
    return 2;
  }

  const outlineHit = findOutlineFile(path.join(project, 'outline'), args.chapter);
  const rawOutline = outlineHit ? readText(outlineHit.file) || '' : '';
  const slicedOutline = outlineHit && outlineHit.fromRangeFile ? extractChapterSlice(rawOutline, args.chapter) || '' : rawOutline;
  const title = outlineHit ? extractTitle(slicedOutline, args.chapter) : null;
  if (title) {
    const proseDir = path.join(project, 'manuscript');
    const ownChapterRe = new RegExp(`^chapter-0*${args.chapter}(?:-|\\.md$)`, 'i');
    const normalize = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const clashes = isDir(proseDir)
      ? fs
          .readdirSync(proseDir)
          .filter((n) => {
            if (!n.endsWith('.md') || ownChapterRe.test(n)) return false;
            const m = /^chapter-\d+(?:-.*)?\.md$/i.exec(n);
            return m && normalize(n.replace(/\.md$/, '').replace(/^chapter-\d+-?/, '')) === normalize(title);
          })
          .sort()
      : [];
    report.push(`Title precheck: "${title}"${clashes.length ? ` duplicates existing chapter(s) → ${clashes.join(', ')}` : ' has no duplicate'}`);
  }

  if (args.out !== null) {
    const out = args.out ? args.out : path.join(chapterWorkDir(project, args.chapter), 'writer_prompt.md');
    try {
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, prompt.replace(/\r\n/g, '\n'), 'utf8');
    } catch (err) {
      process.stderr.write(`Failed to archive: ${out} (${err.message})\n`);
      return 2;
    }
    report.push(`Archive: ${out}`);
  }

  process.stdout.write(prompt);
  process.stdout.write(`\n${'='.repeat(60)}\n`);
  process.stdout.write('Above is the prompt body (verbatim except empty slots; copy as-is). Below is the check report, not part of the prompt:\n\n');
  for (const item of report) {
    process.stdout.write(`- ${item}\n`);
  }
  const slotCount = prompt.split(SLOT_MARK).length - 1;
  process.stdout.write(`- Pending slots: ${slotCount} (search ${SLOT_MARK})\n`);
  process.stdout.write(`- Skeleton length: ${Array.from(prompt).length} characters\n`);
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  build,
  selectedGenreCards,
  genreCardWarning,
  isPrimaryBenchmarkCrossGenre,
  queryAuthorMemory,
  sliceGenrePack,
  extractGenreProseTechniques,
  findPrimaryBenchmarkDir,
  findSecondaryBenchmarkDirs,
  benchmarkRegistry,
  extractMarkdownSection,
  parseMarkdownTables,
  cleanBulletLines,
  trimCap,
  scoreOverlap,
  extractBenchmarkSceneProgression,
  extractBenchmarkPlotRecall,
  extractBenchmarkStyleMetrics,
  extractBenchmarkEmotionAlternation,
  extractBenchmarkGoldenQuotes,
  extractBenchmarkGuardrails,
  extractSecondaryBenchmarkHints,
  extractGoldenChapterBenchmark,
  extractProseSlices,
  findBenchmarkStyleFile,
  recallEntityStateContext,
  readText,
  isFile,
  isDir,
  main,
};
