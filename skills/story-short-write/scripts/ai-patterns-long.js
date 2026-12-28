'use strict';

/**
 * Long-form English AI-prose detector profile and thresholds (chapter scale, ~2,000-3,500 words).
 * Long-only rules (overcompressed fragments, low connective density) live here; shared rules and
 * scanner helpers live in check-ai-patterns.js.
 */

const FUNCTION_WORD_RE = /\b(?:the|a|an|is|was|are|were|be|been|being|am|to|of|in|on|for|with|and|but|that|it|its|he|she|they|i|you|we|his|her|their|our|my|your|as|at|by|from|not|have|had|has|do|did|does|would|could|should|will|can|just|then|when|while|if|or|so|than|this|these|those|there|here)\b/gi;
const CONNECTIVE_RE = /\b(?:and|but|or|so|because|though|although|while|when|if|then|yet|still|however|actually|really|maybe|perhaps|just|even|only|since|before|after|until|unless|whether|rather|instead|anyway|somehow|finally|meanwhile|besides|otherwise|indeed|of course|at least|sort of|kind of|i mean|you know|as if|as though|which|that)\b/gi;

const OVERCOMPRESSED_MIN_WORDS = 900;
const OVERCOMPRESSED_MIN_PARAS = 30;
const OVERCOMPRESSED_SHORT_MAX_WORDS = 10;
const OVERCOMPRESSED_SHORT_RATIO = 0.55;
const OVERCOMPRESSED_MAX_FUNCTION_RATIO = 0.28;

const LOW_CONNECTIVE_MIN_WORDS = 600;
const LOW_CONNECTIVE_MAX_PER_KILO = 25;
const LOW_CONNECTIVE_TINY_WORDS = 6;
const LOW_CONNECTIVE_TINY_RATIO = 0.45;
const LOW_CONNECTIVE_LONG_WORDS = 18;
const LOW_CONNECTIVE_LONG_RATIO = 0.05;
const DRY_NARRATION_MIN_WORDS = 500;
const DRY_NARRATION_MIN_UNIQUE_PARAS = 6;
const DRY_NARRATION_MIN_MEDIAN_WORDS = 25;
const DRY_NARRATION_MAX_CONN_PER_KILO = 15;

function findOvercompressedProseTic(proseLines, helpers) {
  let narrativeWords = 0;
  let narrativeParas = 0;
  let shortParas = 0;
  let functionHits = 0;
  let firstLine = null;
  const samples = [];

  for (const { text, lineNo } of proseLines) {
    const trimmed = text.trim();
    if (!trimmed || helpers.isDivider(trimmed) || helpers.isStructural(trimmed)) continue;
    const narrative = helpers.stripQuoted(trimmed).trim();
    const words = helpers.countWords(narrative);
    if (words === 0) continue;
    if (firstLine === null) firstLine = lineNo;
    narrativeParas += 1;
    narrativeWords += words;
    if (words <= OVERCOMPRESSED_SHORT_MAX_WORDS) {
      shortParas += 1;
      if (samples.length < 6) samples.push(helpers.compact(narrative));
    }
    FUNCTION_WORD_RE.lastIndex = 0;
    while (FUNCTION_WORD_RE.exec(narrative) !== null) functionHits += 1;
  }

  if (narrativeWords < OVERCOMPRESSED_MIN_WORDS || narrativeParas < OVERCOMPRESSED_MIN_PARAS) return [];
  const shortRatio = shortParas / narrativeParas;
  if (shortRatio < OVERCOMPRESSED_SHORT_RATIO) return [];
  const functionRatio = functionHits / narrativeWords;
  if (functionRatio >= OVERCOMPRESSED_MAX_FUNCTION_RATIO) return [];

  return [{
    line: firstLine,
    column: 1,
    type: 'overcompressed-prose-tic',
    severity: 'advisory',
    message: `Overcompressed fragments: ${shortParas} of ${narrativeParas} narrative paragraphs are ${OVERCOMPRESSED_SHORT_MAX_WORDS} words or fewer (${(shortRatio * 100).toFixed(0)}%) with only ${(functionRatio * 100).toFixed(0)}% function words; read for outline-like gaps and restore connectives only where a real break occurs. Keep deliberate staccato beats; do not pad.`,
    excerpt: helpers.compact(samples.join(' | ')),
  }];
}

function findLowConnectiveDensityTic(proseLines, helpers) {
  let bodyWords = 0;
  let connectiveHits = 0;
  let firstLine = null;
  const sentenceWords = [];
  const samples = [];
  const pureNarrWords = [];
  const uniquePureNarr = new Set();

  for (const { text, lineNo } of proseLines) {
    const trimmed = text.trim();
    if (!trimmed || helpers.isDivider(trimmed) || helpers.isStructural(trimmed)) continue;

    if (!helpers.hasQuotes(trimmed)) {
      const paraWords = helpers.countWords(trimmed);
      if (paraWords > 0) {
        pureNarrWords.push(paraWords);
        uniquePureNarr.add(trimmed.replace(/\s+/g, ' ').toLowerCase());
      }
    }

    const narrative = helpers.stripQuoted(trimmed).trim();
    const words = helpers.countWords(narrative);
    if (words === 0) continue;
    if (firstLine === null) firstLine = lineNo;
    bodyWords += words;
    CONNECTIVE_RE.lastIndex = 0;
    while (CONNECTIVE_RE.exec(narrative) !== null) connectiveHits += 1;

    for (const sentence of helpers.splitSentences(narrative)) {
      const w = helpers.countWords(sentence);
      if (w === 0) continue;
      sentenceWords.push(w);
      if (w <= LOW_CONNECTIVE_TINY_WORDS && samples.length < 6) samples.push(sentence);
    }
  }

  if (bodyWords === 0 || sentenceWords.length === 0) return [];
  const connPerKilo = (connectiveHits / bodyWords) * 1000;

  if (bodyWords >= LOW_CONNECTIVE_MIN_WORDS) {
    const tinyRatio = sentenceWords.filter((w) => w <= LOW_CONNECTIVE_TINY_WORDS).length / sentenceWords.length;
    const longRatio = sentenceWords.filter((w) => w >= LOW_CONNECTIVE_LONG_WORDS).length / sentenceWords.length;
    if (
      tinyRatio >= LOW_CONNECTIVE_TINY_RATIO &&
      longRatio < LOW_CONNECTIVE_LONG_RATIO &&
      connPerKilo < LOW_CONNECTIVE_MAX_PER_KILO
    ) {
      return [{
        line: firstLine,
        column: 1,
        type: 'low-connective-density-tic',
        severity: 'advisory',
        message: `Telegraphic outline feel: ${(tinyRatio * 100).toFixed(0)}% of narrative sentences are ${LOW_CONNECTIVE_TINY_WORDS} words or fewer and connectives are only ${connPerKilo.toFixed(1)} per 1,000 words; check for missing subject or cause and restore natural transitions only where a real gap occurs.`,
        excerpt: helpers.compact(samples.join(' | ')),
      }];
    }
  }

  if (bodyWords >= DRY_NARRATION_MIN_WORDS && uniquePureNarr.size >= DRY_NARRATION_MIN_UNIQUE_PARAS && pureNarrWords.length > 0) {
    const sorted = [...pureNarrWords].sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    if (median >= DRY_NARRATION_MIN_MEDIAN_WORDS && connPerKilo <= DRY_NARRATION_MAX_CONN_PER_KILO) {
      const drySamples = proseLines
        .filter(({ text }) => {
          const t = text.trim();
          return t && !helpers.isDivider(t) && !helpers.isStructural(t) && !helpers.hasQuotes(t);
        })
        .slice(0, 4)
        .map(({ text }) => helpers.compact(text.trim()));
      return [{
        line: firstLine,
        column: 1,
        type: 'low-connective-density-tic',
        severity: 'advisory',
        message: `Dry script-like narration: pure narrative paragraphs have a median of ${median} words but only ${connPerKilo.toFixed(1)} connectives per 1,000 words; check whether character stakes and thinking have been drained out, then restore only natural transitions.`,
        excerpt: helpers.compact(drySamples.join(' | ')),
      }];
    }
  }

  return [];
}

const LONG_PROFILE = Object.freeze({
  mode: 'long',
  longParagraphWords: (para, helpers) => (helpers.isMostlyDialogue(para) ? 180 : 140),
  stutterMinRun: 5,
  stutterMaxWords: 6,
  staccatoMaxMedianWords: 6,
  staccatoMinParas: 15,
  staccatoMinWords: 200,
  scaleUnitWords: 4500,
  emDash: Object.freeze({
    advisoryMinHits: 4,
    advisoryPerKilo: 1.5,
    allowReviewRequired: true,
    reviewMinHits: 8,
    reviewPerKilo: 2.5,
  }),
  ellipsis: Object.freeze({ minHits: 10, perKilo: 6.0 }),
  exclamation: Object.freeze({ narPerKilo: 8.0, totalMinHits: 15, totalPerKilo: 5.0 }),
  stockReaction: Object.freeze({ minHits: 4, perKilo: 1.5 }),
  cliche: Object.freeze({ minHits: 4, perKilo: 1.5 }),
  metaphor: Object.freeze({ minHits: 7, perKilo: 3.0 }),
  reasoning: Object.freeze({ minHits: 6, coreMinHits: 3, minLinks: 3, minBuckets: 2, perKilo: 3.0 }),
  abstractSummary: Object.freeze({ minHits: 3, perKilo: 2.0 }),
  negationPairMinHits: 3,
  dialecticMinHits: 2,
  dramatic: Object.freeze({ coreMinHits: 3, corePerKilo: 1.5, actionMinHits: 8, actionPerKilo: 3.0 }),
  romance: Object.freeze({ minHits: 3, perKilo: 0.8 }),
  notIsAdvisoryMinHits: 1,
  voiceContrastAdvisoryMinHits: 1,
  negationParadeAdvisoryMinHits: 1,
  calmSimileAdvisoryMinHits: 1,
  notIsBlockingThreshold: (scale) => 3 * scale,
  trailer: Object.freeze({
    scanSpoilerAsReview: true,
    endingMessage: 'Trailer-style ending: "little did she know", "in that moment everything changed", or "the real fight was only beginning" is AI ending narration. Stop on a concrete decision, action, image, or line of dialogue and let the event hang.',
    summaryMessage: 'Ending status summary: "That was the day everything changed", "in the end she realized", or "the rest was history" turns the outline ending into a summary statement. Land it on the last concrete action, choice, image, or line of dialogue.',
  }),
  extraScanners(proseLines, _scale, helpers) {
    return [
      ...findOvercompressedProseTic(proseLines, helpers),
      ...findLowConnectiveDensityTic(proseLines, helpers),
    ];
  },
});

module.exports = { LONG_PROFILE };
