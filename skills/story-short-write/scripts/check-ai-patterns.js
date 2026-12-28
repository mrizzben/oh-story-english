#!/usr/bin/env node
'use strict';

const fs = require('fs');
const path = require('path');
const { loadStyleWhitelist, maskStyleText } = require('./style-whitelist.js');
const { LONG_PROFILE } = require('./ai-patterns-long.js');
const { SHORT_PROFILE } = require('./ai-patterns-short.js');

function getProfile(mode) {
  return mode === 'short' ? SHORT_PROFILE : LONG_PROFILE;
}

const USAGE = `Usage: node check-ai-patterns.js [--check] [--json | --summary] [--mode=auto|long|short] [--fail-on=blocking|review_required|all] [--respect-skip] <file...>
       node check-ai-patterns.js --list-review-classes

Detect English AI-prose tells that need a human rewrite:
  - not-X-but-Y / not just X but Y / it wasn't X, it was Y comparisons, and X-not-Y reversals
  - quiet-voice contrast, calm-as-if-similes, no-X-no-Y-only-Z negation parades
  - em dash overuse in narration, run-on paragraphs, staccato short-sentence runs
  - stock phrases and cliches (testament to, symphony of, little did she know, in that moment,
    breath/jaw/eyes stock reactions, wave-of-emotion and silence cliches)
  - metaphor density, over-explanation chains, abstract theme summaries, dialectic hedging
  - dramatic/romance cliche density, exclamation/ellipsis spam
  - long-form overcompressed fragments, low connective density, dry script-like narration
  - short-form plastic stock-reaction density
  - trailer-style endings and ending status summaries

Findings carry severity review_required (high-risk template families at or above the profile threshold),
advisory (density hints for human/LLM judgment), and review mechanical|semantic. Single hits of
template families in long mode downgrade to semantic advisory; dense clusters require review-and-ack.
--summary prints one line of counts and does not fail unless --fail-on is explicit.
--fail-on=blocking exits 1 only on blocking findings (this detector emits none); --fail-on=review_required
exits 1 on blocking or review_required; --fail-on=all exits 1 on any finding.
--list-review-classes prints the mechanical/semantic map as JSON.
Each finding has: file, line, column, type, severity, message, excerpt, review.
HTML comments are metadata, not prose, and are never scanned. A header comment
"<!-- deslop: skip -->" is honored only with --respect-skip (downgrades review_required to advisory).
Book-local .deslop-whitelist literal spans are excluded from style scanning (no regex or ancestor inheritance).

The script reports findings only. It never rewrites text; the safe fix is contextual: delete the
setup, state the positive term directly, or show it via action, detail, or dialogue.`;

const REVIEW_CLASSES = Object.freeze({
  'not-is-comparison': 'mechanical',
  'voice-contrast': 'mechanical',
  'calm-simile': 'mechanical',
  'negation-parade': 'mechanical',
  'reverse-not-is': 'mechanical',
  'trailer-ending': 'mechanical',
  'trailer-summary': 'mechanical',
  'em-dash': 'mechanical',
  'long-paragraph': 'mechanical',
  'period-stutter': 'mechanical',
  'micro-action-tic': 'mechanical',
  'negation-pair-tic': 'semantic',
  'cliche-density-tic': 'mechanical',
  'stock-reaction-tic': 'semantic',
  'action-list-tic': 'semantic',
  'abstract-summary-tic': 'semantic',
  'metaphor-density-tic': 'semantic',
  'reasoning-chain-tic': 'semantic',
  'system-notice-formality-tic': 'semantic',
  'overcompressed-prose-tic': 'semantic',
  'low-connective-density-tic': 'semantic',
  'idle-prop-decoration-tic': 'semantic',
  'quote-emphasis-tic': 'semantic',
  'formulaic-parallelism': 'semantic',
  'ellipsis-density-tic': 'semantic',
  'exclamation-density-tic': 'semantic',
  'dramatic-cliche-tic': 'semantic',
  'romance-cliche-tic': 'semantic',
  'short-plastic-reaction-tic': 'semantic',
  'staccato-paragraph-tic': 'semantic',
  'dialectic-hedging-tic': 'semantic',
});

// The header marker "<!-- deslop: skip -->" is honored only with --respect-skip.
const DESLOP_SKIP_PATTERN = /<!--[ \t]*deslop[ \t]*:[ \t]*skip[ \t]*-->/i;

const VOICE_CONTRAST_BLOCKING_MIN_HITS = 2;
const CALM_SIMILE_BLOCKING_MIN_HITS = 2;
const NEGATION_PARADE_BLOCKING_MIN_HITS = 2;
const TRAILER_ENDING_BLOCKING_MIN_HITS = 2;
const shortSpoilerFindings = new WeakSet();

const NOT_IS_PATTERNS = [
  /\bnot\s+(?:just|only|merely|simply)\s+[^.!?;—\n]{1,80}?\bbut(?:\s+also)?\b/gi,
  /\bnot\s+[^.!?;,:—\n]{1,60}?,\s*(?:but|rather|instead)\b/gi,
  /\bnot\s+[^.!?;,:—\n]{1,60}?,\s*(?:just|simply|only)\b/gi,
  /(?:(?:['’]s|is|was|are|were)\s+not|wasn['’]t|isn['’]t|aren['’]t|weren['’]t)\s+(?:just|only|merely|simply)?\s*[^.!?;,—\n]{1,60}?,\s*(?:it['’]s|it\s+is|it\s+was|he['’]s|he\s+was|she['’]s|she\s+was|they['’]re|they\s+were|this\s+is|that\s+is|that\s+was|but|rather|instead|just|only|simply|merely)\b/gi,
  /\bit['’]s\s+not\s+[^.!?;,—\n]{1,60}?,\s*(?:it['’]s|it\s+is|it\s+was)\b/gi,
];

const REVERSE_NOT_IS_PATTERNS = [
  /\b(?:it|he|she|they|this|that|there)\s+(?:was|is|were|are|['’]s)\s+[^.!?;,—\n]{1,60}?,\s*not\s+(?!because|for|to|that|when|what|who|how|where|whether|if|could|would|did|does)\b[^.!?;!\n]{1,60}/gi,
];

const VOICE_CONTRAST_PATTERNS = [
  /\b(?:voice|tone|words?|reply|answer)\b[^.!?\n]{0,30}\b(?:quiet|low|soft|calm|flat|steady|measured|barely\s+(?:above\s+)?a\s+whisper|hardly\s+audible|whisper)\b[^.!?\n]{0,30}\b(?:yet|but|still|somehow|and\s+yet)\b[^.!?\n]{0,60}/gi,
  /\b(?:said|replied|answered|whispered|murmured|asked)\s+(?:quietly|softly|calmly|flatly|evenly|barely\s+above\s+a\s+whisper)\b[^.!?\n]{0,20}\b(?:yet|but|still|and\s+yet)\b[^.!?\n]{0,60}/gi,
];

const CALM_SIMILE_PATTERNS = [
  /\b(?:calm(?:ly)?|flat(?:ly)?|even(?:ly)?|mild(?:ly)?|matter-of-fact(?:ly)?|nonchalant(?:ly)?|detached(?:ly)?)\b[^.!?\n]{0,25}(?:,\s*|\s+)(?:as\s+if|as\s+though)\b[^.!?\n]{2,80}/gi,
  /\b(?:calm(?:ly)?|flat(?:ly)?|even(?:ly)?|mild(?:ly)?|matter-of-fact(?:ly)?|nonchalant(?:ly)?)\b[^.!?\n]{0,25}(?:,\s*|\s+)like\s+(?:she|he|they|someone|somebody|a\s+(?:person|man|woman))\s+(?:was\s+)?(?:reading|discussing|ordering|commenting|reciting|reviewing|talking\s+about)\b[^.!?\n]{0,60}/gi,
  /\b(?:voice|tone|words?)\b[^.!?\n]{0,15}\b(?:calm|flat|even|level|mild|detached)\b[^.!?\n]{0,15}(?:as\s+if|as\s+though)\b[^.!?\n]{2,80}/gi,
  /\b(?:as\s+if|as\s+though|like)\s+(?:discussing|commenting\s+on|reading|reciting|ordering|talking\s+about)\s+(?:the\s+|tomorrow['’]s\s+)?(?:weather|grocery\s+list|shopping\s+list|morning\s+news|news|prices|nothing\s+at\s+all|what\s+to\s+have\s+for\s+dinner)\b/gi,
];

const NEGATION_PARADE_PATTERNS = [
  /\bno\s+(?:more\s+)?[^,.;!?—\n]{1,30},\s*no\s+(?:more\s+)?[^,.;!?—\n]{1,30},\s*no\s+/gi,
  /\bno\s+[^,.;!?—\n]{1,30},\s*(?:and\s+)?no\s+[^,.;!?—\n]{1,30}[.;—]\s*(?:only|just|nothing\s+but)\b/gi,
  /\bnever\s+[^,.;!?—\n]{1,30},\s*never\s+[^,.;!?—\n]{1,30},\s*never\s+/gi,
  /\bnothing\s+[^,.;!?—\n]{1,30},\s*nothing\s+[^,.;!?—\n]{1,30},\s*(?:only|just)\b/gi,
];

const NEGATION_PAIR_PATTERNS = [
  /\b(?:not|never|no)\s+[^,.;!?—\n]{1,40},\s*(?:and\s+|nor\s+|or\s+)?(?:not|never|no)\s+[^,.;!?—\n]{1,40}/gi,
  /\b(?:didn['’]t|doesn['’]t|don['’]t|hadn['’]t|hasn['’]t|haven['’]t|wasn['’]t|weren['’]t|isn['’]t|aren['’]t|couldn['’]t|wouldn['’]t|shouldn['’]t)\s+[^,.;!?—\n]{1,40},\s*(?:and\s+)?(?:didn['’]t|doesn['’]t|don['’]t|hadn['’]t|hasn['’]t|haven['’]t|wasn['’]t|weren['’]t|isn['’]t|aren['’]t|couldn['’]t|wouldn['’]t|shouldn['’]t|never)\b/gi,
];

const TRAILER_SPOILER_PATTERNS = [
  /\b(?:little\s+did\s+(?:she|he|they|we|i)\s+(?:know|realize|understand)|(?:she|he|they)\s+(?:had|would\s+have)\s+no\s+idea\s+(?:that|what|how)|what\s+(?:none\s+of\s+them|no\s+one|she|he)\s+(?:knew|realized)\s+(?:was|that)|(?:if\s+only\s+)?(?:she|he|they)\s+(?:had|would)\s+known\s+(?:that|what)|none\s+of\s+them\s+(?:knew|realized)\s+(?:that|what))\b/gi,
];

const TRAILER_CLICHE_PATTERNS = [
  /\b(?:in\s+that\s+moment,?\s+everything\s+changed|everything\s+(?:was\s+about\s+to\s+change|changed\s+in\s+that\s+moment|would\s+never\s+be\s+the\s+same|changed\s+forever)|the\s+real\s+(?:fight|battle|journey|story|game|war)\s+(?:was|had)\s+(?:only\s+)?(?:just\s+)?(?:beginning|about\s+to\s+begin)|this\s+was\s+only\s+the\s+(?:beginning|start)|only\s+time\s+would\s+tell|but\s+that(?:['’]s|\s+is)\s+another\s+story|(?:and\s+)?so\s+it\s+(?:began|started)|to\s+be\s+continued)\b/gi,
];

const TRAILER_SUMMARY_PATTERNS = [
  /\b(?:that|this|it)\s+(?:was|is)\s+(?:the|a)\s+(?:day|night|moment|hour|year|chapter)\s+(?:(?:that|when|in\s+which)\s+)?(?:everything|nothing|her\s+life|his\s+life|their\s+lives|the\s+world|fate)\b[^.!?\n]{0,60}\b(?:changed|shifted|ended|began|started|would\s+(?:never|change|be\s+the\s+same))\b/gi,
  /\b(?:everything|nothing)\s+(?:was\s+about\s+to|had\s+just)\s+(?:change|changed|begin|began)\b/gi,
  /\b(?:in\s+the\s+end|ultimately)\s*,\s*(?:she|he|they|it)\s+(?:had\s+)?(?:learned|realized|understood)\s+(?:that\s+)?(?:life|love|the\s+truth|sometimes|some\s+things|nothing)\b[^.!?\n]{0,60}/gi,
  /\b(?:that|this)\s+(?:was|is)\s+the\s+(?:beginning|end)\s+of\s+something\b[^.!?\n]{0,40}/gi,
  /\bthe\s+rest,?\s+(?:as\s+they\s+say,?\s+)?was\s+history\b/gi,
  /\b(?:a\s+)?(?:new\s+chapter|new\s+beginning|new\s+life)\s+(?:began|started|dawned|unfolded)\b/gi,
];

const STOCK_REACTION_PATTERNS = [
  { re: /\b(?:let\s+out|released|exhaled|blew\s+out|breathed\s+out)\s+(?:a\s+)?(?:shaky\s+|shuddering\s+|long\s+|slow\s+|ragged\s+)?breath\s+(?:that\s+)?(?:she|he|they)\s+(?:didn['’]t|hadn['’]t)\s+(?:know|realize)\s+(?:she|he|they)\s+(?:was|were)\s+holding\b/gi, highRisk: true },
  { re: /\bbreath\s+(?:she|he|they)\s+(?:didn['’]t|hadn['’]t)\s+(?:know|realize)\s+(?:she|he|they)\s+(?:was|were)\s+holding\b/gi, highRisk: true },
  { re: /\b(?:let\s+out|released|exhaled|blew\s+out|breathed\s+out)\s+(?:a\s+)?(?:shaky\s+|shuddering\s+|long\s+|slow\s+|ragged\s+)?breath\b/gi },
  { re: /\bswallowed\s+(?:hard|thickly|dryly|past\s+the\s+lump)\b/gi },
  { re: /\b(?:lump|knot)\s+(?:in|of)\s+(?:her|his|their)\s+(?:throat|stomach|chest)\b/gi },
  { re: /\b(?:her|his|their)\s+jaw\s+(?:tightened|clenched|ticked|worked|twitched)\b/gi },
  { re: /\bclenched\s+(?:her|his|their)\s+jaw\b/gi },
  { re: /\b(?:a\s+)?muscle\s+(?:feathered|ticked|twitched|worked)\s+in\s+(?:her|his|their)\s+jaw\b/gi },
  { re: /\b(?:her|his|their)\s+eyes\s+(?:widened|narrowed|softened|darkened|hardened|flashed|filled|shone|glinted|burned|sparkled)\b/gi },
  { re: /\b(?:widened|narrowed|softened|darkened|hardened)\s+(?:her|his|their)\s+eyes\b/gi },
  { re: /\beyes\s+(?:widened|narrowed|softened|darkened|hardened|flashed|filled|shone|glinted|burned|sparkled)\b/gi },
  { re: /\b(?:her|his|their)\s+(?:throat|chest)\s+(?:tightened|constricted|clenched|closed)\b/gi },
  { re: /\b(?:her|his|their)\s+heart\s+(?:hammered|pounded|raced|thundered|skipped\s+a\s+beat|stuttered|clenched|jumped)\b/gi },
  { re: /\b(?:her|his|their)\s+stomach\s+(?:dropped|churned|clenched|tightened|flipped|knotted)\b/gi },
  { re: /\b(?:her|his|their)\s+(?:cheeks?|face)\s+(?:flushed|burned|paled|went\s+pale)\b/gi },
  { re: /\bcolor\s+drained\s+from\s+(?:her|his|their)\s+face\b/gi },
  { re: /\b(?:her|his|their)\s+knuckles\s+(?:whitened|turned\s+white)\b/gi },
  { re: /\bwhite[\s-]knuckled\b/gi },
  { re: /\b(?:her|his|their)\s+(?:hands|fingers)\s+(?:curled\s+into\s+fists|balled\s+into\s+fists|fisted\s+at\s+(?:her|his|their)\s+sides|clenched)\b/gi },
  { re: /\b(?:dug|digging)\s+(?:her|his|their)\s+nails\s+into\s+(?:her|his|their)\s+palm\b/gi },
  { re: /\b(?:bit|biting|chewed)\s+(?:her|his|their)\s+(?:bottom\s+)?lip\b/gi },
  { re: /\blips\s+pressed\s+into\s+a\s+thin\s+line\b/gi },
  { re: /\bpursed\s+(?:her|his|their)\s+lips\b/gi },
  { re: /\b(?:her|his|their)\s+shoulders\s+(?:tensed|stiffened|sagged|dropped|hunched)\b/gi },
  { re: /\b(?:furrowed|knitted)\s+(?:her|his|their)\s+brow\b|\bbrow\s+(?:furrowed|knitted)\b/gi },
  { re: /\b(?:a\s+)?(?:shiver|shudder)\s+(?:ran|rippled|rolled|swept|crawled)\s+(?:through|down|up)\b[^.!?\n]{0,20}/gi },
  { re: /\b(?:a\s+)?chill\s+(?:ran|crept|slid|snaked)\s+(?:down|through|up)\b[^.!?\n]{0,30}/gi },
  { re: /\b(?:her|his|their)\s+blood\s+(?:ran\s+cold|turned\s+to\s+ice|froze|went\s+cold)\b/gi },
  { re: /\b(?:her|his|their)\s+voice\s+(?:cracked|wavered|thickened|dropped\s+to\s+a\s+whisper|turned\s+hoarse)\b/gi },
  { re: /\b(?:trembled|quivered)\s+(?:her|his|their)\s+(?:hands|voice|body)\b|\b(?:her|his|their)\s+(?:hands|voice|body)\s+(?:trembled|shook|quivered)\b/gi },
  { re: /\b(?:her|his|their)\s+breath\s+(?:caught|hitched|stalled|stuttered|came\s+out\s+shaky)\b/gi },
];

const CLICHE_PATTERNS = [
  { re: /\ba\s+(?:testament|monument|tribute)\s+to\b/gi, highRisk: true },
  { re: /\b(?:symphony|tapestry|kaleidoscope|mosaic|whirlwind|storm|dance|ballet|waltz|orchestra|chorus)\s+of\b/gi, highRisk: true },
  { re: /\b(?:the\s+)?air\s+(?:was|grew|became|hung)\s+(?:thick|heavy|palpable|suffocating|electric)\b/gi, highRisk: true },
  { re: /\b(?:palpable|deafening|thick|heavy)\s+(?:tension|silence)\b|\b(?:tension|silence)\s+(?:was\s+)?(?:palpable|deafening|thick|heavy)\b/gi, highRisk: true },
  { re: /\b(?:a\s+)?(?:wave|surge|pang|rush|wash|flood)\s+of\s+(?:emotion|relief|anger|fear|panic|sadness|grief|guilt|shame|adrenaline|heat|desire|something)\b[^.!?\n]{0,30}/gi, highRisk: true },
  { re: /\bweight\s+of\s+(?:the\s+world|everything|her\s+words|his\s+words|their\s+words)\b[^.!?\n]{0,30}/gi, highRisk: true },
  { re: /\btime\s+(?:seemed\s+to\s+slow|stood\s+still)\b|\bthe\s+world\s+(?:narrowed|fell\s+away|tilted|stopped)\b|\beverything\s+(?:fell\s+silent|went\s+still)\b/gi, highRisk: true },
  { re: /\b(?:the\s+)?(?:room|hall|crowd|world)\s+(?:fell\s+silent|went\s+dead\s+quiet|held\s+its\s+breath)\b/gi, highRisk: true },
  { re: /\b(?:only\s+time\s+would\s+tell|fate\s+would\s+have\s+it|the\s+universe\s+had\s+other\s+plans|as\s+if\s+on\s+cue|like\s+a\s+moth\s+to\s+a\s+flame|the\s+calm\s+before\s+the\s+storm|a\s+storm\s+was\s+brewing|the\s+die\s+was\s+cast|a\s+shadow\s+of\s+(?:her|his|their)\s+former\s+self)\b/gi, highRisk: true },
  { re: /\ba\s+(?:sight|force|marvel|feast|masterpiece)\s+(?:to\s+behold|to\s+be\s+reckoned\s+with)\b|\ba\s+force\s+to\s+be\s+reckoned\s+with\b/gi, highRisk: true },
  { re: /\b(?:couldn['’]t|could\s+not)\s+help\s+but\b/gi, highRisk: true },
  { re: /\b(?:the\s+)?corners\s+of\s+(?:her|his|their)\s+(?:mouth|lips)\s+(?:twitched|curved|lifted|turned\s+up|quirked)\b/gi, highRisk: true },
  { re: /\ba\s+(?:single|solitary)\s+tear\s+(?:rolled|slid|trailed|streaked)\b/gi, highRisk: true },
  { re: /\btears\s+(?:welled|brimmed|pooled|streamed|threatened)\b/gi, highRisk: true },
  { re: /\b(?:a|the)\s+myriad\s+of\b|\b(?:countless|innumerable|myriad)\s+(?:stars|emotions|thoughts|possibilities)\b/gi },
  { re: /\bsomething\s+(?:inside|within)\s+(?:her|him|them)\s+(?:broke|shifted|snapped|clenched|uncoiled|settled)\b/gi, highRisk: true },
  { re: /\b(?:the\s+)?(?:words|breath)\s+(?:died|caught|lodged|stuck)\s+in\s+(?:her|his|their)\s+throat\b/gi, highRisk: true },
  { re: /\b(?:anger|fear|grief|pain|panic|need|desire|rage|fury|adrenaline|excitement)\s+(?:surged|flared|rose|spiked|swirled|bubbled|coursed)\s+through\s+(?:her|him|them)\b/gi, highRisk: true },
  { re: /\b(?:her|his|their)\s+(?:throat|mouth)\s+(?:went|grew|felt)\s+dry\b/gi, highRisk: true },
  { re: /\b(?:little\s+did\s+(?:she|he|they)\s+(?:know|realize|understand)|in\s+that\s+moment)\b/gi, highRisk: true },
  { re: /\b(?:everything|nothing)\s+(?:was\s+about\s+to\s+change|changed\s+in\s+that\s+moment|would\s+never\s+be\s+the\s+same)\b/gi, highRisk: true },
  { re: /\b(?:without\s+warning|before\s+(?:she|he|they)\s+could\s+react|a\s+beat\s+passed|a\s+heartbeat\s+later|deep\s+down)\b/gi },
];

const METAPHOR_PATTERNS = [
  /\b(?:like\s+(?:a|an|the|some|somebody|someone|something|i['’]d|she|he|they)|as\s+if|as\s+though|as\s+\w+\s+as\s+(?:a|an))\b/gi,
];

const REASONING_BUCKETS = [
  { key: 'connector', core: true, re: /\b(?:which\s+meant|it\s+meant|that\s+meant|this\s+meant|in\s+other\s+words|what\s+this\s+meant|what\s+that\s+meant|the\s+problem\s+was|the\s+truth\s+was|the\s+reason\s+was|which\s+is\s+why|this\s+was\s+why)\b/gi },
  { key: 'mental', core: true, re: /\b(?:he|she|they|i|it)\s+(?:realized|understood|knew|recognized|recognised|comprehended|remembered)\s+that\b/gi },
  { key: 'modal', core: true, re: /\b(?:had\s+to|needed\s+to|must\s+have|should\s+have|could\s+not|would\s+have\s+to|had\s+no\s+choice\s+but|it\s+was\s+(?:necessary|important|clear)\s+that|the\s+only\s+way)\b/gi },
  { key: 'abstract', core: false, re: /\b(?:the\s+implications|consequences|situation|decision|truth|reality|memory|past|future|reason|meaning|purpose|choice|possibility|information|responsibility)\b/gi },
];

const ABSTRACT_SUMMARY_PATTERNS = [
  /\b(?:everything|nothing|something)\s+(?:happens|happened)\s+for\s+a\s+reason\b/gi,
  /\b(?:all\s+that\s+mattered|what\s+mattered|the\s+only\s+thing\s+that\s+mattered)\s+(?:was|is)\b/gi,
  /\b(?:that|this|it)\s+(?:was|is)\s+(?:what|when)\s+(?:it\s+meant|she\s+realized|he\s+realized|she\s+knew|he\s+knew|she\s+understood|he\s+understood|they\s+realized|they\s+knew)\b/gi,
  /\b(?:perhaps|maybe)\s+(?:that\s+was\s+(?:all\s+that\s+mattered|enough|the\s+point)|it\s+was\s+enough)\b/gi,
  /\b(?:and\s+)?(?:that|it)\s+was\s+(?:enough|all\s+she\s+needed|all\s+he\s+needed|all\s+they\s+needed)\b/gi,
  /\b(?:some\s+things|some\s+people)\s+(?:were|are)\s+meant\s+to\s+be\b/gi,
  /\b(?:fate|destiny|the\s+world|the\s+universe)\s+(?:had\s+other\s+plans|worked\s+in\s+mysterious\s+ways|had\s+a\s+way\s+of)\b/gi,
  /\b(?:she|he|they)\s+(?:was|were)\s+exactly\s+where\s+(?:she|he|they)\s+(?:was|were)\s+meant\s+to\s+be\b/gi,
  /\b(?:nothing|no\s+one)\s+would\s+ever\s+be\s+the\s+same\b/gi,
  /\b(?:finally|at\s+last)\s+(?:free|at\s+peace|whole|home)\b/gi,
  /\b(?:he|she)\s+had\s+finally\s+found\s+(?:his|her)\s+place\s+in\s+the\s+world\b/gi,
  /\bwhat\s+it\s+meant\s+to\s+be\s+(?:human|alive|free|home)\b/gi,
];

const DIALECTIC_PATTERNS = [
  /\b(?:in\s+some\s+ways|in\s+many\s+ways|to\s+some\s+extent|to\s+be\s+fair|it['’]s\s+worth\s+noting|one\s+could\s+argue|it\s+could\s+be\s+argued|on\s+the\s+one\s+hand|on\s+the\s+other\s+hand|not\s+necessarily|at\s+least\s+in\s+part|more\s+or\s+less|so\s+to\s+speak|in\s+a\s+sense|arguably|ostensibly|essentially|ultimately)\b/gi,
  /\bnot\s+so\s+much\s+[^.!?\n]{1,40}\bas\b/gi,
];

const DRAMATIC_CORE_PATTERNS = [
  /\b(?:dead\s+silence|deafening\s+silence|utter\s+silence|suddenly|in\s+an\s+instant|in\s+a\s+flash|without\s+warning|before\s+(?:she|he|they)\s+could\s+react|time\s+seemed\s+to\s+slow|the\s+world\s+(?:stood\s+still|stopped))\b/gi,
];
const DRAMATIC_ACTION_PATTERNS = [
  /\b(?:slammed|stormed|erupted|exploded|thundered|roared|shrieked|snapped|lunged|shoved|whirled|tore|ripped|gasped|barked|bolted|charged|plunged)\b/gi,
];

const ROMANCE_PATTERNS = [
  /\b(?:growled|rumbled)\s+(?:low\s+)?in\s+(?:his|her)\s+throat\b/gi,
  /\b(?:predatory|possessive|hungry|heated|smoldering|darkened\s+with\s+desire)\s+(?:gaze|eyes|look|stare|smile)\b/gi,
  /\b(?:claimed|ravaged|devoured|bruised)\s+(?:her|his)\s+(?:lips|mouth|neck|body)\b/gi,
  /\b(?:she|he)\s+melted\s+into\s+(?:him|her|the\s+kiss)\b/gi,
  /\b(?:her|his)\s+(?:core|sex|belly)\s+(?:clenched|tightened|quivered)\b/gi,
  /\bheat\s+(?:pooled|flooded|surged|spread)\s+(?:low\s+)?(?:in\s+(?:her|his)\s+(?:belly|core|stomach)|through\s+(?:her|him))\b/gi,
  /\b(?:electricity|sparks?|fireworks?)\s+(?:shot|sparked|flew|exploded)\s+between\s+them\b/gi,
  /\ba\s+shiver\s+of\s+(?:anticipation|desire|pleasure)\b/gi,
  /\b(?:pinned|crowded|backed|pressed)\s+(?:her|him)\s+against\s+(?:the\s+)?(?:wall|door|desk|table|bed)\b/gi,
  /\b(?:barely|more\s+than)\s+a\s+whisper\b/gi,
  /\b(?:feisty|hellcat|sweetheart|baby\s+girl|little\s+minx|minx)\b/gi,
  /\b(?:claimed|marked|branded)\s+(?:her|him)\s+as\s+(?:his|hers)\b/gi,
  /\b(?:tasted\s+like|smelled\s+like)\s+(?:home|sin|temptation|heaven|danger|promises)\b/gi,
  /\bbound\s+(?:her|him)\s+with\s+(?:a\s+)?(?:look|gaze|stare)\b/gi,
];

const ELLIPSIS_PATTERN = /…|\.{3,}/g;
const EXCLAMATION_PATTERN = /!/g;

const options = {
  json: false,
  summary: false,
  files: [],
  failOn: null,
  mode: 'auto',
  respectSkip: false,
};

for (let i = 2; i < process.argv.length; i += 1) {
  const arg = process.argv[i];
  if (arg === '--check') {
    // Accepted for symmetry with normalize-punctuation.js; detection is always check-only.
  } else if (arg === '--respect-skip') {
    options.respectSkip = true;
  } else if (arg === '--list-review-classes') {
    process.stdout.write(`${JSON.stringify(REVIEW_CLASSES, null, 2)}\n`);
    process.exit(0);
  } else if (arg === '--json') {
    options.json = true;
  } else if (arg === '--summary') {
    options.summary = true;
  } else if (arg === '--mode') {
    const v = process.argv[i + 1];
    if (v !== 'auto' && v !== 'long' && v !== 'short') die("--mode must be 'auto', 'long', or 'short'");
    options.mode = v;
    i += 1;
  } else if (arg.startsWith('--mode=')) {
    const v = arg.slice('--mode='.length);
    if (v !== 'auto' && v !== 'long' && v !== 'short') die("--mode must be 'auto', 'long', or 'short'");
    options.mode = v;
  } else if (arg === '--fail-on') {
    const v = process.argv[i + 1];
    if (v !== 'blocking' && v !== 'review_required' && v !== 'all') die("--fail-on must be 'blocking', 'review_required', or 'all'");
    options.failOn = v;
    i += 1;
  } else if (arg.startsWith('--fail-on=')) {
    const v = arg.slice('--fail-on='.length);
    if (v !== 'blocking' && v !== 'review_required' && v !== 'all') die("--fail-on must be 'blocking', 'review_required', or 'all'");
    options.failOn = v;
  } else if (arg === '-h' || arg === '--help') {
    process.stdout.write(`${USAGE}\n`);
    process.exit(0);
  } else if (arg.startsWith('-')) {
    die(`Unknown option: ${arg}`);
  } else {
    options.files.push(arg);
  }
}

if (options.summary && options.json) die('--summary and --json are mutually exclusive');
if (!options.summary && !options.failOn) options.failOn = 'all';

function resolveMode(fullPath, requestedMode) {
  if (requestedMode === 'short' || requestedMode === 'long') return requestedMode;
  if (path.basename(fullPath) === 'draft.md') {
    const dir = path.dirname(fullPath);
    if (
      fs.existsSync(path.join(dir, 'setting.md')) ||
      fs.existsSync(path.join(dir, 'section-outline.md')) ||
      fs.existsSync(path.join(dir, 'genre-and-outline.md'))
    ) {
      return 'short';
    }
  }
  if (fullPath.split(path.sep).includes('short-stories')) return 'short';
  return 'long';
}

if (options.files.length === 0) die('No files provided');

let failed = false;
const allFindings = [];

for (const file of options.files) {
  const fullPath = path.resolve(file);
  let input;
  try {
    input = fs.readFileSync(fullPath, 'utf8');
  } catch (error) {
    failed = true;
    if (!options.json) console.error(`${file}: unable to read (${error.message})`);
    continue;
  }

  let whitelist;
  try { whitelist = loadStyleWhitelist(fullPath); }
  catch (error) { die(`${file}: unable to read .deslop-whitelist (${error.message})`); }
  const effectiveMode = resolveMode(fullPath, options.mode);
  const exempt = options.respectSkip && hasDeslopSkip(input);
  const findings = scanDocument(maskStyleText(input, whitelist), new Set(), effectiveMode).map((finding) => {
    const baseReview = reviewClass(finding.type);
    const row = { file, ...finding, review: finding.review || baseReview };
    if (exempt && (row.severity === 'blocking' || row.severity === 'review_required')) {
      return { ...row, severity: 'advisory', exempted: 'deslop:skip' };
    }
    return row;
  });
  allFindings.push(...findings);
}

const blockingCount = allFindings.filter((f) => f.severity === 'blocking').length;
const reviewRequiredCount = allFindings.filter((f) => f.severity === 'review_required').length;
const advisoryCount = allFindings.filter((f) => f.severity === 'advisory').length;

if (failed && options.summary) process.exit(2);
if (options.json) {
  process.stdout.write(`${JSON.stringify({
    fail_on: options.failOn,
    findings: allFindings,
    blocking: blockingCount,
    review_required: reviewRequiredCount,
    advisory: advisoryCount,
  }, null, 2)}\n`);
} else if (options.summary) {
  const byType = new Map();
  for (const f of allFindings) byType.set(f.type, (byType.get(f.type) || 0) + 1);
  const top = [...byType.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}:${v}`).join(', ');
  const suffix = top ? ` (${top})` : '';
  console.log(`summary: total=${allFindings.length} blocking=${blockingCount} review_required=${reviewRequiredCount} advisory=${advisoryCount}${suffix}`);
} else {
  for (const finding of allFindings) {
    console.log(`${finding.file}:${finding.line}:${finding.column}: [${finding.severity}] ${finding.type}: ${finding.message} (${finding.excerpt})`);
  }
}

if (failed) process.exit(2);
const shouldFail = options.failOn === null
  ? false
  : options.failOn === 'blocking'
    ? blockingCount > 0
    : options.failOn === 'review_required'
      ? blockingCount > 0 || reviewRequiredCount > 0
      : allFindings.length > 0;
if (shouldFail) process.exitCode = 1;

function reviewClass(type) {
  const review = REVIEW_CLASSES[type];
  if (!review) {
    console.error(`internal error: finding type '${type}' has no review class (add it to REVIEW_CLASSES)`);
    process.exit(2);
  }
  return review;
}

function die(message) {
  console.error(message);
  console.error(USAGE.trimEnd());
  process.exit(2);
}

function hasDeslopSkip(input) {
  const head = String(input || '').replace(/^\ufeff/, '').split(/\r?\n/).slice(0, 6).join('\n');
  return DESLOP_SKIP_PATTERN.test(head);
}

function scanDocument(input, unclosedOpenings = new Set(), mode = 'long') {
  const cleanedInput = String(input || '').replace(/[\u200B-\u200D\uFEFF]/g, '');
  const lines = cleanedInput.split(/\r?\n/);
  let fence = null;
  let inFrontMatter = hasYamlFrontMatter(lines);
  let commentOpen = false;
  let commentStart = null;
  const proseLines = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index];
    const trimmed = line.trim();

    if (inFrontMatter) {
      if (index > 0 && trimmed === '---') inFrontMatter = false;
      continue;
    }

    const fenceMarker = parseFenceMarker(trimmed);
    if (fence) {
      if (fenceMarker && fenceMarker.char === fence.char && fenceMarker.length >= fence.length) fence = null;
      continue;
    }
    if (fenceMarker && !commentOpen) {
      fence = fenceMarker;
      continue;
    }

    const masked = maskHtmlComments(line, commentOpen, index, unclosedOpenings);
    commentOpen = masked.open;
    if (masked.openedAt !== null) commentStart = masked.openedAt;
    if (masked.text !== line && !masked.text.trim()) continue;

    proseLines.push({ text: masked.text, stripped: masked.stripped, lineNo: index + 1 });
  }

  if (commentOpen && commentStart !== null) {
    return scanDocument(input, new Set([...unclosedOpenings, commentStart]), mode);
  }

  let proseWords = 0;
  for (const { text } of proseLines) {
    const trimmed = text.trim();
    if (!trimmed || isDivider(trimmed) || isStructural(trimmed)) continue;
    proseWords += countWords(trimmed);
  }
  const profile = getProfile(mode);
  const scale = computeDensityScale(proseWords, profile);
  const findings = scanProsePatterns(proseLines, profile, scale);
  applyDensitySeverityGates(findings, proseWords, profile);
  findings.sort((a, b) => a.line - b.line || a.column - b.column);
  return findings;
}

function computeDensityScale(proseWords = 0, profile = LONG_PROFILE) {
  const unit = profile.scaleUnitWords || 4500;
  return Math.max(1, Math.floor((proseWords + Math.floor(unit / 2)) / unit));
}

function applyDensitySeverityGates(findings, proseWords = 0, profile = LONG_PROFILE) {
  const scale = computeDensityScale(proseWords, profile);
  const counts = new Map();
  let trailerClicheCount = 0;
  for (const f of findings) {
    counts.set(f.type, (counts.get(f.type) || 0) + 1);
    if (f.type === 'trailer-ending' && !shortSpoilerFindings.has(f)) trailerClicheCount += 1;
  }
  const notIsCombined = (counts.get('not-is-comparison') || 0) + (counts.get('reverse-not-is') || 0);
  const notIsThreshold = profile.notIsBlockingThreshold(scale);
  let kept = 0;
  for (const f of findings) {
    let block = null;
    if (f.type === 'not-is-comparison' || f.type === 'reverse-not-is') {
      if (notIsCombined < profile.notIsAdvisoryMinHits) continue;
      block = notIsCombined >= notIsThreshold;
    } else if (f.type === 'voice-contrast') {
      const c = counts.get('voice-contrast') || 0;
      if (c < profile.voiceContrastAdvisoryMinHits) continue;
      block = c >= VOICE_CONTRAST_BLOCKING_MIN_HITS * scale;
    } else if (f.type === 'calm-simile') {
      const c = counts.get('calm-simile') || 0;
      if (c < profile.calmSimileAdvisoryMinHits) continue;
      block = c >= CALM_SIMILE_BLOCKING_MIN_HITS * scale;
    } else if (f.type === 'negation-parade') {
      const c = counts.get('negation-parade') || 0;
      if (c < profile.negationParadeAdvisoryMinHits) continue;
      block = c >= NEGATION_PARADE_BLOCKING_MIN_HITS * scale;
    } else if (f.type === 'trailer-ending') {
      if (!profile.trailer.scanSpoilerAsReview) {
        block = !shortSpoilerFindings.has(f) && trailerClicheCount >= TRAILER_ENDING_BLOCKING_MIN_HITS;
      } else {
        block = (counts.get('trailer-ending') || 0) >= TRAILER_ENDING_BLOCKING_MIN_HITS;
      }
    }
    if (block === true) {
      f.severity = 'review_required';
      f.review = 'mechanical';
    } else if (block === false) {
      f.severity = 'advisory';
      f.review = 'semantic';
    }
    findings[kept++] = f;
  }
  findings.length = kept;
}

function scanProsePatterns(proseLines, profile = LONG_PROFILE, scale = 1) {
  const ctx = buildContext(proseLines);
  const helpers = {
    isDivider,
    isStructural,
    isMostlyDialogue,
    hasQuotes,
    stripQuoted,
    maskQuoted,
    countWords,
    compact,
    splitSentences,
    sentenceAround,
  };
  const findings = [];
  findings.push(...findLongParagraph(ctx, profile, helpers));
  findings.push(...findEmDash(ctx, profile));
  findings.push(...findPeriodStutter(proseLines, profile));
  findings.push(...findNotIsComparisons(ctx));
  findings.push(...findReverseNotIs(ctx));
  findings.push(...findVoiceContrast(ctx));
  findings.push(...findCalmSimile(ctx));
  findings.push(...findNegationParade(ctx));
  findings.push(...findNegationPairTic(ctx, profile));
  findings.push(...findTrailerEnding(ctx, profile));
  findings.push(...findStockReaction(ctx, profile));
  findings.push(...findClicheDensity(ctx, profile));
  findings.push(...findMetaphorDensity(ctx, profile));
  findings.push(...findReasoningChain(ctx, profile));
  findings.push(...findAbstractSummary(ctx, profile));
  findings.push(...findDialecticHedging(ctx, profile));
  findings.push(...findDramaticCliche(ctx, profile));
  findings.push(...findRomanceCliche(ctx, profile));
  findings.push(...findEllipsisDensity(ctx, profile));
  findings.push(...findExclamationDensity(ctx, profile));
  findings.push(...findStaccatoParagraphs(ctx, profile));
  findings.push(...profile.extraScanners(proseLines, scale, helpers));
  return findings;
}

function buildContext(proseLines) {
  const lines = [];
  let narrativeWords = 0;
  let totalWords = 0;
  for (const { text, lineNo } of proseLines) {
    const trimmed = text.trim();
    if (!trimmed || isDivider(trimmed) || isStructural(trimmed)) continue;
    const narrative = stripQuoted(trimmed);
    const words = countWords(narrative);
    lines.push({
      text,
      trimmed,
      lineNo,
      narrative,
      masked: maskQuoted(trimmed),
      words,
    });
    narrativeWords += words;
    totalWords += countWords(trimmed);
  }
  return { lines, narrativeWords, totalWords };
}

function forEachPattern(lines, patterns, callback) {
  for (const line of lines) {
    const accepted = [];
    for (const entry of patterns) {
      const re = entry.re || entry;
      re.lastIndex = 0;
      let match;
      while ((match = re.exec(line.masked)) !== null) {
        const start = match.index;
        const end = start + match[0].length;
        if (match[0].length === 0) {
          re.lastIndex += 1;
          continue;
        }
        if (accepted.some(([a, b]) => start < b && end > a)) continue;
        accepted.push([start, end]);
        callback({ line, start, end, match: match[0], entry });
      }
    }
  }
}

function excerptAround(line, start, end) {
  return compact(line.trimmed.slice(Math.max(0, start - 25), Math.min(line.trimmed.length, end + 35)));
}

function findLongParagraph(ctx, profile, helpers) {
  const findings = [];
  for (const line of ctx.lines) {
    const words = countWords(line.trimmed);
    const limit = profile.longParagraphWords(line.trimmed, helpers);
    if (words > limit) {
      findings.push({
        line: line.lineNo,
        column: 1,
        type: 'long-paragraph',
        severity: 'advisory',
        message: `Paragraph too long (${words} words, limit ${limit}): break at a new beat, image, action, or speaker change; do not leave one block.`,
        excerpt: compact(line.trimmed.slice(0, 60)),
      });
    }
  }
  return findings;
}

function findEmDash(ctx, profile) {
  const hits = [];
  let firstLine = null;
  let firstCol = 1;
  const samples = [];
  const dashRe = /(?:—|--+)/g;
  for (const line of ctx.lines) {
    dashRe.lastIndex = 0;
    let m;
    while ((m = dashRe.exec(line.masked)) !== null) {
      const before = line.masked[m.index - 1] || '';
      const after = line.masked[m.index + m[0].length] || '';
      if (m[0].startsWith('-') && /\d/.test(before) && /\d/.test(after)) continue;
      hits.push(m[0]);
      if (firstLine === null) {
        firstLine = line.lineNo;
        firstCol = m.index + 1;
      }
      const sample = compact(line.trimmed.slice(Math.max(0, m.index - 12), m.index + m[0].length + 12));
      if (samples.length < 6 && sample && !samples.includes(sample)) samples.push(sample);
    }
  }
  if (ctx.narrativeWords === 0 || hits.length === 0) return [];
  const perKilo = (hits.length / ctx.narrativeWords) * 1000;
  const cfg = profile.emDash;
  if (hits.length < cfg.advisoryMinHits) return [];
  if (cfg.allowReviewRequired && hits.length >= cfg.reviewMinHits && perKilo >= cfg.reviewPerKilo) {
    return [{
      line: firstLine,
      column: firstCol,
      type: 'em-dash',
      severity: 'review_required',
      review: 'mechanical',
      message: `Narration em dash overuse: ${hits.length} hits (${perKilo.toFixed(1)} per 1,000 words); keep functional interruptions or reveals and replace the rest with commas, colons, or action.`,
      excerpt: compact(samples.join(' | ')),
    }];
  }
  if (perKilo >= cfg.advisoryPerKilo) {
    return [{
      line: firstLine,
      column: firstCol,
      type: 'em-dash',
      severity: 'advisory',
      review: 'semantic',
      message: `Narration em dashes are dense: ${hits.length} hits (${perKilo.toFixed(1)} per 1,000 words); keep a few functional beats and vary the rest with commas or colons.`,
      excerpt: compact(samples.join(' | ')),
    }];
  }
  return [];
}

function findPeriodStutter(proseLines, profile) {
  const findings = [];
  const maxWords = profile.stutterMaxWords;
  const minRun = profile.stutterMinRun;
  let runLen = 0;
  let runStartLine = null;
  let runSample = [];

  const flush = () => {
    if (runLen >= minRun) {
      findings.push({
        line: runStartLine,
        column: 1,
        type: 'period-stutter',
        severity: 'advisory',
        message: `Short-sentence stutter: ${runLen} narrative sentences of ${maxWords} words or fewer in a row; join or vary sentences where the run comes from missing subjects or broken cause. Keep deliberate staccato beats.`,
        excerpt: compact(runSample.join(' ')),
      });
    }
    runLen = 0;
    runStartLine = null;
    runSample = [];
  };

  for (const { text, lineNo } of proseLines) {
    const trimmed = text.trim();
    if (!trimmed) continue;
    if (isDivider(trimmed) || isStructural(trimmed)) {
      flush();
      continue;
    }
    const narrative = stripQuoted(trimmed);
    if (countWords(narrative) === 0) {
      flush();
      continue;
    }
    if (!/[.!?…]/.test(narrative) && countWords(narrative) <= maxWords) {
      flush();
      continue;
    }
    for (const sentence of splitSentences(narrative)) {
      const words = countWords(sentence);
      if (words === 0) continue;
      if (/^(?:(?:he|she|they|i|we|you|[A-Z]\w+)\s+)?(?:said|asked|replied|answered|whispered|murmured|shouted|added|muttered|yelled|called|continued|began)\b/i.test(sentence)) continue;
      if (words <= maxWords) {
        if (runLen === 0) runStartLine = lineNo;
        runLen += 1;
        if (runSample.length < 6) runSample.push(sentence);
      } else {
        flush();
      }
    }
  }
  flush();
  return findings;
}

function findNotIsComparisons(ctx) {
  const findings = [];
  forEachPattern(ctx.lines, NOT_IS_PATTERNS, ({ line, start, match }) => {
    findings.push({
      line: line.lineNo,
      column: start + 1,
      type: 'not-is-comparison',
      severity: 'review_required',
      review: 'mechanical',
      message: 'High-frequency AI contrast pattern (not-X-but-Y / not just X but Y): delete the negative setup and state the positive claim, emotion, or detail directly.',
      excerpt: compact(line.trimmed.slice(Math.max(0, start - 10), start + match.length + 15)),
    });
  });
  return findings;
}

function findReverseNotIs(ctx) {
  const findings = [];
  forEachPattern(ctx.lines, REVERSE_NOT_IS_PATTERNS, ({ line, start, match }) => {
    findings.push({
      line: line.lineNo,
      column: start + 1,
      type: 'reverse-not-is',
      severity: 'review_required',
      review: 'mechanical',
      message: 'Reversed AI contrast pattern (X, not Y): lead with what it is instead of what it is not, unless the contrast is an explicit correction.',
      excerpt: compact(line.trimmed.slice(Math.max(0, start - 10), start + match.length + 15)),
    });
  });
  return findings;
}

function findVoiceContrast(ctx) {
  const findings = [];
  forEachPattern(ctx.lines, VOICE_CONTRAST_PATTERNS, ({ line, start, match }) => {
    findings.push({
      line: line.lineNo,
      column: start + 1,
      type: 'voice-contrast',
      severity: 'review_required',
      review: 'mechanical',
      message: 'Quiet-voice contrast template (quiet/soft voice, yet...): cut the volume setup and show the effect the words have on the room or the listener.',
      excerpt: compact(line.trimmed.slice(Math.max(0, start - 10), start + match.length + 15)),
    });
  });
  return findings;
}

function findCalmSimile(ctx) {
  const findings = [];
  forEachPattern(ctx.lines, CALM_SIMILE_PATTERNS, ({ line, start, match }) => {
    findings.push({
      line: line.lineNo,
      column: start + 1,
      type: 'calm-simile',
      severity: 'review_required',
      review: 'mechanical',
      message: 'Calm-as-if simile template (calm as if discussing the weather): delete the stock simile and write the line or the actual reaction.',
      excerpt: compact(line.trimmed.slice(Math.max(0, start - 10), start + match.length + 15)),
    });
  });
  return findings;
}

function findNegationParade(ctx) {
  const findings = [];
  forEachPattern(ctx.lines, NEGATION_PARADE_PATTERNS, ({ line, start, match }) => {
    findings.push({
      line: line.lineNo,
      column: start + 1,
      type: 'negation-parade',
      severity: 'review_required',
      review: 'mechanical',
      message: 'Negation parade (no X, no Y, no Z): cut the repeated denials and land on the one concrete thing that is there.',
      excerpt: compact(line.trimmed.slice(Math.max(0, start - 10), start + match.length + 15)),
    });
  });
  return findings;
}

function findNegationPairTic(ctx, profile) {
  const hits = [];
  forEachPattern(ctx.lines, NEGATION_PAIR_PATTERNS, (hit) => hits.push(hit));
  if (hits.length === 0 || hits.length < profile.negationPairMinHits) return [];
  const first = hits[0];
  const samples = [];
  for (const hit of hits) {
    const sample = compact(sentenceAround(hit.line.trimmed, hit.start));
    if (sample && !samples.includes(sample)) samples.push(sample);
  }
  return [{
    line: first.line.lineNo,
    column: first.start + 1,
    type: 'negation-pair-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Negation pairs (not A, nor B / didn't X, didn't Y) cluster: ${hits.length} hits; keep only the emphasis that matters and state the rest directly.`,
    excerpt: compact(samples.slice(0, 6).join(' | ')),
  }];
}

function findTrailerEnding(ctx, profile) {
  const window = [];
  let accumulated = 0;
  const maxLines = ctx.totalWords >= 300 ? 8 : Infinity;
  for (let i = ctx.lines.length - 1; i >= 0 && accumulated < 500 && window.length < maxLines; i -= 1) {
    const line = ctx.lines[i];
    window.unshift(line);
    accumulated += stripQuoted(line.trimmed).trim().length;
  }

  const findings = [];
  const trailerPatterns = [
    { re: TRAILER_SPOILER_PATTERNS[0], kind: 'spoiler' },
    { re: TRAILER_CLICHE_PATTERNS[0], kind: 'cliche' },
  ];
  forEachPattern(window, trailerPatterns, ({ line, start, match, entry }) => {
    if (!profile.trailer.scanSpoilerAsReview && entry.kind === 'spoiler') {
      const finding = {
        line: line.lineNo,
        column: start + 1,
        type: 'trailer-ending',
        severity: 'advisory',
        review: 'semantic',
        message: profile.trailer.spoilerMessage,
        excerpt: compact(match),
      };
      shortSpoilerFindings.add(finding);
      findings.push(finding);
      return;
    }
    const message = entry.kind === 'spoiler'
      ? profile.trailer.endingMessage
      : profile.trailer.endingMessage;
    findings.push({
      line: line.lineNo,
      column: start + 1,
      type: 'trailer-ending',
      severity: 'review_required',
      review: 'mechanical',
      message,
      excerpt: compact(match),
    });
  });

  forEachPattern(window, TRAILER_SUMMARY_PATTERNS, ({ line, start, match }) => {
    findings.push({
      line: line.lineNo,
      column: start + 1,
      type: 'trailer-summary',
      severity: 'review_required',
      review: 'mechanical',
      message: profile.trailer.summaryMessage,
      excerpt: compact(match),
    });
  });

  return findings;
}

function findStockReaction(ctx, profile) {
  const hits = [];
  forEachPattern(ctx.lines, STOCK_REACTION_PATTERNS, (hit) => hits.push(hit));
  if (hits.length === 0 || ctx.narrativeWords === 0) return [];
  const perKilo = (hits.length / ctx.narrativeWords) * 1000;
  const highRiskHits = hits.filter((h) => h.entry.highRisk);
  const belowThreshold = hits.length < profile.stockReaction.minHits || perKilo < profile.stockReaction.perKilo;
  if (highRiskHits.length === 0 && belowThreshold) return [];
  const anchor = highRiskHits.length ? highRiskHits[0] : hits[0];
  const samples = [];
  for (const hit of hits) {
    const sample = compact(sentenceAround(hit.line.trimmed, hit.start));
    if (sample && !samples.includes(sample) && samples.length < 6) samples.push(sample);
  }
  return [{
    line: anchor.line.lineNo,
    column: anchor.start + 1,
    type: 'stock-reaction-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Stock reaction beats (breath/jaw/eyes/heart/cheek micro-reactions): ${hits.length} hits (${perKilo.toFixed(1)} per 1,000 words); run the deletion test on each. Keep only reactions with physical consequences; replace the rest with direct emotion, stakes, or concrete action.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findClicheDensity(ctx, profile) {
  const hits = [];
  forEachPattern(ctx.lines, CLICHE_PATTERNS, (hit) => hits.push(hit));
  if (hits.length === 0 || ctx.narrativeWords === 0) return [];
  const perKilo = (hits.length / ctx.narrativeWords) * 1000;
  const highRiskHits = hits.filter((h) => h.entry.highRisk);
  const belowThreshold = hits.length < profile.cliche.minHits || perKilo < profile.cliche.perKilo;
  if (highRiskHits.length === 0 && belowThreshold) return [];
  const anchor = highRiskHits.length ? highRiskHits[0] : hits[0];
  const samples = [];
  for (const hit of hits) {
    const sample = compact(hit.match);
    if (sample && !samples.includes(sample) && samples.length < 8) samples.push(sample);
  }
  return [{
    line: anchor.line.lineNo,
    column: anchor.start + 1,
    type: 'cliche-density-tic',
    severity: 'advisory',
    review: 'mechanical',
    message: `Cliched AI phrasing: ${hits.length} hits (${perKilo.toFixed(1)} per 1,000 words); delete or replace with direct emotion, a concrete detail, or dialogue. Do not rotate synonyms.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findMetaphorDensity(ctx, profile) {
  const hits = [];
  forEachPattern(ctx.lines, METAPHOR_PATTERNS, (hit) => hits.push(hit));
  if (hits.length === 0 || ctx.narrativeWords === 0) return [];
  if (hits.length < profile.metaphor.minHits) return [];
  const perKilo = (hits.length / ctx.narrativeWords) * 1000;
  if (perKilo < profile.metaphor.perKilo) return [];
  const samples = [];
  for (const hit of hits) {
    const sample = compact(sentenceAround(hit.line.trimmed, hit.start));
    if (sample && !samples.includes(sample) && samples.length < 6) samples.push(sample);
  }
  return [{
    line: hits[0].line.lineNo,
    column: hits[0].start + 1,
    type: 'metaphor-density-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Metaphor/simile density: ${hits.length} markers (${perKilo.toFixed(1)} per 1,000 words); keep the few similes that serve the picture and return the rest to direct emotion, stakes, or action. Do not substitute fresh metaphors.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findReasoningChain(ctx, profile) {
  let hits = 0;
  let coreHits = 0;
  let linkHits = 0;
  const buckets = new Set();
  const samples = [];
  let first = null;
  for (const line of ctx.lines) {
    const accepted = [];
    for (const bucket of REASONING_BUCKETS) {
      bucket.re.lastIndex = 0;
      let m;
      while ((m = bucket.re.exec(line.masked)) !== null) {
        const start = m.index;
        const end = start + m[0].length;
        if (accepted.some(([a, b]) => start < b && end > a)) continue;
        accepted.push([start, end]);
        hits += 1;
        if (bucket.core) coreHits += 1;
        if (bucket.key === 'connector' || bucket.key === 'modal') linkHits += 1;
        buckets.add(bucket.key);
        if (!first) first = { line, start };
        const sample = compact(m[0]);
        if (samples.length < 8 && !samples.includes(sample)) samples.push(sample);
      }
    }
  }
  const cfg = profile.reasoning;
  if (hits === 0 || ctx.narrativeWords === 0) return [];
  if (hits < cfg.minHits || coreHits < cfg.coreMinHits || linkHits < cfg.minLinks || buckets.size < cfg.minBuckets) return [];
  const perKilo = (hits / ctx.narrativeWords) * 1000;
  if (perKilo < cfg.perKilo) return [];
  return [{
    line: first.line.lineNo,
    column: first.start + 1,
    type: 'reasoning-chain-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Over-explanation chain: ${hits} reasoning links (${perKilo.toFixed(1)} per 1,000 words); cut "which meant / the problem was / it was clear that" report prose and keep the character's own stake and causal logic, or move it into dialogue and consequences.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findAbstractSummary(ctx, profile) {
  const hits = [];
  forEachPattern(ctx.lines, ABSTRACT_SUMMARY_PATTERNS, (hit) => hits.push(hit));
  if (hits.length === 0 || ctx.narrativeWords === 0) return [];
  if (hits.length < profile.abstractSummary.minHits) return [];
  const perKilo = (hits.length / ctx.narrativeWords) * 1000;
  if (perKilo < profile.abstractSummary.perKilo) return [];
  const samples = [];
  for (const hit of hits) {
    const sample = compact(hit.match);
    if (sample && !samples.includes(sample) && samples.length < 6) samples.push(sample);
  }
  return [{
    line: hits[0].line.lineNo,
    column: hits[0].start + 1,
    type: 'abstract-summary-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Authorial theme summary: ${hits.length} hits (${perKilo.toFixed(1)} per 1,000 words); delete the "everything happens for a reason / all that mattered was" stamp and return to the character's immediate situation, stakes, dialogue, or consequence. Do not substitute micro-actions.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findDialecticHedging(ctx, profile) {
  const hits = [];
  forEachPattern(ctx.lines, DIALECTIC_PATTERNS, (hit) => hits.push(hit));
  if (hits.length === 0 || hits.length < profile.dialecticMinHits) return [];
  const samples = [];
  for (const hit of hits) {
    const sample = compact(hit.match);
    if (sample && !samples.includes(sample) && samples.length < 6) samples.push(sample);
  }
  return [{
    line: hits[0].line.lineNo,
    column: hits[0].start + 1,
    type: 'dialectic-hedging-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Essayistic hedging: ${hits.length} hits (in some ways / to be fair / on the one hand / ultimately); cut the balanced commentary and land on the character's concrete judgment or choice.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findDramaticCliche(ctx, profile) {
  const core = [];
  const action = [];
  forEachPattern(ctx.lines, DRAMATIC_CORE_PATTERNS, (hit) => core.push(hit));
  forEachPattern(ctx.lines, DRAMATIC_ACTION_PATTERNS, (hit) => action.push(hit));
  if (ctx.narrativeWords === 0) return [];
  const cfg = profile.dramatic;
  const corePerKilo = (core.length / ctx.narrativeWords) * 1000;
  const actionPerKilo = (action.length / ctx.narrativeWords) * 1000;
  const coreHit = core.length >= cfg.coreMinHits && corePerKilo >= cfg.corePerKilo;
  const actionHit = action.length >= cfg.actionMinHits && actionPerKilo >= cfg.actionPerKilo;
  if (!coreHit && !actionHit) return [];
  const anchor = core.length ? core[0] : action[0];
  const samples = [];
  for (const hit of core.concat(action)) {
    const sample = compact(hit.match);
    if (sample && !samples.includes(sample) && samples.length < 6) samples.push(sample);
  }
  return [{
    line: anchor.line.lineNo,
    column: anchor.start + 1,
    type: 'dramatic-cliche-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Dramatic beat cliches: ${core.length} beats and ${action.length} action verbs; pull back sudden/time-stop/dead-silence stamps and let the concrete event carry the shock.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findRomanceCliche(ctx, profile) {
  const hits = [];
  forEachPattern(ctx.lines, ROMANCE_PATTERNS, (hit) => hits.push(hit));
  if (hits.length === 0 || ctx.narrativeWords === 0) return [];
  if (hits.length < profile.romance.minHits) return [];
  const perKilo = (hits.length / ctx.narrativeWords) * 1000;
  if (perKilo < profile.romance.perKilo) return [];
  const samples = [];
  for (const hit of hits) {
    const sample = compact(hit.match);
    if (sample && !samples.includes(sample) && samples.length < 6) samples.push(sample);
  }
  return [{
    line: hits[0].line.lineNo,
    column: hits[0].start + 1,
    type: 'romance-cliche-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Romance stock phrasing: ${hits.length} hits (${perKilo.toFixed(1)} per 1,000 words); keep one or two with real consequences and rewrite the rest as specific actions, boundary moves, or restrained reactions.`,
    excerpt: compact(samples.join(' | ')),
  }];
}

function findEllipsisDensity(ctx, profile) {
  let hits = 0;
  let first = null;
  for (const line of ctx.lines) {
    ELLIPSIS_PATTERN.lastIndex = 0;
    let m;
    while ((m = ELLIPSIS_PATTERN.exec(line.masked)) !== null) {
      hits += 1;
      if (!first) first = { line, start: m.index };
    }
  }
  if (hits === 0 || ctx.narrativeWords === 0) return [];
  if (hits < profile.ellipsis.minHits) return [];
  const perKilo = (hits / ctx.narrativeWords) * 1000;
  if (perKilo < profile.ellipsis.perKilo) return [];
  return [{
    line: first.line.lineNo,
    column: first.start + 1,
    type: 'ellipsis-density-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Narration ellipsis spam: ${hits} hits (${perKilo.toFixed(1)} per 1,000 words); keep ellipses for real interruptions or trailing off and use periods or commas elsewhere.`,
    excerpt: compact(first.line.trimmed.slice(Math.max(0, first.start - 12), first.start + 30)),
  }];
}

function findExclamationDensity(ctx, profile) {
  let narHits = 0;
  let totalHits = 0;
  let first = null;
  for (const line of ctx.lines) {
    const narMatches = line.narrative.match(EXCLAMATION_PATTERN);
    const totalMatches = line.trimmed.match(EXCLAMATION_PATTERN);
    if (narMatches && narMatches.length > 0 && !first) first = { line, start: 0 };
    narHits += narMatches ? narMatches.length : 0;
    totalHits += totalMatches ? totalMatches.length : 0;
  }
  if (totalHits === 0 || ctx.narrativeWords === 0 || ctx.totalWords === 0) return [];
  const cfg = profile.exclamation;
  const narPerKilo = (narHits / ctx.narrativeWords) * 1000;
  const totalPerKilo = (totalHits / ctx.totalWords) * 1000;
  const narHit = narHits > 0 && narPerKilo >= cfg.narPerKilo;
  const totalHit = totalHits >= cfg.totalMinHits && totalPerKilo >= cfg.totalPerKilo;
  if (!narHit && !totalHit) return [];
  const anchor = first || { line: ctx.lines[0], start: 0 };
  return [{
    line: anchor.line.lineNo,
    column: anchor.start + 1,
    type: 'exclamation-density-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Exclamation overload: ${narHits} in narration, ${totalHits} total (${totalPerKilo.toFixed(1)} per 1,000 words); save exclamation marks for true peaks and let dialogue or action carry intensity elsewhere.`,
    excerpt: compact(anchor.line.trimmed.slice(0, 60)),
  }];
}

function findStaccatoParagraphs(ctx, profile) {
  const paraWords = [];
  let totalWords = 0;
  for (const line of ctx.lines) {
    if (hasQuotes(line.trimmed)) continue;
    const words = countWords(line.narrative);
    if (words === 0) continue;
    paraWords.push(words);
    totalWords += words;
  }
  if (paraWords.length < profile.staccatoMinParas || totalWords < profile.staccatoMinWords) return [];
  const sorted = [...paraWords].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  if (median > profile.staccatoMaxMedianWords) return [];
  return [{
    line: ctx.lines[0].lineNo,
    column: 1,
    type: 'staccato-paragraph-tic',
    severity: 'advisory',
    review: 'semantic',
    message: `Staccato fragment paragraphs: ${paraWords.length} pure narration paragraphs, median ${median} words; if the rhythm comes from missing subjects or cause, combine for breathing room. Keep it when the beat is deliberate.`,
    excerpt: compact(ctx.lines.slice(0, 4).map((l) => l.trimmed).join(' | ')),
  }];
}

function isDivider(trimmed) {
  const compactDiv = trimmed.replace(/\s+/g, '');
  if (compactDiv.length < 3) return false;
  return /^(?:-{3,}|—{2,}|─{3,}|={3,}|[*_]{3,}|[·•.~]{3,})$/.test(compactDiv);
}

function isStructural(trimmed) {
  if (/^#[^\s#]+#$/.test(trimmed)) return false;
  return /^(#{1,6}(?:\s|$)|>\s?|[-*+]\s|\d+[.)](?:\s|$)|\|)/.test(trimmed)
    || /^\d+$/.test(trimmed)
    || /^(?:chapter|section|part|prologue|epilogue|interlude)\b(?:\s+\d+|\s+[IVXLCDM]+)?(?:\s*[:—.-].{0,60})?$/i.test(trimmed);
}

function isMostlyDialogue(para) {
  const total = countWords(para);
  if (total === 0) return false;
  const stripped = countWords(stripQuoted(para));
  return stripped <= 6 || (total - stripped) / total >= 0.7;
}

function countWords(text) {
  const matched = text.match(/[\p{L}\p{N}]+(?:['’\-][\p{L}\p{N}]+)*/gu);
  return matched ? matched.length : 0;
}

function splitSentences(text) {
  return text
    .split(/[.!?…]+/)
    .map((s) => s.trim())
    .filter(Boolean);
}

function sentenceAround(text, index) {
  let start = index;
  while (start > 0 && !/[.!?…\n]/.test(text[start - 1])) start -= 1;
  let end = index;
  while (end < text.length && !/[.!?…\n]/.test(text[end])) end += 1;
  return compact(text.slice(start, end).trim());
}

function quoteSpans(text) {
  const spans = [];
  const stack = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    const prevWord = /[A-Za-z0-9_]/.test(text[i - 1] || '');
    const nextWord = /[A-Za-z0-9_]/.test(text[i + 1] || '');
    if (ch === '“') {
      stack.push({ ch: 'double', at: i });
    } else if (ch === '”') {
      if (stack[stack.length - 1]?.ch === 'double') {
        const open = stack.pop();
        spans.push([open.at, i + 1]);
      }
    } else if (ch === '‘') {
      stack.push({ ch: 'single', at: i });
    } else if (ch === '’') {
      if (stack[stack.length - 1]?.ch === 'single' && !(prevWord && nextWord)) {
        const open = stack.pop();
        spans.push([open.at, i + 1]);
      }
    } else if (ch === '"') {
      if (stack[stack.length - 1]?.ch === 'double') {
        const open = stack.pop();
        spans.push([open.at, i + 1]);
      } else {
        stack.push({ ch: 'double', at: i });
      }
    } else if (ch === "'") {
      if (prevWord && nextWord) continue;
      if (stack[stack.length - 1]?.ch === 'single') {
        const open = stack.pop();
        spans.push([open.at, i + 1]);
      } else if (!prevWord) {
        stack.push({ ch: 'single', at: i });
      }
    }
  }
  for (const open of stack) spans.push([open.at, text.length]);
  return spans.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

function hasQuotes(text) {
  return quoteSpans(text).length > 0;
}

function maskQuoted(text) {
  const chars = text.split('');
  for (const [start, end] of quoteSpans(text)) {
    for (let i = start; i < end && i < chars.length; i += 1) chars[i] = ' ';
  }
  return chars.join('');
}

function stripQuoted(text) {
  let out = '';
  let cursor = 0;
  for (const [start, end] of quoteSpans(text)) {
    if (end <= cursor) continue;
    const from = Math.max(start, cursor);
    out += text.slice(cursor, from);
    cursor = end;
  }
  return out + text.slice(cursor);
}

function maskHtmlComments(line, openBefore, lineIndex = 0, unclosedOpenings = new Set()) {
  let out = '';
  let stripped = '';
  let open = openBefore;
  let cursor = 0;
  let openedAt = null;
  while (cursor < line.length) {
    if (open) {
      const close = line.indexOf('-->', cursor);
      const end = close === -1 ? line.length : close + 3;
      out += ' '.repeat(end - cursor);
      cursor = end;
      if (close !== -1) open = false;
      continue;
    }
    const start = line.indexOf('<!--', cursor);
    if (start === -1) {
      const rest = line.slice(cursor);
      out += rest;
      stripped += rest;
      break;
    }
    const before = line.slice(cursor, start);
    out += before + '    ';
    stripped += before;
    cursor = start + 4;
    const key = `${lineIndex}:${start}`;
    if (unclosedOpenings.has(key)) continue;
    open = true;
    openedAt = key;
  }
  return { text: out, stripped, open, openedAt };
}

function parseFenceMarker(trimmedLine) {
  const match = /^(?:`{3,}|~{3,})/.exec(trimmedLine);
  if (!match) return null;
  return { char: match[0][0], length: match[0].length };
}

function hasYamlFrontMatter(lines) {
  if (!lines[0] || lines[0].trim() !== '---') return false;
  let sawYamlField = false;
  for (let i = 1; i < Math.min(lines.length, 40); i += 1) {
    const trimmed = lines[i].trim();
    if (trimmed === '---') return sawYamlField;
    if (/^[A-Za-z0-9_-]+:\s*/.test(trimmed)) sawYamlField = true;
  }
  return false;
}

function compact(text) {
  const normalized = text.replace(/\s+/g, ' ').trim();
  return normalized.length > 80 ? `${normalized.slice(0, 77)}...` : normalized;
}
