#!/usr/bin/env node
/**
 * Deterministic prose and web-serial web-feel metrics calculator for story-short-analyze.
 *
 * Zero external dependencies. Computes objective word-based metrics for the
 * quantitative voice table and `_meta.json.voice_metrics` so the analyst never guesses.
 *
 * Usage:
 *   node scripts/measure-short-metrics.js [--json] [--markdown] [--paywall-section N] <file-path>
 *
 * Exit: 0 = ok, 1 = file read error, 2 = invalid arguments.
 */

'use strict'

const fs = require('fs')
const path = require('path')

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu
const SECTION_HEADING_RE = /^#{1,4}\s+(?:(Section|Chapter)\s+)?(\d+)[.:)]?(?:\s+[^\n]{0,80})?$/i
const DIVIDER_LINE_RE = /^(?:[—\-]{2,}|(?:…\s*){2,}|(?:\.\s*){3,}|[*_=~]{3,})$/
const SHORT_PARA_MAX_WORDS = 18
const LONG_PARA_MIN_WORDS = 60
const SHORT_DIALOGUE_MAX_WORDS = 10
const LONG_DIALOGUE_MIN_WORDS = 30
const OPENING_WINDOW_WORDS = 300

function visibleWords(text) {
  const matches = String(text || '').match(WORD_RE)
  return matches ? matches.length : 0
}

function isStructuralLine(trimmed) {
  if (!trimmed) return false
  if (/^-{3,}$|^[*_=~]{3,}$/.test(trimmed)) return true
  if (/^#{1,6}(?:\s|\S)/.test(trimmed)) {
    if (/^#[^#\s][^#\n]*#/.test(trimmed)) return false
    return true
  }
  return false
}

function decodeSource(rawBuf) {
  const start = rawBuf.length >= 3 && rawBuf[0] === 0xef && rawBuf[1] === 0xbb && rawBuf[2] === 0xbf ? 3 : 0
  return new TextDecoder('utf-8', { fatal: true }).decode(rawBuf.subarray(start))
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

function normalizeText(raw) {
  return String(raw || '')
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
}

function detectSections(cleanLines) {
  const markers = []
  cleanLines.forEach((raw, index) => {
    const s = raw.trim()
    if (!s) return
    const m = SECTION_HEADING_RE.exec(s)
    if (!m) return
    const num = Number(m[2])
    if (!Number.isInteger(num) || num < 1) return
    const kind = m[1] ? m[1].toLowerCase() : 'numeric'
    markers.push({ line: index + 1, marker: s, num, style: `${kind}-heading` })
  })
  let style = 'none'
  if (markers.length) {
    const kinds = new Set(markers.map((m) => m.style))
    style = kinds.size === 1 ? markers[0].style : 'mixed-heading'
  }
  return { markers, style }
}

function isSingleSentencePara(line) {
  const cleaned = line.trim()
  if (!cleaned) return false
  const matches = cleaned.match(/[.!?]+[”’"')\]]*\s+(?=\S)/g)
  return !matches || matches.length === 0
}

function measureShortMetrics(rawText, filePath = null, options = {}) {
  const paywallSection = options && options.paywallSection !== undefined ? options.paywallSection : null
  const normalized = normalizeText(rawText)
  const rawLines = normalized.split('\n')
  const cleanLines = stripHtmlCommentsFromLines(rawLines)
  const { markers, style } = detectSections(cleanLines)
  const markerLineIndices = new Set(markers.map((m) => m.line - 1))

  const sections = markers.map((entry, idx) => {
    const start = entry.line
    const end = idx + 1 < markers.length ? markers[idx + 1].line - 1 : cleanLines.length
    let words = 0
    for (let i = start; i < end; i++) {
      if (markerLineIndices.has(i)) continue
      const s = cleanLines[i].trim()
      if (!s || isStructuralLine(s) || DIVIDER_LINE_RE.test(s)) continue
      words += visibleWords(s)
    }
    return { index: idx + 1, marker: entry.marker, line: entry.line, words }
  })

  const firstSectionWords = sections.length > 0 ? sections[0].words : null
  const subsequentSections = sections.slice(1)
  const subsequentAvgWords = subsequentSections.length > 0
    ? Math.round(subsequentSections.reduce((sum, s) => sum + s.words, 0) / subsequentSections.length)
    : null

  const proseEntries = []
  cleanLines.forEach((raw, idx) => {
    if (markerLineIndices.has(idx)) return
    const s = raw.trim()
    if (!s || isStructuralLine(s) || DIVIDER_LINE_RE.test(s)) return
    proseEntries.push({ idx, line: s })
  })
  const proseLines = proseEntries.map((entry) => entry.line)

  const rawVisibleWords = visibleWords(normalized)
  const paraLengths = proseLines.map((line) => visibleWords(line)).filter((n) => n > 0)
  const bodyWords = paraLengths.reduce((sum, n) => sum + n, 0)

  sections.forEach((sec, idx) => {
    const endLineIdx = idx + 1 < markers.length ? markers[idx + 1].line - 1 : cleanLines.length
    const cumWords = proseEntries
      .filter(({ idx: lineIdx }) => lineIdx < endLineIdx)
      .reduce((sum, { line }) => sum + visibleWords(line), 0)
    sec.cumulative_words = cumWords
    sec.cumulative_ratio = bodyWords === 0 ? 0 : Number((cumWords / bodyWords).toFixed(4))
  })

  const sortedLengths = [...paraLengths].sort((a, b) => a - b)
  const mid = Math.floor(sortedLengths.length / 2)
  const medianParaWords = sortedLengths.length === 0
    ? 0
    : (sortedLengths.length % 2 === 1
      ? sortedLengths[mid]
      : Number(((sortedLengths[mid - 1] + sortedLengths[mid]) / 2).toFixed(1)))
  const meanParaWords = paraLengths.length === 0 ? 0 : Number((bodyWords / paraLengths.length).toFixed(1))
  const rawMeanPara = paraLengths.length === 0 ? 0 : bodyWords / paraLengths.length
  const paraStddev = paraLengths.length === 0
    ? 0
    : Math.sqrt(paraLengths.reduce((sum, n) => sum + (n - rawMeanPara) ** 2, 0) / paraLengths.length)
  const paragraphCv = rawMeanPara === 0 ? 0 : Number((paraStddev / rawMeanPara).toFixed(4))
  const maxParaWords = sortedLengths.length === 0 ? 0 : sortedLengths[sortedLengths.length - 1]
  const shortParaCount = paraLengths.filter((n) => n <= SHORT_PARA_MAX_WORDS).length
  const shortParaRatio = paraLengths.length === 0 ? 0 : Number((shortParaCount / paraLengths.length).toFixed(4))
  const longParaCount = paraLengths.filter((n) => n > LONG_PARA_MIN_WORDS).length
  const longParaRatio = paraLengths.length === 0 ? 0 : Number((longParaCount / paraLengths.length).toFixed(4))

  const singleSentenceCount = proseLines.filter(isSingleSentencePara).length
  const singleSentenceRate = proseLines.length === 0 ? 0 : Number((singleSentenceCount / proseLines.length).toFixed(4))

  const speechRe = /(“[^”\n]*”|‘[^’\n]*’|"[^"\n]*")/g
  let quotedWords = 0
  let dialogueSpans = 0
  let shortDialogueCount = 0
  let longDialogueCount = 0
  let curlyCount = 0
  let straightCount = 0
  let firstDialogueWord = null
  let runningWords = 0

  for (const line of proseLines) {
    speechRe.lastIndex = 0
    let m
    while ((m = speechRe.exec(line)) !== null) {
      const span = m[1]
      const inner = span.slice(1, -1)
      const len = visibleWords(inner)
      const charBefore = m.index > 0 ? line.slice(0, m.index).trimEnd().slice(-1) : ''
      const isScareQuote =
        m.index > 0 &&
        !/[:,]/.test(charBefore) &&
        !/[.!?…]/.test(inner) &&
        len <= 4
      if (firstDialogueWord === null && len > 0 && !isScareQuote) {
        firstDialogueWord = runningWords + visibleWords(line.slice(0, m.index)) + 1
      }
      quotedWords += len
      dialogueSpans++
      if (len <= SHORT_DIALOGUE_MAX_WORDS) shortDialogueCount++
      if (len >= LONG_DIALOGUE_MIN_WORDS) longDialogueCount++
      if (span.startsWith('“') || span.startsWith('‘')) curlyCount++
      else if (span.startsWith('"')) straightCount++
    }
    runningWords += visibleWords(line)
  }

  const dialogueRatio = bodyWords === 0 ? 0 : Number((quotedWords / bodyWords).toFixed(4))
  const shortDialogueRatio = dialogueSpans === 0 ? 0 : Number((shortDialogueCount / dialogueSpans).toFixed(4))
  const longDialogueRatio = dialogueSpans === 0 ? 0 : Number((longDialogueCount / dialogueSpans).toFixed(4))
  const dialogueMeanWords = dialogueSpans === 0 ? 0 : Number((quotedWords / dialogueSpans).toFixed(1))

  let quoteStyle = 'none'
  const totalQuotes = curlyCount + straightCount
  if (totalQuotes > 0) {
    if (curlyCount / totalQuotes >= 0.85) quoteStyle = 'curly (“”)'
    else if (straightCount / totalQuotes >= 0.85) quoteStyle = 'straight ("")'
    else quoteStyle = 'mixed'
  }

  let narrationWords = 0
  let firstPersonCount = 0
  let thirdPersonCount = 0
  for (const line of proseLines) {
    const narration = line.replace(speechRe, '')
    narrationWords += visibleWords(narration)
    firstPersonCount += (narration.match(/\b(?:I|me|my|mine|myself)\b/g) || []).length
    thirdPersonCount += (narration.match(/\b(?:he|she|they|him|her|them|his|hers|their|theirs|himself|herself|themselves)\b/gi) || []).length
  }
  const firstPersonPerK = narrationWords === 0 ? 0 : Number(((firstPersonCount / narrationWords) * 1000).toFixed(2))
  const pov = firstPersonPerK >= 8 || (firstPersonCount >= 10 && firstPersonCount >= thirdPersonCount * 0.6)
    ? 'First person (“I”)'
    : 'Third person'

  const fullProse = proseLines.join('\n')
  const exclamationCount = (fullProse.match(/!/g) || []).length
  const questionCount = (fullProse.match(/\?/g) || []).length
  const ellipsisCount = (fullProse.match(/…+|\.{3,}/g) || []).length
  let emDashNarrationCount = 0
  for (const line of proseLines) {
    if (DIVIDER_LINE_RE.test(line)) continue
    const narration = line.replace(speechRe, '')
    emDashNarrationCount += (narration.match(/—/g) || []).length
  }

  const perK = (n) => (bodyWords === 0 ? 0 : Number(((n / bodyWords) * 1000).toFixed(2)))
  const per10k = (n) => (bodyWords === 0 ? 0 : Number(((n / bodyWords) * 10000).toFixed(2)))

  let paywall = null
  let paywallWordRatio = null
  if (paywallSection !== null) {
    const valid = Number.isInteger(paywallSection) && paywallSection >= 1 && paywallSection <= markers.length
    if (valid && bodyWords > 0) {
      const endLineIdx = paywallSection < markers.length ? markers[paywallSection].line - 1 : cleanLines.length
      const cumWords = proseEntries
        .filter(({ idx }) => idx < endLineIdx)
        .reduce((sum, { line }) => sum + visibleWords(line), 0)
      paywallWordRatio = Number((cumWords / bodyWords).toFixed(4))
      paywall = {
        section: paywallSection,
        valid: true,
        cumulative_words: cumWords,
        word_ratio: paywallWordRatio,
      }
    } else {
      paywall = { section: paywallSection, valid: false, cumulative_words: null, word_ratio: null }
    }
  }

  let openingWords = 0
  let openingParas = 0
  for (const len of paraLengths) {
    openingParas++
    openingWords += len
    if (openingWords >= OPENING_WINDOW_WORDS) break
  }
  const openingWindow = {
    words_checked: openingWords,
    para_count: openingParas,
    first_para_words: paraLengths.length > 0 ? paraLengths[0] : 0,
    has_dialogue_in_opening: firstDialogueWord !== null && firstDialogueWord <= OPENING_WINDOW_WORDS,
  }

  return {
    schema_version: 1,
    file: filePath ? path.resolve(filePath) : null,
    total_words: bodyWords,
    raw_visible_words: rawVisibleWords,
    section_count: sections.length,
    section_style: style,
    first_section_words: firstSectionWords,
    subsequent_avg_words: subsequentAvgWords,
    sections,
    ...(paywall ? { paywall, paywall_word_ratio: paywallWordRatio } : {}),
    opening_window: openingWindow,
    paragraphs: {
      count: paraLengths.length,
      median_words: medianParaWords,
      mean_words: meanParaWords,
      paragraph_cv: paragraphCv,
      max_words: maxParaWords,
      short_18_count: shortParaCount,
      short_18_ratio: shortParaRatio,
      over_60_count: longParaCount,
      over_60_ratio: longParaRatio,
      single_sentence_rate: singleSentenceRate,
    },
    dialogue: {
      quoted_words: quotedWords,
      quoted_ratio: dialogueRatio,
      speech_words: quotedWords,
      ratio: dialogueRatio,
      spans: dialogueSpans,
      mean_words: dialogueMeanWords,
      short_10_ratio: shortDialogueRatio,
      long_30_ratio: longDialogueRatio,
      quote_style: quoteStyle,
      first_dialogue_word: firstDialogueWord,
    },
    pov: {
      label: pov,
      first_person_narration_count: firstPersonCount,
      first_person_per_1k: firstPersonPerK,
    },
    punctuation: {
      exclamation_count: exclamationCount,
      question_count: questionCount,
      exclamation_per_1k: perK(exclamationCount),
      question_per_1k: perK(questionCount),
      exclaim_question_per_1k: perK(exclamationCount + questionCount),
      em_dash_narration_count: emDashNarrationCount,
      em_dash_narration_per_10k: per10k(emDashNarrationCount),
      ellipsis_count: ellipsisCount,
      ellipsis_per_1k: perK(ellipsisCount),
    },
    voice_metrics_skeleton: {
      median_para_words: Math.round(medianParaWords),
      single_sentence_para_rate: singleSentenceRate,
      dialogue_ratio: dialogueRatio,
      first_dialogue_word: firstDialogueWord,
      hook_rate: null,
      ending_type: null,
    },
  }
}

function pct(ratio) {
  return `${(ratio * 100).toFixed(1)}%`
}

function formatMarkdownTable(m) {
  const secSummary = m.section_count > 0
    ? `${m.section_count} sections (Section 1 ${m.first_section_words} words / later average ${m.subsequent_avg_words ?? '-'} words)`
    : 'no explicit section markers'
  const lenNote = m.section_count > 1 && m.first_section_words > (m.subsequent_avg_words || 0) * 1.15 ? 'long opening section' : 'balanced length'
  const firstDial = m.dialogue.first_dialogue_word !== null ? `word ${m.dialogue.first_dialogue_word}` : 'no quoted dialogue'
  const paywallCell = m.paywall && m.paywall.valid && m.paywall_word_ratio !== null
    ? `end of Section ${m.paywall.section} (approx. ${m.paywall.cumulative_words} body words, ${pct(m.paywall_word_ratio)})`
    : '{Paywall breakpoint location}'

  const lines = [
    '#### Quantitative Voice Metrics',
    '',
    '| Metric | Measured value | Note |',
    '|------|--------|------|',
    `| Total words | ${m.total_words} words | Excludes section markers and dividers (${m.raw_visible_words} words including markers); ${lenNote} |`,
    `| Sections and length | ${secSummary} | ${m.section_style} |`,
    `| Median paragraph length | ${m.paragraphs.median_words} words (≤18-word short paragraphs ${pct(m.paragraphs.short_18_ratio)}, >60-word long paragraphs ${pct(m.paragraphs.over_60_ratio)}, max ${m.paragraphs.max_words} words, paragraph CV ${m.paragraphs.paragraph_cv}) | Short-paragraph share and length variation |`,
    `| Single-sentence paragraph rate | ${pct(m.paragraphs.single_sentence_rate)} | ${m.paragraphs.count} paragraphs |`,
    `| Dialogue share | ${pct(m.dialogue.ratio)} (≤10-word short dialogue ${pct(m.dialogue.short_10_ratio)}, quote style: ${m.dialogue.quote_style}) | Quoted dialogue |`,
    `| Narrative POV | ${m.pov.label} | First-person pronouns: ${m.pov.first_person_per_1k}/1,000 words |`,
    `| First conflict location | {Semantic position, e.g. opening line or early Section 1} (first dialogue: ${firstDial}) | Punctuation: !+? ${m.punctuation.exclaim_question_per_1k}/1,000 words; narration em dashes ${m.punctuation.em_dash_narration_count} (${m.punctuation.em_dash_narration_per_10k}/10,000 words) |`,
    `| Section-end hook rate | {Analyst count}% ({M}/{N-1} sections end on a hard hook) | ${paywallCell} |`,
    '| Ending type | {Clean Reckoning / Regret and Groveling / HE Payoff / Chilling Open Ending / Restrained Afterglow / Open Ending} | {Whether real cost or an echoed opening lands} |',
  ]
  return lines.join('\n')
}

const USAGE = 'usage: node scripts/measure-short-metrics.js [--json] [--markdown] [--paywall-section N] <source-file>\n'

function parsePositiveInt(val) {
  if (!/^[1-9]\d*$/.test(String(val || ''))) return null
  const num = Number(val)
  return Number.isSafeInteger(num) ? num : null
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE)
    return 0
  }
  let wantJson = false
  let wantMd = false
  let paywallSection = null
  const positional = []
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]
    if (arg === '--json') wantJson = true
    else if (arg === '--markdown') wantMd = true
    else if (arg === '--paywall-section') {
      if (i + 1 >= argv.length) {
        process.stderr.write(`--paywall-section requires a positive integer\n${USAGE}`)
        return 2
      }
      paywallSection = parsePositiveInt(argv[++i])
      if (paywallSection === null) {
        process.stderr.write(`--paywall-section must be a positive integer\n${USAGE}`)
        return 2
      }
    } else if (arg.startsWith('--paywall-section=')) {
      paywallSection = parsePositiveInt(arg.slice('--paywall-section='.length))
      if (paywallSection === null) {
        process.stderr.write(`--paywall-section must be a positive integer\n${USAGE}`)
        return 2
      }
    } else if (arg.startsWith('--')) {
      process.stderr.write(`Unknown argument: ${arg}\n${USAGE}`)
      return 2
    } else {
      positional.push(arg)
    }
  }
  if (positional.length !== 1) {
    process.stderr.write(`Exactly one source-file path is required.\n${USAGE}`)
    return 2
  }
  const target = path.resolve(positional[0])
  if (!fs.existsSync(target) || !fs.statSync(target).isFile()) {
    process.stderr.write(`File not found or unreadable: ${target}\n`)
    return 1
  }
  let text
  try {
    text = decodeSource(fs.readFileSync(target))
  } catch {
    process.stderr.write(`Unsupported file encoding (UTF-8 required): ${target}\n`)
    return 1
  }
  const metrics = measureShortMetrics(text, target, { paywallSection })

  if (wantJson && !wantMd) {
    process.stdout.write(`${JSON.stringify(metrics, null, 2)}\n`)
  } else if (wantMd && !wantJson) {
    process.stdout.write(`${formatMarkdownTable(metrics)}\n`)
  } else {
    process.stdout.write(`${formatMarkdownTable(metrics)}\n\n\`\`\`json\n${JSON.stringify(metrics, null, 2)}\n\`\`\`\n`)
  }
  return 0
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2))
}

module.exports = {
  visibleWords,
  decodeSource,
  isStructuralLine,
  detectSections,
  isSingleSentencePara,
  measureShortMetrics,
  formatMarkdownTable,
}
