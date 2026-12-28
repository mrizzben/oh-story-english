#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');

const USAGE = `Usage: node check-degeneration.js [--check] [--json] [--fail-on=blocking|review_required|all] <file...>

Detect model-degeneration fingerprints in English prose that a degrading model cannot self-report:
  - verbatim repetition: a long sentence repeated three or more times, or back-to-back identical lines (blocking); near-repeat within twenty lines (advisory)
  - mid-sentence truncation: file ends without terminal punctuation (blocking)
  - placeholder / refusal / meta leakage: "As an AI", "I cannot continue", TODO/TBD, omitted-content placeholders, garbled replacement characters, Markdown **bold** residue (blocking; AI/refusal phrases inside paired dialogue quotes are exempt)
  - opening author-meta header: author notes, review requests, update schedules, "don't like it, don't read" (review_required, first 200 words only)
  - engineering-word leakage: outline/beat-sheet/word-target terms (blocking in narration, advisory inside quotes) and chapter/craft terms such as "next chapter", "protagonist", "reader" (advisory)

Each finding carries severity: blocking (repetition, truncation, placeholders/refusal, markdown bold, tier1 engineering terms; must be rewritten), review_required (opening author meta) or advisory (near-repeat, tier2 craft terms; for human or LLM judgment).
--fail-on=blocking exits 1 only on blocking findings; --fail-on=review_required exits 1 on blocking or review_required; default --fail-on=all exits 1 on any finding.

Report-only. The script never rewrites. Feed findings back as constraints, regenerate the affected unit, cap retries, then surface evidence to the author. Short dialogue repetition is exempt.`;

const REPEAT_MIN_WORDS = 10;
const REPEAT_MIN_COUNT = 3;
const ADJACENT_MIN_WORDS = 6;
const NEAR_REPEAT_WINDOW = 20;
const NEAR_REPEAT_MIN_WORDS = 12;
const NEAR_REPEAT_MIN_LINE_WORDS = 6;
const NEAR_REPEAT_SHORT_SKIP_LINES = 35;
const MARKDOWN_BOLD_RE = /\*\*[^*\n]{2,80}\*\*/;
const AUTHOR_META_HEADER_MAX_WORDS = 200;
const SHORT_MARKER_RE = /^(?:###\s*(?:\d+\.?|(?:section|chapter|part)\s+\d+)\s*|\d+\.)\s*$/i;

// hard = scan the whole line; soft = skip paired dialogue quotes (a character may legally say these lines).
const PLACEHOLDER_PATTERNS = [
  { re: /\uFFFD/, label: 'garbled text (replacement character)', hard: true },
  { re: /\b(?:TODO|TBD|FIXME|XXX)\b/i, label: 'placeholder marker (TODO/TBD)', hard: true },
  { re: /\b(?:placeholder|insert (?:text|scene|chapter|name|details?) here|lorem ipsum|to be (?:added|written|filled))\b/i, label: 'placeholder text', hard: true },
  { re: /\[(?:\.{3}|…|insert[^\]\n]{0,30}|placeholder|tbd|todo|continue|omitted|rest omitted|scene missing)[^\]\n]*\]/i, label: 'placeholder marker', hard: true },
  { re: /\((?:rest|scene|text|chapter|content)?\s*(?:omitted|skipped|cut|truncated|continued|more later)[^)]{0,30}\)/i, label: 'omitted content placeholder', hard: true },
  { re: /\bAs an AI(?: language model| model| assistant| chatbot)?\b[^.!?\n]{0,80}/i, label: 'AI self-reference', hard: false },
  { re: /\bI (?:cannot|can't|can not|am unable to) (?:continue|write|generate|create|produce|complete|assist with|help with|provide)\b[^.!?\n]{0,80}/i, label: 'generation refusal', hard: false },
  { re: /\bI(?:'m| am) (?:sorry|afraid),? (?:but )?I (?:cannot|can't|can not|am unable)\b[^.!?\n]{0,60}/i, label: 'generation refusal', hard: false },
  { re: /^(?:Sure|Certainly|Of course)[!,.]?\s+(?:Here(?:'s| is)|I(?:'ll| will| can| have))\b/i, label: 'assistant preamble', hard: false },
  { re: /^Here(?:'s| is) (?:the|a|your) (?:chapter|scene|story|continuation|text|version|next part)\b/i, label: 'assistant preamble', hard: false },
  { re: /\bI (?:hope this helps|apologize for the (?:confusion|inconvenience))\b/i, label: 'assistant closing', hard: false },
  { re: /\b(?:as requested|feel free to (?:ask|let me know))\b/i, label: 'assistant closing', hard: false },
];

const AUTHOR_META_HEADER_PATTERNS = [
  { re: /\b(?:author(?:'s)?\s+note|A\/N)\s*[:—-]/i, label: 'author note header' },
  { re: /\b(?:please\s+)?(?:leave|drop)\s+(?:a|us|me)?\s*(?:review|rating|stars?|kudos|comment)\b|\b(?:add|put)\s+(?:this|it)\s+(?:to your|on your)\s+(?:reading list|library|bookshelf)\b/i, label: 'review or follow request' },
  { re: /\b(?:don't|do not) like (?:it|this),? (?:then )?(?:don't read|scroll on|skip it)\b|\bif you (?:don't|do not) like (?:it|this),? (?:just )?(?:skip|scroll|stop reading)\b/i, label: '"don\'t like it, don\'t read" note' },
  { re: /\b(?:trigger warning|content warning|CW|TW)\s*[:—-]/i, label: 'content warning header' },
  { re: /\b(?:more chapters?(?: coming| to come)?|updates? (?:every|on) (?:mon(?:day)?|tue(?:sday)?|wed(?:nesday)?|thu(?:rsday)?|fri(?:day)?|sat(?:urday)?|sun(?:day)?))\b/i, label: 'update schedule note' },
  { re: /\b(?:sorry for (?:the )?(?:late|short|missing) (?:update|chapter)|this chapter is (?:shorter|late))\b/i, label: 'update apology' },
  { re: /\b(?:this (?:is a work of fiction|story is (?:purely|entirely) fictional)|all rights reserved|copyright\s*(?:©|\(c\))?|no part of this (?:book|story) may be reproduced)\b/i, label: 'copyright header' },
  { re: /\b(?:buckle up|grab a (?:snack|drink)|without further ado|let's (?:dive|get started) in)\b/i, label: 'author preamble' },
  { re: /\b(?:please\s+(?:vote|support|favorite|follow|subscribe)|support (?:me|the author) on)\b/i, label: 'support request' },
];

const META_TIER1_PATTERNS = [
  /\b(?:beat sheet|story beats|plot beats|chapter outline|volume outline|story outline|outline says|according to (?:the )?outline)\b/i,
  /\b(?:word target|target word count|chapter word count|target emotion|opening hook|chapter hook|plot thread|story arc|character arc|character sheet|pacing curve|scene goal|chapter goal|foreshadowing table|tracking state)\b/i,
];

const META_TIER2_PATTERNS = [
  /\bChapter\s+\d+\b/i,
  /\b(?:this|that|the next|the last|the previous|the prior|an earlier|a later|next|previous)\s+chapter\b/i,
  /\b(?:the\s+)?(?:reader|readership)\b/i,
  /\b(?:protagonist|antagonist|love interest|main character|side character|supporting character)\b/i,
  /\b(?:foreshadow(?:ing|ed)?|cliffhanger|plot twist|plot hole|plot armor|plot armour|narrative arc|trope)\b/i,
  /\b(?:POV|point of view)\b/i,
  /\b(?:scene\s+(?:one|two|three|\d+)|in this scene|next scene)\b/i,
];

const END_SIGNOFF_RE = /^(?:[-—–~*_<\s]*)(?:the end|end|finished|complete|continued)[\s\-—–~*>.)]*$/i;
const CHAPTER_HEADING_RE = /^(?:#{1,6}\s*)?(?:(?:chapter|section|part)\s+(?:\d+|[IVXLCDM]+|one|two|three|four|five|six|seven|eight|nine|ten)\b(?:[\s:—.-].{0,60})?|(?:prologue|epilogue|interlude)(?:\s*[:—.-].{0,60})?)\s*$/i;

const options = { json: false, files: [], failOn: 'all' };

for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (arg === '--check') {
    // Accepted for symmetry with the other detectors; detection is always check-only.
  } else if (arg === '--json') {
    options.json = true;
  } else if (arg === '--fail-on') {
    const v = process.argv[i + 1];
    if (v !== 'blocking' && v !== 'review_required' && v !== 'all') die("--fail-on must be 'blocking', 'review_required', or 'all'");
    options.failOn = v;
    i += 1;
  } else if (arg.startsWith('--fail-on=')) {
    const v = arg.slice('--fail-on='.length);
    if (v !== 'blocking' && v !== 'review_required' && v !== 'all') die("--fail-on must be 'blocking', 'review_required', or 'all'");
    options.failOn = v;
  } else if (arg === '-h' || arg === '--help') {
    process.stdout.write(`${USAGE}\n`);
    process.exit(0);
  } else if (arg.startsWith('-')) {
    die(`Unknown option: ${arg}`);
  } else {
    options.files.push(arg);
  }
}

if (options.files.length === 0) die('No files provided');

let failed = false;
const allFindings = [];

for (const file of options.files) {
  const fullPath = path.resolve(file);
  let input;
  try {
    input = fs.readFileSync(fullPath, 'utf8');
  } catch (error) {
    failed = true;
    if (!options.json) console.error(`${file}: unable to read (${error.message})`);
    continue;
  }
  const findings = scanDocument(input).map((finding) => ({ file, ...finding }));
  allFindings.push(...findings);
}

if (options.json) {
  process.stdout.write(`${JSON.stringify({ findings: allFindings }, null, 2)}\n`);
} else {
  for (const f of allFindings) {
    console.log(`${f.file}:${f.line}:${f.column}: [${f.severity}] ${f.type}: ${f.message} (${f.excerpt})`);
  }
}

if (failed) process.exit(2);
const hasBlocking = allFindings.some((f) => f.severity === 'blocking');
const hasReviewRequired = allFindings.some((f) => f.severity === 'blocking' || f.severity === 'review_required');
const shouldFail = options.failOn === 'blocking'
  ? hasBlocking
  : options.failOn === 'review_required'
    ? hasReviewRequired
    : allFindings.length > 0;
if (shouldFail) process.exitCode = 1;

function die(message) {
  console.error(message);
  console.error(USAGE.trimEnd());
  process.exit(2);
}

function scanDocument(input) {
  const lines = String(input || '').replace(/[\u200B-\u200D\uFEFF]/g, '').split(/\r?\n/);
  const content = [];
  let fence = null;
  let inFrontMatter = hasYamlFrontMatter(lines);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();
    if (inFrontMatter) {
      if (index > 0 && trimmed === '---') inFrontMatter = false;
      continue;
    }
    const fenceMarker = /^(?:`{3,}|~{3,})/.exec(trimmed);
    if (fence) {
      if (fenceMarker && trimmed[0] === fence) fence = null;
      continue;
    }
    if (fenceMarker) {
      fence = trimmed[0];
      continue;
    }
    content.push({ text: line, trimmed, lineNo: index + 1 });
  }

  const findings = [];
  findings.push(...findRepetition(content));
  findings.push(...findTruncation(content));
  findings.push(...findPlaceholders(content));
  findings.push(...findMarkdownLeak(content));
  findings.push(...findAuthorMetaHeader(content));
  findings.push(...findMetaLeak(content));
  findings.sort((a, b) => a.line - b.line || a.column - b.column);
  return findings;
}

function isContent(trimmed) {
  return Boolean(trimmed) && !trimmed.startsWith('#') && !/^(?:-{3,}|\*{3,}|_{3,})$/.test(trimmed);
}

function isChapterHeading(trimmed) {
  return trimmed.length <= 80 && CHAPTER_HEADING_RE.test(trimmed);
}

function wordCount(text) {
  const m = text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu);
  return m ? m.length : 0;
}

// English quote parser: curly/straight double quotes and single quotes, without treating apostrophes as quotes.
function quoteSpans(text) {
  const spans = [];
  const stack = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const prevWord = /[A-Za-z0-9_]/.test(text[i - 1] || '');
    const nextWord = /[A-Za-z0-9_]/.test(text[i + 1] || '');
    if (ch === '“') {
      stack.push({ ch: 'double', at: i });
    } else if (ch === '”') {
      if (stack[stack.length - 1]?.ch === 'double') {
        const open = stack.pop();
        if (!stack.length || stack[stack.length - 1].ch !== 'double') spans.push([open.at, i + 1]);
      }
    } else if (ch === '‘') {
      stack.push({ ch: 'single', at: i });
    } else if (ch === '’') {
      if (stack[stack.length - 1]?.ch === 'single' && !(prevWord && nextWord)) {
        const open = stack.pop();
        spans.push([open.at, i + 1]);
      }
    } else if (ch === '"') {
      if (stack[stack.length - 1]?.ch === 'double') {
        const open = stack.pop();
        spans.push([open.at, i + 1]);
      } else {
        stack.push({ ch: 'double', at: i });
      }
    } else if (ch === "'") {
      if (prevWord && nextWord) continue;
      if (stack[stack.length - 1]?.ch === 'single') {
        const open = stack.pop();
        spans.push([open.at, i + 1]);
      } else if (prevWord) {
        continue;
      } else {
        stack.push({ ch: 'single', at: i });
      }
    }
  }
  return spans;
}

function maskQuotedSpans(text) {
  const chars = text.split('');
  for (const [start, end] of quoteSpans(text)) chars.fill(' ', start, end);
  return chars.join('');
}

function stripQuoted(text) {
  let out = '';
  let cursor = 0;
  for (const [start, end] of quoteSpans(text)) {
    out += text.slice(cursor, start);
    cursor = end;
  }
  return out + text.slice(cursor);
}

function findRepetition(content) {
  const findings = [];
  const body = content.filter((c) => isContent(c.trimmed));

  // (1) Back-to-back identical lines with enough narrative words (pure dialogue repetition is exempt).
  for (let i = 1; i < body.length; i += 1) {
    if (
      body[i].trimmed === body[i - 1].trimmed &&
      wordCount(stripQuoted(body[i].trimmed)) >= ADJACENT_MIN_WORDS
    ) {
      findings.push({
        line: body[i].lineNo,
        column: 1,
        type: 'verbatim-repeat',
        severity: 'blocking',
        message: 'Back-to-back identical lines: likely a model loop; rewrite the passage and keep one instance.',
        excerpt: compact(body[i].trimmed),
      });
    }
  }

  // (2) A long narrative sentence repeated three or more times across the file.
  const counts = new Map();
  for (const { trimmed } of body) {
    for (const sentence of stripQuoted(trimmed).split(/[.!?…]+/)) {
      const s = sentence.trim();
      if (wordCount(s) < REPEAT_MIN_WORDS) continue;
      const key = normalizeWords(s);
      const entry = counts.get(key) || { count: 0, text: s };
      entry.count += 1;
      counts.set(key, entry);
    }
  }
  const flagged = new Set();
  for (const [key, entry] of counts) {
    if (entry.count >= REPEAT_MIN_COUNT) flagged.add(key);
  }
  const reportedLines = new Set();
  for (const f of findings) reportedLines.add(f.line);
  if (flagged.size) {
    for (const { trimmed, lineNo } of body) {
      for (const sentence of stripQuoted(trimmed).split(/[.!?…]+/)) {
        const s = sentence.trim();
        const key = normalizeWords(s);
        if (!flagged.has(key)) continue;
        reportedLines.add(lineNo);
        findings.push({
          line: lineNo,
          column: 1,
          type: 'verbatim-repeat',
          severity: 'blocking',
          message: `Repeated sentence (appears ${counts.get(key).count} times): likely a model loop; rewrite and keep one instance.`,
          excerpt: compact(s),
        });
        flagged.delete(key);
      }
    }
  }

  // (3) Non-adjacent near-repeat within twenty body lines (advisory only).
  const firstShortMarker = body.length > 100 ? content.find((c) => SHORT_MARKER_RE.test(c.trimmed)) : null;
  const isShortDoc = Boolean(firstShortMarker);
  let leadEndIdx = 0;
  if (isShortDoc) {
    let bodyBeforeMarker = 0;
    for (const item of body) {
      if (item.lineNo < firstShortMarker.lineNo) bodyBeforeMarker += 1;
      else break;
    }
    leadEndIdx = bodyBeforeMarker > 0
      ? Math.min(NEAR_REPEAT_SHORT_SKIP_LINES, bodyBeforeMarker)
      : Math.min(NEAR_REPEAT_SHORT_SKIP_LINES, 20);
  }
  const norms = body.map((b) => {
    const trimmed = b.trimmed;
    if (/^[-—–─=*·•.~…\s]+$/.test(trimmed) || trimmed.startsWith('[')) return null;
    if (wordCount(stripQuoted(trimmed)) < NEAR_REPEAT_MIN_LINE_WORDS) return null;
    const tokens = wordTokens(trimmed);
    if (tokens.length < NEAR_REPEAT_MIN_WORDS) return null;
    return { norm: tokens.join(' '), bg: bigrams(tokens) };
  });
  for (let i = 2; i < body.length; i += 1) {
    if (reportedLines.has(body[i].lineNo)) continue;
    const cur = norms[i];
    if (!cur) continue;
    const startIdx = Math.max(0, i - NEAR_REPEAT_WINDOW);
    for (let j = i - 2; j >= startIdx; j -= 1) {
      if (isShortDoc && j < leadEndIdx && i >= leadEndIdx) continue;
      if (reportedLines.has(body[j].lineNo)) continue;
      const prev = norms[j];
      if (!prev) continue;
      if (cur.norm === prev.norm || jaccard(cur.bg, prev.bg) >= 0.85) {
        findings.push({
          line: body[i].lineNo,
          column: 1,
          type: 'near-repeat',
          severity: 'advisory',
          message: `Near-repeat of line ${body[j].lineNo}: possible copy-paste loop; if this is not a deliberate callback, rewrite to advance the scene.`,
          excerpt: compact(body[i].trimmed),
        });
        reportedLines.add(body[i].lineNo);
        break;
      }
    }
  }
  return findings;
}

function findTruncation(content) {
  const body = content.filter((c) => isContent(c.trimmed) && !isChapterHeading(c.trimmed) && !END_SIGNOFF_RE.test(c.trimmed));
  if (body.length === 0) return [];
  const last = body[body.length - 1];
  if (/[.!?…~’”"'\])}»]$/.test(last.trimmed)) return [];
  return [{
    line: last.lineNo,
    column: last.trimmed.length,
    type: 'truncated',
    severity: 'blocking',
    message: 'Likely truncated ending: the file does not end on terminal punctuation; finish the scene or regenerate the ending.',
    excerpt: compact(last.trimmed.slice(-40)),
  }];
}

function findMarkdownLeak(content) {
  const findings = [];
  for (const { trimmed, lineNo } of content) {
    if (!isContent(trimmed)) continue;
    if (/^[*-\s]+$/.test(trimmed)) continue;
    const m = MARKDOWN_BOLD_RE.exec(trimmed);
    if (m) {
      findings.push({
        line: lineNo,
        column: m.index + 1,
        type: 'markdown-leak',
        severity: 'blocking',
        message: 'Markdown bold residue: non-heading prose contains **...**; remove the asterisks and return to plain prose.',
        excerpt: compact(trimmed.slice(Math.max(0, m.index - 4), m.index + m[0].length + 8)),
      });
    }
  }
  return findings;
}

function findPlaceholders(content) {
  const findings = [];
  for (const { trimmed, lineNo } of content) {
    if (!isContent(trimmed)) continue;
    const outsideQuotes = maskQuotedSpans(trimmed);
    for (const { re, label, hard } of PLACEHOLDER_PATTERNS) {
      const m = re.exec(hard ? trimmed : outsideQuotes);
      if (m) {
        const index = m.index || 0;
        findings.push({
          line: lineNo,
          column: index + 1,
          type: 'placeholder-leak',
          severity: 'blocking',
          message: `${label}: prose contains meta text, refusal, or placeholder; rewrite this passage cleanly.`,
          excerpt: compact(trimmed.slice(Math.max(0, index - 4), index + 40)),
        });
        break;
      }
    }
  }
  return findings;
}

function findAuthorMetaHeader(content) {
  const findings = [];
  let scannedWords = 0;
  for (const { trimmed, lineNo } of content) {
    if (!isContent(trimmed)) continue;
    if (scannedWords >= AUTHOR_META_HEADER_MAX_WORDS) break;
    const outsideQuotes = maskQuotedSpans(trimmed);
    for (const { re, label } of AUTHOR_META_HEADER_PATTERNS) {
      const m = re.exec(outsideQuotes);
      if (m) {
        findings.push({
          line: lineNo,
          column: m.index + 1,
          type: 'author-meta-header',
          severity: 'review_required',
          message: `${label}: author-facing note found in the opening prose; move it to front or back matter and open directly in scene.`,
          excerpt: compact(trimmed.slice(Math.max(0, m.index - 6), m.index + 60)),
        });
        break;
      }
    }
    scannedWords += wordCount(trimmed);
  }
  return findings;
}

function findMetaLeak(content) {
  const findings = [];
  for (const { trimmed, lineNo } of content) {
    if (!isContent(trimmed)) continue;
    if (isChapterHeading(trimmed)) continue;
    const outsideQuotes = maskQuotedSpans(trimmed);

    let tier1Pattern = null;
    let tier1Match = null;
    let quotedTier1 = false;
    for (const re of META_TIER1_PATTERNS) {
      const outside = re.exec(outsideQuotes);
      const inside = outside ? null : re.exec(trimmed);
      if (outside) {
        tier1Pattern = re;
        tier1Match = outside;
        break;
      }
      if (inside) {
        tier1Pattern = re;
        tier1Match = inside;
        quotedTier1 = true;
        break;
      }
    }
    if (tier1Match) {
      findings.push({
        line: lineNo,
        column: tier1Match.index + 1,
        type: 'meta-leak',
        severity: quotedTier1 ? 'advisory' : 'blocking',
        message: `Engineering term leaked into prose: "${tier1Match[0]}" is a craft-pipeline phrase; replace it with a story-world expression.${quotedTier1 ? ' (Inside dialogue it may be legal when a character really discusses writing.)' : ''}`,
        excerpt: compact(trimmed.slice(Math.max(0, tier1Match.index - 6), tier1Match.index + 40)),
      });
      continue;
    }

    let tier2Match = null;
    for (const re of META_TIER2_PATTERNS) {
      const m = re.exec(outsideQuotes);
      if (m) {
        tier2Match = m;
        break;
      }
    }
    if (tier2Match) {
      findings.push({
        line: lineNo,
        column: tier2Match.index + 1,
        type: 'meta-leak',
        severity: 'advisory',
        message: `Meta or craft term in prose: "${tier2Match[0]}" may leak the writing process; replace it with an in-story event anchor or relative time unless a character really talks about a book.`,
        excerpt: compact(trimmed.slice(Math.max(0, tier2Match.index - 6), tier2Match.index + 40)),
      });
    }
  }
  return findings;
}

function wordTokens(text) {
  const m = text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu);
  return m ? m.map((t) => t.toLowerCase()) : [];
}

function normalizeWords(text) {
  return wordTokens(text).join(' ');
}

function bigrams(tokens) {
  const set = new Set();
  for (let i = 0; i < tokens.length - 1; i += 1) set.add(`${tokens[i]} ${tokens[i + 1]}`);
  return set;
}

function jaccard(a, b) {
  if (a.size === 0 || b.size === 0) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter += 1;
  return inter / (a.size + b.size - inter);
}

function hasYamlFrontMatter(lines) {
  if (!lines[0] || lines[0].trim() !== '---') return false;
  let sawYamlField = false;
  for (let i = 1; i < Math.min(lines.length, 40); i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === '---') return sawYamlField;
    if (/^[A-Za-z0-9_-]+:\s*/.test(trimmed)) sawYamlField = true;
  }
  return false;
}

function compact(text) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  return normalized.length > 80 ? `${normalized.slice(0, 77)}...` : normalized;
}
