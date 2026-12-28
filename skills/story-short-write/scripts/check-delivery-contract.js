#!/usr/bin/env node
/**
 * Deterministic delivery verifier & section counter for story-short-write.
 *
 * Usage:
 *   node scripts/check-delivery-contract.js --json [--strict] \
 *     --min-words N --max-words N --sections N [--min-section-words N] [--check-contract] [project-dir]
 *   node scripts/check-delivery-contract.js --counts [--json] [project-dir-or-file]
 *
 * --check-contract validates only parameters before writing; it is not delivery approval.
 * --counts prints opening-hook and per-section word counts without requiring delivery bounds.
 * Exit: 0 = pass (no hard failures; soft warnings allowed unless --strict),
 *       1 = blocking delivery failures (or soft warnings under --strict),
 *       2 = invalid invocation.
 *
 * The verifier only checks user-visible size and shape. It does not score prose,
 * causality, emotion, or any other semantic quality dimension.
 */

'use strict'

const fs = require('fs')
const path = require('path')

const MARKERS = [
  { style: 'numeric-heading', pattern: /^###\s*\d+\.?$/ },
  { style: 'section-heading', pattern: /^###\s*Section\s+\d+(?:[.:\s\-–—].{0,60})?$/i },
  { style: 'chapter-heading', pattern: /^###\s*Chapter\s+\d+(?:[.:\s\-–—].{0,60})?$/i },
]

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu
const OPENING_HEADING_RE = /^#{1,6}\s*Opening hook\s*$/i
const DIVIDER_LINE_RE = /^(?:[—\-]{2,}|(?:\.\s*){3,}|[*_=~]{3,}|…+)$/u
const POV_HEADER_LINE_RE = /^\s*\[[^\]\n]{1,40}(?:\bPOV\b|perspective|bonus|epilogue|afterword)(?:\([^)]*\))?\]\s*$/i
const ONOMATOPOEIA_EM_DASH_RE = /^(?:bang|crash|boom|slam|thud|whoosh|clang|ring|buzz|pop|snap|crack|wham|pow)[\s—!?.\-]*$/i
const SPEECH_RE = /(?:“[^”\n]*”|"[^"\n]*"|«[^»\n]*»)/g

function readBody(file) {
  try {
    const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')
    return { ok: text.trim().length > 0, text }
  } catch (error) {
    return { ok: false, text: '', error: error.message }
  }
}

function visibleWords(text) {
  const matches = String(text || '').match(WORD_RE)
  return matches ? matches.length : 0
}

function markerFor(line) {
  const trimmed = line.trim()
  return MARKERS.find((entry) => entry.pattern.test(trimmed)) || null
}

function markerNumber(text) {
  if (/^###\s*Section\b/i.test(text)) {
    const match = text.match(/Section\s+(\d+)/i)
    return match ? Number(match[1]) : null
  }
  if (/^###\s*Chapter\b/i.test(text)) {
    const match = text.match(/Chapter\s+(\d+)/i)
    return match ? Number(match[1]) : null
  }
  const match = text.match(/\d+/)
  return match ? Number(match[0]) : null
}

function isStructuralNonProse(trimmed) {
  return /^#{1,6}\s/.test(trimmed) || OPENING_HEADING_RE.test(trimmed) || /^-{3,}$/.test(trimmed) || /^[*_]{3,}$/.test(trimmed)
}

function stripHtmlCommentsFromLines(rawLines) {
  const unclosed = new Set()
  for (;;) {
    const out = []
    let open = false
    let openedAt = null
    rawLines.forEach((raw, index) => {
      let text = ''
      let cursor = 0
      while (cursor < raw.length) {
        if (open) {
          const close = raw.indexOf('-->', cursor)
          if (close === -1) {
            cursor = raw.length
            break
          }
          cursor = close + 3
          open = false
          continue
        }
        const start = raw.indexOf('<!--', cursor)
        if (start === -1) {
          text += raw.slice(cursor)
          break
        }
        text += raw.slice(cursor, start)
        cursor = start + 4
        const key = `${index}:${start}`
        if (unclosed.has(key)) continue
        open = true
        openedAt = key
      }
      out.push(text)
    })
    if (!(open && openedAt !== null)) return out
    unclosed.add(openedAt)
  }
}

/**
 * Extract section markers in one of the supported styles:
 * `### 1.`, `### Section 1`, or `### Chapter 1`.
 */
function extractMarkers(lines) {
  return lines
    .map((line, index) => ({ line: index + 1, marker: markerFor(line), text: line.trim() }))
    .filter((entry) => entry.marker)
}

function detectOpeningHook(cleanLines, markers) {
  if (markers.length < 1) {
    return { placement: 'none', words: 0, openingText: '' }
  }
  const preLines = []
  for (let i = 0; i < markers[0].line - 1; i++) {
    const trimmed = cleanLines[i].trim()
    if (!trimmed || isStructuralNonProse(trimmed) || DIVIDER_LINE_RE.test(trimmed)) continue
    preLines.push(trimmed)
  }
  const words = visibleWords(preLines.join('\n'))
  if (words > 0) {
    return {
      placement: 'before-first-marker',
      words,
      openingText: preLines.join('\n'),
    }
  }
  return { placement: 'none', words: 0, openingText: '' }
}

function countNarrationEmDashes(bodyLines) {
  let count = 0
  for (const { line } of bodyLines) {
    if (DIVIDER_LINE_RE.test(line)) continue
    if (ONOMATOPOEIA_EM_DASH_RE.test(line.trim())) continue
    const narration = line.replace(SPEECH_RE, '')
    const matches = narration.match(/—/g)
    if (matches) count += matches.length
  }
  return count
}

function detectPaywallSection(project) {
  for (const name of ['setting.md', 'genre-and-outline.md']) {
    const file = path.join(project, name)
    if (!fs.existsSync(file)) continue
    try {
      const text = fs.readFileSync(file, 'utf8')
      const match = text.match(/Paywall point\s*:\s*(?:Section\s+)?(\d+)/i)
      if (match) return { section: Number(match[1]), source: name }
    } catch {
      // ignore unreadable optional file
    }
  }
  const outlineFile = path.join(project, 'section-outline.md')
  if (fs.existsSync(outlineFile)) {
    try {
      const lines = fs.readFileSync(outlineFile, 'utf8').split(/\r?\n/)
      let inTable = false
      let rowIndex = 0
      const hits = []
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
          if (inTable && rowIndex > 0) break
          continue
        }
        const cells = trimmed.slice(1, -1).split('|').map((c) => c.trim())
        if (!inTable) {
          if (cells[0] === 'Where in the story' || cells[0] === 'Story section / function') inTable = true
          continue
        }
        if (cells.every((c) => /^:?-{3,}:?$/.test(c))) continue
        rowIndex++
        if (/Paywall/i.test(trimmed)) hits.push(rowIndex)
      }
      if (hits.length === 1) return { section: hits[0], source: 'section-outline.md' }
    } catch {
      // ignore unreadable optional file
    }
  }
  return { section: null, source: null }
}

function detectTargetWords(project) {
  if (!project) return null
  for (const name of ['setting.md', 'genre-and-outline.md']) {
    const file = path.join(project, name)
    if (!fs.existsSync(file)) continue
    try {
      const text = fs.readFileSync(file, 'utf8').replace(/,/g, '')
      const match = text.match(/Word target\s*:\s*(?:about|approx\.?|~)?\s*(\d+)\s*(?:words?)?(?:\s*(?:[-–—~]|\bto\b)\s*(\d+))?/i)
      if (match) {
        const low = Number(match[1])
        const high = match[2] ? Number(match[2]) : low
        if (low >= 1000 && high >= low) return Math.round((low + high) / 2)
      }
    } catch {
      // ignore unreadable optional file
    }
  }
  return null
}

function collectBodyLines(cleanLines, markers) {
  const excludedLines = new Set(markers.map((entry) => entry.line - 1))
  return cleanLines
    .map((line, index) => ({ line: line.trim(), index }))
    .filter(({ line, index }) => (
      line !== ''
      && !excludedLines.has(index)
      && !isStructuralNonProse(line)
      && !DIVIDER_LINE_RE.test(line)
      && !POV_HEADER_LINE_RE.test(line)
    ))
}

function analyzeDialogue(bodyLines) {
  let quotedWords = 0
  let dialogueSpans = 0
  let longDialogue30 = 0
  for (const { line } of bodyLines) {
    let match
    SPEECH_RE.lastIndex = 0
    while ((match = SPEECH_RE.exec(line)) !== null) {
      const inner = match[0].slice(1, -1)
      const words = visibleWords(inner)
      quotedWords += words
      dialogueSpans++
      if (words >= 30) longDialogue30++
    }
  }
  return {
    quotedWords,
    speechWords: quotedWords,
    dialogueSpans,
    longDialogue30,
    longDialogue30Ratio: dialogueSpans === 0 ? 0 : Number((longDialogue30 / dialogueSpans).toFixed(4)),
  }
}

function computeMedian(lengths) {
  if (lengths.length === 0) return 0
  const sorted = [...lengths].sort((a, b) => a - b)
  const mid = Math.floor(sorted.length / 2)
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2
  return Number(median.toFixed(1))
}

function countSections(text, projectDir = null) {
  const lines = text.replace(/\r\n?/g, '\n').replace(/\n+$/, '\n').split('\n')
  const cleanLines = stripHtmlCommentsFromLines(lines)
  const markers = extractMarkers(lines)
  const openingHook = detectOpeningHook(cleanLines, markers)
  const bodyLines = collectBodyLines(cleanLines, markers)

  const sections = markers.map((entry, index) => {
    const start = entry.line
    const end = index + 1 < markers.length ? markers[index + 1].line - 1 : cleanLines.length
    const secBody = bodyLines.filter((b) => b.index >= start && b.index < end)
    const secLines = secBody.length
    const secBodyWords = secBody.reduce((sum, b) => sum + visibleWords(b.line), 0)
    const avgWords = secLines > 0 ? Number((secBodyWords / secLines).toFixed(1)) : 0
    return { section: index + 1, marker: entry.text, words: secBodyWords, lines: secLines, avg_words: avgWords }
  })

  const paraLengths = bodyLines.map(({ line }) => visibleWords(line)).filter((len) => len > 0)
  const bodyWords = paraLengths.reduce((sum, len) => sum + len, 0)
  const medianParaWords = computeMedian(paraLengths)
  const avgParaWords = paraLengths.length > 0 ? Number((bodyWords / paraLengths.length).toFixed(1)) : 0
  const short18Ratio = paraLengths.length > 0
    ? Number((paraLengths.filter((len) => len <= 18).length / paraLengths.length).toFixed(4))
    : 0
  const paragraphRhythmHint = paraLengths.length >= 20 && short18Ratio > 0.83
    ? `Paragraphs of <=18 words make up ${(short18Ratio * 100).toFixed(1)}%, which is choppy; for scene setting, item lists or confrontations, keep 25-45 word complete paragraphs.`
    : null
  const dialogue = analyzeDialogue(bodyLines)

  const paywallInfo = projectDir ? detectPaywallSection(projectDir) : { section: null, source: null }
  const targetWords = projectDir ? detectTargetWords(projectDir) : null
  let paywallPreviewRatio = null
  if (paywallInfo.section !== null && paywallInfo.section >= 1 && paywallInfo.section <= markers.length && bodyWords > 0) {
    const endLineIdx = paywallInfo.section < markers.length ? markers[paywallInfo.section].line - 1 : cleanLines.length
    const cumBodyWords = bodyLines
      .filter(({ index }) => index < endLineIdx)
      .reduce((sum, { line }) => sum + visibleWords(line), 0)
    const denom = (targetWords && bodyWords < targetWords * 0.85) ? targetWords : bodyWords
    paywallPreviewRatio = Number((cumBodyWords / denom).toFixed(4))
  }

  const totalWords = visibleWords(text)
  const denseSections = sections
    .filter((s) => s.lines > 0 && s.avg_words > 18)
    .map((s) => ({ section: s.section, lines: s.lines, avg_words: s.avg_words }))
  return {
    total_words: totalWords,
    body_words: bodyWords,
    opening_hook_words: openingHook.words,
    opening_hook_placement: openingHook.placement,
    median_para_words: medianParaWords,
    avg_para_words: avgParaWords,
    short_18_ratio: short18Ratio,
    paragraph_rhythm_hint: paragraphRhythmHint,
    long_dialogue_30_ratio: dialogue.longDialogue30Ratio,
    paywall_preview_ratio: paywallPreviewRatio,
    section_count: sections.length,
    dense_sections: denseSections,
    sections,
  }
}

function makeCheck(id, ok, evidence, expected, repair, severity = 'blocking') {
  return {
    id,
    ok,
    severity,
    file: 'draft.md',
    evidence,
    expected,
    references: ['SKILL.md'],
    repair,
  }
}

function verify(projectDir, contract, options = {}) {
  const strict = Boolean(options && options.strict)
  const project = path.resolve(projectDir)
  const bodyFile = path.join(project, 'draft.md')
  const bodyRead = readBody(bodyFile)
  const checks = []

  checks.push(makeCheck(
    'delivery.body-readable',
    bodyRead.ok,
    bodyRead.ok ? 'draft.md exists and is non-empty' : (bodyRead.error || 'draft.md is empty'),
    'A non-empty draft.md exists in the project directory',
    'Only create or restore draft.md; do not change setting.md or section-outline.md.',
    'blocking'
  ))
  if (!bodyRead.ok) return report(project, contract, checks, { strict })

  const lines = bodyRead.text.replace(/\r\n?/g, '\n').replace(/\n+$/, '\n').split('\n')

  const placeholderLines = []
  lines.forEach((line, index) => {
    if (/\{[^}\n]*\}/.test(line)) placeholderLines.push(index + 1)
  })
  checks.push(makeCheck(
    'delivery.no-template-placeholders',
    placeholderLines.length === 0,
    placeholderLines.length ? `Draft contains unfilled {} placeholders (lines: ${placeholderLines.join(', ')})` : 'Draft has no unfilled {} placeholders',
    'Draft must not retain unfilled {} template placeholders',
    'Only replace the unfilled {} placeholders on the reported lines; do not change the rest of the draft.',
    'blocking'
  ))

  const cleanLines = stripHtmlCommentsFromLines(lines)
  const markers = extractMarkers(lines)
  const openingHook = detectOpeningHook(cleanLines, markers)
  const bodyLines = collectBodyLines(cleanLines, markers)
  const paraLengths = bodyLines.map(({ line }) => visibleWords(line)).filter((len) => len > 0)
  const bodyWords = paraLengths.reduce((sum, len) => sum + len, 0)

  const actual = visibleWords(bodyRead.text)
  const hardFloorWords = Math.ceil(contract.minWords * 0.5)
  const catastrophicUnderLength = actual < contract.minWords * 0.5
  const inRange = actual >= contract.minWords && actual <= contract.maxWords
  checks.push({
    ...makeCheck(
      'delivery.visible-words',
      inRange,
      `Visible words: ${actual} (total_words=${actual}, body_words=${bodyWords})` + (catastrophicUnderLength ? ` (below 50% of floor: ${hardFloorWords})` : ''),
      `User requested ${contract.minWords}-${contract.maxWords} words (hard floor >= ${hardFloorWords})`,
      catastrophicUnderLength
        ? 'The draft is below half the target floor; complete the missing plot and scenes before delivery.'
        : (actual < contract.minWords
          ? 'Check word count: if it must reach the floor, expand actions, consequences or dialogue in existing beats only; if this is a deliberate tight ending, note it for the author.'
          : 'Check word count: if trimming, cut repeated explanation, recap and scenes with no function; keep evidence and payoff.'),
      catastrophicUnderLength ? 'blocking' : 'advisory'
    ),
    actual_words: actual,
    hard_floor_words: hardFloorWords,
  })

  const sectionCounts = markers.map((entry, index) => {
    const start = entry.line
    const end = index + 1 < markers.length ? markers[index + 1].line - 1 : cleanLines.length
    const secBody = bodyLines.filter((b) => b.index >= start && b.index < end)
    const secLines = secBody.length
    const secBodyWords = secBody.reduce((sum, b) => sum + visibleWords(b.line), 0)
    const avgWords = secLines > 0 ? Number((secBodyWords / secLines).toFixed(1)) : 0
    return { section: index + 1, marker: entry.text, words: secBodyWords, lines: secLines, avg_words: avgWords }
  })

  checks.push(makeCheck(
    'delivery.section-count',
    markers.length === contract.sections,
    `Found ${markers.length} section markers: ${markers.map((entry) => entry.text).join(', ') || 'none'}`,
    `Aim for ${contract.sections} sections in the draft`,
    'Check section count: fix missing or extra section markers; if merging or splitting sections deliberately with continuous numbering, confirm and keep.',
    'advisory'
  ))

  if (contract.minSectionWords != null) {
    for (const [index, entry] of markers.entries()) {
      const count = sectionCounts[index].words
      checks.push({
        ...makeCheck(
          'delivery.section-min-words',
          count >= contract.minSectionWords,
          `${entry.text} body words: ${count}`,
          `Aim for at least ${contract.minSectionWords} words per section (excluding the marker)`,
          `Check Section ${index + 1} length: if rushed, expand actions, consequences or dialogue in existing beats; if a deliberately fast section, confirm and keep.`,
          'advisory'
        ),
        section: index + 1,
        actual_words: count,
      })
    }
  }
  const styles = new Set(markers.map((entry) => entry.marker.style))
  checks.push(makeCheck(
    'delivery.section-style',
    markers.length > 0 && styles.size === 1,
    markers.length ? `Section marker styles: ${Array.from(styles).join(', ')}` : 'No recognizable section markers',
    'Use one allowed section marker style consistently: ### 1. / ### Section 1 / ### Chapter 1',
    'Check marker style: normally use one style throughout; change marker lines only, not prose.',
    'advisory'
  ))

  const numericSequence = markers.map((entry) => markerNumber(entry.text))
  const sequenceOk = markers.length > 0 && (
    numericSequence.every((number) => number !== null)
      ? numericSequence.every((number, index) => number === index + 1)
      : new Set(markers.map((entry) => entry.text)).size === markers.length
  )
  checks.push(makeCheck(
    'delivery.section-sequence',
    sequenceOk,
    `Section sequence: ${markers.map((entry) => entry.text).join(', ') || 'none'}`,
    'Numbered sections increase continuously from 1; chapter titles must not repeat',
    'Fix only section marker numbering; do not change prose.',
    'blocking'
  ))

  const markerLines = new Set(markers.map((entry) => entry.line - 1))
  const blankAllowedNeighbors = new Set(markerLines)
  lines.forEach((line, index) => {
    const trimmed = line.trim()
    if (OPENING_HEADING_RE.test(trimmed) || POV_HEADER_LINE_RE.test(trimmed)) {
      blankAllowedNeighbors.add(index)
    }
  })
  const invalidBlankLines = []
  for (let index = 0; index < lines.length; index++) {
    if (lines[index].trim() !== '') continue
    const isEdge = index === 0 || index === lines.length - 1
    const touchesAllowed = blankAllowedNeighbors.has(index - 1) || blankAllowedNeighbors.has(index + 1)
    if (!isEdge && !touchesAllowed) invalidBlankLines.push(index + 1)
  }
  checks.push(makeCheck(
    'delivery.blank-lines',
    invalidBlankLines.length === 0,
    invalidBlankLines.length ? `Blank lines between paragraphs: ${invalidBlankLines.join(', ')}` : 'No blank lines between paragraphs',
    'Allow blank lines only at file edges, beside section markers, ### Opening hook, or [Name POV] headers; keep prose paragraphs on single newlines',
    'Check reported blank lines: remove extra blank lines when the target platform needs tight spacing; keep deliberate scene breaks.',
    'advisory'
  ))

  // Short-form reading rhythm (all advisory; no hard blocks).
  let paraRhythmOk = true
  let paraRhythmEvidence = 'Draft has no prose paragraphs'
  if (paraLengths.length > 0) {
    const median = computeMedian(paraLengths)
    const short18Ratio = paraLengths.filter((len) => len <= 18).length / paraLengths.length
    const over60Count = paraLengths.filter((len) => len > 60).length
    const over60Ratio = over60Count / paraLengths.length
    paraRhythmOk = median <= 18 && over60Ratio <= 0.03
    paraRhythmEvidence = `${paraLengths.length} paragraphs; median length ${median} words; <=18-word short paragraphs ${(short18Ratio * 100).toFixed(1)}%; >60-word paragraphs ${over60Count} (${(over60Ratio * 100).toFixed(1)}%)`
  }
  checks.push(makeCheck(
    'delivery.short-para-rhythm',
    paraRhythmOk,
    paraRhythmEvidence,
    'Aim for median paragraph length <=18 words and >60-word paragraphs <=3% for mobile reading rhythm',
    'Check overlong paragraphs: split multi-action or multi-info paragraphs by shot or sentence; keep deliberate long deduction or lyrical paragraphs.',
    'advisory'
  ))

  let dialogueOk = true
  let dialogueEvidence = 'Draft has fewer than 100 words; skipping dialogue share check'
  let longDialogueOk = true
  let longDialogueEvidence = 'Draft has fewer than 100 words; skipping long dialogue check'
  if (bodyWords >= 100) {
    const dial = analyzeDialogue(bodyLines)
    const dialogueRatio = dial.speechWords / bodyWords
    dialogueOk = dialogueRatio >= 0.15
    dialogueEvidence = `Quoted dialogue ${dial.quotedWords} / ${bodyWords} words (${(dialogueRatio * 100).toFixed(1)}%)`
    if (dial.dialogueSpans >= 5) {
      longDialogueOk = dial.longDialogue30Ratio <= 0.35
      longDialogueEvidence = `Long dialogue (>=30 words) ${dial.longDialogue30} / ${dial.dialogueSpans} lines (${(dial.longDialogue30Ratio * 100).toFixed(1)}%)`
    } else {
      longDialogueEvidence = `Fewer than 5 dialogue lines (${dial.dialogueSpans}); skipping long dialogue check`
    }
  }
  checks.push(makeCheck(
    'delivery.short-dialogue-share',
    dialogueOk,
    dialogueEvidence,
    'Conflict-driven short stories should carry plot through quoted dialogue (soft floor >=15%)',
    'Check dialogue share: if low and the middle summarizes conflict in narration, turn it into confrontation or short verbal exchanges; if first-person suspense or comic monologue, confirm it is intentional.',
    'advisory'
  ))
  checks.push(makeCheck(
    'delivery.short-long-dialogue',
    longDialogueOk,
    longDialogueEvidence,
    'Single dialogue lines of >=30 words should be <=35% of dialogue lines, avoiding speech-like lectures',
    'Check long dialogue: split monologues over 30 words into short back-and-forth exchanges, or insert action, interruption and reaction.',
    'advisory'
  ))

  let emDashOk = true
  let emDashEvidence = 'Draft has fewer than 100 words; skipping narration em-dash check'
  if (bodyWords >= 100) {
    const narrationEmDash = countNarrationEmDashes(bodyLines)
    const per1k = (narrationEmDash / bodyWords) * 1000
    emDashOk = narrationEmDash < 6 || per1k < 1.5
    emDashEvidence = `Narration em dashes: ${narrationEmDash} (~${per1k.toFixed(1)} per 1,000 words)`
  }
  checks.push(makeCheck(
    'delivery.short-em-dash',
    emDashOk,
    emDashEvidence,
    'Use few em dashes in narration (warn when >=6 and >=1.5 per 1,000 words; dialogue interruptions excluded)',
    'Check narration em dashes: split explanatory dashes into two short sentences or delete redundant explanation; keep necessary pauses.',
    'advisory'
  ))

  // Actual paywall cumulative share (advisory; optional for non-serial platforms).
  const paywallInfo = detectPaywallSection(project)
  let paywallRatioOk = true
  let paywallRatioEvidence = 'No paywall section declared; skipping paywall ratio check'
  if (paywallInfo.section !== null && markers.length >= 2 && bodyWords > 0) {
    if (paywallInfo.section < 1 || paywallInfo.section > markers.length) {
      paywallRatioOk = false
      paywallRatioEvidence = `${paywallInfo.source} declares a paywall at Section ${paywallInfo.section}, but the draft has ${markers.length} sections`
    } else {
      const endLineIdx = paywallInfo.section < markers.length ? markers[paywallInfo.section].line - 1 : cleanLines.length
      const cumBodyWords = bodyLines
        .filter(({ index }) => index < endLineIdx)
        .reduce((sum, { line }) => sum + visibleWords(line), 0)
      const ratio = Number((cumBodyWords / bodyWords).toFixed(4))
      paywallRatioOk = ratio >= 0.30 && ratio <= 0.45
      paywallRatioEvidence = `${paywallInfo.source} declares paywall at end of Section ${paywallInfo.section}: cumulative draft words ${cumBodyWords} / ${bodyWords} (${(ratio * 100).toFixed(1)}%)`
    }
  }
  checks.push(makeCheck(
    'delivery.short-paywall-ratio',
    paywallRatioOk,
    paywallRatioEvidence,
    'For serial platforms, aim for the paywall section end at 30%-45% of actual draft words',
    'Check free-portion length: if late, compress setup or move the paywall earlier; if early, strengthen stakes. Deliberate slow-burn builds can be confirmed and kept.',
    'advisory'
  ))

  return report(project, contract, checks, {
    strict,
    sectionCounts,
    openingHookWords: openingHook.words,
    openingHookPlacement: openingHook.placement,
    totalWords: actual,
    bodyWords,
  })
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
    ...(item.section === undefined ? {} : { section: item.section, actual_words: item.actual_words }),
  }
}

function report(project, contract, checks, options = {}) {
  const strict = Boolean(options && options.strict)
  const hardFailures = checks.filter((check) => !check.ok && check.severity === 'blocking')
  const softWarnings = checks.filter((check) => !check.ok && check.severity === 'advisory')
  const findings = [...hardFailures, ...softWarnings]
  const failures = strict ? findings : hardFailures
  return {
    schema_version: 1,
    verifier: 'story-short-write.delivery-contract',
    scope: 'delivery',
    project,
    strict,
    contract: {
      metric: 'visible_words_v1',
      min_words: contract.minWords,
      max_words: contract.maxWords,
      sections: contract.sections,
      min_section_words: contract.minSectionWords ?? null,
    },
    ...(options.sectionCounts ? {
      total_words: options.totalWords ?? 0,
      body_words: options.bodyWords ?? 0,
      opening_hook_words: options.openingHookWords ?? 0,
      opening_hook_placement: options.openingHookPlacement ?? 'none',
      section_counts: options.sectionCounts,
    } : {}),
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

function parsePositiveInteger(value) {
  if (!/^[1-9]\d*$/.test(value || '')) return null
  const number = Number(value)
  return Number.isSafeInteger(number) ? number : null
}

function parseArgs(argv) {
  const values = {}
  const positional = []
  let strict = false
  let counts = false
  let json = false
  const flagMap = {
    '--min-words': '--min-words',
    '--max-words': '--max-words',
    '--sections': '--sections',
    '--min-section-words': '--min-section-words',
  }
  for (let index = 0; index < argv.length; index++) {
    const arg = argv[index]
    if (arg === '--json') { json = true; continue }
    if (arg === '--check-contract') continue
    if (arg === '--strict') { strict = true; continue }
    if (arg === '--counts') { counts = true; continue }
    if (Object.prototype.hasOwnProperty.call(flagMap, arg)) {
      if (index + 1 >= argv.length || argv[index + 1].startsWith('--')) return null
      values[arg] = parsePositiveInteger(argv[++index])
      if (values[arg] === null) return null
      continue
    }
    if (arg.startsWith('--')) return null
    positional.push(arg)
  }
  if (positional.length > 1) return null
  if (counts) {
    return {
      mode: 'counts',
      json,
      target: positional[0] || '.',
    }
  }
  if (!values['--min-words'] || !values['--max-words'] || !values['--sections']) return null
  if (values['--min-words'] > values['--max-words']) return null
  // The shortest allowed marker `### 1.` contributes one visible word.
  const sections = values['--sections']
  const minimumWords = sections * ((values['--min-section-words'] ?? 0) + 1)
  if (minimumWords > values['--max-words']) return null
  return {
    mode: 'verify',
    json,
    project: positional[0] || '.',
    strict,
    contract: {
      minWords: values['--min-words'],
      maxWords: values['--max-words'],
      sections: values['--sections'],
      minSectionWords: values['--min-section-words'] ?? null,
    },
  }
}

const USAGE = 'Usage: node scripts/check-delivery-contract.js --json [--strict] --min-words N --max-words N --sections N [--min-section-words N] [--check-contract] [project-dir]\n      node scripts/check-delivery-contract.js --counts [--json] [project-dir-or-file]\nNote: --check-contract validates only the parameter contract (body_verified=false); remove --check-contract for final delivery verification.\n'

function runCounts(target, asJson) {
  const resolved = path.resolve(target)
  const filePath = (fs.existsSync(resolved) && fs.statSync(resolved).isFile())
    ? resolved
    : path.join(resolved, 'draft.md')
  const bodyRead = readBody(filePath)
  if (!bodyRead.ok) {
    const msg = bodyRead.error || 'draft.md is empty'
    if (asJson) {
      process.stdout.write(`${JSON.stringify({ ok: false, file: filePath, error: msg }, null, 2)}\n`)
    } else {
      process.stderr.write(`Read failed: ${msg}\n`)
    }
    return 1
  }
  const projectDir = (fs.existsSync(resolved) && fs.statSync(resolved).isFile())
    ? path.dirname(resolved)
    : resolved
  const result = countSections(bodyRead.text, projectDir)
  if (asJson) {
    process.stdout.write(`${JSON.stringify({ ok: true, file: filePath, ...result }, null, 2)}\n`)
  } else {
    if (result.opening_hook_words > 0) {
      const label = result.opening_hook_placement === 'before-first-marker' ? 'Opening hook (before first section)' : 'Opening hook'
      process.stdout.write(`${label} ${result.opening_hook_words}\n`)
    }
    for (const sec of result.sections) {
      process.stdout.write(`${sec.marker} ${sec.words}\n`)
    }
    process.stdout.write(`Total ${result.total_words}\n`)
  }
  return 0
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE)
    return 0
  }
  const parsed = parseArgs(argv)
  if (!parsed) {
    process.stderr.write(`Missing arguments or unsatisfiable range.${USAGE}`)
    return 2
  }
  if (parsed.mode === 'counts') {
    return runCounts(parsed.target, parsed.json)
  }
  const result = argv.includes('--check-contract')
    ? {
      ...report(path.resolve(parsed.project), parsed.contract, [], { strict: parsed.strict }),
      scope: 'parameters-only',
      body_verified: false,
      note: '--check-contract validates only the parameter contract and does not scan draft.md; remove --check-contract for final delivery verification.',
    }
    : { ...verify(parsed.project, parsed.contract, { strict: parsed.strict }), body_verified: true }
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  return result.ok ? 0 : 1
}

if (require.main === module) process.exitCode = main(process.argv.slice(2))

module.exports = {
  markerFor,
  markerNumber,
  visibleWords,
  extractMarkers,
  detectOpeningHook,
  countNarrationEmDashes,
  countSections,
  verify,
}
