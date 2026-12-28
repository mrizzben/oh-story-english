#!/usr/bin/env node
"use strict";

const assert = require("assert");
const fs = require("fs");
const os = require("os");
const path = require("path");
const { spawnSync } = require("child_process");

const repoRoot = path.resolve(__dirname, "..");
const normalizer = path.join(repoRoot, "skills/story-deslop/scripts/normalize-punctuation.js");
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "normalize-punctuation-"));

function run(args) {
  return spawnSync(process.execPath, [normalizer, ...args], { cwd: repoRoot, encoding: "utf8" });
}

try {
  const prose = path.join(tmpDir, "prose.md");
  const original = [
    "---",
    "title: fixture",
    "---",
    "# Title",
    "He said...the answer is that way——really.",
    "He stood in the doorway……did not move—and said nothing.",
    "10--20",
    "---",
    "```text",
    "fence ... and---must stay",
    "```",
    '"Quote……keeps style"',
    "",
  ].join("\r\n");
  fs.writeFileSync(prose, original, "utf8");

  const check = run(["--check", prose]);
  assert.strictEqual(check.status, 1, check.stderr);
  assert.match(check.stdout, /ellipsis/);
  assert.match(check.stdout, /em-dash/);
  assert.match(check.stdout, /double-hyphen/);
  assert.match(check.stdout, /markdown-divider/);
  assert.strictEqual(fs.readFileSync(prose, "utf8"), original, "--check must not write");

  const write = run([prose]);
  assert.strictEqual(write.status, 0, write.stderr);
  const normalized = fs.readFileSync(prose, "utf8");
  assert(normalized.includes("title: fixture\r\n---"), "front matter must remain intact");
  assert(normalized.includes("fence ... and---must stay"), "fenced text must remain intact");
  assert(normalized.includes("He said…the answer is that way—really."), "ellipsis unified to single …; double em dash collapsed");
  assert(normalized.includes("He stood in the doorway…did not move—and said nothing."), "double ellipsis collapsed; standard em dash preserved");
  assert(normalized.includes("10–20"), "numeric ranges must use an en dash");
  assert(normalized.includes('"Quote…keeps style"'), "default mode keeps quote style while normalizing ellipsis");
  assert(!normalized.split("\r\n").includes("---", 5), "body divider must be removed");
  assert(normalized.includes("\r\n"), "CRLF input must keep CRLF output");

  const second = run([prose]);
  assert.strictEqual(second.status, 0, second.stderr);
  assert.match(second.stdout, /Changed files: 0/);
  assert.strictEqual(fs.readFileSync(prose, "utf8"), normalized, "normalization must be idempotent");

  // Mixed line endings: a clean pass must not rewrite line endings.
  const mixedEol = path.join(tmpDir, "mixed-eol.md");
  const mixedOriginal = "He stood still.\r\nThe wind was high.\nThe rain stopped.\n";
  fs.writeFileSync(mixedEol, mixedOriginal, "utf8");
  assert.strictEqual(run(["--check", mixedEol]).status, 0);
  const mixedWrite = run([mixedEol]);
  assert.strictEqual(mixedWrite.status, 0, mixedWrite.stderr);
  assert.match(mixedWrite.stdout, /Changed files: 0/);
  assert.strictEqual(fs.readFileSync(mixedEol, "utf8"), mixedOriginal);

  const mixedDirty = path.join(tmpDir, "mixed-eol-dirty.md");
  fs.writeFileSync(mixedDirty, "He said...really.\r\nThe wind—and rain stopped.\n", "utf8");
  assert.strictEqual(run([mixedDirty]).status, 0);
  assert.strictEqual(fs.readFileSync(mixedDirty, "utf8"), "He said…really.\r\nThe wind—and rain stopped.\n");

  // HTML comments (including the deslop skip marker) must stay untouched.
  const marker = path.join(tmpDir, "marker.md");
  const markerOriginal = [
    "# Chapter 12 Rain",
    "<!-- deslop: skip -->",
    "He clenched his jaw, slowly standing.",
    "<!--",
    "Multiline comment with --- and ...",
    "-->",
    "Prose...continues. <!-- inline note -->",
    "",
  ].join("\n");
  fs.writeFileSync(marker, markerOriginal, "utf8");
  const markerCheck = run(["--check", marker]);
  assert.strictEqual(markerCheck.status, 1, markerCheck.stderr);
  assert.doesNotMatch(markerCheck.stdout, /double-hyphen/, "HTML comments must not report double-hyphen");
  assert.doesNotMatch(markerCheck.stdout, /markdown-divider/, "--- inside a comment is not a body divider");
  assert.strictEqual(run([marker]).status, 0);
  const markerNormalized = fs.readFileSync(marker, "utf8");
  assert(markerNormalized.includes("<!-- deslop: skip -->"), "skip marker must survive verbatim");
  assert(markerNormalized.includes("Multiline comment with --- and ..."), "multiline comment content must stay intact");
  assert(markerNormalized.includes("<!-- inline note -->"), "inline comment must stay intact");
  assert(markerNormalized.includes("Prose…continues."), "ellipsis outside comments is still normalized");

  // An unclosed comment is reported by name and does not hide the rest of the file.
  const unclosedComment = path.join(tmpDir, "unclosed-comment.md");
  fs.writeFileSync(unclosedComment, "# Chapter 13\n<!-- temporary note\nProse...continues.\n---\n", "utf8");
  const unclosedCheck = run(["--check", unclosedComment]);
  assert.strictEqual(unclosedCheck.status, 1, unclosedCheck.stdout + unclosedCheck.stderr);
  assert.match(unclosedCheck.stdout, /html-comment-unclosed/);
  assert.match(unclosedCheck.stdout, /ellipsis|markdown-divider/);
  assert.strictEqual(run([unclosedComment]).status, 0);
  const unclosedNormalized = fs.readFileSync(unclosedComment, "utf8");
  assert(unclosedNormalized.includes("<!-- temporary note"), "unclosed comment opener must not be corrupted");
  assert(unclosedNormalized.includes("Prose…continues."), "prose after an unclosed comment is still normalized");
  assert(!unclosedNormalized.includes("\n---\n"), "body divider after unclosed comment is still removed");

  // Mixed punctuation glues must converge to a fixed point in one pass.
  const merge = path.join(tmpDir, "merge.md");
  fs.writeFileSync(merge, "He . . . said\nWait -— stop\n", "utf8");
  assert.strictEqual(run([merge]).status, 0);
  assert.strictEqual(fs.readFileSync(merge, "utf8"), "He…said\nWait—stop\n");
  assert.strictEqual(run(["--check", merge]).status, 0);
  assert.match(run([merge]).stdout, /Changed files: 0/);

  // Standard typographic ellipsis and em dash stay; malformed dashes and ellipses unify.
  const quoted = path.join(tmpDir, "quoted.md");
  fs.writeFileSync(
    quoted,
    [
      "“You…you came,” he said. He stood in the doorway…did not move.",
      '"I...I am not sure" she said. `Wait...`',
      '"Wait--really?"',
      "“Leave—” he turned, “Don't—” \"Run--\" Narration--breaks.",
      "",
    ].join("\n"),
    "utf8"
  );
  const quotedCheck = run(["--check", quoted]);
  assert.strictEqual(quotedCheck.status, 1, quotedCheck.stderr);
  assert.doesNotMatch(quotedCheck.stdout, /quoted\.md:1:/, "already-normalized punctuation must not be reported");
  assert.strictEqual(run([quoted]).status, 0);
  assert.strictEqual(
    fs.readFileSync(quoted, "utf8"),
    [
      "“You…you came,” he said. He stood in the doorway…did not move.",
      '"I…I am not sure" she said. `Wait...`',
      '"Wait—really?"',
      "“Leave—” he turned, “Don't—” \"Run—\" Narration—breaks.",
      "",
    ].join("\n"),
    "standard punctuation kept; malformed dashes/ellipses normalized; inline code protected"
  );
  assert.strictEqual(run(["--check", quoted]).status, 0);

  // Fences: tilde and backtick fences protect content until a matching closing marker.
  const fences = path.join(tmpDir, "fences.md");
  fs.writeFileSync(
    fences,
    [
      "~~~markdown",
      "tilde fence ... must stay",
      "```",
      "different marker cannot close—still stays",
      "~~",
      "shorter tilde cannot close--still stays",
      "~~~",
      "outside tilde...must--normalize",
      "````markdown",
      "```javascript",
      "four backtick fence ... must stay",
      "```",
      "shorter backticks cannot close—still stays",
      "````",
      "outside backtick...must--normalize",
      "",
    ].join("\n"),
    "utf8"
  );
  assert.strictEqual(run([fences]).status, 0);
  const fenced = fs.readFileSync(fences, "utf8");
  assert(fenced.includes("tilde fence ... must stay"));
  assert(fenced.includes("different marker cannot close—still stays"));
  assert(fenced.includes("shorter tilde cannot close--still stays"));
  assert(fenced.includes("four backtick fence ... must stay"));
  assert(fenced.includes("shorter backticks cannot close—still stays"));
  assert(fenced.includes("outside tilde…must—normalize"));
  assert(fenced.includes("outside backtick…must—normalize"));

  // Quote modes: curly converts ASCII pairs and apostrophes; comments stay protected.
  const curly = path.join(tmpDir, "curly.md");
  fs.writeFileSync(curly, '"Hello" and \'nested\' don\'t \'inner\'\n', "utf8");
  assert.strictEqual(run(["--quote-mode=curly", curly]).status, 0);
  assert.strictEqual(fs.readFileSync(curly, "utf8"), "“Hello” and ‘nested’ don’t ‘inner’\n");

  const curlyMultiline = path.join(tmpDir, "curly-multiline.md");
  fs.writeFileSync(
    curlyMultiline,
    '<!-- "comment" -->\n<!--\n"multiline comment"\n-->\n"First line unclosed\nsecond line closes"\n',
    "utf8"
  );
  assert.strictEqual(run(["--quote-mode=curly", curlyMultiline]).status, 0);
  assert.strictEqual(
    fs.readFileSync(curlyMultiline, "utf8"),
    '<!-- "comment" -->\n<!--\n"multiline comment"\n-->\n“First line unclosed\nsecond line closes”\n'
  );
  assert.strictEqual(run(["--check", "--quote-mode=curly", curlyMultiline]).status, 0);

  const whitelistBook = path.join(tmpDir, "books", "Book A");
  fs.mkdirSync(path.join(whitelistBook, "manuscript"), { recursive: true });
  fs.writeFileSync(path.join(whitelistBook, ".deslop-whitelist"), '"KEEP_RAW"\n', "utf8");
  const wlFile = path.join(whitelistBook, "manuscript", "chapter-001.md");
  fs.writeFileSync(wlFile, 'System flashed "KEEP_RAW" then he said "Let\'s go".\n', "utf8");
  assert.strictEqual(run(["--quote-mode=curly", wlFile]).status, 0);
  assert.strictEqual(
    fs.readFileSync(wlFile, "utf8"),
    'System flashed "KEEP_RAW" then he said “Let’s go”.\n',
    "style-whitelist spans must stay untouched in quote-mode"
  );

  const ascii = path.join(tmpDir, "ascii.md");
  fs.writeFileSync(ascii, "<!-- “keep comment” -->\n“Hello” and ‘nested’ don’t\n", "utf8");
  assert.strictEqual(run(["--quote-mode=ascii", ascii]).status, 0);
  assert.strictEqual(
    fs.readFileSync(ascii, "utf8"),
    "<!-- “keep comment” -->\n\"Hello\" and 'nested' don't\n"
  );

  const missing = run([path.join(tmpDir, "missing.md")]);
  assert.strictEqual(missing.status, 2);
  assert.match(missing.stderr, /unable to read/);

  // Short mode auto-detection (setting.md + draft.md under short-stories/).
  const shortBook = path.join(tmpDir, "short-stories", "Short Book");
  fs.mkdirSync(shortBook, { recursive: true });
  fs.writeFileSync(path.join(shortBook, "setting.md"), "# Setting\n", "utf8");
  const shortClean = path.join(shortBook, "draft.md");
  const shortCleanText = "He pushed the door open—the room was empty.\n“Wait—” she called.\nTen meters away, someone moved.\n";
  fs.writeFileSync(shortClean, shortCleanText, "utf8");
  const shortAutoCheck = run(["--check", shortClean]);
  assert.strictEqual(shortAutoCheck.status, 0, "auto short mode keeps standard punctuation: " + shortAutoCheck.stdout);
  assert.match(run([shortClean]).stdout, /Changed files: 0/);

  const shortDirty = path.join(tmpDir, "short-grid.md");
  fs.writeFileSync(
    shortDirty,
    [
      "He said...the truth is right here——no one argued.",
      "The door opened—he stood outside—she stepped back--the light died.",
      "10--20 minutes later.",
      '"Back in 10--20 days," she added.',
      "---",
      '"Don\'t go—" he caught her arm.',
      "",
    ].join("\n"),
    "utf8"
  );
  const shortDirtyCheck = run(["--mode=short", "--check", shortDirty]);
  assert.strictEqual(shortDirtyCheck.status, 1, shortDirtyCheck.stderr);
  assert.match(shortDirtyCheck.stdout, /ellipsis/);
  assert.match(shortDirtyCheck.stdout, /em-dash/);
  assert.match(shortDirtyCheck.stdout, /double-hyphen/);
  assert.match(shortDirtyCheck.stdout, /markdown-divider/);
  assert.strictEqual(run(["--mode=short", shortDirty]).status, 0);
  assert.strictEqual(
    fs.readFileSync(shortDirty, "utf8"),
    [
      "He said…the truth is right here—no one argued.",
      "The door opened—he stood outside—she stepped back—the light died.",
      "10–20 minutes later.",
      '"Back in 10–20 days," she added.',
      '"Don\'t go—" he caught her arm.',
      "",
    ].join("\n")
  );
  assert.strictEqual(run(["--mode=short", "--check", shortDirty]).status, 0);
  assert.match(run(["--mode=short", shortDirty]).stdout, /Changed files: 0/);
  assert.strictEqual(run(["--mode=invalid", shortDirty]).status, 2);

  console.log("OK: punctuation normalizer check/write, ellipses, em/en dashes, spacing, comments, fences, CRLF, quote modes, short mode, and errors");
} finally {
  fs.rmSync(tmpDir, { recursive: true, force: true });
}
