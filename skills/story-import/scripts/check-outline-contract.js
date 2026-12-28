#!/usr/bin/env node
/**
 * Deterministic chapter-outline structural verifier for story-long-write (synced to story-import).
 *
 * Usage:
 *   node scripts/check-outline-contract.js --json [--strict] <outline paths...>
 *   node scripts/check-outline-contract.js --json [--strict] --project <book dir> --chapter N
 * Exit: 0 = pass (no hard failures; soft warnings allowed unless --strict),
 *       1 = blocking contract failures (or soft warnings under --strict),
 *       2 = invalid invocation.
 */

'use strict'

const fs = require('fs')
const path = require('path')
const {
  METRIC: CALIBER,
  parseTargetField: parseWordcountTarget,
  parseRangeField: parseWordcountRange,
  parseMetricField,
} = require('./wordcount_core.js')

const FIELD_NAMES = [
  ['Core event'], ['Word target'], ['Story arc'], ['Target emotion'],
  ['Protagonist goal / key choice'], ['Opening hook'], ['Payoff'],
]
const FIELDS = FIELD_NAMES.map((names) => names[0])
const SOFT_FIELD_NAMES = [
  ['Core event'], ['Story arc'], ['Opening hook'], ['Payoff'],
]
const SOFT_FIELDS = SOFT_FIELD_NAMES.map((names) => names[0])
const SUBSECTION_NAMES = [['How the chapter moves'], ['Plot threading'], ['Cast and relationships'], ['Beat sheet']]
const FIVE_ACT = ['Setup', 'Development', 'Turn', 'Climax', 'Ending']
const PLOT_HEADER_FIRST = /^(?:#|No\.?)$/i
const INTENT_FIELDS = ['Target emotion', 'Protagonist goal / key choice']
const REF_DIR_PREFIX = /^(?:settings|outline|tracking|manuscript|research|publishing|benchmarks)\//
const TEMPLATE_REFERENCES = ['references/flow-outline.md', 'references/outline-reverse-rules.md']
  .filter((rel) => fs.existsSync(path.join(__dirname, '..', rel)))

const parseWordcountCaliber = (text) => parseMetricField(text).ok

function fieldPattern(name) {
  const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`^\\s*[-*+]\\s*\\*{0,2}${escaped}\\*{0,2}\\s*:\\s*`, 'm')
}

function readUtf8(file) {
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile()) {
      return { ok: false, text: '', error: `Path is not a regular outline file (got a directory or special file): ${file}; pass a specific .md file path, or use --project <book dir> --chapter N` }
    }
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    return { ok: text.trim().length > 0, text }
  } catch (error) {
    return { ok: false, text: '', error: error.message }
  }
}

function makeCheck(id, ok, file, evidence, expected, repair, severity = 'blocking') {
  return { id, ok, severity, file, evidence, expected, references: TEMPLATE_REFERENCES, repair }
}

function parseTableRow(line) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null
  return trimmed.slice(1, -1).split('|').map((cell) => cell.replace(/\*\*/g, '').replace(/`/g, '').trim())
}

function isOriginalBackup(name) {
  return name.includes('_original_') || name.includes('_draft_')
}

function isRangeOutlineName(name) {
  return /^chapter-\d+[-–—~]\d+(?:[-_ ].*)?\.md$/.test(name)
}

function resolveBookRoot(file, projectRoot) {
  if (projectRoot) return path.resolve(projectRoot)
  const parent = path.dirname(path.resolve(file))
  return path.basename(parent) === 'outline' ? path.dirname(parent) : null
}

function hasExistingChapterProse(file, projectRoot) {
  const bookRoot = resolveBookRoot(file, projectRoot)
  const name = path.basename(file)
  if (isRangeOutlineName(name)) return false
  const chMatch = name.match(/^chapter-0*(\d+)(?:[-_ ].*)?\.md$/)
  if (!bookRoot || !chMatch) return false
  const wanted = Number(chMatch[1])
  if (!Number.isInteger(wanted) || wanted < 1) return false
  const proseDir = path.join(bookRoot, 'manuscript')
  try {
    return fs.readdirSync(proseDir).some((entry) => {
      if (isOriginalBackup(entry)) return false
      const match = entry.match(/^chapter-0*(\d+)(?:[-_ ].*)?\.md$/)
      if (!match || Number(match[1]) !== wanted) return false
      try { return fs.statSync(path.join(proseDir, entry)).isFile() } catch { return false }
    })
  } catch {
    return false
  }
}

function checkSettingRefs(text, name, file, projectRoot) {
  const bookRoot = resolveBookRoot(file, projectRoot)
  if (!bookRoot) {
    return makeCheck('outline.setting-refs-exist', true, name, 'Could not locate the book directory; skipped', 'Every project file referenced by the outline exists', 'No fix needed.', 'advisory')
  }
  const refs = new Set()
  const pattern = /`([^`\n]+?\.md)[^`\n]*`/g
  let match
  while ((match = pattern.exec(text)) !== null) {
    const token = match[1].trim().replace(/\\/g, '/')
    if (token.includes('{') || token.includes('}')) continue
    if (REF_DIR_PREFIX.test(token) || /^\.{1,2}\//.test(token)) refs.add(token)
  }
  const missing = []
  for (const token of refs) {
    const base = /^\.{1,2}\//.test(token) ? path.dirname(path.resolve(file)) : bookRoot
    try { if (!fs.statSync(path.resolve(base, token)).isFile()) missing.push(token) } catch { missing.push(token) }
  }
  return makeCheck(
    'outline.setting-refs-exist', missing.length === 0, name,
    missing.length ? `Referenced paths are not readable files: ${missing.join(', ')}` : `${refs.size} in-project references all exist`,
    'Every project .md file referenced by the outline really exists',
    'Check the reference path: if the setting is settled, create the missing file through the usual three-tier process or fix the path; if it is a tentative idea, it may stay.',
    'advisory'
  )
}

function extractChapterSlice(text, chapter) {
  const lines = text.split(/\r?\n/)
  const targetRe = new RegExp(`^#{2,3}\\s*Chapter\\s+0*${chapter}(?:[:\\s]|$)`, 'i')
  const anyChapterRe = /^#{2,3}\s*Chapter\s+0*\d+(?:[:\s]|$)/i
  const start = lines.findIndex((line) => targetRe.test(line))
  if (start === -1) return null
  let end = lines.length
  for (let i = start + 1; i < lines.length; i += 1) {
    if (anyChapterRe.test(lines[i])) {
      end = i
      break
    }
  }
  return lines.slice(start, end).join('\n')
}

function verify(file, projectRoot = null, options = {}) {
  const strict = Boolean(options && options.strict)
  const chapter = options && options.chapter ? Number(options.chapter) : null
  const name = path.basename(file)
  const read = readUtf8(file)
  const checks = [makeCheck(
    'outline.readable', read.ok, name,
    read.ok ? 'File exists and is non-empty' : (read.error || 'File is empty'),
    'Outline file exists and is non-empty', 'Only create the missing outline file; do not modify other chapters in the batch.',
    'blocking'
  )]
  if (!read.ok) return report(file, checks, {}, { strict })
  let text = read.text
  if (chapter && options.fromRangeFile) {
    const slice = extractChapterSlice(read.text, chapter)
    if (slice === null) {
      checks.push(makeCheck(
        'outline.chapter-slice-found', false, name,
        `Range outline ${name} has no section for chapter ${chapter}`,
        `Range outline must include a "## Chapter ${chapter}" or "### Chapter ${chapter}" section`,
        `Add a chapter ${chapter} section to ${name}, or create a single-chapter file chapter-${String(chapter).padStart(3, '0')}.md.`,
        'blocking'
      ))
      return report(file, checks, {}, { strict })
    }
    text = slice
  }

  const missingSoftFields = SOFT_FIELD_NAMES.filter((names) => !names.some((f) => fieldPattern(f).test(text))).map((names) => names[0])
  checks.push(makeCheck(
    'outline.required-fields', missingSoftFields.length === 0, name,
    missingSoftFields.length ? `Missing optional/regular fields: ${missingSoftFields.join(', ')}` : `${SOFT_FIELDS.length} regular fields present`,
    `Fill in the regular fields from the canonical template: ${SOFT_FIELDS.join(', ')}; when unknown, write [TBD]`,
    'Check the missing fields: fill them in or write [TBD] when needed; if the chapter intentionally omits one, keep it after confirming.',
    'advisory'
  ))

  const missingIntent = []
  const hollowIntent = []
  for (const field of INTENT_FIELDS) {
    const match = text.match(new RegExp(`^\\s*[-*+]\\s*\\*{0,2}${field.replace('/', '\\/')}\\*{0,2}\\s*:\\s*(.*)$`, 'm'))
    if (!match) {
      missingIntent.push(field)
    } else if (match[1].replace(/\[(?:TBD|To be filled)\]/i, '').replace(/\{[^}]*\}/g, '').replace(/[\s,.;]+/g, '').length === 0) {
      hollowIntent.push(field)
    }
  }
  const intentProblems = []
  if (missingIntent.length) intentProblems.push(`Missing core intent fields: ${missingIntent.join(', ')}`)
  if (hollowIntent.length) intentProblems.push(`Placeholder only, no real content: ${hollowIntent.join(', ')}`)
  checks.push(makeCheck(
    'outline.intent-fields-substantive', intentProblems.length === 0, name,
    intentProblems.length ? intentProblems.join('; ') : 'Target emotion and protagonist goal / key choice both have real content',
    'Target emotion states the before → after shift; Protagonist goal / key choice states what the chapter wants and the judgment that must be made. Both are required and do not accept [TBD]',
    'Fill in both fields with this chapter\'s actual emotional shift and actual trade-off; leave the other fields alone.',
    'blocking'
  ))

  const missingSubs = SUBSECTION_NAMES
    .filter((names) => !names.some((sub) => new RegExp(`^#{3,4}\\s*${sub}`, 'm').test(text)))
    .map((names) => names[0])
  checks.push(makeCheck(
    'outline.subsections', missingSubs.length === 0, name,
    missingSubs.length ? `Missing subsections: ${missingSubs.join(', ')}` : 'All four subsections present',
    'Include the four subsections How the chapter moves / Plot threading / Cast and relationships / Beat sheet',
    'Check whether necessary information is missing; if only the subsection title was customized and the content is complete, keep it after confirming.',
    'advisory'
  ))

  const missingActs = FIVE_ACT.filter((act) => !fieldPattern(act).test(text))
  checks.push(makeCheck(
    'outline.five-act', missingActs.length === 0, name,
    missingActs.length ? `"How the chapter moves" is missing: ${missingActs.join(', ')}` : '"How the chapter moves" has all five beats',
    'Write Setup / Development / Turn / Climax / Ending under "How the chapter moves"',
    'Check whether the chapter progression is complete; transitional or slice-of-life chapters may legitimately skip a strict five-part structure.',
    'advisory'
  ))

  let header = null
  for (const line of text.split(/\r?\n/)) {
    const cells = parseTableRow(line)
    if (cells && cells.length >= 3 && cells.length <= 5 && PLOT_HEADER_FIRST.test(cells[0])) {
      header = cells
      break
    }
  }
  const extraColumnsOk = (extra) => {
    const kinds = extra.map((cell) => (/resolution/i.test(cell) ? 'res' : (/boundary|scope/i.test(cell) ? 'bound' : null)))
    return !kinds.includes(null) && new Set(kinds).size === kinds.length && (!kinds.includes('bound') || kinds[kinds.length - 1] === 'bound')
  }
  const headerOk = Boolean(header) && /purpose|function/i.test(header[2]) && extraColumnsOk(header.slice(3))
  checks.push(makeCheck(
    'outline.plotpoint-table', headerOk, name,
    header ? `Header: ${header.join(' | ')}` : 'No | # | Beat | Purpose | header found',
    'Beat sheet uses a three-column table: # / Beat (who does what) / Purpose (also accepts legacy Resolution and Scope columns)',
    'Check whether the beats are clear and actionable; normalize to a three-column table if needed, or keep the current format if it is already clear.',
    'advisory'
  ))

  checks.push(checkSettingRefs(text, name, file, projectRoot))

  const hasProse = hasExistingChapterProse(file, projectRoot)
  const [minTarget, maxTarget] = hasProse ? [1, 500000] : [500, 20000]
  const targetParse = parseWordcountTarget(text)
  const rangeParse = parseWordcountRange(text)
  const target = targetParse.value
  const caliberOk = parseWordcountCaliber(text)
  const targetLabel = {
    ok: target, missing: 'not recognized',
    invalid: `unrecognized format (${targetParse.raw.join(', ')})`,
    conflict: `multiple different values (${targetParse.raw.join(', ')})`,
  }[targetParse.status]
  const rangeLabel = rangeParse.status === 'invalid'
    ? `; invalid Word range format (${rangeParse.raw.join(', ')})`
    : (rangeParse.value ? `; Word range: ${rangeParse.value.min}-${rangeParse.value.max}` : '')
  checks.push(makeCheck(
    'outline.wordcount-target',
    targetParse.status === 'ok' && target >= minTarget && target <= maxTarget && caliberOk && rangeParse.status !== 'invalid',
    name,
    `Word target: ${targetLabel}; Word metric (optional, must be ${CALIBER} when written): ${caliberOk ? 'valid' : 'invalid'}${rangeLabel}`,
    `Word target is a positive integer from ${minTarget} to ${maxTarget}; Word metric is optional and can only be ${CALIBER}; when the author gives a min-max pair, add a separate line "Word range: 2000-2600"`,
    'Only fill in Word target and Word range, or remove the malformed Word metric line; do not change the beat sheet.',
    'blocking'
  ))

  return report(file, checks, {
    wordcount: { target, target_status: targetParse.status, range: rangeParse.value, range_status: rangeParse.status },
  }, { strict })
}

function toScopeItem({ id, severity, file, evidence, expected, references, repair }) {
  return { id, severity, file, evidence, expected, references, repair }
}

function report(file, checks, extra = {}, options = {}) {
  const strict = Boolean(options && options.strict)
  const hardFailures = checks.filter((check) => !check.ok && check.severity === 'blocking')
  const softWarnings = checks.filter((check) => !check.ok && check.severity === 'advisory')
  const findings = [...hardFailures, ...softWarnings]
  const failures = strict ? findings : hardFailures
  return {
    schema_version: 1,
    verifier: 'story-long-write.outline-contract',
    file: path.resolve(file),
    strict,
    ok: failures.length === 0,
    status: failures.length > 0 ? 'fail' : (softWarnings.length > 0 ? 'warn' : 'pass'),
    ...extra,
    checks,
    hard_failures: hardFailures,
    soft_warnings: softWarnings,
    findings,
    failures,
    advisories: softWarnings,
    repair_scope: failures.map(toScopeItem),
    review_scope: softWarnings.map(toScopeItem),
  }
}

function resolveChapter(project, chapter) {
  const dir = path.join(project, 'outline')
  let entries
  try { entries = fs.readdirSync(dir) } catch (error) { return { error: `Unable to read ${dir}: ${error.message}` } }
  const wanted = Number(chapter)
  const hit = entries.find((entry) => {
    if (isOriginalBackup(entry) || isRangeOutlineName(entry)) return false
    const match = entry.match(/^chapter-0*(\d+)(?:[-_ ].*)?\.md$/)
    return match && Number(match[1]) === wanted
  })
  if (hit) return { file: path.join(dir, hit), fromRangeFile: false }
  const rangeHit = entries.find((entry) => {
    if (isOriginalBackup(entry)) return false
    const match = entry.match(/^chapter-0*(\d+)[-–—~]0*(\d+)(?:[-_ ].*)?\.md$/)
    if (!match) return false
    const start = Number(match[1])
    const end = Number(match[2])
    return Number.isInteger(start) && Number.isInteger(end) && start <= wanted && wanted <= end
  })
  return rangeHit
    ? { file: path.join(dir, rangeHit), fromRangeFile: true }
    : { error: `No outline for chapter ${wanted} under ${dir}` }
}

function parseArgs(argv) {
  const files = []
  let project = null
  let chapter = null
  let strict = false
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--json') continue
    if (arg === '--strict') { strict = true; continue }
    if (arg === '--project' || arg === '--chapter') {
      if (index + 1 >= argv.length || argv[index + 1].startsWith('--')) return null
      if (arg === '--project') project = argv[++index]
      else chapter = argv[++index]
      continue
    }
    if (arg.startsWith('--')) return null
    files.push(arg)
  }
  if (project || chapter) {
    if (!project || !chapter || files.length || !/^\d+$/.test(chapter)) return null
    return { project, chapter, strict }
  }
  return files.length ? { files, strict } : null
}

const USAGE = 'Usage: node scripts/check-outline-contract.js --json [--strict] <outline paths...> | --json [--strict] --project <book dir> --chapter N\n'

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE)
    return 0
  }
  const parsed = parseArgs(argv)
  if (!parsed) {
    process.stderr.write(USAGE)
    return 2
  }
  let targets = parsed.files
  let fromRangeFile = false
  if (!targets) {
    const resolved = resolveChapter(parsed.project, parsed.chapter)
    if (resolved.error) { process.stderr.write(`${resolved.error}\n`); return 2 }
    targets = [resolved.file]
    fromRangeFile = Boolean(resolved.fromRangeFile)
  }
  const reports = targets.map((file) =>
    verify(file, parsed.project || null, { strict: parsed.strict, chapter: parsed.chapter, fromRangeFile })
  )
  process.stdout.write(`${JSON.stringify(reports.length === 1 ? reports[0] : reports, null, 2)}\n`)
  return reports.every((entry) => entry.ok) ? 0 : 1
}

if (require.main === module) process.exitCode = main(process.argv.slice(2))

module.exports = { verify, parseWordcountTarget, parseWordcountRange, FIELDS, FIELD_NAMES, SOFT_FIELDS, SOFT_FIELD_NAMES, FIVE_ACT }
