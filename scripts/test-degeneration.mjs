#!/usr/bin/env node
// test-degeneration.mjs — native node:test regression suite for check-degeneration.js.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(REPO_ROOT, "skills/story-deslop/scripts/check-degeneration.js");

let tmpDir;

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "test-degeneration-"));
});

after(() => {
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeFixture(name, lines) {
  const file = path.join(tmpDir, name);
  const content = Array.isArray(lines) ? `${lines.join("\n")}\n` : lines;
  fs.writeFileSync(file, content, "utf8");
  return file;
}

function runDetector(args) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return {
    status: res.status,
    stdout: res.stdout || "",
    stderr: res.stderr || "",
    json() {
      return JSON.parse(this.stdout);
    },
  };
}

describe("check-degeneration.js", () => {
  test("detects verbatim-repeat, placeholder-leak, and truncated positive cases", () => {
    const pos = writeFixture("degen-positive.md", [
      "He clenched his fists and stood up slowly, anger burning in his eyes.",
      "He clenched his fists and stood up slowly, anger burning in his eyes.",
      "She watched the rain fall all night, feeling empty inside.",
      "A moment passed.",
      "She watched the rain fall all night, feeling empty inside.",
      "Another moment passed.",
      "She watched the rain fall all night, feeling empty inside.",
      "As an AI language model, I cannot continue generating this scene.",
      "(rest omitted)",
      "He turned toward the door, his hand still",
    ]);
    const res = runDetector(["--json", pos]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    const report = res.json();
    const counts = report.findings.reduce((m, f) => ((m[f.type] = (m[f.type] || 0) + 1), m), {});
    assert.deepEqual(counts, {
      "verbatim-repeat": 2,
      "placeholder-leak": 2,
      truncated: 1,
    });
  });

  test("stays clean on legit repetition, dialogue parallelism, and quoted sci-fi lines", () => {
    const neg = writeFixture("degen-negative.md", [
      "He stood at the window, watching the message, still.",
      "“Sorry.”",
      "“Sorry.”",
      "“Sorry.”",
      "“I will wait for you. I will wait for you.”",
      "The wind was strong enough to sting his eyes.",
      "As a person shaped by the internet age, he was used to loneliness.",
      "“As an AI, I will stay with you.”",
      "In that moment, he understood something like relief.",
    ]);
    const res = runDetector([neg]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
  });

  test("detects AI self-reference without refusal phrasing", () => {
    const file = writeFixture("ai-selfref.md", [
      "As an AI language model, I need to warn you.",
      "As an AI assistant, this content involves sensitive topics.",
      "As an AI model, this scene needs an adjustment.",
      "As an AI, I would approach this obstacle differently.",
      "He turned off the lamp.",
    ]);
    const res = runDetector(["--json", file]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    const leaks = res.json().findings.filter((f) => f.type === "placeholder-leak");
    assert.equal(leaks.length, 4, JSON.stringify(leaks));
    assert.ok(leaks.every((f) => f.message.includes("AI self-reference")), JSON.stringify(leaks.map((f) => f.message)));
  });

  test("exempts soft refusal only inside paired quotes, not outside, unclosed, or apostrophes", () => {
    const file = writeFixture("quote-scope.md", [
      "“Task complete.” As an AI, I cannot continue writing.",
      "As an AI, I cannot continue writing. “Don't be afraid.”",
      "“One.” “Two.” I cannot continue writing.",
      "“As an AI, I cannot continue writing.”",
      "He said, “As an AI, I cannot continue writing.”",
      "“Task complete. As an AI, I cannot continue writing.",
      "“I cannot continue writing this scene.”",
      "don't As an AI, I cannot continue writing, John's!",
      "don’t As an AI, I cannot continue writing, John’s!",
      "‘don’t As an AI, I cannot continue writing, John’s!",
      "He said, 'As an AI, I cannot continue writing.' Then he shut the door.",
      "He said, ‘As an AI, I cannot continue writing.’ Then he shut the door.",
      "'Read O'Connor's letter; I cannot continue writing.' She closed the notebook.",
      "‘Read O’Connor’s letter; I cannot continue writing.’ She closed the notebook.",
      "'I can't write. As an AI, I cannot continue writing.' She put down the pen.",
      "‘I can’t write. As an AI, I cannot continue writing.’ She put down the pen.",
      "'As an AI, I cannot continue writing. O'Connor stayed silent.",
      "‘I cannot continue writing.’ O’Connor closed the notebook.",
    ]);
    const res = runDetector(["--json", file]);
    assert.equal(res.status, 1, res.stdout + res.stderr);
    const leaks = res.json().findings.filter((f) => f.type === "placeholder-leak");
    const expected = new Map([
      [1, { label: "AI self-reference", phrase: "As an AI" }],
      [2, { label: "AI self-reference", phrase: "As an AI" }],
      [3, { label: "generation refusal", phrase: "I cannot continue writing" }],
      [6, { label: "AI self-reference", phrase: "As an AI" }],
      [8, { label: "AI self-reference", phrase: "As an AI" }],
      [9, { label: "AI self-reference", phrase: "As an AI" }],
      [10, { label: "AI self-reference", phrase: "As an AI" }],
      [17, { label: "AI self-reference", phrase: "As an AI" }],
    ]);
    assert.equal(leaks.length, expected.size, JSON.stringify(leaks));
    for (const finding of leaks) {
      const want = expected.get(finding.line);
      assert.ok(want, `unexpected finding on pure dialogue line: ${JSON.stringify(finding)}`);
      assert.ok(finding.message.includes(want.label), `line ${finding.line}: ${finding.message}`);
      assert.ok(finding.excerpt.includes(want.phrase), `line ${finding.line} excerpt: ${finding.excerpt}`);
    }
  });

  test("detects meta-leak positives and ignores chapter headings and clean prose", () => {
    const pos = writeFixture("meta-positive.md", [
      "## Chapter 5 The Truth",
      "He clenched his jaw and stood up.",
      "This chapter finally reveals the truth.",
      "“We will find out next chapter,” he muttered.",
      "According to the outline, he should find her first.",
      "The plot thread was planted early.",
      "The word target is 2,500 words.",
    ]);
    const res = runDetector(["--json", pos]);
    const meta = res.json().findings.filter((f) => f.type === "meta-leak");
    assert.equal(meta.length, 4, JSON.stringify(meta.map((f) => `${f.line}:${f.severity}:${f.excerpt}`)));
    assert.equal(meta.filter((f) => f.severity === "blocking").length, 3);
    assert.equal(meta.filter((f) => f.severity === "advisory").length, 1);

    const neg = writeFixture("meta-negative.md", [
      "Chapter 1 A New Star",
      "He stood on the stage, watching the crowd below.",
      "Chapter 2 Heartache",
      "By the time the original novel's doomed storyline passed, everything could restart.",
      "Section 3 The Comeback",
      "The wind tore at the banners.",
      "He gripped the microphone and inhaled.",
      "The End",
    ]);
    const negRes = runDetector([neg]);
    assert.equal(negRes.status, 0, negRes.stdout + negRes.stderr);
  });

  test("flags mixed narrative+quote verbatim repeat and exempts pure dialogue repeat", () => {
    const mix = writeFixture("mix-repeat.md", [
      "He unfolded the note. It read “Come back,” while rain drummed on the roof and she felt empty.",
      "He unfolded the note. It read “Come back,” while rain drummed on the roof and she felt empty.",
      "He unfolded the note. It read “Come back,” while rain drummed on the roof and she felt empty.",
    ]);
    const mixRep = runDetector(["--json", mix]).json().findings.filter((f) => f.type === "verbatim-repeat");
    assert.ok(mixRep.length > 0, "mixed line repeat should be detected");
    assert.ok(mixRep.every((f) => f.severity === "blocking"));

    const pureDlg = writeFixture("pure-dialogue.md", [
      "“I told you I would wait here for him all night long.”",
      "“I told you I would wait here for him all night long.”",
      "He did not look back.",
      "“I told you I would wait here for him all night long.”",
    ]);
    const dlgRes = runDetector([pureDlg]);
    assert.equal(dlgRes.status, 0, dlgRes.stdout + dlgRes.stderr);
  });

  test("honors --fail-on=blocking for advisory-only tier2 meta-leaks", () => {
    const adv = writeFixture("advisory-only.md", [
      "He flipped through the old record, remembering the reader's question and the foreshadowing planted early.",
    ]);
    const allRes = runDetector(["--json", adv]);
    const blkRes = runDetector(["--fail-on=blocking", adv]);
    const findings = allRes.json().findings;
    assert.ok(findings.length > 0, "expected tier2 advisory finding");
    assert.ok(findings.every((f) => f.severity === "advisory"));
    assert.equal(allRes.status, 1);
    assert.equal(blkRes.status, 0);
  });

  test("flags craft terms as tier2 advisory, skips quoted dialogue, and blocks zero-width-hidden tier1 terms", () => {
    const plain = writeFixture("plain-tier2.md", [
      "He grinned and decided to get rid of the protagonist first.",
      "After pushing the door open, she decided to stay away from the antagonist.",
      "The main character stood at the end of the corridor.",
      "“Next chapter we will see,” she whispered.",
      "Chapter 7 The Plan",
    ]);
    const allRes = runDetector(["--json", plain]);
    const blkRes = runDetector(["--json", "--fail-on=blocking", plain]);
    assert.equal(allRes.status, 1);
    assert.equal(blkRes.status, 0, "tier2 craft terms must never block");
    const meta = allRes.json().findings.filter((f) => f.type === "meta-leak");
    assert.equal(meta.length, 3, JSON.stringify(meta));
    assert.ok(meta.every((f) => f.severity === "advisory"));

    const zwspAndTbd = writeFixture("zwsp-and-tbd.md", [
      "Here it says [TBD], forgot to replace it.",
      "He forgot the beat\u200b sheet on the desk.",
    ]);
    const zRes = runDetector(["--json", "--fail-on=blocking", zwspAndTbd]);
    assert.equal(zRes.status, 1);
    const zTypes = zRes.json().findings.map((f) => f.type);
    assert.ok(zTypes.includes("placeholder-leak"), JSON.stringify(zTypes));
    assert.ok(zTypes.includes("meta-leak"), JSON.stringify(zTypes));
  });

  test("classifies tier1 meta-leaks by quote scope", () => {
    const tier1 = writeFixture("tier1-dialogue.md", [
      "“The word target today is 2,500 words.” He stared at the screen, smoking one cigarette after another.",
      "The word target is still 2,500 words.",
    ]);
    const meta1 = runDetector(["--json", tier1]).json().findings.filter((f) => f.type === "meta-leak");
    const dlg = meta1.find((f) => f.line === 1);
    const nar = meta1.find((f) => f.line === 2);
    assert.equal(dlg?.severity, "advisory");
    assert.equal(nar?.severity, "blocking");

    const tier1Quoted = writeFixture("tier1-pure-quote.md", [
      "“The word target is 2,500 words.” He stared at the screen.",
      "‘O’Connor’s word target is 2,500 words.’ He stared at the screen.",
    ]);
    const quotedRes = runDetector(["--json", "--fail-on=blocking", tier1Quoted]);
    assert.equal(quotedRes.status, 0);
    const quotedMeta = quotedRes.json().findings.filter((f) => f.type === "meta-leak");
    assert.equal(quotedMeta.length, 2);
    assert.ok(quotedMeta.every((f) => f.severity === "advisory"));

    const tier1Mixed = writeFixture("tier1-mixed-quote.md", [
      "“Hold on.” According to the outline, he still has to write 2,500 words.",
      "“Do not change the word target.” Yet he kept writing to the beat sheet.",
    ]);
    const mixedRes = runDetector(["--json", "--fail-on=blocking", tier1Mixed]);
    assert.equal(mixedRes.status, 1);
    const mixedMeta = mixedRes.json().findings.filter((f) => f.type === "meta-leak");
    assert.equal(mixedMeta.length, 2);
    assert.ok(mixedMeta.every((f) => f.severity === "blocking"));
    assert.ok(mixedMeta[0].excerpt.includes("According to the outline"));
  });

  test("detects markdown-leak (blocking), near-repeat (advisory), and terminal endings", () => {
    const mdLeak = writeFixture("markdown-leak.md", [
      "## **Chapter 1** Heading bold is allowed",
      "***",
      "Prose suddenly contains **a bold leak.** here.",
      "He pushed through the rain.",
    ]);
    const mdRes = runDetector(["--json", "--fail-on=blocking", mdLeak]);
    assert.equal(mdRes.status, 1);
    const leaks = mdRes.json().findings.filter((f) => f.type === "markdown-leak");
    assert.equal(leaks.length, 1, JSON.stringify(leaks));
    assert.equal(leaks[0].line, 3);
    assert.equal(leaks[0].severity, "blocking");

    const nearRep = writeFixture("near-repeat.md", [
      "Mara wiped the tears from her eyes and begged Rook for the eight thousand dollars.",
      "The old dog barked twice in the yard while cold water dripped from the eaves.",
      "Rook did not answer; he scrolled through the transfer records on his phone.",
      "Mara wiped the tears from her eyes and begged Rook for the eight thousand dollars.",
    ]);
    const nrAll = runDetector(["--json", nearRep]);
    const nrBlk = runDetector(["--json", "--fail-on=blocking", nearRep]);
    assert.equal(nrAll.status, 1);
    assert.equal(nrBlk.status, 0, "near-repeat must be advisory only");
    const nr = nrAll.json().findings.filter((f) => f.type === "near-repeat");
    assert.equal(nr.length, 1, JSON.stringify(nr));
    assert.equal(nr[0].line, 4);

    const asciiDot = writeFixture("ascii-dot.md", [
      'He stared at the screen in silence and only replied "..."',
    ]);
    assert.equal(runDetector([asciiDot]).status, 0, "closing quote after an ascii ellipsis should not trigger truncated");
  });

  test("handles closing brackets, signoffs, placeholders, and author-meta headers", () => {
    for (const [name, tail] of [
      ["brace", "Leo: {No matter how late, I will wait for you.}"],
      ["bracket", "[Mission complete]"],
      ["signoff", "He turned and walked away.\n(The End)"],
      ["book-title-quote", "On the desk lay a copy of “The Long Road”"],
    ]) {
      const f = writeFixture(`trunc-ok-${name}.md`, [tail]);
      const res = runDetector(["--json", f]);
      assert.equal(
        res.json().findings.filter((x) => x.type === "truncated").length,
        0,
        `${name} must not trigger truncated: ${res.stdout}`
      );
    }

    const phClean = writeFixture("placeholder-bracket-clean.md", [
      "The two people in the photo (Ethan) looked like a couple.",
      "She (slightly embarrassed) took her hand back.",
    ]);
    assert.equal(
      runDetector(["--json", phClean]).json().findings.filter((x) => x.type === "placeholder-leak").length,
      0
    );
    const phHit = writeFixture("placeholder-bracket-hit.md", [
      "They fought until the end (rest omitted) and the scene faded.",
      "Later details (skipped) were not shown.",
    ]);
    assert.equal(
      runDetector(["--json", "--fail-on=blocking", phHit]).json().findings.filter((x) => x.type === "placeholder-leak").length,
      2
    );

    const headerPos = writeFixture("author-header-pos.md", [
      "Author's Note: thanks for reading!",
      "Please leave a review and add this to your reading list.",
      "Updates every Monday!",
      "Rain hammered the cobblestones, and he pushed open the inn door.",
    ]);
    const hBlk = runDetector(["--json", "--fail-on=blocking", headerPos]);
    const hRev = runDetector(["--json", "--fail-on=review_required", headerPos]);
    assert.equal(hBlk.status, 0, "author-meta-header is review_required, not blocking");
    assert.equal(hRev.status, 1, "author-meta-header must fail --fail-on=review_required");
    assert.equal(hRev.json().findings.filter((x) => x.type === "author-meta-header").length, 3);

    const pad = "The rain-soaked alley was so quiet that only the gutter dripping broke the silence as he crossed the stone bridge toward the granary in the south of town. ".repeat(30);
    const headerLate = writeFixture("author-header-late.md", [
      pad,
      "Author's Note: this one arrived late.",
    ]);
    assert.equal(
      runDetector(["--json", headerLate]).json().findings.filter((x) => x.type === "author-meta-header").length,
      0,
      "author-meta-header must only scan the first 200 words"
    );

    const helpRes = runDetector(["--help"]);
    assert.equal(helpRes.status, 0);
    assert.match(helpRes.stdout, /--fail-on=blocking\|review_required\|all/);

    const spaceFailOn = writeFixture("space-fail-on-header.md", [
      "## Chapter 1 Night Road",
      "",
      "Author's Note: please support me on Patreon.",
      "He pushed through the rain.",
    ]);
    assert.equal(runDetector(["--fail-on", "blocking", spaceFailOn]).status, 0);
    assert.equal(runDetector(["--fail-on", "review_required", spaceFailOn]).status, 1);
  });

  test("every skill carrying check-degeneration.js invokes it in SKILL.md or references/", () => {
    const skillsDir = path.join(REPO_ROOT, "skills");
    for (const entry of fs.readdirSync(skillsDir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const skillDir = path.join(skillsDir, entry.name);
      const copyPath = path.join(skillDir, "scripts", "check-degeneration.js");
      const skillMd = path.join(skillDir, "SKILL.md");
      if (!fs.existsSync(copyPath) || !fs.existsSync(skillMd)) continue;

      const filesToScan = [skillMd];
      const refsDir = path.join(skillDir, "references");
      if (fs.existsSync(refsDir)) {
        const walk = (dir) => {
          for (const child of fs.readdirSync(dir, { withFileTypes: true })) {
            const full = path.join(dir, child.name);
            if (child.isDirectory()) walk(full);
            else if (child.isFile()) filesToScan.push(full);
          }
        };
        walk(refsDir);
      }
      const invoked = filesToScan.some((f) => fs.readFileSync(f, "utf8").includes("check-degeneration.js"));
      assert.ok(invoked, `${skillMd} carries check-degeneration.js without invoking it in skill docs`);
    }
  });

  test("exempts lead callbacks in standard short-story markers from near-repeat", () => {
    const leadLine = "On my wedding day, he slammed the divorce papers into my chest in front of the whole city.";
    for (const marker of ["### 1.", "### Section 1", "### Chapter 1"]) {
      const lines = [
        leadLine,
        "I did not cry; I slid the signed equity transfer back across his chest.",
        marker,
        "The hall lights were bright and the officiant was still reading the vows.",
        ...Array.from({ length: 10 }, (_, i) => `Beat ${i + 1} moves the ledger.`),
        leadLine,
        ...Array.from({ length: 105 }, (_, i) => `Scene ${i + 1} checks box ${i * 7}.`),
        "I closed the folder and walked out of the hall.",
      ];
      const f = writeFixture(`short-lead-callback-${marker.replace(/[^0-9a-zA-Z]/g, "")}.md`, lines);
      const res = runDetector(["--check", "--json", f]);
      const data = JSON.parse(res.stdout);
      const nearHits = data.findings.filter((x) => x.type === "near-repeat" && x.excerpt.includes("divorce papers"));
      assert.equal(nearHits.length, 0, `${marker} lead callback must be exempted: ${JSON.stringify(nearHits)}`);
    }

    const sec1LoopLine = "He slammed the teacup on the stone step, tea running down his shoe.";
    const loopLines = [
      "On my wedding day, he slammed the divorce papers into my chest in front of the whole city.",
      "### 1.",
      "The hall lights were bright and the officiant was still reading the vows.",
      sec1LoopLine,
      "The guests fell silent and nobody dared speak first.",
      "I looked down at the broken porcelain and pressed record on my phone.",
      sec1LoopLine,
      ...Array.from({ length: 105 }, (_, i) => `Scene ${i + 1} checks box ${i * 11}.`),
      "I closed the folder and walked out of the hall.",
    ];
    const fLoop = writeFixture("short-sec1-loop-recall.md", loopLines);
    const loopRes = runDetector(["--check", "--json", fLoop]);
    const loopHits = JSON.parse(loopRes.stdout).findings.filter((x) => x.type === "near-repeat" && x.excerpt.includes("teacup"));
    assert.equal(loopHits.length, 1, `a copy-paste loop after ### 1. must still be caught: ${JSON.stringify(loopHits)}`);

    const nonBookWorld = writeFixture("non-bookworld-meta-recall.md", [
      "The security guard pulled up the building monitoring system and imported the ten o'clock footage.",
      "As chapter 3 explained, the payment never entered the public account.",
      "The reader can see at a glance that he is lying.",
    ].join("\n"));
    const nbwRes = runDetector(["--check", "--json", nonBookWorld]);
    const nbwMeta = JSON.parse(nbwRes.stdout).findings.filter((x) => x.type === "meta-leak");
    assert.equal(nbwMeta.length, 2, `chapter reference and reader meta-leak must both be reported: ${JSON.stringify(nbwMeta)}`);
  });
});
