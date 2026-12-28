#!/usr/bin/env node
// test-outline-copy.mjs — native node:test regression suite for check-outline-copy.js.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(REPO_ROOT, "skills/story-long-write/scripts/check-outline-copy.js");

const COPIED = "he gripped the old knife in the rain and did not move all night"; // 14 words
const OATH = "I swear by heaven and earth"; // 6 words
const VOW = "death without regret"; // 3 words
const PANEL = "heaven rank vocal master director level army soul soundtrack power"; // 10 words

let tmpDir;
let seq = 0;

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "test-outline-copy-"));
});

after(() => {
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeFile(relPath, content) {
  const full = path.join(tmpDir, `${seq++}-${relPath}`);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, content, "utf8");
  return full;
}

function runDetector(args, nodeArgs = []) {
  const res = spawnSync(process.execPath, [...nodeArgs, SCRIPT, ...args], {
    encoding: "utf8",
  });
  return {
    status: res.status,
    output: `${res.stdout || ""}${res.stderr || ""}`,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
  };
}

describe("check-outline-copy.js", () => {
  test("1. anchor-tail: flags unauthorized overlap before anchor", () => {
    const o = writeFile(
      "o1.md",
      `#### Beat sheet\n- Beat 1: ${COPIED}, ${OATH}.\n- Verbatim lines:\n  Beat 1: ${OATH}\n`
    );
    const p = writeFile("p1.md", `${COPIED}, ${OATH}.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
    assert.ok(r.output.includes("1 registered verbatim span(s), 6 word(s)"), r.output);
  });

  test("2. anchor-head: flags unauthorized overlap after anchor", () => {
    const o = writeFile(
      "o2.md",
      `#### Beat sheet\n- Beat 1: ${OATH}, ${COPIED}.\n- Verbatim lines:\n  Point 1: ${OATH}\n`
    );
    const p = writeFile("p2.md", `${OATH}, ${COPIED}.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
    assert.ok(r.output.includes("6 word(s)"), r.output);
  });

  test("3. multi-anchor: deducts multiple anchors while reporting middle overlap", () => {
    const o = writeFile(
      "o3.md",
      `#### Beat sheet\n- Beat 1: ${OATH}, ${COPIED}, ${VOW}.\n- Verbatim lines:\n  Beat 1: ${OATH}\n  Beat 1: ${VOW}\n`
    );
    const p = writeFile("p3.md", `${OATH}, ${COPIED}, ${VOW}.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
    assert.ok(r.output.includes("1 registered verbatim span(s), 9 word(s)"), r.output);
  });

  test("4. pure-anchor: exempts exact registered anchor", () => {
    const o = writeFile(
      "o4.md",
      `#### Beat sheet\n- Beat 1: the panel flashes and the reward is confirmed.\n- Verbatim lines:\n  Beat 1: ${PANEL}\n`
    );
    const p = writeFile("p4.md", `A line of text lights up.\n${PANEL}\nHe wipes it away.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 0, r.output);
    assert.ok(r.output.includes("no unauthorized copying"), r.output);
    assert.ok(r.output.includes("1 registered verbatim span(s), 10 word(s)"), r.output);
  });

  test("5. short-story autodiscover: finds section-outline.md beside draft.md", () => {
    const base = writeFile("short-stories/Story/section-outline.md", `## Section 1\n- Beat 1: ${COPIED}.\n`);
    const p = path.join(path.dirname(base), "draft.md");
    fs.writeFileSync(p, `${COPIED}.\n`, "utf8");
    const r = runDetector([p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
  });

  test("6. long-form autodiscover: finds outline/chapter-001.md for manuscript/chapter-001-rain.md", () => {
    const base = writeFile("novels/Book/outline/chapter-001.md", `## Chapter 1\n- Beat 1: ${COPIED}.\n`);
    const p = path.join(path.dirname(path.dirname(base)), "manuscript", "chapter-001-rain.md");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, `# Chapter 1: Rain\n\n${COPIED}.\n`, "utf8");
    const r = runDetector([p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
  });

  test("7. legacy no-anchor-field: works without anchor field", () => {
    const o = writeFile("o7.md", `#### Beat sheet\n- Beat 1: ${COPIED}, ${OATH}.\n`);
    const p = writeFile("p7.md", `${COPIED}, ${OATH}.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes("20 words"), r.output);
    assert.ok(!r.output.includes("registered verbatim"), r.output);
  });

  test("8. anchor-field-none: ignores literal 'none'", () => {
    const o = writeFile(
      "o8.md",
      `#### Beat sheet\n- Beat 1: ${COPIED}.\n- Verbatim lines: none\n- Ending setup: protagonist leaves.\n`
    );
    const p = writeFile("p8.md", `${COPIED}.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
    assert.ok(!r.output.includes("registered verbatim"), r.output);
  });

  test("9. clean: silent exit 0 when no overlap", () => {
    const o = writeFile("o9.md", "#### Beat sheet\n- Beat 1: A stranger waits at the dock with a sealed letter.\n");
    const p = writeFile("p9.md", "Rain drummed on the tin roof while Mara counted every knock.\n");
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 0, r.output);
    assert.equal(r.output.trim(), "");
  });

  test("10. missing outline: skips cleanly when auto-discovery finds no outline", () => {
    const p = writeFile("novels/Book/manuscript/chapter-001.md", "A short chapter with enough words to compare safely.\n");
    const r = runDetector([p]);
    assert.equal(r.status, 0, r.output);
    assert.ok(r.output.includes("skipped"), r.output);
    assert.ok(r.output.includes("chapter outline"), r.output);
  });

  test("11. multi-prose batch checks each chapter independently", () => {
    const book = writeFile("novels/Book/outline/chapter-001.md", `## Chapter 1\n- Beat 1: ${COPIED}.\n`);
    const root = path.dirname(path.dirname(book));
    fs.writeFileSync(path.join(path.dirname(book), "chapter-002.md"), "## Chapter 2\n- Beat 1: A quiet conversation in the kitchen.\n", "utf8");
    const p1 = path.join(root, "manuscript", "chapter-001.md");
    const p2 = path.join(root, "manuscript", "chapter-002.md");
    fs.mkdirSync(path.dirname(p1), { recursive: true });
    fs.writeFileSync(p1, `${COPIED}.\n`, "utf8");
    fs.writeFileSync(p2, "The coffee went cold before either of them spoke again.\n", "utf8");
    const r = runDetector([p1, p2]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes("chapter-001.md"), r.output);
    assert.ok(!r.output.includes("chapter-002.md"), r.output);
  });

  test("12. CLI error handling: bad options and missing files", () => {
    assert.equal(runDetector(["--bogus"]).status, 2);
    assert.equal(runDetector(["--outline"]).status, 2);
    assert.equal(runDetector(["--outline", "--json"]).status, 2);
    assert.equal(runDetector([]).status, 2);
    const missing = path.join(tmpDir, "does-not-exist.md");
    const r = runDetector([missing]);
    assert.equal(r.status, 2);
    assert.ok(r.output.includes("cannot read prose"), r.output);
  });

  test("13. post-write completion sections are excluded without hiding real copy", () => {
    const o = writeFile(
      "o13.md",
      `#### Beat sheet\n- Beat 1: ${COPIED}.\n\n## Actual completion\n- Completed: ${COPIED}.\n- Notes: ${COPIED}.\n`
    );
    const p = writeFile("p13.md", `${COPIED}.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words`), r.output);
    assert.equal((r.output.match(/· 14 words/g) || []).length, 1, r.output);
  });

  test("14. range outline autodiscover: slices chapter from chapter-001-010.md", () => {
    const base = writeFile(
      "novels/Book/outline/chapter-001-010.md",
      `## Chapter 1\n- Beat 1: ${COPIED}.\n## Chapter 2\n- Beat 1: A market chase in the rain.\n`
    );
    const p = path.join(path.dirname(path.dirname(base)), "manuscript", "chapter-001.md");
    fs.mkdirSync(path.dirname(p), { recursive: true });
    fs.writeFileSync(p, `${COPIED}.\n`, "utf8");
    const r = runDetector([p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words`), r.output);
  });

  test("15. opening hook quotes are exempt without exempting unquoted narrative", () => {
    const quoted = "We leave before dawn";
    const o = writeFile(
      "o15.md",
      `#### Beat sheet\n- Beat 1: "${quoted}" ${COPIED}.\n- Opening hook: "${quoted}"\n- Ending hook: "${VOW}"\n`
    );
    const p = writeFile("p15.md", `"${quoted}" ${COPIED}. Then she ran.\n`);
    const r = runDetector(["--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
    assert.ok(r.output.includes("4 word(s)"), r.output);
  });

  test("16. --json outputs structured word-based results", () => {
    const o = writeFile("o16.md", `## Chapter 1\n- Beat 1: ${COPIED}.\n`);
    const p = writeFile("p16.md", `# Chapter 1\n${COPIED}.\n`);
    const r = runDetector(["--json", "--outline", o, p]);
    assert.equal(r.status, 1, r.output);
    const data = JSON.parse(r.stdout);
    assert.equal(data.ok, false);
    assert.equal(data.status, 1);
    assert.equal(data.files[0].copied_words, 14);
    assert.equal(data.files[0].word_count, 14);
    assert.equal(typeof data.files[0].copy_rate, "number");
    assert.ok(!("han_chars" in data.files[0]));
  });

  test("17. short outline table Section ending exempts quoted dialogue but flags unquoted narration", () => {
    const base = writeFile(
      "short-stories/Tale/section-outline.md",
      `| Beat | Section ending |\n|---|---|\n| 1 | "Stay here until I return" ${COPIED} |\n`
    );
    const p = path.join(path.dirname(base), "draft.md");
    fs.writeFileSync(p, `"Stay here until I return" ${COPIED}. Then he left.\n`, "utf8");
    const r = runDetector([p]);
    assert.equal(r.status, 1, r.output);
    assert.ok(r.output.includes(`14 words "${COPIED}"`), r.output);
    assert.ok(r.output.includes("5 word(s)"), r.output);
  });

  test("18. short outline legacy Ending hook column is still recognized", () => {
    const quoted = "We meet at midnight by the old harbor gate tonight";
    const base = writeFile(
      "short-stories/Tale2/section-outline.md",
      `| Beat | Ending hook |\n|---|---|\n| 1 | "${quoted}" |\n`
    );
    const p = path.join(path.dirname(base), "draft.md");
    fs.writeFileSync(p, `"${quoted}" she wrote, then tore the page and walked away.\n`, "utf8");
    const r = runDetector([p]);
    assert.equal(r.status, 0, r.output);
    assert.ok(r.output.includes("1 registered verbatim span(s), 10 word(s)"), r.output);
  });

  test("19. directory input reports readable error", () => {
    const dir = path.join(tmpDir, "dir-as-prose");
    fs.mkdirSync(dir, { recursive: true });
    const r = runDetector([dir]);
    assert.equal(r.status, 2);
    assert.ok(r.output.includes("not a regular file"), r.output);
  });

  test("20. explicit outline cannot be repeated", () => {
    const o = writeFile("o20.md", "## Chapter 1\n- Beat 1: something happens.\n");
    const p = writeFile("p20.md", "Something happens in the square at noon.\n");
    const r = runDetector(["--outline", o, "--outline", o, p]);
    assert.equal(r.status, 2);
    assert.ok(r.output.includes("cannot be repeated"), r.output);
  });
});
