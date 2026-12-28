#!/usr/bin/env node
/**
 * check-outline-copy.js — outline-copy detector
 *
 * Problem: a chapter outline that already contains finished prose sentences turns
 * the drafting pass into transcription and locks quality at outline level.
 *
 * Rule: flag runs of more than 9 consecutive words shared by the chapter prose and
 * its chapter outline — outlines lock function and outcome, sentences are written
 * in the manuscript pass.
 *
 * Matching words is not automatically bad copying: panels, oaths, fixed names, and
 * required verbatim lines belong verbatim. This tool reports evidence (positions and
 * fragments) and leaves the rewrite decision to the agent, like check-ai-patterns.js:
 * every hit needs a conclusion, but do not mechanically rewrite to zero.
 * Only the main session may add kept verbatim lines to the outline's whitelist.
 *
 * Exemption: lines listed under the outline's "Verbatim lines" field (older books
 * may call it "Repeated anchor lines") may land verbatim. Only the exact anchor span
 * is exempted; adjacent copied text is still checked. Exempted volume is reported
 * separately so abuse is visible.
 *
 * Usage:
 *   node check-outline-copy.js <prose paths...>                    # auto-find outline for the same chapter; short stories find section-outline.md beside draft.md
 *   node check-outline-copy.js --outline <outline path> <prose paths...>
 *
 * Exit codes: 0 = clean or skipped because no outline was found; 1 = overlap needs review;
 * 2 = usage error, unreadable input (including a discovered outline), or unexpected error.
 */

'use strict'
const fs = require('fs')
const path = require('path')

const MIN_RUN = 10 // consecutive shared words >= 10 triggers a hit (> 9)
const REPORT_TOP = 8

const WORD_RE = /[A-Za-z0-9]+(?:['’-][A-Za-z0-9]+)*/g

function wordTokens(text) {
  return (String(text || '').toLowerCase().match(WORD_RE) || [])
}

function readTextFile(p) {
  try {
    const stat = fs.statSync(p)
    if (!stat.isFile()) return { ok: false, reason: 'not a regular file' }
    return { ok: true, text: fs.readFileSync(p, 'utf8').replace(/^\ufeff/, '') }
  } catch (error) {
    if (error && error.code === 'ENOENT') return { ok: false, reason: 'does not exist' }
    if (error && error.code) return { ok: false, reason: `cannot read (${error.code})` }
    return { ok: false, reason: `cannot read: ${error instanceof Error ? error.message : String(error)}` }
  }
}

function reportInputError(kind, file, reason) {
  process.stderr.write(`error: cannot read ${kind} "${file}": ${reason}.\n`)
}

function reportUsageError(message) {
  process.stderr.write(`error: ${message}.\n`)
  process.stderr.write('Usage: node check-outline-copy.js [--json] [--outline <outline path>] <prose paths...>\n')
  return 2
}

// Post-write completion records are not copying sources.
function stripCompletionRecord(outline) {
  let headingLevel = 0
  let inField = false
  return outline
    .split('\n')
    .filter((line) => {
      const heading = line.match(/^ {0,3}(#{1,6})[\t ]+(.*)$/)
      if (headingLevel) {
        if (!heading || heading[1].length > headingLevel) return false
        headingLevel = 0
      }
      if (inField) {
        if (!heading && !/^[-*+][\t ]+/.test(line)) return false
        inField = false
      }
      if (heading && /Actual completion|Completion record/i.test(heading[2])) {
        headingLevel = heading[1].length
        return false
      }
      if (/^[-*+][\t ]+(?:\*\*|__)?(?:Actual completion|Completion record)[^:]*:/i.test(line)) {
        inField = true
        return false
      }
      return true
    })
    .join('\n')
}

function extractCommonDeclaredAnchors(outline) {
  const anchors = []
  const m = outline.match(
    /(?:Verbatim lines|Verbatim anchor lines|Repeated anchor lines)[^:\n]*:([\s\S]*?)(?=\n[-*+]\s|\n#{1,6}\s|$)/i
  )
  if (m) {
    for (const line of m[1].split('\n')) {
      const cleaned = wordTokens(line.replace(/^\s*[-*+]?\s*(?:\d+[.)]\s*)?(?:(?:Point|Beat)\s*\d+\s*:)?/i, ''))
      if (cleaned.length >= 2) anchors.push(cleaned)
    }
  }
  return anchors
}

const RANGE_OUTLINE_RE = /^chapter-(\d+)[-–—~](\d+)(?:-.*)?\.md$/i
const SHORT_TABLE_HOOK_HEADER_RE = /\|[^|\n]*(?:Section ending|Ending hook)[^|\n]*\|/i

function extractChapterSlice(text, chapter) {
  const lines = text.split(/\r?\n/)
  const targetRe = new RegExp(`^#{2,3}\\s*Chapter\\s*0*${chapter}(?:\\s*[:—–|·-]|\\s|$)`, 'i')
  const anyChapterRe = /^#{2,3}\s*Chapter\s*\d+(?:\s*[:—–|·-]|\s|$)/i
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

function parseProseChapter(proseFile) {
  const m = path.basename(proseFile).match(/^chapter[-_]0*(\d+)/i)
  return m ? Number(m[1]) : null
}

// ── Long-form and short-form outline strategies ─────────────────────────────
const LONG_OUTLINE_STRATEGY = Object.freeze({
  kind: 'long',
  outlineKindName: 'chapter outline',
  detectLabel: 'Outline-copy check',
  findOutline(proseFile) {
    const wanted = parseProseChapter(proseFile)
    if (!wanted) return null
    const dir = path.join(path.dirname(path.dirname(proseFile)), 'outline')
    try {
      const entries = fs.readdirSync(dir).sort()
      for (const file of entries) {
        const fm = file.match(/^chapter-0*(\d+)(?:-.*)?\.md$/i)
        if (fm && Number(fm[1]) === wanted && !RANGE_OUTLINE_RE.test(file)) {
          return { file: path.join(dir, file), chapter: wanted, fromRangeFile: false }
        }
      }
      for (const file of entries) {
        const rm = file.match(RANGE_OUTLINE_RE)
        if (!rm) continue
        const start = Number(rm[1])
        const end = Number(rm[2])
        if (Number.isInteger(start) && Number.isInteger(end) && start <= wanted && wanted <= end) {
          return { file: path.join(dir, file), chapter: wanted, fromRangeFile: true }
        }
      }
    } catch (error) {
      if (error.code !== 'ENOENT') throw error
    }
    return null
  },
  prepareOutline(outline, proseFile, outlineFile, discovered) {
    const chapter = discovered ? discovered.chapter : parseProseChapter(proseFile)
    const fromRangeFile = discovered
      ? discovered.fromRangeFile
      : Boolean(chapter && RANGE_OUTLINE_RE.test(path.basename(outlineFile)))
    if (!fromRangeFile || !chapter) return { ok: true, text: outline }
    const slice = extractChapterSlice(outline, chapter)
    if (slice === null) {
      return {
        ok: false,
        reason: 'chapter_slice_not_found',
        skipMessage: `${this.detectLabel}: skipped "${proseFile}" (chapter ${chapter} not found in range outline "${path.basename(outlineFile)}").\n`,
      }
    }
    return { ok: true, text: slice }
  },
  extractExtraAnchors(outline) {
    const anchors = []
    // Opening/ending hook fields may prescribe quoted lines; only quoted lines pass,
    // never unquoted narrative that would smuggle finished prose into the prose pass.
    const hookRe = /^\s*[-*+]\s*\*{0,2}(Opening|Ending) hook\*{0,2}\s*:\s*(.+)$/gmi
    let hm
    while ((hm = hookRe.exec(outline)) !== null) {
      const kind = hm[1].toLowerCase()
      const rawHook = hm[2]
      const quoted = rawHook.match(/[“"][^”"\n]{2,}[”"]|‘[^’\n]{2,}’/g)
      if (quoted) {
        for (const q of quoted) {
          const cleaned = wordTokens(q)
          if (cleaned.length >= 2) anchors.push(cleaned)
        }
      } else if (kind === 'ending') {
        const cleaned = wordTokens(rawHook)
        if (cleaned.length >= 2 && cleaned.length <= 25) anchors.push(cleaned)
      }
    }
    return anchors
  },
  guidance:
    'Judge each hit against the prose: if outline narrative was copied into the manuscript, rewrite it — the outline locks function and outcome, sentences are written in the manuscript pass; panels, oaths, case-file lines, and fixed names may stay. Every hit needs a conclusion; do not mechanically rewrite to zero. Kept lines go under the outline "Verbatim lines" field by the main session — subagents only rewrite prose or mark [Needs review] for handoff.',
})

const SHORT_OUTLINE_STRATEGY = Object.freeze({
  kind: 'short',
  outlineKindName: 'section outline',
  detectLabel: 'Section-outline copy check',
  findOutline(proseFile) {
    const sibling = path.join(path.dirname(proseFile), 'section-outline.md')
    return fs.existsSync(sibling) ? { file: sibling, chapter: null, fromRangeFile: false } : null
  },
  prepareOutline(outline) {
    return { ok: true, text: outline }
  },
  extractExtraAnchors(outline) {
    const anchors = []
    // Short outline "Section ending" column (older name "Ending hook") may contain
    // quoted lines; only paired quotes pass, not unquoted narrative.
    const outlineLines = outline.split(/\r?\n/)
    let hookColIdx = -1
    for (const line of outlineLines) {
      const trimmed = line.trim()
      if (!trimmed.startsWith('|') || !trimmed.endsWith('|')) {
        if (hookColIdx >= 0) hookColIdx = -1
        continue
      }
      const cells = trimmed.slice(1, -1).split('|').map((c) => c.replace(/\*\*/g, '').replace(/`/g, '').trim())
      if (cells.every((c) => /^:?-{3,}:?$/.test(c))) continue
      if (hookColIdx === -1) {
        const idx = cells.findIndex((c) => /^Section ending$/i.test(c) || /^Ending hook$/i.test(c))
        if (idx >= 0) hookColIdx = idx
        continue
      }
      const hookCell = cells[hookColIdx] || ''
      const quoted = hookCell.match(/[“"][^”"\n]{2,}[”"]|‘[^’\n]{2,}’/g)
      if (quoted) {
        for (const q of quoted) {
          const cleaned = wordTokens(q)
          if (cleaned.length >= 2) anchors.push(cleaned)
        }
      }
    }
    return anchors
  },
  guidance:
    'Judge each hit against the prose: if outline narrative was copied into the manuscript, rewrite it — the outline locks function and outcome, sentences are written in the manuscript pass; oaths, key quoted lines, and fixed names may stay. Every hit needs a conclusion; do not mechanically rewrite to zero. Kept lines are registered under the section outline table in a "Verbatim lines:" line (one per line; older books call it "Repeated anchor lines") by the main session, then rechecked — subagents only rewrite prose or mark [Needs review] for handoff.',
})

function resolveOutlineStrategy(proseFile, outlineFile = null, outlineText = '') {
  if (
    /^(?:draft|manuscript)\.md$/i.test(path.basename(proseFile)) ||
    (outlineFile && /^section-outline\.md$/i.test(path.basename(outlineFile)))
  ) {
    return SHORT_OUTLINE_STRATEGY
  }
  if (parseProseChapter(proseFile) !== null) {
    return LONG_OUTLINE_STRATEGY
  }
  if (outlineText && SHORT_TABLE_HOOK_HEADER_RE.test(outlineText)) {
    return SHORT_OUTLINE_STRATEGY
  }
  return LONG_OUTLINE_STRATEGY
}

function extractAnchors(outline, strategy = LONG_OUTLINE_STRATEGY) {
  const seen = new Set()
  const result = []
  for (const anchor of [...extractCommonDeclaredAnchors(outline), ...strategy.extractExtraAnchors(outline)]) {
    const key = anchor.join(' ')
    if (seen.has(key)) continue
    seen.add(key)
    result.push(anchor)
  }
  return result
}

function arrayIncludesAt(haystack, needle, from) {
  for (let i = 0; i < needle.length; i += 1) {
    if (haystack[from + i] !== needle[i]) return false
  }
  return true
}

function arrayContainsSequence(haystack, needle, start, end) {
  const n = needle.length
  for (let i = start; i + n <= end; i += 1) {
    if (arrayIncludesAt(haystack, needle, i)) return true
  }
  return false
}

/**
 * Locate exact anchor spans inside a copied fragment and return the remaining
 * sub-fragments plus exempted word count. Removing spans avoids exempting
 * unauthorized overlap immediately next to a registered anchor.
 */
function splitByAnchors(frag, anchors) {
  if (anchors.some((a) => a.length >= frag.length && arrayContainsSequence(a, frag, 0, a.length))) {
    return { rest: [], anchoredLen: frag.length }
  }

  const spans = []
  for (const a of anchors) {
    if (a.length > frag.length) continue
    for (let from = 0; from + a.length <= frag.length; from += 1) {
      if (arrayIncludesAt(frag, a, from)) spans.push([from, from + a.length])
    }
  }
  if (!spans.length) return { rest: [frag], anchoredLen: 0 }

  spans.sort((x, y) => x[0] - y[0])
  const merged = [spans[0]]
  for (const [s, e] of spans.slice(1)) {
    const last = merged[merged.length - 1]
    if (s <= last[1]) last[1] = Math.max(last[1], e)
    else merged.push([s, e])
  }

  const rest = []
  let cursor = 0
  let anchoredLen = 0
  for (const [s, e] of merged) {
    if (s > cursor) rest.push(frag.slice(cursor, s))
    anchoredLen += e - s
    cursor = e
  }
  if (cursor < frag.length) rest.push(frag.slice(cursor))
  return { rest, anchoredLen }
}

function findOutline(proseFile) {
  return resolveOutlineStrategy(proseFile).findOutline(proseFile)
}

function main() {
  const proseFiles = []
  let explicitOutline = null
  let jsonOutput = false
  const argv = process.argv.slice(2)
  let positionalOnly = false
  for (let k = 0; k < argv.length; k++) {
    const arg = argv[k]
    if (!positionalOnly && arg === '--') {
      positionalOnly = true
    } else if (!positionalOnly && (arg === '--help' || arg === '-h')) {
      process.stdout.write('Usage: node check-outline-copy.js [--json] [--outline <outline path>] <prose paths...>\n')
      return 0
    } else if (!positionalOnly && arg === '--json') {
      jsonOutput = true
    } else if (!positionalOnly && arg === '--outline') {
      if (explicitOutline !== null) return reportUsageError('--outline cannot be repeated')
      const value = argv[k + 1]
      if (!value || value.startsWith('--')) return reportUsageError('--outline requires a path')
      explicitOutline = value
      k++
    } else if (!positionalOnly && arg.startsWith('--')) {
      return reportUsageError(`unknown option: ${arg}`)
    } else {
      proseFiles.push(arg)
    }
  }
  if (!proseFiles.length) return reportUsageError('missing prose paths')
  if (
    !explicitOutline &&
    proseFiles.length >= 2 &&
    /^(?:section-outline|chapter-\d+[-–—~]\d+(?:-.*)?)\.md$/i.test(path.basename(proseFiles[0]))
  ) {
    return reportUsageError(`first positional argument "${proseFiles[0]}" is an outline file; use --outline "${proseFiles[0]}"`)
  }

  let status = 0
  const results = []
  for (const proseFile of proseFiles) {
    const item = checkOne(proseFile, explicitOutline, { quiet: jsonOutput })
    status = Math.max(status, item.status)
    results.push(item)
  }
  if (jsonOutput) {
    process.stdout.write(
      JSON.stringify(
        {
          ok: status === 0,
          status,
          files: results,
        },
        null,
        2
      ) + '\n'
    )
  }
  return status
}

function checkOne(proseFile, explicitOutline, { quiet = false } = {}) {
  const proseResult = readTextFile(proseFile)
  if (!proseResult.ok) {
    if (!quiet) reportInputError('prose', proseFile, proseResult.reason)
    return { prose_file: proseFile, outline_file: explicitOutline, status: 2, error: `cannot read prose "${proseFile}": ${proseResult.reason}` }
  }
  const prose = proseResult.text

  const initialStrategy = resolveOutlineStrategy(proseFile, explicitOutline)
  const discovered = explicitOutline ? null : initialStrategy.findOutline(proseFile)
  const outlineFile = explicitOutline || (discovered ? discovered.file : null)
  const pathStrategy = resolveOutlineStrategy(proseFile, outlineFile)
  if (!outlineFile) {
    if (!quiet) {
      process.stdout.write(`${pathStrategy.detectLabel}: skipped "${proseFile}" (no ${pathStrategy.outlineKindName} auto-discovered).\n`)
    }
    return { prose_file: proseFile, outline_file: null, status: 0, skipped: true, reason: 'outline_not_found', hits: [] }
  }
  const outlineResult = readTextFile(outlineFile)
  if (!outlineResult.ok) {
    if (!quiet) {
      reportInputError(
        explicitOutline ? `explicit ${pathStrategy.outlineKindName}` : `discovered ${pathStrategy.outlineKindName}`,
        outlineFile,
        outlineResult.reason
      )
    }
    return { prose_file: proseFile, outline_file: outlineFile, status: 2, error: `cannot read ${pathStrategy.outlineKindName} "${outlineFile}": ${outlineResult.reason}` }
  }
  const strategy = resolveOutlineStrategy(proseFile, outlineFile, outlineResult.text)
  const prepared = strategy.prepareOutline(outlineResult.text, proseFile, outlineFile, discovered)
  if (!prepared.ok) {
    if (!quiet) process.stdout.write(prepared.skipMessage)
    return { prose_file: proseFile, outline_file: outlineFile, status: 0, skipped: true, reason: prepared.reason, hits: [] }
  }
  const outline = prepared.text

  // Strip frontmatter, chapter title lines, and non-word punctuation before comparing words.
  const proseBody = prose
    .replace(/^---\n[\s\S]*?\n---\n/, '')
    .replace(/^#.*$/gm, '')
    .replace(/^[ \t]*Chapter\s+\d+(?:[ \t]*[:—–|·-][^\n]*)?$/gim, '')
  const P = wordTokens(proseBody)
  const O = wordTokens(stripCompletionRecord(outline))
  const base = {
    prose_file: proseFile,
    outline_file: outlineFile,
    status: 0,
    skipped: false,
  }
  if (P.length < MIN_RUN || O.length < MIN_RUN) {
    return { ...base, word_count: P.length, copied_words: 0, copy_rate: 0, hit_count: 0, hits: [], anchored_count: 0, anchored_words: 0 }
  }

  const anchors = extractAnchors(outline, strategy)

  const hits = []
  let copied = 0
  let anchored = 0
  let anchoredCount = 0
  const oJoined = ` ${O.join(' ')} `
  let i = 0
  while (i < P.length) {
    let best = 0
    if (i + MIN_RUN <= P.length && oJoined.includes(` ${P.slice(i, i + MIN_RUN).join(' ')} `)) {
      best = MIN_RUN
      let lo = MIN_RUN
      let hi = Math.min(P.length - i, 200)
      while (lo <= hi) {
        const mid = (lo + hi) >> 1
        if (oJoined.includes(` ${P.slice(i, i + mid).join(' ')} `)) {
          best = mid
          lo = mid + 1
        } else hi = mid - 1
      }
    }
    if (best) {
      const frag = P.slice(i, i + best)
      const { rest, anchoredLen } = splitByAnchors(frag, anchors)
      if (anchoredLen) {
        anchored += anchoredLen
        anchoredCount++
      }
      for (const seg of rest) {
        if (seg.length >= MIN_RUN) {
          hits.push({ frag: seg.join(' '), words: seg.length })
          copied += seg.length
        }
      }
      i += best
    } else i++
  }
  if (!hits.length) {
    if (anchoredCount && !quiet) {
      process.stdout.write(
        `${strategy.detectLabel} (${path.basename(proseFile)}): no unauthorized copying; ` +
          `${anchoredCount} registered verbatim span(s), ${anchored} word(s), landed exactly.\n`
      )
    }
    return {
      ...base,
      word_count: P.length,
      copied_words: 0,
      copy_rate: 0,
      hit_count: 0,
      hits: [],
      anchored_count: anchoredCount,
      anchored_words: anchored,
    }
  }

  const rate = ((copied * 100) / P.length).toFixed(1)
  const sortedHits = hits.slice().sort((a, b) => b.words - a.words)
  if (!quiet) {
    const out = [
      `=== ${strategy.detectLabel} (${path.basename(proseFile)}) ===`,
      `${P.length} words compared with ${path.basename(outlineFile)}: ${hits.length} fragment(s) share >${MIN_RUN - 1} consecutive words, ${copied} words total (${rate}%).`,
      strategy.guidance,
    ]
    sortedHits
      .slice(0, REPORT_TOP)
      .forEach((h) => out.push(`  · ${h.words} words "${h.frag}"`))
    if (hits.length > REPORT_TOP) out.push(`  · …${hits.length - REPORT_TOP} more`)
    if (anchoredCount) out.push(`(${anchoredCount} registered verbatim span(s), ${anchored} word(s), excluded from copying)`)
    process.stdout.write(out.join('\n') + '\n')
  }
  return {
    ...base,
    status: 1,
    word_count: P.length,
    copied_words: copied,
    copy_rate: Number(rate),
    hit_count: hits.length,
    hits: sortedHits.slice(0, REPORT_TOP),
    anchored_count: anchoredCount,
    anchored_words: anchored,
  }
}

try {
  process.exit(main())
} catch (error) {
  const message = error instanceof Error ? error.message : String(error)
  process.stderr.write(`error: outline-copy check failed: ${message}.\n`)
  process.exit(2)
}
