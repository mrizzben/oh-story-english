#!/usr/bin/env node
/**
 * Deterministic Stage 6 contract validator for story-short-analyze outputs.
 *
 * Verifies required files, `_meta.json` v2.1 schema and enum values,
 * `writing-techniques.md` required sections/slices, and `plot-beats.md` node
 * headers so downstream `story-short-write` never consumes broken artifacts.
 *
 * Usage:
 *   node scripts/validate-short-output.js [--json] <analysis-dir>
 *
 * Exit: 0 = pass, 1 = validation failures found, 2 = invalid arguments.
 */

'use strict'

const fs = require('fs')
const path = require('path')

const VALID_GENRES = new Set([
  'meet-cute-romance', 'second-chance-romance', 'revenge-comeuppance', 'thriller-short',
  'mystery-short', 'horror-short', 'fantasy-short', 'sci-fi-short', 'family-drama',
  'literary-short', 'feel-good', 'general-short', 'unknown', 'unclassified',
])

const VALID_REVERSAL_TYPES = new Set([
  'Perspective Reversal', 'Identity Reversal', 'Motive Reversal', 'Timeline Reversal',
  'Information Reversal', 'Cognitive Reversal', 'No Reversal',
])

const VALID_ENDING_TYPES = new Set([
  'Clean Reckoning', 'Regret and Groveling', 'HE Payoff', 'Chilling Open Ending',
  'Restrained Afterglow', 'Open Ending',
])

const VALID_UNIT_SEGMENTS = new Set([
  'Opening', 'Setup', 'Paywall Point', 'Counterattack', 'Ending',
])

const VALID_QUOTE_STAGES = new Set([
  'Opening Hook', 'Argument Pushback', 'Climax Payoff', 'Heart-Hit Line',
])

const WORD_RE = /[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu
const USAGE = 'usage: node scripts/validate-short-output.js [--json] <analysis-dir>\n'

function visibleWords(text) {
  const matches = String(text || '').match(WORD_RE)
  return matches ? matches.length : 0
}

function isNonEmptyFile(filePath) {
  try {
    const st = fs.statSync(filePath)
    return st.isFile() && st.size > 0
  } catch {
    return false
  }
}

function readUtf8(filePath) {
  return fs.readFileSync(filePath, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n?/g, '\n')
}

function isPlaceholder(val) {
  const t = String(val || '').trim()
  if (!t) return true
  if (/^[-—–…·./]+$/.test(t)) return true
  if (/^\{[^}]*\}$/.test(t) || /\{[^}]{1,40}\}/.test(t)) return true
  if (/^\[?(?:to be filled|to fill|incomplete|example|sample|TODO|TBD|placeholder)\]?$/i.test(t)) return true
  if (/^(?:to be filled|to fill|example|sample|placeholder|none|N\/A|TODO|TBD)\b/i.test(t)) return true
  return false
}

function extractMarkdownSection(text, headingRe) {
  if (!text) return { found: false, body: '' }
  const lines = text.split('\n')
  let inFence = false
  let start = -1
  let level = 4
  for (let i = 0; i < lines.length; i += 1) {
    const trimmed = lines[i].trim()
    if (/^```/.test(trimmed)) {
      inFence = !inFence
      continue
    }
    if (inFence) continue
    const m = /^(#{1,6})\s+(.+)$/.exec(trimmed)
    if (m && headingRe.test(m[2].trim())) {
      start = i + 1
      level = m[1].length
      break
    }
  }
  if (start < 0) return { found: false, body: '' }
  const out = []
  inFence = false
  for (let i = start; i < lines.length; i += 1) {
    const trimmed = lines[i].trim()
    if (/^```/.test(trimmed)) {
      inFence = !inFence
      out.push(lines[i])
      continue
    }
    if (!inFence) {
      const m = /^(#{1,6})\s+/.exec(trimmed)
      if (m && m[1].length <= level) break
    }
    out.push(lines[i])
  }
  return { found: true, body: out.join('\n').trim() }
}

function parseMarkdownTables(text) {
  if (!text) return []
  const lines = text.split('\n')
  const tables = []
  let inFence = false
  let i = 0
  while (i < lines.length) {
    const line = lines[i].trim()
    if (/^```/.test(line)) {
      inFence = !inFence
      i += 1
      continue
    }
    if (
      !inFence &&
      line.startsWith('|') &&
      i + 1 < lines.length &&
      /^\|?[\s:|-]+\|[\s:|-]*$/.test(lines[i + 1].trim()) &&
      lines[i + 1].includes('-')
    ) {
      const parseRow = (rowLine) =>
        rowLine
          .trim()
          .replace(/^\|+|\|+$/g, '')
          .split('|')
          .map((c) => c.trim())
      const header = parseRow(line)
      const rows = []
      i += 2
      while (i < lines.length && lines[i].trim().startsWith('|')) {
        const cells = parseRow(lines[i])
        if (cells.some(Boolean)) rows.push(cells)
        i += 1
      }
      tables.push({ header, rows })
      continue
    }
    i += 1
  }
  return tables
}

function validateShortOutput(dirPath) {
  const root = path.resolve(dirPath)
  const errors = []
  const warnings = []

  if (!fs.existsSync(root) || !fs.statSync(root).isDirectory()) {
    return { ok: false, root, errors: [`Directory does not exist: ${root}`], warnings }
  }

  // 1) Required files
  const requiredFiles = ['breakdown-report.md', 'plot-beats.md', 'writing-techniques.md', '_meta.json']
  for (const name of requiredFiles) {
    if (!isNonEmptyFile(path.join(root, name))) {
      errors.push(`Missing or empty required file: ${name}`)
    }
  }
  const sourceDir = path.join(root, 'source')
  const hasSource = fs.existsSync(sourceDir) && fs.statSync(sourceDir).isDirectory() &&
    fs.readdirSync(sourceDir).some((n) => isNonEmptyFile(path.join(sourceDir, n)))
  if (!hasSource) {
    warnings.push('source/ directory is missing a source-file backup')
  }

  // 2) _meta.json schema and enums
  const metaPath = path.join(root, '_meta.json')
  let meta = null
  if (isNonEmptyFile(metaPath)) {
    try {
      meta = JSON.parse(readUtf8(metaPath))
    } catch (err) {
      errors.push(`_meta.json is not valid JSON: ${err.message}`)
    }
  }

  if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
    const version = String(meta.version || '')
    if (!/^2\.\d+$/.test(version)) {
      errors.push(`_meta.json.version must be 2.x (got ${JSON.stringify(meta.version)})`)
    }
    if (!Number.isInteger(meta.word_count) || meta.word_count <= 0) {
      errors.push(`_meta.json.word_count must be a positive integer (got ${JSON.stringify(meta.word_count)})`)
    }
    if (!VALID_GENRES.has(meta.genre_detected)) {
      errors.push(`_meta.json.genre_detected is not one of the 12 short genre-pack slugs or unknown/unclassified (got ${JSON.stringify(meta.genre_detected)})`)
    }
    if (!Array.isArray(meta.stages_completed) || ![2, 3, 4, 5, 6].every((s) => meta.stages_completed.includes(s))) {
      errors.push(`_meta.json.stages_completed must include [2,3,4,5,6] (got ${JSON.stringify(meta.stages_completed)})`)
    }
    if (meta.last_stage_in_progress !== null && meta.last_stage_in_progress !== undefined) {
      errors.push(`_meta.json.last_stage_in_progress must be null after completion (got ${JSON.stringify(meta.last_stage_in_progress)})`)
    }

    const sc = meta.structure_counts
    if (!sc || typeof sc !== 'object' || Array.isArray(sc)) {
      errors.push('_meta.json is missing the structure_counts object')
    } else {
      if (!Number.isInteger(sc.beats) || sc.beats < 1) {
        errors.push(`structure_counts.beats must be an integer >= 1 (got ${JSON.stringify(sc.beats)})`)
      }
      for (const k of ['hooks', 'setup_clues', 'character_archetypes', 'reusable_structures']) {
        if (!Number.isInteger(sc[k]) || sc[k] < 0) {
          errors.push(`structure_counts.${k} must be a non-negative integer (got ${JSON.stringify(sc[k])})`)
        }
      }
      for (const optKey of ['plot_units', 'plot_chains', 'golden_quotes']) {
        if (sc[optKey] !== undefined && sc[optKey] !== null) {
          if (!Number.isInteger(sc[optKey]) || sc[optKey] < 0) {
            errors.push(`structure_counts.${optKey} must be a non-negative integer when provided (got ${JSON.stringify(sc[optKey])})`)
          }
        }
      }
      if (!VALID_REVERSAL_TYPES.has(sc.reversal_type)) {
        errors.push(`structure_counts.reversal_type is not a valid enum value (got ${JSON.stringify(sc.reversal_type)})`)
      }
    }

    const isV21Plus = /^2\.([1-9]\d*)$/.test(version)
    const vm = meta.voice_metrics
    if (!vm || typeof vm !== 'object' || Array.isArray(vm)) {
      if (isV21Plus) errors.push('_meta.json v2.1+ is missing the required voice_metrics object')
      else warnings.push('Legacy _meta.json 2.0 does not include voice_metrics')
    } else {
      if (typeof vm.median_para_words !== 'number' || vm.median_para_words <= 0) {
        errors.push(`voice_metrics.median_para_words must be a positive number (got ${JSON.stringify(vm.median_para_words)})`)
      }
      for (const rateKey of ['single_sentence_para_rate', 'dialogue_ratio', 'hook_rate']) {
        if (typeof vm[rateKey] !== 'number' || vm[rateKey] < 0 || vm[rateKey] > 1) {
          errors.push(`voice_metrics.${rateKey} must be between 0 and 1 (got ${JSON.stringify(vm[rateKey])})`)
        }
      }
      if (vm.paywall_ratio !== undefined && vm.paywall_ratio !== null) {
        if (typeof vm.paywall_ratio !== 'number' || vm.paywall_ratio < 0 || vm.paywall_ratio > 1) {
          errors.push(`voice_metrics.paywall_ratio must be a number between 0 and 1 or null (got ${JSON.stringify(vm.paywall_ratio)})`)
        }
      }
      if (vm.first_dialogue_word !== null && (!Number.isInteger(vm.first_dialogue_word) || vm.first_dialogue_word < 1)) {
        errors.push(`voice_metrics.first_dialogue_word must be a positive integer or null (got ${JSON.stringify(vm.first_dialogue_word)})`)
      }
      if (!VALID_ENDING_TYPES.has(vm.ending_type)) {
        errors.push(`voice_metrics.ending_type is not a valid enum value (got ${JSON.stringify(vm.ending_type)})`)
      }
    }
  }

  // 3) writing-techniques.md required sections and 3 slices
  const craftPath = path.join(root, 'writing-techniques.md')
  if (isNonEmptyFile(craftPath)) {
    const craft = readUtf8(craftPath)
    for (const heading of ['Quantitative Voice Metrics', 'Source Voice Slices', 'Core Techniques Breakdown']) {
      if (!new RegExp(`^#{2,4}\\s+${heading}`, 'm').test(craft)) {
        errors.push(`writing-techniques.md is missing required section "${heading}"`)
      }
    }
    const sliceMatches = craft.match(/^\*\*Slice\s*[123]\s*[|]/gm) || []
    if (sliceMatches.length < 3) {
      errors.push(`writing-techniques.md has fewer than 3 source voice slices (found ${sliceMatches.length}; expected **Slice 1/2/3 | ...**)`)
    } else {
      const sliceBlocks = []
      let curSlice = null
      for (const rawLine of craft.split('\n')) {
        const line = rawLine.trim()
        const sm = /^\*\*Slice\s*(\d+)\s*[|]([^*]+)\*\*/.exec(line)
        if (sm) {
          if (curSlice) sliceBlocks.push(curSlice)
          curSlice = { index: Number(sm[1]), quoteWords: 0, hasFence: false }
          continue
        }
        if (/^#{2,4}\s+/.test(line)) {
          if (curSlice) {
            sliceBlocks.push(curSlice)
            curSlice = null
          }
          continue
        }
        if (!curSlice) continue
        if (/^```/.test(line)) {
          curSlice.hasFence = true
        } else if (/^>\s?/.test(line)) {
          const body = line.replace(/^>\s?/, '').trim()
          if (body && !/^\{.*\}$/.test(body) && !/^(?:Showcase point|Source|Reference)\s*:/i.test(body)) {
            curSlice.quoteWords += visibleWords(body)
          }
        }
      }
      if (curSlice) sliceBlocks.push(curSlice)
      const sliceIndices = new Set(sliceBlocks.map((b) => b.index))
      if (![1, 2, 3].every((n) => sliceIndices.has(n))) {
        errors.push(`writing-techniques.md slices must include distinct slices 1, 2, and 3 (found indices: ${[...sliceIndices].sort((a, b) => a - b).join(', ')})`)
      }
      for (const blk of sliceBlocks.slice(0, 3)) {
        if (blk.quoteWords < 50) {
          const fenceHint = blk.hasFence ? ' (use > blockquotes for source excerpts, not ``` code fences, or downstream recall cannot read them)' : ''
          errors.push(`writing-techniques.md Slice ${blk.index} needs a valid > source excerpt (only ${blk.quoteWords} words; at least 50 words required)${fenceHint}`)
        }
      }
    }
    if (/\{(?:Semantic position|Paywall breakpoint|Clean Reckoning|Source excerpt|one-sentence|M\}\/\{N-1|TBD)\b/.test(craft)) {
      errors.push('writing-techniques.md still contains an unfilled template placeholder')
    }

    // Optional check: Core Scene Information Progression
    const sceneSec = extractMarkdownSection(craft, /^Core Scene Information(?:\s|$|\(|Progression|Expansion)/)
    if (sceneSec.found) {
      const sceneTables = parseMarkdownTables(sceneSec.body).filter((t) => t.header.length >= 5)
      if (!sceneTables.length) {
        errors.push('writing-techniques.md "Core Scene Information" needs a Markdown table with >=5 columns')
      } else {
        const validRows = sceneTables
          .flatMap((t) => t.rows)
          .filter((r) => r.length >= 5 && r.slice(0, 5).every((c) => !isPlaceholder(c)))
        if (validRows.length < 1) {
          errors.push('writing-techniques.md "Core Scene Information" needs at least 1 valid non-placeholder row')
        } else if (validRows.length > 4) {
          warnings.push(`writing-techniques.md "Core Scene Information" has ${validRows.length} rows (recommended: only 1-3 key scenes, not every section)`)
        }
      }
    }

    // Optional check: Memorable Lines and Standout Dialogue
    const quoteSec = extractMarkdownSection(craft, /^(?:Memorable Lines and Standout Dialogue|Memorable Lines|Golden Quotes)(?:\s|$|\()/)
    if (quoteSec.found) {
      const quoteTables = parseMarkdownTables(quoteSec.body).filter((t) => t.header.length >= 4)
      if (!quoteTables.length) {
        errors.push('writing-techniques.md "Memorable Lines and Standout Dialogue" needs a Markdown table with >=4 columns')
      } else {
        const allRows = quoteTables.flatMap((t) => t.rows).filter((r) => r.length >= 4)
        const validRows = allRows.filter(
          (r) => !isPlaceholder(r[0]) && !isPlaceholder(r[1]) && !isPlaceholder(r[2]) && !isPlaceholder(r[3])
        )
        if (validRows.length < 1) {
          errors.push('writing-techniques.md "Memorable Lines and Standout Dialogue" needs at least 1 valid non-placeholder row')
        }
        const badTags = allRows
          .map((r) => r[0].replace(/\*\*/g, '').trim())
          .filter((tag) => !isPlaceholder(tag) && !VALID_QUOTE_STAGES.has(tag))
        if (badTags.length > 0) {
          errors.push(`writing-techniques.md "Memorable Lines and Standout Dialogue" has invalid scene tags: ${badTags.join(', ')} (allowed: Opening Hook / Argument Pushback / Climax Payoff / Heart-Hit Line)`)
        }
      }
    }
  }

  // 4) plot-beats.md node headers and optional plot units/chains
  const nodesPath = path.join(root, 'plot-beats.md')
  if (isNonEmptyFile(nodesPath)) {
    const nodes = readUtf8(nodesPath)
    const nodeHits = nodes.match(/^N\d+\s+\*\*[^*]+\*\*\s*:/gm) || []
    if (nodeHits.length < 3) {
      errors.push(`plot-beats.md has too few valid nodes (${nodeHits.length}; expected N1 **Event**: format)`)
    }
    if (/\{(?:event summary|Section N|source quote|abstract event|chain name|M\}\/\{N-1|TBD)\b/i.test(nodes)) {
      errors.push('plot-beats.md still contains an unfilled template placeholder')
    }

    const unitsWrap = extractMarkdownSection(nodes, /^(?:Plot Units and Plot Chains|Plot Segments and Linked Sequences)(?:\s|$|\()/)
    if (unitsWrap.found) {
      const unitSec = extractMarkdownSection(unitsWrap.body, /^(?:Plot Units|Plot Segments)(?:\s|$|\()/)
      if (!unitSec.found) {
        errors.push('plot-beats.md "Plot Units and Plot Chains" is missing the "### Plot Units" subsection')
      } else {
        const unitTables = parseMarkdownTables(unitSec.body).filter((t) => t.header.length >= 8)
        if (!unitTables.length) {
          errors.push('plot-beats.md "### Plot Units" needs a Markdown table with >=8 columns')
        } else {
          const allUnitRows = unitTables.flatMap((t) => t.rows).filter((r) => r.length >= 8)
          const validUnits = allUnitRows.filter((r) => r.slice(0, 8).every((c) => !isPlaceholder(c)))
          if (validUnits.length < 1) {
            errors.push('plot-beats.md "### Plot Units" needs at least 1 valid non-placeholder row')
          }
          const badSegs = allUnitRows
            .map((r) => r[1].replace(/\*\*/g, '').trim())
            .filter((seg) => !isPlaceholder(seg) && !VALID_UNIT_SEGMENTS.has(seg))
          if (badSegs.length > 0) {
            errors.push(`plot-beats.md "### Plot Units" has invalid position tags: ${badSegs.join(', ')} (allowed: Opening / Setup / Paywall Point / Counterattack / Ending)`)
          }
        }
      }

      const chainSec = extractMarkdownSection(unitsWrap.body, /^(?:Plot Chains|Linked Sequences)(?:\s|$|\()/)
      if (chainSec.found) {
        const chainTables = parseMarkdownTables(chainSec.body).filter((t) => t.header.length >= 5)
        if (!chainTables.length) {
          errors.push('plot-beats.md "### Plot Chains" needs a Markdown table with >=5 columns')
        } else {
          const validChains = chainTables
            .flatMap((t) => t.rows)
            .filter((r) => r.length >= 5 && r.slice(0, 5).every((c) => !isPlaceholder(c)))
          if (validChains.length < 1) {
            errors.push('plot-beats.md "### Plot Chains" needs at least 1 valid non-placeholder row')
          }
        }
      }
    }
  }

  // 5) breakdown-report.md core sections
  const reportPath = path.join(root, 'breakdown-report.md')
  if (isNonEmptyFile(reportPath)) {
    const report = readUtf8(reportPath)
    for (const [label, re] of [
      ['Story Core', /^#{2,4}\s+Story Core\b/m],
      ['Structure Breakdown', /^#{2,4}\s+Structure(?: Breakdown| Division)?\b/m],
      ['Five-Dimensional Evaluation', /^#{2,4}\s+Five-Dimensional Evaluation\b/m],
      ['Reusable Structures', /^#{2,4}\s+Reusable Structures\b/m],
    ]) {
      if (!re.test(report)) {
        errors.push(`breakdown-report.md is missing required section "${label}"`)
      }
    }
    if (/\{(?:trigger premise|core pressure|one-line high-concept pitch|specific viral mechanism|TBD)\b/i.test(report)) {
      errors.push('breakdown-report.md still contains an unfilled template placeholder')
    }
  }

  return { ok: errors.length === 0, root, errors, warnings }
}

function main(argv) {
  if (argv.includes('--help') || argv.includes('-h')) {
    process.stdout.write(USAGE)
    return 0
  }
  let wantJson = false
  const positional = []
  for (const arg of argv) {
    if (arg === '--json') wantJson = true
    else if (arg.startsWith('--')) {
      process.stderr.write(`Unknown argument: ${arg}\n${USAGE}`)
      return 2
    } else {
      positional.push(arg)
    }
  }
  if (positional.length !== 1) {
    process.stderr.write(`Exactly one analysis directory path is required.\n${USAGE}`)
    return 2
  }
  const result = validateShortOutput(positional[0])
  if (wantJson) {
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`)
  } else if (result.ok) {
    process.stdout.write(`PASS: ${result.root}${result.warnings.length ? ` (warnings: ${result.warnings.join('; ')})` : ''}\n`)
  } else {
    process.stdout.write(`FAIL: ${result.root}\n` + result.errors.map((e) => `- ${e}`).join('\n') + '\n')
  }
  return result.ok ? 0 : 1
}

if (require.main === module) {
  process.exitCode = main(process.argv.slice(2))
}

module.exports = {
  VALID_GENRES,
  VALID_REVERSAL_TYPES,
  VALID_ENDING_TYPES,
  VALID_UNIT_SEGMENTS,
  VALID_QUOTE_STAGES,
  validateShortOutput,
}
