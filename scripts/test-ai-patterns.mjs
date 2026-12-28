#!/usr/bin/env node
// test-ai-patterns.mjs — native node:test regression suite for check-ai-patterns.js.

import { describe, test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SCRIPT = path.join(REPO_ROOT, "skills/story-deslop/scripts/check-ai-patterns.js");

let tmpDir;

before(() => {
  tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "test-ai-patterns-"));
});

after(() => {
  if (tmpDir) fs.rmSync(tmpDir, { recursive: true, force: true });
});

function writeFixture(name, lines) {
  const file = path.join(tmpDir, name);
  const content = Array.isArray(lines) ? `${lines.join("\n")}\n` : lines;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, content, "utf8");
  return file;
}

function runDetector(args) {
  const res = spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: "utf8",
    maxBuffer: 32 * 1024 * 1024,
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

function typesOf(findings) {
  return findings.reduce((m, f) => ((m[f.type] = (m[f.type] || 0) + 1), m), {});
}

const THREE_NOT_IS = [
  "The room was not cold, but empty.",
  "It wasn't fear, it was anger.",
  "He wasn't angry, just tired.",
];
const SIX_NOT_IS = [
  ...THREE_NOT_IS,
  "This is not a drill, but a real alarm.",
  "She wasn't crying, merely exhausted.",
  "It's not a cage, it's a promise.",
];

describe("check-ai-patterns.js", () => {
  test("CLI contract: review classes, help, option errors, missing file, JSON finding shape", () => {
    const classes = runDetector(["--list-review-classes"]);
    assert.equal(classes.status, 0, classes.stderr);
    const map = classes.json();
    for (const type of ["not-is-comparison", "reverse-not-is", "cliche-density-tic", "stock-reaction-tic"]) {
      assert.ok(map[type] === "mechanical" || map[type] === "semantic", `${type} review class`);
    }
    assert.equal(map["not-is-comparison"], "mechanical");
    assert.equal(map["stock-reaction-tic"], "semantic");

    const help = runDetector(["--help"]);
    assert.equal(help.status, 0);
    assert.match(help.stdout, /--respect-skip/);
    assert.match(help.stdout, /--list-review-classes/);

    assert.equal(runDetector(["--mode=invalid", "x.md"]).status, 2);
    assert.equal(runDetector(["--fail-on=invalid", "x.md"]).status, 2);
    assert.equal(runDetector(["--unknown"]).status, 2);
    assert.equal(runDetector([]).status, 2);
    assert.equal(runDetector(["--json", path.join(tmpDir, "does-not-exist.md")]).status, 2);

    const file = writeFixture("shape.md", ["He was not afraid, but angry."]);
    const res = runDetector(["--json", file]);
    assert.equal(res.status, 1);
    const payload = res.json();
    assert.equal(payload.fail_on, "all");
    assert.equal(typeof payload.blocking, "number");
    assert.equal(typeof payload.review_required, "number");
    assert.equal(typeof payload.advisory, "number");
    assert.ok(payload.findings.length > 0);
    const finding = payload.findings[0];
    for (const key of ["file", "line", "column", "type", "severity", "message", "excerpt", "review"]) {
      assert.ok(key in finding, `missing finding field ${key}`);
    }
    assert.equal(typeof finding.line, "number");
    assert.equal(typeof finding.column, "number");
    assert.ok(["advisory", "review_required", "blocking"].includes(finding.severity));
    assert.ok(["mechanical", "semantic"].includes(finding.review));
    assert.equal(runDetector(["--fail-on=blocking", file]).status, 0);
  });

  test("not-is and reverse-not-is: detects English flips, ignores quotes, gates density and fail-on", () => {
    const file = writeFixture("not-is.md", [
      "Is this not the place for it?",
      "He was not what she expected, but she stayed.",
      "It wasn't fear, it was anger.",
      "She wasn't angry, just tired.",
      "It was silence, not peace.",
      "He was a friend, not a lover.",
      "“It's not fear, it's anger,” she said.",
      "This is not a drill, but a real alarm.",
    ]);
    const res = runDetector(["--json", file]);
    assert.equal(res.status, 1);
    const findings = res.json().findings;
    const notIs = findings.filter((f) => f.type === "not-is-comparison");
    const reverse = findings.filter((f) => f.type === "reverse-not-is");
    assert.equal(notIs.length, 4, JSON.stringify(notIs.map((f) => f.excerpt)));
    assert.equal(reverse.length, 2, JSON.stringify(reverse.map((f) => f.excerpt)));
    assert.ok(notIs.every((f) => f.severity === "review_required" && f.review === "mechanical"));
    assert.ok(reverse.every((f) => f.severity === "review_required"));
    assert.ok(!notIs.some((f) => f.excerpt.includes("It's not fear")), "quoted dialogue must be exempt");
    assert.equal(runDetector(["--fail-on=review_required", file]).status, 1);

    const single = writeFixture("not-is-single.md", ["He was not afraid, but angry."]);
    const singleRes = runDetector(["--json", single]);
    assert.equal(singleRes.status, 1);
    const singleFindings = singleRes.json().findings.filter((f) => f.type === "not-is-comparison");
    assert.equal(singleFindings.length, 1);
    assert.equal(singleFindings[0].severity, "advisory");
    assert.equal(singleFindings[0].review, "semantic");
    assert.equal(runDetector(["--fail-on=review_required", single]).status, 0);

    const quotedOnly = writeFixture("not-is-quoted.md", ["“It's not fear, it's anger,” she said."]);
    assert.equal(runDetector([quotedOnly]).status, 0, "quoted contrast is character speech");
  });

  test("voice-contrast, calm-simile, and negation-parade severities", () => {
    const file = writeFixture("templates.md", [
      "Her voice was quiet, yet it cut through the hall.",
      "He said softly, but the words landed like stones.",
      "She said calmly, as if discussing the weather.",
      "Her tone was flat, as though she were reading a grocery list.",
      "No money, no allies, no way out.",
    ]);
    const res = runDetector(["--json", file]);
    assert.equal(res.status, 1);
    const findings = res.json().findings;
    const voice = findings.filter((f) => f.type === "voice-contrast");
    const calm = findings.filter((f) => f.type === "calm-simile");
    const parade = findings.filter((f) => f.type === "negation-parade");
    assert.equal(voice.length, 2, JSON.stringify(voice.map((f) => f.excerpt)));
    assert.equal(calm.length, 2, JSON.stringify(calm.map((f) => f.excerpt)));
    assert.equal(parade.length, 1, JSON.stringify(parade));
    assert.ok(voice.every((f) => f.severity === "review_required"));
    assert.ok(calm.every((f) => f.severity === "review_required"));
    assert.equal(parade[0].severity, "advisory");
    assert.equal(parade[0].review, "semantic");
  });

  test("em dash: ignores quotes and numeric ranges, advisory then review_required tiers", () => {
    const few = writeFixture("em-few.md", ["She stopped—and said nothing at all.", "He turned—and walked away from her."]);
    assert.equal(runDetector(["--json", "--fail-on=all", few]).status, 0);

    const advisory = writeFixture(
      "em-advisory.md",
      Array.from({ length: 5 }, (_, i) => `The hallway was quiet—and number ${i + 1} waited behind the door.`)
    );
    const advRes = runDetector(["--json", advisory]);
    const adv = advRes.json().findings.filter((f) => f.type === "em-dash");
    assert.equal(adv.length, 1, JSON.stringify(advRes.json().findings));
    assert.equal(adv[0].severity, "advisory");
    assert.equal(adv[0].review, "semantic");
    assert.equal(runDetector(["--fail-on=review_required", advisory]).status, 0);

    const dense = writeFixture(
      "em-dense.md",
      Array.from({ length: 8 }, (_, i) => `The hallway was quiet—and number ${i + 1} waited behind the door.`)
    );
    const denseRes = runDetector(["--json", dense]);
    const denseFinding = denseRes.json().findings.find((f) => f.type === "em-dash");
    assert.equal(denseFinding?.severity, "review_required");
    assert.equal(denseFinding?.review, "mechanical");
    assert.equal(denseRes.json().blocking, 0);
    assert.equal(runDetector(["--fail-on=blocking", dense]).status, 0);
    assert.equal(runDetector(["--fail-on=review_required", dense]).status, 1);

    const quoted = writeFixture(
      "em-quoted.md",
      Array.from({ length: 10 }, (_, i) => `“Key in hand—” he stopped at door ${i + 1}.`)
    );
    const quotedFindings = runDetector(["--json", quoted]).json().findings.filter((f) => f.type === "em-dash");
    assert.equal(quotedFindings.length, 0, "em dashes inside dialogue quotes must be exempt");

    const range = writeFixture("em-range.md", ["Ten--twenty soldiers crossed the quiet courtyard at dusk."]);
    assert.equal(runDetector(["--json", range]).json().findings.filter((f) => f.type === "em-dash").length, 0);

    const shortAdvisoryOnly = writeFixture(
      "em-short.md",
      Array.from({ length: 12 }, (_, i) => `The hallway was quiet—and number ${i + 1} waited behind the door.`)
    );
    const shortFindings = runDetector(["--json", "--mode=short", shortAdvisoryOnly]).json().findings.filter((f) => f.type === "em-dash");
    assert.equal(shortFindings.length, 1);
    assert.equal(shortFindings[0].severity, "advisory", "short mode em dash stays advisory only");
  });

  test("long-paragraph and period-stutter, including short-mode thresholds and dialogue exemption", () => {
    const longPara = writeFixture("long-para.md", [
      `${Array.from({ length: 150 }, (_, i) => `word${i}`).join(" ")}.`,
    ]);
    const lpBody = runDetector(["--json", longPara]).json().findings.find((f) => f.type === "long-paragraph");
    assert.ok(lpBody, "150-word narrative paragraph should trigger long-paragraph");
    assert.equal(lpBody.severity, "advisory");
    assert.match(lpBody.message, /150 words/);

    const heading = writeFixture("heading.md", `## ${Array.from({ length: 230 }, (_, i) => `heading${i}`).join(" ")}`);
    assert.equal(runDetector([heading]).status, 0);

    const stutterLines = ["He stood still.", "She looked away.", "The door opened.", "Cold air came.", "He stepped back."];
    const stutter = writeFixture("stutter.md", stutterLines);
    const stRes = runDetector(["--json", stutter]);
    const st = stRes.json().findings.filter((f) => f.type === "period-stutter");
    assert.equal(st.length, 1, JSON.stringify(stRes.json().findings));
    assert.equal(st[0].severity, "advisory");
    assert.equal(st[0].line, 1);

    const shortFive = runDetector(["--json", "--mode=short", stutter]).json().findings.filter((f) => f.type === "period-stutter");
    assert.equal(shortFive.length, 0, "short mode requires six short sentences");
    const shortSix = writeFixture("stutter-short.md", [...stutterLines, "The light died."]);
    const shortSixFindings = runDetector(["--json", "--mode=short", shortSix]).json().findings.filter((f) => f.type === "period-stutter");
    assert.equal(shortSixFindings.length, 1);

    const dialogue = writeFixture("pure-dialogue-short.md", ["“Run.”", "“Fast.”", "“Go.”", "“Now.”", "“Hide.”", "“Please.”"]);
    assert.equal(runDetector(["--json", dialogue]).json().findings.filter((f) => f.type === "period-stutter").length, 0);
  });

  test("trailer endings: windowed detection, single advisory, dense review_required, summary and short-mode spoilers", () => {
    const single = writeFixture("trailer-single.md", ["Little did she know, everything would change."]);
    const singleFindings = runDetector(["--json", single]).json().findings.filter((f) => f.type === "trailer-ending");
    assert.equal(singleFindings.length, 1);
    assert.equal(singleFindings[0].severity, "advisory");
    assert.equal(singleFindings[0].review, "semantic");

    const dense = writeFixture("trailer-dense.md", [
      "She locked the door and listened to the rain on the roof.",
      "Little did she know what waited behind the old oak tree.",
      "In that moment, everything changed forever.",
    ]);
    const denseFindings = runDetector(["--json", dense]).json().findings.filter((f) => f.type === "trailer-ending");
    assert.equal(denseFindings.length, 2, JSON.stringify(denseFindings));
    assert.ok(denseFindings.every((f) => f.severity === "review_required" && f.review === "mechanical"));
    assert.equal(runDetector(["--fail-on=review_required", dense]).status, 1);

    const summary = writeFixture("trailer-summary.md", ["That was the day everything changed."]);
    const summaryFindings = runDetector(["--json", summary]).json().findings.filter((f) => f.type === "trailer-summary");
    assert.equal(summaryFindings.length, 1);
    assert.equal(summaryFindings[0].severity, "review_required");
    assert.equal(summaryFindings[0].review, "mechanical");

    const shortSpoiler = writeFixture("trailer-short.md", ["Little did she know what waited behind the old oak tree."]);
    const ssFindings = runDetector(["--json", "--mode=short", shortSpoiler]).json().findings.filter((f) => f.type === "trailer-ending");
    assert.equal(ssFindings.length, 1);
    assert.equal(ssFindings[0].severity, "advisory");
    assert.equal(ssFindings[0].review, "semantic");

    const early = writeFixture("trailer-early.md", [
      "Little did she know that the letter would ruin everything.",
      ...Array.from({ length: 12 }, (_, i) => `The rain fell steadily on street ${i + 1} while the red lanterns swayed above the narrow lane and the old clock ticked on.`),
      "She closed the door and went to bed.",
    ]);
    const earlyFindings = runDetector(["--json", early]).json().findings.filter((f) => f.type === "trailer-ending");
    assert.equal(earlyFindings.length, 0, "trailer patterns should only scan the final window");
  });

  test("cliche density, stock reactions, and metaphor density", () => {
    const cliche = writeFixture("cliche.md", [
      "Her courage was a testament to the human spirit.",
      "He let out a breath he didn't know he was holding.",
      "Her jaw tightened, and she swallowed hard.",
      "Her heart hammered against her ribs.",
      "The city was a symphony of lights at midnight.",
    ]);
    const clicheFindings = runDetector(["--json", cliche]).json().findings;
    const cd = clicheFindings.find((f) => f.type === "cliche-density-tic");
    const sr = clicheFindings.find((f) => f.type === "stock-reaction-tic");
    assert.ok(cd, "cliche-density-tic expected");
    assert.equal(cd.severity, "advisory");
    assert.match(cd.excerpt, /testament to|symphony of/);
    assert.ok(sr, "stock-reaction-tic expected");
    assert.equal(sr.severity, "advisory");
    assert.equal(sr.review, "semantic");

    const singleBreath = writeFixture("stock-breath.md", ["She let out a breath she didn't know she was holding."]);
    const breathFindings = runDetector(["--json", singleBreath]).json().findings.filter((f) => f.type === "stock-reaction-tic");
    assert.equal(breathFindings.length, 1, "the held-breath cliche is high-risk even once");

    const singleJaw = writeFixture("stock-jaw.md", ["Her jaw tightened before she spoke."]);
    assert.equal(runDetector(["--json", singleJaw]).json().findings.filter((f) => f.type === "stock-reaction-tic").length, 0);

    const metaphor = writeFixture("metaphor.md", [
      "The old house stood like a tomb on the corner of Elm Street.",
      "Her voice was as smooth as a river stone in summer.",
      "He moved through the crowd like a wolf among sheep.",
      "The sky looked like a bruised plum above the market.",
      "The letter lay on the desk like a loaded gun.",
      "Memories came back like a tide against the seawall.",
      "His laugh sounded like a rusty gate in the wind.",
      "The plan fell apart as though the floor had opened.",
    ]);
    const mf = runDetector(["--json", metaphor]).json().findings.filter((f) => f.type === "metaphor-density-tic");
    assert.equal(mf.length, 1, JSON.stringify(mf));
    assert.equal(mf[0].severity, "advisory");
    assert.equal(mf[0].review, "semantic");
  });

  test("density hints: negation pairs, reasoning chains, abstract summaries, dialectic hedging", () => {
    const negPair = writeFixture("neg-pair.md", [
      "He didn't knock, didn't call out.",
      "She never smiled, never looked back.",
      "No light, no sound.",
    ]);
    const np = runDetector(["--json", negPair]).json().findings.filter((f) => f.type === "negation-pair-tic");
    assert.equal(np.length, 1, JSON.stringify(np));
    assert.equal(np[0].severity, "advisory");
    assert.equal(np[0].review, "semantic");

    const reasoning = writeFixture("reasoning.md", [
      "The letter meant that the deal was void. He realized that the money was gone. She understood that the plan had failed. Which meant they had to leave. It was clear that the only way out was the back door. He knew that the consequences would be severe. The situation demanded a decision.",
    ]);
    const rc = runDetector(["--json", reasoning]).json().findings.filter((f) => f.type === "reasoning-chain-tic");
    assert.equal(rc.length, 1, JSON.stringify(rc));
    assert.equal(rc[0].severity, "advisory");
    assert.equal(rc[0].review, "semantic");

    const abstract = writeFixture("abstract.md", [
      "Everything happens for a reason.",
      "All that mattered was that she was safe.",
      "Perhaps that was enough.",
    ]);
    const ab = runDetector(["--json", abstract]).json().findings.filter((f) => f.type === "abstract-summary-tic");
    assert.equal(ab.length, 1, JSON.stringify(ab));
    assert.equal(ab[0].severity, "advisory");

    const hedging = writeFixture("hedging.md", [
      "In some ways, he understood her choice after all.",
      "Ultimately, it was fear that kept him at the door.",
    ]);
    const hd = runDetector(["--json", hedging]).json().findings.filter((f) => f.type === "dialectic-hedging-tic");
    assert.equal(hd.length, 1, JSON.stringify(hd));
    assert.equal(hd[0].review, "semantic");
  });

  test("dramatic, romance, ellipsis, and exclamation density hints", () => {
    const dramatic = writeFixture("dramatic.md", [
      "Suddenly the room fell silent. In an instant, the world stood still. Dead silence followed.",
    ]);
    const dr = runDetector(["--json", dramatic]).json().findings.filter((f) => f.type === "dramatic-cliche-tic");
    assert.equal(dr.length, 1, JSON.stringify(dr));
    assert.equal(dr[0].severity, "advisory");

    const romance = writeFixture("romance.md", [
      "He growled low in his throat and pinned her against the wall.",
      "Her core clenched; heat pooled in her belly.",
      "He claimed her lips, a shiver of anticipation between them.",
    ]);
    const ro = runDetector(["--json", romance]).json().findings.filter((f) => f.type === "romance-cliche-tic");
    assert.equal(ro.length, 1, JSON.stringify(ro));
    assert.equal(ro[0].severity, "advisory");

    const ellipsis = writeFixture("ellipsis.md", [
      "He waited…and waited…for the answer to arrive.",
      "She turned…and frowned…at the empty doorway.",
      "The clock ticked…and ticked…in the silent hall.",
      "The letter trembled…and fell…from her cold fingers.",
      "He breathed…and listened…to the rain outside.",
    ]);
    const el = runDetector(["--json", ellipsis]).json().findings.filter((f) => f.type === "ellipsis-density-tic");
    assert.equal(el.length, 1, JSON.stringify(el));
    assert.equal(el[0].review, "semantic");

    const ellipsisQuoted = writeFixture("ellipsis-quoted.md", [
      "“Wait…wait…wait…wait…wait…wait…wait…wait…wait…wait…”",
    ]);
    assert.equal(runDetector(["--json", ellipsisQuoted]).json().findings.filter((f) => f.type === "ellipsis-density-tic").length, 0);

    const exclamation = writeFixture("exclamation.md", ["Stop! Run! Now! Help! Wait! He shouted at them."]);
    const ex = runDetector(["--json", exclamation]).json().findings.filter((f) => f.type === "exclamation-density-tic");
    assert.equal(ex.length, 1, JSON.stringify(ex));
    assert.equal(ex[0].severity, "advisory");
  });

  test("long-form extra scanners: staccato paragraphs, low connective density, overcompressed fragments", () => {
    const staccato = writeFixture(
      "staccato.md",
      Array.from({ length: 40 }, (_, i) => `He took step ${i + 1} then stopped.`)
    );
    const st = runDetector(["--json", staccato]).json().findings.filter((f) => f.type === "staccato-paragraph-tic");
    assert.equal(st.length, 1, JSON.stringify(st));
    assert.equal(st[0].review, "semantic");

    const lowConn = writeFixture(
      "low-conn.md",
      Array.from({ length: 130 }, (_, i) => `He walked toward door ${i + 1}.`)
    );
    const lc = runDetector(["--json", lowConn]).json().findings.filter((f) => f.type === "low-connective-density-tic");
    assert.equal(lc.length, 1, JSON.stringify(lc));
    assert.equal(lc[0].review, "semantic");

    const overcompressed = writeFixture(
      "overcompressed.md",
      Array.from({ length: 130 }, () => "Stone wall. Cold wind. Empty street. Broken glass.")
    );
    const oc = runDetector(["--json", overcompressed]).json().findings.filter((f) => f.type === "overcompressed-prose-tic");
    assert.equal(oc.length, 1, JSON.stringify(oc));
    assert.equal(oc[0].review, "semantic");

    const shortNoLongExtras = runDetector(["--json", "--mode=short", lowConn]).json().findings
      .filter((f) => ["low-connective-density-tic", "overcompressed-prose-tic"].includes(f.type));
    assert.equal(shortNoLongExtras.length, 0, "long-only scanners must not run in short mode");
  });

  test("short-form plastic reaction density and short-vs-long not-is thresholds", () => {
    const plastic = writeFixture("plastic.md", [
      "Her eyes widened.",
      "His jaw clenched.",
      "Her heart hammered.",
      "He swallowed hard.",
    ]);
    const shortFindings = runDetector(["--json", "--mode=short", plastic]).json().findings
      .filter((f) => f.type === "short-plastic-reaction-tic");
    assert.equal(shortFindings.length, 1, JSON.stringify(shortFindings));
    assert.equal(shortFindings[0].severity, "advisory");
    assert.equal(shortFindings[0].review, "semantic");
    const longFindings = runDetector(["--json", plastic]).json().findings
      .filter((f) => f.type === "short-plastic-reaction-tic");
    assert.equal(longFindings.length, 0, "short-only scanner must not run in long mode");

    const three = writeFixture("three-not-is.md", THREE_NOT_IS);
    const shortRes = runDetector(["--json", "--mode=short", three]);
    const shortNotIs = shortRes.json().findings.filter((f) => f.type === "not-is-comparison");
    assert.equal(shortNotIs.length, 3);
    assert.ok(shortNotIs.every((f) => f.severity === "advisory"));
    assert.equal(runDetector(["--fail-on=review_required", "--mode=short", three]).status, 0);

    const longRes = runDetector(["--json", "--mode=long", three]);
    assert.ok(longRes.json().findings.filter((f) => f.type === "not-is-comparison").every((f) => f.severity === "review_required"));
    assert.equal(runDetector(["--fail-on=review_required", "--mode=long", three]).status, 1);

    const six = writeFixture("six-not-is.md", SIX_NOT_IS);
    const shortSix = runDetector(["--json", "--mode=short", six]).json().findings.filter((f) => f.type === "not-is-comparison");
    assert.ok(shortSix.every((f) => f.severity === "review_required"));
    assert.equal(runDetector(["--fail-on=review_required", "--mode=short", six]).status, 1);
  });

  test("auto mode: draft.md under short-stories resolves as short", () => {
    const shortDir = path.join(tmpDir, "short-stories", "Auto Book");
    fs.mkdirSync(shortDir, { recursive: true });
    fs.writeFileSync(path.join(shortDir, "setting.md"), "# Setting\n", "utf8");
    const draft = path.join(shortDir, "draft.md");
    fs.writeFileSync(draft, `${THREE_NOT_IS.join("\n")}\n`, "utf8");

    const autoFindings = runDetector(["--json", draft]).json().findings.filter((f) => f.type === "not-is-comparison");
    assert.ok(autoFindings.every((f) => f.severity === "advisory"), JSON.stringify(autoFindings));
    const forcedLong = runDetector(["--json", "--mode=long", draft]).json().findings.filter((f) => f.type === "not-is-comparison");
    assert.ok(forcedLong.every((f) => f.severity === "review_required"));
  });

  test("respect-skip header marker downgrades review_required only when requested", () => {
    const file = writeFixture("skip.md", ["<!-- deslop: skip -->", ...SIX_NOT_IS]);
    const plain = runDetector(["--json", "--fail-on=review_required", file]);
    assert.equal(plain.status, 1);
    assert.ok(plain.json().findings.every((f) => f.severity === "review_required"));

    const respected = runDetector(["--json", "--respect-skip", "--fail-on=review_required", file]);
    assert.equal(respected.status, 0);
    const findings = respected.json().findings;
    assert.ok(findings.length > 0);
    assert.ok(findings.every((f) => f.severity === "advisory" && f.exempted === "deslop:skip"), JSON.stringify(findings[0]));

    const late = writeFixture("skip-late.md", ["One.", "Two.", "Three.", "Four.", "Five.", "Six.", "<!-- deslop: skip -->", ...SIX_NOT_IS]);
    assert.equal(runDetector(["--json", "--respect-skip", "--fail-on=review_required", late]).status, 1);
  });

  test("book-local whitelist masks approved spans, does not act as regex, and is not inherited", () => {
    const book = path.join(tmpDir, "novels", "Book A");
    const manuscript = path.join(book, "manuscript");
    fs.mkdirSync(manuscript, { recursive: true });
    const chapter = path.join(manuscript, "chapter-001.md");
    fs.writeFileSync(chapter, `${THREE_NOT_IS.join("\n")}\n`, "utf8");

    // Ancestor whitelist must not apply.
    fs.writeFileSync(path.join(tmpDir, ".deslop-whitelist"), `${THREE_NOT_IS[0]}\n`, "utf8");
    assert.equal(runDetector(["--json", "--fail-on=review_required", chapter]).status, 1);

    const whitelist = path.join(book, ".deslop-whitelist");
    fs.writeFileSync(whitelist, `# approved style\n${THREE_NOT_IS[0]}\n`, "utf8");
    const oneMasked = runDetector(["--json", chapter]).json().findings.filter((f) => f.type === "not-is-comparison");
    assert.ok(oneMasked.length > 0);
    assert.ok(oneMasked.every((f) => f.severity === "advisory"), "masking one of three leaves a sub-threshold cluster");

    fs.writeFileSync(whitelist, ".*\n", "utf8");
    assert.equal(runDetector(["--json", "--fail-on=review_required", chapter]).status, 1, "whitelist must match literals, not regex");
  });

  test("frontmatter, fenced code, headings, HTML comments, and summary/fail-on modes", () => {
    const ignored = writeFixture("ignored.md", [
      "---",
      "title: not fear, but anger",
      "---",
      "## It was silence, not peace.",
      "<!-- He was not afraid, but angry. -->",
      "```",
      "It wasn't fear, it was anger.",
      "```",
      "She closed the book and went to bed.",
    ]);
    assert.equal(runDetector(["--json", ignored]).status, 0, "frontmatter, fence, heading, comment are not prose");

    const dense = writeFixture("summary.md", SIX_NOT_IS);
    const summaryDefault = runDetector(["--summary", dense]);
    assert.equal(summaryDefault.status, 0, "--summary defaults to non-blocking");
    assert.match(summaryDefault.stdout, /summary: total=\d+/);
    assert.match(summaryDefault.stdout, /review_required=/);

    const summaryGate = runDetector(["--summary", "--fail-on=review_required", dense]);
    assert.equal(summaryGate.status, 1);

    const single = writeFixture("summary-advisory.md", ["He was not afraid, but angry."]);
    assert.equal(runDetector(["--summary", "--fail-on=review_required", single]).status, 0);
    assert.equal(runDetector(["--check", "--json", single]).status, 1, "--check is accepted and detection still fails with default all");
  });
});
