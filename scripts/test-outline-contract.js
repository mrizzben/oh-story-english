#!/usr/bin/env node
'use strict'

const assert = require('assert')
const fs = require('fs')
const os = require('os')
const path = require('path')
const { spawnSync } = require('child_process')

const repoRoot = path.resolve(__dirname, '..')
const verifier = path.join(repoRoot, 'skills/story-long-write/scripts/check-outline-contract.js')
const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'outline-contract-'))

const FIELDS = [
  ['Core event', 'Ethan gets the backing track and decides to visit the veteran\'s home to hear his story'],
  ['Word target', '2500 words'],
  ['Stage position', 'Final stretch · Stage 2, Chapter 11'],
  ['Story arc', 'Arc 3: The Veteran\'s Tin Box, Step 1: Accepting the Trust'],
  ['Target emotion', 'Steady anticipation → the weight of being trusted'],
  ['Protagonist goal / key choice', 'Wants real material; chooses between filing the report and visiting the veteran'],
  ['Pacing', 'Advance'],
  ['Chapter structure formula', 'Invitation + visit + veteran speaks + promise made'],
  ['Opening hook', 'Hook up front — the old man slides the tin box across'],
  ['Payoff', 'No overt payoff; the job is to ground the grand narrative in a real person'],
  ['Chapter price', 'The tin box = the one thing the veteran never gave up; the ruler is set at Beat 1 (he even donated his medals)'],
  ['Closure status', 'Received + used, payoff and valuation held back, resolves in chapter 22'],
  ['Chapter can\'t reveal', 'Do not reveal what is inside the tin box yet'],
  ['Free writing zone', 'Details of the veteran\'s story, room furnishings, and dialogue are up to the writer'],
  ['Hard errors', 'None'],
]

function outline(overrides = {}) {
  const fields = FIELDS
    .filter(([name]) => overrides.dropField !== name)
    .map(([name, value]) => `- ${name}: ${overrides.fieldValues?.[name] ?? value}`)
  const table = overrides.plotTable ?? [
    '| # | Beat (who does what) | Purpose |',
    '|---|---|---|',
    '| 1 | Ethan receives the invitation | Setup |',
    '| 2 | The old man slides the tin box across and says he has kept it for decades | Climax |',
  ].join('\n')
  const acts = ['Setup', 'Development', 'Turn', 'Climax', 'Ending']
    .filter((act) => overrides.dropAct !== act)
    .map((act) => `- ${act}: This chapter's ${act} content`)
  return [
    '## Chapter outline (Chapter 21)',
    '',
    '### Chapter 21: The New Backing Track',
    ...fields,
    '',
    '#### How the chapter moves',
    ...acts,
    '',
    '#### Plot threading',
    '- Main thread: the source of the new work\'s material is settled',
    '- Secondary thread: none',
    '- Logic thread: gets the track → lacks material → accepts the invitation → takes on a promise',
    '',
    '#### Cast and relationships',
    '- Appearance order: Ethan, Harold',
    '- Relationship change: stranger being interviewed → entrusted with a promise',
    '',
    '#### Beat sheet',
    '- Beat sequence (fill the table row by row):',
    '',
    table,
    '',
  ].join('\n')
}

function writeCase(name, body, outlineName = 'chapter-021.md') {
  const dir = path.join(tmpRoot, name, 'outline')
  fs.mkdirSync(dir, { recursive: true })
  if (body !== null) fs.writeFileSync(path.join(dir, outlineName), body, 'utf8')
  return path.join(tmpRoot, name)
}

function run(project, chapter = '21', extraArgs = []) {
  const result = spawnSync(process.execPath, [verifier, '--json', ...extraArgs, '--project', project, '--chapter', chapter], {
    cwd: repoRoot,
    encoding: 'utf8',
  })
  let report = null
  if (result.stdout.trim()) report = JSON.parse(result.stdout)
  return { ...result, report }
}

const failureIds = (result) => result.report.failures.map((failure) => failure.id)
const hardIds = (result) => result.report.hard_failures.map((failure) => failure.id)
const softIds = (result) => result.report.soft_warnings.map((warning) => warning.id)

function assertSoftOnly(project, expectedId, chapter = '21') {
  const normal = run(project, chapter)
  assert.strictEqual(normal.status, 0, `${expectedId} normal: ${normal.stdout}${normal.stderr}`)
  assert.strictEqual(normal.report.ok, true)
  assert.strictEqual(normal.report.status, 'warn')
  assert.deepStrictEqual(hardIds(normal), [])
  assert.deepStrictEqual(failureIds(normal), [])
  assert(softIds(normal).includes(expectedId), `expected soft warning ${expectedId}, got ${JSON.stringify(softIds(normal))}`)
  assert(normal.report.findings.some((f) => f.id === expectedId && f.severity === 'advisory'))
  assert(normal.report.review_scope.some((f) => f.id === expectedId))

  const strict = run(project, chapter, ['--strict'])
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
  // A complete template outline must pass — false-positive defense comes first.
  const good = run(writeCase('valid', outline()))
  assert.strictEqual(good.status, 0, good.stdout + good.stderr)
  assert.strictEqual(good.report.ok, true)
  assert.strictEqual(good.report.status, 'pass')
  assert.deepStrictEqual(good.report.hard_failures, [])
  assert.deepStrictEqual(good.report.soft_warnings, [])
  assert.deepStrictEqual(good.report.findings, [])
  assert.deepStrictEqual(good.report.failures, [])
  const goodStrict = run(writeCase('valid-strict', outline()), '21', ['--strict'])
  assert.strictEqual(goodStrict.status, 0, goodStrict.stdout + goodStrict.stderr)
  assert.strictEqual(goodStrict.report.ok, true)

  // Bold field names and half-width colons must be accepted.
  const boldHalfWidth = outline().replace('- Target emotion:', '- **Target emotion**: ')
  const bold = run(writeCase('bold-halfwidth', boldHalfWidth))
  assert.strictEqual(bold.status, 0, bold.stdout + bold.stderr)
  assert.deepStrictEqual(bold.report.soft_warnings, [])

  // HARD: Target emotion / Protagonist goal / key choice are required and placeholders block (exit 1).
  const hollowIntent = run(writeCase('hollow-intent', outline({
    fieldValues: { 'Target emotion': '[TBD]' },
  })))
  assert.strictEqual(hollowIntent.status, 1)
  assert.strictEqual(hollowIntent.report.status, 'fail')
  assert(hardIds(hollowIntent).includes('outline.intent-fields-substantive'))
  assert(hollowIntent.report.findings.some((f) => f.id === 'outline.intent-fields-substantive' && f.severity === 'blocking'))
  assert.match(hollowIntent.report.hard_failures.find((f) => f.id === 'outline.intent-fields-substantive').evidence, /Target emotion/)

  const hollowGoal = run(writeCase('hollow-goal', outline({
    fieldValues: { 'Protagonist goal / key choice': '[TBD]' },
  })))
  assert.strictEqual(hollowGoal.status, 1)
  assert(hardIds(hollowGoal).includes('outline.intent-fields-substantive'))

  const braceIntent = run(writeCase('brace-intent', outline({
    fieldValues: { 'Target emotion': '{before → after}' },
  })))
  assert.strictEqual(braceIntent.status, 1)
  assert(hardIds(braceIntent).includes('outline.intent-fields-substantive'))

  // Missing either core intent line is also a HARD block.
  const droppedIntent = run(writeCase('missing-intent-field', outline({ dropField: 'Target emotion' })))
  assert.strictEqual(droppedIntent.status, 1)
  assert.deepStrictEqual(hardIds(droppedIntent), ['outline.intent-fields-substantive'])
  assert.deepStrictEqual(softIds(droppedIntent), [])
  assert.match(droppedIntent.report.hard_failures[0].evidence, /Target emotion/)
  assert.strictEqual(droppedIntent.report.repair_scope.length, 1)

  // Other fields still accept [TBD] without failing or warning.
  const hollowOther = run(writeCase('hollow-other', outline({
    fieldValues: { 'Hard errors': '[TBD]', Pacing: '[TBD]', 'Story arc': '[TBD]' },
  })))
  assert.strictEqual(hollowOther.status, 0, hollowOther.stdout + hollowOther.stderr)
  assert.strictEqual(hollowOther.report.ok, true)
  assert.deepStrictEqual(hollowOther.report.soft_warnings, [])

  // SOFT: missing regular fields (Opening hook / Payoff / Core event / Story arc) warn (exit 0), strict exits 1.
  const droppedHook = assertSoftOnly(writeCase('missing-hook', outline({ dropField: 'Opening hook' })), 'outline.required-fields')
  assert.match(droppedHook.normal.report.soft_warnings[0].evidence, /Opening hook/)
  assertSoftOnly(writeCase('missing-payoff', outline({ dropField: 'Payoff' })), 'outline.required-fields')

  // SOFT: one missing act (Setup / Development / Turn / Climax / Ending) warns, strict exits 1.
  assertSoftOnly(writeCase('missing-act', outline({ dropAct: 'Turn' })), 'outline.five-act')

  // SOFT: beat list, two columns, wrong third column, wrong column order warn, strict exits 1.
  assertSoftOnly(writeCase('plot-as-list', outline({
    plotTable: '1. Ethan receives the invitation [Setup]\n2. The old man slides the tin box across [Climax]',
  })), 'outline.plotpoint-table')

  // Three-column table is the default; the alternate Function header also passes cleanly.
  const threeCol = run(writeCase('plot-three-col', outline({
    plotTable: '| # | Beat | Function |\n|---|---|---|\n| 1 | Ethan receives the invitation | Setup |',
  })), '21', ['--strict'])
  assert.strictEqual(threeCol.status, 0, threeCol.stdout + threeCol.stderr)

  assertSoftOnly(writeCase('plot-two-col', outline({
    plotTable: '| # | Beat |\n|---|---|\n| 1 | Ethan receives the invitation |',
  })), 'outline.plotpoint-table')
  assertSoftOnly(writeCase('plot-wrong-third', outline({
    plotTable: '| # | Beat | Words |\n|---|---|---|\n| 1 | Ethan receives the invitation | 300 |',
  })), 'outline.plotpoint-table')
  // Four- and five-column tables with Resolution / Scope do pass (even under --strict); Scope must be last.
  for (const header of ['| # | Beat (who does what) | Purpose | Scope |', '| # | Beat (who does what) | Purpose | Resolution |', '| # | Beat (who does what) | Purpose | Resolution | Scope |']) {
    const cols = header.split('|').length - 2
    const body = `${header}\n|${'---|'.repeat(cols)}\n| 1 | Ethan receives the invitation | Setup |${' Loose |'.repeat(cols - 3)}`
    const result = run(writeCase(`plot-cols-${Buffer.from(header).toString('hex').slice(0, 24)}-${cols}`, outline({ plotTable: body })), '21', ['--strict'])
    assert.strictEqual(result.status, 0, header + result.stdout)
  }
  assertSoftOnly(writeCase('plot-bound-first', outline({
    plotTable: '| # | Beat (who does what) | Purpose | Scope | Resolution |\n|---|---|---|---|---|\n| 1 | Ethan receives the invitation | Setup | Invitation only | Loose |',
  })), 'outline.plotpoint-table')

  // Legacy English column labels (Function / Boundary) also pass.
  const legacyColumns = outline({ plotTable: [
    '| # | Beat (who does what) | Function | Resolution | Boundary |',
    '|---|---|---|---|---|',
    '| 1 | Ethan receives the invitation | Setup | Loose | Do not mention the tin box |',
    '| 2 | The old man slides the tin box across | Climax | Tight | Do not judge the moment; let him say how long he kept it |',
  ].join('\n') })
  const legacy = run(writeCase('legacy-column-names', legacyColumns), '21', ['--strict'])
  assert.strictEqual(legacy.status, 0, legacy.stdout + legacy.stderr)
  // "Chapter can't reveal" is optional: omitting it neither blocks nor warns.
  const noRelease = run(writeCase('missing-release', outline({ dropField: 'Chapter can\'t reveal' })), '21', ['--strict'])
  assert.strictEqual(noRelease.status, 0, noRelease.stdout + noRelease.stderr)
  assert.deepStrictEqual(noRelease.report.advisories, [])
  // SOFT: missing "How the chapter moves" subsection warns, strict exits 1.
  const noRoute = assertSoftOnly(writeCase('missing-route', outline().replace('#### How the chapter moves\n', '')), 'outline.subsections')
  assert.match(noRoute.normal.report.soft_warnings[0].evidence, /How the chapter moves/)

  // HARD: Word metric is optional; when written it can only be visible_words_v1.
  assert.doesNotMatch(outline(), /Word metric/)
  const badCaliber = run(writeCase('bad-caliber', outline() + '\n- Word metric: chars\n'))
  assert.strictEqual(badCaliber.status, 1)
  assert.deepStrictEqual(hardIds(badCaliber), ['outline.wordcount-target'])

  // Reading-experience fields are optional; a core-fields-only outline still passes strictly.
  const OPTIONAL = ['Stage position', 'Pacing', 'Chapter structure formula', 'Chapter price', 'Closure status', 'Free writing zone', 'Hard errors', 'Chapter can\'t reveal']
  const coreOnly = outline({ plotTable: [
    '| # | Beat (who does what) | Function | Boundary (do / don\'t) |',
    '|---|---|---|---|',
    '| 1 | Ethan receives the invitation | Setup | Do not mention the tin box |',
    '| 2 | The old man slides the tin box across | Climax | Do not judge the moment; let him say how long he kept it |',
  ].join('\n') }).split('\n').filter((line) => !OPTIONAL.some((name) => line.startsWith(`- ${name}:`))).join('\n')
  const core = run(writeCase('core-fields-only', coreOnly), '21', ['--strict'])
  assert.strictEqual(core.status, 0, core.stdout + core.stderr)

  // The four-column Scope table only checks structure, not the wording of do / don't.
  const newFourCol = run(writeCase('plot-new-four-col', outline({ plotTable: [
    '| # | Beat (who does what) | Purpose | Scope |',
    '|---|---|---|---|',
    '| 1 | Ethan receives the invitation | Setup | Invitation only |',
  ].join('\n') })), '21', ['--strict'])
  assert.strictEqual(newFourCol.status, 0, newFourCol.stdout + newFourCol.stderr)

  // SOFT: five columns but the middle column is not Resolution warns, strict exits 1.
  assertSoftOnly(writeCase('plot-wrong-fifth', outline({
    plotTable: [
      '| # | Beat (who does what) | Function | Words | Boundary |',
      '|---|---|---|---|---|',
      '| 1 | Ethan receives the invitation | Setup | 300 | Invitation only |',
    ].join('\n'),
  })), 'outline.plotpoint-table')

  // HARD: unparseable Word target or reversed Word range blocks (exit 1).
  const badTarget = run(writeCase('bad-target', outline({ fieldValues: { 'Word target': 'many words' } })))
  assert.strictEqual(badTarget.status, 1)
  assert(hardIds(badTarget).includes('outline.wordcount-target'))

  // Word target uses the same grammar as storyctl: common author phrasing works and values enter JSON.
  assert.deepStrictEqual(good.report.wordcount, { target: 2500, target_status: 'ok', range: null, range_status: 'missing' })
  const approxTarget = run(writeCase('target-approx', outline({ fieldValues: { 'Word target': 'about 2,500 words (short chapter)' } })))
  assert.strictEqual(approxTarget.status, 0, approxTarget.stdout)
  assert.strictEqual(approxTarget.report.wordcount.target, 2500)
  const rangeAsTarget = run(writeCase('target-as-range', outline({ fieldValues: { 'Word target': '2000-2600' } })))
  assert.strictEqual(rangeAsTarget.status, 1)
  assert.deepStrictEqual(hardIds(rangeAsTarget), ['outline.wordcount-target'])
  const authorRange = run(writeCase('author-range', outline() + '\n- Word range: 2000-2600 words\n'))
  assert.strictEqual(authorRange.status, 0, authorRange.stdout)
  assert.deepStrictEqual(authorRange.report.wordcount.range, { min: 2000, max: 2600 })
  const badRange = run(writeCase('author-range-reversed', outline() + '\n- Word range: 2600-2000\n'))
  assert.strictEqual(badRange.status, 1)
  assert.deepStrictEqual(hardIds(badRange), ['outline.wordcount-target'])

  // Imported historical chapters often have short wedges (< 500 words) or merged chapters (> 20,000 words):
  // new chapters without prose keep blocking, while a chapter with published prose allows 1-500000.
  for (const [label, wc] of [['short-wedge', '320 words'], ['merged-chapter', '45000 words']]) {
    const project = writeCase(`hist-${label}`, outline({ fieldValues: { 'Word target': wc } }))
    const strictRes = run(project)
    assert.strictEqual(strictRes.status, 1, label)
    assert.deepStrictEqual(hardIds(strictRes), ['outline.wordcount-target'])
    fs.mkdirSync(path.join(project, 'manuscript'), { recursive: true })
    fs.writeFileSync(path.join(project, 'manuscript', 'chapter-021-old-draft.md'), '# Chapter 21 Old Draft\n\nExisting historical prose.\n', 'utf8')
    const histRes = run(project)
    assert.strictEqual(histRes.status, 0, histRes.stdout + histRes.stderr)
  }

  // SOFT: outline references a missing setting file warns (exit 0), strict exits 1.
  const ghostRefBody = outline() + '\n#### Final setting and hook\n- Final setting: numbers follow `settings/world/economy.md`, ends at the door closing\n'
  assertSoftOnly(writeCase('ghost-ref', ghostRefBody), 'outline.setting-refs-exist')

  // A real file reference passes even strictly (bare filenames are not checked).
  const realRefProject = writeCase('real-ref', outline() + '\n#### Final setting and hook\n- Final setting: numbers follow `settings/world/economy.md`, market rates in `economy.md`\n')
  fs.mkdirSync(path.join(realRefProject, 'settings', 'world'), { recursive: true })
  fs.writeFileSync(path.join(realRefProject, 'settings', 'world', 'economy.md'), '# Economy\n', 'utf8')
  const realRef = run(realRefProject, '21', ['--strict'])
  assert.strictEqual(realRef.status, 0, realRef.stdout + realRef.stderr)

  const skillRef = run(writeCase('skill-ref', outline() + '\nsee `writing-craft.md` and `references/anti-ai-writing.md`'), '21', ['--strict'])
  assert.strictEqual(skillRef.status, 0, skillRef.stdout)
  for (const ref of ['../settings/pay.md', 'settings\\pay.md', './pay.md']) {
    const project = writeCase(`relative-${Buffer.from(ref).toString('hex')}`, outline() + `\nsee \`${ref}\``)
    assertSoftOnly(project, 'outline.setting-refs-exist')
    const normalized = ref.replace(/\\/g, '/')
    const target = path.resolve(project, 'outline', normalized.startsWith('settings/') ? '../' + normalized : normalized)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.mkdirSync(target)
    assertSoftOnly(project, 'outline.setting-refs-exist')
    fs.rmdirSync(target)
    fs.writeFileSync(target, '# Pay\nTen coins a day\n')
    assert.strictEqual(run(project, '21', ['--strict']).status, 0)
  }

  // HARD: readable but empty outline blocks (exit 1).
  const emptyOutline = run(writeCase('empty-file', '   \n'))
  assert.strictEqual(emptyOutline.status, 1)
  assert.deepStrictEqual(hardIds(emptyOutline), ['outline.readable'])

  const missingFile = run(writeCase('missing-file', null))
  assert.strictEqual(missingFile.status, 2)
  assert.match(missingFile.stderr, /No outline for chapter 21 under/)

  // Range outline (chapter-001-005.md) under --project --chapter N slices the chapter and validates it.
  const rangeProject = path.join(tmpRoot, 'range-outline-file')
  fs.mkdirSync(path.join(rangeProject, 'outline'), { recursive: true })
  const ch1Body = outline({ fieldValues: { 'Word target': '2200 words' } }).replace('### Chapter 21:', '### Chapter 1:')
  const ch2Body = outline({ fieldValues: { 'Word target': '2400 words' } }).replace('### Chapter 21:', '### Chapter 2:')
  fs.writeFileSync(path.join(rangeProject, 'outline', 'chapter-001-005.md'), `${ch1Body}\n\n${ch2Body}\n`, 'utf8')
  const rangeCh2 = run(rangeProject, '2', ['--strict'])
  assert.strictEqual(rangeCh2.status, 0, rangeCh2.stdout + rangeCh2.stderr)
  assert.strictEqual(rangeCh2.report.wordcount.target, 2400)

  // A missing chapter section inside a range outline must block, never fall back to validating the whole file.
  const rangeMissingCh3 = run(rangeProject, '3')
  assert.strictEqual(rangeMissingCh3.status, 1, rangeMissingCh3.stdout + rangeMissingCh3.stderr)
  assert.strictEqual(rangeMissingCh3.report.ok, false)
  assert.deepStrictEqual(hardIds(rangeMissingCh3), ['outline.chapter-slice-found'])

  const invalid = spawnSync(process.execPath, [verifier, '--unknown'], { cwd: repoRoot, encoding: 'utf8' })
  assert.strictEqual(invalid.status, 2)
  assert.match(invalid.stderr, /Usage/)

  process.stdout.write('outline-contract: all tests passed\n')
} finally {
  fs.rmSync(tmpRoot, { recursive: true, force: true })
}
