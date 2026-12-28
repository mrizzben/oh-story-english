#!/usr/bin/env node
'use strict'

const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const repoRoot = path.resolve(__dirname, '..')
const verifier = path.join(repoRoot, 'skills/story-short-write/scripts/check-phase2-contract.js')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'phase2-contract-'))

// Current five-column outline header.
const headers = ['Where in the story', 'What happens in this section', 'Emotion', 'Section ending', 'Word target']
// Earlier ten-column draft: extra columns are now optional and still pass.
const tenColumnHeaders = [
  'Where in the story', 'Main event', 'What happens in this section', 'Emotion', 'Character / relationship change', 'Cause and effect',
  'What the reader learns', 'Section ending', 'Foreshadowing / objects', 'Word target',
]
// Alternate English column names are accepted for backward compatibility.
const alternateHeaders = [
  'Story section / function', 'Main event', 'Plot progression', 'Emotion', 'Character / relationship change', 'Causal chain',
  'What the reader learns', 'Ending hook', 'Foreshadowing / objects', 'Scene type', 'Dialogue function', 'Word target',
]
const legacySubeventsHeaders = alternateHeaders.map(
  (name, index) => ({ 2: 'Sub-events (3–5)', 3: 'Emotion', 7: 'Ending hook', 9: 'Scene type', 10: 'Dialogue function' }[index] || name)
)

function outlineRow(stage, index, hook, { headerRow = headers, progression = (i) => `Harper finds clue ${i} and leaves evidence on the table` } = {}) {
  const byName = {
    'Where in the story': stage, 'Story section / function': stage,
    'What happens in this section': progression(index), 'Plot progression': progression(index), 'Sub-events (3–5)': progression(index),
    Emotion: `suspicion -> tension ${index}`,
    'Section ending': hook, 'Ending hook': hook,
    'Word target': '1000',
    'Main event': `Harper handles event ${index}`,
    'Character / relationship change': `Relationship pressure rises ${index}`,
    'Cause and effect': `Notices anomaly ${index}, decides to investigate`, 'Causal chain': `Notices anomaly ${index}, decides to investigate`,
    'What the reader learns': `Reader learns clue ${index}`,
    'Foreshadowing / objects': `Old key ${index}`,
    'What drives this section': `Confrontation ${index}`,
    'What dialogue changes': `Alliance shifts ${index}`,
    'Scene type': 'confrontation',
    'Dialogue function': 'push',
    'Motion / stillness': 'motion',
    'Dialogue density': 'medium',
  }
  return headerRow.map((name) => byName[name] ?? (index % 2 ? 'action' : 'evidence check'))
}

function validSettings(overrides = {}) {
  const values = {
    platform: 'Amazon Kindle Short Reads',
    genre: 'Genre pack: mystery-short',
    moves: ['Everyday unease opening: Section 1', 'Layered reveal: Sections 3, 5, 6', 'Evidence reversal: Section 6'],
    villain: 'Antagonist: None (conflict comes from Harper misreading her own memory)',
    reversalType: 'information twist',
    reversal: 'Twist section: Section 6 of 8',
    paywall: 'Paywall point: Section 4',
    target: '8000',
    ...overrides,
  }
  return [
    '## Short Story Core Frame',
    '### Basics',
    '- Working title: The Anniversary File',
    `- Word target: ${values.target} words`,
    `- Target platform: ${values.platform}`,
    '- Target emotion: payoff',
    '### One-line pitch',
    'A notarized ledger turns a divorce dinner into a public reckoning.',
    '### Opening hook (optional)',
    'The anniversary dinner ends with signed divorce papers on the table.',
    '### Character sketch',
    '- Harper: calm analyst; voice: dry; hidden card: notarized ledger',
    '- Ethan: defensive spouse',
    '- Relationships: marriage under pressure',
    '### Tropes used',
    ...values.moves.map((move) => `- ${move}`),
    '### Style agreement',
    '- None',
    '### Reference books (when benchmarks exist)',
    '| Book | Main / Secondary reference | Same genre / Different genre | Techniques to learn |',
    '|---|---|---|---|',
    '## Story notes',
    `- ${values.genre}`,
    `- ${values.villain}`,
    `- Twist type: ${values.reversalType}`,
    `- ${values.reversal}`,
    ...(values.paywall === null ? [] : [`- ${values.paywall}`]),
    '',
  ].join('\n')
}

function validOutline({ includePaywall = true, headerRow = headers, ...rowOpts } = {}) {
  const opts = { headerRow, ...rowOpts }
  const rows = [
    outlineRow('Opening', 1, 'She decides to check the camera footage', opts),
    outlineRow('Setup', 2, 'She receives a photo with no sender', opts),
    outlineRow('Setup', 3, 'The photo back names her maiden name', opts),
    outlineRow('Escalation', 4, includePaywall ? 'A voice behind the door sounds like her own (Paywall point)' : 'A voice behind the door sounds like her own', opts),
    outlineRow('Escalation', 5, 'The person in the old photo moves', opts),
    outlineRow('Twist', 6, 'She learns the memory belongs to someone else', opts),
    outlineRow('Twist', 7, 'The real owner knocks on the door', opts),
    outlineRow('Resolution', 8, 'She leaves the key outside the door', opts),
  ]
  return [
    '# Section Outline',
    `| ${headerRow.join(' | ')} |`,
    `| ${headerRow.map(() => '---').join(' | ')} |`,
    ...rows.map((row) => `| ${row.join(' | ')} |`),
    '',
  ].join('\n')
}

function writeCase(name, settings, outline) {
  const dir = path.join(tmpRoot, name)
  fs.mkdirSync(dir, { recursive: true })
  if (settings !== null) fs.writeFileSync(path.join(dir, 'setting.md'), settings, 'utf8')
  if (outline !== null) fs.writeFileSync(path.join(dir, 'section-outline.md'), outline, 'utf8')
  return dir
}

function run(dir, extraArgs = []) {
  const result = spawnSync(process.execPath, [verifier, '--json', ...extraArgs, dir], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  let report = null
  if (result.stdout.trim()) report = JSON.parse(result.stdout)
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

function assertSoftOnly(dir, expectedId) {
  const normal = run(dir)
  assert.strictEqual(normal.status, 0, `${expectedId} normal: ${normal.stdout}${normal.stderr}`)
  assert.strictEqual(normal.report.ok, true)
  assert.strictEqual(normal.report.status, 'warn')
  assert.deepStrictEqual(hardIds(normal), [])
  assert.deepStrictEqual(failureIds(normal), [])
  assert(softIds(normal).includes(expectedId), `expected soft warning ${expectedId}, got ${JSON.stringify(softIds(normal))}`)
  assert(normal.report.findings.some((f) => f.id === expectedId && f.severity === 'advisory'))
  assert(normal.report.review_scope.some((f) => f.id === expectedId))

  const strict = run(dir, ['--strict'])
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
  const validDir = writeCase('valid', validSettings(), validOutline())
  const good = run(validDir)
  assert.strictEqual(good.status, 0, good.stdout + good.stderr)
  assert.strictEqual(good.report.ok, true)
  assert.strictEqual(good.report.status, 'pass')
  assert.deepStrictEqual(good.report.hard_failures, [])
  assert.deepStrictEqual(good.report.soft_warnings, [])
  assert.deepStrictEqual(good.report.findings, [])
  assert.deepStrictEqual(good.report.failures, [])
  assert.strictEqual(run(validDir, ['--strict']).status, 0)

  // All supported platforms are recognized; unknown platforms are advisory only.
  for (const platform of ['Amazon Kindle Short Reads', 'Kindle Short Reads', 'Amazon KDP', 'Wattpad', 'Ream', 'Substack', 'Royal Road', 'magazine', 'anthology', 'Undecided', 'TBD']) {
    const named = run(writeCase(`platform-${platform}`, validSettings({ platform }), validOutline()), ['--strict'])
    assert.strictEqual(named.status, 0, named.stdout + named.stderr)
    assert.strictEqual(
      named.report.checks.find((check) => check.id === 'phase2.platform-declared').evidence,
      `Target platform: ${platform}`
    )
  }
  assertSoftOnly(writeCase('platform-unknown', validSettings({ platform: 'Draft2Digital' }), validOutline()), 'phase2.platform-declared')

  // Alternate English column names are accepted and flagged as legacy.
  for (const [name, headerRow] of [['alternate', alternateHeaders], ['legacy-subevents', legacySubeventsHeaders]]) {
    const old = run(writeCase(`alt-book-${name}`, validSettings(), validOutline({ headerRow })), ['--strict'])
    assert.strictEqual(old.status, 0, old.stdout + old.stderr)
    assert.match(old.report.checks.find((check) => check.id === 'phase2.outline-header').evidence, /legacy column name/)
  }

  // Optional columns are accepted with the five core columns.
  for (const [name, headerRow] of [
    ['ten-columns', tenColumnHeaders],
    ['dialogue-columns', [...headers.slice(0, 4), 'What drives this section', 'What dialogue changes', 'Word target']],
    ['motion-columns', [...headers.slice(0, 4), 'Scene type', 'Motion / stillness', 'Dialogue density', 'Word target']],
  ]) {
    const withOptional = run(writeCase(`optional-${name}`, validSettings(), validOutline({ headerRow })), ['--strict'])
    assert.strictEqual(withOptional.status, 0, withOptional.stdout + withOptional.stderr)
  }

  // HARD: missing core column blocks.
  const missingColumn = run(writeCase('missing-column', validSettings(), validOutline({ headerRow: headers.filter((name) => name !== 'Emotion') })))
  assert.strictEqual(missingColumn.status, 1)
  assert(hardIds(missingColumn).includes('phase2.outline-header'))

  // SOFT: adding a custom column on top of the five core columns is advisory only.
  const customColumnDir = writeCase(
    'custom-extra-column',
    validSettings(),
    validOutline({ headerRow: [...headers, 'POV note'] })
  )
  const customColumn = assertSoftOnly(customColumnDir, 'phase2.outline-custom-columns')
  assert.deepStrictEqual(softIds(customColumn.normal), ['phase2.outline-custom-columns'])

  // Replacing a core column with an unknown column yields a hard header failure and an advisory custom-column warning.
  const replacedColumn = run(writeCase(
    'unknown-column',
    validSettings(),
    validOutline({ headerRow: headers.map((name, index) => (index === 2 ? 'Random column' : name)) })
  ))
  assert.strictEqual(replacedColumn.status, 1)
  assert(hardIds(replacedColumn).includes('phase2.outline-header'))
  assert(softIds(replacedColumn).includes('phase2.outline-custom-columns'))

  // HARD: "What happens in this section" cannot be empty.
  const emptyProgression = run(writeCase(
    'empty-progression',
    validSettings(),
    validOutline({ progression: () => '' })
  ))
  assert.strictEqual(emptyProgression.status, 1)
  assert(hardIds(emptyProgression).includes('phase2.outline-subevents'))

  // Explicit targets and ranges both pass when totals align.
  const explicitShortTarget = run(writeCase(
    'explicit-short-target',
    validSettings({ target: '6000' }),
    validOutline().replaceAll('| 1000 |', '| 750 |')
  ), ['--strict'])
  assert.strictEqual(explicitShortTarget.status, 0, explicitShortTarget.stdout + explicitShortTarget.stderr)

  const rangeTarget = run(writeCase(
    'range-target',
    validSettings({ target: '6000-8000' }),
    validOutline().replaceAll('| 1000 |', '| 900 |')
  ), ['--strict'])
  assert.strictEqual(rangeTarget.status, 0, rangeTarget.stdout + rangeTarget.stderr)
  assert.strictEqual(rangeTarget.report.ok, true)

  const commaRangeTarget = run(writeCase(
    'comma-range-target',
    validSettings({ target: '5,000-9,000' }),
    validOutline()
  ), ['--strict'])
  assert.strictEqual(commaRangeTarget.status, 0, commaRangeTarget.stdout + commaRangeTarget.stderr)

  // HARD: unparseable word target blocks.
  const unparseableTarget = run(writeCase('unparseable-target', validSettings({ target: 'many words' }), validOutline()))
  assert.strictEqual(unparseableTarget.status, 1)
  assert(hardIds(unparseableTarget).includes('phase2.target-wordcount'))

  // SOFT: target sum outside range is advisory only.
  const rangeOutside = assertSoftOnly(writeCase(
    'range-target-outside',
    validSettings({ target: '6000-8000' }),
    validOutline().replaceAll('| 1000 |', '| 500 |')
  ), 'phase2.target-word-sum')
  assert.match(rangeOutside.normal.report.soft_warnings[0].evidence, /6000-8000/)

  // HARD: unfilled template placeholders block.
  const placeholders = run(writeCase(
    'unfilled-placeholders',
    validSettings({
      moves: ['{trope name}: {how it lands}', '{trope name}: {which sections}'],
      reversalType: '{identity twist / information twist / no twist}',
    }),
    validOutline()
  ))
  assert.strictEqual(placeholders.status, 1)
  assert(hardIds(placeholders).includes('phase2.no-template-placeholders'))

  // HARD: missing core files block.
  const missingSettings = run(writeCase('missing-settings', null, validOutline()))
  assert.strictEqual(missingSettings.status, 1)
  assert(hardIds(missingSettings).includes('phase2.settings-readable'))

  const missingOutline = run(writeCase('missing-outline', validSettings(), null))
  assert.strictEqual(missingOutline.status, 1)
  assert(hardIds(missingOutline).includes('phase2.outline-readable'))

  // Genre pack slugs and exact relative paths are accepted.
  for (const genre of ['Genre pack: mystery-short', 'Genre pack: general-short', 'Genre pack: `references/genre-styles/horror-short.md`']) {
    const ok = run(writeCase(`genre-${genre.length}-${genre.slice(-8)}`, validSettings({ genre }), validOutline()), ['--strict'])
    assert.strictEqual(ok.status, 0, ok.stdout + ok.stderr)
  }

  // A "Reference structure" bullet for cold genres is ignored in the trope count.
  const coldGenreStructureBullet = run(writeCase(
    'cold-genre-structure-bullet',
    validSettings({
      genre: 'Genre pack: general-short',
      moves: ['Everyday unease opening: Section 1', 'Evidence reveal: Section 4', 'Public payoff: Section 6', 'Reference structure (cold genres only): four-part escalation'],
    }),
    validOutline()
  ), ['--strict'])
  assert.strictEqual(coldGenreStructureBullet.status, 0, coldGenreStructureBullet.stdout + coldGenreStructureBullet.stderr)

  // SOFT: unknown genre slug or pack path is advisory only.
  for (const [name, genre] of [
    ['bad-genre-name', 'Genre pack: unknown-pack'],
    ['bad-genre-path', 'Genre pack: `references/genre-styles/missing.md`'],
  ]) {
    const bad = assertSoftOnly(writeCase(name, validSettings({ genre }), validOutline()), 'phase2.genre-reference-declared')
    assert.match(bad.normal.report.soft_warnings[0].evidence, /unknown-pack|missing/)
  }

  // SOFT: 1 or 4 tropes is advisory only.
  for (const [name, moves] of [
    ['too-few-moves', ['Only one trope']],
    ['too-many-moves', ['One', 'Two', 'Three', 'Four']],
  ]) {
    assertSoftOnly(writeCase(name, validSettings({ moves }), validOutline()), 'phase2.genre-moves-declared')
  }

  // SOFT: antagonist omissions are advisory only.
  for (const villain of ['Antagonist: None', 'Antagonist: Not applicable']) {
    assertSoftOnly(writeCase(`villain-no-reason-${villain.length}`, validSettings({ villain }), validOutline()), 'phase2.villain-contract')
  }

  // SOFT: twist section out of range is advisory only.
  assertSoftOnly(writeCase('reversal-out-of-range', validSettings({ reversal: 'Twist section: Section 9 of 8' }), validOutline()), 'phase2.reversal-position')

  const earlyReversalIsDescriptive = run(writeCase(
    'early-reversal-is-descriptive',
    validSettings({ reversal: 'Twist section: Section 3 of 8' }),
    validOutline()
  ), ['--strict'])
  assert.strictEqual(earlyReversalIsDescriptive.status, 0, earlyReversalIsDescriptive.stdout)

  for (const reversal of ['Twist section: Not applicable (uses comeuppance instead)', 'Twist section: Not applicable (payoff instead)']) {
    const noReversal = run(writeCase(
      `no-reversal-${reversal.length}`,
      validSettings({ reversalType: 'No twist', reversal }),
      validOutline()
    ), ['--strict'])
    assert.strictEqual(noReversal.status, 0, noReversal.stdout)
  }

  // HARD: table data row column mismatch blocks.
  const brokenOutline = validOutline().replace(
    /\| Resolution \| Harper finds clue 8[^\n]+\| 1000 \|/,
    (line) => line.replace(/\| 1000 \|$/, '|')
  )
  const badColumns = run(writeCase('bad-columns', validSettings(), brokenOutline))
  assert.strictEqual(badColumns.status, 1)
  assert(hardIds(badColumns).includes('phase2.outline-data-rows'))

  // SOFT: single-value target sum off by more than 5% is advisory only.
  assertSoftOnly(writeCase(
    'bad-target-sum',
    validSettings(),
    validOutline().replace('| 1000 |', '| 500 |')
  ), 'phase2.target-word-sum')

  // Paywall point is optional; absent paywall skips the paywall check.
  const noPaywall = run(writeCase('no-paywall', validSettings({ paywall: null }), validOutline({ includePaywall: false })), ['--strict'])
  assert.strictEqual(noPaywall.status, 0, noPaywall.stdout + noPaywall.stderr)
  const noPaywallCheck = noPaywall.report.checks.find((c) => c.id === 'phase2.paywall-in-both')
  assert.strictEqual(noPaywallCheck.ok, true)
  assert.match(noPaywallCheck.evidence, /does not declare/)

  // SOFT: paywall declared but not marked in outline; repairing the outline passes strict.
  const repairDir = writeCase('targeted-repair', validSettings(), validOutline({ includePaywall: false }))
  const beforeRepair = assertSoftOnly(repairDir, 'phase2.paywall-in-both')
  assert.strictEqual(beforeRepair.strict.report.repair_scope.length, 1)
  const repairedOutline = fs.readFileSync(path.join(repairDir, 'section-outline.md'), 'utf8')
    .replace('sounds like her own |', 'sounds like her own (Paywall point) |')
  fs.writeFileSync(path.join(repairDir, 'section-outline.md'), repairedOutline, 'utf8')
  const afterRepair = run(repairDir, ['--strict'])
  assert.strictEqual(afterRepair.status, 0, afterRepair.stdout + afterRepair.stderr)
  assert.strictEqual(afterRepair.report.ok, true)

  const mismatchedPaywall = assertSoftOnly(writeCase(
    'mismatched-paywall',
    validSettings({ paywall: 'Paywall point: Section 3' }),
    validOutline()
  ), 'phase2.paywall-in-both')
  assert.match(mismatchedPaywall.normal.report.soft_warnings[0].evidence, /declares end of Section 3; outline marks Section 4/)

  // SOFT: paywall position ratio for >=5 sections.
  const lateOutline = validOutline({ includePaywall: false })
    .replace('The real owner knocks on the door |', 'The real owner knocks on the door (Paywall point) |')
  assertSoftOnly(writeCase(
    'late-paywall-ratio',
    validSettings({ paywall: 'Paywall point: Section 7' }),
    lateOutline
  ), 'phase2.paywall-position-ratio')
  const earlyOutline = validOutline({ includePaywall: false })
    .replace('She decides to check the camera footage |', 'She decides to check the camera footage (Paywall point) |')
  assertSoftOnly(writeCase(
    'early-paywall-ratio',
    validSettings({ paywall: 'Paywall point: Section 1' }),
    earlyOutline
  ), 'phase2.paywall-position-ratio')
  // 4 sections are exempt from the >=5 section paywall ratio check.
  const fourSectionOutline = [
    '# Section Outline',
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    `| ${outlineRow('Opening', 1, 'Opening conflict').join(' | ')} |`,
    `| ${outlineRow('Escalation', 2, 'Secret exposed').join(' | ')} |`,
    `| ${outlineRow('Twist', 3, 'Evidence lands (Paywall point)').join(' | ')} |`,
    `| ${outlineRow('Resolution', 4, 'Payoff and exit').join(' | ')} |`,
    '',
  ].join('\n')
  const shortFourSections = run(writeCase(
    'four-section-paywall-skip',
    validSettings({ target: '4000', reversal: 'Twist section: Section 3 of 4', paywall: 'Paywall point: Section 3' }),
    fourSectionOutline
  ), ['--strict'])
  assert.strictEqual(shortFourSections.status, 0, shortFourSections.stdout + shortFourSections.stderr)

  // Imported partial stories pass under --strict even with [to be filled] fields and fewer written sections.
  for (const [label, target] of [['numeric-full-target', '9000'], ['pending-target', '[to be filled]']]) {
    const importedSettings = validSettings({
      target,
      genre: 'Genre pack: [to be filled]',
      reversal: 'Twist section: Section 3 of 9',
      paywall: 'Paywall point: Section 3',
    }) + '\n## How the written part reads\n- Written through: Section 4, partial\n'
    const importedRes = run(writeCase(`imported-partial-${label}`, importedSettings, fourSectionOutline), ['--strict'])
    assert.strictEqual(importedRes.status, 0, `${label}: ${importedRes.stdout}${importedRes.stderr}`)
  }

  // Free-text genre labels are rejected and prompt re-selection.
  for (const [i, input] of ['enemies to lovers', 'billionaire boss and rival', 'second chance romance (historical variant)',
    'niche: office revenge', 'see references/genre-styles/mystery-short.md', 'mystery-short / horror-short'].entries()) {
    const result = assertSoftOnly(writeCase('noncanonical-' + i, validSettings({ genre: 'Genre pack: ' + input }), validOutline()), 'phase2.genre-reference-declared')
    assert.match(result.normal.report.soft_warnings[0].evidence, /re-selection|is not an existing pack slug|lists multiple packs/)
  }

  // Alternate filename genre-and-outline.md, optional "end" omission, and all checks report that filename.
  const altDir = path.join(tmpRoot, 'alt-settings-filename')
  fs.mkdirSync(altDir, { recursive: true })
  fs.writeFileSync(path.join(altDir, 'genre-and-outline.md'), validSettings({ platform: 'Substack', paywall: 'Paywall point: Section 4' }), 'utf8')
  fs.writeFileSync(path.join(altDir, 'section-outline.md'), validOutline(), 'utf8')
  const altRes = run(altDir, ['--strict'])
  assert.strictEqual(altRes.status, 0, altRes.stdout + altRes.stderr)
  assert.match(
    altRes.report.checks.find((c) => c.id === 'phase2.platform-declared').expected,
    /Substack/
  )
  assert.match(
    altRes.report.checks.find((c) => c.id === 'phase2.paywall-position-ratio').evidence,
    /by word target/
  )
  for (const chk of altRes.report.checks) {
    assert(!chk.file.includes('setting.md'), `expected genre-and-outline.md instead of setting.md in ${chk.id}: ${chk.file}`)
  }

  // Word-target skew: normal section count ratio but front-loaded words triggers advisory.
  const skewedRows = [
    ['Opening', 'Opening conflict', 'Tense', 'Hook 1', '2000'],
    ['Setup', 'Pressure rises', 'Unease', 'Hook 2', '1800'],
    ['Escalation', 'Before the turn', 'Build', 'Evidence lands (Paywall point)', '1800'],
    ['Counterattack', 'First payoff', 'Payoff', 'Hook 4', '500'],
    ['Twist', 'Truth revealed', 'Shock', 'Hook 5', '500'],
    ['Twist', 'Second reversal', 'Payoff', 'Hook 6', '500'],
    ['Climax', 'Full reckoning', 'Relief', 'Hook 7', '500'],
    ['Resolution', 'Hard stop', 'Echo', 'Walks away', '400'],
  ]
  const skewedOutline = [
    '# Section Outline',
    `| ${headers.join(' | ')} |`,
    `| ${headers.map(() => '---').join(' | ')} |`,
    ...skewedRows.map((row) => `| ${row.join(' | ')} |`),
    '',
  ].join('\n')
  const skewedPaywall = assertSoftOnly(
    writeCase('skewed-paywall-target-words', validSettings({ paywall: 'Paywall point: Section 3' }), skewedOutline),
    'phase2.paywall-position-ratio'
  )
  assert.match(skewedPaywall.normal.report.soft_warnings[0].evidence, /by word target 5600\/8000 ~70%/)

  const invalidInvocation = spawnSync(process.execPath, [verifier, '--unknown'], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  assert.strictEqual(invalidInvocation.status, 2)
  assert.match(invalidInvocation.stderr, /Usage/)

  // -- slice-genre-pack.js: section slicing by stage (plan 1-3 / write 4-5 / graceful fallback) --
  const slicer = path.join(repoRoot, 'skills/story-short-write/scripts/slice-genre-pack.js')
  const runSlicer = (args) => {
    const res = spawnSync(process.execPath, [slicer, ...args], { cwd: repoRoot, encoding: 'utf8' })
    return { status: res.status, stdout: res.stdout, stderr: res.stderr, json: res.status === 0 && args.includes('--json') ? JSON.parse(res.stdout) : null }
  }

  const planMystery = runSlicer(['--stage', 'plan', '--genre', 'mystery-short', '--json'])
  assert.strictEqual(planMystery.status, 0, planMystery.stderr)
  assert.strictEqual(planMystery.json.pack, 'mystery-short')
  assert.strictEqual(planMystery.json.sliced, true)
  assert.deepStrictEqual(planMystery.json.sections, ['1. Storyline Design', '2. Common Plot Patterns', '3. Character Design'])
  assert.match(planMystery.json.content, /## 1\. Storyline Design/)
  assert.match(planMystery.json.content, /## 3\. Character Design/)
  assert(!/## 4\. Prose Techniques/.test(planMystery.json.content), 'plan slice must exclude section 4')
  assert(!/## 5\. Sample Excerpts/.test(planMystery.json.content), 'plan slice must exclude section 5')
  assert(planMystery.json.saved_pct > 0, `expected positive savings, got ${planMystery.json.saved_pct}`)

  const writeMystery = runSlicer(['--stage', 'write', '--genre', 'mystery-short', '--json'])
  assert.strictEqual(writeMystery.status, 0, writeMystery.stderr)
  assert.deepStrictEqual(writeMystery.json.sections, ['4. Prose Techniques', '5. Sample Excerpts'])
  assert.match(writeMystery.json.content, /## 4\. Prose Techniques/)
  assert.match(writeMystery.json.content, /## 5\. Sample Excerpts/)
  assert(!/## 1\. Storyline Design/.test(writeMystery.json.content), 'write slice must exclude section 1')
  assert(!/## 3\. Character Design/.test(writeMystery.json.content), 'write slice must exclude section 3')
  assert(writeMystery.json.saved_pct > 0, `expected positive savings, got ${writeMystery.json.saved_pct}`)

  // Project settings and direct flags accept exact pack slugs or pack paths.
  for (const [i, genre] of ['Genre pack: meet-cute-romance', 'Genre pack: `references/genre-styles/meet-cute-romance.md`'].entries()) {
    const dir = writeCase('slice-canonical-' + i, validSettings({ genre }), validOutline())
    const res = runSlicer(['--stage', 'write', '--project', dir, '--json'])
    assert.strictEqual(res.status, 0, res.stderr)
    assert.strictEqual(res.json.pack, 'meet-cute-romance')
  }
  for (const input of ['mystery', 'soft detective', 'general', 'niche: underwater archaeology',
    'does-not-exist', 'references/genre-styles/missing.md', '[to be filled]', '']) {
    const res = runSlicer(['--stage', 'plan', '--genre', input])
    assert.strictEqual(res.status, 2, input)
    assert.match(res.stderr, /re-selection/)
  }
  const disguised = writeCase('slice-examples', validSettings({ genre: [
    '<!--', '- Genre pack: family-drama', '-->', '```markdown', '- Genre pack: feel-good', '```',
    '- Genre note: family-drama', '- Genre pack: mystery-short',
  ].join('\n') }), validOutline())
  assert.strictEqual(runSlicer(['--stage', 'write', '--project', disguised, '--json']).json.pack, 'mystery-short')
  assert.strictEqual(run(disguised, ['--strict']).status, 0)

  // Bold labels and bold values are accepted.
  for (const [i, genre] of ['**Genre pack**: fantasy-short', 'Genre pack: **fantasy-short**', '**Genre pack:** fantasy-short', '**Genre pack**: `fantasy-short`'].entries()) {
    const dir = writeCase('slice-bold-' + i, validSettings({ genre }), validOutline())
    const res = runSlicer(['--stage', 'plan', '--project', dir, '--json'])
    assert.strictEqual(res.status, 0, genre + res.stderr)
    assert.strictEqual(res.json.pack, 'fantasy-short', genre)
    assert.strictEqual(run(dir, ['--strict']).status, 0, genre)
  }
  for (const [i, [genre, pattern]] of [
    ['Genre pack:', /No "Genre pack:" field/],
    ['Genre pack: [to be filled]', /still reads \[to be filled\]/],
    ['Genre pack: feel-good\n- Genre pack: mystery-short', /has 2 "Genre pack:" fields/],
    ['Genre pack: mystery-short / horror-short', /lists multiple packs/],
    ['**Genre pack**: space opera', /"space opera" is not an existing pack slug/],
  ].entries()) {
    const dir = writeCase('slice-problem-' + i, validSettings({ genre }), validOutline())
    const res = runSlicer(['--stage', 'plan', '--project', dir])
    assert.strictEqual(res.status, 2, genre)
    assert.match(res.stderr, pattern, genre)
    const check = assertSoftOnly(dir, 'phase2.genre-reference-declared')
    assert.match(check.normal.report.soft_warnings[0].evidence, pattern.source.includes('--list') ? /existing pack slug/ : pattern, genre)
  }
  const longOnly = path.join(tmpRoot, 'long-profile')
  fs.mkdirSync(path.join(longOnly, 'settings'), { recursive: true })
  fs.writeFileSync(path.join(longOnly, 'settings', 'genre-positioning.md'), '- Genre pack: mystery-short', 'utf8')
  assert.strictEqual(runSlicer(['--stage', 'write', '--project', longOnly]).status, 2)

  const menu = runSlicer(['--list', '--json'])
  assert.strictEqual(menu.status, 0, menu.stderr)
  assert.strictEqual(menu.json.packs.length, 12)
  assert(menu.json.packs.includes('general-short'))
  assert.deepStrictEqual(menu.json.packs, [...menu.json.packs].sort((a, b) => `${a}.md`.localeCompare(`${b}.md`, 'en')))

  // --stage character (section 3)
  const charSlice = runSlicer(['--stage', 'character', '--genre', 'second-chance-romance', '--json'])
  assert.strictEqual(charSlice.status, 0, charSlice.stderr)
  assert.strictEqual(charSlice.json.sliced, true)
  assert(charSlice.json.content.includes('## 3. Character Design'))
  assert(!charSlice.json.content.includes('## 4. Prose Techniques'))

  // Non-v5 custom pack falls back to full text, and --no-examples cannot isolate samples.
  const customPackPath = path.join(tmpRoot, 'legacy-custom.md')
  fs.writeFileSync(customPackPath, '---\ngenre: custom\n---\n# Custom Pack\n\n## Old Structure\nContent stays as-is.\n', 'utf8')
  const legacyRes = runSlicer(['--stage', 'write', '--file', customPackPath, '--json'])
  assert.strictEqual(legacyRes.status, 0, legacyRes.stderr)
  assert.strictEqual(legacyRes.json.sliced, false)
  assert.match(legacyRes.json.content, /Old Structure/)

  const isolatedLegacy = runSlicer(['--stage', 'write', '--file', customPackPath, '--no-examples', '--json'])
  assert.strictEqual(isolatedLegacy.status, 2)
  assert.match(isolatedLegacy.stderr, /cannot isolate samples/)
  assert.strictEqual(isolatedLegacy.stdout, '')

  // All 12 current short-story packs slice cleanly for plan and write.
  const shortGenreDir = path.join(repoRoot, 'skills/story-short-write/references/genre-styles')
  const shortFiles = fs.readdirSync(shortGenreDir).filter((f) => f.endsWith('.md')).sort()
  assert.strictEqual(shortFiles.length, 12)
  for (const file of shortFiles) {
    const g = file.slice(0, -3)
    const p = runSlicer(['--stage', 'plan', '--genre', g, '--json'])
    const w = runSlicer(['--stage', 'write', '--genre', g, '--json'])
    assert.strictEqual(p.status, 0, `${g} plan failed`)
    assert.strictEqual(w.status, 0, `${g} write failed`)
    assert.strictEqual(p.json.sliced, true, `${g} plan should be v5 sliced`)
    assert.strictEqual(w.json.sliced, true, `${g} write should be v5 sliced`)
    assert.strictEqual(p.json.sections.length, 3, `${g} plan should have 3 sections`)
    assert.strictEqual(w.json.sections.length, 2, `${g} write should have 2 sections`)
  }

  const badSlicer = runSlicer(['--stage', 'invalid'])
  assert.strictEqual(badSlicer.status, 2)

  // -- recall_short_benchmark.js smoke: English report headings, benchmark recall, state-check --
  const recall = path.join(repoRoot, 'skills/story-short-write/scripts/recall_short_benchmark.js')
  const recallProject = path.join(tmpRoot, 'recall-project')
  const benchDir = path.join(recallProject, 'benchmarks', 'Clear Table')
  fs.mkdirSync(benchDir, { recursive: true })
  fs.writeFileSync(path.join(recallProject, 'setting.md'), [
    '- Working title: New Ledger',
    '### Reference books (when benchmarks exist)',
    '| Book | Main / Secondary reference | Same genre / Different genre | Techniques to learn |',
    '|---|---|---|---|',
    '| Clear Table | Main reference | Same genre | rhythm |',
    '### Character sketch',
    '- Harper: analyst',
    '- Ethan: spouse',
    '- Key props: ledger, key',
    '',
  ].join('\n'), 'utf8')
  fs.writeFileSync(path.join(benchDir, '_meta.json'), JSON.stringify({
    word_count: 9000,
    genre_detected: 'family drama',
    structure_counts: { reversal_type: 'information twist', plot_units: 1, plot_chains: 1, golden_quotes: 1 },
    voice_metrics: { median_para_words: 14, single_sentence_para_rate: 0.8, dialogue_ratio: 0.4, first_dialogue_word: 12, hook_rate: 0.9, paywall_ratio: 0.38, ending_type: 'comeuppance' },
  }, null, 2), 'utf8')
  fs.writeFileSync(path.join(benchDir, 'breakdown-report.md'), [
    '# Breakdown Report: Clear Table',
    '## Story Core',
    '**One-liner**: Harper exposes a hidden ledger at dinner.',
    '**Core emotional movement**: humiliation -> quiet evidence -> public payoff',
    '**Classic 80**: family dinner pressure',
    '**Innovation 20**: notarized bank ledger',
    '## Structure Breakdown',
    '| Part | Words | Share | Function | Section |',
    '|---|---|---|---|---|',
    '| Opening | 0-200 | 2% | hook | Opening |',
    '## Emotion Curve',
    '| Position | Emotion | Movement | Trigger | Hook |',
    '|---|---|---|---|---|',
    '| Opening | anger | pressure | papers | threat |',
    '## B. Opening Analysis',
    '| Dimension | Analysis |',
    '|---|---|',
    '| Opening hook form and opening pattern | Immediate papers on the table |',
    '## C. Ending Analysis',
    '| Dimension | Analysis |',
    '|---|---|',
    '| Ending type | Comeuppance |',
    '## A. Twist Analysis',
    '#### Main Twist',
    'Harper has the notarized ledger.',
    '## A. Character Analysis',
    '| Character | Role | Tag | Arc | Signature line |',
    '|---|---|---|---|---|',
    '| Harper | protagonist | calm analyst | turns the table | "Sign them." |',
    '**Character Relationships**:',
    '| Pair | Dynamic | Change | Function |',
    '|---|---|---|---|',
    '| Harper / Ethan | marriage | papers to payoff | stakes |',
    '## Reusable Structures',
    '1. **Dinner reveal**: pressure -> evidence -> payoff.',
    '',
  ].join('\n'), 'utf8')
  fs.writeFileSync(path.join(benchDir, 'writing-techniques.md'), [
    '# Writing Techniques',
    '#### Voice Slices',
    '**Slice 1 | Opening hook**',
    '> The anniversary dinner ended with divorce papers on the table.',
    '- Rhythm note: short setup, immediate stakes.',
    '#### Core Techniques Breakdown',
    '**Technique Totals**: 3 | Core Techniques Top 3: ledger payoff / calm confrontation / reversal',
    '#### Memorable Lines and Standout Dialogue',
    '| Stage / Tag | Source Quote | Why It Catches | How to Adapt |',
    '|---|---|---|---|',
    '| Opening hook | "Sign them and stop stalling." | Immediate threat | Keep the short demand |',
    '#### Core Scene Progression',
    '| Scene | Signal | Initial reaction | Pressure | Reveal |',
    '|---|---|---|---|---|',
    '| Section 1 dinner | Papers appear | Harper freezes | Ethan pushes | Harper reveals ledger |',
    '#### Pitfalls',
    '- Do not repeat the ledger list twice.',
    '',
  ].join('\n'), 'utf8')
  fs.writeFileSync(path.join(benchDir, 'plot-beats.md'), [
    '### Opening',
    'N1 **The papers land on the table.** Harper reads them.',
    '### Plot Segments',
    '| Unit ID | Where in the story | Nodes | How it develops | Payoff / Twist / Emotion | Story progression | Characters needed | Setting and premise |',
    '|---|---|---|---|---|---|---|---|',
    '| U1 | Opening | N1 | Papers land | anger | hooks the table | Harper, Ethan | family dinner |',
    '### Linked Sequences',
    '| Chain ID | Sequence Name | Segments included | Splittable | Handoff |',
    '|---|---|---|---|---|',
    '| SC-1 | Ledger payoff | U1 | Inseparable | Escalates from demand to proof |',
    '',
  ].join('\n'), 'utf8')

  const runRecall = (args) => {
    const res = spawnSync(process.execPath, [recall, ...args], { cwd: repoRoot, encoding: 'utf8' })
    return { status: res.status, stdout: res.stdout, stderr: res.stderr, json: res.status === 0 ? JSON.parse(res.stdout) : null }
  }
  const planRecall = runRecall(['--stage', 'plan', '--project', recallProject, '--json'])
  assert.strictEqual(planRecall.status, 0, planRecall.stderr)
  assert.strictEqual(planRecall.json.found, true)
  assert.match(planRecall.json.sections.story_core, /One-liner/)
  assert.match(planRecall.json.sections.five_beats, /Opening/)
  assert.match(planRecall.json.sections.emotional_curve, /anger/)
  assert.match(planRecall.json.sections.opening_analysis, /Immediate papers/)
  assert.match(planRecall.json.sections.characters, /Harper/)
  assert.match(planRecall.json.sections.reusable_structures, /Dinner reveal/)
  assert.strictEqual(planRecall.json.plot_units.length, 1)
  assert.strictEqual(planRecall.json.plot_chains.length, 1)
  assert.match(planRecall.json.sections.pitfalls, /ledger list/)

  const openingRecall = runRecall(['--stage', 'opening', '--project', recallProject, '--json'])
  assert.strictEqual(openingRecall.status, 0, openingRecall.stderr)
  assert.strictEqual(openingRecall.json.same_genre, true)
  assert.strictEqual(openingRecall.json.use_benchmark_slice, true)
  assert.strictEqual(openingRecall.json.slice.index, 1)
  assert.strictEqual(openingRecall.json.stage_plot_units.length, 1)
  assert.strictEqual(openingRecall.json.golden_quotes.length, 1)
  assert.match(openingRecall.json.techniques, /Top 3/)

  const draftDir = path.join(tmpRoot, 'state-project')
  fs.mkdirSync(draftDir, { recursive: true })
  fs.writeFileSync(path.join(draftDir, 'setting.md'), [
    '### Character sketch',
    '- Harper: analyst',
    '- Ethan: spouse',
    '- Key props: ledger, key',
    '',
  ].join('\n'), 'utf8')
  fs.writeFileSync(path.join(draftDir, 'draft.md'), [
    '### 1.',
    'Harper opened the folder and found the ledger on Monday.',
    'Ethan took the key before 5 p.m. and left the letter on the table.',
    '### 2.',
    'Harper put the key in her pocket. The ledger stayed on the desk with $5000.',
    '',
  ].join('\n'), 'utf8')
  const stateRecall = runRecall(['--stage', 'state-check', '--project', draftDir, '--json'])
  assert.strictEqual(stateRecall.status, 0, stateRecall.stderr)
  assert.strictEqual(stateRecall.json.has_body, true)
  assert.deepStrictEqual(stateRecall.json.declared_characters, ['Harper', 'Ethan'])
  assert.strictEqual(stateRecall.json.sections.length, 2)
  assert(stateRecall.json.total_words > 0)
  assert(stateRecall.json.prop_ledger.length >= 1)

  process.stdout.write('phase2-contract: all tests passed\n')
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true })
}
