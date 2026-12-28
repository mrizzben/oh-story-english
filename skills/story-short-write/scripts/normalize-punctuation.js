#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { loadStyleWhitelist, styleSpans } = require('./style-whitelist.js');

const USAGE = `Usage: node normalize-punctuation.js [--check] [--mode=auto|long|short] [--quote-mode=keep|curly|ascii] <file...>

Normalize English prose punctuation deterministically:
  - unify ellipses (..., . . ., ……) to a single … character
  - unify malformed dashes (--, ---, consecutive em dashes) to an em dash (—)
  - convert numeric ranges written with -- or em dashes to an en dash (–)
  - remove spaces around em dashes and stray spaces around punctuation
  - remove markdown divider lines (---) from body prose
  - keep quote style by default; --quote-mode=curly converts ASCII quotes/apostrophes, --quote-mode=ascii converts curly quotes/apostrophes
  - preserve front matter, fenced code, inline code, HTML comments, and .deslop-whitelist literals
  - --mode=auto|long|short is accepted for CLI symmetry with check-ai-patterns.js
`;

const options = { check: false, mode: 'auto', quoteMode: 'keep', files: [] };

for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (arg === '--check') {
    options.check = true;
  } else if (arg === '--mode') {
    const value = process.argv[i + 1];
    if (!value) die('--mode requires auto, long, or short');
    options.mode = value;
    i += 1;
  } else if (arg.startsWith('--mode=')) {
    options.mode = arg.slice('--mode='.length);
  } else if (arg === '--quote-mode') {
    const value = process.argv[i + 1];
    if (!value) die('--quote-mode requires keep, curly, or ascii');
    options.quoteMode = value;
    i += 1;
  } else if (arg.startsWith('--quote-mode=')) {
    options.quoteMode = arg.slice('--quote-mode='.length);
  } else if (arg === '-h' || arg === '--help') {
    process.stdout.write(USAGE);
    process.exit(0);
  } else if (arg.startsWith('-')) {
    die(`Unknown option: ${arg}`);
  } else {
    options.files.push(arg);
  }
}

if (!['auto', 'long', 'short'].includes(options.mode)) die(`Invalid --mode: ${options.mode}`);
if (!['keep', 'curly', 'ascii'].includes(options.quoteMode)) die(`Invalid --quote-mode: ${options.quoteMode}`);
if (options.files.length === 0) die('No files provided');

let totalFindings = 0;
let changedFiles = 0;
let failed = false;

for (const file of options.files) {
  const fullPath = path.resolve(file);
  let input;
  try {
    input = fs.readFileSync(fullPath, 'utf8');
  } catch (error) {
    failed = true;
    console.error(`${file}: unable to read (${error.message})`);
    continue;
  }

  let whitelist;
  try { whitelist = loadStyleWhitelist(fullPath); }
  catch (error) { die(`${file}: unable to read .deslop-whitelist (${error.message})`); }
  const result = normalizeDocument(input, options.quoteMode, whitelist);
  totalFindings += result.findings.length;

  if (options.check) {
    for (const finding of result.findings) {
      console.log(`${file}:${finding.line}:${finding.column}: ${finding.type}: ${finding.message}`);
    }
    continue;
  }

  if (result.output !== input) {
    fs.writeFileSync(fullPath, result.output, 'utf8');
    changedFiles += 1;
    console.log(`${file}: normalized (${result.findings.length} issue${result.findings.length === 1 ? '' : 's'})`);
  }
}

if (failed) process.exit(2);
if (options.check && totalFindings > 0) process.exit(1);
if (!options.check) console.log(`Done. Changed files: ${changedFiles}`);

function die(message) {
  console.error(message);
  console.error(USAGE.trimEnd());
  process.exit(2);
}

function normalizeDocument(input, quoteMode, whitelist) {
  const { lines, endings } = splitLinesKeepingEndings(input);
  const findings = [];
  const outputLines = [];
  let fence = null;
  let inFrontMatter = hasYamlFrontMatter(lines);
  let commentOpen = false;
  let commentStart = null;
  let quoteStack = [];
  const commentCloseAhead = new Array(lines.length + 1).fill(false);
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    commentCloseAhead[index] = lines[index].includes('-->') || commentCloseAhead[index + 1];
  }

  for (let index = 0; index < lines.length; index += 1) {
    const lineNo = index + 1;
    const ending = endings[index];
    const line = lines[index];
    const trimmed = line.trim();

    if (commentOpen && !commentCloseAhead[index]) {
      findings.push({
        line: commentStart?.line || lineNo,
        column: commentStart?.column || 1,
        type: 'html-comment-unclosed',
        message: 'Unclosed HTML comment; the rest of the line is treated as prose.',
      });
      commentOpen = false;
      commentStart = null;
    }

    if (inFrontMatter) {
      outputLines.push(line + ending);
      if (index > 0 && trimmed === '---') inFrontMatter = false;
      continue;
    }

    if (fence) {
      outputLines.push(line + ending);
      if (isClosingFence(line, fence)) fence = null;
      continue;
    }

    const openingFence = parseOpeningFence(line);
    if (openingFence) {
      fence = openingFence;
      outputLines.push(line + ending);
      continue;
    }

    if (trimmed === '---' && !commentOpen) {
      findings.push({
        line: lineNo,
        column: line.indexOf('-') + 1,
        type: 'markdown-divider',
        message: 'Markdown divider line found in body prose; remove it.',
      });
      continue;
    }

    const commentBefore = htmlCommentSpans(line, commentOpen);
    const protectedSpans = mergeSpans(
      commentBefore.spans.concat(styleSpans(line, whitelist), inlineCodeSpans(line))
    );
    const { text: guarded, restore } = protectSpans(line, protectedSpans);
    const pause = normalizePausePunctuation(guarded, lineNo);
    findings.push(...pause.findings);
    const quotes = normalizeQuotes(pause.line, quoteMode, quoteStack, lineNo);
    findings.push(...quotes.findings);
    quoteStack = quotes.quoteStack;
    const finalLine = restore(quotes.line);
    const commentAfter = htmlCommentSpans(line, commentOpen);
    commentOpen = commentAfter.open;
    if (!commentBefore.open && commentOpen) {
      commentStart = { line: lineNo, column: Math.max(1, line.lastIndexOf('<!--') + 1) };
    } else if (!commentOpen) {
      commentStart = null;
    }
    outputLines.push(finalLine + ending);
  }

  if (commentOpen) {
    findings.push({
      line: commentStart?.line || lines.length,
      column: commentStart?.column || 1,
      type: 'html-comment-unclosed',
      message: 'Unclosed HTML comment; the rest of the line is treated as prose.',
    });
  }

  return { output: outputLines.join(''), findings };
}

// Preserve each line's original newline so a single CRLF never rewrites the whole file.
function splitLinesKeepingEndings(input) {
  const lines = [];
  const endings = [];
  let cursor = 0;
  while (cursor < input.length) {
    const newlineIndex = input.indexOf('\n', cursor);
    if (newlineIndex === -1) {
      lines.push(input.slice(cursor));
      endings.push('');
      break;
    }
    const crlf = newlineIndex > cursor && input[newlineIndex - 1] === '\r';
    lines.push(input.slice(cursor, crlf ? newlineIndex - 1 : newlineIndex));
    endings.push(crlf ? '\r\n' : '\n');
    cursor = newlineIndex + 1;
  }
  return { lines, endings };
}

function parseOpeningFence(line) {
  const match = line.match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
  if (!match) return null;
  const marker = match[1];
  if (marker[0] === '`' && match[2].includes('`')) return null;
  return { marker: marker[0], minimumLength: marker.length };
}

function isClosingFence(line, fence) {
  const char = fence.marker === '`' ? '`' : '~';
  const match = line.match(new RegExp(`^ {0,3}(${char}{3,})[\\t ]*$`));
  return Boolean(match && match[1].length >= fence.minimumLength);
}

function htmlCommentSpans(line, openBefore) {
  const spans = [];
  let open = openBefore;
  let cursor = 0;
  while (cursor < line.length) {
    if (open) {
      const close = line.indexOf('-->', cursor);
      if (close === -1) {
        spans.push([cursor, line.length]);
        return { spans, open: true };
      }
      spans.push([cursor, close + 3]);
      cursor = close + 3;
      open = false;
      continue;
    }
    const start = line.indexOf('<!--', cursor);
    if (start === -1) break;
    cursor = start;
    open = true;
  }
  return { spans, open };
}

function inlineCodeSpans(line) {
  const spans = [];
  const re = /`[^`\n]*`/g;
  let m;
  while ((m = re.exec(line)) !== null) spans.push([m.index, m.index + m[0].length]);
  return spans;
}

function mergeSpans(spans) {
  const sorted = spans.filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
  const merged = [];
  for (const span of sorted) {
    const last = merged[merged.length - 1];
    if (last && span[0] <= last[1]) last[1] = Math.max(last[1], span[1]);
    else merged.push([span[0], span[1]]);
  }
  return merged;
}

// Protect comments, inline code, and approved literals with opaque tokens so punctuation passes cannot touch them.
function protectSpans(line, spans) {
  const kept = [];
  let out = '';
  let cursor = 0;
  for (const [start, end] of spans) {
    out += line.slice(cursor, start);
    out += `\uE000${kept.length}\uE001`;
    kept.push(line.slice(start, end));
    cursor = end;
  }
  out += line.slice(cursor);
  const restore = (text) => text.replace(/\uE000(\d+)\uE001/g, (_, idx) => kept[Number(idx)]);
  return { text: out, restore };
}

function normalizePausePunctuation(line, lineNo) {
  let current = line;
  let firstFindings = null;
  for (let pass = 0; pass < 8; pass += 1) {
    const result = normalizePausePass(current, lineNo);
    if (firstFindings === null) firstFindings = result.findings;
    if (result.line === current) break;
    current = result.line;
  }
  return { line: current, findings: firstFindings || [] };
}

function normalizePausePass(line, lineNo) {
  const findings = [];
  let output = line;
  const push = (type, message, at) => findings.push({ line: lineNo, column: at + 1, type, message });

  // Stuck dash + ellipsis collapses to an ellipsis.
  output = output.replace(/(?:—+|-{2,})[ \t]*(?:\.{3,}|…+)|(?:\.{3,}|…+)[ \t]*(?:—+|-{2,})/g, (token, offset) => {
    push('ellipsis', 'Stuck dash and ellipsis collapsed to an ellipsis.', offset);
    return '…';
  });

  // Ellipses: ... / . . . / …… / …+ all become a single typographic ellipsis.
  output = output.replace(/(?:\.[ \t]*){3,}|…+/g, (token, offset) => {
    if (token === '…') return token;
    push('ellipsis', 'Ellipsis normalized to a single … character.', offset);
    return '…';
  });

  // Numeric ranges use an en dash.
  output = output.replace(/(\d)[ \t]*(--+|—+)[ \t]*(\d)/g, (token, before, dash, after, offset) => {
    push(dash.startsWith('-') ? 'double-hyphen' : 'em-dash', 'Numeric range normalized to an en dash.', offset);
    return `${before}–${after}`;
  });

  // Malformed dashes (--, ---, consecutive or mixed em dashes) become one em dash.
  output = output.replace(/(?:-+—+[-—]*|—+[-—]*|-{2,})/g, (token, offset) => {
    if (token === '—') return token;
    push(token.startsWith('-') ? 'double-hyphen' : 'em-dash', 'Malformed dash normalized to an em dash.', offset);
    return '—';
  });

  // Spaces around em dashes are not used in US-style prose.
  output = output.replace(/[ \t]*—[ \t]*/g, (token, offset) => {
    if (token === '—') return token;
    push('em-dash', 'Removed spaces around an em dash.', offset);
    return '—';
  });

  // Remove spaces before punctuation.
  output = output.replace(/[ \t]+([,.;:!?…])/g, (token, punctuation, offset) => {
    push('spacing', 'Removed space before punctuation.', offset);
    return punctuation;
  });

  // Remove spaces just inside quotation marks.
  output = output.replace(/([“‘])[ \t]+/g, (token, quote, offset) => {
    push('spacing', 'Removed space after an opening quote.', offset);
    return quote;
  });
  output = output.replace(/[ \t]+([”’])/g, (token, quote, offset) => {
    push('spacing', 'Removed space before a closing quote.', offset);
    return quote;
  });

  // Ensure a space after clause punctuation when it directly precedes a word or quote.
  output = output.replace(/([,;:!?])(?=[A-Za-z“])/g, (token, punctuation, offset) => {
    push('spacing', 'Added missing space after punctuation.', offset);
    return `${punctuation} `;
  });

  // Collapse repeated horizontal spaces between words.
  output = output.replace(/(?<=\S)[ \t]{2,}(?=\S)/g, (token, offset) => {
    push('spacing', 'Collapsed repeated spaces.', offset);
    return ' ';
  });

  return { line: output, findings };
}

function normalizeQuotes(line, quoteMode, quoteStack, lineNo) {
  if (quoteMode === 'keep') return { line, findings: [], quoteStack };

  if (quoteMode === 'ascii') {
    const findings = [];
    let out = '';
    for (let i = 0; i < line.length; i += 1) {
      const ch = line[i];
      if (ch === '“' || ch === '”') {
        out += '"';
        findings.push({ line: lineNo, column: i + 1, type: 'quote-style', message: 'Converted curly quote to ASCII.' });
      } else if (ch === '‘' || ch === '’') {
        out += "'";
        findings.push({ line: lineNo, column: i + 1, type: 'quote-style', message: 'Converted curly quote or apostrophe to ASCII.' });
      } else {
        out += ch;
      }
    }
    return { line: out, findings, quoteStack: [] };
  }

  // curly mode: convert ASCII quote pairs and apostrophes to English curly quotes.
  const findings = [];
  const stack = Array.isArray(quoteStack) ? [...quoteStack] : [];
  const isWord = (ch) => /[A-Za-z0-9_]/.test(ch || '');
  let out = '';
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    let replacement = ch;
    if (ch === '“') {
      stack.push('double');
    } else if (ch === '”') {
      if (stack[stack.length - 1] === 'double') stack.pop();
    } else if (ch === '‘') {
      stack.push('single');
    } else if (ch === '’') {
      if (stack[stack.length - 1] === 'single') stack.pop();
    } else if (ch === '"') {
      if (stack[stack.length - 1] === 'double') {
        stack.pop();
        replacement = '”';
      } else {
        stack.push('double');
        replacement = '“';
      }
    } else if (ch === "'") {
      const prevWord = isWord(line[i - 1]);
      const nextWord = isWord(line[i + 1]);
      if (prevWord && nextWord) {
        replacement = '’';
      } else if (stack[stack.length - 1] === 'single') {
        stack.pop();
        replacement = '’';
      } else if (prevWord) {
        replacement = '’';
      } else {
        stack.push('single');
        replacement = '‘';
      }
    }
    if (replacement !== ch) {
      findings.push({ line: lineNo, column: i + 1, type: 'quote-style', message: 'Converted quote style to English curly quotes.' });
    }
    out += replacement;
  }
  return { line: out, findings, quoteStack: stack };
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
