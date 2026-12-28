import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import test from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(__dirname, '..');
const measureScript = path.join(repoRoot, 'skills/story-short-analyze/scripts/measure-short-metrics.js');
const validateScript = path.join(repoRoot, 'skills/story-short-analyze/scripts/validate-short-output.js');

function runNode(scriptPath, args) {
  return spawnSync(process.execPath, [scriptPath, ...args], {
    cwd: repoRoot,
    encoding: 'utf8',
  });
}

function makeTmpDir(prefix) {
  return fs.mkdtempSync(path.join(os.tmpdir(), prefix));
}

const sliceBody =
  'I dropped the notarized deed on the glass table and let every relative in the room read the date stamped in red ink before I spoke. My aunt reached for the page, then stopped when my grandmother leaned forward. The laughter stopped one voice at a time, and the only sound left was the clock above the fireplace ticking through the long silence. I folded my hands and waited for someone to ask the question they all wanted answered.';

function writeFullValidDir(root, { includeOptional = true, genre = 'family-drama' } = {}) {
  fs.mkdirSync(path.join(root, 'source'), { recursive: true });
  fs.writeFileSync(
    path.join(root, 'source', 'original.txt'),
    '### 1.\nThe opening conflict begins on the first line.\n\n### 2.\nThe stakes rise.\n',
    'utf8',
  );

  fs.writeFileSync(
    path.join(root, 'breakdown-report.md'),
    [
      '# Breakdown Report: The Deed',
      '',
      '### Story Core',
      '**Setting**: A family reunion turns into an inheritance dispute.',
      '**Conflict**: The protagonist is pressured to sign away her claim.',
      '**Core Action**: She produces the recorded deed in public.',
      '**Higher Compensation**: She keeps the house and gains independence.',
      '**One-liner**: A disowned daughter returns with proof and settles the family debt in one afternoon.',
      '**Core emotional movement**: public humiliation → quiet evidence gathering → public reversal → clean reckoning.',
      '**Classic 80**: family inheritance conflict with a hidden document and public comeuppance.',
      '**Innovation 20**: the dispute turns on a notarized date rather than a confession.',
      '',
      '### Structure Breakdown',
      '| Beat | Word range | Share | Function | Corresponding section |',
      '|---|---|---|---|---|',
      '| Opening hook | 0-120 | 4% | pressure begins immediately | Section 1 |',
      '| Setup and pressure | 121-3200 | 40% | family pressure escalates | Sections 1-3 |',
      '| Paywall cliffhanger (serial only) | 3201-3600 | 5% | evidence is almost revealed | Section 3 |',
      '| Escalating counterattacks and reversals | 3601-6400 | 38% | public reversal | Sections 4-6 |',
      '| Clean reckoning and closure | 6401-7200 | 13% | deed read and family settles | Sections 7-8 |',
      '',
      '### Five-Dimensional Evaluation',
      '| Dimension | Observations |',
      '|---|---|',
      '| Opening hook and entry | The first line starts the argument. |',
      '',
      '### Reusable Structures',
      '1. **Evidence-first reversal**: quiet proof turns public pressure around — Applicable subgenre: family-drama — Failure condition: weak setup — Do not copy: names or objects.',
      '',
    ].join('\n'),
    'utf8',
  );

  const nodesBase = [
    '# Plot Beats',
    '',
    'N1 **The reunion starts with an insult**: Location Section 1, ~120 words | Function Conflict | Emotion Anger/Indignation·entry | Involves Harper, Lena | Technique dialogue bomb',
    '> "Sign it, or you are no longer family."',
    '',
    'N2 **The deed appears**: Location Section 3, ~320 words | Function Information | Emotion Shock/Reversal·charging | Involves Harper, Lena | Technique evidence reveal',
    '> The red stamp was older than every signature in the room.',
    '',
    'N3 **The family settles the account**: Location Section 8, ~180 words | Function Turn | Emotion Satisfaction/Vindication·climax | Involves Harper | Technique public reversal',
    '> "Read the date out loud."',
    '',
  ];
  if (includeOptional) {
    nodesBase.push(
      '## Plot Units and Plot Chains',
      '',
      '### Plot Units',
      '| Unit ID | Where in the story | Contained nodes | How it develops | Payoff or reversal | Story progression | Characters needed | Setting and premise |',
      '|---|---|---|---|---|---|---|---|',
      '| U1 | Opening | N1 | The family pressures Harper to sign. | Information reversal | Harper learns the deed was recorded years ago. | Harper and Lena | Family dinner table |',
      '| U2 | Counterattack | N2–N3 | Harper reveals the deed and the family backs down. | Public face-slap | Harper keeps the house and the family loses leverage. | Harper, Lena, witnesses | Family home with documents |',
      '',
      '### Plot Chains',
      '| Chain ID | Chain name | Units included | Splittable | How the units connect and escalate |',
      '|---|---|---|---|---|',
      '| C1 | Reunion to reckoning | U1 → U2 | inseparable | The dinner pressure sets up the public evidence reveal. |',
      '',
    );
  }
  fs.writeFileSync(path.join(root, 'plot-beats.md'), nodesBase.join('\n'), 'utf8');

  const craftLines = [
    '# Writing Techniques',
    '',
    '#### Quantitative Voice Metrics',
    '| Metric | Measured value | Note |',
    '|---|---|---|',
    '| Total words | 7200 words | 8 sections |',
    '| Median paragraph length | 18 words | Vertical short paragraphs |',
    '',
    '#### Source Voice Slices',
    '**Slice 1 | Opening Hook** (location: Section 1, ~90 words)',
    `> ${sliceBody}`,
    '- Rhythm note: The first line opens directly on conflict.',
    '',
    '**Slice 2 | Dialogue Clash** (location: Section 3, ~90 words)',
    `> ${sliceBody}`,
    '- Rhythm note: Short replies keep the pressure moving.',
    '',
    '**Slice 3 | Climax Payoff** (location: Section 8, ~90 words)',
    `> ${sliceBody}`,
    '- Rhythm note: The public reveal lets witnesses react.',
    '',
    '#### Core Techniques Breakdown',
    '| Dimension | Location | Practical method |',
    '|---|---|---|',
    '| Dialogue power flip | Section 3 | Let the pressured character answer with one concrete fact. |',
    '',
    '**Technique total**: 5 items | Core Techniques Top 3: fact-first reversal / terse dialogue / witness reaction',
    '',
  ];
  if (includeOptional) {
    craftLines.push(
      '#### Memorable Lines and Standout Dialogue',
      '| Where to use | Source line (location) | Why it catches readers | How to adapt (never copy) |',
      '|---|---|---|---|',
      '| Opening Hook | "Sign it, or you are no longer family." (Section 1) | Threat lands in one line. | Use a concrete condition with a family stake. |',
      '| Argument Pushback | "Read the date out loud." (Section 3) | Turns the pressure back on the pressurer. | Ask the room to verify the evidence aloud. |',
      '| Climax Payoff | "The house was never yours to give." (Section 8) | Public reversal with real cost. | Replace the asset and the relationship. |',
      '',
      '#### Core Scene Information Progression',
      '| Scene (chapter/section) | Signal / anomaly | Misread or first reaction | Pressure / block | Reveal and second reaction |',
      '|---|---|---|---|---|',
      '| Section 3 · Table confrontation | An old red stamp appears on the deed | Lena laughs it off | Relatives demand a signature now | Harper reads the recorded date; the room goes quiet |',
      '',
    );
  }
  craftLines.push(
    '#### Pitfalls (Do Not Imitate)',
    '- Do not let the ending summarize the reckoning as a news report.',
    '',
  );
  fs.writeFileSync(path.join(root, 'writing-techniques.md'), craftLines.join('\n'), 'utf8');

  const meta = {
    version: '2.1',
    word_count: 7200,
    genre_detected: genre,
    created_at: '2026-12-04T07:30:00Z',
    stages_completed: [2, 3, 4, 5, 6],
    last_stage_in_progress: null,
    structure_counts: {
      beats: 5,
      hooks: 4,
      setup_clues: 2,
      character_archetypes: 2,
      reusable_structures: 2,
      reversal_type: 'Information Reversal',
      ...(includeOptional ? { plot_units: 2, plot_chains: 1, golden_quotes: 3 } : {}),
    },
    voice_metrics: {
      median_para_words: 18,
      single_sentence_para_rate: 0.8,
      dialogue_ratio: 0.32,
      first_dialogue_word: 24,
      hook_rate: 0.75,
      ...(includeOptional ? { paywall_ratio: 0.4 } : {}),
      ending_type: 'Clean Reckoning',
    },
  };
  fs.writeFileSync(path.join(root, '_meta.json'), JSON.stringify(meta, null, 2), 'utf8');
}

test('measure-short-metrics measures English word-based sections, paragraphs, dialogue, POV, and optional paywall', () => {
  const tmp = makeTmpDir('short-metrics-test-');
  try {
    const body = '"You really thought I would sign?" I put the papers down and smiled.\nThe room went silent while my aunt stared at the stamp.\n'.repeat(12);
    const numeric = path.join(tmp, 'numeric.md');
    fs.writeFileSync(numeric, Array.from({ length: 10 }, (_, i) => `### ${i + 1}.\n\n${body}`).join('\n'), 'utf8');
    const r1 = runNode(measureScript, ['--json', numeric]);
    assert.equal(r1.status, 0, r1.stderr);
    const m1 = JSON.parse(r1.stdout);
    assert.equal(m1.section_count, 10);
    assert.equal(m1.section_style, 'numeric-heading');
    assert.ok(m1.total_words > 0);
    assert.equal(m1.opening_window.has_dialogue_in_opening, true);
    assert.equal(m1.dialogue.first_dialogue_word, 1);
    assert.equal(m1.pov.label, 'First person (“I”)');
    assert.ok(m1.voice_metrics_skeleton.median_para_words > 0);

    const paywall = runNode(measureScript, ['--json', '--paywall-section', '4', numeric]);
    assert.equal(paywall.status, 0, paywall.stderr);
    const mp = JSON.parse(paywall.stdout);
    assert.equal(mp.paywall.valid, true);
    assert.ok(mp.paywall.word_ratio >= 0.35 && mp.paywall.word_ratio <= 0.45);
    const noPaywall = JSON.parse(r1.stdout);
    assert.equal(noPaywall.paywall, undefined);

    for (const marker of ['### Section 1', '### Chapter 1']) {
      const file = path.join(tmp, `${marker.replace(/\W+/g, '-')}.md`);
      fs.writeFileSync(file, `${marker}\n${body}\n### Section 2\n${body}\n### Chapter 3\n${body}\n`, 'utf8');
      const res = runNode(measureScript, ['--json', file]);
      assert.equal(res.status, 0, res.stderr);
      const parsed = JSON.parse(res.stdout);
      assert.equal(parsed.section_count, 3, marker);
    }

    const scare = path.join(tmp, 'scare.txt');
    fs.writeFileSync(scare, 'Everyone called my aunt a "saint", which made me laugh.\n\n"Fine, read it yourself," I said.\n', 'utf8');
    const ms = JSON.parse(runNode(measureScript, ['--json', scare]).stdout);
    assert.ok(ms.dialogue.first_dialogue_word > 10, 'scare quotes must not set the first dialogue word');

    const noHeadings = path.join(tmp, 'no-headings.txt');
    fs.writeFileSync(noHeadings, 'First paragraph with several clear words.\n\nSecond paragraph.\n\nThird paragraph.\n', 'utf8');
    const mn = JSON.parse(runNode(measureScript, ['--json', noHeadings]).stdout);
    assert.equal(mn.section_count, 0);
    assert.equal(mn.section_style, 'none');
    assert.equal(mn.paragraphs.count, 3);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});

test('validate-short-output passes English outputs, skips optional sections, and blocks malformed tables', () => {
  const tmp = makeTmpDir('short-validate-test-');
  try {
    const fullDir = path.join(tmp, 'full');
    writeFullValidDir(fullDir);
    const vFull = JSON.parse(runNode(validateScript, ['--json', fullDir]).stdout);
    assert.equal(vFull.ok, true, JSON.stringify(vFull));
    assert.deepEqual(vFull.errors, []);
    assert.deepEqual(vFull.warnings, []);

    const legacyDir = path.join(tmp, 'without-optional');
    writeFullValidDir(legacyDir, { includeOptional: false });
    const vLegacy = JSON.parse(runNode(validateScript, ['--json', legacyDir]).stdout);
    assert.equal(vLegacy.ok, true, JSON.stringify(vLegacy));

    const unknownDir = path.join(tmp, 'unknown-genre');
    writeFullValidDir(unknownDir, { genre: 'unclassified' });
    const vUnknown = JSON.parse(runNode(validateScript, ['--json', unknownDir]).stdout);
    assert.equal(vUnknown.ok, true, JSON.stringify(vUnknown));

    const badGenreDir = path.join(tmp, 'bad-genre');
    writeFullValidDir(badGenreDir, { genre: 'cozy-mystery' });
    const vBadGenre = JSON.parse(runNode(validateScript, ['--json', badGenreDir]).stdout);
    assert.equal(vBadGenre.ok, false);
    assert.ok(vBadGenre.errors.some((e) => e.includes('genre_detected')));

    const badQuoteDir = path.join(tmp, 'bad-quote');
    writeFullValidDir(badQuoteDir);
    const craftPath = path.join(badQuoteDir, 'writing-techniques.md');
    fs.writeFileSync(craftPath, fs.readFileSync(craftPath, 'utf8').replace('| Opening Hook |', '| Random Tag |'), 'utf8');
    const vBadQuote = JSON.parse(runNode(validateScript, ['--json', badQuoteDir]).stdout);
    assert.equal(vBadQuote.ok, false);
    assert.ok(vBadQuote.errors.some((e) => e.includes('invalid scene tags')));

    const badUnitDir = path.join(tmp, 'bad-unit');
    writeFullValidDir(badUnitDir);
    const nodesPath = path.join(badUnitDir, 'plot-beats.md');
    fs.writeFileSync(nodesPath, fs.readFileSync(nodesPath, 'utf8').replace('| Opening |', '| Random Zone |'), 'utf8');
    const vBadUnit = JSON.parse(runNode(validateScript, ['--json', badUnitDir]).stdout);
    assert.equal(vBadUnit.ok, false);
    assert.ok(vBadUnit.errors.some((e) => e.includes('invalid position tags')));

    const dupSliceDir = path.join(tmp, 'dup-slice');
    writeFullValidDir(dupSliceDir);
    const dupCraftPath = path.join(dupSliceDir, 'writing-techniques.md');
    fs.writeFileSync(
      dupCraftPath,
      fs.readFileSync(dupCraftPath, 'utf8').replace('**Slice 3 | Climax Payoff**', '**Slice 1 | Duplicate Slice**'),
      'utf8',
    );
    const vDupSlice = JSON.parse(runNode(validateScript, ['--json', dupSliceDir]).stdout);
    assert.equal(vDupSlice.ok, false);
    assert.ok(vDupSlice.errors.some((e) => e.includes('distinct slices 1, 2, and 3')));

    const fenceDir = path.join(tmp, 'fenced-slice');
    writeFullValidDir(fenceDir);
    const fenceCraft = path.join(fenceDir, 'writing-techniques.md');
    const original = fs.readFileSync(fenceCraft, 'utf8');
    fs.writeFileSync(fenceCraft, original.replace(`**Slice 1 | Opening Hook** (location: Section 1, ~90 words)\n> ${sliceBody}`, `**Slice 1 | Opening Hook**\n\`\`\`\n${sliceBody}\n\`\`\``), 'utf8');
    const vFence = JSON.parse(runNode(validateScript, ['--json', fenceDir]).stdout);
    assert.equal(vFence.ok, false);
    assert.ok(vFence.errors.some((e) => e.includes('blockquote')));

    const badMetaDir = path.join(tmp, 'bad-meta');
    writeFullValidDir(badMetaDir);
    const metaPath = path.join(badMetaDir, '_meta.json');
    const badMeta = JSON.parse(fs.readFileSync(metaPath, 'utf8'));
    badMeta.structure_counts.plot_units = -1;
    badMeta.voice_metrics.paywall_ratio = 1.5;
    fs.writeFileSync(metaPath, JSON.stringify(badMeta, null, 2), 'utf8');
    const vBadMeta = JSON.parse(runNode(validateScript, ['--json', badMetaDir]).stdout);
    assert.equal(vBadMeta.ok, false);
    assert.ok(vBadMeta.errors.some((e) => e.includes('plot_units')));
    assert.ok(vBadMeta.errors.some((e) => e.includes('paywall_ratio')));
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
});
