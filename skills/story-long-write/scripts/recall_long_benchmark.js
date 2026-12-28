#!/usr/bin/env node
'use strict';

/**
 * Long-form benchmark recall by stage (zero dependencies).
 *
 * Usage:
 *   node skills/story-long-write/scripts/recall_long_benchmark.js \
 *     --stage world|opening|volume|outline|draft|revise|all \
 *     [--project <book dir>] [--benchmark <book title or deconstruction dir>] \
 *     [--volume N] [--chapters A-B] [--chapter N] [--query <keywords>] [--json]
 *
 * Stage extraction notes (older deconstructions missing new sections/columns skip them automatically;
 * cross-genre benchmarks lend structure only, never style or lines):
 *   - world   : book scale / volumes / multi-line / stage progression + opening emotional pattern and 80/20
 *               + character contrast, hidden relationships, protagonist edge and power systems + pitfalls
 *   - opening : golden-three audit + opening emotional pattern + 80/20 + opening 20-30k progression (Ch1-10)
 *   - volume  : pacing / loops / volumes and storylines / foreshadowing map + plot chains (inseparable + handoff)
 *               + plot unit overview + emotion module index
 *   - outline : opening reference (Ch1-10) + candidate plot units (beats, next linked unit, three pre-borrow checks)
 *               + emotion modules/pacing + scene reveal + cross-chapter rhythm and title baseline
 *   - draft   : lightweight prose recall (plans eat skeleton; prose eats voice and continuity) — same-genre
 *               excerpts + compact pacing anchors and pitfalls + golden-three entry anchor (Ch1-3) + one scene reveal;
 *               standout lines and full review stay for revise
 *   - revise  : revision and symptom diagnosis — opening retention comparison (Ch1-3), core-scene resistance,
 *               style metrics / dialogue tone / within-chapter emotional shifts / standout-line rhythm and pitfalls
 *   - all     : output every stage above at once (quick benchmark review)
 */

const fs = require('node:fs');
const path = require('node:path');
const {
  benchmarkRegistry,
  findPrimaryBenchmarkDir,
  findSecondaryBenchmarkDirs,
  isPrimaryBenchmarkCrossGenre,
  extractBenchmarkSceneProgression,
  extractBenchmarkPlotRecall,
  extractBenchmarkStyleMetrics,
  extractBenchmarkEmotionAlternation,
  extractBenchmarkGoldenQuotes,
  extractBenchmarkGuardrails,
  extractSecondaryBenchmarkHints,
  extractGoldenChapterBenchmark,
  extractProseSlices,
  findBenchmarkStyleFile,
} = require('./build_writer_prompt.js');
const {
  isFile,
  isDir,
  readText,
  readBenchmarkStructure,
  withoutQuotedText,
  escapeRegExp,
  isPlaceholder,
  cleanOne,
  parseMarkdownTables,
  extractMarkdownSection,
  trimCap,
  cleanBulletLines,
  scoreOverlap,
  formatTableCompact,
} = require('./long_write_utils.js');

const VALID_STAGES = new Set(['world', 'opening', 'volume', 'outline', 'draft', 'revise', 'all']);
const USAGE =
  'Usage: node recall_long_benchmark.js --stage world|opening|volume|outline|draft|revise|all [--project <book dir>] [--benchmark <book title or deconstruction dir>] [--volume N] [--chapters A-B] [--chapter N] [--query <keywords>] [--json]\n';

function parseKvTable(text) {
  const fields = {};
  if (!text) return fields;
  for (const { header, rows } of parseMarkdownTables(text)) {
    if (header.length >= 2 && /item|field|metric|dimension/i.test(header[0])) {
      for (const r of rows) {
        if (r.length >= 2 && r[0] && r[1] && !isPlaceholder(r[1])) {
          const k = r[0].replace(/\*\*/g, '').trim();
          const v = r[1].replace(/\*\*/g, '').trim();
          if (k && !fields[k]) fields[k] = v;
        }
      }
    }
  }
  if (!Object.keys(fields).length) {
    for (const m of text.matchAll(/^[-*+]?\s*\*{0,2}([^:\n*]{2,40})\*{0,2}:\s*([^\n]+)$/gm)) {
      const k = m[1].trim();
      const v = m[2].replace(/\*\*/g, '').trim();
      if (v && !isPlaceholder(v) && !fields[k]) fields[k] = v;
    }
  }
  return fields;
}

function pickField(fields, re) {
  const key = Object.keys(fields).find((k) => re.test(k));
  return key ? fields[key] : '';
}

function extractLabeledLine(text, labels) {
  if (!text) return '';
  for (const label of labels) {
    const escaped = escapeRegExp(label);
    const m = new RegExp(`(?:^|\\n|[|])[ \\t]*(?:[-*+][ \\t]*)?\\*{0,2}${escaped}\\*{0,2}[ \\t]*:[ \\t]*([^\\n]+)`, 'i').exec(text);
    if (m) {
      const val = m[1]
        .split(/\s*[|]\s*\*\*[^*\n]+\*\*[ \t]*:/)[0]
        .replace(/\*\*/g, '')
        .trim();
      if (val && !val.startsWith('|') && !isPlaceholder(val)) return val;
    }
  }
  return '';
}

function parseBenchmarkPlotCatalog(benchDir) {
  const readme = readText(path.join(benchDir, 'plot', 'README.md'));
  if (!readme) return { chains: [], units: [] };
  const chains = [];
  const units = [];
  const pickCol = (header, regex, fallbackIdx) => {
    const idx = header.findIndex((h) => regex.test(h));
    return idx >= 0 ? idx : fallbackIdx;
  };
  const chainSec = extractMarkdownSection(readme, /^Plot Chains? List/i);
  if (chainSec) {
    for (const { header, rows } of parseMarkdownTables(chainSec)) {
      if (!header.length) continue;
      const explicitIdIdx = header.findIndex((h) => /chain\s*id|^id$|^no\.?$|number/i.test(h));
      const explicitNameIdx = header.findIndex((h, idx) => idx !== explicitIdIdx && /chain name|^name$/i.test(h));
      const idIdx = explicitIdIdx >= 0 ? explicitIdIdx : explicitNameIdx >= 0 ? -1 : 0;
      const nameIdx = explicitNameIdx >= 0 ? explicitNameIdx : idIdx === 0 ? 1 : 0;
      const memIdx = pickCol(header, /includes|members|units|order/i, idIdx >= 0 ? 2 : 1);
      const spanIdx = header.findIndex((h) => /chapters?|range|span/i.test(h));
      const strIdx = header.findIndex((h) => /strength|inseparable|breakable|lock/i.test(h) && !/reason/i.test(h));
      const handoffIdx = header.findIndex((h, idx) => idx !== strIdx && /handoff|expectation|lead-in/i.test(h));
      const escExplicit = header.findIndex(
        (h, idx) => idx !== strIdx && idx !== handoffIdx && /escalation|progression|inseparable|reason/i.test(h)
      );
      const escIdx =
        escExplicit >= 0 ? escExplicit : header.length > 4 && strIdx !== 4 && handoffIdx !== 4 ? 4 : -1;
      const escHeader = escIdx >= 0 ? header[escIdx] || '' : '';
      let seq = 0;
      for (const row of rows) {
        const r = row.map((cell, i) => (i === idIdx ? cell : withoutQuotedText(cell)));
        const keyCell = idIdx >= 0 ? r[idIdx] : r[nameIdx];
        if (r.length >= 4 && keyCell && !/^\{.*\}$/.test(keyCell)) {
          seq += 1;
          const escVal = (escIdx >= 0 ? r[escIdx] : '') || '';
          const rawHandoff = (handoffIdx >= 0 ? r[handoffIdx] : '') || '';
          const handoffVal = /^\{.*\}$/.test(rawHandoff) ? '' : rawHandoff;
          let strengthVal = strIdx >= 0 ? r[strIdx] || '' : '';
          if (!strengthVal && /inseparable/i.test(escHeader) && escVal) {
            strengthVal = 'inseparable';
          } else if (!strengthVal && strIdx < 0 && spanIdx < 0 && escIdx !== 3) {
            strengthVal = r[3] || '';
          }
          chains.push({
            id: idIdx >= 0 ? r[idIdx] : `CH-${String(seq).padStart(2, '0')}`,
            name: (nameIdx >= 0 ? r[nameIdx] : '') || '',
            members: (memIdx >= 0 ? r[memIdx] : '') || '',
            span: spanIdx >= 0 ? r[spanIdx] || '' : '',
            strength: strengthVal,
            escalation: escVal,
            handoff: handoffVal,
          });
        }
      }
    }
  }
  const unitSec = extractMarkdownSection(readme, /^Plot Units? List/i);
  if (unitSec) {
    for (const { header, rows } of parseMarkdownTables(unitSec)) {
      if (!header.length) continue;
      const fileIdx = pickCol(header, /file|unit name|plot unit/i, 0);
      const chainIdx = header.findIndex((h) => /plot chain|chain|^chain$/i.test(h) && !/emotion/i.test(h));
      const spanIdx = header.findIndex((h) => /stage|words|chapters?|range|span|length/i.test(h));
      const typeIdx = header.findIndex((h) => /type|role|category/i.test(h));
      const tagsIdx = header.findIndex((h) => /common beat|tags|beats|payoff|genre|conflict/i.test(h));
      const arcIdx = header.findIndex((h) => /emotion|arc/i.test(h));
      const impactIdx = header.findIndex((h) => /state change|aftermath|outcome|impact|status|change/i.test(h));
      const prereqIdx = header.findIndex((h) => /characters needed|setting|premise|condition|dependency|cast/i.test(h));
      const useHeader = chainIdx >= 0 || spanIdx >= 0 || typeIdx >= 0 || impactIdx >= 0;
      const getVal = (r, idx, fallbackIdx) => {
        const k = idx >= 0 ? idx : useHeader ? -1 : fallbackIdx;
        return k >= 0 ? r[k] || '' : '';
      };
      for (const row of rows) {
        // Keep the unit filename/link intact so quoted titles are not mistaken for prose quotations.
        const r = row.map((cell, i) => (i === fileIdx ? cell : withoutQuotedText(cell)));
        if (r.length >= 2 && r[fileIdx] && !/^\{.*\}$/.test(r[fileIdx])) {
          const rawCell = r[fileIdx].trim();
          const mdLink = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(rawCell);
          const fileName = (mdLink ? mdLink[2] : rawCell)
            .replace(/`/g, '')
            .replace(/^\.\//, '')
            .replace(/^plot\//, '')
            .trim();
          units.push({
            file: fileName,
            name: fileName.replace(/\.md$/, ''),
            type: getVal(r, typeIdx, 1),
            tags: getVal(r, tagsIdx, 2),
            span: getVal(r, spanIdx, 3),
            chain: getVal(r, chainIdx, 4),
            arc: getVal(r, arcIdx, 5),
            impact: getVal(r, impactIdx, 6),
            prereq: getVal(r, prereqIdx, 7),
            raw: r.map((cell, i) => (i === fileIdx ? fileName : cell)).join(' '),
          });
        }
      }
    }
  }
  return { chains, units };
}

function parsePlotUnitCardDetail(benchDir, unitFile) {
  if (!unitFile) return null;
  const cleaned = String(unitFile).replace(/^\.\//, '').replace(/^plot\//, '').trim();
  if (!cleaned) return null;
  const plotDir = path.resolve(benchDir, 'plot');
  const candidate = path.resolve(plotDir, cleaned.endsWith('.md') ? cleaned : `${cleaned}.md`);
  if (!candidate.startsWith(`${plotDir}${path.sep}`)) return null;
  const text = readBenchmarkStructure(candidate);
  if (!text) return null;

  const fields = parseKvTable(text);
  const summary = pickField(fields, /^summary$|core conflict|starting situation/i);
  const causal = pickField(fields, /cause|how it unfolds|plot course/i);
  const chainDep = pickField(fields, /plot chain|chain dependency|unit position/i);
  const emotion = pickField(fields, /emotional arc|^emotion$/i);
  const payoffType = pickField(fields, /payoff.*emotion|payoff\/emotion type|payoff type|emotion module id|beat tag/i);
  const impact = pickField(fields, /state change|aftermath|outcome|impact|irreversible|ending state/i);
  const roleReq = pickField(fields, /characters needed|role requirement|cast required/i);
  const sceneReq = pickField(fields, /setting.*premise|scene.*requirement|premise|precondition|usage requirement/i);

  // Parse Structure Distribution and Beat Index (for outline rewrites).
  const structureSec = extractMarkdownSection(text, /^Structure Distribution/i);
  const structureLine = structureSec ? cleanBulletLines(structureSec, 3).map(cleanOne).join('; ') : '';
  const beats = [];
  const beatSec = extractMarkdownSection(text, /^Beat Index/i) || text;
  for (const { header, rows } of parseMarkdownTables(beatSec)) {
    if (header.length >= 3 && /no\.|#|point/i.test(header[0]) && /description|event|content/i.test(header[2] || header[1] || '')) {
      const chIdx = header.findIndex((h) => /chapter/i.test(h));
      const descIdx = header.findIndex((h) => /description|event|content/i.test(h));
      for (const r of rows) {
        const desc = descIdx >= 0 ? (r[descIdx] || '').trim() : '';
        if (!desc || isPlaceholder(desc)) continue;
        const ch = chIdx >= 0 && r[chIdx] && !isPlaceholder(r[chIdx]) ? `${r[chIdx].trim()}: ` : '';
        beats.push(`${ch}${trimCap(desc.replace(/\*\*/g, ''), 70)}`);
        if (beats.length >= 6) break;
      }
      if (beats.length) break;
    }
  }

  const bits = [
    summary ? `Summary: ${trimCap(summary, 110)}` : '',
    causal ? `Course: ${trimCap(causal, 110)}` : '',
    payoffType ? `Payoff & emotion: ${trimCap(payoffType, 75)}` : '',
    emotion ? `Emotional arc: ${trimCap(emotion, 80)}` : '',
    impact ? `State change after: ${trimCap(impact, 105)}` : '',
    roleReq ? `Characters needed: ${trimCap(roleReq, 90)}` : '',
    sceneReq ? `Setting & premise: ${trimCap(sceneReq, 100)}` : '',
    chainDep ? `Plot chain: ${trimCap(chainDep, 75)}` : '',
  ].filter(Boolean);

  if (!bits.length && !beats.length) return null;
  return {
    summary,
    causal,
    chain: chainDep,
    emotion,
    payoff_type: payoffType,
    impact,
    role_req: roleReq,
    scene_req: sceneReq,
    structure_dist: trimCap(structureLine, 150),
    plot_points: beats,
    compact: trimCap(bits.join(' | '), 460),
  };
}

function readProjectContext(projectDir) {
  if (!projectDir || !isDir(projectDir)) return null;
  const profile = readText(path.join(projectDir, 'settings', 'genre-positioning.md')) || '';
  const lateSec = extractMarkdownSection(profile, /^What Gets Revealed or Used Later/i);
  const lateItems = cleanBulletLines(lateSec, 5).map(cleanOne).filter(Boolean);
  const coreSec = extractMarkdownSection(profile, /^Core Setup/i);
  const coreItems = cleanBulletLines(coreSec, 4).map(cleanOne).filter(Boolean);

  const roleDir = path.join(projectDir, 'settings', 'characters');
  const existingChars = isDir(roleDir)
    ? fs
        .readdirSync(roleDir)
        .filter((f) => f.endsWith('.md'))
        .map((f) => f.slice(0, -3))
        .sort()
    : [];

  let tracking = null;
  const statePath = path.join(projectDir, 'tracking', '_tracking-state.json');
  if (isFile(statePath)) {
    try {
      const parsed = JSON.parse(readText(statePath) || '');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) tracking = parsed;
    } catch {
      tracking = null;
    }
  }
  const activeChars =
    tracking && tracking.context && Array.isArray(tracking.context.active_character_names)
      ? tracking.context.active_character_names
      : [];
  const longConstraints =
    tracking && tracking.context && Array.isArray(tracking.context.long_term_constraints)
      ? tracking.context.long_term_constraints.slice(0, 4)
      : [];
  const lastChapter =
    tracking && Number.isInteger(tracking.last_committed_chapter) ? tracking.last_committed_chapter : 0;

  return {
    late_reveals: lateItems,
    core_settings: coreItems,
    existing_characters: existingChars,
    active_characters: activeChars,
    long_constraints: longConstraints,
    last_chapter: lastChapter,
  };
}

function buildUnitMatchEvaluation(pickedEntries, projectCtx, chapters) {
  if (!pickedEntries.length) return [];
  const firstCh = Array.isArray(chapters) && chapters[0] ? chapters[0] : 1;
  const lateGuard =
    projectCtx && projectCtx.late_reveals.length && firstCh <= 40
      ? ` (book's later-reveal reserve: ${trimCap(projectCtx.late_reveals.slice(0, 2).join('; '), 120)} — check whether this reveals too early)`
      : '';
  const charPool =
    projectCtx && (projectCtx.active_characters.length || projectCtx.existing_characters.length)
      ? `Book characters existing/on stage: ${[...new Set([...projectCtx.active_characters, ...projectCtx.existing_characters])].slice(0, 6).join(', ')}`
      : 'Check whether the matching characters in this book’s settings/characters are already prepared';
  const constraintNote =
    projectCtx && projectCtx.long_constraints.length
      ? `; check long-term constraint: ${trimCap(projectCtx.long_constraints[0], 80)}`
      : '';

  return pickedEntries.map(({ unit, detail, chain }) => {
    const impactText = (detail && detail.impact) || unit.impact || 'check against this arc’s volume-outline goal';
    const roleText = (detail && detail.role_req) || unit.prereq || 'confirm opponents, allies, and onlookers';
    const sceneText = (detail && detail.scene_req) || unit.prereq || 'replace completely with this book’s current setting and props';
    const isLockedChain = Boolean(chain && /strong|locked|inseparable/i.test(chain.strength));
    return {
      unit: unit.name,
      impact_check: `Check plot progression "${trimCap(impactText, 95)}" → can it advance this arc’s goal without burning later cards early?${lateGuard}`,
      role_check: `Check characters needed "${trimCap(roleText, 85)}" → compare against ${charPool}; align with this book’s character setup on conflict`,
      scene_check: `Check setting & premise "${trimCap(sceneText, 85)}" → replace names, places, and objects completely${constraintNote}`,
      chain_policy: isLockedChain
        ? `Part of [INSEPARABLE] plot chain ${chain.id} "${chain.name}" (${chain.members}); adapt the whole chain in order into this book`
        : 'Usable standalone; adapt into this book as this arc needs',
    };
  });
}

function extractL1Skeleton(benchDir) {
  const overviewText = readBenchmarkStructure(path.join(benchDir, 'summary.md')) || '';
  const storylineText = readBenchmarkStructure(path.join(benchDir, 'plot', 'storylines.md')) || '';
  const rhythmText = readBenchmarkStructure(path.join(benchDir, 'plot', 'pacing.md')) || '';
  const fullReportText = readBenchmarkStructure(path.join(benchDir, 'breakdown-report.md')) || '';
  const previewReportText = readBenchmarkStructure(path.join(benchDir, 'quick-preview.md')) || '';
  const reportText = fullReportText || previewReportText;

  // summary.md: volume table + total chapters/words
  const totalChapters = extractLabeledLine(overviewText, ['Total chapters']);
  const totalWords = extractLabeledLine(overviewText, ['Total words']);
  const volumeTable = formatTableCompact(overviewText, 6, 130);
  const summaryBody = cleanBulletLines(
    extractMarkdownSection(overviewText, /^(?:Book Summary|First Summary)/i),
    3
  )
    .map(cleanOne)
    .join(' ');

  // plot/storylines.md: story framework + stage pacing skeleton + multi-line table
  const frameworkSec = extractMarkdownSection(storylineText, /^(?:Story (?:framework|skeleton)|Macro skeleton|Macro framework|Overall skeleton)/i) || '';
  const frameworkKv = parseKvTable(frameworkSec);
  const frameworkLines = formatTableCompact(frameworkSec || storylineText, 6, 170);

  const stageSkeletonSec = extractMarkdownSection(storylineText, /^(?:Stage-by-stage progression|How each stage advances|Stage pacing skeleton)/i);
  const stageSkeletonRows = [];
  if (stageSkeletonSec) {
    for (const { header, rows } of parseMarkdownTables(stageSkeletonSec)) {
      if (header.length < 3) continue;
      for (const r of rows) {
        if (r.length < 3 || isPlaceholder(r[0])) continue;
        stageSkeletonRows.push({
          stage: (r[0] || '').trim(),
          chapters: (r[1] || '').trim(),
          goal: (r[2] || '').trim(),
          payoff: (r[3] || '').trim(),
          transition: (r[4] || '').trim(),
          line: `- [${(r[0] || '').trim()}] ${(r[1] || '').trim()} | Goal: ${trimCap(r[2] || '', 75)}${r[3] ? ` | Main payoff: ${trimCap(r[3], 70)}` : ''}${r[4] ? ` | Transition: ${trimCap(r[4], 70)}` : ''}`,
        });
      }
    }
  }

  // Multi-line table: skip framework/stage sections; look for a table with storylines and descriptions/emotion.
  const storylineRows = [];
  for (const { header, rows } of parseMarkdownTables(storylineText)) {
    if (header.length >= 3 && /title|storyline|line/i.test(header[0]) && /description|emotion|includes|pattern/i.test(header.join(''))) {
      for (const r of rows) {
        if (!r[0] || isPlaceholder(r[0])) continue;
        const bits = [
          r[0].replace(/\*\*/g, '').trim(),
          r[1] && !isPlaceholder(r[1]) ? trimCap(r[1].replace(/\*\*/g, '').trim(), 110) : '',
          r[2] && !isPlaceholder(r[2]) ? `Pattern: ${trimCap(r[2].replace(/\*\*/g, '').trim(), 60)}` : '',
        ].filter(Boolean);
        storylineRows.push(`- ${bits.join(' | ')}`);
        if (storylineRows.length >= 5) break;
      }
    }
  }

  // plot/pacing.md: overview + loops + burst + foreshadowing map (prefer table, fallback overview bullet)
  const rhythmOverviewSec = extractMarkdownSection(rhythmText, /^(?:Full-book|Whole-book) emotional pacing overview/i);
  const rhythmOverview = cleanBulletLines(rhythmOverviewSec, 5)
    .filter((l) => !/Foreshadowing map/i.test(l))
    .map(cleanOne)
    .filter(Boolean);
  const loops = cleanBulletLines(extractMarkdownSection(rhythmText, /^(?:Loop|Cycle) units/i), 5).map(cleanOne).filter(Boolean);
  const burst = cleanBulletLines(extractMarkdownSection(rhythmText, /^(?:Burst|Climax|Payoff) pacing summary/i), 3).map(cleanOne).filter(Boolean);

  const foreshadowSec = extractMarkdownSection(rhythmText, /^(?:Foreshadowing map|Cross-chapter foreshadowing (?:table|map))/i);
  let foreshadowLines = formatTableCompact(foreshadowSec, 6, 150);
  if (!foreshadowLines.length && rhythmOverviewSec) {
    const fsBullet = rhythmOverviewSec
      .split(/\r?\n/)
      .map((l) => l.trim())
      .find((l) => /Foreshadowing map/i.test(l));
    if (fsBullet && !isPlaceholder(fsBullet)) {
      foreshadowLines = [`- ${trimCap(cleanOne(fsBullet), 200)}`];
    }
  }

  const coreFindings = cleanBulletLines(extractMarkdownSection(reportText, /^(?:Core findings|Early borrowable points)/i), 3)
    .map(cleanOne)
    .filter(Boolean);
  const readerWant = cleanBulletLines(extractMarkdownSection(reportText, /^(?:What readers (?:are chasing|chase)|Opening assessment)/i), 3)
    .map(cleanOne)
    .filter(Boolean);
  const avoidLines = cleanBulletLines(extractMarkdownSection(reportText, /^(?:Avoid imitating|Do not imitate|What not to imitate|Mistakes to avoid)/i), 3)
    .map(cleanOne)
    .filter(Boolean);

  return {
    report_source: fullReportText ? 'breakdown-report.md' : previewReportText ? 'quick-preview.md' : null,
    overview: {
      total_chapters: totalChapters || null,
      total_words: totalWords || null,
      volumes: volumeTable,
      summary: trimCap(summaryBody, 260),
    },
    framework_kv: frameworkKv,
    framework_lines: frameworkLines,
    stage_skeleton: stageSkeletonRows,
    storylines: storylineRows,
    rhythm_overview: rhythmOverview,
    rhythm_loops: loops,
    burst_summary: burst,
    foreshadow_map: foreshadowLines,
    reader_want: readerWant,
    core_findings: coreFindings,
    avoid_lines: avoidLines,
  };
}

function extractL2Opening(benchDir, chapters = [1, 3], l1Data = null) {
  const l1 = l1Data || extractL1Skeleton(benchDir);
  const previewText = readBenchmarkStructure(path.join(benchDir, 'quick-preview.md')) || '';
  const chapterCandidates = [
    path.join(benchDir, 'chapters', 'chapter-001-breakdown.md'),
    path.join(benchDir, 'chapters', 'chapter-1-breakdown.md'),
    ...(chapters || []).filter((n) => Number.isInteger(n)).map((n) => path.join(benchDir, 'chapters', `chapter-${String(n).padStart(3, '0')}-breakdown.md`)),
  ];
  let ch1Text = '';
  for (const candidate of chapterCandidates) {
    const t = readBenchmarkStructure(candidate);
    if (t && t.trim()) {
      ch1Text = t;
      break;
    }
  }

  let hookModel =
    extractLabeledLine(ch1Text, ['Opening emotional pattern', 'Opening core-emotion model', 'Core emotion model']) ||
    extractLabeledLine(previewText, ['Opening emotional pattern', 'Opening core-emotion model', 'Core emotion model']);
  let classic80 =
    extractLabeledLine(ch1Text, ['Classic 80%', 'Classic']) ||
    extractLabeledLine(previewText, ['Classic 80%', 'Classic']);
  let innovation20 =
    extractLabeledLine(ch1Text, ['New 20%', 'New hook', 'New cut (20%)', 'New cut']) ||
    extractLabeledLine(previewText, ['New 20%', 'New hook', 'New cut (20%)', 'New cut']);

  // Fallback to "Core selling points and novelty" in plot/storylines.md framework.
  const sellingRaw = pickField(l1.framework_kv || {}, /core selling points? and novelty|core selling point|novelty/i);
  if (sellingRaw) {
    if (!classic80) {
      const m80 = /Classic\s*(?:80%)?:\s*([^|;\n]+)/.exec(sellingRaw);
      if (m80) classic80 = m80[1].trim();
    }
    if (!innovation20) {
      const m20 = /New\s*(?:point|cut)?\s*(?:20%)?:\s*([^|;\n]+)/.exec(sellingRaw);
      if (m20) innovation20 = m20[1].trim();
    }
    if (!hookModel && !classic80 && !innovation20) {
      hookModel = sellingRaw;
    }
  }

  // Golden-three audit table (top table of chapter-001-breakdown.md)
  const auditMetrics = [];
  for (const { header, rows } of parseMarkdownTables(ch1Text)) {
    if (header.length >= 2 && /golden-three|audit|metric|indicator/i.test(header[0])) {
      for (const r of rows) {
        if (r.length >= 2 && r[0] && r[1] && !isPlaceholder(r[1])) {
          auditMetrics.push(`${r[0].replace(/\*\*/g, '').trim()}: ${r[1].replace(/\*\*/g, '').trim()}`);
        }
      }
      break;
    }
  }

  const first = Array.isArray(chapters) ? chapters[0] : 1;
  const last = Array.isArray(chapters) ? chapters[1] : 3;
  const goldenChapters = [];
  if (first <= 3) {
    for (let ch = Math.max(1, first); ch <= Math.min(3, last); ch += 1) {
      const g = extractGoldenChapterBenchmark(benchDir, ch);
      if (g && g.chapter === ch) {
        goldenChapters.push(g);
      }
    }
    if (!goldenChapters.length) {
      const g1 = extractGoldenChapterBenchmark(benchDir, 1);
      if (g1) goldenChapters.push(g1);
    }
  }

  // Opening 20-30k-word first-stage skeleton (first row of L1 stage pacing skeleton)
  const noviceArc =
    (l1.stage_skeleton || []).find((s) => /opening|first arc|early|chapters? 1\b/i.test(`${s.stage} ${s.chapters}`)) ||
    (l1.stage_skeleton || [])[0] ||
    null;

  return {
    hook_model: hookModel || null,
    classic_80: classic80 || null,
    innovation_20: innovation20 || null,
    selling_raw: sellingRaw || null,
    golden_audit_metrics: auditMetrics.slice(0, 6),
    golden_chapters: goldenChapters,
    novice_arc: noviceArc,
  };
}

function extractL4Assets(benchDir) {
  // 1. characters/*.md archetype cards (excluding relationships.md)
  const roleDir = path.join(benchDir, 'characters');
  const archetypes = [];
  if (isDir(roleDir)) {
    const files = fs
      .readdirSync(roleDir)
      .filter((f) => f.endsWith('.md') && f !== 'relationships.md')
      .sort();
    for (const f of files) {
      const text = readBenchmarkStructure(path.join(roleDir, f));
      if (!text) continue;
      const kv = parseKvTable(text);
      const rolePos = pickField(kv, /^role$|role position|character role/i);
      const camp = pickField(kv, /camp|faction|allegiance/i);
      const identity = pickField(kv, /public|hidden identity|identity/i);
      const contrast = pickField(kv, /personality contrast|character contrast|contrast tag/i);
      const motive = pickField(kv, /core motivation|bottom line|motivation/i);
      const arcMatch = /(?:Growth arc|Character arc):\s*([^\n]+)/i.exec(text);
      const arc = arcMatch && !isPlaceholder(arcMatch[1]) ? arcMatch[1].replace(/\*\*/g, '').trim() : '';
      const rank = /protagonist/i.test(rolePos) ? 0 : /antagonist/i.test(rolePos) ? 1 : /core supporting/i.test(rolePos) ? 2 : 3;
      const bits = [
        rolePos ? `Role: ${rolePos}` : '',
        camp ? `Camp: ${trimCap(camp, 35)}` : '',
        contrast ? `Contrast: ${trimCap(contrast, 65)}` : identity ? `Identity layer: ${trimCap(identity, 65)}` : '',
        motive ? `Motivation/bottom line: ${trimCap(motive, 80)}` : '',
        arc ? `Arc: ${trimCap(arc, 65)}` : '',
      ].filter(Boolean);
      if (bits.length) {
        archetypes.push({
          rank,
          role_pos: rolePos || 'Character',
          summary: trimCap(bits.join(' | '), 190),
        });
      }
    }
    archetypes.sort((a, b) => a.rank - b.rank);
  }

  // 2. characters/relationships.md surface/true tension
  const relText = readBenchmarkStructure(path.join(benchDir, 'characters', 'relationships.md')) || '';
  const relRows = [];
  for (const { header, rows } of parseMarkdownTables(relText)) {
    if (header.length >= 5 && /party|character|relationship/i.test(header.join(''))) {
      const surfIdx = header.findIndex((h) => /surface/i.test(h));
      const realIdx = header.findIndex((h) => /true|real/i.test(h));
      const typeIdx = header.findIndex((h) => /type|action|relationship/i.test(h));
      const campIdx = header.findIndex((h) => /camp|faction/i.test(h));
      const knowIdx = header.findIndex((h) => /knows|aware/i.test(h));
      for (const r of rows) {
        if (r.length < 5 || /^\{.*\}$/.test(r[1] || '')) continue;
        let surf = surfIdx >= 0 ? (r[surfIdx] || '').trim() : (r[3] || '').trim();
        let real = realIdx >= 0 ? (r[realIdx] || '').trim() : (r[4] || '').trim();
        if (!surf && !real) continue;
        const relTag = (typeIdx >= 0 ? r[typeIdx] : campIdx === 2 ? 'Relationship' : r[2]) || 'Relationship';
        const extra = [
          campIdx >= 0 && r[campIdx] && r[campIdx] !== relTag ? `Camp: ${r[campIdx]}` : '',
          knowIdx >= 0 && r[knowIdx] ? `Knows: ${r[knowIdx]}` : '',
        ]
          .filter(Boolean)
          .join(' | ');
        if (surfIdx >= 0 && surfIdx === realIdx) {
          const combined = surf;
          const splitMatch = /^(?:Surface:\s*)?(.+?)(?:\s*[\/|;]\s*|\s+)True:\s*(.+)$/i.exec(combined);
          if (splitMatch) {
            surf = splitMatch[1].trim();
            real = splitMatch[2].trim();
            relRows.push({
              diff: surf !== real ? 1 : 0,
              line: `- [${relTag}] Surface: ${surf} → True: ${real}${extra ? ` (${extra})` : ''}`,
            });
          } else {
            relRows.push({
              diff: /Surface|True/i.test(combined) ? 1 : 0,
              line: `- [${relTag}] ${combined}${extra ? ` (${extra})` : ''}`,
            });
          }
        } else {
          surf = surf.replace(/^Surface:\s*/i, '');
          real = real.replace(/^True:\s*/i, '');
          relRows.push({
            diff: surf !== real ? 1 : 0,
            line: `- [${relTag}] Surface: ${surf} → True: ${real}${extra ? ` (${extra})` : ''}`,
          });
        }
      }
    }
  }
  relRows.sort((a, b) => b.diff - a.diff);

  // 3. settings/world/protagonist-edge.md
  const cheatText = readBenchmarkStructure(path.join(benchDir, 'settings', 'world', 'protagonist-edge.md')) || '';
  let goldenFinger = [];
  if (cheatText && !/no obvious protagonist edge|no protagonist edge/i.test(cheatText)) {
    const kvLines = formatTableCompact(cheatText, 5, 170);
    if (kvLines.length) {
      goldenFinger = kvLines;
    } else {
      const flat = cheatText.replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
      if (flat) goldenFinger = [`- ${trimCap(flat, 240)}`];
    }
  }

  // 4. settings/world/power-system.md & background.md & settings/factions/*.md
  const worldSystems = [];
  for (const [rel, label] of [
    ['settings/world/power-system.md', 'Power/progression system'],
    ['settings/world/background.md', 'Worldbuilding rules'],
  ]) {
    const raw = readBenchmarkStructure(path.join(benchDir, rel));
    if (!raw || /no special worldbuilding/i.test(raw)) continue;
    const tLines = formatTableCompact(raw, 4, 150);
    if (tLines.length) {
      worldSystems.push(`- ${label}: ${trimCap(tLines.map((l) => l.replace(/^-\s*/, '')).join('; '), 220)}`);
    } else {
      const flat = raw.replace(/^#+\s*/gm, '').replace(/\*\*/g, '').replace(/\s+/g, ' ').trim();
      if (flat) worldSystems.push(`- ${label}: ${trimCap(flat, 220)}`);
    }
  }
  const factionDir = path.join(benchDir, 'settings', 'factions');
  if (isDir(factionDir)) {
    const allFactions = fs.readdirSync(factionDir).filter((f) => f.endsWith('.md')).sort();
    const factions = allFactions.slice(0, 3);
    if (factions.length) {
      worldSystems.push(
        `- Faction hierarchy reference (${allFactions.length} tiers total): ${factions.map((f) => f.slice(0, -3)).join(' / ')} (learn balance-of-power structure only; never copy faction names)`
      );
    }
  }

  return {
    character_archetypes: archetypes.slice(0, 5),
    relations: relRows.slice(0, 4).map((x) => trimCap(x.line, 140)),
    golden_finger: goldenFinger,
    world_systems: worldSystems,
  };
}

function recallL3UnitsAndChains(primaryDir, secondaries, projectDir, queryHint, chapters = [1, 10]) {
  const { chains, units } = parseBenchmarkPlotCatalog(primaryDir);
  const projectCtx = readProjectContext(projectDir);

  const ranked = units
    .map((u, idx) => ({ u, score: scoreOverlap(u.raw, queryHint), idx, source: 'primary benchmark', dir: primaryDir }))
    .sort((a, b) => (b.score - a.score) || (a.idx - b.idx));

  const pickedEntries = [];
  for (const item of ranked.slice(0, 2)) {
    const detail = parsePlotUnitCardDetail(item.dir, item.u.file);
    let matchedChain = null;
    if (item.u.chain) {
      matchedChain = chains.find((c) => item.u.chain.includes(c.id) || (c.name && item.u.chain.includes(c.name))) || null;
    }
    const siblingSummaries = [];
    if (matchedChain && /strong|locked|inseparable/i.test(matchedChain.strength)) {
      const siblings = units.filter(
        (other) =>
          other.file !== item.u.file &&
          other.chain &&
          (other.chain.includes(matchedChain.id) || (matchedChain.name && other.chain.includes(matchedChain.name)))
      );
      for (const sib of siblings.slice(0, 2)) {
        const sDetail = parsePlotUnitCardDetail(item.dir, sib.file);
        siblingSummaries.push({
          name: sib.name,
          span: sib.span,
          impact: (sDetail && sDetail.impact) || sib.impact || '',
          summary: (sDetail && sDetail.summary) || trimCap(sib.raw, 100),
        });
      }
    }
    pickedEntries.push({
      source: item.source,
      unit: item.u,
      detail,
      chain: matchedChain,
      siblings: siblingSummaries,
    });
  }

  // Secondary benchmark cross-book recall: at most one extra candidate unit when overlap is high.
  if (Array.isArray(secondaries) && secondaries.length && queryHint) {
    let bestSec = null;
    for (const sec of secondaries) {
      const secCat = parseBenchmarkPlotCatalog(sec.dir);
      for (const u of secCat.units) {
        const sc = scoreOverlap(u.raw, queryHint);
        if (sc > 0 && (!bestSec || sc > bestSec.score)) {
          bestSec = { sec, u, score: sc };
        }
      }
    }
    if (bestSec) {
      const detail = parsePlotUnitCardDetail(bestSec.sec.dir, bestSec.u.file);
      pickedEntries.push({
        source: `Secondary benchmark "${bestSec.sec.name}"`,
        unit: bestSec.u,
        detail,
        chain: null,
        siblings: [],
      });
    }
  }

  const evaluations = buildUnitMatchEvaluation(pickedEntries, projectCtx, chapters);
  return {
    chains,
    all_units_count: units.length,
    picked: pickedEntries,
    evaluations,
  };
}

function locateLongBenchmarks(projectDir, explicitBenchmark) {
  if (explicitBenchmark) {
    const asPath = path.resolve(explicitBenchmark);
    if (isDir(asPath)) {
      const styleFile = path.join(asPath, 'style.md');
      return {
        primary: { dir: asPath, name: path.basename(asPath), file: isFile(styleFile) ? styleFile : null },
        secondaries: [],
        disabled: false,
      };
    }
    if (projectDir) {
      const cleanName = explicitBenchmark.replace(/^["“”']+|["“”']+$/g, '').trim();
      for (const rel of ['benchmarks', 'deconstructions', '../deconstructions']) {
        const cand = path.resolve(projectDir, rel, cleanName);
        if (isDir(cand)) {
          const styleFile = path.join(cand, 'style.md');
          return {
            primary: { dir: cand, name: cleanName, file: isFile(styleFile) ? styleFile : null },
            secondaries: [],
            disabled: false,
          };
        }
      }
    }
    return { primary: null, secondaries: [], disabled: false, error: `Cannot find benchmark directory or book: ${explicitBenchmark}` };
  }
  if (!projectDir) {
    return { primary: null, secondaries: [], disabled: false, error: 'Provide --project <book dir> or --benchmark <deconstruction dir>' };
  }
  const absProj = path.resolve(projectDir);
  if (benchmarkRegistry(absProj) === 'none') {
    return { primary: null, secondaries: [], disabled: true };
  }
  const primary = findPrimaryBenchmarkDir(absProj);
  const secondaries = primary ? findSecondaryBenchmarkDirs(absProj, 2) : [];
  return { primary, secondaries, disabled: false };
}

function buildStagePayload(stage, primary, secondaries, opts = {}) {
  const projectDir = opts.project ? path.resolve(opts.project) : null;
  const crossInfo = isPrimaryBenchmarkCrossGenre(projectDir, primary);
  const stylePath = path.join(primary.dir, 'style.md');
  const styleRaw = !crossInfo.cross ? readText(stylePath) || '' : '';
  const queryHint = opts.query || '';
  const chapters = opts.chapters || (opts.chapter ? [opts.chapter, opts.chapter] : [1, 3]);
  const chapter = opts.chapter || chapters[0] || 1;

  if (stage === 'world') {
    const l1 = extractL1Skeleton(primary.dir);
    const l2 = extractL2Opening(primary.dir, [1, 3], l1);
    const l4 = extractL4Assets(primary.dir);
    return {
      benchmark: primary.name,
      dir: primary.dir,
      stage: 'world',
      cross_genre: crossInfo.cross,
      cross_reason: crossInfo.reason,
      l1_skeleton: l1,
      l2_opening: l2,
      l4_assets: l4,
      secondaries: secondaries.map((s) => ({ name: s.name, strength: s.strength, usage: s.usage || 'single-point structure reference' })),
    };
  }

  if (stage === 'opening') {
    const l1 = extractL1Skeleton(primary.dir);
    const l2 = extractL2Opening(primary.dir, [1, 3], l1);
    const l3 = recallL3UnitsAndChains(primary.dir, secondaries, projectDir, queryHint || 'opening golden three chapters starting arc', [1, 10]);
    return {
      benchmark: primary.name,
      dir: primary.dir,
      stage: 'opening',
      cross_genre: crossInfo.cross,
      cross_reason: crossInfo.reason,
      l2_opening: l2,
      l3_opening_units: l3.picked,
      avoid_lines: l1.avoid_lines,
    };
  }

  if (stage === 'volume') {
    const l1 = extractL1Skeleton(primary.dir);
    const { chains, units } = parseBenchmarkPlotCatalog(primary.dir);
    const emText = readBenchmarkStructure(path.join(primary.dir, 'plot', 'emotion-modules.md')) || '';
    const emHeaders = [...emText.matchAll(/^###\s+(EM-\d+[^\n]*)$/gim)].map((m) => m[1].trim()).slice(0, 6);
    const engineRows = formatTableCompact(extractMarkdownSection(emText, /^Reader needs?/i), 3, 130);
    return {
      benchmark: primary.name,
      dir: primary.dir,
      stage: 'volume',
      volume: opts.volume || null,
      cross_genre: crossInfo.cross,
      cross_reason: crossInfo.reason,
      l1_skeleton: l1,
      l3_chains: chains.slice(0, 6),
      l3_units_overview: units.slice(0, 10),
      em_engines: engineRows,
      em_headers: emHeaders,
      secondaries: secondaries.map((s) => ({ name: s.name, strength: s.strength, usage: s.usage || 'local structure reference' })),
    };
  }

  if (stage === 'outline') {
    const l1 = extractL1Skeleton(primary.dir);
    const l2 = chapters[0] <= 10 ? extractL2Opening(primary.dir, chapters, l1) : null;
    const l3 = recallL3UnitsAndChains(primary.dir, secondaries, projectDir, queryHint, chapters);
    const plotRecall = extractBenchmarkPlotRecall(primary.dir, chapters[0], queryHint, { includeSceneProgression: false });
    const sceneProg = extractBenchmarkSceneProgression(primary.dir, { outlineHint: queryHint, maxItems: 2 });
    const styleMetrics = !crossInfo.cross ? extractBenchmarkStyleMetrics(styleRaw) : null;
    const emotionAlt = !crossInfo.cross ? extractBenchmarkEmotionAlternation(styleRaw) : null;
    const secHints = projectDir ? extractSecondaryBenchmarkHints(projectDir, chapters[0], queryHint) : null;
    return {
      benchmark: primary.name,
      dir: primary.dir,
      stage: 'outline',
      chapters,
      cross_genre: crossInfo.cross,
      cross_reason: crossInfo.reason,
      l2_opening: l2,
      l3_units: l3,
      plot_recall: plotRecall,
      scene_progression: sceneProg,
      title_baseline: styleMetrics ? styleMetrics.titleBaseline : null,
      cross_chapter_rhythm: emotionAlt ? emotionAlt.cross : null,
      secondary_hints: secHints,
      avoid_lines: l1.avoid_lines,
    };
  }

  if (stage === 'draft') {
    const plotRecall = extractBenchmarkPlotRecall(primary.dir, chapter, queryHint);
    const sceneProg = extractBenchmarkSceneProgression(primary.dir, { outlineHint: queryHint, maxItems: 1 });
    const golden = chapter <= 3 ? extractGoldenChapterBenchmark(primary.dir, chapter) : null;
    const guardrails = extractBenchmarkGuardrails(primary.dir, styleRaw, queryHint, { compact: true });
    const proseSlices = !crossInfo.cross
      ? extractProseSlices(styleRaw, chapter, 2)
      : null;
    const secHints = projectDir ? extractSecondaryBenchmarkHints(projectDir, chapter, queryHint) : null;
    return {
      benchmark: primary.name,
      dir: primary.dir,
      stage: 'draft',
      chapter,
      cross_genre: crossInfo.cross,
      cross_reason: crossInfo.reason,
      golden_chapter: golden,
      plot_recall: plotRecall,
      scene_progression: sceneProg,
      prose_slices: proseSlices,
      guardrails,
      golden_quotes: [],
      secondary_hints: secHints,
      guardrail: 'Draft stage consumes only voice excerpts, compact pacing anchors, and pitfall red lines (polish standout lines in --stage revise); never copy source names, proper nouns, lines, or beat order.',
    };
  }

  // stage === 'revise'
  const l1 = extractL1Skeleton(primary.dir);
  const l2 = chapter <= 3 ? extractL2Opening(primary.dir, [chapter, chapter], l1) : null;
  const plotRecall = extractBenchmarkPlotRecall(primary.dir, chapter, queryHint);
  const styleMetrics = !crossInfo.cross ? extractBenchmarkStyleMetrics(styleRaw) : null;
  const guardrails = extractBenchmarkGuardrails(primary.dir, styleRaw, queryHint, { compact: false });
  const goldenQuotes = !crossInfo.cross
    ? extractBenchmarkGoldenQuotes(styleRaw, queryHint, { maxItems: 3, chapter })
    : [];
  const proseSlices = !crossInfo.cross
    ? extractProseSlices(styleRaw, chapter, 1)
    : null;
  return {
    benchmark: primary.name,
    dir: primary.dir,
    stage: 'revise',
    chapter,
    cross_genre: crossInfo.cross,
    cross_reason: crossInfo.reason,
    l2_opening_check: l2,
    plot_recall: plotRecall,
    style_targets: styleMetrics ? styleMetrics.proseSummary : null,
    guardrails,
    golden_quotes: goldenQuotes,
    prose_slice: proseSlices,
    avoid_lines: l1.avoid_lines,
    guardrail: 'Use style reference data, core-scene resistance, and pitfalls for targeted revision; borrow sentence contrast from standout lines only, never copy originals.',
  };
}

function renderStageText(payload) {
  const lines = [
    `<!-- long-benchmark: ${payload.benchmark} (stage=${payload.stage}, cross_genre=${Boolean(payload.cross_genre)}) -->`,
    `# Long-form benchmark reference (stage=${payload.stage}): "${payload.benchmark}"`,
  ];
  if (payload.cross_genre) {
    lines.push(
      `> Style isolation (borrow structure, not style): primary benchmark (${payload.cross_reason || 'different genre'}) skips source excerpts, style reference data, and standout lines; only story structure and pacing remain.`
    );
  }
  const pushSec = (title, body) => {
    if (body && String(body).trim()) lines.push('', `## ${title}`, String(body).trim());
  };

  if (payload.stage === 'world') {
    const l1 = payload.l1_skeleton;
    const l2 = payload.l2_opening;
    const l4 = payload.l4_assets;
    const ov = l1.overview;
    const ovLines = [
      ov.total_chapters || ov.total_words ? `- Scale: ${[ov.total_chapters && `total chapters ${ov.total_chapters}`, ov.total_words && `total words ${ov.total_words}`].filter(Boolean).join(' | ')}` : '',
      ov.summary ? `- Summary: ${ov.summary}` : '',
      ...ov.volumes,
    ].filter(Boolean);
    pushSec('Book scale and volume structure (summary.md)', ovLines.join('\n'));
    pushSec('Main framework and multi-line interweaving (plot/storylines.md)', [...l1.framework_lines, ...l1.storylines].join('\n'));
    if (l1.stage_skeleton.length) {
      pushSec('How the book advances by stage', l1.stage_skeleton.map((s) => s.line).join('\n'));
    }
    const l2Lines = [
      l2.hook_model ? `- Opening emotional pattern: ${l2.hook_model}` : '',
      l2.classic_80 ? `- Classic 80%: ${l2.classic_80}` : '',
      l2.innovation_20 ? `- New 20%: ${l2.innovation_20}` : '',
      l2.novice_arc ? `- Opening 20-30k-word progression: ${l2.novice_arc.line.replace(/^-\s*/, '')}` : '',
    ].filter(Boolean);
    pushSec('Opening emotional pattern and 80% classic / 20% new', l2Lines.join('\n'));
    const readerLines = [
      ...l1.reader_want.map((x) => `- Reader hook: ${trimCap(x, 150)}`),
      ...l1.core_findings.map((x) => `- Core finding: ${trimCap(x, 150)}`),
    ];
    pushSec('Reader hook and core findings', readerLines.join('\n'));
    if (l4.character_archetypes.length) {
      pushSec(
        'Character contrast and role reference (characters/*.md; learn craft only, never copy names/identities)',
        l4.character_archetypes.map((a) => `- [${a.role_pos}] ${a.summary}`).join('\n')
      );
    }
    if (l4.relations.length) {
      pushSec('Hidden character relationships and contrast (characters/relationships.md)', l4.relations.join('\n'));
    }
    if (l4.golden_finger.length) {
      pushSec('Protagonist edge usage and growth ceiling (learn feedback rhythm only; change the setup completely)', l4.golden_finger.join('\n'));
    }
    if (l4.world_systems.length) {
      pushSec('Power system and world hierarchy reference', l4.world_systems.join('\n'));
    }
    if (l1.avoid_lines.length) {
      pushSec('Avoid imitating', l1.avoid_lines.map((x) => `- ${x}`).join('\n'));
    }
    return `${lines.join('\n')}\n`;
  }

  if (payload.stage === 'opening') {
    const l2 = payload.l2_opening;
    const l2Lines = [
      l2.hook_model ? `- Opening emotional pattern: ${l2.hook_model}` : '',
      l2.classic_80 ? `- Classic 80%: ${l2.classic_80}` : '',
      l2.innovation_20 ? `- New 20%: ${l2.innovation_20}` : '',
      l2.golden_audit_metrics.length ? `- Golden-three audit: ${l2.golden_audit_metrics.join(' | ')}` : '',
      l2.novice_arc ? `- Opening 20-30k-word progression: ${l2.novice_arc.line.replace(/^-\s*/, '')}` : '',
    ].filter(Boolean);
    pushSec('Opening emotional pattern and 80% classic / 20% new', l2Lines.join('\n'));
    if (l2.golden_chapters.length) {
      pushSec(
        'Golden-three chapter-by-chapter deep breakdown reference',
        l2.golden_chapters.map((g) => `### Chapter ${g.chapter} reference\n${g.text}`).join('\n\n')
      );
    }
    if (payload.l3_opening_units && payload.l3_opening_units.length) {
      pushSec(
        'Opening-period borrowable plot units',
        payload.l3_opening_units
          .map((e) => `- ${e.unit.name} (${e.unit.span || e.unit.type}): ${(e.detail && e.detail.compact) || trimCap(e.unit.raw, 180)}`)
          .join('\n')
      );
    }
    if (payload.avoid_lines && payload.avoid_lines.length) {
      pushSec('Avoid imitating', payload.avoid_lines.map((x) => `- ${x}`).join('\n'));
    }
    return `${lines.join('\n')}\n`;
  }

  if (payload.stage === 'volume') {
    const l1 = payload.l1_skeleton;
    if (l1.overview.volumes.length) pushSec('Volume scale reference (summary.md)', l1.overview.volumes.join('\n'));
    if (l1.stage_skeleton.length) pushSec('How the book advances by stage (plot/storylines.md)', l1.stage_skeleton.map((s) => s.line).join('\n'));
    if (l1.storylines.length) pushSec('Multi-line interweaving structure', l1.storylines.join('\n'));
    const rhLines = [...l1.rhythm_overview, ...l1.rhythm_loops, ...l1.burst_summary].map((x) => `- ${trimCap(x, 155)}`);
    pushSec('Book pacing and loop cycles (plot/pacing.md)', rhLines.join('\n'));
    if (l1.foreshadow_map.length) pushSec('Cross-chapter foreshadowing layout', l1.foreshadow_map.join('\n'));
    if (payload.l3_chains.length) {
      pushSec(
        'Plot chain list (mark [INSEPARABLE] chains that must be placed as a whole)',
        payload.l3_chains
          .map((c) => {
            const strong = /strong|locked|inseparable/i.test(c.strength) ? '[INSEPARABLE]' : `[${c.strength || 'standalone'}]`;
            const extra = [
              c.escalation ? `Escalation: ${trimCap(c.escalation, 105)}` : '',
              c.handoff ? `Expectation handoff: ${trimCap(c.handoff, 105)}` : '',
            ]
              .filter(Boolean)
              .join(' | ');
            return `- ${c.id} ${c.name} ${strong}: ${c.members}${extra ? ` (${extra})` : ''}`;
          })
          .join('\n')
      );
    }
    if (payload.l3_units_overview.length) {
      pushSec(
        'Plot unit overview',
        payload.l3_units_overview
          .map((u) => `- ${u.name} (${[u.type, u.tags, u.span, u.chain && `chain:${u.chain}`, u.impact && `state change:${u.impact}`].filter(Boolean).join(' | ')})`)
          .join('\n')
      );
    }
    if (payload.em_engines.length || payload.em_headers.length) {
      pushSec(
        'Reader needs and emotion module index',
        [...payload.em_engines, ...(payload.em_headers.length ? [`- Reusable module cards: ${payload.em_headers.join('; ')}`] : [])].join('\n')
      );
    }
    if (l1.avoid_lines.length) pushSec('Avoid imitating', l1.avoid_lines.map((x) => `- ${x}`).join('\n'));
    return `${lines.join('\n')}\n`;
  }

  if (payload.stage === 'outline') {
    if (payload.l2_opening) {
      const l2 = payload.l2_opening;
      const gParts = [
        l2.hook_model ? `- Opening emotional pattern: ${l2.hook_model}` : '',
        l2.classic_80 ? `- Classic 80%: ${l2.classic_80}` : '',
        l2.innovation_20 ? `- New 20%: ${l2.innovation_20}` : '',
        l2.novice_arc ? `- Opening 20-30k-word progression: ${l2.novice_arc.line.replace(/^-\s*/, '')}` : '',
        ...l2.golden_chapters.map((g) => `Chapter ${g.chapter} reference:\n${g.text}`),
      ].filter(Boolean);
      pushSec('Opening emotional pattern and golden-three reference', gParts.join('\n'));
    }
    if (payload.l3_units && payload.l3_units.picked.length) {
      const uLines = [];
      for (const e of payload.l3_units.picked) {
        uLines.push(
          `- [${e.source}] Plot unit "${e.unit.name}" (${[e.unit.type, e.unit.tags, e.unit.span].filter(Boolean).join(' · ')}): ${(e.detail && e.detail.compact) || trimCap(e.unit.raw, 180)}`
        );
        if (e.detail && e.detail.plot_points && e.detail.plot_points.length) {
          uLines.push(`  ↳ Key beats inside: ${e.detail.plot_points.join(' → ')}`);
        }
        if (e.chain) {
          const isStrong = /strong|locked|inseparable/i.test(e.chain.strength);
          const tag = isStrong ? '[INSEPARABLE]' : `[${e.chain.strength || 'standalone'}]`;
          const extra = [
            e.chain.escalation ? trimCap(e.chain.escalation, 105) : '',
            e.chain.handoff ? `Expectation handoff: ${trimCap(e.chain.handoff, 105)}` : '',
          ]
            .filter(Boolean)
            .join(' | ');
          uLines.push(`  ↳ ${tag} plot chain ${e.chain.id} "${e.chain.name}": ${e.chain.members}${extra ? ` (${extra})` : ''}`);
          for (const sib of e.siblings || []) {
            uLines.push(`    · Next linked plot unit "${sib.name}" (${sib.span || 'same chain'}): ${trimCap(sib.summary, 90)}${sib.impact ? ` | State change: ${trimCap(sib.impact, 60)}` : ''}`);
          }
        }
      }
      pushSec('Borrowable plot units and plot chains for this section', uLines.join('\n'));
      if (payload.l3_units.evaluations.length) {
        const evalLines = payload.l3_units.evaluations.map(
          (ev) =>
            `- **${ev.unit}**:\n  1. ${ev.impact_check}\n  2. ${ev.role_check}\n  3. ${ev.scene_check}\n  4. Rewrite suggestion: ${ev.chain_policy}`
        );
        pushSec('Check three things before borrowing (plot, character, setting)', evalLines.join('\n'));
      }
    }
    if (payload.plot_recall) pushSec('Matched emotion modules and pacing reference', payload.plot_recall.text);
    if (payload.scene_progression && payload.scene_progression.length) {
      pushSec(
        'Core scene information reveal reference (step-by-step reveal pattern)',
        payload.scene_progression.map((s) => `- ${s.scene}: ${trimCap(s.summary, 250)}`).join('\n')
      );
    }
    if (payload.cross_chapter_rhythm) pushSec('Cross-chapter emotional rhythm reference', `- ${payload.cross_chapter_rhythm}`);
    if (payload.title_baseline) pushSec('Primary benchmark chapter-title style baseline', `- ${payload.title_baseline}`);
    if (payload.secondary_hints) pushSec('Secondary benchmark single-point structure reference', payload.secondary_hints);
    if (payload.avoid_lines && payload.avoid_lines.length) {
      pushSec('Avoid imitating', payload.avoid_lines.map((x) => `- ${x}`).join('\n'));
    }
    return `${lines.join('\n')}\n`;
  }

  if (payload.stage === 'draft') {
    lines.push(`> ${payload.guardrail}`);
    if (payload.prose_slices) pushSec('Same-genre source excerpts', payload.prose_slices);
    if (payload.guardrails) pushSec('Pacing anchors and pitfalls', payload.guardrails);
    if (payload.golden_chapter) {
      pushSec(`Golden-three entry anchor (Chapter ${payload.golden_chapter.chapter})`, payload.golden_chapter.text);
    }
    if (payload.scene_progression && payload.scene_progression.length) {
      const s = payload.scene_progression[0];
      pushSec('Core scene reveal for this scene (learn order only)', `- ${s.scene}: ${trimCap(s.summary, 200)}`);
    } else if (payload.plot_recall) {
      pushSec('Emotion and pacing anchors', trimCap(payload.plot_recall.text, 260));
    }
    return `${lines.join('\n')}\n`;
  }

  // stage === 'revise'
  lines.push(`> ${payload.guardrail}`);
  if (payload.l2_opening_check) {
    const l2 = payload.l2_opening_check;
    const bits = [
      l2.hook_model ? `- Opening emotional pattern: ${l2.hook_model}` : '',
      l2.golden_audit_metrics.length ? `- Golden-three measured reference: ${l2.golden_audit_metrics.join(' | ')}` : '',
      ...l2.golden_chapters.map((g) => `Chapter ${g.chapter} comparison:\n${g.text}`),
    ].filter(Boolean);
    pushSec('Opening retention and emotional pattern comparison', bits.join('\n'));
  }
  if (payload.plot_recall) pushSec('Emotional progression and core scene reveal comparison', payload.plot_recall.text);
  if (payload.style_targets) pushSec('Style reference data', `- ${payload.style_targets}`);
  if (payload.guardrails) pushSec('Dialogue tone, within-chapter emotional shifts, and pitfalls', payload.guardrails);
  if (payload.golden_quotes && payload.golden_quotes.length) {
    pushSec(
      'Standout lines and emotional polish reference (learn contrast only; never copy originals)',
      payload.golden_quotes
        .map(
          (q) =>
            `- [${q.tag}] ${trimCap(q.quote, 110)}${q.template ? ` | Adaptation idea: ${trimCap(q.template, 90)}` : ''}`
        )
        .join('\n')
    );
  }
  if (payload.prose_slice) pushSec('Same-genre source excerpt comparison', payload.prose_slice);
  if (payload.avoid_lines && payload.avoid_lines.length) {
    pushSec('Source weaknesses and avoid-imitating red lines', payload.avoid_lines.map((x) => `- ${x}`).join('\n'));
  }
  return `${lines.join('\n')}\n`;
}

function parseChapterRange(raw) {
  const m = /^\s*(\d+)\s*(?:-\s*(\d+))?\s*$/.exec(String(raw || ''));
  if (!m) return null;
  const a = Number(m[1]);
  const b = Number(m[2] || m[1]);
  if (a < 1 || b < a) return null;
  return [a, b];
}

function parseArgs(argv) {
  const opts = {
    stage: '',
    project: '',
    benchmark: '',
    volume: null,
    chapters: null,
    chapter: null,
    query: '',
    json: false,
    help: false,
  };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') opts.help = true;
    else if (arg === '--stage' && argv[i + 1]) opts.stage = argv[++i];
    else if (arg.startsWith('--stage=')) opts.stage = arg.slice('--stage='.length);
    else if (arg === '--project' && argv[i + 1]) opts.project = argv[++i];
    else if (arg.startsWith('--project=')) opts.project = arg.slice('--project='.length);
    else if (arg === '--benchmark' && argv[i + 1]) opts.benchmark = argv[++i];
    else if (arg.startsWith('--benchmark=')) opts.benchmark = arg.slice('--benchmark='.length);
    else if (arg === '--volume' && argv[i + 1]) opts.volume = Number(argv[++i]);
    else if (arg.startsWith('--volume=')) opts.volume = Number(arg.slice('--volume='.length));
    else if (arg === '--chapters' && argv[i + 1]) opts.chapters = parseChapterRange(argv[++i]);
    else if (arg.startsWith('--chapters=')) opts.chapters = parseChapterRange(arg.slice('--chapters='.length));
    else if (arg === '--chapter' && argv[i + 1]) opts.chapter = Number(argv[++i]);
    else if (arg.startsWith('--chapter=')) opts.chapter = Number(arg.slice('--chapter='.length));
    else if (arg === '--query' && argv[i + 1]) opts.query = argv[++i];
    else if (arg.startsWith('--query=')) opts.query = arg.slice('--query='.length);
    else if (arg === '--json') opts.json = true;
    else return { error: `unknown argument: ${arg}` };
  }
  return opts;
}

function main(argv = process.argv.slice(2)) {
  const opts = parseArgs(argv);
  if (opts.help) {
    process.stdout.write(USAGE);
    return 0;
  }
  if (opts.error || !VALID_STAGES.has(opts.stage)) {
    process.stderr.write(`Argument error: ${opts.error || 'need --stage world|opening|volume|outline|draft|revise|all'}\n${USAGE}`);
    return 2;
  }
  const located = locateLongBenchmarks(opts.project || null, opts.benchmark || null);
  if (located.error) {
    process.stderr.write(`${located.error}\n`);
    return 2;
  }
  if (!located.primary) {
    const message = located.disabled
      ? 'Author declared "Primary benchmark: none" in settings/genre-positioning.md; skipped benchmark recall and will use book settings and genre pack directly.'
      : 'No usable long-form benchmark breakdown found; use book settings and genre pack directly.';
    const payload = { ok: true, found: false, disabled: Boolean(located.disabled), stage: opts.stage, message };
    if (opts.json) process.stdout.write(`${JSON.stringify(payload, null, 2)}\n`);
    else process.stdout.write(`${message}\n`);
    return 0;
  }

  if (opts.stage === 'all') {
    const stages = ['world', 'opening', 'volume', 'outline', 'draft', 'revise'];
    const results = {};
    for (const st of stages) {
      results[st] = buildStagePayload(st, located.primary, located.secondaries, opts);
    }
    if (opts.json) {
      process.stdout.write(`${JSON.stringify({ ok: true, found: true, stage: 'all', benchmark: located.primary.name, results }, null, 2)}\n`);
    } else {
      process.stdout.write(`${stages.map((st) => renderStageText(results[st])).join('\n')}`);
    }
    return 0;
  }

  const payload = buildStagePayload(opts.stage, located.primary, located.secondaries, opts);
  if (opts.json) {
    process.stdout.write(`${JSON.stringify({ ok: true, found: true, ...payload }, null, 2)}\n`);
  } else {
    process.stdout.write(renderStageText(payload));
  }
  return 0;
}

if (require.main === module) {
  process.exitCode = main();
}

module.exports = {
  parseBenchmarkPlotCatalog,
  parsePlotUnitCardDetail,
  extractL1Skeleton,
  extractL2Opening,
  extractL4Assets,
  recallL3UnitsAndChains,
  buildUnitMatchEvaluation,
  buildStagePayload,
  renderStageText,
  main,
};
