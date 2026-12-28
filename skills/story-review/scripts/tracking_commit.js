#!/usr/bin/env node
'use strict';
/**
 * Maintain one structured story state and its deterministic Markdown views.
 *
 * The language model supplies compact semantic JSON. This tool validates and
 * merges that input in memory, renders every derived view, then atomically writes
 * `_tracking-state.json` last as the single commit point. Per-project locking
 * serializes concurrent writers before revision and wordcount checks.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { performance } = require('node:perf_hooks');

const wordcountCore = require('./wordcount_core.js');

const INPUT_SCHEMA_VERSION = 1;
const TRACKING_SCHEMA_VERSION = 4;
const VIEW_HARD_CAP_BYTES = 65536;
const DELTA_TARGET_BYTES = 2048;
const DELTA_MAX_BYTES = 3584;
const CONTEXT_TARGET_BYTES = 8192;
const CONTEXT_MAX_BYTES = 12288;
const SNAPSHOT_TARGET_BYTES = 16384;
const SNAPSHOT_MAX_BYTES = VIEW_HARD_CAP_BYTES;
const SNAPSHOT_ITEM_MAX_BYTES = 600;
const DRAFT_INLINE_SNAPSHOTS_MAX_BYTES = 16384;
const ACTIVE_CHARACTER_MAX = 20;

const CONTEXT_HEADINGS = [
  '## Current Position',
  '## Long-term Constraints',
  '## Core Character Status',
  '## Active Foreshadowing',
  '## Last Three Chapters',
  '## Next Chapter Commitments',
  '## Continuity Risks',
];
const FORESHADOW_STATUSES = ['planted', 'paid_off', 'expired', 'abandoned'];
const FORESHADOW_IMPORTANCE = ['high', 'medium', 'low'];
const REVEAL_STATUSES = ['hidden', 'partial', 'revealed'];

const ACTION_ALIASES = {
  add: 'upsert', new: 'upsert', create: 'upsert', update: 'upsert', plant: 'upsert',
  advance: 'upsert', resolve: 'upsert', insert: 'upsert',
  remove: 'delete',
};
const FORESHADOW_ACTION_STATUS = {
  resolve: 'paid_off',
  advance: 'planted',
};
const FORESHADOW_KEY_ALIASES = {
  planned_chapter: 'planned_resolution_chapter',
  planned_payoff_chapter: 'planned_resolution_chapter',
  payoff_chapter: 'planned_resolution_chapter',
  resolution_chapter: 'planned_resolution_chapter',
  resolve_chapter: 'planned_resolution_chapter',
  plant_chapter: 'planted_chapter',
  planted: 'planted_chapter',
  description: 'summary',
  content: 'summary',
};
const TIMELINE_KEY_ALIASES = {
  time: 'story_time',
  fact: 'objective_fact',
  reveal: 'reveal_status',
};
const INVALID_FILE_CHARS = /[<>:"/\\|?*\x00-\x1f]/;
const FORESHADOW_ID = /^F\d{3,}$/;
const SNAPSHOT_TEXT_FIELDS = ['identity', 'location', 'goal', 'state'];
const SNAPSHOT_LIST_FIELDS = ['abilities_resources', 'relationships', 'knowledge', 'open_threads'];
const EVENT_ID = /^E\d{3,}$/;
const WINDOWS_RESERVED_NAMES = new Set([
  'CON', 'PRN', 'AUX', 'NUL',
  'COM1', 'COM2', 'COM3', 'COM4', 'COM5', 'COM6', 'COM7', 'COM8', 'COM9',
  'LPT1', 'LPT2', 'LPT3', 'LPT4', 'LPT5', 'LPT6', 'LPT7', 'LPT8', 'LPT9',
]);
const RETIRED_TRACKING_PATHS = [
  '_tracking-meta.json',
  'stage-summary.md',
  'character-status.md',
  'timeline.md',
  'summaries',
  'timeline/events.json',
];
const RETIRED_ARCHIVE_DIR = '_legacy-tracking-archive';

const RECOUNT_HINT =
  'For revisions use story-long-write\'s storyctl.js chapter commit (or chapter accept-current-length)' +
  ' to submit the same transaction; it recounts and cleans up the chapter work directory';

const DRAFT_LIMITS = {
  'delta.result': 160,
  'character_changes[].change': 120,
  'foreshadow_changes[].summary': 120,
  'timeline_events[].objective_fact / reader_knowledge': 160,
  'context.position.story_time / scene': 80,
  'character_snapshots.*.identity / location': 80,
  'character_snapshots.*.goal / state': 100,
  'character_snapshots.*.list item': 200,
  character_snapshot_file: 21500,
  chapter_record_target: 682,
  chapter_record_total: 1194,
};

const RECORD_SECTIONS = {
  'Character changes': 'character_changes',
  'Foreshadowing changes': 'foreshadow_changes',
  'Timeline & reveals': 'timeline_events',
  'Continuity constraints': 'constraints',
  'Chapter retirement log': 'retired',
};

const _SLEEP_ARR = new Int32Array(new SharedArrayBuffer(4));
function sleepMs(ms) {
  Atomics.wait(_SLEEP_ARR, 0, 0, ms);
}

class TrackingError extends Error {
  constructor(message) {
    super(message);
    this.name = 'TrackingError';
  }
}

function requireCondition(condition, message) {
  if (!condition) {
    throw new TrackingError(message);
  }
}

function wordcountValue(fn, ...args) {
  try {
    return fn(...args);
  } catch (err) {
    if (err instanceof wordcountCore.WordcountError) {
      throw new TrackingError(err.message);
    }
    throw err;
  }
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asMapping(value, label) {
  requireCondition(isPlainObject(value), `${label} must be a JSON object`);
  return value;
}

function asList(value, label) {
  requireCondition(Array.isArray(value), `${label} must be a JSON array`);
  return value;
}

function asInt(value, label, { minimum = 0 } = {}) {
  requireCondition(Number.isInteger(value), `${label} must be an integer`);
  requireCondition(value >= minimum, `${label} must be >= ${minimum}`);
  return value;
}

function asChapter(value, label, { minimum = 1 } = {}) {
  let candidate = value;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (/^[0-9]+$/.test(trimmed)) {
      candidate = Number(trimmed);
    }
  }
  return asInt(candidate, label, { minimum });
}

function withAliases(row, aliases) {
  const out = { ...row };
  for (const [alias, canonical] of Object.entries(aliases)) {
    if (Object.prototype.hasOwnProperty.call(out, alias) && !Object.prototype.hasOwnProperty.call(out, canonical)) {
      out[canonical] = out[alias];
      delete out[alias];
    }
  }
  return out;
}

function byteSize(text) {
  return Buffer.byteLength(text, 'utf8');
}

function charLen(text) {
  return Array.from(text).length;
}

let _softWarnings = null;

function addSoftWarning(message) {
  if (_softWarnings !== null && !_softWarnings.includes(message)) {
    _softWarnings.push(message);
  }
}

function lengthHint(label, text, maxBytes) {
  const size = byteSize(text);
  const chars = charLen(text);
  const allowed = Math.max(1, Math.floor((maxBytes * chars) / size));
  return `${label} exceeds ${maxBytes} bytes (currently ${chars} chars; suggested cap about ${allowed} chars; this commit is not blocked)`;
}

function cleanText(value, label, { allowEmpty = false, maxBytes = 768, hardMaxBytes = null } = {}) {
  requireCondition(typeof value === 'string', `${label} must be a string`);
  const cleaned = value.replace(/\|/g, '\\|').trim().replace(/\s+/g, ' ');
  requireCondition(allowEmpty || Boolean(cleaned), `${label} must not be empty`);
  if (hardMaxBytes !== null) {
    requireCondition(byteSize(cleaned) <= hardMaxBytes, `${label} exceeds hard cap of ${hardMaxBytes} bytes`);
  }
  if (maxBytes !== null && byteSize(cleaned) > maxBytes) {
    addSoftWarning(lengthHint(label, cleaned, maxBytes));
  }
  return cleaned;
}

function normalizeAction(value, label, { allowDelete }) {
  let action = cleanText(value, label, { maxBytes: 24 });
  const lowered = action.toLowerCase();
  action = ACTION_ALIASES[lowered] || lowered;
  const allowed = allowDelete ? ['upsert', 'delete'] : ['upsert'];
  requireCondition(allowed.includes(action), `${label} is invalid: use ${allowed.join(' or ')}`);
  return action;
}

function requireKnownKeys(mapping, allowed, label) {
  const unknown = Object.keys(mapping).filter((k) => !allowed.has(k)).sort();
  requireCondition(
    unknown.length === 0,
    `${label} contains unsupported fields: ${unknown.join(', ')} (accepted: ${[...allowed].sort().join(', ')})`
  );
}

function cleanStringList(value, label, { maximum = null, itemMaxBytes = 384 } = {}) {
  const values = asList(value, label);
  if (maximum !== null && values.length > maximum) {
    addSoftWarning(`${label} has ${values.length} items (suggested max ${maximum}; this commit is not blocked)`);
  }
  return values.map((item, index) => cleanText(item, `${label}[${index}]`, { maxBytes: itemMaxBytes }));
}

function safeFileComponent(value, label) {
  const name = cleanText(value, label, { maxBytes: 180, hardMaxBytes: 180 }).normalize('NFC');
  requireCondition(!INVALID_FILE_CHARS.test(name), `${label} contains an invalid filename character`);
  requireCondition(name !== '.' && name !== '..' && !name.endsWith('.') && !name.endsWith(' '), `${label} is not a safe filename`);
  const stem = name.split('.')[0].toUpperCase();
  requireCondition(!WINDOWS_RESERVED_NAMES.has(stem), `${label} is reserved on Windows`);
  return name;
}

function portableNameKey(name) {
  return name.normalize('NFC').toLowerCase();
}

function emit(text, { error = false } = {}) {
  const stream = error ? process.stderr : process.stdout;
  stream.write(`${text}\n`);
}

function sortKeysDeep(value) {
  if (Array.isArray(value)) {
    return value.map(sortKeysDeep);
  }
  if (isPlainObject(value)) {
    const out = {};
    for (const key of Object.keys(value).sort()) {
      out[key] = sortKeysDeep(value[key]);
    }
    return out;
  }
  return value;
}

function deepClone(value) {
  return JSON.parse(JSON.stringify(value));
}

function readJson(filePath) {
  try {
    const raw = fs.readFileSync(filePath);
    const text = new TextDecoder('utf-8', { fatal: true }).decode(raw);
    return JSON.parse(text);
  } catch (err) {
    throw new TrackingError(`unable to read JSON ${filePath}: ${err.message}`);
  }
}

function jsonPayload(document) {
  return `${JSON.stringify(sortKeysDeep(document), null, 2)}\n`;
}

function exists(filePath) {
  try {
    fs.statSync(filePath);
    return true;
  } catch {
    return false;
  }
}

function isDir(filePath) {
  try {
    return fs.statSync(filePath).isDirectory();
  } catch {
    return false;
  }
}

function atomicWriteText(filePath, payload) {
  const dir = path.dirname(filePath);
  fs.mkdirSync(dir, { recursive: true });
  let mode = 0o644;
  try {
    mode = fs.statSync(filePath).mode & 0o777;
  } catch {
    mode = 0o644;
  }
  const base = path.basename(filePath);
  let tmpPath = null;
  let fd = null;
  for (let attempt = 0; attempt < 32; attempt += 1) {
    const suffix = crypto.randomBytes(6).toString('hex');
    const candidate = path.join(dir, `.${base}.${suffix}.tmp`);
    try {
      fd = fs.openSync(candidate, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o600);
      tmpPath = candidate;
      break;
    } catch (err) {
      if (err && err.code === 'EEXIST') continue;
      throw err;
    }
  }
  if (fd === null || tmpPath === null) {
    throw new TrackingError(`unable to create temporary file for ${filePath}`);
  }
  try {
    const normalized = payload.replace(/\r\n/g, '\n');
    fs.writeSync(fd, Buffer.from(normalized, 'utf8'));
    fs.fsyncSync(fd);
    fs.closeSync(fd);
    fd = null;
    try {
      fs.chmodSync(tmpPath, mode);
    } catch {
      // ignore on Windows
    }
    fs.renameSync(tmpPath, filePath);
    tmpPath = null;
  } finally {
    if (fd !== null) {
      try {
        fs.closeSync(fd);
      } catch {
        // ignore
      }
    }
    if (tmpPath !== null) {
      try {
        fs.rmSync(tmpPath, { force: true });
      } catch {
        // ignore
      }
    }
  }
}

const _hooks = { atomicWriteText };

function writeIfChanged(filePath, payload) {
  try {
    if (fs.readFileSync(filePath, 'utf8') === payload) {
      return;
    }
  } catch (err) {
    if (!err || err.code !== 'ENOENT') throw err;
  }
  _hooks.atomicWriteText(filePath, payload);
}

function trackingRoot(project) {
  return path.join(path.resolve(String(project)), 'tracking');
}

function statePath(project) {
  return path.join(trackingRoot(project), '_tracking-state.json');
}

function withProjectWriteLock(project, fn, { timeoutSeconds = 10.0 } = {}) {
  const tracking = trackingRoot(project);
  fs.mkdirSync(tracking, { recursive: true });
  const lockPath = path.join(tracking, '.tracking-commit.lock');
  const deadline = performance.now() + timeoutSeconds * 1000;
  let fd = null;
  while (fd === null) {
    try {
      fd = fs.openSync(lockPath, fs.constants.O_CREAT | fs.constants.O_EXCL | fs.constants.O_WRONLY, 0o644);
    } catch (err) {
      if (err && err.code === 'EEXIST') {
        if (performance.now() >= deadline) {
          throw new TrackingError(
            'tracking commit lock is busy or stale; retry, or remove tracking/.tracking-commit.lock after confirming no commit is running'
          );
        }
        sleepMs(50);
        continue;
      }
      throw err;
    }
  }
  try {
    fs.writeSync(fd, Buffer.from(`pid=${process.pid}\n`, 'ascii'));
    fs.fsyncSync(fd);
    return fn();
  } finally {
    try {
      fs.closeSync(fd);
    } catch {
      // ignore
    }
    try {
      fs.unlinkSync(lockPath);
    } catch (err) {
      if (!err || err.code !== 'ENOENT') {
        // ignore
      }
    }
  }
}

function padChapter(chapter) {
  const s = String(chapter);
  return s.padStart(Math.max(3, s.length), '0');
}

function deltaPath(tracking, chapter) {
  return path.join(tracking, 'chapter-records', `chapter-${padChapter(chapter)}.md`);
}

function chapterWorkDir(project, chapter) {
  return path.join(String(project), '.story', 'work', `chapter-${padChapter(chapter)}`);
}

function findRetiredTrackingPaths(tracking) {
  const found = RETIRED_TRACKING_PATHS.filter((rel) => exists(path.join(tracking, rel)));
  if (isDir(tracking)) {
    const baselines = fs
      .readdirSync(tracking)
      .filter((name) => /^baseline-through-chapter-.*\.md$/.test(name))
      .sort();
    found.push(...baselines);
  }
  return found;
}

function requireNoRetiredTrackingPaths(tracking) {
  const found = findRetiredTrackingPaths(tracking);
  requireCondition(found.length === 0, `retired tracking files are not supported: ${found.join(', ')}`);
}

const MANAGED_EMPTY_SUBDIRS = new Set(['chapter-records', 'character-status', 'timeline']);

function findPreexistingTrackingEntries(tracking) {
  if (!isDir(tracking)) return [];
  return fs
    .readdirSync(tracking)
    .filter((name) => {
      if (name === RETIRED_ARCHIVE_DIR || name === '.tracking-commit.lock' || name.endsWith('.lock')) {
        return false;
      }
      if (MANAGED_EMPTY_SUBDIRS.has(name)) {
        const full = path.join(tracking, name);
        if (isDir(full) && fs.readdirSync(full).length === 0) {
          return false;
        }
      }
      return true;
    })
    .sort();
}

function archiveRetiredTrackingPaths(tracking) {
  const preexisting = findPreexistingTrackingEntries(tracking);
  if (!preexisting.length) return [];
  const archive = path.join(tracking, RETIRED_ARCHIVE_DIR);
  for (const relative of preexisting) {
    requireCondition(
      !exists(path.join(archive, relative)),
      `tracking/${RETIRED_ARCHIVE_DIR}/${relative} already exists; move it away before initializing`
    );
  }
  for (const relative of preexisting) {
    const target = path.join(archive, relative);
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.renameSync(path.join(tracking, relative), target);
  }
  return preexisting;
}

function bothBlank(position) {
  return ['story_time', 'scene'].every(
    (key) => typeof position[key] === 'string' && position[key].trim() === ''
  );
}

function validatePosition(value, label = 'context.position') {
  const position = asMapping(value, label);
  requireKnownKeys(position, new Set(['volume', 'volume_start_chapter', 'story_time', 'scene']), label);
  requireCondition(
    !bothBlank(position),
    `${label}.story_time and ${label}.scene must not be empty: fill where this chapter ends`
  );
  return {
    volume: safeFileComponent(position.volume, `${label}.volume`),
    volume_start_chapter: asInt(position.volume_start_chapter, `${label}.volume_start_chapter`, { minimum: 1 }),
    story_time: cleanText(position.story_time, `${label}.story_time`, { maxBytes: 240 }),
    scene: cleanText(position.scene, `${label}.scene`, { maxBytes: 240 }),
  };
}

function joinedText(value) {
  if (Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string')) {
    return value.join('; ');
  }
  return value;
}

function asTextList(value) {
  return typeof value === 'string' && value.trim() ? [value] : value;
}

function normalizeSnapshot(value, label) {
  const raw = asMapping(value, label);
  const snapshot = {};
  for (const [key, item] of Object.entries(raw)) {
    if (SNAPSHOT_TEXT_FIELDS.includes(key)) {
      snapshot[key] = joinedText(item);
    } else if (SNAPSHOT_LIST_FIELDS.includes(key)) {
      snapshot[key] = asTextList(item);
    } else {
      snapshot[key] = item;
    }
  }
  requireKnownKeys(
    snapshot,
    new Set(['identity', 'location', 'goal', 'state', 'abilities_resources', 'relationships', 'knowledge', 'open_threads']),
    label
  );
  return {
    identity: cleanText(snapshot.identity, `${label}.identity`, { maxBytes: 240 }),
    location: cleanText(snapshot.location, `${label}.location`, { maxBytes: 240 }),
    goal: cleanText(snapshot.goal, `${label}.goal`, { maxBytes: 300 }),
    state: cleanText(snapshot.state, `${label}.state`, { maxBytes: 300 }),
    abilities_resources: cleanStringList(snapshot.abilities_resources ?? [], `${label}.abilities_resources`, {
      itemMaxBytes: SNAPSHOT_ITEM_MAX_BYTES,
    }),
    relationships: cleanStringList(snapshot.relationships ?? [], `${label}.relationships`, {
      itemMaxBytes: SNAPSHOT_ITEM_MAX_BYTES,
    }),
    knowledge: cleanStringList(snapshot.knowledge ?? [], `${label}.knowledge`, {
      itemMaxBytes: SNAPSHOT_ITEM_MAX_BYTES,
    }),
    open_threads: cleanStringList(snapshot.open_threads ?? [], `${label}.open_threads`, {
      itemMaxBytes: SNAPSHOT_ITEM_MAX_BYTES,
    }),
  };
}

function normalizeSnapshots(value, label = 'character_snapshots') {
  const snapshots = asMapping(value, label);
  const normalized = {};
  const portableNames = new Set();
  for (const [rawName, rawSnapshot] of Object.entries(snapshots)) {
    const name = safeFileComponent(rawName, `${label} character name`);
    const key = portableNameKey(name);
    requireCondition(!portableNames.has(key), `${label} contains a cross-platform duplicate character ${name}`);
    portableNames.add(key);
    normalized[name] = normalizeSnapshot(rawSnapshot, `${label}.${name}`);
  }
  return normalized;
}

function renderSnapshot(name, snapshot, throughChapter, revision) {
  const section = (title, values) => [
    `## ${title}`,
    ...(values.length ? values : ['None']).map((item) => `- ${item}`),
    '',
  ];
  const lines = [
    `# ${name} | Current Status`,
    '',
    `- Revision: ${revision}`,
    `- Through chapter: ${throughChapter}`,
    `- Identity: ${snapshot.identity}`,
    `- Location: ${snapshot.location}`,
    `- Current goal: ${snapshot.goal}`,
    `- Physical/mental state: ${snapshot.state}`,
    '',
    ...section('Abilities & resources', snapshot.abilities_resources),
    ...section('Key relationships', snapshot.relationships),
    ...section('Known information', snapshot.knowledge),
    ...section('Open threads', snapshot.open_threads),
  ];
  const payload = `${lines.join('\n').replace(/\s+$/, '')}\n`;
  const size = byteSize(payload);
  if (size > SNAPSHOT_MAX_BYTES) {
    const chars = charLen(payload);
    const allowed = Math.max(1, Math.floor((SNAPSHOT_MAX_BYTES * chars) / size));
    const counts = [
      ['Abilities & resources', snapshot.abilities_resources],
      ['Key relationships', snapshot.relationships],
      ['Known information', snapshot.knowledge],
      ['Open threads', snapshot.open_threads],
    ]
      .map(([title, values]) => `${title} ${values.length} items`)
      .join(', ');
    throw new TrackingError(
      `character snapshot ${name} (${size} bytes) exceeds hard cap of ${SNAPSHOT_MAX_BYTES} bytes` +
        ` (currently ${chars} chars, cap about ${allowed} chars; trim at least ${chars - allowed} chars; current: ${counts}.` +
        ' Chapter history stays in chapter-records/; the snapshot keeps only state and items still valid through the current chapter)'
    );
  }
  return payload;
}

function normalizeForeshadowChange(value, label, { allowDelete, throughChapter }) {
  const row = withAliases(asMapping(value, label), FORESHADOW_KEY_ALIASES);
  requireKnownKeys(
    row,
    new Set(['action', 'id', 'summary', 'planted_chapter', 'planned_resolution_chapter', 'status', 'importance']),
    label
  );
  const rawAction = row.action !== undefined ? row.action : 'upsert';
  const action = normalizeAction(rawAction, `${label}.action`, { allowDelete });
  const identifier = cleanText(row.id, `${label}.id`, { maxBytes: 24 });
  requireCondition(FORESHADOW_ID.test(identifier), `${label}.id must look like F001`);
  if (action === 'delete') {
    return { action, id: identifier };
  }
  const impliedKey = String(rawAction).trim().replace(/\s+/g, ' ').toLowerCase();
  const implied = FORESHADOW_ACTION_STATUS[impliedKey];
  if (implied !== undefined) {
    if (row.status === undefined || row.status === null || row.status === '') {
      row.status = implied;
    }
    const right = implied === 'paid_off' ? 'when paying it off write status=paid_off' : 'when merely advancing without payoff write status=planted';
    requireCondition(
      row.status === implied,
      `${label}.action=${rawAction} contradicts status=${row.status}: ${right}; ` +
        'if that is not what you meant, change action to upsert and write the actual status'
    );
  }
  const plantedChapter = asChapter(row.planted_chapter, `${label}.planted_chapter`);
  requireCondition(plantedChapter <= throughChapter, `${label}.planted_chapter cannot be in the future`);
  const plannedRaw = row.planned_resolution_chapter;
  const plannedChapter =
    plannedRaw === undefined || plannedRaw === null || plannedRaw === ''
      ? null
      : asChapter(plannedRaw, `${label}.planned_resolution_chapter`);
  requireCondition(
    plannedChapter === null || plannedChapter >= plantedChapter,
    `${label}.planned_resolution_chapter cannot precede planted_chapter`
  );
  const status = cleanText(row.status, `${label}.status`, { maxBytes: 24 });
  const importance = cleanText(row.importance, `${label}.importance`, { maxBytes: 12 });
  requireCondition(
    FORESHADOW_STATUSES.includes(status),
    `${label}.status must be one of (${FORESHADOW_STATUSES.map((s) => `'${s}'`).join(', ')})`
  );
  requireCondition(
    FORESHADOW_IMPORTANCE.includes(importance),
    `${label}.importance must be one of (${FORESHADOW_IMPORTANCE.map((s) => `'${s}'`).join(', ')})`
  );
  return {
    action,
    id: identifier,
    summary: cleanText(row.summary, `${label}.summary`, { maxBytes: 360 }),
    planted_chapter: plantedChapter,
    planned_resolution_chapter: plannedChapter,
    status,
    importance,
  };
}

function normalizeForeshadowState(value, lastChapter) {
  const rows = asMapping(value, 'tracking state.foreshadow');
  const normalized = {};
  for (const [rawId, rawRow] of Object.entries(rows)) {
    const identifier = cleanText(rawId, 'tracking state.foreshadow ID', { maxBytes: 24 });
    const row = asMapping(rawRow, `tracking state.foreshadow.${identifier}`);
    requireKnownKeys(
      row,
      new Set(['id', 'summary', 'planted_chapter', 'planned_resolution_chapter', 'status', 'importance', 'updated_chapter']),
      `tracking state.foreshadow.${identifier}`
    );
    requireCondition(row.id === identifier, `tracking state.foreshadow.${identifier}.id does not match its key`);
    const payload = { action: 'upsert' };
    for (const [k, v] of Object.entries(row)) {
      if (k !== 'updated_chapter') payload[k] = v;
    }
    const change = normalizeForeshadowChange(payload, `tracking state.foreshadow.${identifier}`, {
      allowDelete: false,
      throughChapter: lastChapter,
    });
    delete change.action;
    const updated = asInt(row.updated_chapter, `tracking state.foreshadow.${identifier}.updated_chapter`, { minimum: 1 });
    requireCondition(updated <= lastChapter, `foreshadow ${identifier} updates after current chapter`);
    change.updated_chapter = updated;
    normalized[identifier] = change;
  }
  return normalized;
}

function renderForeshadow(rows, revision) {
  const lines = [
    '# Current Foreshadowing Status',
    '',
    `> Revision: ${revision}. Each ID keeps one current row; see \`chapter-records/\` for history.`,
    '',
    '| ID | Content | Planted | Planned payoff | Status | Importance | Last changed |',
    '|---|---|---:|---:|---|---|---:|',
  ];
  for (const identifier of Object.keys(rows).sort()) {
    const row = rows[identifier];
    const planned = row.planned_resolution_chapter ? `Chapter ${row.planned_resolution_chapter}` : '-';
    lines.push(
      `| ${identifier} | ${row.summary} | Chapter ${row.planted_chapter} | ${planned} | ` +
        `${row.status} | ${row.importance} | Chapter ${row.updated_chapter} |`
    );
  }
  const payload = `${lines.join('\n')}\n`;
  const size = byteSize(payload);
  requireCondition(
    size <= VIEW_HARD_CAP_BYTES,
    `foreshadow view (${size} bytes) exceeds hard cap of ${VIEW_HARD_CAP_BYTES} bytes`
  );
  return payload;
}

function normalizeTimelineChange(value, label, { allowDelete, throughChapter }) {
  const event = withAliases(asMapping(value, label), TIMELINE_KEY_ALIASES);
  requireKnownKeys(
    event,
    new Set(['action', 'id', 'story_time', 'objective_fact', 'reader_knowledge', 'reveal_status', 'reveal_chapter', 'characters']),
    label
  );
  const action = normalizeAction(event.action !== undefined ? event.action : 'upsert', `${label}.action`, { allowDelete });
  const identifier = cleanText(event.id, `${label}.id`, { maxBytes: 24 });
  requireCondition(EVENT_ID.test(identifier), `${label}.id must look like E001`);
  if (action === 'delete') {
    return { action, id: identifier };
  }
  const revealStatus = cleanText(event.reveal_status, `${label}.reveal_status`, { maxBytes: 24 });
  requireCondition(
    REVEAL_STATUSES.includes(revealStatus),
    `${label}.reveal_status must be one of (${REVEAL_STATUSES.map((s) => `'${s}'`).join(', ')})`
  );
  const revealRaw = event.reveal_chapter;
  const revealChapter =
    revealRaw === undefined || revealRaw === null || revealRaw === ''
      ? null
      : asChapter(revealRaw, `${label}.reveal_chapter`);
  if (revealStatus === 'hidden') {
    requireCondition(
      revealChapter === null,
      `${label} must not put a future reveal chapter in established timeline facts`
    );
  } else {
    requireCondition(revealChapter !== null, `${label}.reveal_chapter is required once revealed`);
    requireCondition(revealChapter <= throughChapter, `${label}.reveal_chapter cannot be in the future`);
  }
  return {
    action,
    id: identifier,
    story_time: cleanText(event.story_time, `${label}.story_time`, { maxBytes: 240 }),
    objective_fact: cleanText(event.objective_fact, `${label}.objective_fact`, { maxBytes: 480 }),
    reader_knowledge: cleanText(event.reader_knowledge, `${label}.reader_knowledge`, { maxBytes: 480 }),
    reveal_status: revealStatus,
    reveal_chapter: revealChapter,
    characters: cleanStringList(event.characters ?? [], `${label}.characters`, { maximum: 12, itemMaxBytes: 120 }),
  };
}

function normalizeTimelineState(value, lastChapter) {
  const events = asMapping(value, 'tracking state.timeline');
  const normalized = {};
  for (const [rawId, rawEvent] of Object.entries(events)) {
    const identifier = cleanText(rawId, 'tracking state.timeline ID', { maxBytes: 24 });
    const event = asMapping(rawEvent, `tracking state.timeline.${identifier}`);
    requireKnownKeys(
      event,
      new Set([
        'id', 'story_time', 'objective_fact', 'reader_knowledge', 'reveal_status', 'reveal_chapter',
        'characters', 'first_recorded_chapter', 'updated_chapter',
      ]),
      `tracking state.timeline.${identifier}`
    );
    requireCondition(event.id === identifier, `tracking state.timeline.${identifier}.id does not match its key`);
    const payload = { action: 'upsert' };
    for (const [k, v] of Object.entries(event)) {
      if (k !== 'first_recorded_chapter' && k !== 'updated_chapter') payload[k] = v;
    }
    const change = normalizeTimelineChange(payload, `tracking state.timeline.${identifier}`, {
      allowDelete: false,
      throughChapter: lastChapter,
    });
    delete change.action;
    const first = asInt(event.first_recorded_chapter, `tracking state.timeline.${identifier}.first_recorded_chapter`, { minimum: 1 });
    const updated = asInt(event.updated_chapter, `tracking state.timeline.${identifier}.updated_chapter`, { minimum: 1 });
    requireCondition(first <= lastChapter, `timeline event ${identifier} starts after current chapter`);
    requireCondition(updated <= lastChapter, `timeline event ${identifier} updates after current chapter`);
    change.first_recorded_chapter = first;
    change.updated_chapter = updated;
    normalized[identifier] = change;
  }
  return normalized;
}

function renderTimelineViews(events, revision) {
  const authorLines = [
    '# Author Truth Timeline',
    '',
    `> Revision: ${revision}. Authoritative comparison of objective facts and reader knowledge; future reveal plans stay in the outline.`,
    '',
    '| ID | First recorded | Story time | Objective fact | Reader\'s current knowledge | Reveal status | Actual reveal |',
    '|---|---:|---|---|---|---|---:|',
  ];
  const readerLines = [
    '# Reader Known Timeline',
    '',
    `> Revision: ${revision}. Shows only what the reader knows or believes through the current chapter, without leaking author-side objective truth.`,
    '',
    '| ID | Reader\'s current knowledge | Known through |',
    '|---|---|---:|',
  ];
  for (const identifier of Object.keys(events).sort()) {
    const event = events[identifier];
    const reveal = event.reveal_chapter ? `Chapter ${event.reveal_chapter}` : '-';
    const characters = (event.characters || []).join(', ');
    const objective = event.objective_fact + (characters ? ` (involving: ${characters})` : '');
    authorLines.push(
      `| ${identifier} | Chapter ${event.first_recorded_chapter} | ${event.story_time} | ${objective} | ` +
        `${event.reader_knowledge} | ${event.reveal_status} | ${reveal} |`
    );
    readerLines.push(`| ${identifier} | ${event.reader_knowledge} | Chapter ${event.updated_chapter} |`);
  }
  const author = `${authorLines.join('\n')}\n`;
  const reader = `${readerLines.join('\n')}\n`;
  requireCondition(
    byteSize(author) <= VIEW_HARD_CAP_BYTES,
    `author timeline view (${byteSize(author)} bytes) exceeds hard cap of ${VIEW_HARD_CAP_BYTES} bytes`
  );
  requireCondition(
    byteSize(reader) <= VIEW_HARD_CAP_BYTES,
    `reader timeline view (${byteSize(reader)} bytes) exceeds hard cap of ${VIEW_HARD_CAP_BYTES} bytes`
  );
  return { author, reader };
}

function validateContextInput(value, { includeInitialFields }) {
  const context = asMapping(value, 'context');
  const allowed = new Set(['position', 'long_term_constraints', 'active_character_names', 'continuity_risks']);
  if (includeInitialFields) {
    allowed.add('recent_chapters');
    allowed.add('next_chapter_commitments');
  }
  requireKnownKeys(context, allowed, 'context');
  const activeNames = asList(context.active_character_names ?? [], 'context.active_character_names').map(
    (name, idx) => safeFileComponent(name, `context.active_character_names[${idx}]`)
  );
  const normalized = {
    position: validatePosition(context.position),
    long_term_constraints: cleanStringList(context.long_term_constraints ?? [], 'context.long_term_constraints', {
      maximum: 6,
    }),
    active_character_names: activeNames,
    continuity_risks: cleanStringList(context.continuity_risks ?? [], 'context.continuity_risks', { maximum: 5 }),
  };
  if (normalized.active_character_names.length > ACTIVE_CHARACTER_MAX) {
    addSoftWarning(
      `context.active_character_names has ${normalized.active_character_names.length} names` +
        ` (suggested max ${ACTIVE_CHARACTER_MAX} characters; this commit is not blocked)`
    );
  }
  const keySet = new Set(normalized.active_character_names.map(portableNameKey));
  requireCondition(
    keySet.size === normalized.active_character_names.length,
    'context.active_character_names contains cross-platform duplicates'
  );
  if (includeInitialFields) {
    const recent = asList(context.recent_chapters ?? [], 'context.recent_chapters').map((rawItem, idx) => {
      const item = asMapping(rawItem, `context.recent_chapters[${idx}]`);
      requireKnownKeys(item, new Set(['chapter', 'summary']), `context.recent_chapters[${idx}]`);
      return {
        chapter: asInt(item.chapter, `context.recent_chapters[${idx}].chapter`, { minimum: 1 }),
        summary: cleanText(item.summary, `context.recent_chapters[${idx}].summary`, { maxBytes: 360 }),
      };
    });
    if (recent.length > 3) {
      addSoftWarning(`context.recent_chapters has ${recent.length} items (suggested max 3; this commit is not blocked)`);
    }
    normalized.recent_chapters = recent;
    normalized.next_chapter_commitments = cleanStringList(
      context.next_chapter_commitments ?? [],
      'context.next_chapter_commitments',
      { maximum: 5 }
    );
  }
  return normalized;
}

function activeForeshadowLines(rows) {
  const importance = Object.fromEntries(FORESHADOW_IMPORTANCE.map((v, i) => [v, i]));
  const candidates = Object.values(rows).filter((row) => row.status === 'planted');
  candidates.sort((a, b) => {
    const imp = importance[a.importance] - importance[b.importance];
    if (imp !== 0) return imp;
    const pa = a.planned_resolution_chapter || 1e12;
    const pb = b.planned_resolution_chapter || 1e12;
    if (pa !== pb) return pa - pb;
    return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
  });
  return candidates.slice(0, 8).map((row) => {
    const planned = row.planned_resolution_chapter ? `Chapter ${row.planned_resolution_chapter}` : 'payoff chapter TBD';
    return `${row.id} | ${row.summary} | planted Chapter ${row.planted_chapter} | ${planned} | ${row.importance}`;
  });
}

function renderContext(state) {
  const context = state.context;
  const position = context.position;
  const currentChapter = state.last_committed_chapter === 0 ? 'not started yet' : `Chapter ${state.last_committed_chapter}`;
  const characterLines = context.active_character_names.map(
    (name) =>
      `${name} | ${state.characters[name].identity} | ${state.characters[name].state} | Goal: ${state.characters[name].goal}`
  );
  const sections = [
    [
      '## Current Position',
      [
        `Current chapter: ${currentChapter}`,
        `Volume: ${position.volume} (starts at Chapter ${position.volume_start_chapter})`,
        `Story time: ${position.story_time}`,
        `Scene: ${position.scene}`,
      ],
    ],
    ['## Long-term Constraints', context.long_term_constraints],
    ['## Core Character Status', characterLines],
    ['## Active Foreshadowing', activeForeshadowLines(state.foreshadow)],
    ['## Last Three Chapters', context.recent_chapters.map((item) => `Chapter ${item.chapter} | ${item.summary}`)],
    ['## Next Chapter Commitments', context.next_chapter_commitments],
    ['## Continuity Risks', context.continuity_risks],
  ];
  const lines = [
    `# Writing Continuity Context — ${state.book_title}`,
    '',
    `> Revision: ${state.state_revision}. Continuity card through the current chapter; keep only continuity state the next chapter actually needs.`,
    '',
  ];
  for (const [heading, values] of sections) {
    lines.push(heading);
    for (const val of values.length ? values : ['None']) {
      lines.push(`- ${val}`);
    }
    lines.push('');
  }
  const payload = `${lines.join('\n').replace(/\s+$/, '')}\n`;
  const headings = payload.split('\n').filter((line) => line.startsWith('## '));
  const headingsMatch =
    headings.length === CONTEXT_HEADINGS.length && headings.every((h, idx) => h === CONTEXT_HEADINGS[idx]);
  requireCondition(headingsMatch, 'generated context headings do not match the seven-section schema');
  const contextSize = byteSize(payload);
  requireCondition(
    contextSize <= VIEW_HARD_CAP_BYTES,
    `hot context (${contextSize} bytes) exceeds hard cap of ${VIEW_HARD_CAP_BYTES} bytes`
  );
  return payload;
}

function normalizeDelta(value, { throughChapter, snapshots, existingCoreNames }) {
  const delta = asMapping(value, 'delta');
  requireKnownKeys(
    delta,
    new Set([
      'result', 'character_changes', 'foreshadow_changes', 'timeline_events', 'constraints',
      'next_chapter_commitments', 'retired_context_items', 'retired_characters',
    ]),
    'delta'
  );
  const retiredCharacters = asList(delta.retired_characters ?? [], 'delta.retired_characters').map((name, idx) =>
    safeFileComponent(name, `delta.retired_characters[${idx}]`)
  );
  const retiredKeys = retiredCharacters.map(portableNameKey);
  requireCondition(
    retiredKeys.length === new Set(retiredKeys).size,
    'delta.retired_characters contains duplicate characters'
  );
  const retiring = new Set(retiredKeys);
  const characterChanges = [];
  const rawChanges = asList(delta.character_changes ?? [], 'delta.character_changes');
  for (let index = 0; index < rawChanges.length; index += 1) {
    const change = asMapping(rawChanges[index], `delta.character_changes[${index}]`);
    requireKnownKeys(change, new Set(['name', 'change']), `delta.character_changes[${index}]`);
    const name = safeFileComponent(change.name, `delta.character_changes[${index}].name`);
    const existing = existingCoreNames.get(portableNameKey(name));
    const isCore = Object.prototype.hasOwnProperty.call(snapshots, name) || existing !== undefined;
    requireCondition(
      !isCore || Object.prototype.hasOwnProperty.call(snapshots, name) || retiring.has(portableNameKey(name)),
      `core character ${name} changed but has no current snapshot: output a full snapshot of "${name}"` +
        ` at chapter end from draft's current_snapshots (or ${name}.json in snapshot_files) into character_snapshots`
    );
    characterChanges.push({
      name,
      change: cleanText(change.change, `delta.character_changes[${index}].change`, { maxBytes: 360 }),
    });
  }
  const charKeys = characterChanges.map((item) => portableNameKey(item.name));
  requireCondition(
    charKeys.length === new Set(charKeys).size,
    'delta.character_changes contains duplicate characters'
  );
  const foreshadowChanges = asList(delta.foreshadow_changes ?? [], 'delta.foreshadow_changes').map((raw, idx) =>
    normalizeForeshadowChange(raw, `delta.foreshadow_changes[${idx}]`, { allowDelete: true, throughChapter })
  );
  const timelineEvents = asList(delta.timeline_events ?? [], 'delta.timeline_events').map((raw, idx) =>
    normalizeTimelineChange(raw, `delta.timeline_events[${idx}]`, { allowDelete: true, throughChapter })
  );
  requireCondition(
    new Set(foreshadowChanges.map((item) => item.id)).size === foreshadowChanges.length,
    'delta.foreshadow_changes contains duplicate IDs'
  );
  requireCondition(
    new Set(timelineEvents.map((item) => item.id)).size === timelineEvents.length,
    'delta.timeline_events contains duplicate IDs'
  );
  const changedNames = new Set(characterChanges.map((item) => item.name));
  requireCondition(
    Object.keys(snapshots).every((name) => changedNames.has(name)),
    'character_snapshots must contain exactly the core characters changed by this transaction'
  );
  return {
    result: cleanText(delta.result, 'delta.result', { maxBytes: 480 }),
    character_changes: characterChanges,
    foreshadow_changes: foreshadowChanges,
    timeline_events: timelineEvents,
    constraints: cleanStringList(delta.constraints ?? [], 'delta.constraints', { maximum: 6 }),
    next_chapter_commitments: cleanStringList(delta.next_chapter_commitments ?? [], 'delta.next_chapter_commitments', {
      maximum: 5,
    }),
    retired_context_items: cleanStringList(delta.retired_context_items ?? [], 'delta.retired_context_items', {
      maximum: 11,
    }),
    retired_characters: retiredCharacters,
  };
}

function renderCommitments(commitments) {
  if (commitments.some((item) => item.includes(';'))) {
    return ['- Next chapter commitments:', ...commitments.map((item) => `  - ${item}`)];
  }
  return [`- Next chapter commitments: ${commitments.join('; ') || 'None'}`];
}

function renderDelta(chapter, title, delta, coreNames) {
  const lines = [
    `# Chapter ${padChapter(chapter)} · ${title}`,
    `- Result: ${delta.result}`,
    ...renderCommitments(delta.next_chapter_commitments),
    '',
    '## Character changes',
  ];
  if (delta.character_changes.length) {
    for (const item of delta.character_changes) {
      lines.push(`- ${item.name} | ${coreNames.has(item.name) ? 'core' : 'temporary'} | ${item.change}`);
    }
  } else {
    lines.push('- None');
  }
  lines.push('', '## Foreshadowing changes');
  if (delta.foreshadow_changes.length) {
    for (const item of delta.foreshadow_changes) {
      if (item.action === 'delete') {
        lines.push(`- ${item.id} | delete current entry`);
      } else {
        const planned = item.planned_resolution_chapter ? `Chapter ${item.planned_resolution_chapter}` : 'TBD';
        lines.push(`- ${item.id} | ${item.status} | ${item.summary} | payoff ${planned}`);
      }
    }
  } else {
    lines.push('- None');
  }
  lines.push('', '## Timeline & reveals');
  if (delta.timeline_events.length) {
    for (const item of delta.timeline_events) {
      if (item.action === 'delete') {
        lines.push(`- ${item.id} | delete current entry`);
      } else {
        lines.push(
          `- ${item.id} | ${item.story_time} | Fact: ${item.objective_fact} | ` +
            `Reader: ${item.reader_knowledge} | ${item.reveal_status}`
        );
      }
    }
  } else {
    lines.push('- None');
  }
  lines.push('', '## Continuity constraints');
  if (delta.constraints.length) {
    for (const item of delta.constraints) lines.push(`- ${item}`);
  } else {
    lines.push('- None');
  }
  const retired = [
    ...(delta.retired_context_items || []),
    ...(delta.retired_characters || []).map((name) => `Character status: ${name}`),
  ];
  if (retired.length) {
    lines.push('', '## Chapter retirement log');
    for (const item of retired) lines.push(`- ${item}`);
  }
  const payload = `${lines.join('\n')}\n`;
  const size = byteSize(payload);
  if (size > VIEW_HARD_CAP_BYTES) {
    const longest = lines
      .filter((line) => line.startsWith('- '))
      .sort((a, b) => charLen(b) - charLen(a))
      .slice(0, 3);
    const chars = charLen(payload);
    const allowed = Math.floor((VIEW_HARD_CAP_BYTES * chars) / size);
    const summary = longest
      .map((line) => `${Array.from(line).slice(2, 18).join('')}... (${charLen(line) - 2} chars)`)
      .join('; ');
    throw new TrackingError(
      `chapter delta (${size} bytes) exceeds hard cap of ${VIEW_HARD_CAP_BYTES} bytes (chapter record currently ${chars} chars,` +
        ` safe cap about ${allowed} chars, trim at least ${chars - allowed} chars; longest items: ${summary})`
    );
  }
  return payload;
}

function normalizeWordcountRecords(value, lastChapter) {
  const records = asMapping(value, 'tracking state.wordcount_records');
  const normalized = {};
  for (const [rawChapter, rawRecord] of Object.entries(records)) {
    requireCondition(/^[1-9]\d*$/.test(rawChapter), 'wordcount record chapter key is invalid');
    const chapter = Number(rawChapter);
    requireCondition(chapter <= lastChapter, 'wordcount record exceeds last committed chapter');
    normalized[rawChapter] = wordcountValue(wordcountCore.normalizeWordcountRecord, rawRecord);
  }
  return normalized;
}

function normalizeState(document) {
  const root = asMapping(document, 'tracking state');
  requireKnownKeys(
    root,
    new Set([
      'schema_version', 'book_title', 'last_committed_chapter', 'imported_through_chapter',
      'state_revision', 'context', 'characters', 'foreshadow', 'timeline', 'wordcount_records',
      'skipped_chapters',
    ]),
    'tracking state'
  );
  requireCondition(root.schema_version === TRACKING_SCHEMA_VERSION, `tracking state schema is unsupported (expected schema_version=${TRACKING_SCHEMA_VERSION})`);
  const lastChapter = asInt(root.last_committed_chapter, 'tracking state.last_committed_chapter');
  const importedThrough = asInt(root.imported_through_chapter, 'tracking state.imported_through_chapter');
  requireCondition(importedThrough <= lastChapter, 'imported chapter cutoff exceeds current chapter');
  let skippedChapters = [];
  if (root.skipped_chapters !== undefined) {
    requireCondition(Array.isArray(root.skipped_chapters), 'tracking state.skipped_chapters must be an array');
    const seen = new Set();
    for (const item of root.skipped_chapters) {
      const ch = asInt(item, 'tracking state.skipped_chapters[]', { minimum: 1 });
      if (ch > importedThrough && ch < lastChapter) seen.add(ch);
    }
    skippedChapters = [...seen].sort((a, b) => a - b);
  }
  const context = validateContextInput(root.context, { includeInitialFields: true });
  requireCondition(
    context.position.volume_start_chapter <= Math.max(1, lastChapter),
    'context.position.volume_start_chapter is after the current writing position'
  );
  const recentNumbers = context.recent_chapters.map((item) => item.chapter);
  const sortedRecent = [...recentNumbers].sort((a, b) => a - b);
  requireCondition(
    recentNumbers.every((n, i) => n === sortedRecent[i]),
    'context.recent_chapters must be ordered'
  );
  requireCondition(new Set(recentNumbers).size === recentNumbers.length, 'context.recent_chapters contains duplicates');
  requireCondition(
    recentNumbers.every((ch) => ch <= lastChapter),
    'context.recent_chapters cannot include future chapters'
  );
  const characters = normalizeSnapshots(root.characters ?? {}, 'tracking state.characters');
  for (const name of context.active_character_names) {
    requireCondition(
      Object.prototype.hasOwnProperty.call(characters, name),
      `active core character ${name} has no current snapshot`
    );
  }
  const foreshadow = normalizeForeshadowState(root.foreshadow ?? {}, lastChapter);
  const timeline = normalizeTimelineState(root.timeline ?? {}, lastChapter);
  if (lastChapter === 0) {
    requireCondition(Object.keys(foreshadow).length === 0, 'a chapter-0 project cannot have planted foreshadow facts');
    requireCondition(Object.keys(timeline).length === 0, 'a chapter-0 project cannot have established timeline facts');
  }
  const stateRevision = asInt(root.state_revision, 'tracking state.state_revision');
  const wordcountRecords = normalizeWordcountRecords(root.wordcount_records ?? {}, lastChapter);
  const normalized = {
    schema_version: TRACKING_SCHEMA_VERSION,
    book_title: cleanText(root.book_title, 'tracking state.book_title', { maxBytes: 240 }),
    last_committed_chapter: lastChapter,
    imported_through_chapter: importedThrough,
    state_revision: stateRevision,
    context,
    characters,
    foreshadow,
    timeline,
    wordcount_records: wordcountRecords,
  };
  if (skippedChapters.length) {
    normalized.skipped_chapters = skippedChapters;
  }
  return normalized;
}

function loadState(project) {
  const filePath = statePath(project);
  requireCondition(exists(filePath), 'tracking state is missing; run init first');
  return normalizeState(readJson(filePath));
}

function normalizeInitialDocument(document, warningsOut = null) {
  _softWarnings = [];
  let stateDoc;
  let warnings;
  try {
    stateDoc = _normalizeInitialDocument(document);
  } finally {
    warnings = _softWarnings;
    _softWarnings = null;
  }
  if (warningsOut) warningsOut.push(...warnings);
  return normalizeState(stateDoc);
}

function buildInitTemplate(project = null) {
  let bookTitle = 'Untitled Book';
  if (project) {
    try {
      const profile = path.join(path.resolve(String(project)), 'settings', 'genre-positioning.md');
      if (exists(profile)) {
        const raw = fs.readFileSync(profile, 'utf8');
        const match = /^[ \t]*[-*+]?[ \t]*\**(?:book title|title)\**[ \t]*:[ \t]*(.+)$/im.exec(raw);
        if (match && !match[1].includes('{')) {
          const cleaned = match[1].replace(/\([^)]*\)/g, '').trim().replace(/^["']+|["']+$/g, '');
          if (cleaned) bookTitle = cleaned;
        }
      }
    } catch {
      // ignore unreadable profile and fall back to directory name
    }
    if (bookTitle === 'Untitled Book') {
      const base = path.basename(path.resolve(String(project)));
      if (base && base !== '.' && base !== '..') bookTitle = base;
    }
  }
  return {
    schema_version: INPUT_SCHEMA_VERSION,
    book_title: bookTitle,
    last_chapter: 0,
    context: {
      position: {
        volume: 'Volume 1',
        volume_start_chapter: 1,
        story_time: 'Opening time',
        scene: 'Opening scene',
      },
      long_term_constraints: [],
      active_character_names: [],
      continuity_risks: [],
      recent_chapters: [],
      next_chapter_commitments: [],
    },
    character_snapshots: {},
    foreshadow: [],
    timeline_events: [],
  };
}

function collectInitSchemaIssues(root) {
  const issues = [];
  const allowedRoot = new Set([
    'schema_version', 'book_title', 'last_chapter', 'context', 'character_snapshots', 'foreshadow', 'timeline_events',
  ]);
  const unknownRoot = Object.keys(root).filter((k) => !allowedRoot.has(k)).sort();
  if (unknownRoot.length) {
    issues.push(`init input contains unsupported fields: ${unknownRoot.join(', ')} (accepted: ${[...allowedRoot].sort().join(', ')})`);
  }
  if (!Object.prototype.hasOwnProperty.call(root, 'schema_version') || root.schema_version === undefined) {
    issues.push(`missing required field schema_version (expected ${INPUT_SCHEMA_VERSION})`);
  } else if (root.schema_version !== INPUT_SCHEMA_VERSION) {
    issues.push(`init input schema_version is unsupported (expected schema_version=${INPUT_SCHEMA_VERSION})`);
  }
  if (!Object.prototype.hasOwnProperty.call(root, 'book_title') || root.book_title === undefined) {
    issues.push('missing required field book_title');
  } else if (typeof root.book_title !== 'string' || !root.book_title.trim()) {
    issues.push('book_title must be a non-empty string');
  }
  if (!Object.prototype.hasOwnProperty.call(root, 'last_chapter') || root.last_chapter === undefined) {
    issues.push('missing required field last_chapter (expected integer >= 0)');
  } else if (!Number.isInteger(root.last_chapter)) {
    issues.push('last_chapter must be an integer');
  } else if (root.last_chapter < 0) {
    issues.push('last_chapter must be >= 0');
  }
  if (!Object.prototype.hasOwnProperty.call(root, 'context') || root.context === undefined) {
    issues.push('missing required field context');
  } else if (!isPlainObject(root.context)) {
    issues.push('context must be a JSON object');
  } else {
    const allowedContext = new Set([
      'position', 'long_term_constraints', 'active_character_names', 'continuity_risks',
      'recent_chapters', 'next_chapter_commitments',
    ]);
    const unknownContext = Object.keys(root.context).filter((k) => !allowedContext.has(k)).sort();
    if (unknownContext.length) {
      issues.push(`context contains unsupported fields: ${unknownContext.join(', ')} (accepted: ${[...allowedContext].sort().join(', ')})`);
    }
    if (!Object.prototype.hasOwnProperty.call(root.context, 'position') || root.context.position === undefined) {
      issues.push('missing required field context.position');
    } else if (!isPlainObject(root.context.position)) {
      issues.push('context.position must be a JSON object');
    } else {
      const pos = root.context.position;
      const allowedPos = new Set(['volume', 'volume_start_chapter', 'story_time', 'scene']);
      const unknownPos = Object.keys(pos).filter((k) => !allowedPos.has(k)).sort();
      if (unknownPos.length) {
        issues.push(`context.position contains unsupported fields: ${unknownPos.join(', ')} (accepted: ${[...allowedPos].sort().join(', ')})`);
      }
      if (!Object.prototype.hasOwnProperty.call(pos, 'volume') || pos.volume === undefined) {
        issues.push('missing required field context.position.volume');
      } else if (typeof pos.volume !== 'string' || !pos.volume.trim()) {
        issues.push('context.position.volume must be a non-empty string');
      }
      if (!Object.prototype.hasOwnProperty.call(pos, 'volume_start_chapter') || pos.volume_start_chapter === undefined) {
        issues.push('missing required field context.position.volume_start_chapter (expected integer >= 1)');
      } else if (!Number.isInteger(pos.volume_start_chapter) || pos.volume_start_chapter < 1) {
        issues.push('context.position.volume_start_chapter must be an integer >= 1');
      }
      const timeMissing = !Object.prototype.hasOwnProperty.call(pos, 'story_time') || pos.story_time === undefined;
      const sceneMissing = !Object.prototype.hasOwnProperty.call(pos, 'scene') || pos.scene === undefined;
      if (timeMissing) {
        issues.push('missing required field context.position.story_time');
      } else if (typeof pos.story_time !== 'string' || !pos.story_time.trim()) {
        issues.push('context.position.story_time must be a non-empty string');
      }
      if (sceneMissing) {
        issues.push('missing required field context.position.scene');
      } else if (typeof pos.scene !== 'string' || !pos.scene.trim()) {
        issues.push('context.position.scene must be a non-empty string');
      }
    }
  }
  return issues;
}

function _normalizeInitialDocument(document) {
  const root = asMapping(document, 'init input');
  const schemaIssues = collectInitSchemaIssues(root);
  if (schemaIssues.length) {
    throw new TrackingError(`${schemaIssues.join('; ')} (run init-draft or init --init-example to see a minimal valid init template)`);
  }
  const lastChapter = asInt(root.last_chapter, 'last_chapter');
  const bookTitle = cleanText(root.book_title, 'book_title', { maxBytes: 240 });
  const context = validateContextInput(root.context, { includeInitialFields: true });
  const snapshots = normalizeSnapshots(root.character_snapshots ?? {});
  const foreshadow = {};
  const rawForeshadow = asList(root.foreshadow ?? [], 'foreshadow');
  for (let index = 0; index < rawForeshadow.length; index += 1) {
    const row = normalizeForeshadowChange(rawForeshadow[index], `foreshadow[${index}]`, {
      allowDelete: false,
      throughChapter: lastChapter,
    });
    requireCondition(!Object.prototype.hasOwnProperty.call(foreshadow, row.id), `duplicate foreshadow ID ${row.id}`);
    delete row.action;
    row.updated_chapter = Math.max(1, lastChapter);
    foreshadow[row.id] = row;
  }
  const timeline = {};
  const rawTimeline = asList(root.timeline_events ?? [], 'timeline_events');
  for (let index = 0; index < rawTimeline.length; index += 1) {
    const event = normalizeTimelineChange(rawTimeline[index], `timeline_events[${index}]`, {
      allowDelete: false,
      throughChapter: lastChapter,
    });
    requireCondition(!Object.prototype.hasOwnProperty.call(timeline, event.id), `duplicate timeline event ID ${event.id}`);
    delete event.action;
    event.first_recorded_chapter = Math.max(1, lastChapter);
    event.updated_chapter = Math.max(1, lastChapter);
    timeline[event.id] = event;
  }
  return {
    schema_version: TRACKING_SCHEMA_VERSION,
    book_title: bookTitle,
    last_committed_chapter: lastChapter,
    imported_through_chapter: lastChapter,
    state_revision: 0,
    context,
    characters: snapshots,
    foreshadow,
    timeline,
    wordcount_records: {},
  };
}

function recountRevisedChapter(project, chapter, previous, drift) {
  const resolutions = ['within_user_band'];
  if (previous.resolution === 'accepted_current_length') {
    resolutions.push('accepted_current_length');
  }
  for (const resolution of resolutions) {
    try {
      return wordcountCore.buildProjectWordcountRecord(project, chapter, {
        resolution,
        authorRange: previous.author_range ?? null,
      });
    } catch (err) {
      if (err instanceof wordcountCore.WordcountError) continue;
      throw err;
    }
  }
  throw new TrackingError(`Chapter ${chapter} ${drift.join(' and ')} changed; word count is outside the author's range; ${RECOUNT_HINT}`);
}

function normalizeTransaction(project, state, document, { allowGap = false, warningsOut = null } = {}) {
  _softWarnings = [];
  let transaction;
  let warnings;
  try {
    transaction = _normalizeTransaction(project, state, document, { allowGap });
  } finally {
    warnings = _softWarnings;
    _softWarnings = null;
  }
  if (warningsOut) warningsOut.push(...warnings);
  return transaction;
}

function _normalizeTransaction(project, state, document, { allowGap = false } = {}) {
  const root = asMapping(document, 'transaction');
  requireKnownKeys(
    root,
    new Set([
      'schema_version', 'mode', 'chapter', 'chapter_title', 'expected_state_revision',
      'delta', 'context', 'character_snapshots', 'wordcount',
    ]),
    'transaction'
  );
  requireCondition(root.schema_version === INPUT_SCHEMA_VERSION, `transaction schema_version is unsupported (expected schema_version=${INPUT_SCHEMA_VERSION})`);
  const mode = cleanText(root.mode, 'mode', { maxBytes: 24 });
  requireCondition(mode === 'append' || mode === 'revision', 'mode must be append or revision');
  const chapter = asInt(root.chapter, 'chapter', { minimum: 1 });
  const expectedRevision = asInt(root.expected_state_revision, 'expected_state_revision');
  const wordcountInput = root.wordcount;
  requireCondition(expectedRevision === state.state_revision, 'tracking state changed since this transaction was prepared');
  const last = state.last_committed_chapter;
  const skippedChapters = [];
  if (mode === 'append') {
    if (allowGap) {
      if (chapter > last + 1) {
        for (let gapCh = last + 1; gapCh < chapter; gapCh += 1) {
          skippedChapters.push(gapCh);
        }
        const skippedRange = chapter - 1 > last + 1 ? `Chapters ${last + 1}-${chapter - 1}` : `Chapter ${last + 1}`;
        addSoftWarning(
          `Skipped-chapter commit: current last committed chapter is Chapter ${last}, this commit submits Chapter ${chapter} (skipping ${skippedRange}; recorded in skipped_chapters)`
        );
      } else if (chapter <= last) {
        const targetDelta = deltaPath(trackingRoot(project), chapter);
        requireCondition(
          chapter > state.imported_through_chapter && !exists(targetDelta),
          `chapter ${chapter} is already committed; use mode=revision`
        );
        addSoftWarning(`Backfilling skipped chapter: current last committed chapter is Chapter ${last}, this commit submits Chapter ${chapter}`);
      }
    } else {
      requireCondition(
        chapter === last + 1,
        `append chapter must be ${last + 1}, got ${chapter} (for an intentional gap commit, add --allow-gap)`
      );
    }
  } else {
    requireCondition(chapter <= last, `cannot revise unwritten chapter ${chapter}; last committed chapter is ${last}`);
  }
  const context = validateContextInput(root.context, { includeInitialFields: false });
  const snapshots = normalizeSnapshots(root.character_snapshots ?? {});
  const existingNames = new Map();
  for (const name of Object.keys(state.characters)) {
    existingNames.set(portableNameKey(name), name);
  }
  for (const name of Object.keys(snapshots)) {
    const existing = existingNames.get(portableNameKey(name));
    requireCondition(
      existing === undefined || existing === name,
      `character ${name} conflicts with existing character ${existing}`
    );
  }
  const throughChapter = mode === 'append' ? Math.max(chapter, last) : last;
  const delta = normalizeDelta(root.delta, {
    throughChapter,
    snapshots,
    existingCoreNames: existingNames,
  });
  let wordcount = null;
  if (wordcountInput !== undefined && wordcountInput !== null) {
    wordcount = wordcountValue(wordcountCore.validateCurrentWordcountRecord, project, chapter, wordcountInput);
  } else if (mode === 'revision' && Object.prototype.hasOwnProperty.call(state.wordcount_records, String(chapter))) {
    const previous = state.wordcount_records[String(chapter)];
    let drift;
    try {
      drift = wordcountCore.wordcountRecordDrift(project, chapter, previous);
    } catch (err) {
      if (err instanceof wordcountCore.WordcountError) {
        throw new TrackingError(`Unable to verify the word count record for Chapter ${chapter} (${err.message}); ${RECOUNT_HINT}`);
      }
      throw err;
    }
    if (drift.length) {
      wordcount = recountRevisedChapter(project, chapter, previous, drift);
    }
  }
  return {
    mode,
    chapter,
    title: cleanText(root.chapter_title, 'chapter_title', { maxBytes: 240 }),
    delta,
    context,
    snapshots,
    wordcount,
    skippedChapters,
  };
}

function checkpointRecord(change, chapter, previous, { keepFirstChapter = false } = {}) {
  const current = {};
  for (const [k, v] of Object.entries(change)) {
    if (k !== 'action') current[k] = v;
  }
  current.updated_chapter = Math.max(previous ? previous.updated_chapter : chapter, chapter);
  if (keepFirstChapter) {
    current.first_recorded_chapter = previous ? previous.first_recorded_chapter : chapter;
  }
  return current;
}

function mergeTransaction(state, transaction) {
  const nextState = deepClone(state);
  const chapter = transaction.chapter;
  if (transaction.mode === 'append') {
    nextState.last_committed_chapter = Math.max(state.last_committed_chapter, chapter);
  }
  const mergedSkipped = new Set(state.skipped_chapters || []);
  for (const gapCh of transaction.skippedChapters || []) {
    mergedSkipped.add(gapCh);
  }
  mergedSkipped.delete(chapter);
  if (mergedSkipped.size > 0) {
    nextState.skipped_chapters = [...mergedSkipped].sort((a, b) => a - b);
  } else {
    delete nextState.skipped_chapters;
  }
  nextState.state_revision += 1;
  Object.assign(nextState.characters, transaction.snapshots);
  if (transaction.wordcount !== null) {
    nextState.wordcount_records[String(chapter)] = transaction.wordcount;
  }

  const nextContext = transaction.context;
  const isRevision = transaction.mode === 'revision';
  requireCondition(
    !(isRevision && transaction.delta.retired_characters.length > 0),
    'retired_characters must be committed in an append transaction, not a revision'
  );
  for (const name of transaction.delta.retired_characters) {
    requireCondition(
      Object.prototype.hasOwnProperty.call(nextState.characters, name),
      `retired character ${name} has no current snapshot`
    );
    requireCondition(
      !Object.prototype.hasOwnProperty.call(transaction.snapshots, name),
      `character ${name} cannot be retired and updated in the same transaction`
    );
    requireCondition(
      !nextContext.active_character_names.includes(name),
      `retired character ${name} is still listed in context.active_character_names`
    );
    delete nextState.characters[name];
  }

  const previousItems = new Set([
    ...state.context.long_term_constraints,
    ...state.context.continuity_risks,
  ]);
  const kept = new Set([
    ...nextContext.long_term_constraints,
    ...nextContext.continuity_risks,
  ]);
  const dropped = [...previousItems].filter((item) => !kept.has(item)).sort();
  const stillListed = [...new Set(transaction.delta.retired_context_items)].filter((item) => kept.has(item)).sort();
  requireCondition(
    stillListed.length === 0,
    'delta.retired_context_items lists items that are still in context; remove them from context: ' +
      stillListed.join('; ')
  );
  const retiredSet = new Set(transaction.delta.retired_context_items);
  const undeclared = dropped.filter((item) => !retiredSet.has(item)).sort();
  requireCondition(
    undeclared.length === 0,
    'context items were dropped without being declared in delta.retired_context_items: ' +
      undeclared.join('; ') +
      ' (to remove or reword old items, put the original lines verbatim into delta.retired_context_items;' +
      ' if you did not mean to change them, run draft first to inherit the current context)'
  );
  transaction.delta.retired_context_items = dropped;

  for (const change of transaction.delta.foreshadow_changes) {
    if (change.action === 'delete') {
      delete nextState.foreshadow[change.id];
    } else {
      nextState.foreshadow[change.id] = checkpointRecord(change, chapter, nextState.foreshadow[change.id] || null);
    }
  }
  for (const change of transaction.delta.timeline_events) {
    if (change.action === 'delete') {
      delete nextState.timeline[change.id];
    } else {
      nextState.timeline[change.id] = checkpointRecord(change, chapter, nextState.timeline[change.id] || null, {
        keepFirstChapter: true,
      });
    }
  }

  const recentByChapter = new Map(state.context.recent_chapters.map((item) => [item.chapter, item]));
  if (recentByChapter.has(chapter) || transaction.mode === 'append') {
    recentByChapter.set(chapter, { chapter, summary: transaction.delta.result });
  }
  const recent = [...recentByChapter.values()].sort((a, b) => a.chapter - b.chapter).slice(-3);
  const currentLast = nextState.last_committed_chapter;
  const nextCommitments =
    (transaction.mode === 'append' && chapter >= currentLast) || chapter === currentLast
      ? transaction.delta.next_chapter_commitments
      : state.context.next_chapter_commitments;
  nextState.context = {
    ...nextContext,
    recent_chapters: recent,
    next_chapter_commitments: nextCommitments,
  };
  return normalizeState(nextState);
}

function renderViews(state) {
  const revision = state.state_revision;
  const views = {
    'context.md': renderContext(state),
    'foreshadowing.md': renderForeshadow(state.foreshadow, revision),
  };
  const { author, reader } = renderTimelineViews(state.timeline, revision);
  views['timeline/author-truth.md'] = author;
  views['timeline/reader-known.md'] = reader;
  for (const [name, snapshot] of Object.entries(state.characters)) {
    views[`character-status/${name}.md`] = renderSnapshot(name, snapshot, state.last_committed_chapter, revision);
  }
  return views;
}

function writeViews(tracking, views) {
  writeIfChanged(path.join(tracking, 'context.md'), views['context.md']);
  for (const relative of Object.keys(views).filter((p) => p !== 'context.md').sort()) {
    writeIfChanged(path.join(tracking, relative), views[relative]);
  }
  const expectedCharFiles = new Set(
    Object.keys(views)
      .filter((rel) => rel.startsWith('character-status/'))
      .map((rel) => path.basename(rel))
  );
  const charDir = path.join(tracking, 'character-status');
  fs.mkdirSync(charDir, { recursive: true });
  for (const name of fs.readdirSync(charDir)) {
    if (name.endsWith('.md') && !expectedCharFiles.has(name)) {
      fs.unlinkSync(path.join(charDir, name));
    }
  }
}

function emitWarning(message, warningsOut = null) {
  if (warningsOut && !warningsOut.includes(message)) {
    warningsOut.push(message);
  }
  emit(`WARNING: ${message}`, { error: true });
}

function warnSizes(views, deltaPayload = null, warningsOut = null) {
  if (deltaPayload !== null) {
    const deltaSize = byteSize(deltaPayload);
    if (deltaSize > DELTA_MAX_BYTES) {
      emitWarning(
        `chapter delta is ${deltaSize} bytes; target is <= ${DELTA_TARGET_BYTES} bytes (~682 words), recommended cap is <= ${DELTA_MAX_BYTES} bytes (~1194 words; does not block this commit, consider trimming later; for multi-character climax chapters trim in this order: first retired supporting characters and settled foreshadowing, keep current core changes)`,
        warningsOut
      );
    } else if (deltaSize > DELTA_TARGET_BYTES) {
      emitWarning(
        `chapter delta is ${deltaSize} bytes; target is <= ${DELTA_TARGET_BYTES} bytes (~682 words), soft cap ${DELTA_MAX_BYTES} bytes / ~1194 words; for multi-character climax chapters trim in this order: first retired supporting characters and settled foreshadowing, keep current core changes`,
        warningsOut
      );
    }
  }
  const contextSize = byteSize(views['context.md']);
  if (contextSize > CONTEXT_MAX_BYTES) {
    emitWarning(
      `hot context is ${contextSize} bytes; recommended cap is <= ${CONTEXT_MAX_BYTES} bytes (does not block this commit; consider trimming active characters or status lines)`,
      warningsOut
    );
  } else if (contextSize > CONTEXT_TARGET_BYTES) {
    emitWarning(`hot context is ${contextSize} bytes; target is <= ${CONTEXT_TARGET_BYTES}`, warningsOut);
  }
  for (const [relative, payload] of Object.entries(views)) {
    if (!relative.startsWith('character-status/')) continue;
    const size = byteSize(payload);
    if (size > SNAPSHOT_TARGET_BYTES) {
      const chars = charLen(payload);
      const targetChars = Math.max(1, Math.floor((SNAPSHOT_TARGET_BYTES * chars) / size));
      const stem = path.basename(relative, '.md');
      emitWarning(
        `character snapshot ${stem} is ${size} bytes; target is <= ${SNAPSHOT_TARGET_BYTES}` +
          ` (currently ${chars} chars, suggested target about ${targetChars} chars; does not block this commit;` +
          ' on later updates merge closed threads or old stages superseded by new state into current values)',
        warningsOut
      );
    }
  }
}

function warnEmptiedSnapshots(previousCharacters, updatedSnapshots, warningsOut = null) {
  const labels = {
    abilities_resources: 'Abilities & resources',
    relationships: 'Key relationships',
    knowledge: 'Known information',
  };
  for (const [name, updated] of Object.entries(updatedSnapshots)) {
    const previous = previousCharacters[name];
    if (!previous) continue;
    const emptied = [];
    for (const [key, label] of Object.entries(labels)) {
      if (previous[key] && previous[key].length && (!updated[key] || !updated[key].length)) {
        emptied.push(`${label} (had ${previous[key].length} items)`);
      }
    }
    if (emptied.length) {
      emitWarning(
        `Character snapshot "${name}" emptied ${emptied.join(', ')}` +
          ' into an empty list; character_snapshots submits the character\'s full current state, not just this chapter\'s additions.' +
          ' If clearing was not intentional, read the full snapshot back from draft\'s snapshot_files, edit it, and resubmit.',
        warningsOut
      );
    }
  }
}

function warnEmptiedRecord(chapter, previous, delta, warningsOut = null) {
  const labels = {
    character_changes: 'Character changes',
    foreshadow_changes: 'Foreshadowing changes',
    timeline_events: 'Timeline & reveals',
    constraints: 'Continuity constraints',
    next_chapter_commitments: 'Next chapter commitments',
  };
  const emptied = [];
  for (const [key, label] of Object.entries(labels)) {
    if (previous[key] && previous[key].length && (!delta[key] || !delta[key].length)) {
      emptied.push(`${label} (had ${previous[key].length} items)`);
    }
  }
  if (emptied.length) {
    emitWarning(
      `Chapter ${chapter} revision emptied ${emptied.join(', ')}` +
        ' from the chapter record; a revision delta is the chapter\'s full record, not just the changes.' +
        ' If deletion was not intentional, run draft again to prefill and resubmit.',
      warningsOut
    );
  }
}

function initializeLocked(project, document, { warningsOut = null } = {}) {
  const tracking = trackingRoot(project);
  requireCondition(!exists(statePath(project)), 'tracking state already exists; init never overwrites project state');
  const softWarnings = [];
  const state = normalizeInitialDocument(document, softWarnings);
  const views = renderViews(state);
  const statePayload = jsonPayload(state);
  const archived = archiveRetiredTrackingPaths(tracking);
  for (const sub of ['chapter-records', 'character-status', 'timeline']) {
    fs.mkdirSync(path.join(tracking, sub), { recursive: true });
  }
  writeViews(tracking, views);
  _hooks.atomicWriteText(statePath(project), statePayload);
  for (const msg of softWarnings) emitWarning(msg, warningsOut);
  warnSizes(views, null, warningsOut);
  if (archived.length) {
    emit(
      `NOTE: Legacy tracking structure moved as-is into tracking/${RETIRED_ARCHIVE_DIR}/: ${archived.join(', ')};` +
        ' current state uses this init input only, and legacy files are not parsed.',
      { error: true }
    );
  }
  return state;
}

function initialize(project, document, options = {}) {
  return withProjectWriteLock(project, () => initializeLocked(project, document, options));
}

function parseChapterRecord(filePath) {
  let text;
  try {
    ({ text } = wordcountCore.readUtf8Strict(filePath));
  } catch {
    return null;
  }
  const record = {
    title: '',
    result: '',
    next_chapter_commitments: [],
    character_changes: [],
    foreshadow_changes: [],
    timeline_events: [],
    constraints: [],
    retired: [],
  };
  let section = null;
  let inCommitments = false;
  for (const line of text.replace(/\r\n/g, '\n').split('\n')) {
    const heading = /^# Chapter \d+ · (.+)$/.exec(line);
    if (heading && !record.title) {
      record.title = heading[1].trim();
      continue;
    }
    if (line.startsWith('## ')) {
      section = RECORD_SECTIONS[line.slice(3).trim()] || null;
      inCommitments = false;
      continue;
    }
    if (inCommitments && line.startsWith('  - ')) {
      record.next_chapter_commitments.push(line.slice(4));
      continue;
    }
    inCommitments = false;
    if (!line.startsWith('- ')) continue;
    const item = line.slice(2);
    if (section === null) {
      if (item.startsWith('Result: ')) {
        record.result = item.slice('Result: '.length);
      } else if (item.startsWith('Next chapter commitments:')) {
        const value = item.slice('Next chapter commitments:'.length).trim();
        inCommitments = value === '';
        record.next_chapter_commitments = value === 'None' || value === '' ? [] : value.split('; ');
      }
      continue;
    }
    if (item === 'None' && section !== 'retired') continue;
    record[section].push(item);
  }
  return record;
}

function applyTransactionLocked(project, document, { allowGap = false, warningsOut = null } = {}) {
  const tracking = trackingRoot(project);
  requireNoRetiredTrackingPaths(tracking);
  const state = loadState(project);
  const softWarnings = [];
  const transaction = normalizeTransaction(project, state, document, { allowGap, warningsOut: softWarnings });
  const nextState = mergeTransaction(state, transaction);
  const filePath = deltaPath(tracking, transaction.chapter);
  const previousRecord = transaction.mode === 'revision' ? parseChapterRecord(filePath) : null;
  if (previousRecord !== null) {
    const mergedRetired = [...previousRecord.retired];
    for (const item of transaction.delta.retired_context_items) {
      if (!mergedRetired.includes(item)) mergedRetired.push(item);
    }
    transaction.delta.retired_context_items = mergedRetired;
  }
  const coreNames = new Set([
    ...Object.keys(nextState.characters),
    ...transaction.delta.retired_characters,
  ]);
  const deltaPayload = renderDelta(transaction.chapter, transaction.title, transaction.delta, coreNames);
  const views = renderViews(nextState);
  const nextStatePayload = jsonPayload(nextState);
  if (transaction.mode === 'append' && exists(filePath)) {
    requireCondition(
      fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n') === deltaPayload,
      `chapter delta ${transaction.chapter} already exists with different content`
    );
  }
  writeIfChanged(filePath, deltaPayload);
  writeViews(tracking, views);
  _hooks.atomicWriteText(statePath(project), nextStatePayload);
  for (const msg of softWarnings) emitWarning(msg, warningsOut);
  warnSizes(views, deltaPayload, warningsOut);
  warnEmptiedSnapshots(state.characters, transaction.snapshots, warningsOut);
  if (previousRecord !== null) {
    warnEmptiedRecord(transaction.chapter, previousRecord, transaction.delta, warningsOut);
  }
  return nextState;
}

function applyTransaction(project, document, options = {}) {
  return withProjectWriteLock(project, () => applyTransactionLocked(project, document, options));
}

function checkProject(project, { strict = false, warningsOut = null, driftWarningsOut = null } = {}) {
  const tracking = trackingRoot(project);
  requireNoRetiredTrackingPaths(tracking);
  const state = loadState(project);
  const lastChapter = state.last_committed_chapter;
  const requiredDeltaStart = state.imported_through_chapter + 1;
  const skippedSet = new Set(state.skipped_chapters || []);
  const driftWarnings = driftWarningsOut || [];
  for (let chapter = requiredDeltaStart; chapter <= lastChapter; chapter += 1) {
    if (skippedSet.has(chapter)) continue;
    if (!exists(deltaPath(tracking, chapter))) {
      if (strict) {
        throw new TrackingError(`chapter delta ${chapter} is missing`);
      }
      const message = `chapter delta ${chapter} is missing (possibly an intentional skipped commit or manual deletion; ask the author whether this chapter record should be backfilled)`;
      driftWarnings.push({
        type: 'missing_delta',
        chapter,
        file: `chapter-records/chapter-${padChapter(chapter)}.md`,
        message,
        prompt: 'Ask the author: was this chapter intentionally skipped, or should its record be backfilled?',
      });
      emit(`WARNING: ${message}`, { error: true });
    }
  }
  const lastSnapshotUpdateByChar = new Map();
  for (const name of state.context.active_character_names) {
    lastSnapshotUpdateByChar.set(name, state.imported_through_chapter);
  }
  const deltaDir = path.join(tracking, 'chapter-records');
  if (isDir(deltaDir)) {
    for (const name of fs.readdirSync(deltaDir).sort()) {
      if (!/^chapter-.*\.md$/.test(name)) continue;
      const fullPath = path.join(deltaDir, name);
      const match = /^chapter-(\d+)\.md$/.exec(name);
      requireCondition(match !== null, `chapter delta has an invalid filename: ${name}`);
      const chapter = asInt(Number(match[1]), `chapter delta ${name}`, { minimum: 1 });
      requireCondition(
        path.resolve(fullPath) === path.resolve(deltaPath(tracking, chapter)),
        `chapter delta ${chapter} filename is not canonical`
      );
      requireCondition(chapter <= lastChapter, `chapter delta ${chapter} exceeds last_committed_chapter`);
      const deltaBytes = fs.statSync(fullPath).size;
      requireCondition(
        deltaBytes <= VIEW_HARD_CAP_BYTES,
        `chapter delta ${chapter} (${deltaBytes} bytes) exceeds hard cap of ${VIEW_HARD_CAP_BYTES} bytes`
      );
      if (deltaBytes > DELTA_MAX_BYTES) {
        emitWarning(
          `chapter delta ${chapter} is ${deltaBytes} bytes; recommended cap is <= ${DELTA_MAX_BYTES} bytes`,
          warningsOut
        );
      }
      const parsedRecord = parseChapterRecord(fullPath);
      if (parsedRecord && parsedRecord.character_changes.length) {
        for (const changeLine of parsedRecord.character_changes) {
          const parts = changeLine.split(' | ');
          if (parts.length < 3) continue;
          const charName = parts[0];
          const role = parts[1];
          if (role === 'core' && lastSnapshotUpdateByChar.has(charName)) {
            lastSnapshotUpdateByChar.set(charName, Math.max(lastSnapshotUpdateByChar.get(charName), chapter));
          }
        }
      }
    }
  }
  for (const name of state.context.active_character_names) {
    const lastUpdated = lastSnapshotUpdateByChar.get(name) ?? state.imported_through_chapter;
    const staleChapters = new Set();
    for (const ev of Object.values(state.timeline)) {
      if (!ev || !Array.isArray(ev.characters) || !ev.characters.includes(name)) continue;
      if (Number.isInteger(ev.first_recorded_chapter) && ev.first_recorded_chapter > lastUpdated) {
        staleChapters.add(ev.first_recorded_chapter);
      }
      if (Number.isInteger(ev.updated_chapter) && ev.updated_chapter > lastUpdated) {
        staleChapters.add(ev.updated_chapter);
      }
    }
    if (staleChapters.size >= 2) {
      const chaptersList = [...staleChapters].sort((a, b) => a - b).map((c) => `Chapter ${c}`).join(', ');
      emitWarning(
        `stale character snapshot: active character ${name} appeared in timeline_events across ${staleChapters.size} chapters (${chaptersList}) without a snapshot update (last updated: Chapter ${lastUpdated})`,
        warningsOut
      );
    }
  }
  const expectedViews = renderViews(state);
  for (const [relative, expected] of Object.entries(expectedViews)) {
    const filePath = path.join(tracking, relative);
    if (!exists(filePath)) {
      if (strict) {
        throw new TrackingError(`derived view is missing: ${relative}`);
      }
      const message = `derived view is missing: ${relative} (ask the author: rebuild derived views from _tracking-state.json?)`;
      driftWarnings.push({
        type: 'missing_view',
        file: relative,
        message,
        prompt: 'Ask the author: rebuild missing views from _tracking-state.json, or add the matching revision transaction?',
      });
      emit(`WARNING: ${message}`, { error: true });
      continue;
    }
    if (fs.readFileSync(filePath, 'utf8').replace(/\r\n/g, '\n') !== expected) {
      if (strict) {
        throw new TrackingError(`derived view differs from _tracking-state.json: ${relative}`);
      }
      const message =
        `derived view differs from _tracking-state.json: ${relative}` +
        ' (manual edit or unsynced view detected; ask the author: absorb manual edits back into _tracking-state.json, or rebuild from JSON?)';
      driftWarnings.push({
        type: 'view_drift',
        file: relative,
        message,
        prompt: 'Ask the author: absorb manual edits into _tracking-state.json (submit a mode=revision transaction), or rebuild from JSON?',
      });
      emit(`WARNING: ${message}`, { error: true });
    }
  }
  const expectedCharFiles = new Set(
    Object.keys(expectedViews)
      .filter((rel) => rel.startsWith('character-status/'))
      .map((rel) => path.basename(rel))
  );
  const charDir = path.join(tracking, 'character-status');
  const actualCharFiles = new Set(isDir(charDir) ? fs.readdirSync(charDir).filter((n) => n.endsWith('.md')) : []);
  const sameFiles =
    actualCharFiles.size === expectedCharFiles.size &&
    [...actualCharFiles].every((name) => expectedCharFiles.has(name));
  if (!sameFiles) {
    if (strict) {
      throw new TrackingError('character snapshot files differ from tracking state');
    }
    const extraFiles = [...actualCharFiles].filter((name) => !expectedCharFiles.has(name)).sort();
    const missingFiles = [...expectedCharFiles].filter((name) => !actualCharFiles.has(name)).sort();
    const message =
      'character snapshot files differ from tracking state' +
      ` (extra: ${extraFiles.join(', ') || 'none'}; missing: ${missingFiles.join(', ') || 'none'};` +
      ' ask the author: absorb manual edits or rebuild from _tracking-state.json?)';
    driftWarnings.push({
      type: 'character_files_drift',
      extra_files: extraFiles,
      missing_files: missingFiles,
      message,
      prompt: 'Ask the author: absorb manually added/edited character views into state, or rebuild from _tracking-state.json?',
    });
    emit(`WARNING: ${message}`, { error: true });
  }
  const proseDir = path.join(path.resolve(String(project)), 'manuscript');
  if (isDir(proseDir) && isPlainObject(state.wordcount_records)) {
    const recordedChapters = Object.keys(state.wordcount_records)
      .map((k) => Number(k))
      .filter((n) => Number.isInteger(n) && n >= 1)
      .sort((a, b) => a - b);
    for (const chapter of recordedChapters) {
      const record = state.wordcount_records[String(chapter)];
      if (!record || typeof record.body_sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(record.body_sha256)) {
        continue;
      }
      let bodyPath = null;
      try {
        bodyPath = wordcountCore.findChapterFile(proseDir, chapter, { outline: false });
      } catch {
        bodyPath = null;
      }
      if (!bodyPath || !exists(bodyPath)) continue;
      let currentSha = null;
      try {
        currentSha = crypto.createHash('sha256').update(fs.readFileSync(bodyPath)).digest('hex');
      } catch {
        continue;
      }
      if (currentSha !== record.body_sha256) {
        const relFile = path.join('manuscript', path.basename(bodyPath)).replace(/\\/g, '/');
        const message =
          `Chapter ${chapter} manuscript (${path.basename(bodyPath)}) body_sha256 does not match the committed tracking record` +
          ` (recorded ${record.body_sha256.slice(0, 12)}..., current ${currentSha.slice(0, 12)}...;` +
          ' prose changed after commit; use storyctl.js chapter commit with mode=revision to recount and sync tracking)';
        driftWarnings.push({
          type: 'body_sha256_drift',
          chapter,
          file: relFile,
          recorded_sha256: record.body_sha256,
          current_sha256: currentSha,
          message,
          prompt: `Check the Chapter ${chapter} prose changes and run storyctl.js chapter commit (mode=revision) to recount and sync tracking.`,
        });
        emit(`WARNING: ${message}`, { error: true });
      }
    }
  }
  return state;
}

function recordPrefill(state, record) {
  const notes = [];
  const changes = [];
  for (const line of record.character_changes) {
    const parts = line.split(' | ');
    if (parts.length < 3) continue;
    changes.push({ name: parts[0], change: parts.slice(2).join(' | ') });
  }
  const snapshots = {};
  for (const item of changes) {
    if (Object.prototype.hasOwnProperty.call(state.characters, item.name)) {
      snapshots[item.name] = deepClone(state.characters[item.name]);
    }
  }

  const rows = (lines, current, label) => {
    const prefilled = [];
    for (const line of lines) {
      const parts = line.split(' | ');
      const identifier = parts[0];
      if (parts.length > 1 && parts[1] === 'delete current entry') {
        if (Object.prototype.hasOwnProperty.call(current, identifier)) {
          notes.push(`${label} ${identifier} was deleted in this chapter and re-registered later; no delete was prefilled, add it back if you really want to delete`);
        } else {
          prefilled.push({ action: 'delete', id: identifier });
        }
      } else if (Object.prototype.hasOwnProperty.call(current, identifier)) {
        const entry = { action: 'upsert' };
        for (const [k, v] of Object.entries(current[identifier])) {
          if (k !== 'updated_chapter' && k !== 'first_recorded_chapter') {
            entry[k] = deepClone(v);
          }
        }
        prefilled.push(entry);
      } else {
        notes.push(`${label} ${identifier} was deleted in a later chapter; nothing prefilled`);
      }
    }
    return prefilled;
  };

  const delta = {
    result: record.result,
    character_changes: changes,
    foreshadow_changes: rows(record.foreshadow_changes, state.foreshadow, 'Foreshadowing'),
    timeline_events: rows(record.timeline_events, state.timeline, 'Timeline event'),
    constraints: [...record.constraints],
    next_chapter_commitments: [...record.next_chapter_commitments],
    retired_context_items: [],
  };
  return { delta, snapshots, notes };
}

function entryShapes(chapter) {
  const snapshotShape = {};
  for (const k of SNAPSHOT_TEXT_FIELDS) snapshotShape[k] = 'One sentence';
  for (const k of SNAPSHOT_LIST_FIELDS) snapshotShape[k] = ['One sentence each'];
  return {
    'delta.character_changes[]': { name: 'Character name', change: 'One sentence: what changed in this chapter' },
    'delta.foreshadow_changes[]': {
      action: 'upsert (to remove the whole row write delete with only id)',
      id: 'F007',
      summary: 'One-sentence foreshadowing',
      planted_chapter: chapter,
      planned_resolution_chapter: 'Integer planned payoff chapter, or null if undecided',
      status: FORESHADOW_STATUSES.join('|'),
      importance: FORESHADOW_IMPORTANCE.join('|'),
    },
    'delta.timeline_events[]': {
      action: 'upsert (to remove the whole row write delete with only id)',
      id: 'E012',
      story_time: 'In-story time',
      objective_fact: 'What objectively happened',
      reader_knowledge: 'What the reader knows or believes right now',
      reveal_status: REVEAL_STATUSES.join('|'),
      reveal_chapter: `Integer reveal chapter when revealed or partial (no later than ${chapter}); null when hidden`,
      characters: ['Character name'],
    },
    'delta.retired_characters': ['Retired character name (string array; append only, and cannot update the same character in this chapter character_snapshots)'],
    'delta.retired_context_items': ['Original line of an old long-term constraint or continuity risk removed or reworded from context (string array)'],
    'character_snapshots.{Character name}': snapshotShape,
  };
}

function draftTransaction(project, chapter, { state = null, allowGap = false } = {}) {
  const st = state || loadState(project);
  const last = st.last_committed_chapter;
  if (allowGap) {
    requireCondition(chapter >= 1, `draft chapter must be >= 1`);
  } else {
    requireCondition(
      chapter >= 1 && chapter <= last + 1,
      `draft chapter must be between 1 and ${last + 1} (for an intentional gap, add --allow-gap)`
    );
  }
  const mode =
    chapter > last ||
    (allowGap && chapter > st.imported_through_chapter && !exists(deltaPath(trackingRoot(project), chapter)))
      ? 'append'
      : 'revision';
  let title = '';
  const titleRe = new RegExp(`^#{1,4}\\s*Chapter\\s+0*${chapter}\\b\\s*(?:[:\\-–—]\\s*)?(.+?)\\s*$`, 'im');
  try {
    const { outline } = wordcountCore.readChapterOutline(project, chapter);
    const match = titleRe.exec(outline);
    if (match) title = match[1].trim();
  } catch {
    const outlineDir = path.join(String(project), 'outline');
    if (isDir(outlineDir)) {
      const outlineRe = /^chapter-(\d+)(?:[-_].*)?\.md$/;
      const candidates = fs
        .readdirSync(outlineDir)
        .filter((n) => {
          const m = outlineRe.exec(n);
          return m && Number(m[1]) === chapter && n.endsWith('.md');
        })
        .sort();
      for (const name of candidates) {
        const match = titleRe.exec(fs.readFileSync(path.join(outlineDir, name), 'utf8'));
        if (match) {
          title = match[1].trim();
          break;
        }
      }
    }
  }
  const context = deepClone(st.context);
  const previousPosition = { story_time: context.position.story_time, scene: context.position.scene };
  let delta = {
    result: '',
    character_changes: [],
    foreshadow_changes: [],
    timeline_events: [],
    constraints: [],
    next_chapter_commitments: [],
    retired_context_items: [],
  };
  let snapshotsPrefill = {};
  let notes = [];
  let prefilled = false;
  if (mode === 'append') {
    delta.retired_characters = [];
    context.position.story_time = '';
    context.position.scene = '';
  } else {
    const record = parseChapterRecord(deltaPath(trackingRoot(project), chapter));
    if (record !== null) {
      prefilled = true;
      ({ delta, snapshots: snapshotsPrefill, notes } = recordPrefill(st, record));
      title = title || record.title;
      if (chapter === last) {
        delta.next_chapter_commitments = [...st.context.next_chapter_commitments];
      }
    }
  }
  const document = {
    schema_version: INPUT_SCHEMA_VERSION,
    mode,
    chapter,
    chapter_title: title,
    expected_state_revision: st.state_revision,
    delta,
    context: {
      position: context.position,
      long_term_constraints: context.long_term_constraints,
      active_character_names: context.active_character_names,
      continuity_risks: context.continuity_risks,
    },
    character_snapshots: snapshotsPrefill,
  };
  const snapshots = {};
  for (const name of context.active_character_names) {
    if (Object.prototype.hasOwnProperty.call(st.characters, name)) {
      snapshots[name] = st.characters[name];
    }
  }
  const extra = mode === 'revision' ? { notes, prefilled } : previousPosition;
  return { document, snapshots, extra };
}

function rebuildStaleDraft(document, existing, append, currentCharacters = []) {
  const items = (value) => (Array.isArray(value) ? value.filter((item) => typeof item === 'string') : []);
  const norm = (item) => item.replace(/\|/g, '\\|').trim().replace(/\s+/g, ' ');
  const notes = [
    `Revision number changed: context rebuilt from current state; filled delta${append ? ', new/retired constraints, ending position' : ''} merged`,
  ];
  for (const key of ['delta', 'character_snapshots']) {
    if (isPlainObject(existing[key])) {
      document[key] = existing[key];
    }
  }
  if (existing.chapter_title) {
    document.chapter_title = existing.chapter_title;
  }
  const oldContext = isPlainObject(existing.context) ? existing.context : {};
  const delta = isPlainObject(document.delta) ? document.delta : {};
  const context = document.context;
  const retired = new Set(items(delta.retired_context_items).map(norm));
  const leftOut = [];
  for (const key of ['long_term_constraints', 'continuity_risks']) {
    const current = new Set(context[key].map(norm));
    const extra = [];
    for (const item of items(oldContext[key])) {
      const k = norm(item);
      if (!current.has(k)) {
        current.add(k);
        extra.push(item);
      }
    }
    if (append) {
      context[key] = [...context[key].filter((item) => !retired.has(norm(item))), ...extra];
    } else {
      context[key] = context[key].filter((item) => !retired.has(norm(item)));
      leftOut.push(...extra);
    }
  }
  const snapshots = isPlainObject(document.character_snapshots) ? document.character_snapshots : {};
  let names = context.active_character_names;
  for (const name of items(oldContext.active_character_names)) {
    if (names.includes(name)) continue;
    if (append && Object.prototype.hasOwnProperty.call(snapshots, name)) {
      names.push(name);
    } else {
      leftOut.push(`active character ${name}`);
    }
  }
  const retiredChars = new Set(items(delta.retired_characters));
  names = names.filter((name) => !retiredChars.has(name));
  context.active_character_names = names;
  const known = new Set(currentCharacters);
  for (const name of Object.keys(snapshots)) {
    if (!known.has(name) && !names.includes(name)) {
      delete snapshots[name];
      leftOut.push(`character snapshot ${name}`);
    }
  }
  if (leftOut.length) {
    notes.push(
      'Items in the draft that are missing from current state were not carried back automatically (they may have been retired by another commit); add them back if this chapter really needs them: ' + leftOut.join('; ')
    );
  }
  const oldPosition = isPlainObject(oldContext.position) ? oldContext.position : {};
  const position = context.position;
  if (append) {
    for (const key of ['story_time', 'scene']) {
      if (typeof oldPosition[key] === 'string' && oldPosition[key].trim()) {
        position[key] = oldPosition[key];
      }
    }
  }
  const differs = [];
  for (const key of ['volume', 'volume_start_chapter']) {
    if (Object.prototype.hasOwnProperty.call(oldPosition, key) && oldPosition[key] !== position[key]) {
      differs.push(`${key}: draft has "${oldPosition[key]}", current state has "${position[key]}"`);
    }
  }
  if (differs.length) {
    notes.push(`Volume info differs from current state; kept current state, change back if this chapter really switches volumes (${differs.join('; ')})`);
  }
  const snapNames = Object.keys(snapshots);
  if (snapNames.length) {
    notes.push(`Carried character snapshots (${snapNames.join(', ')}) may have been changed by intermediate commits; check each against current_snapshots or snapshot_files`);
  }
  return notes.join('; ');
}

function prepareDraftSnapshots(project, chapter, allCharacters, activeNames) {
  const snapshotsDir = path.join(chapterWorkDir(project, chapter), 'snapshots');
  const expectedFiles = new Set(Object.keys(allCharacters).map((name) => `${name}.json`));
  if (isDir(snapshotsDir)) {
    for (const entry of fs.readdirSync(snapshotsDir)) {
      if (entry.endsWith('.json') && !expectedFiles.has(entry)) {
        fs.unlinkSync(path.join(snapshotsDir, entry));
      }
    }
    if (Object.keys(allCharacters).length === 0) {
      try {
        fs.rmdirSync(snapshotsDir);
      } catch {
        // ignore
      }
    }
  }
  const snapshotFiles = {};
  for (const [name, snap] of Object.entries(allCharacters)) {
    const target = path.join(snapshotsDir, `${name}.json`);
    writeIfChanged(target, jsonPayload(snap));
    snapshotFiles[name] = target;
  }
  const inline = {};
  const omitted = [];
  let usedBytes = 2;
  for (const name of [...new Set(activeNames)]) {
    if (!Object.prototype.hasOwnProperty.call(allCharacters, name)) continue;
    const entryBytes = byteSize(JSON.stringify({ [name]: allCharacters[name] }));
    if (usedBytes + entryBytes <= DRAFT_INLINE_SNAPSHOTS_MAX_BYTES) {
      inline[name] = allCharacters[name];
      usedBytes += entryBytes;
    } else {
      omitted.push(name);
    }
  }
  return { inline, snapshotFiles, omitted };
}

function parseCliArgs(argv) {
  if (!argv.length || argv[0] === '-h' || argv[0] === '--help') {
    return { help: argv.length > 0, error: argv.length === 0 ? 'command is required' : null };
  }
  if (argv[0] === '--init-example') {
    return { command: 'init-draft', project: null, input: null, chapter: null, out: null, force: false, strict: false, allowGap: false, initExample: true };
  }
  const command = argv[0];
  if (!['init', 'init-draft', 'commit', 'check', 'draft'].includes(command)) {
    return { error: `invalid command: ${command}` };
  }
  const args = {
    command,
    project: null,
    input: null,
    chapter: null,
    out: null,
    force: false,
    strict: false,
    allowGap: false,
    initExample: false,
  };
  for (let i = 1; i < argv.length; i += 1) {
    const token = argv[i];
    const readVal = (flag) => {
      if (token.includes('=')) return token.slice(token.indexOf('=') + 1);
      if (i + 1 >= argv.length) throw new Error(`${flag} requires a value`);
      return argv[++i];
    };
    try {
      if (token === '-h' || token === '--help') {
        return { help: true, command, error: null };
      } else if (command === 'init' && token === '--init-example') {
        args.initExample = true;
      } else if (token === '--project' || token.startsWith('--project=')) {
        args.project = readVal('--project');
      } else if ((command === 'init' || command === 'commit') && (token === '--input' || token.startsWith('--input='))) {
        args.input = readVal('--input');
      } else if (command === 'draft' && (token === '--chapter' || token.startsWith('--chapter='))) {
        const raw = readVal('--chapter');
        if (!/^-?\d+$/.test(raw)) return { error: `invalid --chapter: ${raw}` };
        args.chapter = Number(raw);
      } else if ((command === 'draft' || command === 'init-draft') && (token === '--out' || token.startsWith('--out='))) {
        args.out = readVal('--out');
      } else if (command === 'draft' && token === '--force') {
        args.force = true;
      } else if (command === 'init' && token === '--force') {
        return { error: '--force is only supported by draft; init never overwrites existing tracking state' };
      } else if (command === 'check' && token === '--strict') {
        args.strict = true;
      } else if ((command === 'commit' || command === 'draft') && token === '--allow-gap') {
        args.allowGap = true;
      } else {
        return { error: `unrecognized argument: ${token}` };
      }
    } catch (err) {
      return { error: err.message };
    }
  }
  if (command === 'init-draft' || (command === 'init' && args.initExample)) {
    return args;
  }
  if (!args.project) return { error: 'missing required --project' };
  if ((command === 'init' || command === 'commit') && !args.input) {
    return { error: 'missing required --input' };
  }
  if (command === 'draft' && args.chapter === null) {
    return { error: 'missing required --chapter' };
  }
  return args;
}

function main(argv = process.argv.slice(2)) {
  const args = parseCliArgs(argv);
  if (args.help) {
    process.stdout.write(
      'usage: node tracking_commit.js <command> --project DIR [options]\n' +
        '  init   --project DIR --input FILE | --init-example\n' +
        '  init-draft [--project DIR] [--out FILE]\n' +
        '  commit --project DIR --input FILE [--allow-gap]\n' +
        '  draft  --project DIR --chapter N [--out FILE] [--force] [--allow-gap]\n' +
        '  check  --project DIR [--strict]\n'
    );
    return 0;
  }
  if (args.error) {
    emit(`ERROR: ${args.error}`, { error: true });
    return 2;
  }
  if (args.command === 'init-draft' || (args.command === 'init' && args.initExample)) {
    let resolvedProject = null;
    if (args.project) {
      try {
        resolvedProject = wordcountCore.resolveBookDir(args.project);
      } catch {
        resolvedProject = path.resolve(String(args.project));
      }
    }
    const template = buildInitTemplate(resolvedProject);
    if (args.out) {
      atomicWriteText(args.out, `${JSON.stringify(template, null, 2)}\n`);
      emit(JSON.stringify({ draft: args.out, template }));
    } else {
      process.stdout.write(`${JSON.stringify(template, null, 2)}\n`);
    }
    return 0;
  }
  let result;
  const warnings = [];
  const driftWarnings = [];
  try {
    let project;
    try {
      project = wordcountCore.resolveBookDir(args.project);
    } catch (err) {
      if (err instanceof wordcountCore.WordcountError) throw new TrackingError(err.message);
      throw err;
    }
    if (args.command === 'draft') {
      const state = loadState(project);
      let { document, extra } = draftTransaction(project, args.chapter, { state, allowGap: args.allowGap });
      const allCharacters = state.characters;
      const previousPosition = document.mode === 'append' ? extra : {};
      const prefillNotes = document.mode === 'revision' ? extra.notes || [] : [];
      const recordPrefilled = document.mode === 'revision' ? Boolean(extra.prefilled) : false;
      const out = args.out || path.join(chapterWorkDir(project, args.chapter), 'tracking.json');
      fs.mkdirSync(path.dirname(out), { recursive: true });
      let refreshed = '';
      if (exists(out) && !args.force) {
        const existing = readJson(out);
        requireCondition(
          isPlainObject(existing) && existing.chapter === document.chapter && existing.mode === document.mode,
          `${out} already holds a draft for a different chapter or mode; pass --force to replace it`
        );
        if (existing.expected_state_revision === document.expected_state_revision) {
          document = existing;
          refreshed = 'Draft already exists with the same revision; kept as-is (add --force to overwrite and rebuild)';
          emit(`NOTE: ${out} already exists with the same revision; kept as-is; add --force to overwrite and rebuild`, { error: true });
        } else {
          refreshed = rebuildStaleDraft(
            document,
            existing,
            Object.keys(previousPosition).length > 0,
            Object.keys(allCharacters)
          );
        }
      }
      atomicWriteText(out, `${JSON.stringify(document, null, 1)}\n`);
      const rawActive = isPlainObject(document.context) ? document.context.active_character_names : [];
      const activeNames = Array.isArray(rawActive) ? rawActive.filter((n) => typeof n === 'string') : [];
      const { inline: snapshots, snapshotFiles, omitted: omittedSnapshots } = prepareDraftSnapshots(
        project,
        args.chapter,
        allCharacters,
        activeNames
      );
      let fill;
      if (document.mode === 'revision' && !recordPrefilled) {
        fill =
          `This is a revision, but the chapter record is missing or unreadable (tracking/chapter-records/chapter-${padChapter(args.chapter)}.md), so delta was not prefilled: ` +
          'write the full chapter record as it reads after revision (result, commitments, character changes, foreshadowing, timeline, constraints); omitted items will not enter the record. ' +
          'Set character snapshots, foreshadowing, and timeline to current values through the latest written chapter (existing core character snapshots are in snapshot_files); fulfilled long-term constraints/continuity risks can be removed from context with the original line in delta.retired_context_items (character retirement is still append-only). ' +
          'For prose edits, submit with story-long-write\'s storyctl.js chapter commit (it recounts and cleans up the chapter work directory). ' +
          'Do not look for the format in script sources or state files.';
      } else if (document.mode === 'revision') {
        fill =
          'This is a revision: delta is the full record of this chapter after revision, prefilled from the existing chapter record (foreshadowing and timeline use current values; ' +
          'core character snapshots from the record are in character_snapshots, other core character current snapshots are in snapshot_files). Edit item by item against the revised prose: keep what still holds, ' +
          'delete or rewrite what was overturned, add what is new; do not blank it and write only changes, omitted items will disappear from this chapter record. ' +
          'Set character snapshots, foreshadowing, and timeline to current values through the latest written chapter; fulfilled long-term constraints/continuity risks can be removed from context with the original line in delta.retired_context_items (character retirement is still append-only). ' +
          'For prose edits, submit with story-long-write\'s storyctl.js chapter commit (it recounts and cleans up the chapter work directory). ' +
          'Do not look for the format in script sources or state files.';
        if (prefillNotes.length) {
          fill += `Not prefilled: ${prefillNotes.join('; ')}.`;
        }
      } else {
        fill =
          'Fill only this chapter\'s changes in delta; the rest of context is already current. To retire a long-term constraint or continuity risk, remove it from context and put the original line in ' +
          'delta.retired_context_items; for core characters changed in this chapter, take the full current snapshot from current_snapshots (read the matching JSON in snapshot_files for large snapshots not inlined or long-absent returning characters), ' +
          'edit the whole snapshot, put it in character_snapshots, and write one sentence in character_changes. ' +
          'For multi-character climax chapters, if the chapter record approaches or exceeds 2048 bytes, trim in this order: first retired supporting characters and settled foreshadowing, keep current core changes. ' +
          'Write each kind of entry in the shapes format; do not look for the format in script sources or state files.';
      }
      if (omittedSnapshots.length) {
        fill =
          `Active characters (${omittedSnapshots.join(', ')}) have large snapshots not inlined to stdout; if changed this chapter, first read the matching JSON in snapshot_files and edit it, do not rewrite from scratch or you will lose existing items.` +
          fill;
      }
      const blank = !(document.context.position.story_time || document.context.position.scene);
      if (Object.keys(previousPosition).length > 0 && blank) {
        fill =
          'context.position story_time and scene are blank; fill the story time and scene where this chapter ends (the previous chapter ending is in ' +
          'previous_position; when switching volumes also change volume and volume_start_chapter).' +
          fill;
      }
      const payload = {
        draft: out,
        mode: document.mode,
        expected_state_revision: document.expected_state_revision,
        fill: `${refreshed ? `${refreshed}; add --force to rebuild from scratch.` : ''}${fill}`,
        limits_chars: DRAFT_LIMITS,
        shapes: entryShapes(args.chapter),
        current_snapshots: snapshots,
        snapshot_files: snapshotFiles,
      };
      if (omittedSnapshots.length) {
        payload.omitted_active_snapshots = omittedSnapshots;
      }
      if (Object.keys(previousPosition).length > 0) {
        payload.previous_position = previousPosition;
      }
      emit(JSON.stringify(payload));
      return 0;
    }
    if (args.command === 'init') {
      result = initialize(project, readJson(args.input), { warningsOut: warnings });
    } else if (args.command === 'commit') {
      result = applyTransaction(project, readJson(args.input), {
        allowGap: args.allowGap,
        warningsOut: warnings,
      });
    } else {
      result = checkProject(project, {
        strict: args.strict,
        warningsOut: warnings,
        driftWarningsOut: driftWarnings,
      });
    }
  } catch (err) {
    if (err instanceof TrackingError || (err && typeof err.code === 'string')) {
      emit(`ERROR: ${err.message}`, { error: true });
      return 2;
    }
    throw err;
  }
  const output = {
    last_committed_chapter: result.last_committed_chapter,
    state_revision: result.state_revision,
    warnings,
  };
  if (args.command === 'check') {
    output.drift_warnings = driftWarnings;
  }
  emit(JSON.stringify(output));
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  FORESHADOW_STATUSES,
  FORESHADOW_IMPORTANCE,
  REVEAL_STATUSES,
  CONTEXT_HEADINGS,
  TrackingError,
  _hooks,
  loadState,
  initialize,
  applyTransaction,
  checkProject,
  draftTransaction,
  main,
};
