#!/usr/bin/env node
'use strict'

const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const repoRoot = path.resolve(__dirname, '..')
const verifier = path.join(repoRoot, 'skills/story-short-write/scripts/check-delivery-contract.js')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'delivery-contract-'))

const DEFAULT_OPENING = [
  'The anniversary dinner ended with divorce papers on the table.',
  '"Sign them, Harper, and stop stalling."',
  'She slid the bank statements across the table, and Ethan went pale.',
].join('\n')

const DIALOGUE_LINE = '"You signed the papers, Harper, so do not stall."'
const NARRATION_LINE = 'She set the folder on the table and waited.'

// Generate an exact visible-word count with short paragraphs and high dialogue share.
function sectionChunk(totalWords) {
  const lines = []
  let rem = totalWords
  while (rem >= 18) {
    lines.push(DIALOGUE_LINE)
    lines.push(NARRATION_LINE)
    rem -= 18
  }
  while (rem > 0) {
    const take = Math.min(18, rem)
    lines.push(Array.from({ length: take }, () => 'word').join(' '))
    rem -= take
  }
  return lines.join('\n')
}

function body(wordsPerSection = 1000, sections = 6, style = 'numeric', { includeOpening = sections >= 2 } = {}) {
  const rows = []
  if (includeOpening) rows.push(DEFAULT_OPENING)
  for (let index = 1; index <= sections; index++) {
    const marker = style === 'section'
      ? `### Section ${index}`
      : style === 'chapter'
        ? `### Chapter ${index}`
        : style === 'dotless'
          ? `### ${index}`
          : `### ${index}.`
    rows.push(marker, sectionChunk(wordsPerSection))
  }
  return `${rows.join('\n')}\n`
}

function writeCase(name, text) {
  const dir = path.join(tmpRoot, name)
  fs.mkdirSync(dir, { recursive: true })
  if (text !== null) fs.writeFileSync(path.join(dir, 'draft.md'), text, 'utf8')
  return dir
}

function run(dir, values = ['6000', '8000', '6'], minSectionWords, checkContract = false, extraArgs = []) {
  const result = spawnSync(process.execPath, [
    verifier, '--json', ...extraArgs, '--min-words', values[0], '--max-words', values[1],
    '--sections', values[2], ...(minSectionWords === undefined ? [] : ['--min-section-words', String(minSectionWords)]),
    ...(checkContract ? ['--check-contract'] : []), dir,
  ], { cwd: repoRoot, encoding: 'utf8' })
  const report = result.stdout.trim() ? JSON.parse(result.stdout) : null
  return { ...result, report }
}

function failureIds(result) {
  return result.report.failures.map((failure) => failure.id)
}
function hardIds(result) {
  return result.report.hard_failures.map((failure) => failure.id)
}
function softIds(result) {
  return result.report.soft_warnings.map((warning) => warning.id)
}

function assertSoftOnly(dir, expectedId, values = ['6000', '8000', '6'], minSectionWords) {
  const normal = run(dir, values, minSectionWords)
  assert.strictEqual(normal.status, 0, `${expectedId} normal: ${normal.stdout}${normal.stderr}`)
  assert.strictEqual(normal.report.ok, true)
  assert.strictEqual(normal.report.status, 'warn')
  assert.deepStrictEqual(hardIds(normal), [])
  assert.deepStrictEqual(failureIds(normal), [])
  assert(softIds(normal).includes(expectedId), `expected soft warning ${expectedId}, got ${JSON.stringify(softIds(normal))}`)
  assert(normal.report.findings.some((f) => f.id === expectedId && f.severity === 'advisory'))
  assert(normal.report.review_scope.some((f) => f.id === expectedId))

  const strict = run(dir, values, minSectionWords, false, ['--strict'])
  assert.strictEqual(strict.status, 1, `${expectedId} --strict should exit 1`)
  assert.strictEqual(strict.report.ok, false)
  assert.strictEqual(strict.report.strict, true)
  assert.strictEqual(strict.report.status, 'fail')
  assert.deepStrictEqual(hardIds(strict), [])
  assert(softIds(strict).includes(expectedId))
  assert(failureIds(strict).includes(expectedId))
  assert(strict.report.repair_scope.some((f) => f.id === expectedId))
  return { normal, strict }
}

try {
  const validDir = writeCase('valid', body())
  const good = run(validDir)
  assert.strictEqual(good.status, 0, good.stdout + good.stderr)
  assert.strictEqual(good.report.ok, true)
  assert.strictEqual(good.report.status, 'pass')
  assert.deepStrictEqual(good.report.hard_failures, [])
  assert.deepStrictEqual(good.report.soft_warnings, [])
  assert.deepStrictEqual(good.report.findings, [])
  assert.strictEqual(good.report.contract.metric, 'visible_words_v1')
  assert.strictEqual(run(validDir, ['6000', '8000', '6'], undefined, false, ['--strict']).status, 0)

  // Opening prose before the first marker is optional and reported separately.
  assert.strictEqual(good.report.opening_hook_placement, 'before-first-marker')
  assert.strictEqual(good.report.opening_hook_words, 28)
  assert(good.report.body_words > 0 && good.report.body_words < good.report.total_words)

  // SOFT: per-section floor (--min-section-words).
  const lopsided = [
    DEFAULT_OPENING,
    ...Array.from({ length: 6 }, (_, index) => `### ${index + 1}.\n${index === 1 ? sectionChunk(5975) : 'word'}`),
  ].join('\n')
  const unbalanced = assertSoftOnly(writeCase('unbalanced', lopsided), 'delivery.section-min-words', ['6000', '8000', '6'], 800)
  assert.deepStrictEqual(unbalanced.normal.report.soft_warnings.map((f) => f.section), [1, 3, 4, 5, 6])
  assert(unbalanced.normal.report.soft_warnings.every((f) => f.id === 'delivery.section-min-words' && f.actual_words === 1))
  assert.deepStrictEqual(unbalanced.strict.report.failures.map((f) => f.section), [1, 3, 4, 5, 6])

  for (const floor of [500, 800]) {
    for (const actual of [floor - 1, floor]) {
      const dir = writeCase(`floor-${floor}-${actual}`, body(actual, 1))
      const normal = run(dir, ['1', '2000', '1'], floor)
      assert.strictEqual(normal.status, 0, normal.stdout + normal.stderr)
      assert.strictEqual(normal.report.contract.min_section_words, floor)
      const strict = run(dir, ['1', '2000', '1'], floor, false, ['--strict'])
      assert.strictEqual(strict.status, actual < floor ? 1 : 0, strict.stdout + strict.stderr)
      if (actual < floor) assert.strictEqual(normal.report.soft_warnings[0].actual_words, actual)
    }
  }
  // Marker text and whitespace do not satisfy the body floor; words do.
  const wordsFloor = run(writeCase('words-floor', '### 1.\nHarper signed the letter.\n'), ['1', '100', '1'], 3, false, ['--strict'])
  assert.strictEqual(wordsFloor.status, 0, wordsFloor.stdout + wordsFloor.stderr)
  for (const value of ['0', '-1', '1.5', 'bad']) {
    const result = run(writeCase(`invalid-floor-${value}`, body()), undefined, value)
    assert.strictEqual(result.status, 2)
  }

  // All three supported marker styles pass on their own.
  for (const style of ['numeric', 'section', 'chapter', 'dotless']) {
    const res = run(writeCase(`style-${style}`, body(1000, 6, style)), ['5000', '9000', '6'], undefined, false, ['--strict'])
    assert.strictEqual(res.status, 0, `${style}: ${res.stdout}${res.stderr}`)
  }

  // SOFT: borderline word count (> max and 50%-100% of min) is advisory only.
  assertSoftOnly(writeCase('too-long', body(1400)), 'delivery.visible-words')
  assertSoftOnly(writeCase('borderline-short', body(600)), 'delivery.visible-words')

  // HARD: catastrophic under-length (<50% of min) blocks.
  const catastrophic = run(writeCase('catastrophic-short', body(400)))
  assert.strictEqual(catastrophic.status, 1)
  assert.strictEqual(catastrophic.report.status, 'fail')
  assert.deepStrictEqual(hardIds(catastrophic), ['delivery.visible-words'])
  assert(catastrophic.report.findings.some((f) => f.id === 'delivery.visible-words' && f.severity === 'blocking'))

  // HARD: unfilled {} template placeholders in draft.md block.
  const withPlaceholder = run(writeCase('unfilled-placeholder', body().replace('### 2.', '### 2.\n{TODO}')))
  assert.strictEqual(withPlaceholder.status, 1)
  assert.deepStrictEqual(hardIds(withPlaceholder), ['delivery.no-template-placeholders'])

  // SOFT: continuous sequence with wrong section count is advisory only.
  assertSoftOnly(writeCase('wrong-sections', body(1200, 5)), 'delivery.section-count')

  // SOFT: mixed marker styles are advisory only.
  const mixed = body().replace('### 6.', '### Section 6')
  const mixedRes = assertSoftOnly(writeCase('mixed-style', mixed), 'delivery.section-style')
  assert.deepStrictEqual(softIds(mixedRes.normal), ['delivery.section-style'])

  // HARD: duplicate or broken section sequence blocks.
  const duplicateMarker = run(writeCase('duplicate-marker', body().replace('### 6.', '### 5.')))
  assert.strictEqual(duplicateMarker.status, 1)
  assert.deepStrictEqual(hardIds(duplicateMarker), ['delivery.section-sequence'])

  // SOFT: blank line between paragraphs is advisory only.
  const blank = body().replace('### 2.\n', '### 2.\nfirst paragraph.\n\nsecond paragraph.\n')
  const blankRes = assertSoftOnly(writeCase('blank-lines', blank), 'delivery.blank-lines')
  assert.deepStrictEqual(softIds(blankRes.normal), ['delivery.blank-lines'])

  // Trailing blank lines at file end are allowed even under --strict.
  const trailingBlank = run(writeCase('trailing-blank', `${body()}\n\n`), ['6000', '8000', '6'], undefined, false, ['--strict'])
  assert.strictEqual(trailingBlank.status, 0, trailingBlank.stdout + trailingBlank.stderr)
  assert.strictEqual(trailingBlank.report.ok, true)

  // SOFT: short-form reading rhythm (all advisory).
  // Median paragraph length >18 words triggers delivery.short-para-rhythm.
  const longParaLine = '"Stop stalling now, Ethan." She set the folder on the wooden table and waited for him to sign the final papers.'
  const longParaChunk = Array.from({ length: 45 }, () => longParaLine).join('\n')
  const longParaBody = [
    DEFAULT_OPENING,
    ...Array.from({ length: 6 }, (_, index) => `### ${index + 1}.\n${longParaChunk}`),
  ].join('\n') + '\n'
  const paraWarn = assertSoftOnly(writeCase('short-long-paras', longParaBody), 'delivery.short-para-rhythm', ['5500', '8000', '6'])
  assert.deepStrictEqual(softIds(paraWarn.normal), ['delivery.short-para-rhythm'])

  // More than 3% of paragraphs over 60 words triggers delivery.short-para-rhythm.
  const brickLine = Array.from({ length: 70 }, () => 'brick').join(' ')
  const over3PctChunk = [
    ...Array.from({ length: 5 }, () => DIALOGUE_LINE),
    ...Array.from({ length: 14 }, () => NARRATION_LINE),
    brickLine,
  ].join('\n')
  const over3PctBody = [
    DEFAULT_OPENING,
    ...Array.from({ length: 6 }, (_, index) => `### ${index + 1}.\n${over3PctChunk}`),
  ].join('\n') + '\n'
  const over3PctWarn = assertSoftOnly(writeCase('short-over60-5pct', over3PctBody), 'delivery.short-para-rhythm', ['1200', '3000', '6'])
  assert.deepStrictEqual(softIds(over3PctWarn.normal), ['delivery.short-para-rhythm'])

  // SOFT: dialogue share below 15% triggers delivery.short-dialogue-share.
  const noDialogueChunk = Array.from({ length: 80 }, () => 'She walked into the room and locked the door behind her.').join('\n')
  const noDialogueBody = [
    DEFAULT_OPENING,
    ...Array.from({ length: 6 }, (_, index) => `### ${index + 1}.\n${noDialogueChunk}`),
  ].join('\n') + '\n'
  const dialWarn = assertSoftOnly(writeCase('short-low-dialogue', noDialogueBody), 'delivery.short-dialogue-share', ['5000', '8000', '6'])
  assert.deepStrictEqual(softIds(dialWarn.normal), ['delivery.short-dialogue-share'])

  // SOFT: opening hook heading is optional and structural; blank lines next to it and [Name POV] headers are allowed.
  const exemptBlankBody = [
    '### Opening hook',
    '',
    DEFAULT_OPENING,
    '',
    '### 1.',
    sectionChunk(1000),
    '### 2.',
    sectionChunk(1000),
    '### 3.',
    '',
    '[Harper POV]',
    '',
    sectionChunk(1000),
    '### 4.',
    sectionChunk(1000),
    '### 5.',
    sectionChunk(1000),
    '### 6.',
    sectionChunk(1000),
  ].join('\n') + '\n'
  const exemptBlankPass = run(writeCase('exempt-opening-pov-blanks', exemptBlankBody), ['6000', '8000', '6'], undefined, false, ['--strict'])
  assert.strictEqual(exemptBlankPass.status, 0, exemptBlankPass.stdout + exemptBlankPass.stderr)
  assert.strictEqual(exemptBlankPass.report.ok, true)
  assert.strictEqual(exemptBlankPass.report.opening_hook_placement, 'before-first-marker')
  assert.strictEqual(exemptBlankPass.report.opening_hook_words, 28)
  assert(exemptBlankPass.report.body_words > 0 && exemptBlankPass.report.body_words < exemptBlankPass.report.total_words)

  // SOFT: long dialogue ratio >=35% triggers delivery.short-long-dialogue.
  const speechBloatLine = '"I am going to put every single one of these forty-six bank statements and the original house deed on the living room table tonight, and if your family misses one cent I will sue you for every account you own."'
  const speechBloatChunk = [
    ...Array.from({ length: 12 }, () => speechBloatLine),
    ...Array.from({ length: 18 }, () => NARRATION_LINE),
  ].join('\n')
  const speechBloatBody = [
    DEFAULT_OPENING,
    ...Array.from({ length: 6 }, (_, i) => `### ${i + 1}.\n${speechBloatChunk}`),
  ].join('\n') + '\n'
  const speechWarn = assertSoftOnly(
    writeCase('short-long-dialogue-bloat', speechBloatBody),
    'delivery.short-long-dialogue',
    ['3000', '9000', '6']
  )
  assert.deepStrictEqual(softIds(speechWarn.normal), ['delivery.short-long-dialogue'])
  const visCheck = speechWarn.normal.report.checks.find((c) => c.id === 'delivery.visible-words')
  assert.match(visCheck.evidence, /total_words=\d+/)
  assert.match(visCheck.evidence, /body_words=\d+/)

  // Standalone onomatopoeia lines (Bang—!, Crash—!, Boom—!) do not count as narration em dashes.
  const onoBody = [
    DEFAULT_OPENING,
    '### 1.', 'Bang—!', sectionChunk(1000),
    '### 2.', 'Crash—!', sectionChunk(1000),
    '### 3.', 'Boom—!', sectionChunk(1000),
    '### 4.', sectionChunk(1000),
  ].join('\n') + '\n'
  const onoRes = run(writeCase('short-onomatopoeia-em-dash', onoBody), ['3500', '5500', '4'], undefined, false, ['--strict'])
  assert.strictEqual(onoRes.status, 0, onoRes.stdout + onoRes.stderr)
  const onoCheck = onoRes.report.checks.find((c) => c.id === 'delivery.short-em-dash')
  assert.match(onoCheck.evidence, /Narration em dashes: 0/)

  // SOFT: paywall ratio checks actual draft share when setting.md/paywall is declared; absent paywall skips.
  const paywallOkDir = writeCase('paywall-ratio-ok', body(1000, 8))
  fs.writeFileSync(path.join(paywallOkDir, 'setting.md'), '- Paywall point: Section 3\n', 'utf8')
  const paywallOkRes = run(paywallOkDir, ['7500', '9000', '8'], undefined, false, ['--strict'])
  assert.strictEqual(paywallOkRes.status, 0, paywallOkRes.stdout + paywallOkRes.stderr)
  const paywallOkCheck = paywallOkRes.report.checks.find((c) => c.id === 'delivery.short-paywall-ratio')
  assert.match(paywallOkCheck.evidence, /cumulative draft words/)

  const paywallSkipDir = writeCase('paywall-ratio-skip', body(1000, 8))
  const paywallSkipRes = run(paywallSkipDir, ['7500', '9000', '8'], undefined, false, ['--strict'])
  assert.strictEqual(paywallSkipRes.status, 0, paywallSkipRes.stdout + paywallSkipRes.stderr)
  const paywallSkipCheck = paywallSkipRes.report.checks.find((c) => c.id === 'delivery.short-paywall-ratio')
  assert.strictEqual(paywallSkipCheck.ok, true)
  assert.match(paywallSkipCheck.evidence, /skipping/)

  const paywallDriftDir = writeCase('paywall-ratio-drift', body(1000, 8))
  fs.writeFileSync(path.join(paywallDriftDir, 'genre-and-outline.md'), '- Paywall point: Section 5\n', 'utf8')
  const paywallDrift = assertSoftOnly(paywallDriftDir, 'delivery.short-paywall-ratio', ['7500', '9000', '8'])
  assert.deepStrictEqual(softIds(paywallDrift.normal), ['delivery.short-paywall-ratio'])

  // --counts --json keeps word-based totals and section counts.
  const countsRes = spawnSync(process.execPath, [verifier, '--counts', '--json', validDir], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  assert.strictEqual(countsRes.status, 0, countsRes.stdout + countsRes.stderr)
  const countsJson = JSON.parse(countsRes.stdout)
  assert.strictEqual(countsJson.total_words, 6034)
  assert.strictEqual(countsJson.body_words, 6028)
  assert.strictEqual(countsJson.opening_hook_words, 28)
  assert.strictEqual(countsJson.sections.length, 6)
  assert(countsJson.sections.every((sec) => sec.words === 1000))

  // choppy short paragraphs surface short_18_ratio and a paragraph-rhythm hint.
  const choppyLines = Array.from({ length: 30 }, (_, idx) => (idx % 2 === 0 ? 'He said nothing.' : 'She answered slowly.')).join('\n')
  const choppyDir = writeCase('choppy-short', `### 1.\n${choppyLines}\n`)
  const choppyCounts = JSON.parse(spawnSync(process.execPath, [verifier, '--counts', '--json', choppyDir], {
    cwd: repoRoot,
    encoding: 'utf8',
  }).stdout)
  assert(choppyCounts.short_18_ratio > 0.83)
  assert.match(choppyCounts.paragraph_rhythm_hint, /choppy/)

  const midDraftDir = writeCase('mid-draft-counts', body(1100, 3))
  fs.writeFileSync(path.join(midDraftDir, 'setting.md'), '- Word target: 8400 words\n- Paywall point: Section 3\n', 'utf8')
  const midCountsRes = spawnSync(process.execPath, [verifier, '--counts', '--json', midDraftDir], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  assert.strictEqual(midCountsRes.status, 0, midCountsRes.stdout + midCountsRes.stderr)
  const midCounts = JSON.parse(midCountsRes.stdout)
  assert.strictEqual(typeof midCounts.median_para_words, 'number')
  assert.strictEqual(typeof midCounts.long_dialogue_30_ratio, 'number')
  assert(midCounts.paywall_preview_ratio > 0.35 && midCounts.paywall_preview_ratio < 0.45, `mid-draft paywall preview should divide by target words, got ${midCounts.paywall_preview_ratio}`)

  // Spaceless ###Opening hook heading is structural non-prose, matching spaced form.
  const spacelessLeadDir = writeCase('spaceless-opening-heading', `###Opening hook\n${DEFAULT_OPENING}\n### 1.\n${sectionChunk(100)}\n### 2.\n${sectionChunk(100)}\n`)
  const spacedLeadDir = writeCase('spaced-opening-heading', `### Opening hook\n${DEFAULT_OPENING}\n### 1.\n${sectionChunk(100)}\n### 2.\n${sectionChunk(100)}\n`)
  const spacelessCounts = JSON.parse(spawnSync(process.execPath, [verifier, '--counts', '--json', spacelessLeadDir], { cwd: repoRoot, encoding: 'utf8' }).stdout)
  const spacedCounts = JSON.parse(spawnSync(process.execPath, [verifier, '--counts', '--json', spacedLeadDir], { cwd: repoRoot, encoding: 'utf8' }).stdout)
  assert.strictEqual(spacelessCounts.opening_hook_words, spacedCounts.opening_hook_words)
  assert.strictEqual(spacelessCounts.body_words, spacedCounts.body_words)

  // Dotless numeric-heading markers (### 1 / ### 2) are supported.
  const dotlessDir = writeCase('dotless-numeric-markers', `### 1\n${sectionChunk(100)}\n### 2\n${sectionChunk(100)}\n`)
  const dotlessCounts = JSON.parse(spawnSync(process.execPath, [verifier, '--counts', '--json', dotlessDir], { cwd: repoRoot, encoding: 'utf8' }).stdout)
  assert.strictEqual(dotlessCounts.sections.length, 2)
  assert.strictEqual(dotlessCounts.body_words, 200)

  // HARD: missing draft.md blocks.
  const missing = run(writeCase('missing', null))
  assert.strictEqual(missing.status, 1)
  assert.deepStrictEqual(hardIds(missing), ['delivery.body-readable'])

  const impossible = run(writeCase('impossible', body()), ['1', '3000', '6'], 800)
  assert.strictEqual(impossible.status, 2)
  const preflightDir = writeCase('preflight', null)
  const preflight = run(preflightDir, ['6000', '8000', '6'], 800, true)
  assert.strictEqual(preflight.status, 0, preflight.stdout + preflight.stderr)
  assert.strictEqual(preflight.report.scope, 'parameters-only')
  assert.strictEqual(preflight.report.body_verified, false)
  assert.match(preflight.report.note, /does not scan draft.md/)
  assert.strictEqual(fs.existsSync(path.join(preflightDir, 'draft.md')), false)
  assert.strictEqual(run(preflightDir, ['1', '3000', '6'], 800, true).status, 2)

  // Marker words consume the total word budget: numeric markers contribute one visible word each.
  // Even the shortest permitted marker counts: floor 800 + marker "1" = 801.
  const markerBudget = run(writeCase('impossible-marker-budget', body(800, 1)), ['1', '801', '1'], 800)
  assert.strictEqual(markerBudget.status, 0, markerBudget.stdout + markerBudget.stderr)
  assert.strictEqual(run(writeCase('impossible-marker-budget-low', body(800, 1)), ['1', '800', '1'], 800).status, 2)

  for (const [sections, markerWords] of [[6, 6], [10, 10]]) {
    const markersOnly = Array.from({ length: sections }, (_, index) => `### ${index + 1}.`).join('\n')
    const dir = writeCase(`default-marker-budget-${sections}`, markersOnly)
    for (const checkContract of [false, true]) {
      for (const maxWords of [markerWords - 1, markerWords]) {
        const result = run(dir, ['1', String(maxWords), String(sections)], undefined, checkContract)
        assert.strictEqual(result.status, maxWords < markerWords ? 2 : 0, result.stdout + result.stderr)
      }
    }
  }

  const invalid = spawnSync(process.execPath, [verifier, '--json', '--min-words', '8000'], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  assert.strictEqual(invalid.status, 2)
  assert.match(invalid.stderr, /Usage/)

  process.stdout.write('delivery-contract: all tests passed\n')
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true })
}
