#!/usr/bin/env node
/**
 * Phase 2 deterministic contract verifier for story-short-write.
 *
 * This script is intentionally mechanical: it checks whether the two Phase 2
 * artifacts expose the fields and table shape required by the skill. It does
 * not pretend to judge story quality or whether a reference was genuinely
 * understood.
 *
 * Usage: node scripts/check-phase2-contract.js --json [--strict] [project-dir]
 * Exit: 0 = pass (no hard failures; soft warnings allowed unless --strict),
 *       1 = blocking contract failures (or soft warnings under --strict),
 *       2 = invalid invocation.
 */

'use strict'

const fs = require('fs')
const path = require('path')
const { listGenrePacks, resolveGenreSelection } = require('./slice-genre-pack.js')

// Find outline columns by name, not position. The first name is current; the rest are accepted alternates.
const OUTLINE_COLUMNS = [
  { role: 'stage', names: ['Where in the story', 'Story section / function'] },
  { role: 'progress', names: ['What happens in this section', 'Plot progression', 'Sub-events (3–5)'] },
  { role: 'emotion', names: ['Emotion'] },
  { role: 'hook', names: ['Section ending', 'Ending hook'] },
  { role: 'words', names: ['Word target'] },
]
const OPTIONAL_COLUMNS = ['Main event', 'Character / relationship change', 'Cause and effect', 'Causal chain', 'What the reader learns', 'Foreshadowing / objects', 'What drives this section', 'What dialogue changes', 'Scene type', 'Dialogue function', 'Motion / stillness', 'Dialogue density']
const OUTLINE_HEADERS = OUTLINE_COLUMNS.map((column) => column.names[0])
const STAGE_NAMES = OUTLINE_COLUMNS[0].names

function cleanCell(value) {
  return value.replace(/\*\*/g, '').replace(/`/g, '').trim()
}

function parseTableLine(line) {
  const trimmed = line.trim()
  if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) return null
  return trimmed.slice(1, -1).split('|').map(cleanCell)
}

function isSeparatorRow(cells) {
  return cells.length > 0 && cells.every((cell) => /^:?-{3,}:?$/.test(cell))
}

function readUtf8(file) {
  try {
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    return { ok: text.trim().length > 0, text }
  } catch (error) {
    return { ok: false, text: '', error: error.message }
  }
}

function makeCheck(id, ok, file, evidence, expected, references, repair, severity = 'blocking') {
  return { id, ok, severity, file, evidence, expected, references, repair }
}

function verify(projectDir, options = {}) {
  const strict = Boolean(options && options.strict)
  const project = path.resolve(projectDir)
  const primarySettings = path.join(project, 'setting.md')
  const altSettings = path.join(project, 'genre-and-outline.md')
  const settingsName = fs.existsSync(primarySettings)
    ? 'setting.md'
    : (fs.existsSync(altSettings) ? 'genre-and-outline.md' : 'setting.md')
  const settingsFile = path.join(project, settingsName)
  const outlineFile = path.join(project, 'section-outline.md')
  const settingsRead = readUtf8(settingsFile)
  const outlineRead = readUtf8(outlineFile)
  const checks = []

  checks.push(makeCheck(
    'phase2.settings-readable',
    settingsRead.ok,
    settingsName,
    settingsRead.ok ? 'File exists and is non-empty' : (settingsRead.error || 'File is empty'),
    'A non-empty setting.md (or genre-and-outline.md) exists in the project directory',
    ['SKILL.md'],
    'Only create or complete setting.md (or genre-and-outline.md); do not change the accepted section-outline.md.',
    'blocking'
  ))
  checks.push(makeCheck(
    'phase2.outline-readable',
    outlineRead.ok,
    'section-outline.md',
    outlineRead.ok ? 'File exists and is non-empty' : (outlineRead.error || 'File is empty'),
    'A non-empty section-outline.md exists in the project directory',
    ['SKILL.md'],
    'Only create or complete section-outline.md; do not change the accepted setting.md.',
    'blocking'
  ))

  if (!settingsRead.ok || !outlineRead.ok) return report(project, checks, { strict })

  const settings = settingsRead.text
  const outline = outlineRead.text
  const isImportedSettings = /^#{1,6}[ \t]*How the written part reads\b/im.test(settings)
  const isImportedPartial = isImportedSettings && /\b(?:half[- ]written|partial|in progress)\b/i.test(settings)
  const isImportedOrLegacySettings =
    isImportedSettings || /^#{1,6}[ \t]*Phase 2 Design Check\b/im.test(settings)

  const platformMatch = settings.match(/Target platform\s*:\s*(Amazon Kindle Short Reads|Kindle Short Reads|Amazon KDP|Wattpad|Ream|Substack|Royal Road|magazine|anthology|Undecided|Not decided|TBD)/i)
  checks.push(makeCheck(
    'phase2.platform-declared',
    Boolean(platformMatch),
    settingsName,
    platformMatch ? `Target platform: ${platformMatch[1]}` : 'No recognized target platform field found',
    'Recommend one of: Amazon Kindle Short Reads / Wattpad / Ream / Substack / Royal Road / magazine / anthology / Undecided',
    ['SKILL.md'],
    'Review target platform: keep a self-chosen other platform if confirmed; otherwise add it under Basics in setting.md.',
    'advisory'
  ))

  const genrePacks = listGenrePacks()
  const genreNames = genrePacks.map((pack) => pack.name)
  const genreSelection = resolveGenreSelection(settings, genrePacks)
  const pendingImport = isImportedSettings && /^\[(?:to be filled|tbd)\]$/i.test(genreSelection.value)
  const genreOk = genreSelection.ok || pendingImport
  const genreEvidence = genreSelection.ok ? `Genre pack: ${genreSelection.pack.name}`
    : pendingImport ? 'Imported short story genre marked [to be filled]; re-select an official pack slug before continuing'
    : `Genre pack needs re-selection: ${genreSelection.message} Fill in one official pack slug.`
  checks.push(makeCheck(
    'phase2.genre-reference-declared',
    genreOk,
    settingsName,
    genreEvidence,
    `In "Story notes", write "Genre pack: <slug>" (${genreNames.join(' / ')}; if no specific pack fits, choose "general-short")`,
    ['SKILL.md', 'references/genre-styles/*.md'],
    'Re-select by main conflict, reader expectations and ending, update "Genre pack:". If no specific pack fits, choose "general-short".',
    'advisory'
  ))

  const section = settings.match(/^#{2,6}[ \t]*Tropes used[^\n]*\n([\s\S]*?)(?=^#{1,6}[ \t]|(?![\s\S]))/m)
  let moves = []
  if (section) {
    moves = section[1].split(/\r?\n/)
      .map((line) => line.match(/^[ \t]*[-*][ \t]+(.+)$/))
      .filter(Boolean)
      .map((match) => match[1].trim())
      .filter((item) => item && !/^\[?(?:to be filled|tbd)\]?$/i.test(item) && !/^Reference structure/i.test(item))
  }
  checks.push(makeCheck(
    'phase2.genre-moves-declared',
    moves.length >= 2 && moves.length <= 3,
    settingsName,
    moves.length ? `Found ${moves.length} tropes` : 'No entries under "Tropes used"',
    'Write 2-3 entries under "Tropes used", one per line',
    ['SKILL.md'],
    'Review trope count: adjust to 2-3 entries if converging or filling gaps; confirm and keep deliberate variance.',
    'advisory'
  ))

  const villainSkipped = /Antagonist\s*:\s*(?:None|No|Not applicable|N\/A)\s*\([^)]+\)/i.test(settings)
  const villainFields = ['Identity', 'Motivation', 'Method', 'Fatal weakness', 'Comeuppance']
  const missingVillainFields = villainFields.filter((field) => !new RegExp(`(?:^|\\n)\\s*[-*]?\\s*${field}\\s*:`, 'i').test(settings))
  const villainOk = villainSkipped || missingVillainFields.length === 0
  checks.push(makeCheck(
    'phase2.villain-contract',
    villainOk,
    settingsName,
    villainSkipped ? 'Antagonist marked not applicable' : (villainOk ? 'All five antagonist fields present' : `Missing fields: ${missingVillainFields.join(', ')}`),
    'If there is no antagonist, write "Antagonist: None (reason)"; otherwise fill Identity, Motivation, Method, Fatal weakness, Comeuppance',
    ['SKILL.md'],
    'Review antagonist notes: fill missing fields when there is a real antagonist; keep a plain-language no-antagonist note if confirmed.',
    'advisory'
  ))

  const placeholderFields = ['Working title', 'Word target', 'Target platform', 'Target emotion', 'Genre pack', 'Genre', 'Tropes used', 'Antagonist', 'Identity', 'Motivation', 'Method', 'Fatal weakness', 'Comeuppance', 'Twist type', 'Twist section', 'Paywall point']
  const fieldLine = new RegExp(`^[ \\t]*[-*]?[ \\t]*(?:${placeholderFields.join('|')})[ \\t]*:`, 'i')
  let inMoves = false
  const placeholderLines = []
  settings.split(/\r?\n/).forEach((text, index) => {
    if (/^#{1,6}[ \t]/.test(text)) inMoves = /Tropes used/i.test(text)
    const watched = fieldLine.test(text) || (inMoves && /^[ \t]*[-*][ \t]/.test(text))
    if (watched && /\{[^}]*\}/.test(text)) placeholderLines.push({ line: index + 1, text })
  })
  checks.push(makeCheck(
    'phase2.no-template-placeholders',
    placeholderLines.length === 0,
    settingsName,
    placeholderLines.length ? `Lines still containing template placeholders: ${placeholderLines.map((entry) => entry.line).join(', ')}` : 'Story notes and Tropes used have no unfilled {} placeholders',
    'Story notes and "Tropes used" contain actual design content, not leftover {} template placeholders',
    ['SKILL.md'],
    'Only replace the placeholders on the reported lines with this story\'s design; do not rewrite other fields.',
    'blocking'
  ))

  const lines = outline.split(/\r?\n/)
  let headerAt = -1
  let headerCells = null
  for (let index = 0; index < lines.length; index++) {
    const cells = parseTableLine(lines[index])
    if (cells && STAGE_NAMES.includes(cells[0])) {
      headerAt = index
      headerCells = cells
      break
    }
  }
  const column = {}
  const unknownCells = []
  const duplicateRoles = []
  if (headerCells) {
    headerCells.forEach((cell, index) => {
      const spec = OUTLINE_COLUMNS.find((item) => item.names.includes(cell))
      if (spec) {
        if (spec.role in column) duplicateRoles.push(cell)
        else column[spec.role] = index
      } else if (!OPTIONAL_COLUMNS.includes(cell)) {
        unknownCells.push(cell)
      }
    })
  }
  const missingColumns = OUTLINE_COLUMNS.filter((item) => !(item.role in column)).map((item) => item.names[0])
  const legacyHeader = Boolean(headerCells) && headerCells.some((cell) =>
    OUTLINE_COLUMNS.some((item) => item.names.indexOf(cell) > 0))
  const coreHeaderOk = Boolean(headerCells) && missingColumns.length === 0 && duplicateRoles.length === 0
  let headerEvidence = `No Markdown table found starting with "${STAGE_NAMES[0]}"`
  if (headerCells) {
    const problems = []
    if (missingColumns.length) problems.push(`Missing columns: ${missingColumns.join(', ')}`)
    if (duplicateRoles.length) problems.push(`Duplicate columns: ${duplicateRoles.join(', ')}`)
    headerEvidence = `Header ${headerCells.length} columns: ${headerCells.join(' | ')}` +
      (problems.length ? `; ${problems.join('; ')}` : (legacyHeader ? ' (legacy column name, accepted)' : ''))
  }
  checks.push(makeCheck(
    'phase2.outline-header',
    coreHeaderOk,
    'section-outline.md',
    headerEvidence,
    `Header contains these five columns: ${OUTLINE_HEADERS.join(' | ')}; other columns are optional`,
    ['SKILL.md'],
    'Fix only missing or duplicate core columns in the header; do not change established plot content in the rows.',
    'blocking'
  ))
  checks.push(makeCheck(
    'phase2.outline-custom-columns',
    unknownCells.length === 0,
    'section-outline.md',
    unknownCells.length ? `Custom/unregistered columns: ${unknownCells.join(', ')}` : 'No unregistered custom columns in the header',
    `Standard columns are ${OUTLINE_HEADERS.join(' | ')} plus known optional columns`,
    ['SKILL.md'],
    'Review custom columns: keep a deliberate helper column if aligned on every row; otherwise rename it to a standard column.',
    'advisory'
  ))

  const rows = []
  if (headerAt >= 0) {
    for (let index = headerAt + 1; index < lines.length; index++) {
      const cells = parseTableLine(lines[index])
      if (!cells) {
        if (rows.length) break
        continue
      }
      if (isSeparatorRow(cells)) continue
      rows.push({ line: index + 1, cells })
    }
  }
  const width = headerCells ? headerCells.length : 0
  const rowShapeFailures = rows.filter((row) => row.cells.length !== width)
  checks.push(makeCheck(
    'phase2.outline-data-rows',
    rows.length > 0 && rowShapeFailures.length === 0,
    'section-outline.md',
    rows.length === 0 ? 'No data rows under the header' : (rowShapeFailures.length ? `Rows with wrong column count: ${rowShapeFailures.map((row) => row.line).join(', ')}` : `Found ${rows.length} sections, all rows match header width`),
    'At least one data row under the header, each row matching the header column count',
    ['SKILL.md'],
    'Only fill missing sections or fix misaligned columns on reported rows.',
    'blocking'
  ))

  const shapedRows = coreHeaderOk ? rows.filter((item) => item.cells.length === width) : []
  const cell = (row, role) => (role in column ? (row.cells[column[role]] || '') : '')

  const emptyProgress = shapedRows.filter((row) => !cell(row, 'progress').trim()).map((row) => row.line)
  checks.push(makeCheck(
    'phase2.outline-subevents',
    shapedRows.length > 0 && emptyProgress.length === 0,
    'section-outline.md',
    emptyProgress.length
      ? `Rows with empty "What happens in this section": ${emptyProgress.join(', ')}`
      : (shapedRows.length ? `All ${shapedRows.length} sections describe what happens` : 'Header or row width is invalid; see the two checks above'),
    'Each section states what happens in one or more sentences; no fixed count',
    ['SKILL.md'],
    'Only fill "What happens in this section" on reported rows; do not rewrite other columns or sections, and do not pad the event count.',
    'blocking'
  ))

  const targetLine = ((settings.match(/Word target\s*:[^\n]*/i) || [''])[0]).replace(/,/g, '')
  const targetMatch = targetLine.match(/Word target\s*:\s*(?:about|approx\.?|~)?\s*(\d+)\s*(?:words?)?\s*(?:[-–—~]|\bto\b)\s*(\d+)\s*words?/i) ||
    targetLine.match(/Word target\s*:\s*(?:about|approx\.?|~)?\s*(\d+)\s*(?:words?)?/i)
  const toNumber = (value) => Number(String(value).replace(/,/g, ''))
  const targetLow = targetMatch ? toNumber(targetMatch[1]) : null
  const targetHigh = targetMatch && targetMatch[2] !== undefined ? toNumber(targetMatch[2]) : targetLow
  const statedTarget = targetLow
  const rowTargets = shapedRows.map((row) => {
    const match = cell(row, 'words').match(/([\d,]+)/)
    return match ? Number(match[1].replace(/,/g, '')) : null
  })
  const targetSum = rowTargets.every((value) => Number.isFinite(value))
    ? rowTargets.reduce((sum, value) => sum + value, 0)
    : null
  const isRange = targetHigh !== null && targetHigh !== targetLow
  const targetPendingOnImport = isImportedPartial && /\[(?:to be filled|tbd)\]/i.test(targetLine)
  const statedTargetOk = targetPendingOnImport ||
    (statedTarget !== null && statedTarget >= 1000 && targetHigh <= 200000 && targetHigh >= targetLow)
  checks.push(makeCheck(
    'phase2.target-wordcount',
    statedTargetOk,
    settingsName,
    targetPendingOnImport
      ? 'Word target on imported partial is marked [to be filled]; confirm during continuation planning'
      : (statedTarget === null ? 'Word target missing or unparseable' : `Setting target: ${isRange ? `${targetLow}-${targetHigh}` : statedTarget} words`),
    'setting.md Word target is a positive integer or range (low <= high) between 1,000 and 200,000 words',
    ['SKILL.md'],
    'Only add or correct a parseable Word target under Basics in setting.md.',
    'blocking'
  ))

  const targetSumOk = statedTargetOk && shapedRows.length > 0 && shapedRows.length === rows.length && targetSum !== null &&
    (isImportedPartial
      ? (targetPendingOnImport || targetSum <= targetHigh * 1.05)
      : (isRange
        ? targetSum >= targetLow && targetSum <= targetHigh
        : Math.abs(targetSum - statedTarget) <= statedTarget * 0.05))
  checks.push(makeCheck(
    'phase2.target-word-sum',
    targetSumOk,
    `${settingsName}, section-outline.md`,
    isImportedPartial
      ? `Imported partial outline total: ${targetSum === null ? 'contains non-numeric target' : `${targetSum} words`} (full-story target: ${targetPendingOnImport ? '[to be filled]' : (isRange ? `${targetLow}-${targetHigh}` : statedTarget)})`
      : `Setting target: ${statedTarget === null ? 'unparseable' : (isRange ? `${targetLow}-${targetHigh}` : statedTarget)} words; outline total: ${targetSum === null ? 'contains non-numeric target' : `${targetSum} words`}`,
    'Aim for parseable Word target per row; range totals should fall inside the range, single targets within 5%',
    ['SKILL.md'],
    'Review per-section word targets: adjust allocation if far off; do not add or remove plot just to hit the number.',
    'advisory'
  ))

  const reversalMatch = settings.match(/Twist section\s*:\s*Section\s*(\d+)/i)
  const noReversal = /Twist type\s*:\s*No twist/i.test(settings) &&
    /Twist section\s*:\s*Not applicable(?:\s*\([^)]*\))?/i.test(settings)
  let reversalOk = false
  let reversalEvidence = 'No "Twist section: Section X of Y" found'
  if (noReversal) {
    reversalOk = true
    reversalEvidence = 'Twist type is No twist, and position is marked Not applicable with a reason'
  } else if (reversalMatch) {
    const reveal = Number(reversalMatch[1])
    reversalOk = reveal >= 1 && reveal <= rows.length
    reversalEvidence = `Twist declared at Section ${reveal}; outline has ${rows.length} sections`
  }
  checks.push(makeCheck(
    'phase2.reversal-position',
    reversalOk,
    settingsName,
    reversalEvidence,
    'With a twist, write "Twist section: Section X of Y" where X is within the outline section count; with no twist, write "Twist type: No twist" and "Twist section: Not applicable (...)"',
    ['SKILL.md'],
    'Check whether the twist section number exceeds the outline; if a no-twist story explains its reasoning, confirm and keep.',
    'advisory'
  ))

  const paywallMatch = settings.match(/Paywall point\s*:\s*(?:Section\s+)?(\d+)(?:\s*\([^)]*\))?/i)
  const paywallSection = paywallMatch ? Number(paywallMatch[1]) : null
  const paywallRows = rows
    .map((row, index) => ({ section: index + 1, hook: cell(row, 'hook') }))
    .filter((row) => /Paywall/i.test(row.hook))
  let paywallOk = true
  let paywallEvidence = `${settingsName} does not declare a Paywall point (optional for non-serial platforms)`
  if (paywallSection !== null) {
    paywallOk = paywallRows.length === 1 && paywallRows[0].section === paywallSection
    if (paywallRows.length === 0) {
      paywallEvidence = `${settingsName} declares end of Section ${paywallSection}; section-outline.md "Section ending" column does not mark the paywall`
    } else if (paywallRows.length > 0) {
      paywallEvidence = `${settingsName} declares end of Section ${paywallSection}; outline marks Section ${paywallRows.map((row) => row.section).join(', ')}`
    }
  }
  checks.push(makeCheck(
    'phase2.paywall-in-both',
    paywallOk,
    `${settingsName}, section-outline.md`,
    paywallEvidence,
    'For serial platforms, write "Paywall point: Section X" in setting.md and mark the matching section in the section-outline.md "Section ending" column; omit if not serial',
    ['SKILL.md'],
    'Review paywall: align both files if the target platform needs one breakpoint; keep free/non-paywall forms if confirmed.',
    'advisory'
  ))

  let paywallRatioOk = true
  let paywallRatioEvidence = 'No paywall point declared or fewer than 5 sections; skipping paywall position ratio check'
  if (paywallSection !== null && rows.length >= 5) {
    const ratio = paywallSection / rows.length
    const pct = Math.round(ratio * 100)
    const sectionRatioOk = ratio >= 0.20 && ratio <= 0.55
    const hasValidRowTargets = shapedRows.length === rows.length && targetSum !== null && targetSum > 0 &&
      paywallSection >= 1 && paywallSection <= rowTargets.length
    if (hasValidRowTargets) {
      const cumTarget = rowTargets.slice(0, paywallSection).reduce((sum, val) => sum + val, 0)
      const wordRatio = cumTarget / targetSum
      const wordPct = Math.round(wordRatio * 100)
      paywallRatioOk = sectionRatioOk && wordRatio >= 0.20 && wordRatio <= 0.55
      paywallRatioEvidence = `Paywall at Section ${paywallSection} / ${rows.length} sections (by section ${pct}%, by word target ${cumTarget}/${targetSum} ~${wordPct}%)`
    } else {
      paywallRatioOk = sectionRatioOk
      paywallRatioEvidence = `Paywall at Section ${paywallSection} / ${rows.length} sections (${pct}%)`
    }
  }
  checks.push(makeCheck(
    'phase2.paywall-position-ratio',
    paywallRatioOk,
    `${settingsName}, section-outline.md`,
    paywallRatioEvidence,
    'With >=5 sections, aim for paywall at 32%-44% by section count and cumulative target words (tolerant band 20%-55%, usually end of Sections 2-4)',
    ['SKILL.md'],
    'Review paywall position: late slows the free-portion turn; early lacks setup; adjust for platform preview ratio or confirm and keep.',
    'advisory'
  ))

  return report(project, checks, { strict })
}

function toScopeItem(item) {
  return {
    id: item.id,
    severity: item.severity,
    file: item.file,
    evidence: item.evidence,
    expected: item.expected,
    references: item.references,
    repair: item.repair,
  }
}

function report(project, checks, options = {}) {
  const strict = Boolean(options && options.strict)
  const hardFailures = checks.filter((check) => !check.ok && check.severity === 'blocking')
  const softWarnings = checks.filter((check) => !check.ok && check.severity === 'advisory')
  const findings = [...hardFailures, ...softWarnings]
  const failures = strict ? findings : hardFailures
  return {
    schema_version: 1,
    verifier: 'story-short-write.phase2-contract',
    project,
    strict,
    ok: failures.length === 0,
    status: failures.length > 0 ? 'fail' : (softWarnings.length > 0 ? 'warn' : 'pass'),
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

const USAGE = 'Usage: node scripts/check-phase2-contract.js --json [--strict] [project-dir]\n'

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE)
    return 0
  }
  let strict = false
  const args = []
  for (const arg of argv) {
    if (arg === '--json') continue
    if (arg === '--strict') { strict = true; continue }
    args.push(arg)
  }
  if (args.length > 1 || args.some((arg) => arg.startsWith('--'))) {
    process.stderr.write(USAGE)
    return 2
  }
  const result = verify(args[0] || '.', { strict })
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  return result.ok ? 0 : 1
}

if (require.main === module) process.exitCode = main(process.argv.slice(2))

module.exports = { OUTLINE_HEADERS, OPTIONAL_COLUMNS, verify }
