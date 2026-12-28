#!/usr/bin/env node
'use strict';
/**
 * build_architect_brief.js — assembles the story-architect task brief from flow manuals, templates,
 * genre packs, and volume-outline slices for setup, volume outlining, and chapter outlines.
 *
 * Usage:
 *   node build_architect_brief.js --project <book dir> --task world|volume|outline [--volume N] [--chapters A-B] [--rules-only]
 * Exit: 0 = written; 2 = argument or material missing.
 */

const fs = require('node:fs');
const path = require('node:path');
const { parse: parseVolume, sliceArc, stripRetired, unitChapterRange } = require('./outline_view.js');
const {
  selectedGenreCards,
  isPrimaryBenchmarkCrossGenre,
  sliceGenrePack,
  findPrimaryBenchmarkDir,
  findSecondaryBenchmarkDirs,
  benchmarkRegistry,
  extractBenchmarkSceneProgression,
  extractBenchmarkPlotRecall,
  extractBenchmarkStyleMetrics,
  extractBenchmarkEmotionAlternation,
  extractSecondaryBenchmarkHints,
} = require('./build_writer_prompt.js');
const {
  parseBenchmarkPlotCatalog,
  extractL1Skeleton,
  extractL2Opening,
  extractL4Assets,
  recallL3UnitsAndChains,
} = require('./recall_long_benchmark.js');
const {
  isFile,
  isDir,
  pad3,
  readText,
  readBenchmarkStructure,
  escapeRegExp,
  cleanOne,
  extractMarkdownSection,
  cleanBulletLines,
  trimCap,
  formatTableCompact,
} = require('./long_write_utils.js');

const SKILL_ROOT = path.resolve(__dirname, '..');
const REFERENCES = path.join(SKILL_ROOT, 'references');
const WORK_DIR = ['.story', 'work', 'planning'];
const FENCE_OPEN_RE = /^[ ]{0,3}(`{3,}|~{3,})([^\n]*)$/;
const FENCE_TAG_RE = /(?:^|\s)template=(\S+)/;

const BENCHMARK_REF = ['benchmark-recall.md', null, '`settings/genre-positioning.md` "Benchmark Register" lists a benchmark book or >= 2 benchmarks'];
const CONDITIONAL = {
  world: [BENCHMARK_REF],
  volume: [BENCHMARK_REF],
  outline: [BENCHMARK_REF],
};
const TEMPLATE_TARGETS = {
  'genre-positioning': 'settings/genre-positioning.md',
  synopsis: 'settings/synopsis.md',
  relationships: 'settings/relationships.md',
  'protagonist-card': 'settings/characters/{Name}.md (protagonist)',
  'supporting-card': 'settings/characters/{Name}.md (supporting)',
  outline: 'outline/outline.md',
  'volume-outline': 'outline/volume-{3-digit}.md',
  'chapter-outline': 'outline/chapter-{3-digit}.md',
  'outlining-notes': '.story/outline-notes/{arc-id}.md',
};
const NEW_ADDITION_TIERS =
  '**Three tiers for new additions** (how to handle missing pieces; judge only whether the next chapter needs to know it existed):\n' +
  '- **Write directly**: micro-connections, passersby, objects, local naming details, one-off dialogue, scene details; no declaration.\n' +
  '- **Add and record**: named supporting characters, factions, reusable location traits, ability forms, rules, scales, new foreshadowing, new relationships or promises, objects left for the protagonist; ' +
  'record in the setting dossier before referencing during planning, write it into prose, and add it to the declaration table.\n' +
  '- **Ask the author first**: new mainline events or reversals, protagonist-edge rules and power tiers, truth or foreshadowing resolution, economic anchors, reader expectations, ' +
  'writing later chapters early, changing outcomes or character decisions already set in the chapter outline, adding mainlines or storylines to a volume outline, touching this volume\'s flagship line or something revealed later, ' +
  'conflicts with existing rules or promises; do not write it into prose, hold it as a candidate during planning, and let the main session ask the author.\n' +
  'When unsure: record-and-add when writing, ask-the-author when resolving.';

class BriefError extends Error {}

function fail(message) {
  throw new BriefError(message);
}

function readReference(name) {
  const filePath = path.join(REFERENCES, name);
  const text = isFile(filePath) ? readText(filePath) : null;
  if (text === null) {
    fail(`ERROR: missing reference: ${filePath}`);
  }
  return text;
}

function headings(text) {
  const found = [];
  let fence = null;
  const lines = text.split('\n');
  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const marker = /^\s{0,3}(`{3,}|~{3,})/.exec(line);
    if (marker) {
      const value = marker[1];
      if (fence === null) {
        fence = value;
      } else if (value[0] === fence[0] && value.length >= fence.length) {
        fence = null;
      }
      continue;
    }
    if (!fence) {
      const match = /^(#{1,6})\s+(.*\S)\s*$/.exec(line);
      if (match) {
        found.push([index, match[1].length, match[2]]);
      }
    }
  }
  return found;
}

function rstrip(str) {
  return str.replace(/\s+$/, '');
}

function section(text, ...names) {
  const lines = text.split('\n');
  const marks = headings(text);
  const parts = [];
  for (const name of names) {
    const hit = marks.findIndex(([, , title]) => title.startsWith(name));
    if (hit < 0) {
      fail(`ERROR: subsection "${name}" not found in reference`);
    }
    const [start, level] = marks[hit];
    const nextMark = marks.slice(hit + 1).find(([, lv]) => lv <= level);
    const end = nextMark ? nextMark[0] : lines.length;
    parts.push(rstrip(lines.slice(start, end).join('\n')));
  }
  return parts.join('\n\n');
}

function stripSubsection(text, name) {
  const lines = text.split('\n');
  const marks = headings(text);
  const hit = marks.findIndex(([, , title]) => title.startsWith(name));
  if (hit < 0) return text;
  const [start, level] = marks[hit];
  const nextMark = marks.slice(hit + 1).find(([, lv]) => lv <= level);
  const end = nextMark ? nextMark[0] : lines.length;
  return rstrip([...lines.slice(0, start), ...lines.slice(end)].join('\n'));
}

function templateBlock(text, tag, source = 'reference') {
  const lines = text.replace(/^\ufeff/, '').replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n');
  const hits = [];
  let index = 0;
  while (index < lines.length) {
    const opened = FENCE_OPEN_RE.exec(lines[index]);
    if (!opened || (opened[1][0] === '`' && opened[2].includes('`'))) {
      index += 1;
      continue;
    }
    const marker = opened[1];
    const found = FENCE_TAG_RE.exec(opened[2]);
    const closeRe = new RegExp(`^[ ]{0,3}${escapeRegExp(marker[0])}{${marker.length},}[ \\t]*$`);
    let end = lines.length;
    for (let row = index + 1; row < lines.length; row += 1) {
      if (closeRe.test(lines[row])) {
        end = row;
        break;
      }
    }
    if (found && found[1] === tag) {
      hits.push(lines.slice(index + 1, end).join('\n'));
    }
    index = end + 1;
  }
  if (hits.length !== 1) {
    const reason = !hits.length ? `template "${tag}" not found` : `template "${tag}" appears ${hits.length} times`;
    fail(`ERROR: ${source}: ${reason}`);
  }
  return hits[0];
}

function templates(name, ...tags) {
  const text = readReference(name);
  const blocks = ['Copy subsection names and field names verbatim; prose scripts and other skills read them by name.'];
  for (const tag of tags) {
    const body = templateBlock(text, tag, name);
    blocks.push(`### ${TEMPLATE_TARGETS[tag] || tag}\n\n\`\`\`markdown\n${body.trim()}\n\`\`\``);
  }
  return blocks.join('\n\n');
}

function conditionalReads(task) {
  const lines = [
    'These references are outside the brief; read them only when the condition is met, skip them otherwise. Do not hunt for flow references not listed here; if benchmark material is missing, stop and name what is missing:',
  ];
  for (const [name, part, when] of CONDITIONAL[task]) {
    const text = readReference(name);
    if (part) {
      section(text, part);
    }
    lines.push(
      `- ${when}: read \`agent-references/${name}\` ${part ? `section "${part}"` : 'in full'}`
    );
  }
  return lines.join('\n');
}

function render(sections, chosen, span, preamble) {
  const out = preamble && preamble.length ? [rstrip(stripRetired(preamble, false).join('\n'))] : [];
  for (const sec of sections) {
    if (!chosen.has(sec)) continue;
    const body =
      /Emotional Arc|Schedule/i.test(sec.title)
        ? sliceArc(sec, span)
        : sec.lines;
    out.push(rstrip(stripRetired(body, false).join('\n')));
  }
  return `${out.join('\n\n')}\n`;
}

function compress(numbers) {
  const spans = [];
  let start = numbers[0];
  for (let i = 0; i < numbers.length; i += 1) {
    const prev = numbers[i];
    const cur = i + 1 < numbers.length ? numbers[i + 1] : null;
    if (cur !== prev + 1) {
      spans.push(start !== prev ? `${start}-${prev}` : `${start}`);
      start = cur;
    }
  }
  return spans.join(', ');
}

function volumeOrderKey(fileName) {
  const m = /^volume-0*(\d+)\.md$/i.exec(fileName);
  return m ? Number(m[1]) : Number.MAX_SAFE_INTEGER;
}

function listVolumeFiles(project) {
  const dir = path.join(project, 'outline');
  let entries;
  try {
    entries = fs.readdirSync(dir);
  } catch {
    return [];
  }
  return entries
    .filter((name) => /^volume-0*\d+\.md$/i.test(name))
    .sort((a, b) => volumeOrderKey(a) - volumeOrderKey(b) || a.localeCompare(b, 'en'))
    .map((name) => path.join(dir, name));
}

function buildTrackingContinuityDigest(project, task, volume) {
  if (!project || (task !== 'volume' && task !== 'outline')) return null;
  const statePath = path.join(project, 'tracking', '_tracking-state.json');
  const ctxPath = path.join(project, 'tracking', 'context.md');
  let state = null;
  if (isFile(statePath)) {
    try {
      const parsed = JSON.parse(readText(statePath) || '');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) state = parsed;
    } catch {
      state = null;
    }
  }
  const lastChapter = state && Number.isInteger(state.last_committed_chapter) ? state.last_committed_chapter : 0;
  if (lastChapter <= 0) {
    if (task === 'volume' && volume && volume >= 2 && isFile(ctxPath)) {
      const rawCtx = readText(ctxPath);
      if (rawCtx && rawCtx.trim()) {
        return {
          label: `Cross-volume continuity handoff (tracking/context.md)`,
          text: trimCap(rawCtx.trim(), 1400),
        };
      }
    }
    return null;
  }

  const lines = [];
  const ctx = state.context && typeof state.context === 'object' ? state.context : {};
  const pos = ctx.position && typeof ctx.position === 'object' ? ctx.position : {};
  const posBits = [
    `Committed through Chapter ${lastChapter}`,
    pos.volume ? `Current volume: ${pos.volume}${pos.volume_start_chapter ? ` (starts at Chapter ${pos.volume_start_chapter})` : ''}` : '',
    pos.story_time ? `Story time: ${pos.story_time}` : '',
    pos.scene ? `Stopped on scene: ${pos.scene}` : '',
  ].filter(Boolean);
  lines.push(`### Current writing progress and stopping point\n- ${posBits.join(' | ')}`);

  const foreshadowObj = state.foreshadow && typeof state.foreshadow === 'object' ? state.foreshadow : {};
  const openForeshadow = [];
  const resolvedIds = [];
  for (const [id, item] of Object.entries(foreshadowObj)) {
    if (!item || typeof item !== 'object') continue;
    if (item.status === 'planted') {
      const target = item.planned_resolution_chapter ? `planned payoff at Chapter ${item.planned_resolution_chapter}` : 'undecided';
      openForeshadow.push(
        `- ${id} (planted ch. ${item.planted_chapter || '?'} | ${target} | ${item.importance || 'medium'}): ${trimCap(item.summary || '', 110)}`
      );
    } else if (item.status === 'paid_off') {
      resolvedIds.push(id);
    }
  }
  if (openForeshadow.length || resolvedIds.length) {
    const fLines = [...openForeshadow.slice(0, 8)];
    if (resolvedIds.length) {
      fLines.push(`- Paid-off foreshadowing (never plant again): ${resolvedIds.join(', ')}`);
    }
    lines.push(`### Foreshadowing handoff list\n${fLines.join('\n')}`);
  }

  const charsObj = state.characters && typeof state.characters === 'object' ? state.characters : {};
  const activeSet = new Set(Array.isArray(ctx.active_character_names) ? ctx.active_character_names : []);
  const charNames = [
    ...[...activeSet].filter((n) => Object.prototype.hasOwnProperty.call(charsObj, n)),
    ...Object.keys(charsObj).filter((n) => !activeSet.has(n)),
  ].slice(0, 6);
  const charLines = [];
  for (const name of charNames) {
    const snap = charsObj[name];
    if (!snap || typeof snap !== 'object') continue;
    const tag = activeSet.has(name) ? '' : ' (off stage)';
    const bits = [
      snap.identity ? trimCap(snap.identity, 50) : '',
      snap.location ? `at ${trimCap(snap.location, 35)}` : '',
      snap.state ? trimCap(snap.state, 80) : '',
    ].filter(Boolean);
    if (bits.length) charLines.push(`- ${name}${tag}: ${bits.join(' | ')}`);
  }
  if (charLines.length) {
    lines.push(`### Core character latest status snapshots\n${charLines.join('\n')}`);
  }

  const constraints = Array.isArray(ctx.long_term_constraints) ? ctx.long_term_constraints.slice(0, 5) : [];
  const risks = Array.isArray(ctx.continuity_risks) ? ctx.continuity_risks.slice(0, 4) : [];
  if (constraints.length || risks.length) {
    const cLines = [
      ...constraints.map((c) => `- [Constraint] ${trimCap(c, 130)}`),
      ...risks.map((r) => `- [Risk] ${trimCap(r, 130)}`),
    ];
    lines.push(`### Long-term constraints and continuity risks\n${cLines.join('\n')}`);
  }

  if (task === 'volume' && volume && volume >= 2) {
    lines.push(
      `### Cross-volume handoff hard checks (Volume ${volume})\n` +
        `- 1. Account for every open foreshadowing item above: state which pay off in Volume ${volume} and which carry to later volumes; never plant paid-off items again.\n` +
        `- 2. Crossing to a new volume must carry at least one old debt, familiar relationship, or open thread; start new arc IDs at \`L${volume}-01\` and continue the first arc's chapter numbers from the last volume's final chapter (currently written through Chapter ${lastChapter}).\n` +
        `- 3. When the first chapter prose of Volume ${volume} is committed to tracking, update \`context.position.volume\` and \`volume_start_chapter\` together.`
    );
  }

  return {
    label:
      task === 'volume' && volume && volume >= 2
        ? `Cross-volume continuity handoff (written through Chapter ${lastChapter}; for Volume ${volume})`
        : `Current writing progress and foreshadowing handoff (written through Chapter ${lastChapter})`,
    text: trimCap(lines.join('\n\n'), 1700),
  };
}

function unitClosures(project, first, last) {
  const found = [];
  const covered = new Set();
  const undeclared = [];
  for (const volumePath of listVolumeFiles(project)) {
    const volumeName = path.basename(volumePath);
    const { lines, sections } = parseVolume(fs.readFileSync(volumePath, 'utf8').replace(/^\ufeff/, ''));
    for (const s of sections) {
      if (s.scope === null && s.unit && /story arc|arc unit/i.test(s.title)) {
        undeclared.push(`${volumeName} "${s.title.trim()}"`);
      }
    }
    if (sections.some((s) => s.scope && (s.kind === null || (s.kind !== 'volume-wide' && s.kind !== 'arc-level' && s.unit === null)))) {
      fail(`ERROR: ${volumeName} heading comments (or legacy Scope lines) are invalid; run outline_view.js --check to fix`);
    }
    const active = sections.filter((s) => s.status !== 'retired');
    const shared = active.filter((s) => s.kind === 'volume-wide' || s.scope === null);
    const units = [...new Set(active.filter((s) => s.unit && s.kind === 'arc-level').map((s) => s.unit))].sort();
    let given = false;
    for (const unit of units) {
      const span = unitChapterRange(active, unit);
      if (!(span && span[0] <= last && span[1] >= first)) continue;
      for (let ch = span[0]; ch <= span[1]; ch += 1) covered.add(ch);
      const live = active.filter((s) => s.unit === unit && s.kind === 'arc-level');
      let text;
      if (given) {
        text = `(Same as the previous arc in this volume; not repeated.)\n\n${render(sections, new Set(live), span, null)}`;
      } else {
        text = render(
          sections,
          new Set([...shared, ...live]),
          span,
          sections.length ? lines.slice(0, sections[0].start) : null
        );
      }
      given = true;
      found.push([
        `${volumeName} · Story arc ${unit} (Chapters ${span[0]}-${span[1]}; outline notes at .story/outline-notes/${unit}.md)`,
        text,
      ]);
    }
  }
  const missing = [];
  for (let n = first; n <= last; n += 1) {
    if (!covered.has(n)) missing.push(n);
  }
  if (missing.length) {
    const hint = undeclared.length
      ? `; these arc headings lack an ID comment (e.g. <!-- L1-01 -->): ${undeclared.join(', ')}`
      : ' (add an ID comment at the end of each arc heading, e.g. "### Arc 1: The Broken Engagement <!-- L1-01 -->", and "Chapter range: Chapters A-B" on its card)';
    const where = !found.length ? 'no arc closure covers' : 'arcs only partially cover';
    fail(
      `ERROR: volume outline ${where} Chapters ${compress(missing)}${hint}; update the volume outline first` +
        ' (`outline_view.js --check --strict` lists all problems)'
    );
  }
  return found;
}

function buildBenchmarkPlanningDigest(project, task, chapters, unitTexts = []) {
  if (!project) return null;
  if (benchmarkRegistry(project) === 'none') return null;
  const primary = findPrimaryBenchmarkDir(project);
  if (!primary) return null;
  const secondaries = findSecondaryBenchmarkDirs(project, 2);
  const crossInfo = isPrimaryBenchmarkCrossGenre(project, primary);
  const blocks = [];
  const pinnedTailBlocks = [];
  const fullReportText = readBenchmarkStructure(path.join(primary.dir, 'breakdown-report.md')) || '';
  const previewReportText = readBenchmarkStructure(path.join(primary.dir, 'quick-preview.md')) || '';
  const reportText = fullReportText || previewReportText;
  const reportSourceLabel = fullReportText ? 'breakdown-report.md' : 'quick-preview.md';
  const avoidLines = cleanBulletLines(extractMarkdownSection(reportText, /^(?:Avoid imitating|Do not imitate|What not to imitate|Mistakes to avoid)/i), 3).map(cleanOne).filter(Boolean);

  if (task === 'world') {
    const l1 = extractL1Skeleton(primary.dir);
    const l2 = extractL2Opening(primary.dir, [1, 3], l1);
    const l4 = extractL4Assets(primary.dir);
    const storylineText = readBenchmarkStructure(path.join(primary.dir, 'plot', 'storylines.md')) || '';
    const frameworkSec =
      extractMarkdownSection(storylineText, /^(?:Story (?:framework|skeleton)|Macro skeleton|Macro framework|Overall skeleton)/i) || storylineText;
    const frameworkLines = formatTableCompact(frameworkSec, 6, 170);
    if (frameworkLines.length || l1.storylines.length || l1.overview.volumes.length) {
      const ovBits = [
        l1.overview.total_chapters || l1.overview.total_words
          ? `- Scale (summary.md): ${[l1.overview.total_chapters && `total chapters ${l1.overview.total_chapters}`, l1.overview.total_words && `total words ${l1.overview.total_words}`].filter(Boolean).join(' | ')}`
          : '',
        ...l1.overview.volumes.slice(0, 3),
        ...frameworkLines,
        ...l1.storylines.slice(0, 3),
      ].filter(Boolean);
      blocks.push(`### Main framework and core selling points (volume scale and multi-line structure | plot/storylines.md)\n${ovBits.join('\n')}`);
    }
    if (l1.stage_skeleton.length) {
      blocks.push(
        `### How the book advances by stage\n${l1.stage_skeleton
          .slice(0, 4)
          .map((s) => s.line)
          .join('\n')}`
      );
    }
    const l2Bits = [
      l2.hook_model ? `- Opening emotional pattern: ${trimCap(l2.hook_model, 160)}` : '',
      l2.classic_80 ? `- Classic 80%: ${trimCap(l2.classic_80, 140)}` : '',
      l2.innovation_20 ? `- New 20%: ${trimCap(l2.innovation_20, 140)}` : '',
      l2.novice_arc ? `- Opening 20-30k-word progression: ${trimCap(l2.novice_arc.line.replace(/^-\s*/, ''), 140)}` : '',
    ].filter(Boolean);
    if (l2Bits.length) {
      blocks.push(`### Opening emotional pattern and 80% classic / 20% new\n${l2Bits.join('\n')}`);
    }
    const coreFindings = cleanBulletLines(
      extractMarkdownSection(reportText, /^(?:Core findings|Early borrowable points)/i),
      3
    )
      .map(cleanOne)
      .filter(Boolean);
    const readerWant = cleanBulletLines(
      extractMarkdownSection(reportText, /^(?:What readers (?:are chasing|chase)|Opening assessment)/i),
      2
    )
      .map(cleanOne)
      .filter(Boolean);
    if (coreFindings.length || readerWant.length) {
      const lines = [
        ...readerWant.map((x) => `- ${fullReportText ? 'What readers chase' : 'Opening assessment'}: ${trimCap(x, 150)}`),
        ...coreFindings.map((x) => `- ${fullReportText ? 'Core finding' : 'Early borrowable'}: ${trimCap(x, 140)}`),
      ];
      blocks.push(`### Reader hook and core findings (${reportSourceLabel})\n${lines.join('\n')}`);
    }
    // Character contrast and role reference (characters/*.md; learn craft only, never copy names/identities)
    if (l4.character_archetypes.length) {
      blocks.push(
        `### Character contrast and role reference (characters/*.md; learn contrast and craft only, never copy names or identities)\n${l4.character_archetypes
          .slice(0, 4)
          .map((a) => `- [${a.role_pos}] ${a.summary}`)
          .join('\n')}`
      );
    }
    // L4 relationship tension abstracts (extractL4Assets reads characters/relationships.md)
    if (l4.relations.length) {
      blocks.push(
        `### Hidden relationship and contrast reference (characters/relationships.md; learn surface-vs-true contrast only, never copy names or identities)\n${l4.relations
          .slice(0, 4)
          .map((line) => trimCap(line, 140))
          .join('\n')}`
      );
    }
    if (l4.golden_finger.length) {
      blocks.push(`### Protagonist-edge mechanics reference (learn feedback rhythm and growth ceiling only; change everything else)\n${l4.golden_finger.join('\n')}`);
    }
    if (l4.world_systems.length) {
      blocks.push(`### Power system and world hierarchy reference (change the system and faction names completely)\n${l4.world_systems.join('\n')}`);
    }
    if (avoidLines.length) {
      pinnedTailBlocks.push(`### Avoid imitating\n- ${trimCap(avoidLines.join('; '), 240)}`);
    }
    if (secondaries.length) {
      pinnedTailBlocks.push(
        `### Secondary benchmark directions (no secondary style)\n${secondaries
          .map((s) => `- "${s.name}" (${s.strength}): ${s.usage || 'single-point structure reference'}`)
          .join('\n')}`
      );
    }
    if (blocks.length || avoidLines.length || secondaries.length) {
      pinnedTailBlocks.push(
        '### Keep and change requirements\n- Keep the 80% classic payoffs same-genre readers buy; add 20% novelty only in the opening hook, character identity, or protagonist-edge play; rewrite all characters, proper names, and beats.'
      );
    }
  } else if (task === 'volume') {
    const l1 = extractL1Skeleton(primary.dir);
    if (l1.stage_skeleton.length) {
      blocks.push(
        `### How the book advances by stage (plot/storylines.md)\n${l1.stage_skeleton
          .slice(0, 5)
          .map((s) => s.line)
          .join('\n')}`
      );
    }
    if (l1.storylines.length) {
      blocks.push(`### Multi-line interweaving structure reference (plot/storylines.md)\n${l1.storylines.slice(0, 4).join('\n')}`);
    }
    const rhythmText = readBenchmarkStructure(path.join(primary.dir, 'plot', 'pacing.md')) || '';
    const overview = cleanBulletLines(extractMarkdownSection(rhythmText, /^(?:Full-book|Whole-book) emotional pacing overview/i), 4).map(cleanOne).filter(Boolean);
    const loops = cleanBulletLines(extractMarkdownSection(rhythmText, /^(?:Loop|Cycle) units/i), 4).map(cleanOne).filter(Boolean);
    const burst = cleanBulletLines(extractMarkdownSection(rhythmText, /^(?:Burst|Climax|Payoff) pacing summary/i), 2).map(cleanOne).filter(Boolean);
    if (overview.length || loops.length || burst.length) {
      const lines = [...overview, ...loops, ...burst].map((x) => `- ${trimCap(x, 150)}`);
      blocks.push(`### Overall pacing and loop cycles (plot/pacing.md)\n${lines.join('\n')}`);
    }
    if (l1.foreshadow_map.length) {
      blocks.push(`### Foreshadowing layout reference (plot/pacing.md)\n${l1.foreshadow_map.slice(0, 5).join('\n')}`);
    }
    // Consume "Plot Chain List" and "Plot Unit List" from plot/README.md (shared with recall_long_benchmark.js)
    const { chains, units } = parseBenchmarkPlotCatalog(primary.dir);
    if (chains.length) {
      const chainLines = chains.slice(0, 5).map((c) => {
        const strong = /strong|locked|inseparable/i.test(c.strength) ? '[INSEPARABLE]' : `[${c.strength || 'standalone'}]`;
        const detailBits = [
          c.escalation ? `Escalation: ${trimCap(c.escalation, 110)}` : '',
          c.handoff ? `Expectation handoff: ${trimCap(c.handoff, 110)}` : '',
        ].filter(Boolean);
        return `- ${c.id} ${c.name} ${strong}: ${c.members}${detailBits.length ? ` (${detailBits.join(' | ')})` : ''}`;
      });
      blocks.push(`### Plot chain list (plot/README.md)\n${chainLines.join('\n')}`);
    }
    if (units.length) {
      const unitLines = units.slice(0, 8).map((u) => {
        const meta = [u.type, u.tags, u.span, u.chain ? `chain:${u.chain}` : '', u.impact ? `state change:${u.impact}` : '']
          .filter(Boolean)
          .join(' | ');
        return `- ${u.file.replace(/\.md$/, '')} (${trimCap(meta, 115)})`;
      });
      blocks.push(`### Plot unit overview (plot/README.md)\n${unitLines.join('\n')}`);
    }
    const emText = readBenchmarkStructure(path.join(primary.dir, 'plot', 'emotion-modules.md')) || '';
    const emHeaders = [...emText.matchAll(/^###\s+(EM-\d+[^\n]*)$/gim)].map((m) => m[1].trim()).slice(0, 6);
    const engineRows = formatTableCompact(extractMarkdownSection(emText, /^Reader needs?/i), 3, 130);
    if (engineRows.length || emHeaders.length) {
      const lines = [...engineRows];
      if (emHeaders.length) lines.push(`- Reusable module cards: ${emHeaders.join('; ')}`);
      blocks.push(`### Reader needs and emotion module index (plot/emotion-modules.md)\n${lines.join('\n')}`);
    }
    if (secondaries.length) {
      pinnedTailBlocks.push(
        `### Secondary benchmark directions (no secondary style)\n${secondaries
          .map((s) => `- "${s.name}" (${s.strength}): ${s.usage || 'local structure reference'}`)
          .join('\n')}`
      );
    }
    if (avoidLines.length) {
      pinnedTailBlocks.push(`### Avoid imitating\n- ${trimCap(avoidLines.join('; '), 240)}`);
    }
    if (blocks.length || avoidLines.length || secondaries.length) {
      pinnedTailBlocks.push(
        '### Plot chain placement and pre-rewrite check\n' +
          '- 1. Place [INSEPARABLE] plot chains in order as a whole; breaking them breaks cause and effect.\n' +
          '- 2. Check the post-arc state change against this volume\'s length (do not burn later rivals, truths, or ability ceilings early).\n' +
          '- 3. Check character setup and setting premises for conflicts with this book; replace material, opponents, and props before placing them in this volume.'
      );
    }
  } else {
    // task === 'outline'
    const first = chapters ? chapters[0] : 1;
    const last = chapters ? chapters[1] : first;
    const l1 = extractL1Skeleton(primary.dir);
    if (first <= 10) {
      const l2 = extractL2Opening(primary.dir, [first, last], l1);
      const goldenLines = [];
      if (l2.hook_model) goldenLines.push(`- Opening emotional pattern: ${trimCap(l2.hook_model, 150)}`);
      if (l2.classic_80 || l2.innovation_20) {
        goldenLines.push(
          `- 80% classic / 20% new: ${[l2.classic_80 && `Classic 80%: ${trimCap(l2.classic_80, 90)}`, l2.innovation_20 && `New 20%: ${trimCap(l2.innovation_20, 90)}`].filter(Boolean).join(' | ')}`
        );
      }
      if (l2.novice_arc) {
        goldenLines.push(`- Opening 20-30k-word progression: ${trimCap(l2.novice_arc.line.replace(/^-\s*/, ''), 150)}`);
      }
      for (const g of l2.golden_chapters) {
        goldenLines.push(`Chapter ${g.chapter} reference:\n${g.text}`);
      }
      if (goldenLines.length) {
        blocks.push(
          `### Primary benchmark golden-three deep breakdown reference (opening emotional pattern and 80% classic / 20% new; learn entry and hook mechanics only, never copy beats)\n${trimCap(goldenLines.join('\n'), 1000)}`
        );
      }
    }
    const queryHint = unitTexts.join('\n');
    const l3 = recallL3UnitsAndChains(primary.dir, secondaries, project, queryHint, [first, last]);
    if (l3.picked.length) {
      const unitBlocks = [];
      const surfacedChains = new Set();
      for (const entry of l3.picked) {
        const u = entry.unit;
        const detail = entry.detail;
        const srcPrefix = entry.source !== 'primary benchmark' ? `[${entry.source}] ` : '';
        unitBlocks.push(
          `- ${srcPrefix}Plot unit "${u.name}" (${[u.type, u.tags].filter(Boolean).join(' · ')}): ${(detail && detail.compact) || trimCap(u.raw, 180)}`
        );
        if (detail && detail.plot_points && detail.plot_points.length) {
          unitBlocks.push(`  ↳ Key beats inside: ${trimCap(detail.plot_points.join(' → '), 240)}`);
        }
        if (entry.chain && !surfacedChains.has(entry.chain.id)) {
          const isStrong = /strong|locked|inseparable/i.test(entry.chain.strength);
          if (isStrong || entry.chain.handoff) {
            surfacedChains.add(entry.chain.id);
            const tag = isStrong ? '[INSEPARABLE]' : `[${entry.chain.strength || 'standalone'}]`;
            const detailBits = [
              entry.chain.escalation ? trimCap(entry.chain.escalation, 110) : '',
              entry.chain.handoff ? `Expectation handoff: ${trimCap(entry.chain.handoff, 110)}` : '',
            ].filter(Boolean);
            unitBlocks.push(
              `  ↳ ${tag} plot chain ${entry.chain.id} "${entry.chain.name}": order ${entry.chain.members}${detailBits.length ? ` (${detailBits.join(' | ')})` : ''}`
            );
            for (const sib of entry.siblings || []) {
              unitBlocks.push(
                `    · Next linked plot unit "${sib.name}" (${sib.span || 'same chain'}): ${trimCap(sib.summary, 80)}${sib.impact ? ` | state change: ${trimCap(sib.impact, 55)}` : ''}`
              );
            }
          }
        }
      }
      if (unitBlocks.length) {
        blocks.push(`### Borrowable benchmark plot units and links for this batch\n${unitBlocks.join('\n')}`);
      }
      if (l3.evaluations.length) {
        const evalLines = l3.evaluations.map(
          (ev) =>
            `- **${ev.unit}**: 1. ${ev.impact_check}; 2. ${ev.role_check}; 3. ${ev.scene_check}; 4. ${ev.chain_policy}`
        );
        blocks.push(`### Check three things before borrowing (plot, character, setting)\n${evalLines.join('\n')}`);
      }
    }
    const plotRecall = extractBenchmarkPlotRecall(primary.dir, first, queryHint, { includeSceneProgression: false });
    if (plotRecall) {
      blocks.push(`### Matched emotion modules and pacing reference for this batch\n${plotRecall.text}`);
    }
    const sceneProgRows = extractBenchmarkSceneProgression(primary.dir, { outlineHint: queryHint, maxItems: 2 });
    if (sceneProgRows.length) {
      const spLines = sceneProgRows.map((s) => `- ${s.scene}: ${trimCap(s.summary, 250)}`);
      blocks.push(`### Primary benchmark core scene information reveal reference (borrow the step-by-step reveal only; never copy beats)\n${spLines.join('\n')}`);
    }
    if (!crossInfo.cross) {
      const styleRaw = readText(path.join(primary.dir, 'style.md')) || '';
      const styleMetrics = extractBenchmarkStyleMetrics(styleRaw);
      const emotionAlt = extractBenchmarkEmotionAlternation(styleRaw);
      if (emotionAlt && emotionAlt.cross) {
        blocks.push(`### Primary benchmark cross-chapter emotional rhythm reference\n- ${emotionAlt.cross}`);
      }
      if (styleMetrics && styleMetrics.titleBaseline) {
        pinnedTailBlocks.push(
          `### Primary benchmark chapter-title style baseline\n- ${styleMetrics.titleBaseline} (keep chapter titles short and punchy: 2-6 words focused on conflict or vivid spoken language; avoid long comma-joined summary titles)`
        );
      }
    }
    const secHints = extractSecondaryBenchmarkHints(project, first, queryHint);
    if (secHints) {
      pinnedTailBlocks.push(`### Secondary benchmark single-point structure reference\n${secHints}`);
    }
    if (avoidLines.length) {
      pinnedTailBlocks.push(`### Avoid imitating\n- ${trimCap(avoidLines.join('; '), 220)}`);
    }
    if (blocks.length || avoidLines.length || secondaries.length || secHints) {
      pinnedTailBlocks.push(
        '### Pre-rewrite conflict check\n- Before borrowing patterns above, check: (1) does the post-scene state change reveal too much too early; (2) do cast and factions clash with this book\'s setup; (3) replace setting and props completely; never copy proper names or event order.'
      );
    }
  }

  if (!blocks.length && !pinnedTailBlocks.length) return null;
  if (crossInfo.cross) {
    pinnedTailBlocks.unshift(
      `### Cross-genre benchmark isolation reminder\n- Primary benchmark "${primary.name}" (${crossInfo.reason}): borrow structure, pacing, and reversal skeleton only; never borrow style, source excerpts, or worldbuilding proper names; book genre pack provides prose voice.`
    );
  }
  const tailText = pinnedTailBlocks.join('\n\n');
  const maxTotal = 7000;
  const primaryBudget = tailText ? Math.max(1400, maxTotal - tailText.length - 2) : maxTotal;
  const primaryText = blocks.length ? trimCap(blocks.join('\n\n'), primaryBudget) : '';
  const combined = [primaryText, tailText].filter(Boolean).join('\n\n');
  return {
    name: primary.name,
    text: combined,
  };
}

function build(task, volume, chapters, project = null, rulesOnly = false) {
  const outside = 'Read only this brief for craft guidance, plus the conditional items at the end whose conditions are met.';
  const matchedCards = selectedGenreCards(project);
  const matchedPack = matchedCards[0]?.[0];
  const secondaryPack = matchedCards[1]?.[0];
  let head;
  let parts;
  if (task === 'world') {
    head =
      '# Task brief: core setting proposal\n\n' +
      'Using the "Core Setup Method" and templates below, write the core setting into files: `settings/genre-positioning.md` (complete what was written during direction setting; leave "Genre Framework" for volume outlining; do not delete the author\'s decisions), ' +
      '`settings/synopsis.md`, `settings/relationships.md`, `settings/characters/{Name}.md` for protagonist and key characters, and `settings/world/{topic}.md` for worldbuilding that affects the whole book. ' +
      'The author\'s decisions live in `settings/genre-positioning.md`; read it first. Whole-book scales such as prices, income, or power tiers fall under "Three tiers for new additions" below: ask the author and offer only 1-2 candidates. ' +
      `Do not write volume outlines or prose. ${outside} After delivery report only: which files you wrote, one sentence each for protagonist and core conflict, and decisions needed from the author (write "none" if none).`;
    const opening = readReference('flow-opening-plan.md');
    parts = [
      ['flow-opening-plan.md (core setup method)', section(opening, 'Core Setup Method')],
      [
        'flow-opening-plan.md (setting and character templates)',
        templates('flow-opening-plan.md', 'genre-positioning', 'synopsis', 'relationships', 'protagonist-card', 'supporting-card'),
      ],
    ];
  } else if (task === 'volume') {
    const label = volume ? `Volume ${volume}` : 'this volume';
    const volName = volume ? `volume-${pad3(volume)}.md` : 'volume-{3-digit}.md';
    head =
      `# Task brief: ${label} outline\n\n` +
      `Deliver only the volume table in \`outline/outline.md\` (if it exists, add only this volume\'s row), \`outline/${volName}\`, ` +
      'and complete "Key turning points" under `Genre Framework` in `settings/genre-positioning.md` (heading `## Genre Framework`; leave other sections unchanged); ' +
      'do not write chapter outlines or prose, and do not create `tracking/`. Read direction, settings, and author decisions from `settings/`. ' +
      `${outside} After delivery report only: which files you wrote, conclusions on the four outlining questions, and decisions needed from the author (write "none" if none).`;
    const opening = readReference('flow-opening-plan.md');
    parts = [
      ['flow-opening-plan.md (volume outlining method)', section(opening, 'Volume Outlining Method')],
      ['flow-opening-plan.md (outline and volume-outline templates)', templates('flow-opening-plan.md', 'outline', 'volume-outline')],
    ];
  } else {
    const [first, last] = chapters;
    head =
      `# Task brief: Chapter ${first}-${last} outlines\n\n` +
      `Deliver only \`outline/chapter-${pad3(first)}.md\` through \`outline/chapter-${pad3(last)}.md\`, plus outline notes (\`.story/outline-notes/{arc-id}.md\`) and necessary setting completions; ` +
      'do not write prose or create `tracking/`. This batch\'s volume-outline story arcs are appended at the end of the brief (already sliced by arc); do not read the whole volume outline. Read settings selectively from `settings/`; ' +
      `${outside} After delivery report only: which files you wrote, one sentence of core event per chapter, and decisions needed from the author (write "none" if none).`;
    const outlineDoc = readReference('flow-outline.md');
    let methodBlock = section(outlineDoc, 'Outlining Method');
    let methodLabel = 'flow-outline.md (outlining method, including first three chapters)';
    if (first > 3) {
      methodBlock = stripSubsection(methodBlock, 'First-Three-Chapters Plan');
      methodLabel = 'flow-outline.md (outlining method)';
    }
    parts = [
      [methodLabel, methodBlock],
      ['flow-outline.md (chapter-outline and outlining-notes templates)', section(outlineDoc, 'Plain-Language Templates for Chapter Outline and Outlining Notes')],
      ['flow-opening-plan.md (protagonist-card and supporting-card templates)', templates('flow-opening-plan.md', 'protagonist-card', 'supporting-card')],
    ];
    const unitTexts = [];
    if (!rulesOnly) {
      for (const [name, text] of unitClosures(project, first, last)) {
        parts.push([`Volume-outline slice: ${name}`, text]);
        unitTexts.push(text);
      }
    }
    if (!rulesOnly) {
      const continuity = buildTrackingContinuityDigest(project, 'outline', null);
      if (continuity) {
        parts.push([continuity.label, continuity.text]);
      }
      const benchDigest = buildBenchmarkPlanningDigest(project, 'outline', chapters, unitTexts);
      if (benchDigest) {
        parts.push([`Primary benchmark "${benchDigest.name}" chapter-outline reference`, benchDigest.text]);
      }
    }
  }
  if (!rulesOnly && task !== 'outline') {
    if (task === 'volume') {
      const continuity = buildTrackingContinuityDigest(project, 'volume', volume);
      if (continuity) {
        parts.push([continuity.label, continuity.text]);
      }
    }
    const benchDigest = buildBenchmarkPlanningDigest(project, task, chapters, []);
    if (benchDigest) {
      const labelMap = { world: 'main framework and hidden character relationships reference', volume: 'volume pacing and plot chain reference' };
      parts.push([`Primary benchmark "${benchDigest.name}" ${labelMap[task] || 'breakdown reference'}`, benchDigest.text]);
    }
  }
  if (matchedPack) {
    const packText = readText(matchedPack);
    if (packText) {
      const sliced = sliceGenrePack(packText, [1, 2, 3]);
      const baseName = path.basename(matchedPack);
      const label = sliced.sliced
        ? `genre-styles/${baseName} (sections 1-3: Storyline / Plot / Character)`
        : `genre-styles/${baseName}`;
      parts.push([label, sliced.text]);
    }
  }
  if (secondaryPack) {
    const secText = readText(secondaryPack);
    if (secText) {
      const secBase = path.basename(secondaryPack);
      const secLine = sliceGenrePack(secText, [1], { includeHeader: true });
      if (secLine.sliced && secLine.text) {
        parts.push([
          `Secondary genre pack genre-styles/${secBase} (Storyline Design; secondary reference only, never overrides the primary pack)`,
          secLine.text,
        ]);
      }
    }
  }
  if (!matchedPack) head += '\nMain session: after reading the story, fill the official "Genre pack" slug in settings/genre-positioning.md, then rebuild the brief.';
  parts.push(['SKILL.md (three tiers for new additions)', NEW_ADDITION_TIERS]);
  parts.push(['Conditional reads (outside the brief)', conditionalReads(task)]);
  const body = [
    head +
      '\n\nScript commands referenced by the flow (volume slicing, `--check`, `check-outline-contract.js`) are run by the main session after you deliver; do not run commands yourself — required slices are already in the brief.',
  ];
  for (const [name, text] of parts) {
    const cleaned = text.trim().replace(/(?:\r?\n)+---[ \t]*$/, '').trimEnd();
    body.push(`\n---\n\n<!-- Reference: ${name} -->\n\n${cleaned}\n`);
  }
  return { text: body.join('\n'), included: parts.map(([name]) => name) };
}

function parseRange(value) {
  const match = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(value || '');
  if (!match) {
    fail('ERROR: --chapters must be A-B, e.g. 1-10');
  }
  const first = Number(match[1]);
  const last = Number(match[2] || match[1]);
  if (first < 1 || last < first) {
    fail('ERROR: --chapters range is invalid');
  }
  return [first, last];
}

const USAGE =
  'Usage: node build_architect_brief.js --project DIR --task (world|volume|outline) [--volume N] [--chapters A-B] [--rules-only]\n';

function parseCliArgs(argv) {
  const args = { project: null, task: null, volume: null, chapters: null, rulesOnly: false, help: false };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '--help' || token === '-h') {
      return { help: true };
    } else if (token === '--project') {
      if (i + 1 >= argv.length) return { error: '--project requires a value' };
      args.project = argv[++i];
    } else if (token.startsWith('--project=')) {
      args.project = token.slice('--project='.length);
    } else if (token === '--task') {
      if (i + 1 >= argv.length) return { error: '--task requires a value' };
      args.task = argv[++i];
    } else if (token.startsWith('--task=')) {
      args.task = token.slice('--task='.length);
    } else if (token === '--volume') {
      if (i + 1 >= argv.length) return { error: '--volume requires an integer' };
      const raw = argv[++i];
      if (!/^-?\d+$/.test(raw)) return { error: `invalid --volume: ${raw}` };
      args.volume = Number(raw);
    } else if (token.startsWith('--volume=')) {
      const raw = token.slice('--volume='.length);
      if (!/^-?\d+$/.test(raw)) return { error: `invalid --volume: ${raw}` };
      args.volume = Number(raw);
    } else if (token === '--chapters') {
      if (i + 1 >= argv.length) return { error: '--chapters requires a value' };
      args.chapters = argv[++i];
    } else if (token.startsWith('--chapters=')) {
      args.chapters = token.slice('--chapters='.length);
    } else if (token === '--rules-only') {
      args.rulesOnly = true;
    } else {
      return { error: `unrecognized argument: ${token}` };
    }
  }
  if (!args.project) return { error: 'missing required --project' };
  if (!['world', 'volume', 'outline'].includes(args.task)) {
    return { error: 'missing or invalid --task (expected world|volume|outline)' };
  }
  return args;
}

function main(argv = process.argv.slice(2)) {
  const args = parseCliArgs(argv);
  if (args.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (args.error) {
    process.stderr.write(`ERROR: ${args.error}\n`);
    return 2;
  }
  let text;
  let included;
  let chapters = null;
  try {
    if (!isDir(args.project)) {
      fail(`ERROR: book directory does not exist: ${args.project}`);
    }
    chapters = args.task === 'outline' ? parseRange(args.chapters) : null;
    if (args.task === 'outline' && chapters[1] - chapters[0] >= 10) {
      fail('ERROR: at most 10 chapters per outline batch; split into two batches');
    }
    ({ text, included } = build(args.task, args.volume, chapters, args.project, args.rulesOnly));
  } catch (err) {
    if (err instanceof BriefError) {
      process.stderr.write(`${err.message}\n`);
      return 2;
    }
    throw err;
  }
  const outDir = path.join(args.project, ...WORK_DIR);
  fs.mkdirSync(outDir, { recursive: true });
  const name =
    args.task === 'world'
      ? 'core-setting.md'
      : args.task === 'volume'
        ? args.volume
          ? `volume-${pad3(args.volume)}.md`
          : 'volume.md'
        : `chapter-${pad3(chapters[0])}-${pad3(chapters[1])}.md`;
  const out = path.join(outDir, name);
  fs.writeFileSync(out, text, 'utf8');
  process.stdout.write(
    `${JSON.stringify({ brief: out, characters: text.replace(/\s/g, '').length, includes: included })}\n`
  );
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = { build, templateBlock, parseRange, sliceGenrePack, parseBenchmarkPlotCatalog, main };
