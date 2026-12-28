import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, describe, test } from "node:test";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, "..");
const SCRIPTS_DIR = path.join(REPO_ROOT, "skills", "story-long-analyze", "scripts");
const REFS_DIR = path.join(REPO_ROOT, "skills", "story-long-analyze", "references");
const INDEX_SCRIPT = path.join(SCRIPTS_DIR, "build_chapter_index.js");
const MANAGE_SCRIPT = path.join(SCRIPTS_DIR, "manage_analysis_run.js");
const VALIDATOR_SCRIPT = path.join(SCRIPTS_DIR, "validate_long_output.js");

const tempDirs = [];

async function makeTempDir(prefix = "long-analyze-test-") {
  const dir = await mkdtemp(path.join(tmpdir(), prefix));
  tempDirs.push(dir);
  return dir;
}

function runNode(scriptPath, args) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    encoding: "utf8",
  });
}

afterEach(async () => {
  while (tempDirs.length) {
    const dir = tempDirs.pop();
    await rm(dir, { recursive: true, force: true });
  }
});

const SLICE_BODY =
  "Rain struck the slate roof while Ethan lifted the lantern beside the courthouse door and touched the fresh oil on the ring. " +
  "He understood at once that the body pulled from the canal had not fallen by accident, that someone had changed the coat and hidden the ledger beneath the temple burner, and that the answer was waiting behind the sealed archive door.";

async function writeValidLongOutput(root) {
  const files = {
    "chapters/chapter-001-breakdown.md": [
      "# Chapter 1 Breakdown",
      "**Opening emotional arc**: public humiliation → quiet evidence gathering → public reversal",
      "**Opening hook**: First line drops Ethan into a sealed-room accusation.",
      "**Payoff analysis**: Evidence reveal, setup-to-release ratio 5:5.",
      "**Chapter-end hook**: The archive door closes on a new clue.",
      "**Borrowable elements**: Start inside the accusation and withhold the witness name.",
    ].join("\n\n"),
    "quick-preview.md": [
      "# Quick Preview: Ashfall",
      "",
      "## Basic Information",
      "Book: Ashfall",
      "Genre: Mystery",
      "",
      "## Golden Three Chapters Score",
      "| Dimension | Observed facts and judgment |",
      "|---|---|",
      "| Opening hook | Strong conflict on line one. |",
    ].join("\n"),
    "plot/storylines.md": [
      "# Storylines",
      "",
      "## Story Framework",
      "| Item | Content |",
      "|---|---|",
      "| Framework type | Investigation progression |",
      "| Core selling point and fresh angle | Classic 80: courtroom mystery; Fresh angle: ledger forgery |",
      "",
      "## How Each Stage Advances",
      "| Stage | Chapter range | What this stage achieves | Main payoffs | How it transitions to the next stage |",
      "|---|---|---|---|---|",
      "| Opening arc | Chapters 1-6 | Establishes the frame-up | The first evidence reveal | The archive clue opens the next stage |",
      "",
      "## Storylines",
      "| Title/type | Description | Emotion pattern | Themes / included units / EM references |",
      "|---|---|---|---|",
      "| The Sealed Ledger / main line | Ethan traces a forged ledger through the courthouse and the canal. | EM-001 | Justice / U1 / EM-001 |",
    ].join("\n"),
    "plot/pacing.md": [
      "# Pacing Index: Ashfall",
      "",
      "## Foreshadowing Cross-Chapter Table",
      "| Foreshadow ID | Foreshadow / hidden line | Planted | Payoff | Suspense created | Status |",
      "|---|---|---|---|---|---|",
      "| F-01 | Fresh oil on the courthouse ring | Chapter 1 | Chapter 6 | Who entered after the clerk locked up | closed |",
      "",
      "## Key Information Progression",
      "| Chapter/range | Key information | Expansion method | Reader vs. character knowledge gap | Progression function | Pacing effect | Related plot / module |",
      "|---|---|---|---|---|---|---|",
      "| Chapter 1 | The body was moved after death | Event verification | Reader knows before the magistrate | Set goal | Strong opening | U1 / EM-001 |",
      "",
      "## Payoff Loop Index",
      "| Loop ID | Chapter range | Setup layer | Release layer | Reaction layer | Handoff / new hook | Intensity escalation |",
      "|---|---|---|---|---|---|---|",
      "| RH-001 | Chapters 1-6 | Ethan is accused | The ledger proves a forgery | The courtroom gasps | The archive door opens | Stronger than the first hearing |",
      "",
      "## Emotional Touchpoint Index",
      "| Touchpoint ID | Chapter | Trigger event | Target reader emotion | Peak | Aftermath / cooling | Replication note |",
      "|---|---|---|---|---|---|---|",
      "| TR-001 | Chapter 6 | The forged signature is exposed | Satisfaction | The clerk drops the seal | The magistrate reopens the case | Keep the evidence chain, not the event |",
      "",
      "## Core Scene Information",
      "| Scene (chapter/section) | Signal / anomaly | Misread or first reaction | Pressure / block | Reveal and second reaction |",
      "|---|---|---|---|---|",
      "| Chapter 6 · Courtroom reveal | The ink on the signature is too fresh | The clerk dismisses it | The magistrate orders silence | The original ledger is shown and the room turns |",
    ].join("\n"),
    "plot/emotion-modules.md": [
      "# Emotion Modules: Ashfall",
      "",
      "### EM-001 Quiet Evidence Reversal",
      "| Field | Content |",
      "|---|---|",
      "| What readers want | To see an arrogant official undone by a concrete record. |",
      "| Emotion chain | Accusation → quiet checking → public proof → official collapse |",
      "| Dramatic unit | A dismissed outsider disproves a public accusation with a record |",
      "| Replaceable elements | Office, document type, witness role |",
      "| Do not copy | Names, the exact ledger, the courtroom lines |",
      "| Related pacing | plot/pacing.md RH-001 / TR-001 |",
    ].join("\n"),
    "plot/README.md": [
      "# Plot Directory Index",
      "",
      "## Story Chain List",
      "| Chain ID | Chain name | Included units (in order) | Splittable | How units escalate | Expectation handoff |",
      "|---|---|---|---|---|---|",
      "| CH-01 | Ledger chain | The Sealed Ledger | inseparable | Stakes move from one hearing to the whole courthouse | The old clue pulls the next unit in |",
      "",
      "## Plot Unit List",
      "| Plot unit | Type | Common tropes and payoffs | Stage and word count | Story chain | Emotional arc | Situation after this arc | Character and setting requirements |",
      "|---|---|---|---|---|---|---|---|",
      "| `Sealed Ledger.md` | main line | Evidence reveal | Opening arc · Chapters 1-6 | CH-01 | Accusation → proof → collapse | Ethan clears himself and reopens the case | Ethan, clerk; courtroom with the ledger |",
    ].join("\n"),
    "plot/Sealed Ledger.md": [
      "# Sealed Ledger",
      "",
      "| Item | Content |",
      "|---|---|",
      "| Summary | Ethan traces the forged ledger to the courthouse archive. |",
      "| Causal chain | Frame-up → quiet check → courtroom proof → reopened case |",
      "| Situation after this arc | Ethan clears his name and regains access to the archive. |",
      "| Character requirements | Ethan, the clerk, and a witness. |",
      "| Setting and preconditions | Courtroom and archive room. |",
      "| Payoffs and emotions | Public reversal and quiet victory. |",
    ].join("\n"),
    "characters/relationships.md": [
      "| Relation ID | Source → Target | Relation action/type | Surface relationship | True relationship | Trigger event | Gains/losses | State after change | Evidence level | Evidence | Faction | Knowledge state |",
      "|---|---|---|---|---|---|---|---|---|---|---|---|",
      "| R1 | Ethan → Magistrate | Oppose / authority | Polite | Wary rivals | Courtroom hearing | Ethan gains access; magistrate loses face | Distrust | A | Chapter 6 | Rival faction | Both know |",
    ].join("\n"),
    "settings/world/protagonist-edge.md": [
      "# Protagonist Edge",
      "| Item | Content |",
      "|---|---|",
      "| Type | Special constitution |",
      "| Name | Photographic memory |",
      "| Acquisition and core mechanism | Remembers every page read in one pass |",
      "| Feedback rhythm and growth ceiling | One recalled page per chapter; limited to what he has read |",
      "| Cost and constraints | Cannot recall text he never saw |",
    ].join("\n"),
    "breakdown-report.md": [
      "# Breakdown Report: Ashfall",
      "",
      "## Basic Information",
      "Book: Ashfall",
      "Genre: Mystery",
      "Total chapters: 6",
      "Total words: 12,000",
      "Target platform: Royal Road",
      "",
      "## Core Findings",
      "1. Chapter 1 opens on a public accusation and plants the fresh-ink clue.",
      "",
      "## What Readers Chase",
      "- The frame-up reverses through concrete evidence; see plot/emotion-modules.md.",
      "",
      "## Foreshadowing & Conflict",
      "Fresh oil on the ring is planted in Chapter 1 and paid off in Chapter 6.",
      "",
      "## Borrowable Tropes",
      "1. Quiet Evidence Reversal: a dismissed outsider disproves a public accusation (EM-001)",
      "",
      "## Writing Techniques",
      "1. Evidence-first reveal: show the record before the reaction.",
      "",
      "## Do Not Imitate",
      "1. Do not summarize the courtroom reckoning as a news report.",
      "",
      "## Style in One Sentence",
      "Short paragraphs, dialogue-heavy hearings, restrained em dashes; see style.md.",
    ].join("\n"),
    "style.md": [
      "# Ashfall Style",
      "",
      "## Generation Record",
      "- Style available: yes",
      "- Benchmark path: deconstructions/Ashfall/",
      "",
      "## Quantitative Style Metrics",
      "- Paragraph length: median 18 words, p90 45 words.",
      "",
      "## Common Scene Techniques",
      "| Scene | How to write it | Source example / reference | Applicable genres and cautions |",
      "|---|---|---|---|",
      "| Evidence reveal | Show the document before the reaction | Chapter 6 | Mystery; change the document |",
      "",
      "## Good Lines & Memorable Dialogue",
      "| Where to use | Source line (location) | Why it grabs | How to adapt (never copy) |",
      "|---|---|---|---|",
      "| Opening hook | The seal was still warm. (Chapter 1) | Concrete detail opens the question | A close sensory detail tied to the mystery |",
      "",
      "## Source Excerpts",
      `### Slice A — Tone: Opening Hook | Scene: Rain at the courthouse\n\`\`\`\n${SLICE_BODY}\n\`\`\``,
      `### Slice B — Tone: Payoff | Scene: Courtroom reveal\n\`\`\`\n${SLICE_BODY}\n\`\`\``,
      `### Slice C — Tone: Suspense | Scene: Chapter-end cliffhanger\n\`\`\`\n${SLICE_BODY}\n\`\`\``,
    ].join("\n"),
  };
  for (const [rel, content] of Object.entries(files)) {
    const full = path.join(root, rel);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, content, "utf8");
  }
}

describe("story-long-analyze script contracts", () => {
  test("prose-stats strips duplicate chapter headings and dividers and uses English word counts", async () => {
    const root = await makeTempDir();
    await mkdir(path.join(root, "source"), { recursive: true });
    const src = path.join(root, "source", "original.txt");
    await writeFile(
      src,
      [
        "## Chapter 1 Opening",
        "",
        "Chapter 1 Opening",
        "Pain!",
        "Too much pain!",
        "————————————",
        "“You are still alive?” she asked coldly.",
        "",
        "## Chapter 2 Next",
        "",
        "Chapter 2 Next",
        "Ethan slowly stood up.",
        "“Let us go,” he said.",
      ].join("\n"),
      "utf8",
    );

    const idxRes = runNode(INDEX_SCRIPT, [
      "--source", src,
      "--output", path.join(root, "chapter_index.csv"),
      "--locator-path", "source/original.txt",
    ]);
    assert.equal(idxRes.status, 0, idxRes.stdout + idxRes.stderr);

    const psRes = runNode(MANAGE_SCRIPT, ["prose-stats", "--root", root, "--chapters", "1-2"]);
    assert.equal(psRes.status, 0, psRes.stdout + psRes.stderr);
    const data = JSON.parse(psRes.stdout);
    assert.equal(data.aggregate.first_para_words, 1, "must measure the real first paragraph, not the duplicate title");
    assert.equal(data.chapters[0].para_count, 3, "must exclude duplicate heading and divider lines");
    assert.ok(data.aggregate.word_count > 0);
  });

  test("prose-stats excludes scare quotes and quoted onomatopoeia from dialogue share", async () => {
    const root = await makeTempDir();
    const file = path.join(root, "scare.txt");
    await writeFile(
      file,
      [
        'Everyone in town called him a "living saint", and his "cure" was worth a fortune.',
        '"Bang" went the door as it burst open.',
      ].join("\n"),
      "utf8",
    );
    const res = runNode(MANAGE_SCRIPT, ["prose-stats", "--file", file]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    const agg = JSON.parse(res.stdout).aggregate;
    assert.equal(agg.dialogue_ratio_pct, 0, `scare quotes must not inflate dialogue share: ${agg.dialogue_ratio_pct}`);
    assert.equal(agg.first_dialogue_word, null);
  });

  test("build_chapter_index supports trailing arc numbers when zero explicit headings exist", async () => {
    const root = await makeTempDir();
    const src = path.join(root, "arc.txt");
    const out = path.join(root, "chapter_index.csv");
    const filler = Array.from({ length: 18 }, (_, i) => `This is ordinary prose line ${i + 1}, used to space the arcs apart.`).join("\n");
    await writeFile(
      src,
      [
        "StormArc(1)",
        filler,
        "StormArc(2)",
        filler,
        "StormArc(3)",
        filler,
      ].join("\n"),
      "utf8",
    );
    const res = runNode(INDEX_SCRIPT, ["--source", src, "--output", out, "--locator-path", "source/arc.txt"]);
    assert.equal(res.status, 0, res.stdout + res.stderr);
    assert.equal(JSON.parse(res.stdout).chapters, 3);
  });
});

describe("validate_long_output English contract and missing-file guards", () => {
  test("explicit --stage on empty directory fails instead of silent PASS", async () => {
    const empty = await makeTempDir();
    for (const stage of ["stage1", "stage3", "stage4", "stage5", "stage6"]) {
      const res = runNode(VALIDATOR_SCRIPT, ["--json", "--stage", stage, empty]);
      assert.equal(res.status, 1, `explicit --stage ${stage} on empty dir must fail`);
      const payload = JSON.parse(res.stdout);
      assert.equal(payload.ok, false);
      assert.ok(payload.errors.length >= 1);
    }
    const defaultRes = runNode(VALIDATOR_SCRIPT, ["--json", empty]);
    assert.equal(defaultRes.status, 0);
  });

  test("stage1 validator verifies opening breakdown bold fields and preview sections", async () => {
    const root = await makeTempDir();
    await mkdir(path.join(root, "chapters"), { recursive: true });
    await writeFile(
      path.join(root, "chapters", "chapter-001-breakdown.md"),
      [
        "# Chapter 1 Breakdown",
        "",
        "**Opening emotional arc**: humiliated → gathers evidence → public reversal",
        "**Opening hook**: First line drops Harper into the forced-marriage argument",
        "**Payoff analysis**: Information-gap crush, setup-to-release ratio 5:5",
        "**Chapter-end hook**: A short contrast line closes the scene",
        "**Borrowable elements**: A two-sentence contrast reveals the hidden motive",
      ].join("\n"),
      "utf8",
    );
    await writeFile(
      path.join(root, "quick-preview.md"),
      "# Quick Preview\n\n## Basic Information\nBook: Test\n\n## Golden Three Chapters Score\n| Dimension | Observed facts |\n|---|---|\n| Opening hook | Strong |\n",
      "utf8",
    );
    const okRes = runNode(VALIDATOR_SCRIPT, ["--json", "--stage", "stage1", root]);
    assert.equal(okRes.status, 0, okRes.stdout);

    await writeFile(path.join(root, "chapters", "chapter-001-breakdown.md"), "# Chapter 1\n### Opening hook\nUsed a heading instead of a bold label\n", "utf8");
    const badRes = runNode(VALIDATOR_SCRIPT, ["--json", "--stage", "stage1", root]);
    assert.equal(badRes.status, 1);
    assert.match(badRes.stdout, /missing bold core fields/);
  });

  test("combined long output passes all stage contracts and catches malformed quotes and missing unit files", async () => {
    const root = await makeTempDir();
    await writeValidLongOutput(root);
    const res = runNode(VALIDATOR_SCRIPT, ["--json", root]);
    assert.equal(res.status, 0, res.stdout);
    const payload = JSON.parse(res.stdout);
    assert.equal(payload.ok, true);
    assert.deepEqual(payload.errors, []);
    assert.deepEqual(payload.warnings, []);

    const relPath = path.join(root, "characters", "relationships.md");
    const relText = await readFile(relPath, "utf8");
    await writeFile(relPath, relText.replace("| R1 | Ethan → Magistrate |", "| R1 | Ethan and Magistrate |"), "utf8");
    const badRel = runNode(VALIDATOR_SCRIPT, ["--json", "--stage", "stage4", root]);
    assert.equal(badRel.status, 1);
    assert.match(badRel.stdout, /direction arrow|missing an arrow/);

    await writeFile(relPath, relText, "utf8");
    const stylePath = path.join(root, "style.md");
    await writeFile(
      stylePath,
      (await readFile(stylePath, "utf8")).replace(
        "| Opening hook | The seal was still warm. (Chapter 1) | Concrete detail opens the question | A close sensory detail tied to the mystery |",
        "| {Opening hook} | {Original line} | {Mechanism} | {Template} |",
      ),
      "utf8",
    );
    const badQuote = runNode(VALIDATOR_SCRIPT, ["--json", "--stage", "stage6", root]);
    assert.equal(badQuote.status, 1);
    assert.match(badQuote.stdout, /Good Lines & Memorable Dialogue/);
  });

  test("reference templates declare the English contract tokens", async () => {
    const s1 = await readFile(path.join(REFS_DIR, "stage1-golden-chapters.md"), "utf8");
    const s3 = await readFile(path.join(REFS_DIR, "stage3-plot-rhythm.md"), "utf8");
    const s4 = await readFile(path.join(REFS_DIR, "stage4-characters-settings.md"), "utf8");
    const s6 = await readFile(path.join(REFS_DIR, "style-profile-generator.md"), "utf8");
    const af = await readFile(path.join(REFS_DIR, "author-facing.md"), "utf8");

    for (const tok of ["**Opening emotional arc**", "**Classic conventions (80%)**", "**Fresh angle (20%)**"]) {
      assert.ok(s1.includes(tok), `stage1 missing ${tok}`);
      assert.ok(af.includes(tok) || s1.includes(tok), `author-facing missing ${tok}`);
    }
    for (const tok of [
      "## How Each Stage Advances",
      "Plot Unit List",
      "plot/summary.md",
      "plot/storylines.md",
      "plot/pacing.md",
      "plot/emotion-modules.md",
      "plot/README.md",
      "## Foreshadowing Cross-Chapter Table",
    ]) {
      assert.ok(s3.includes(tok), `stage3 missing ${tok}`);
    }
    for (const tok of ["Character contrast", "Core motivation and bottom line", "Feedback rhythm and growth ceiling", "Cost and constraints"]) {
      assert.ok(s4.includes(tok), `stage4 missing ${tok}`);
    }
    for (const tok of ["## Good Lines and Memorable Dialogue", "Common Scene Techniques", "Quantitative Style Metrics", "Opening hook / argument pushback / climax reveal / emotional tension / chapter-end cliffhanger"]) {
      assert.ok(s6.includes(tok), `style-profile-generator missing ${tok}`);
    }
    for (const tok of ["quick-preview.md", "breakdown-report.md", "summary.md"]) {
      assert.ok(af.includes(tok), `author-facing missing ${tok}`);
    }
  });
});
