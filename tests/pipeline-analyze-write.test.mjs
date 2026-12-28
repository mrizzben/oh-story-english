import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');
const SHORT_RECALL = path.join(REPO_ROOT, 'skills/story-short-write/scripts/recall_short_benchmark.js');
const LONG_RECALL = path.join(REPO_ROOT, 'skills/story-long-write/scripts/recall_long_benchmark.js');
const LONG_ARCHITECT = path.join(REPO_ROOT, 'skills/story-long-write/scripts/build_architect_brief.js');
const LONG_WRITER = path.join(REPO_ROOT, 'skills/story-long-write/scripts/build_writer_prompt.js');

function writeFile(filePath, content) {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  fs.writeFileSync(filePath, content, 'utf8');
}

function runNode(scriptPath, args) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
  });
}

function makeLongFixture(tmpDir, { sameGenre = true, legacy = false } = {}) {
  const book = path.join(tmpDir, 'novels', 'Salt Ledger');
  const bench = path.join(book, 'benchmarks', 'Iron Ledger Benchmark');
  const secBench = path.join(book, 'benchmarks', 'Court Commerce Reference');
  writeFile(path.join(bench, 'source', 'original.txt'), 'Benchmark source backup.\n');

  writeFile(
    path.join(book, 'settings', 'genre-positioning.md'),
    '# Genre Positioning\n## Basic Information\n' +
      '- Title: Salt Ledger\n' +
      `- Genre: ${sameGenre ? 'Historical intrigue' : 'Young adult romance'}\n` +
      '- Genre pack: historical-fiction\n' +
      '- Target platform: Amazon KU\n\n' +
      '## Core Setup\n- One-sentence pitch: a junior salt clerk audits a forged ledger.\n\n' +
      '## What Gets Revealed or Used Later\n' +
      '- Number-one nemesis: the governor behind the salt office, earliest Volume 3\n' +
      '- Final truth: the father\’s sealed warrant, earliest Volume 4\n\n' +
      '## Benchmark Register\n- Primary benchmark: Iron Ledger Benchmark\n' +
      '| Title | Genre | Usage strength | Purpose | Style borrowing |\n|---|---|---|---|---|\n' +
      `| Iron Ledger Benchmark | ${sameGenre ? 'Historical intrigue' : 'Young adult romance'} | primary | ${sameGenre ? 'pacing and voice' : 'different genre, structure only'} | ${sameGenre ? 'same genre' : 'structure only'} |\n` +
      '| Court Commerce Reference | Court commerce | secondary | audit-unit structure | structure only |\n'
  );
  writeFile(
    path.join(book, 'settings', 'characters', 'Mara Vane.md'),
    '# Mara Vane\n- Identity: junior salt clerk\n- Role: Protagonist\n- Speaking style: clipped and exact\n- Personality contrast: cold ledger mind under a quiet clerk\n'
  );
  writeFile(
    path.join(book, 'outline', 'volume-001.md'),
    '# Volume 1 Outline\n\n### Arc 1: Tent Audit Reversal <!-- L1-01 -->\n' +
      '> Scope: arc-level L1-01\n' +
      '- Chapter range: Chapters 1-3\n' +
      '- What readers want from this arc: framed deficit -> expose wax seal -> public audit\n' +
      '- How this arc is structured: Chapter 1 forced signature, Chapter 2 covert audit, Chapter 3 reveal original ledger\n'
  );
  writeFile(
    path.join(book, 'outline', 'chapter-001.md'),
    '### Chapter 1: Tent Ledger\n' +
      '- Story arc: L1-01\n' +
      '- Word target: 2200 words\n' +
      '- Target emotion: pressure then counter\n' +
      '- Protagonist goal / key choice: Mara verifies the wax seal and exposes the captain\n' +
      '- Core event: tent ledger audit reversal\n' +
      '- Opening hook: the captain demands a signature before dawn\n' +
      '- Payoff: Mara proves the seal is forged\n'
  );
  writeFile(
    path.join(book, 'tracking', 'context.md'),
    ['Current Position', 'Long-term Constraints', 'Core Character Status', 'Active Foreshadowing', 'Last Three Chapters', 'Next Chapter Commitments', 'Continuity Risks']
      .map((h) => `## ${h}\nNone\n`)
      .join('\n')
  );
  writeFile(
    path.join(book, 'tracking', '_tracking-state.json'),
    JSON.stringify(
      {
        last_committed_chapter: 0,
        context: {
          active_character_names: ['Mara Vane'],
          long_term_constraints: ['Never expose the governor early in Volume 1.'],
        },
        characters: { 'Mara Vane': { identity: 'junior salt clerk', state: 'new to border town' } },
        foreshadow: {},
      },
      null,
      2
    )
  );

  if (!legacy) {
    writeFile(
      path.join(bench, 'summary.md'),
      '# Summary\n- Total chapters: 120\n- Total words: 600000\n\n## Book Summary\n- A clerk climbs from border audits to court reform.\n\n| Volume | Chapters | Words |\n|---|---|---|\n| 1 | 1-40 | 200000 |\n'
    );
    writeFile(
      path.join(bench, 'breakdown-report.md'),
      '# Breakdown Report: Iron Ledger Benchmark\n\n## Core Findings\n- Public audits pay off when evidence appears one beat later than expected.\n\n## What Readers Are Chasing\n- Competence revenge with concrete ledger proofs.\n\n## Avoid Imitating\n- Do not stack endless numbers in the middle.\n'
    );
    writeFile(
      path.join(bench, 'quick-preview.md'),
      '# Quick Preview\n## Opening Assessment\n- The opening hook lands within the first sentence.\n\n## Avoid Imitating\n- Do not stack endless numbers in the middle.\n'
    );
    writeFile(
      path.join(bench, 'plot', 'storylines.md'),
      '# Storylines\n\n## Story Framework\n' +
        '| Field | Content |\n|---|---|\n' +
        '| Core selling points and novelty | Classic 80%: false accusation pressure under execution threat turns into evidence-backed retort; New 20%: double-entry audit plus wax-seal forgery check |\n' +
        '| Macro shape | Three volumes: border audit, court war, reform |\n\n' +
        '## Stage-by-stage progression\n' +
        '| Stage | Chapters | Goal | Main payoff | Transition |\n|---|---|---|---|---|\n' +
        '| Opening | Chapters 1-18 | Break the false charge in the border camp | Public audit reversal | Carry the ledger into court |\n' +
        '| Court war | Chapters 19-80 | Expose the salt tax network | Court audit | New warrant for reform |\n\n' +
        '## Storylines\n' +
        '| Title | Description | Emotion pattern |\n|---|---|---|\n' +
        '| Main audit line | Clerk audits false salt accounts | pressure then payoff |\n' +
        '| Career line | Clerk rises through the salt office | steady ascent |\n'
    );
    writeFile(
      path.join(bench, 'plot', 'pacing.md'),
      '# Pacing\n\n## Full-book emotional pacing overview\n- Two pressure chapters release into one payoff chapter.\n\n## Loop units\n- Audit loop: setup accusation -> evidence check -> public reversal.\n\n## Burst pacing summary\n- Bursts peak around chapters 3, 30, 70.\n\n## Foreshadowing map\n| ID | Foreshadowing | Planted | Payoff |\n|---|---|---|---|\n| BF-01 | The missing seal | Chapter 1 | Chapter 30 |\n\n' +
        '| ID | Name | Setup | Release | Reaction | Transition |\n|---|---|---|---|---|---|\n' +
        '| RH-01 | Audit loop | seal missing | seal shown | crowd turns | next audit |\n\n' +
        '| ID | Name | Trigger | Emotion | Climax | Aftermath | Recurrence |\n|---|---|---|---|---|---|---|\n' +
        '| TR-01 | Public reversal | forced signature | pressure to payoff | ledger proof | allies rally | court |\n\n' +
        '## Key Information Progression Table\n' +
        '| ID | Key Information | Expand | Info gap | Function | Effect |\n|---|---|---|---|---|---|\n' +
        '| KI-01 | Wax seal color mismatch | clerk compares seals | Marcus does not know | proof | audience turns |\n\n' +
        '## Core Scene Information Reveal\n' +
        '| Scene | Cue | Misread | Pressure | Reveal |\n|---|---|---|---|---|\n' +
        '| Chapter 3 tent audit | closed ledger | captain thinks clerk is cornered | captain calls guards | Mara shows the original seal |\n'
    );
    writeFile(
      path.join(bench, 'plot', 'emotion-modules.md'),
      '# Emotion Modules\n\n## Reader needs\n| Need | Module |\n|---|---|\n| Payoff | EM-001 Public audit reversal |\n\n' +
        '### EM-001 Public audit reversal\n- Linked pacing: RH-01\n- What readers want: competence proof\n- Emotion chain: pressure -> evidence -> reversal\n- Dramatic unit: forced signature to public audit\n- Swappable elements: seal, ledger, witnesses\n- Do not copy: the captain\’s name and office\n'
    );
    writeFile(
      path.join(bench, 'plot', 'README.md'),
      '# Plot Catalog\n\n## Plot Chain List\n' +
        '| Chain ID | Chain Name | Includes | Breakable | Escalation and handoff |\n|---|---|---|---|---|\n' +
        '| CH-01 | Audit and cleanup | U1 -> U2 | inseparable | From forced signature to public audit |\n\n' +
        '## Plot Unit List\n' +
        '| File | Stage | Type | Common beats | Plot chain | Emotion arc | State change | Characters needed |\n|---|---|---|---|---|---|---|---|\n' +
        '| tent-audit.md | Opening | audit | forced signature, seal check, public proof | CH-01 | suspense to payoff | clerk wins border hearing | clerk and captain |\n' +
        '| court-cleanup.md | Court | cleanup | ledger presentation, rival defense, ruling | CH-01 | tension to payoff | tax office falls | clerk, allies, rivals |\n'
    );
    writeFile(
      path.join(bench, 'plot', 'tent-audit.md'),
      '# Tent Audit\n- Summary: Mara checks wax seals in the captain\’s tent.\n- Cause: false accusation -> clerk compares seals -> public proof.\n- Plot chain: CH-01\n- Emotional arc: suspense to payoff\n- Payoff/emotion type: public proof\n- State change: clerk wins border hearing\n- Characters needed: clerk and captain\n- Setting & premise: border tent and original ledger\n\n## Structure Distribution\n- opening pressure, middle audit, final reveal\n\n## Beat Index\n| # | Chapter | Description |\n|---|---|---|\n| 1 | Chapter 1 | Captain demands signature |\n| 2 | Chapter 2 | Mara checks wax seals |\n| 3 | Chapter 3 | Mara reveals forged seal |\n'
    );
    writeFile(
      path.join(bench, 'plot', 'court-cleanup.md'),
      '# Court Cleanup\n- Summary: Mara presents the ledger in court.\n- Plot chain: CH-01\n- State change: tax office falls\n- Characters needed: clerk and allies\n- Setting & premise: court chamber\n'
    );
    writeFile(
      path.join(bench, 'chapters', 'chapter-001-breakdown.md'),
      '# Chapter 1 Deep Breakdown\n\n## Golden-three audit metrics\n| Metric | Value |\n|---|---|\n| opening hook | letter under door |\n| first conflict | sealed demand |\n\n' +
        '**Opening hook**: a sealed demand arrives before dawn.\n' +
        '**Opening emotional pattern**: false accusation pressure -> evidence-backed retort.\n' +
        '**Payoff analysis**: Mara reverses the expected verdict with one proof.\n' +
        '**Reaction layer breakdown**:\n| Layer | Character | Reaction |\n|---|---|---|\n| First | clerk | shock then steady |\n| Second | captain | confrontation |\n| Third | crowd | uproar |\n' +
        '**Ending hook**: the clerk unlocks the ledger.\n' +
        '**Borrowable elements**: seal comparison and public ledger audit.\n'
    );
    writeFile(
      path.join(bench, 'style.md'),
      '# Style\n\n## Quantitative Style Metrics\n' +
        '- Paragraphs & line breaks: mean 19 words per paragraph; dialogue ratio 34%; single-sentence paragraphs frequent\n' +
        '- Dialogue & POV: distinct voices; one close third POV\n' +
        '- Emotion punctuation & spoken voice: em dash and clipped retorts\n' +
        '- Chapter-title style baseline: 2-5 word conflict titles\n\n' +
        '## Emotion Alternation Pattern\n- Within-chapter shifts: pressure -> retort -> reveal\n- Cross-chapter cycle: two pressure chapters release into one payoff chapter\n\n' +
        '## Standout Lines and Memorable Dialogue\n| Scene | Quote | Why it works | Adaptation |\n|---|---|---|---|\n' +
        '| Climax reveal | "Captain, this wax seal is wrong." | closes the evidence gap | adapt to another physical proof |\n' +
        '| Opening hook | "Sign here and the debt dies." | puts stakes in one line | adapt to a different threat |\n\n' +
        '## Avoid imitating\n- Do not stack endless numbers in the middle.\n\n' +
        '## Layered imitation advice\n- Foundation: keep pressure-and-retort rhythm\n- Adaptation: change setting and props\n- Advanced: invert who discovers the proof\n\n' +
        '## Dialogue dynamics and reaction patterns\n- Pressure from a superior -> clipped retort -> evidence drop\n\n' +
        '## Common scene writing patterns\n| Scene | Pattern | Example | Note |\n|---|---|---|---|\n| Public audit | witness challenge -> proof | seal comparison | never copy names |\n\n' +
        '## Original voice anchor slices\n### Excerpt 1 slice\n```text\nRain drummed on the tent canvas while Mara counted the seals twice.\n```\n'
    );
    writeFile(
      path.join(bench, 'characters', 'Mara Vane.md'),
      '# Mara Vane\n- Role: Protagonist\n- Camp: Salt Office\n- Identity: quiet clerk\n- Personality contrast: cold audit machine\n- Core motivation: clear the family debt\n- Growth arc: from beaten clerk to court reformer\n'
    );
    writeFile(
      path.join(bench, 'characters', 'relationships.md'),
      '# Relationships\n| Party A | Party B | Type | Surface | True | Camp | Knows |\n|---|---|---|---|---|---|---|\n| Mara Vane | Corwin Vale | Rival | obedient clerk | hidden auditor | Salt Office | Mara knows |\n'
    );
    writeFile(
      path.join(bench, 'settings', 'world', 'protagonist-edge.md'),
      '# Protagonist Edge\n| Field | Content |\n|---|---|\n| Edge | Double-entry piercing audit |\n| Limit | Needs the original ledger |\n'
    );
    writeFile(
      path.join(bench, 'settings', 'world', 'power-system.md'),
      '# Power System\n| Tier | Office |\n|---|---|\n| 1 | junior clerk |\n| 2 | salt inspector |\n'
    );
    writeFile(
      path.join(bench, 'settings', 'world', 'background.md'),
      '# Background\n| Field | Content |\n|---|---|\n| Era | Salt monopoly border town |\n'
    );
    writeFile(path.join(bench, 'settings', 'factions', 'Salt Guild.md'), '# Salt Guild\n');
    writeFile(path.join(bench, 'settings', 'factions', 'Rival Court.md'), '# Rival Court\n');
  }

  writeFile(
    path.join(secBench, 'style.md'),
    '# Secondary Style\n## Standout Lines and Memorable Dialogue\n| Scene | Quote | Why it works | Adaptation |\n|---|---|---|---|\n| Payload | "Secondary secrets must never leak into the writer prompt." | private | do not copy |\n'
  );
  writeFile(
    path.join(secBench, 'plot', 'README.md'),
    '# Secondary Catalog\n\n## Plot Unit List\n| File | Stage | Type | Common beats | Plot chain | Emotion arc | State change | Characters needed |\n|---|---|---|---|---|---|---|---|\n| salt-cart.md | Opening | audit | salt cart inspection -> public correction | - | tension to relief | clerk clears cargo | clerk and guard |\n'
  );
  return { book, bench, secBench };
}

test('long pipeline recall: world / opening / volume / outline / draft / revise', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-long-'));
  try {
    const { book } = makeLongFixture(tmp, { sameGenre: true });
    const rw = JSON.parse(runNode(LONG_RECALL, ['--stage', 'world', '--project', book, '--json']).stdout);
    assert.equal(rw.found, true);
    assert.equal(rw.l1_skeleton.overview.total_chapters, '120');
    assert.ok(rw.l1_skeleton.stage_skeleton.length >= 2);
    assert.match(rw.l2_opening.hook_model, /false accusation pressure/);
    assert.equal(rw.l2_opening.classic_80, 'false accusation pressure under execution threat turns into evidence-backed retort');
    assert.equal(rw.l2_opening.innovation_20, 'double-entry audit plus wax-seal forgery check');
    assert.ok(rw.l4_assets.character_archetypes.some((a) => a.summary.includes('cold audit machine')));
    assert.ok(rw.l4_assets.golden_finger.some((l) => l.includes('Double-entry piercing audit')));
    assert.ok(rw.l4_assets.world_systems.some((l) => l.includes('Power/progression system')));

    const rop = runNode(LONG_RECALL, ['--stage', 'opening', '--project', book]);
    assert.equal(rop.status, 0, rop.stderr);
    assert.match(rop.stdout, /Golden-three audit/);
    assert.match(rop.stdout, /Opening 20-30k-word progression/);
    assert.doesNotMatch(rop.stdout, /## L[1-6]\b/);

    const rvol = JSON.parse(runNode(LONG_RECALL, ['--stage', 'volume', '--project', book, '--volume', '1', '--json']).stdout);
    assert.ok(rvol.l1_skeleton.foreshadow_map.some((l) => l.includes('BF-01')));
    assert.ok(rvol.l3_chains.some((c) => c.id === 'CH-01'));

    const rout = JSON.parse(
      runNode(LONG_RECALL, ['--stage', 'outline', '--project', book, '--chapters', '1-3', '--query', 'tent audit salt', '--json']).stdout
    );
    assert.ok(rout.l3_units.picked.some((e) => e.unit.name === 'tent-audit'));
    assert.ok(rout.l3_units.picked.some((e) => e.source.includes('Courts Commerce Reference') || e.source.includes('Court Commerce Reference')));
    const mainUnit = rout.l3_units.picked.find((e) => e.unit.name === 'tent-audit');
    assert.equal(mainUnit.detail.plot_points.length, 3);
    assert.ok(mainUnit.siblings.some((s) => s.name === 'court-cleanup'));
    assert.ok(rout.l3_units.evaluations.some((ev) => ev.impact_check.includes('governor behind the salt office')));
    assert.ok(rout.l3_units.evaluations.some((ev) => ev.role_check.includes('Mara Vane')));
    assert.ok(rout.l3_units.evaluations.some((ev) => ev.scene_check.includes('Never expose the governor early')));
    assert.match(rout.cross_chapter_rhythm, /two pressure chapters/);

    const rrev = runNode(LONG_RECALL, ['--stage', 'revise', '--project', book, '--chapter', '1', '--query', 'signature seal audit']);
    assert.equal(rrev.status, 0, rrev.stderr);
    assert.match(rrev.stdout, /Opening retention and emotional pattern comparison/);
    assert.match(rrev.stdout, /Style reference data/);
    assert.match(rrev.stdout, /Dialogue tone, within-chapter emotional shifts, and pitfalls/);
    assert.match(rrev.stdout, /Standout lines and emotional polish reference/);
    assert.match(rrev.stdout, /wax seal is wrong/);

    const rdraft = runNode(LONG_RECALL, ['--stage', 'draft', '--project', book, '--chapter', '1', '--query', 'signature seal']);
    assert.equal(rdraft.status, 0, rdraft.stderr);
    assert.match(rdraft.stdout, /Same-genre source excerpts/);
    assert.match(rdraft.stdout, /Pacing anchors and pitfalls/);
    assert.doesNotMatch(rdraft.stdout, /Standout lines and emotional polish reference/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('long architect brief and writer prompt injection', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-long-build-'));
  try {
    const { book, bench } = makeLongFixture(tmp, { sameGenre: true });

    const bw = JSON.parse(runNode(LONG_ARCHITECT, ['--project', book, '--task', 'world']).stdout);
    const bwTxt = fs.readFileSync(bw.brief, 'utf8');
    assert.match(bwTxt, /Character contrast and role reference/);
    assert.match(bwTxt, /cold audit machine/);
    assert.match(bwTxt, /Power system and world hierarchy reference/);
    assert.match(bwTxt, /How the book advances by stage/);

    const bv = JSON.parse(runNode(LONG_ARCHITECT, ['--project', book, '--task', 'volume', '--volume', '1']).stdout);
    const bvTxt = fs.readFileSync(bv.brief, 'utf8');
    assert.match(bvTxt, /Foreshadowing layout reference/);
    assert.match(bvTxt, /BF-01/);
    assert.match(bvTxt, /How the book advances by stage/);

    const bo = JSON.parse(runNode(LONG_ARCHITECT, ['--project', book, '--task', 'outline', '--chapters', '1-3']).stdout);
    const boTxt = fs.readFileSync(bo.brief, 'utf8');
    assert.match(boTxt, /Key beats inside:/);
    assert.match(boTxt, /Next linked plot unit "court-cleanup"/);
    assert.match(boTxt, /Check three things before borrowing/);
    assert.match(boTxt, /Primary benchmark cross-chapter emotional rhythm reference/);

    const bwp = runNode(LONG_WRITER, ['--project', book, '--chapter', '1']);
    assert.equal(bwp.status, 0, bwp.stderr);
    assert.match(bwp.stdout, /Primary benchmark "Iron Ledger Benchmark" pitfalls and craft notes/);
    assert.doesNotMatch(bwp.stdout, /Standout lines and emotional polish reference/);
    assert.doesNotMatch(bwp.stdout, /Within-chapter emotional shifts/);
    assert.match(bwp.stdout, /Reaction layer: First \(clerk: shock then steady\) → Second \(captain: confrontation\) → Third \(crowd: uproar\)|Reaction layer/);
    assert.doesNotMatch(bwp.stdout, /Secondary secrets must never leak/);
    assert.match(bwp.stdout, /Hard writing floor/);
    assert.match(bwp.stdout, /timeline day arithmetic/i);

    // Relaxed paragraph rule appears when the profile sets Paragraph rhythm: relaxed
    const profile = path.join(book, 'settings', 'genre-positioning.md');
    fs.appendFileSync(profile, '\n- Paragraph rhythm: relaxed\n');
    const relaxed = runNode(LONG_WRITER, ['--project', book, '--chapter', '1']);
    assert.equal(relaxed.status, 0, relaxed.stderr);
    assert.match(relaxed.stdout, /paragraphs up to ~60 words/);
    assert.ok(bench);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('long cross-genre isolation and graceful degradation', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-long-compat-'));
  try {
    const { book } = makeLongFixture(path.join(tmp, 'cross'), { sameGenre: false });
    const rDraft = JSON.parse(runNode(LONG_RECALL, ['--stage', 'draft', '--project', book, '--chapter', '1', '--json']).stdout);
    assert.equal(rDraft.cross_genre, true);
    assert.equal(rDraft.prose_slices, null);
    assert.deepEqual(rDraft.golden_quotes, []);
    assert.ok(rDraft.plot_recall && rDraft.plot_recall.text.includes('EM-001'));

    const bwpCross = runNode(LONG_WRITER, ['--project', book, '--chapter', '1']);
    assert.equal(bwpCross.status, 0, bwpCross.stderr);
    assert.doesNotMatch(bwpCross.stdout, /Standout lines and emotional polish reference/);
    assert.match(bwpCross.stdout, /Core scene information reveal/);
    assert.doesNotMatch(bwpCross.stdout, /Secondary secrets must never leak/);

    const { book: legBook } = makeLongFixture(path.join(tmp, 'legacy'), { sameGenre: true, legacy: true });
    for (const stg of ['world', 'opening', 'volume', 'outline', 'draft', 'revise']) {
      const res = runNode(LONG_RECALL, ['--stage', stg, '--project', legBook, '--chapter', '1', '--chapters', '1-3']);
      assert.equal(res.status, 0, `${stg} failed: ${res.stderr}`);
    }
    const bwpLeg = runNode(LONG_WRITER, ['--project', legBook, '--chapter', '1']);
    assert.equal(bwpLeg.status, 0, bwpLeg.stderr);
    assert.doesNotMatch(bwpLeg.stdout, /Standout lines and emotional polish reference/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('long writer prompt uses word-based continuity and paragraph rules', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-rhythm-'));
  try {
    const { book } = makeLongFixture(tmp, { sameGenre: true });
    const bwp = runNode(LONG_WRITER, ['--project', book, '--chapter', '1']);
    assert.equal(bwp.status, 0, bwp.stderr);
    assert.match(bwp.stdout, /most paragraphs 1–2 sentences, average 20–40 words/);
    assert.match(bwp.stdout, /check cross-chapter continuity and hard errors/i);
    assert.match(bwp.stdout, /timeline day arithmetic/);
    assert.match(bwp.stdout, /limited POV, on-stage cast, and place\/era\/profession common sense/);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

function makeShortFixture(tmpDir, { sameGenre = true } = {}) {
  const project = path.join(tmpDir, 'short-stories', 'Family Feast');
  const bench = path.join(project, 'benchmarks', 'Family Feast Benchmark');
  writeFile(
    path.join(project, 'setting.md'),
    '# Setting\n## Reference books\n| Book | Main / Secondary reference | Same genre / different genre | Techniques to learn |\n' +
      '|---|---|---|---|\n' +
      `| Family Feast Benchmark | Main reference | ${sameGenre ? 'Same genre' : 'Different genre'} | pressure and payoff |\n`
  );
  writeFile(
    path.join(bench, '_meta.json'),
    JSON.stringify(
      {
        version: '2.1',
        word_count: 7500,
        genre_detected: 'family-drama',
        structure_counts: { beats: 5, hooks: 6, reversal_type: 'Information Reversal' },
        voice_metrics: {
          median_para_words: 18,
          single_sentence_para_rate: 0.85,
          dialogue_ratio: 0.35,
          first_dialogue_word: 16,
          hook_rate: 0.75,
          paywall_ratio: 0.38,
          ending_type: 'Clean Reckoning',
        },
      },
      null,
      2
    )
  );
  writeFile(
    path.join(bench, 'breakdown-report.md'),
    '# Breakdown Report: Family Feast Benchmark\n\n## Story Core\n' +
      '**One-liner**: a daughter exposes a rigged inheritance at the family dinner\n' +
      '**Core emotional movement**: public humiliation forces a signature -> quiet evidence gathering -> public audit\n' +
      '**Classic 80**: family dinner pressure escalates through public shaming\n' +
      '**Innovation 20**: a twelve-year bank audit replaces the old deed\n\n' +
      '## Structure Breakdown\n| Section | Range | Function |\n|---|---|---|\n| Opening | 0-200 | public bet |\n| Payoff | 3800-4200 | evidence card |\n\n' +
      '## A. Emotional Curve\nCurve: tension to release.\n\n' +
      '## B. Burst Analysis\n| Dimension | Analysis |\n|---|---|\n| Setup | Twelve years of transferred wages |\n| Climax | Public projection of the bank audit |\n\n' +
      '## C. Expectation Analysis\n| Section | Expectation | Status |\n|---|---|---|\n| Free | When does she expose the audit? | Suspended |\n\n' +
      '## D. Hooks and Paywall Breakpoints\nPaywall breakpoint: end of Section 4 (38%).\n\n' +
      '## Reversal Analysis\n**Reversal type**: Information Reversal\n' +
      '- Setup clue: the mother refuses to show the contract | True reveal: public bank audit and legal freeze | Timing: at 65% the room turns |\n\n' +
      '## Character Analysis\n| Character | Role | Tags | Arc | Signature line |\n|---|---|---|---|---|\n' +
      '| Nora | Protagonist | quiet auditor | stops the loss | "Let us audit the account first." |\n' +
      '| Helen | Antagonist | loud pressure source | loses the pension | "Why talk money at a family meal?" |\n\n' +
      '## B. Opening Analysis\n| Dimension | Analysis |\n|---|---|\n| Opening mode | dialogue bomb with the inheritance bet |\n| First line | conflict in sentence one |\n\n' +
      '## C. Ending Analysis\n| Dimension | Analysis |\n|---|---|\n| Ending type | Clean Reckoning |\n| Callback | the confiscated old key returns |\n\n' +
      '## Core Mechanics\n- Twelve-year family ledger audit.\n\n' +
      '## Main Structure\nOpening pressure -> evidence card -> public reckoning.\n\n' +
      '## Reusable Structures\n1. Public proof reversal at a family dinner.\n'
  );
  writeFile(
    path.join(bench, 'plot-beats.md'),
    '## Plot Units\n| Unit ID | Where in the story | Nodes | How it develops | Payoff or twist | Story progression | Characters needed | Setting and premise |\n' +
      '|---|---|---|---|---|---|---|---|\n' +
      '| U1 | Opening | N1 | Dinner demand -> quiet refusal -> hidden audit clue | pressure setup | stakes set | loud relative and partner | family dinner |\n' +
      '| U2 | Paywall | N2 | Relatives change the lock -> Nora shows the bank freeze | evidence card | escape cut off | notary witness | family house |\n' +
      '| U3 | Ending | N3 | False debt claim -> public audit -> mutual blame | clean reckoning | assets recovered | neutral witness | family hearing |\n\n' +
      '## Plot Chains\n| Chain ID | Chain Name | Segments Included | Splittable | Escalation and handoff |\n' +
      '|---|---|---|---|---|\n' +
      '| SC-01 | Audit reversal | U1 -> U2 -> U3 | inseparable | Each proof forces a harsher counterattack |\n'
  );
  writeFile(
    path.join(bench, 'writing-techniques.md'),
    '# Writing Techniques\n\n## Source Voice Slices\n**Slice 1 | Opening hook**\n> "Sign here before anyone touches the rice."\n- Rhythm note: clipped pressure line\n\n' +
      '**Slice 2 | Conflict retort**\n> "I will sign after the account is read."\n\n' +
      '**Slice 3 | Climax payoff**\n> "This page shows every transfer for twelve years."\n\n' +
      '## Core Techniques Breakdown\n- Short retort after long pressure.\n'
  );
  writeFile(
    path.join(bench, 'summary.md'),
    '# Summary\n## Book Summary\n- A family dinner turns into a public audit.\n'
  );
  return { project, bench };
}

test('short pipeline recall: plan, draft, and cross-genre isolation', () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'pipe-short-'));
  try {
    const { project } = makeShortFixture(tmp, { sameGenre: true });
    const planRes = runNode(SHORT_RECALL, ['--stage', 'plan', '--project', project, '--json']);
    assert.equal(planRes.status, 0, planRes.stderr);
    const plan = JSON.parse(planRes.stdout);
    assert.equal(plan.found, true);
    assert.equal(plan.meta.same_genre, true);
    assert.match(plan.sections.story_core_fields.hook_model, /public humiliation forces a signature/);
    assert.equal(plan.plot_units.length, 3);
    assert.equal(plan.plot_chains.length, 1);
    assert.match(plan.sections.plot_chains, /Inseparable/);

    const draftRes = runNode(SHORT_RECALL, ['--stage', 'opening', '--project', project, '--json']);
    assert.equal(draftRes.status, 0, draftRes.stderr);
    const draft = JSON.parse(draftRes.stdout);
    assert.equal(draft.same_genre, true);
    assert.equal(draft.use_benchmark_slice, true);
    assert.ok(draft.stage_plot_units.length <= 1);
    assert.ok(draft.stage_plot_units.some((u) => u.id === 'U1'));
    assert.ok(draft.golden_quotes.length <= 2);

    const draftTxt = runNode(SHORT_RECALL, ['--stage', 'opening', '--project', project]);
    assert.equal(draftTxt.status, 0, draftTxt.stderr);
    assert.match(draftTxt.stdout, /## Source Excerpt|## Source excerpt/i);
    assert.match(draftTxt.stdout, /## This Segment's Conflict and Hook/);

    const crossProject = path.join(tmp, 'cross', 'short-stories', 'Family Feast');
    makeShortFixture(path.join(tmp, 'cross'), { sameGenre: false });
    const crossRes = runNode(SHORT_RECALL, ['--stage', 'opening', '--project', crossProject, '--json']);
    assert.equal(crossRes.status, 0, crossRes.stderr);
    const cross = JSON.parse(crossRes.stdout);
    assert.equal(cross.same_genre, false);
    assert.equal(cross.use_benchmark_slice, false);
    assert.equal(cross.slice, null);
    assert.deepEqual(cross.golden_quotes, []);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
