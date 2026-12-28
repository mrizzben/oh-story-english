'use strict';

/**
 * Short-form English AI-prose detector profile and thresholds (whole-story scale, ~5,000-9,000 words).
 * Short-only rules (plastic stock-reaction density and short thresholds/messages) live here.
 */

const SHORT_PLASTIC_REACTION_RE = /\b(?:eyes?\s+(?:widened|narrowed|flashed|softened|darkened|filled\s+with\s+tears)|widened\s+(?:her|his|their)\s+eyes|jaw\s+(?:clenched|tightened|dropped)|clenched\s+(?:her|his|their)\s+jaw|heart\s+(?:hammered|pounded|raced|skipped\s+a\s+beat)|blood\s+ran\s+cold|breath\s+(?:caught|hitched)|let\s+out\s+a\s+(?:shaky\s+)?breath|swallowed\s+hard|stomach\s+(?:dropped|churned)|knuckles\s+whitened|cheeks?\s+(?:flushed|paled|turned\s+(?:red|pale))|voice\s+(?:cracked|wavered|dropped\s+to\s+a\s+whisper)|shiver\s+ran\s+down|fingers?\s+curled\s+into\s+fists|tears\s+(?:welled|brimmed|streamed))\b/gi;
const SHORT_PLASTIC_REACTION_MIN_HITS = 4;
const SHORT_PLASTIC_REACTION_PER_KILO = 0.5;

function findShortPlasticReactionTic(proseLines, scale, helpers) {
  let hits = 0;
  let narrativeWords = 0;
  let firstLine = null;
  const samples = [];

  for (const { text, lineNo } of proseLines) {
    const trimmed = text.trim();
    if (!trimmed || helpers.isDivider(trimmed) || helpers.isStructural(trimmed)) continue;
    const narrative = helpers.stripQuoted(trimmed);
    narrativeWords += helpers.countWords(narrative);
    SHORT_PLASTIC_REACTION_RE.lastIndex = 0;
    let m;
    while ((m = SHORT_PLASTIC_REACTION_RE.exec(narrative)) !== null) {
      hits += 1;
      if (firstLine === null) firstLine = lineNo;
      const sample = helpers.compact(m[0]);
      if (samples.length < 6 && !samples.includes(sample)) samples.push(sample);
    }
  }

  const minHits = Math.max(SHORT_PLASTIC_REACTION_MIN_HITS, Math.round(2 * scale));
  if (narrativeWords === 0 || hits < minHits) return [];
  const perKilo = (hits / narrativeWords) * 1000;
  if (perKilo < SHORT_PLASTIC_REACTION_PER_KILO) return [];
  return [{
    line: firstLine,
    column: 1,
    type: 'short-plastic-reaction-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Short-form plastic reaction density (${hits} hits, ${perKilo.toFixed(1)} per 1,000 words): stock eyes/jaw/heart/breath beats read as AI filler; keep only physical reactions with consequences and replace the rest with a concrete object, a line of pushback, or a checkable detail.`,
    excerpt: helpers.compact(samples.join(' | ')),
  }];
}

const SHORT_PROFILE = Object.freeze({
  mode: 'short',
  longParagraphWords: (para, helpers) => (helpers.isMostlyDialogue(para) ? 100 : 70),
  stutterMinRun: 6,
  stutterMaxWords: 6,
  staccatoMaxMedianWords: 5,
  staccatoMinParas: 15,
  staccatoMinWords: 200,
  scaleUnitWords: 4500,
  emDash: Object.freeze({
    advisoryMinHits: 6,
    advisoryPerKilo: 1.5,
    allowReviewRequired: false,
    reviewMinHits: Infinity,
    reviewPerKilo: Infinity,
  }),
  ellipsis: Object.freeze({ minHits: 6, perKilo: 3.5 }),
  exclamation: Object.freeze({ narPerKilo: 8.0, totalMinHits: 18, totalPerKilo: 5.0 }),
  stockReaction: Object.freeze({ minHits: 5, perKilo: 1.0 }),
  cliche: Object.freeze({ minHits: 5, perKilo: 1.0 }),
  metaphor: Object.freeze({ minHits: 10, perKilo: 2.0 }),
  reasoning: Object.freeze({ minHits: 6, coreMinHits: 3, minLinks: 3, minBuckets: 2, perKilo: 3.0 }),
  abstractSummary: Object.freeze({ minHits: 3, perKilo: 2.0 }),
  negationPairMinHits: 6,
  dialecticMinHits: 2,
  dramatic: Object.freeze({ coreMinHits: 4, corePerKilo: 1.0, actionMinHits: 12, actionPerKilo: 3.0 }),
  romance: Object.freeze({ minHits: 3, perKilo: 0.8 }),
  notIsAdvisoryMinHits: 3,
  voiceContrastAdvisoryMinHits: 2,
  negationParadeAdvisoryMinHits: 2,
  calmSimileAdvisoryMinHits: 1,
  notIsBlockingThreshold: (scale) => Math.max(6, Math.round(3 * scale)),
  trailer: Object.freeze({
    scanSpoilerAsReview: false,
    spoilerMessage: 'Short-story ending spoiler hook: keep when the later payoff is concrete; cut vague "she had no idea what was coming" telegraphing.',
    endingMessage: 'Trailer-style ending: "everything was about to change" or "this was only the beginning" is AI ending narration; stop on a concrete decision, action, image, or callback line.',
    summaryMessage: 'Ending status summary: "That was the day everything changed", "in the end she realized", or "the rest was history" states the outline ending as a summary. End on the concrete action, payoff image, or line of dialogue.',
  }),
  extraScanners(proseLines, scale, helpers) {
    return findShortPlasticReactionTic(proseLines, scale, helpers);
  },
});

module.exports = { SHORT_PROFILE };
