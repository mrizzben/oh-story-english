#!/usr/bin/env node
"use strict";

// Read-only check of a publishing-preparation document against its platform reference.
//
// Platform rules come from each reference file's frontmatter (one JSON line per work type),
// so adding a platform means adding a reference, not editing this script.
// FAIL: the file breaks the format contract or names an option the platform does not offer.
// WARN: a confirmed value the platform may reject; the author decides.

const fs = require("node:fs");
const path = require("node:path");

const REFERENCES = path.resolve(__dirname, "../references");
const FORMAT_VERSION = "1";
const TITLE_PREFIX = "Book Title:";
const HEADER_KEYS = ["Format version", "Target platform", "Work type", "Verified"];
const TAIL = ["Synopsis", "Needs Author Confirmation", "Needs Platform Verification", "Sources"];
const COVER_FIELDS = ["Mode", "Status", "Prompt", "Image"];
const COVER_MODES = new Set(["Generate directly", "Prompt only", "On hold"]);
const BLANK = "(none)";
const PLACEHOLDER = new RegExp(
  "\\b(?:TBD|TODO|placeholder)\\b" +
    "|\\bto be (?:confirmed|decided|determined)\\b" +
    "|\\b(?:pending|awaiting)\\s+(?:confirmation|verification|decision|review)\\b" +
    "|^\\s*(?:pending|draft|proposed|suggested|suggestion|tbd|todo|placeholder)\\b" +
    "|(?:^|[\\s(\\[<;])(?:draft|proposed|suggested|suggestion)\\s*(?:[)\\]>]|$)" +
    "|(?:^|[\\s(\\[<;])suggest(?:ed|ion)?\\s*[:\\-]",
  "i"
);

function splitLines(text) {
  if (!text) return [];
  const normalized = text.replace(/\r\n?/g, "\n");
  return (normalized.endsWith("\n") ? normalized.slice(0, -1) : normalized).split("\n");
}

function readUtf8(filePath) {
  return fs.readFileSync(filePath, "utf8").replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
}

function frontmatter(filePath) {
  const text = readUtf8(filePath);
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) return {};
  const meta = {};
  for (const line of splitLines(match[1])) {
    const idx = line.indexOf(": ");
    if (idx >= 0) {
      meta[line.slice(0, idx).trim()] = line.slice(idx + 2).trim();
    }
  }
  return meta;
}

function loadSpec(platform, workType) {
  if (workType !== "long" && workType !== "short") {
    throw new Error(`Unsupported work type "${workType}". Use "long" or "short".`);
  }
  const entries = fs
    .readdirSync(REFERENCES)
    .filter((name) => name.endsWith(".md"))
    .sort();
  for (const name of entries) {
    const meta = frontmatter(path.join(REFERENCES, name));
    if (meta.platform !== platform) continue;
    const key = Object.prototype.hasOwnProperty.call(meta, workType) ? workType : "spec";
    if (Object.prototype.hasOwnProperty.call(meta, key)) {
      return JSON.parse(meta[key]);
    }
  }
  throw new Error(`No publishing reference for platform "${platform}" and work type "${workType}".`);
}

function loadOptions(name) {
  const text = readUtf8(path.join(REFERENCES, name));
  const blocks = text.split(/^## /m).slice(1);
  const options = new Map();
  for (const block of blocks) {
    const nl = block.indexOf("\n");
    const field = (nl >= 0 ? block.slice(0, nl) : block).trim();
    const body = nl >= 0 ? block.slice(nl + 1) : "";
    const values = body.match(/^Candidates:\s*(.+?)\s*$/m);
    if (values) {
      const limit = body.match(/^Rule:.*?(\d+)/m);
      const list = values[1]
        .split(",")
        .map((item) => item.trim())
        .filter((item) => item !== "");
      options.set(field, [new Set(list), limit ? parseInt(limit[1], 10) : null]);
    }
  }
  if (!options.size) {
    throw new Error(`${name} has no readable candidate values.`);
  }
  return options;
}

function unfenced(lines, start = 0, end = lines.length) {
  const kept = [];
  let fence = null;
  for (let index = start; index < end; index++) {
    const marker = lines[index].match(/^ {0,3}(`{3,}|~{3,})(.*)$/);
    if (fence) {
      if (
        marker &&
        marker[1][0] === fence[0] &&
        marker[1].length >= fence.length &&
        !marker[2].trim()
      ) {
        fence = null;
      }
    } else if (marker) {
      // Only enter a fenced code block when a matching closing fence exists later and the
      // opening info string is valid (prevents decorative tilde dividers from swallowing
      // subsequent "## " headings).
      const ch = marker[1][0];
      const len = marker[1].length;
      const info = marker[2].trim();
      const validInfo = ch === "`" ? !info.includes("`") : /^[A-Za-z0-9_+-]*$/.test(info);
      let hasClosing = false;
      if (validInfo) {
        for (let j = index + 1; j < end; j++) {
          const close = lines[j].match(/^ {0,3}(`{3,}|~{3,})[ \t]*$/);
          if (close && close[1][0] === ch && close[1].length >= len) {
            hasClosing = true;
            break;
          }
        }
      }
      if (hasClosing) {
        fence = marker[1];
      } else {
        kept.push([index, lines[index]]);
      }
    } else {
      kept.push([index, lines[index]]);
    }
  }
  return kept;
}

function blockLines(lines, headings, position) {
  const start = headings[position][0] + 1;
  const end = position + 1 < headings.length ? headings[position + 1][0] : lines.length;
  return unfenced(lines, start, end)
    .map(([, line]) => line)
    .filter((line) => line.trim() !== "");
}

function parseFields(lines, where, errors) {
  const fields = new Map();
  for (const line of lines) {
    const match = line.match(/^- ([^:]+):(.*)$/);
    if (!match) {
      errors.push(`${where} fields must each be one line in the form "- Field: value": ${line.trim()}`);
      continue;
    }
    const name = match[1].trim();
    const value = match[2].trim();
    if (fields.has(name)) {
      errors.push(`${where} field ${name} appears more than once.`);
    }
    if (
      !(where === "Cover" && (name === "Prompt" || name === "Image" || name === "Status")) &&
      /[^\s,;:]+\s*:\s/.test(value)
    ) {
      errors.push(`${where} field ${name} mixes in another field; split it onto its own line.`);
    }
    fields.set(name, value);
  }
  return fields;
}

function checkValue(where, name, value, errors) {
  if (value && value !== BLANK && PLACEHOLDER.test(value)) {
    errors.push(
      `${where} field ${name} contains a suggestion or placeholder; leave it blank if undecided, or write "${BLANK}" if the author decided not to fill it.`
    );
  }
}

function valuesOf(value) {
  if (value === "" || value === BLANK) return [];
  return value
    .split(",")
    .map((item) => item.trim())
    .filter((item) => item !== "");
}

function arrayEqual(a, b) {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

function titleWarnings(title, rule) {
  if (!rule) return [];
  const warnings = [];
  if (title !== title.trim()) {
    warnings.push("Title has leading or trailing spaces; platforms usually trim them.");
  }
  const length = [...title].length;
  if (rule.min && length < rule.min) {
    warnings.push(`Title is ${length} characters; platform minimum is ${rule.min}.`);
  }
  if (rule.max && length > rule.max) {
    warnings.push(`Title is ${length} characters; platform limit is ${rule.max}.`);
  }
  if (rule.warn_emoji && /(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}\uFE0F)/u.test(title)) {
    warnings.push("Title contains emoji; some storefronts reject or strip emoji in titles.");
  }
  return warnings;
}

function check(text) {
  const lines = splitLines(String(text).replace(/^\uFEFF/, ""));
  const headings = [];
  for (const [index, line] of unfenced(lines)) {
    const match = line.match(/^(#{1,6})\s+(.*?)\s*$/);
    if (match) {
      headings.push([index, match[1].length, match[2]]);
    }
  }
  const errors = [];
  const warnings = [];

  if (!headings.length || headings[0][1] !== 1 || !headings[0][2].startsWith(TITLE_PREFIX)) {
    return [['The first heading must be "# Book Title: <title>", with only metadata lines before it.'], []];
  }
  const titleLine = headings[0][0];
  const headerLines = lines.slice(0, titleLine).filter((line) => line.trim() !== "");
  const headerMatches = headerLines.map((line) => line.match(/^> ([^:]+):(.*)$/));
  if (
    headerMatches.some((m) => !m) ||
    !arrayEqual(
      headerMatches.map((m) => m[1].trim()),
      HEADER_KEYS
    )
  ) {
    return [[`Metadata lines must each start with "> Field: value", in order: ${HEADER_KEYS.join(", ")}.`], []];
  }
  const meta = {};
  for (const m of headerMatches) {
    meta[m[1].trim()] = m[2].trim();
  }
  if (meta["Format version"] !== FORMAT_VERSION) {
    return [[`Format version must be ${FORMAT_VERSION}.`], []];
  }
  let spec;
  try {
    spec = loadSpec(meta["Target platform"], meta["Work type"]);
  } catch (err) {
    return [[String(err.message || err)], []];
  }

  const colonIdx = headings[0][2].indexOf(":");
  const title = (colonIdx >= 0 ? headings[0][2].slice(colonIdx + 1) : "").trim();
  checkValue("Title", "Book Title", title, errors);
  if (title && title !== BLANK && !errors.length) {
    warnings.push(...titleWarnings(title, spec.title));
  }

  const hasSynopsis = spec.synopsis !== undefined ? spec.synopsis : true;
  const tagSectionEntries = Object.entries(spec.tag_sections);
  const sections = [
    "Cover",
    ...tagSectionEntries.map(([name]) => name),
    ...(hasSynopsis ? TAIL : TAIL.slice(1)),
  ];
  const actualSubheadings = headings.slice(1);
  const sectionsMatch =
    actualSubheadings.length === sections.length &&
    actualSubheadings.every(([, level, name], i) => level === 2 && name === sections[i]);
  if (!sectionsMatch) {
    errors.push(`Sections must be, in order: ${sections.join(" -> ")}, each as a level-2 heading.`);
    return [errors, warnings];
  }

  const basics = parseFields(blockLines(lines, headings, 0), "Basics", errors);
  if (!arrayEqual([...basics.keys()], spec.basics)) {
    errors.push(`Basics fields must be, in order: ${spec.basics.join(", ")}.`);
  }
  for (const [name, value] of basics.entries()) {
    checkValue("Basics", name, value, errors);
    const choices = spec.choices && spec.choices[name];
    if (choices && value !== "" && value !== BLANK && !choices.includes(value)) {
      errors.push(`${name} must be one of: ${choices.join(", ")}; got ${value}.`);
    }
    const limit = spec.max_length && spec.max_length[name];
    const valueLen = [...value].length;
    if (limit && value !== BLANK && valueLen > limit) {
      warnings.push(`${name} is ${valueLen} characters; platform limit is ${limit}.`);
    }
  }

  const cover = parseFields(blockLines(lines, headings, 1), "Cover", errors);
  if (!arrayEqual([...cover.keys()], COVER_FIELDS)) {
    errors.push(`Cover fields must be, in order: ${COVER_FIELDS.join(", ")}.`);
  }
  const coverMode = cover.get("Mode");
  if (coverMode && !COVER_MODES.has(coverMode)) {
    errors.push(`Cover Mode must be one of: ${[...COVER_MODES].sort().join(", ")}; leave it blank if not chosen.`);
  }
  for (const fieldName of ["Status", "Prompt", "Image"]) {
    if (cover.has(fieldName)) {
      checkValue("Cover", fieldName, cover.get(fieldName), errors);
    }
  }

  tagSectionEntries.forEach(([section, rule], offset) => {
    const position = offset + 2;
    const fields = parseFields(blockLines(lines, headings, position), section, errors);
    if (rule.open) {
      if (!arrayEqual([...fields.keys()], rule.fields)) {
        errors.push(`${section} fields must be, in order: ${rule.fields.join(", ")}.`);
      }
      let total = 0;
      for (const [name, value] of fields.entries()) {
        checkValue(section, name, value, errors);
        if (!rule.fields.includes(name)) continue;
        const chosen = valuesOf(value);
        total += chosen.length;
        if (chosen.length !== new Set(chosen).size) {
          errors.push(`${section} field ${name} has duplicate values.`);
        }
        const limit = typeof rule.max_length === "number" ? rule.max_length : rule.max_length && rule.max_length[name];
        if (limit && value !== BLANK && [...value].length > limit) {
          warnings.push(`${section} field ${name} is ${[...value].length} characters; platform limit is ${limit}.`);
        }
      }
      if (rule.total && total > rule.total) {
        errors.push(`${section} has ${total} values; at most ${rule.total}.`);
      }
      return;
    }
    const byVal = rule.by ? basics.get(rule.by) || "" : "";
    const file = rule.files["*"] || rule.files[byVal] || null;
    let options;
    if (file === null) {
      const firstFile = Object.values(rule.files)[0];
      options = loadOptions(firstFile);
      if ([...fields.values()].some((value) => valuesOf(value).length > 0)) {
        errors.push(`Choose ${rule.by} (${Object.keys(rule.files).join(" or ")}) before filling ${section}.`);
      }
    } else {
      options = loadOptions(file);
    }
    const expected = rule.fields || [...options.keys()];
    if (!arrayEqual([...fields.keys()], expected)) {
      errors.push(`${section} fields must be, in order: ${expected.join(", ")}.`);
    }
    let total = 0;
    for (const [name, value] of fields.entries()) {
      checkValue(section, name, value, errors);
      const chosen = valuesOf(value);
      total += chosen.length;
      if (!options.has(name)) continue;
      const [candidates, limit] = options.get(name);
      if (chosen.length !== new Set(chosen).size) {
        errors.push(`${section} field ${name} has duplicate values.`);
      }
      if (limit && chosen.length > limit) {
        errors.push(`${section} field ${name} has ${chosen.length} values; at most ${limit}.`);
      }
      for (const item of chosen) {
        if (!candidates.has(item)) {
          errors.push(`${section} field ${name} value is not a candidate: ${item}.`);
        }
      }
    }
    if (rule.total && total > rule.total) {
      errors.push(`${section} has ${total} values; at most ${rule.total}.`);
    }
  });

  const synopsis = hasSynopsis
    ? blockLines(lines, headings, tagSectionEntries.length + 2).join("\n").trim()
    : BLANK;
  if (synopsis !== "" && synopsis !== BLANK) {
    checkValue("Synopsis", "text", synopsis, errors);
    const minLimit = spec.min_length && spec.min_length.Synopsis;
    const limit = spec.max_length && spec.max_length.Synopsis;
    const synLen = [...synopsis].length;
    if (minLimit && synLen < minLimit) {
      warnings.push(`Synopsis is ${synLen} characters; platform minimum is ${minLimit}.`);
    }
    if (limit && synLen > limit) {
      warnings.push(`Synopsis is ${synLen} characters; platform limit is ${limit}.`);
    }
  }
  // Blank fields are allowed: this is a preparation document, not submission readiness.
  return [errors, warnings];
}

function main(argv = process.argv.slice(2)) {
  if (argv.length !== 1 || argv[0] === "-h" || argv[0] === "--help") {
    const out = argv.includes("-h") || argv.includes("--help") ? process.stdout : process.stderr;
    out.write("usage: check-publish-format.js <file>\n");
    return argv.includes("-h") || argv.includes("--help") ? 0 : 2;
  }
  let errors;
  let warnings;
  try {
    [errors, warnings] = check(readUtf8(argv[0]));
  } catch (err) {
    errors = [String(err.message || err)];
    warnings = [];
  }
  for (const warning of warnings) {
    process.stdout.write(`WARN: ${warning}\n`);
  }
  for (const error of errors) {
    process.stderr.write(`FAIL: ${error}\n`);
  }
  if (!errors.length) {
    process.stdout.write("PASS: publishing preparation document matches the platform format and options\n");
  }
  return errors.length ? 1 : 0;
}

if (require.main === module) {
  process.exit(main());
}

module.exports = {
  BLANK,
  COVER_FIELDS,
  COVER_MODES,
  FORMAT_VERSION,
  HEADER_KEYS,
  REFERENCES,
  TAIL,
  TITLE_PREFIX,
  check,
  loadOptions,
  loadSpec,
  main,
};
