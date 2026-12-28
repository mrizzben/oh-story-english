#!/usr/bin/env node
"use strict"

import test from "node:test"
import assert from "node:assert/strict"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import childProcess, { execFileSync, spawnSync } from "node:child_process"
import { createRequire, syncBuiltinESMExports } from "node:module"
import { fileURLToPath } from "node:url"

const require = createRequire(import.meta.url)
const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..")
const CORE_PATH = path.join(REPO_ROOT, "skills/story-setup/references/templates/hooks/story_hook_core.js")
const CONTRACT_PATH = path.join(REPO_ROOT, "scripts/current-contract.json")
const DETECTOR_PATH = path.join(REPO_ROOT, "skills/story-deslop/scripts/check-ai-patterns.js")
const STORYCTL_PATH = path.join(REPO_ROOT, "skills/story-long-write/scripts/storyctl.js")
const TRACKING_PATH = path.join(REPO_ROOT, "skills/story-long-write/scripts/tracking_commit.js")

const core = require(CORE_PATH)

function mkTmp(prefix) {
  return fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), prefix)))
}

function write(file, content) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, content, "utf8")
}

function writeCleanState(book, lastCommitted = 0, revision = 0, ctxRev = revision) {
  write(
    path.join(book, "tracking", "_tracking-state.json"),
    JSON.stringify({ schema_version: 4, state_revision: revision, last_committed_chapter: lastCommitted }) + "\n"
  )
  write(path.join(book, "tracking", "context.md"), `> Revision: ${ctxRev}\n`)
}

const OUTLINE_FILLED =
  "# Chapter 2 Outline\nEthan pushes open the old bookshop door on a rainy night and finds his mentor waiting behind the counter.\n"

const TOXIC_VOICE = "His voice was low, yet it carried weight. His tone was low, yet it filled the room.\n"

test("proseNetFindings covers hard signals, quotes, apostrophes, toxic rules, comments, and exemption markers", () => {
  const fixtures = {
    clean: "Ethan opened his eyes before dawn.\nHe had to be quick, hard, and certain; it was the only way out.\n“As an AI butler, I advise you not to waste your effort.”\nHe clenched his fist and walked toward the door.",
    truncate: "Ethan clenched his fist and walked toward the door.\nEthan rushed forward and slammed his fist into",
    truncate_astral: "He kept walking forward.\nStart😀😀😀😀😀😀😀😀😀😀😀😀😀X",
    refuse: "Night pressed down.\nAs an AI, I cannot continue writing this part.",
    refuse_after_quote: "“Task complete.” As an AI, I cannot continue writing.",
    refuse_before_quote: "As an AI, I cannot continue writing. “Don't be afraid.”",
    refuse_after_multiple_quotes: "“Alice finished.” “Bob nodded.” I cannot continue writing.",
    refuse_quoted_ok: "“As an AI, I cannot continue writing.”",
    refuse_quoted_with_prefix_ok: "He said, “As an AI, I cannot continue writing.”",
    refuse_english_quoted_ok: "“I cannot continue writing this scene.”",
    refuse_unclosed_quote: "“Task complete. As an AI, I cannot continue writing.",
    refuse_apostrophe_contractions: "don't As an AI, I cannot continue writing. John's!",
    refuse_curly_apostrophe_contractions: "don’t As an AI, I cannot continue writing. John’s!",
    refuse_mixed_curly_apostrophe_contractions: "don‘t As an AI, I cannot continue writing. John’s!",
    refuse_single_quoted_ok: "He said: 'As an AI, I cannot continue writing.' Then he closed the door.",
    refuse_curly_single_quoted_ok: "He said: ‘As an AI, I cannot continue writing.’ Then he closed the door.",
    refuse_name_in_single_quote_ok: "'After reading O'Connor's letter, I cannot write.' She closed her notebook.",
    refuse_name_in_curly_quote_ok: "‘After reading O’Connor’s letter, I cannot write.’ She closed her notebook.",
    refuse_contraction_in_single_quote_ok: "'I can't write. As an AI, I cannot continue writing.' She set down the pen.",
    refuse_contraction_in_curly_quote_ok: "‘I can’t write. As an AI, I cannot continue writing.’ She set down the pen.",
    refuse_unclosed_apostrophe: "'As an AI, I cannot continue writing. O'Connor stayed silent.",
    refuse_quote_before_name_ok: "‘I cannot write.’ O’Connor closed the notebook.",
    ai_selfref_model: "Night pressed down.\nAs an AI language model, I need to remind you that the next scene contains violence.",
    ai_selfref_assistant: "He pushed the door open.\nAs an AI assistant, this content touches a sensitive topic.",
    ai_selfref_era_ok: "As a product of the artificial intelligence era, he had grown used to solitude.\nHe turned off the light.",
    terminal_banner_ok: "He raised his hand to the screen.\n[Quest complete. Reward granted]",
    terminal_ascii_quote_ok: "He stood up and opened the door.\nHe said, \"I'm back.\"",
    terminal_signoff_ok: "She stepped into the sunlight.\n- The End -",
    terminal_signoff_finished_ok: "She closed the old ledger and walked out.\nFinished",
    terminal_signoff_dash_ok: "She stepped into the sunlight.\nThe End",
    juqing_jiedian_ok: "He took a deep breath.\nOnce he got past the doomed story beat, he would be free.",
    toxic_quote_codename_ok: "He stubbed out the cigarette.\nThis fight marked the start of “Blood Butcher,” and no one guessed what followed.",
    engword: "The streetlights came on one by one.\nAccording to the chapter outline, he should appear now.",
    repeat: "He clenched his fist and walked toward the door.\nHe clenched his fist and walked toward the door.\nHe finally stopped.",
    repeat_seven_ok: "red orange sun\nred orange sun\nHe stopped.",
    repeat_eight: "one two three four\none two three four\nHe stopped.",
    repeat_astral_seven_ok: "😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀\n😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀\nHe stopped.",
    repeat_astral_eight: "😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀\n😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀😀\nHe stopped.",
    placeholder: "He opened the door.\n(scene omitted) He won.",
    english_ai: "He spoke.\nI cannot continue writing this scene for you.",
    parallel: "Either live or die.\nEither fight or run.\nEither win or lose.\nHe made his choice.",
    danmaku: "He walked past the market stalls.\nA vendor called out a price.\nChildren ran between the carts.\nHe kept moving.",
    toxic_single_voice_ok: "He spoke.\nHis voice was low, yet the first sentence held the whole hall.",
    toxic_single_negation_ok: "No music, no chorus, no teleprompter.\nThe room fell silent for three seconds.",
    toxic_two_notis_ok: "It was not a retreat, but a test.\nIt was not fear, but calculation.\nHe closed the door.",
    toxic_single_trailer_ok: "He lowered the microphone and bowed.\nNobody knew where he went.",
    toxic_voice: "He opened his mouth.\nHis voice was low, yet the first sentence held the whole hall.\nShe said quietly, but the back row heard her.",
    toxic_negation: "No music, no chorus, no teleprompter.\nNo lights, no applause, no way out.\nThe room fell silent for three seconds.",
    toxic_cross_negation: "No music and no chorus at all.\n\nNo lights and no applause anywhere.\n\nHe walked out.",
    toxic_cross_negation_dialogue_ok: "“It was not a retreat, but a test.”\n\n“It was not fear, but calculation.”",
    toxic_reverse_notis: "It was real skill, not studio polish.\nIt was hard work, not luck.\nIt was genuine confidence, not a bluff.\nHe cleared his throat and kept singing.",
    toxic_forward_notis: "This was not a retreat, but a test.\nThis was not fear, but calculation.\nThis was not caution, but habit.\nHe closed the door.",
    toxic_trailer: "He lowered the microphone and bowed.\nNobody knew, this was only the beginning.",
    toxic_trailer_summary: "He lowered the microphone and bowed.\nEverything changed forever.",
    toxic_trailer_summary_fate: "She folded the bill and put it back in her bag.\nEverything was about to change.",
    toxic_trailer_summary_sozhe: "He handed over the keys.\nThe rest was history.",
    toxic_trailer_summary_new_chapter: "He packed his bags.\nA new chapter began.",
    toxic_trailer_summary_fate_gear: "He tightened his grip on the copper coin.\nThat was the beginning of something.",
    toxic_trailer_shubuzhi: "He closed the door with a smile.\nNobody knew what waited outside.\nNobody knew what came next.",
    toxic_trailer_imminent: "The city gates slowly closed.\nSomething was coming.\nEverything was about to change.",
    toxic_trailer_pressing: "He stood on the wall looking down.\nA storm was coming.\nNobody knew what came next.",
    toxic_trailer_alternatives: "He walked away.\nThis was only the beginning. Everything was about to change.\nThat was the day everything changed. The rest was history.\nA new chapter began. That was the beginning of something.",
    toxic_bare_realize_ok: "In that moment I finally understood why my mother used to cry at night.\nI grabbed my coat and headed for the door.",
    toxic_summary_subclause_ok: "Once all this is over, we can live a quiet, happy life.\nHe closed the door.",
    toxic_summary_idiom_ok: "At this moment, everyone accepted the ending fate handed them!\nHe turned and walked away.",
    toxic_dialogue_ok: "“Nobody knew.”\nHe smiled and kept walking.",
    toxic_eitheror_ok: "Either live or die; he accepted it.\nHe pushed the door open.",
    toxic_affirm_ok: "Yes, it was not his fault.\nHe turned off the light.",
    toxic_shibushi_ok: "He wondered whether he had misheard or whether the light was too bright.\nHe rubbed his eyes.",
    toxic_question_ok: "Was it him? It was not me.\nHe could not tell.",
    toxic_rhetorical_ok: "It was a good thing, wasn't it.\nHe nodded.",
    toxic_curtain_ok: "The bell rang again, and the match began right on schedule.\nHe stepped onto the stage.",
    toxic_quote_mid_ok: "Her voice wasn't pleasant, clipped into a “highlight reel,” but she didn't care.\nThere was no applause, no “encore,” only coughing here and there.",
    toxic_multi_tail_ok: "It was his fault, not mine, wasn't it.\nHe nodded.",
    toxic_exempt_marker_ok: "# Chapter 1\n<!-- deslop: skip -->\nNo music, no chorus, no teleprompter. No lights, no applause, no way out.",
    toxic_exempt_spaced_ok: "# Chapter 1\n<!--  deslop\t:\tskip -->\nNo music, no chorus, no teleprompter. No lights, no applause, no way out.",
    toxic_exempt_bare_blocked: "# Chapter 1\ndeslop: skip\nNo music, no chorus, no teleprompter.\nNo lights, no applause, no way out.",
    toxic_exempt_other_nets: "# Chapter 1\n<!-- deslop: skip -->\nNo music, no chorus, no teleprompter.\nAccording to the chapter outline, he should appear now.",
    toxic_comment_ok: "He pushed the door open.\n\n<!-- Note: His voice was low, yet it carried weight. His tone was low, yet it filled the room. -->\nHe walked inside.",
    toxic_comment_multiline_ok: "He pushed the door open.\n<!-- Note\nHis tone was low, yet it filled the room.\nHis voice was low, yet it carried weight.\n-->\nHe walked inside.",
    toxic_comment_inline: "He pushed the door open.<!-- Note -->His voice was low, yet it carried weight. His tone was low, yet it filled the room.",
    toxic_comment_unclosed: "He pushed the door open.\n<!-- Note unclosed\nHis voice was low, yet it carried weight. His tone was low, yet it filled the room.",
    toxic_comment_unclosed_after_closed: "<!-- Note -->\nHe pushed the door open.\n<!-- unclosed <!-- also unclosed\nHis voice was low, yet it carried weight. His tone was low, yet it filled the room.",
    toxic_astral_window_ok:
      "Nobody knew how long he practiced. Nobody knew where he went.\n" +
      Array.from({ length: 30 }, (_, i) => `Row ${i + 1}: he counted the beat and played the note again.`).join("\n"),
    toxic_trailer_window_ok:
      "Nobody knew how long he practiced. Nobody knew where he went.\n" +
      "He clipped the video from midnight until dawn and checked every frame twice. ".repeat(22) +
      "\nHe closed the piano lid and stood up.",
  }

  const results = Object.fromEntries(Object.entries(fixtures).map(([k, v]) => [k, core.proseNetFindings(v)]))

  const silentKeys = [
    "clean", "refuse_quoted_ok", "refuse_quoted_with_prefix_ok", "refuse_english_quoted_ok",
    "refuse_single_quoted_ok", "refuse_curly_single_quoted_ok", "refuse_name_in_single_quote_ok",
    "refuse_name_in_curly_quote_ok", "refuse_contraction_in_single_quote_ok",
    "refuse_contraction_in_curly_quote_ok", "refuse_quote_before_name_ok",
    "ai_selfref_era_ok", "terminal_banner_ok", "terminal_ascii_quote_ok",
    "terminal_signoff_ok", "terminal_signoff_finished_ok", "terminal_signoff_dash_ok", "juqing_jiedian_ok",
    "toxic_quote_codename_ok", "repeat_seven_ok", "repeat_astral_seven_ok",
    "parallel", "danmaku", "toxic_single_voice_ok", "toxic_single_negation_ok",
    "toxic_two_notis_ok", "toxic_single_trailer_ok", "toxic_cross_negation",
    "toxic_cross_negation_dialogue_ok", "toxic_bare_realize_ok", "toxic_summary_subclause_ok",
    "toxic_summary_idiom_ok", "toxic_dialogue_ok", "toxic_eitheror_ok", "toxic_affirm_ok",
    "toxic_shibushi_ok", "toxic_question_ok", "toxic_rhetorical_ok", "toxic_curtain_ok",
    "toxic_quote_mid_ok", "toxic_multi_tail_ok", "toxic_exempt_marker_ok",
    "toxic_exempt_spaced_ok", "toxic_comment_ok",
    "toxic_comment_multiline_ok", "toxic_astral_window_ok", "toxic_trailer_window_ok",
  ]
  for (const key of silentKeys) {
    assert.deepEqual(results[key], [], `expected ${key} to be silent`)
  }

  assert.match(results.refuse[0], /^Line 2: metadata leak \(AI self-reference\)/)
  assert.match(results.refuse_after_quote[0], /^Line 1: metadata leak \(AI self-reference\)/)
  assert.match(results.refuse_before_quote[0], /^Line 1: metadata leak \(AI self-reference\)/)
  assert.match(results.refuse_after_multiple_quotes[0], /^Line 1: metadata leak \(generation refusal\)/)
  assert.match(results.refuse_unclosed_quote[0], /^Line 1: metadata leak \(AI self-reference\)/)
  assert.match(results.refuse_apostrophe_contractions[0], /^Line 1: metadata leak \(AI self-reference\)/)
  assert.match(results.refuse_curly_apostrophe_contractions[0], /^Line 1: metadata leak \(AI self-reference\)/)
  assert.match(results.refuse_mixed_curly_apostrophe_contractions[0], /^Line 1: metadata leak \(AI self-reference\)/)
  assert.match(results.refuse_unclosed_apostrophe[0], /^Line 1: metadata leak \(AI self-reference\)/)
  assert.match(results.ai_selfref_model[0], /^Line 2: metadata leak \(AI self-reference\)/)
  assert.match(results.ai_selfref_assistant[0], /^Line 2: metadata leak \(AI self-reference\)/)
  assert.match(results.english_ai[0], /^Line 2: metadata leak \(generation refusal\)/)
  assert.match(results.engword[0], /^Line 2: workflow\/meta term leaked/)
  assert.match(results.placeholder[0], /^Line 2: omitted content placeholder/)
  assert.match(results.repeat[0], /^Line 2: repeated line/)
  assert.match(results.repeat_eight[0], /^Line 2: repeated line/)
  assert.match(results.repeat_astral_eight[0], /^Line 2: repeated line/)
  assert.match(results.truncate[0], /^Line 2: possible truncation/)
  assert.match(results.truncate_astral[0], /^Line 2: possible truncation/)
  assert.ok(!results.truncate_astral[0].includes("\uFFFD"), "astral slice must not split surrogate pairs")

  assert.match(results.toxic_voice[0], /^Line 2: AI-tell \[voice-contrast\]/)
  assert.match(results.toxic_negation[0], /^Line 1: AI-tell \[negation-parade\]/)
  assert.match(results.toxic_reverse_notis[0], /^Line 1: AI-tell \[reverse-not-is\]/)
  assert.match(results.toxic_forward_notis[0], /^Line 1: AI-tell \[not-but\]/)
  assert.match(results.toxic_trailer[0], /^Line 2: AI-tell \[trailer-ending\]/)
  assert.match(results.toxic_trailer_summary[0], /^Line 2: AI-tell \[trailer-summary\]/)
  assert.match(results.toxic_trailer_summary_fate[0], /^Line 2: AI-tell \[trailer-summary\]/)
  assert.match(results.toxic_trailer_summary_sozhe[0], /^Line 2: AI-tell \[trailer-summary\]/)
  assert.match(results.toxic_trailer_summary_new_chapter[0], /^Line 2: AI-tell \[trailer-summary\]/)
  assert.match(results.toxic_trailer_summary_fate_gear[0], /^Line 2: AI-tell \[trailer-summary\]/)
  assert.match(results.toxic_trailer_shubuzhi[0], /^Line 2: AI-tell \[trailer-ending\]/)
  assert.match(results.toxic_trailer_imminent[0], /^Line 2: AI-tell \[trailer-ending\]/)
  assert.match(results.toxic_trailer_pressing[0], /^Line 2: AI-tell \[trailer-ending\]/)
  assert.ok(results.toxic_trailer_alternatives.some((l) => l.includes("AI-tell [trailer-ending]")))
  assert.ok(results.toxic_trailer_alternatives.some((l) => l.includes("AI-tell [trailer-summary]")))
  assert.ok(results.toxic_exempt_bare_blocked.some((l) => l.includes("AI-tell")))
  assert.match(results.toxic_exempt_other_nets[0], /^Line 4: workflow\/meta term leaked/)
  assert.ok(!results.toxic_exempt_other_nets.some((l) => l.includes("AI-tell")))
  assert.match(results.toxic_comment_inline[0], /^Line 1: AI-tell \[voice-contrast\]/)
  assert.match(results.toxic_comment_unclosed[0], /^Line 3: AI-tell \[voice-contrast\]/)
  assert.match(results.toxic_comment_unclosed_after_closed[0], /^Line 4: AI-tell \[voice-contrast\]/)

  // HTML comment masking matches check-ai-patterns.js on every comment fixture.
  const tmp = mkTmp("hook-core-comments-")
  try {
    for (const key of [
      "toxic_comment_ok",
      "toxic_comment_multiline_ok",
      "toxic_comment_inline",
      "toxic_comment_unclosed",
      "toxic_comment_unclosed_after_closed",
    ]) {
      const f = path.join(tmp, `${key}.md`)
      fs.writeFileSync(f, fixtures[key], "utf8")
      const det = spawnSync(process.execPath, [DETECTOR_PATH, "--json", f], { encoding: "utf8" })
      const detHit = (det.stdout || "").includes('"voice-contrast"')
      const hookHit = results[key].some((l) => l.includes("voice-contrast"))
      assert.equal(hookHit, detHit, `${key} hook vs check-ai-patterns.js mismatch`)
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test("cross-file parity with check-ai-patterns.js across the toxic prose rules and exclusions", () => {
  const HOOK_CONTRAST_AS_NOT_IS = new Set([
    "not-just-but",
    "not-but",
    "not-because-but",
    "negation-restatement",
    "contraction-negation-restatement",
    "negation-comma",
    "leading-not-dash",
  ])
  const NORMALIZED_RULES = new Set([
    "not-is-comparison",
    "reverse-not-is",
    "voice-contrast",
    "calm-simile",
    "negation-parade",
    "trailer-ending",
    "trailer-summary",
    ...HOOK_CONTRAST_AS_NOT_IS,
  ])
  const normalizeRule = (label) => (HOOK_CONTRAST_AS_NOT_IS.has(label) ? "not-is-comparison" : label)

  const cases = {
    // 1. voice-contrast (threshold 2 * scale)
    vc_block: {
      text: "He opened his mouth.\nHis voice was low, yet the first sentence held the whole hall.\nShe said quietly, but the back row heard her.\n",
      expectedRules: ["voice-contrast"],
    },
    vc_below: {
      text: "He opened his mouth.\nHis voice was low, yet the first sentence held the whole hall.\nThe room fell silent.\n",
      expectedRules: [],
    },
    vc_quoted_ok: {
      text: "He said: “His voice was low, yet the first sentence held the whole hall.”\nShe replied: “She said quietly, but the back row heard her.”\n",
      expectedRules: [],
    },

    // 1b. calm-simile (threshold 2 * scale, scenery & quote exclusions)
    cs_block: {
      text:
        "He opened his mouth.\n" +
        "He answered calmly, as if discussing breakfast.\n" +
        "She replied flatly, as though reading a shopping list.\n",
      expectedRules: ["calm-simile"],
    },
    cs_below: {
      text: "He opened his mouth.\nHe answered calmly, as if discussing breakfast.\nThe room fell silent.\n",
      expectedRules: [],
    },
    cs_scenery_ok: {
      text:
        "The dark water lay still like a black mirror.\n" +
        "Only the red pool stayed still, flat like a slab of blood jade.\n",
      expectedRules: [],
    },
    cs_quoted_ok: {
      text:
        "He said: “He answered calmly, as if discussing breakfast.”\n" +
        "She replied: “You also sounded flat, as though reading a shopping list.”\n",
      expectedRules: [],
    },

    // 2. negation-parade (threshold 2 * scale)
    np_block: {
      text: "No music, no chorus, no teleprompter.\nNo lights, no applause, no way out.\nThe room fell silent for three seconds.\n",
      expectedRules: ["negation-parade"],
    },
    np_below: {
      text: "No music, no chorus, no teleprompter.\nThe room fell silent for three seconds.\n",
      expectedRules: [],
    },

    // 3. not-X-but-Y (grouped as not-is-comparison by the detector, threshold 3 * scale)
    ni_block: {
      text:
        "This was not a retreat, but a test.\n" +
        "This was not fear, but calculation.\n" +
        "This was not caution, but habit.\n" +
        "He closed the door.\n",
      expectedRules: ["not-is-comparison"],
    },
    ni_below: {
      text: "This was not a retreat, but a test.\nThis was not fear, but calculation.\nHe closed the door.\n",
      expectedRules: [],
    },
    ni_exclusions_ok: {
      text:
        "Either live or die, he accepted it.\n" +
        "He asked himself whether he had misheard or whether the light was too bright.\n" +
        "It was not that he had not thought of retreat, was it.\n" +
        "It was not that he did not want to go; yes, he was too tired.\n" +
        "He pushed the door open.\n",
      expectedRules: [],
    },

    // 4. reverse-not-is (combined with not-X-but-Y, threshold 3 * scale)
    rni_block: {
      text:
        "It was real skill, not studio polish.\n" +
        "He took a steady breath.\n" +
        "It was hard work, not luck.\n" +
        "Someone in the crowd whistled.\n" +
        "It was genuine confidence, not a bluff.\n" +
        "He cleared his throat and kept singing.\n",
      expectedRules: ["reverse-not-is"],
    },
    rni_combined_block: {
      text:
        "This was not a retreat, but a test.\n" +
        "This was not fear, but calculation.\n" +
        "It was real skill, not studio polish.\n" +
        "He closed the door.\n",
      expectedRules: ["not-is-comparison", "reverse-not-is"],
    },
    rni_exclusions_ok: {
      text:
        "Yes, it was not his fault.\n" +
        "Was it him? It was not me.\n" +
        "It was a good thing, wasn't it.\n" +
        "Still too young, not a rival.\n" +
        "He nodded.\n",
      expectedRules: [],
    },
    ni_multiline_block: {
      text:
        "It was not a signal failure, but a cut line.\n" +
        "It was not stopped, but strangled.\n" +
        "It was not dead power, but a locked mainspring.\n",
      expectedRules: ["not-is-comparison"],
    },

    // 5. trailer-ending (ending window, threshold 2)
    te_block: {
      text: "He lowered the microphone and bowed.\nEverything was about to change. This was only the beginning.\n",
      expectedRules: ["trailer-ending", "trailer-summary"],
    },
    te_below: {
      text: "He lowered the microphone and bowed.\nNobody knew where he went.\n",
      expectedRules: [],
    },
    te_curtain_ok: {
      text: "The bell rang again, and the match began right on schedule.\nThe second match began right on time.\nHe stepped onto the stage.\n",
      expectedRules: [],
    },
    te_outside_window_ok: {
      text:
        "Everything was about to change. This was only the beginning.\n" +
        "He clipped the video from midnight until dawn and checked every frame twice. ".repeat(22) +
        "\nHe closed the piano lid and stood up.\n",
      expectedRules: [],
    },

    // 6. trailer-summary (ending window, threshold 1)
    ts_block: {
      text: "He lowered the microphone and bowed.\nEverything was about to change.\n",
      expectedRules: ["trailer-summary"],
    },
    ts_soup_block: {
      text: "He handed over the keys.\nThe rest was history.\n",
      expectedRules: ["trailer-summary"],
    },
    ts_fate_block: {
      text: "She folded the bill and put it back in her bag.\nA new chapter began.\n",
      expectedRules: ["trailer-summary"],
    },
    ts_gear_block: {
      text: "He tightened his grip on the copper coin.\nThat was the beginning of something.\n",
      expectedRules: ["trailer-summary"],
    },
    ts_exclusions_ok: {
      text:
        "Once all this is over, we can live a quiet, happy life.\n" +
        "At this moment, everyone accepted the ending fate handed them!\n" +
        "He turned and walked away.\n",
      expectedRules: [],
    },
  }

  const tmp = mkTmp("hook-core-parity-")
  try {
    const files = []
    const fileToKey = new Map()
    for (const [key, spec] of Object.entries(cases)) {
      const f = path.join(tmp, `${key}.md`)
      fs.writeFileSync(f, spec.text, "utf8")
      files.push(f)
      fileToKey.set(f, key)
    }

    const det = spawnSync(process.execPath, [DETECTOR_PATH, "--json", ...files], {
      encoding: "utf8",
      maxBuffer: 10 * 1024 * 1024,
    })
    assert.ok(det.status === 0 || det.status === 1, `check-ai-patterns.js failed (${det.status}): ${det.stderr}`)
    const parsed = JSON.parse(det.stdout)
    const detByKey = Object.fromEntries(Object.keys(cases).map((k) => [k, new Set()]))
    for (const finding of parsed.findings) {
      if (finding.severity !== "blocking" && finding.severity !== "review_required") continue
      if (!NORMALIZED_RULES.has(finding.type)) continue
      const key = fileToKey.get(finding.file)
      if (key) detByKey[key].add(normalizeRule(finding.type))
    }

    for (const [key, spec] of Object.entries(cases)) {
      const hookFindings = core.proseNetFindings(spec.text)
      const hookRules = new Set()
      for (const line of hookFindings) {
        for (const match of line.matchAll(/AI-tell \[([a-z-]+)\]/g)) {
          hookRules.add(normalizeRule(match[1]))
        }
      }
      const detRules = detByKey[key]
      assert.deepEqual(
        [...hookRules].sort(),
        [...detRules].sort(),
        `${key}: story_hook_core vs check-ai-patterns.js blocking rule mismatch`
      )
      assert.deepEqual(
        [...hookRules].sort(),
        [...spec.expectedRules].sort(),
        `${key}: unexpected blocking rule set`
      )
    }
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true })
  }
})

test("proseNetFindings raises AI-tell thresholds with word-count scale", () => {
  const sentence = "Ethan walked along the river past the stone bridge while the wind whipped his coat and he kept the ledger safe inside. "
  const longPad = `${sentence.repeat(70)}\n`
  const below = core.proseNetFindings(
    `${longPad}His voice was low, yet it carried weight.\nShe said quietly, but the back row heard her.\n`
  )
  assert.ok(!below.some((line) => line.includes("voice-contrast")), "two voice-contrast hits must fall below the scale-2 threshold")
  const block = core.proseNetFindings(
    `${longPad}His voice was low, yet it carried weight.\nShe said quietly, but the back row heard her.\nHis tone was low, yet it filled the room.\nShe replied softly, yet every ear turned.\n`
  )
  assert.ok(block.some((line) => line.includes("voice-contrast")), JSON.stringify(block))
})

test("CURRENT_AGENTS_VERSION, readSentinel, and agentsVersionNotice match current-contract.json and handle all states", () => {
  const contract = JSON.parse(fs.readFileSync(CONTRACT_PATH, "utf8"))
  assert.equal(core.CURRENT_AGENTS_VERSION, contract.agents_version)

  const root = mkTmp("hook-core-sentinel-")
  try {
    // Missing .story-deployed -> null sentinel, silent notice.
    assert.equal(core.readSentinel(root), null)
    assert.equal(core.agentsVersionNotice(root), "")

    // Current version (even quoted and with lagging setup_skill_version) -> silent.
    write(
      path.join(root, ".story-deployed"),
      `agents_version: "${contract.agents_version}"\nsetup_skill_version: 1.2.6\ntarget_cli: codex\n`
    )
    const parsed = core.readSentinel(root)
    assert.equal(parsed.agents_version, String(contract.agents_version))
    assert.equal(parsed.target_cli, "codex")
    assert.equal(core.agentsVersionNotice(root), "")

    // Stale version -> warns with custom setupCommand.
    write(path.join(root, ".story-deployed"), `agents_version: ${contract.agents_version - 1}\ntarget_cli: codex\n`)
    const staleNotice = core.agentsVersionNotice(root, { setupCommand: "$story-setup" })
    assert.match(staleNotice, new RegExp(`agents_version=${contract.agents_version - 1} is older than v${contract.agents_version}`))
    assert.match(staleNotice, /Re-run \$story-setup/)

    // Future version -> downgrade warning.
    write(path.join(root, ".story-deployed"), `agents_version: ${contract.agents_version + 1}\ntarget_cli: codex\n`)
    const futureNotice = core.agentsVersionNotice(root, { setupCommand: "$story-setup" })
    assert.match(futureNotice, new RegExp(`is newer than this hook supports \\(v${contract.agents_version}\\)`))
    assert.match(futureNotice, /Do not downgrade/)

    // Missing or non-numeric agents_version -> warns.
    write(path.join(root, ".story-deployed"), "agents_version: abc\ntarget_cli: zcode\n")
    const badNotice = core.agentsVersionNotice(root, { setupCommand: "$story-setup" })
    assert.match(badNotice, /missing a numeric agents_version/)
    assert.match(badNotice, /\$story-setup/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("proseNetFindings does not measure chapter wordcount (delegated solely to storyctl)", () => {
  const shortChapter = `# Chapter 1\n${"word ".repeat(800)}.\n`
  assert.deepEqual(core.proseNetFindings(shortChapter), [])
})

test("extractProseTargets, extractPatchTargets, isGitCommitCommand, and ReDoS budget", () => {
  const proseCases = [
    ["echo x > book/manuscript/chapter-1.md", ["book/manuscript/chapter-1.md"]],
    ["echo x >| book/manuscript/chapter-1.md", ["book/manuscript/chapter-1.md"]],
    ["echo x >& book/manuscript/chapter-1.md", ["book/manuscript/chapter-1.md"]],
    ["echo book/manuscript/chapter-1.md >&2", []],
    ["cat a >> draft.md", ["draft.md"]],
    ["echo x | tee book/manuscript/chapter-2.md", ["book/manuscript/chapter-2.md"]],
    ["printf y | tee -a draft.md", ["draft.md"]],
    ["printf y | tee -- book/manuscript/chapter-2.md", ["book/manuscript/chapter-2.md"]],
    ["printf y | tee notes.md book/manuscript/chapter-2.md", ["book/manuscript/chapter-2.md"]],
    ["touch book/manuscript/chapter-3.md", ["book/manuscript/chapter-3.md"]],
    ["touch notes.md book/manuscript/chapter-3.md", ["book/manuscript/chapter-3.md"]],
    ["touch -r book/manuscript/chapter-1.md notes.md", []],
    ["cp src.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["command cp src.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["command -p cp src.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["command -- cp src.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["env -u FOO cp src.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["env --unset FOO cp src.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["/bin/cp src.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["cp draft/chapter-4.md book/manuscript/", ["book/manuscript/chapter-4.md"]],
    ["cp --target-directory=book/manuscript draft/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["install draft.md book/manuscript/chapter-4.md", ["book/manuscript/chapter-4.md"]],
    ["mv draft.md", []],
    ["cp -f a.md draft.md", ["draft.md"]],
    ["grep -n book/manuscript/chapter-1.md notes.md", []],
    ['cat draft.md > "my book/manuscript/chapter-1_x.md"', ["my book/manuscript/chapter-1_x.md"]],
    ["cat draft.md > book/manuscript/chapter-003_title.md", ["book/manuscript/chapter-003_title.md"]],
    ["printf x | tee 'my book/manuscript/chapter-1_x.md'", ["my book/manuscript/chapter-1_x.md"]],
    ['cp draft.md "my book/manuscript/chapter-1_x.md"', ["my book/manuscript/chapter-1_x.md"]],
    ['cp draft.md "book|archive/manuscript/chapter-11.md"', ["book|archive/manuscript/chapter-11.md"]],
    ["echo '> book/manuscript/chapter-7.md'", []],
    ["cat <<EOF\n> book/manuscript/chapter-7.md\nEOF", []],
    ["cat <<A <<B\nfirst\nA\n> book/manuscript/chapter-7.md\nB", []],
    ["cat <<\\EOF\n> book/manuscript/chapter-7.md\nEOF", []],
    ["cat <<\\EOF\nliteral\nEOF\necho x > book/manuscript/chapter-7.md", ["book/manuscript/chapter-7.md"]],
    ['printf \'%s\\n\' "literal \\" | tee book/manuscript/chapter-7.md"', []],
    ["sh -c 'echo x > book/manuscript/chapter-7.md'", ["book/manuscript/chapter-7.md"]],
    ["bash -lc 'echo x > book/manuscript/chapter-7.md'", ["book/manuscript/chapter-7.md"]],
    ['echo "$(echo x > book/manuscript/chapter-7.md)"', ["book/manuscript/chapter-7.md"]],
    ['echo "`echo x > book/manuscript/chapter-7.md`"', ["book/manuscript/chapter-7.md"]],
    ['cd "/p/book" && cat > manuscript/chapter-022_x.md <<EOF\nhi\nEOF', ["/p/book/manuscript/chapter-022_x.md"]],
    ["cd /a && cd b && tee manuscript/chapter-3.md", ["/a/b/manuscript/chapter-3.md"]],
    ["cd book && cp draft.md manuscript/chapter-2.md", ["book/manuscript/chapter-2.md"]],
    ["cd book && cat draft >| manuscript/chapter-3.md", ["book/manuscript/chapter-3.md"]],
    ["cd book && echo x >& manuscript/chapter-3.md", ["book/manuscript/chapter-3.md"]],
    ["cd book && echo x &> manuscript/chapter-3.md", ["book/manuscript/chapter-3.md"]],
    ["cd book/manuscript && cat > chapter-3.md", ["book/manuscript/chapter-3.md"]],
    ["cd manuscript && tee chapter-3.md", ["manuscript/chapter-3.md"]],
    ["cd book && cat x > manuscript/chapter-3.md 2>&1 | tee log", ["book/manuscript/chapter-3.md"]],
  ]
  for (const [cmd, expected] of proseCases) {
    assert.deepEqual(core.extractProseTargets(cmd), expected, cmd)
  }

  assert.deepEqual(core.extractPatchTargets("*** Begin Patch\n*** Add File: book/manuscript/chapter-5.md\n+Prose.\n*** End Patch"), ["book/manuscript/chapter-5.md"])
  assert.deepEqual(core.extractPatchTargets("*** Begin Patch\n*** Update File: draft.md\n*** Move to: book/manuscript/chapter-6.md\n+Prose.\n*** End Patch"), ["book/manuscript/chapter-6.md"])
  assert.deepEqual(core.extractPatchTargets("*** Begin Patch\n*** Delete File: draft.md\n*** Move to: book/manuscript/chapter-7.md\n*** End Patch"), ["book/manuscript/chapter-7.md"])
  assert.deepEqual(core.extractPatchTargets("*** Begin Patch\n*** Update File: book/manuscript/chapter-8.md\n*** Move to: draft.md\n+x\n*** End Patch"), ["draft.md"])
  assert.deepEqual(core.extractPatchTargets("*** Begin Patch\n*** Delete File: book/manuscript/chapter-9.md\n*** End Patch"), [])
  assert.deepEqual(core.extractPatchTargets("*** Begin Patch\n*** Add File: notes.md\n+x\n*** Update File: draft.md\n*** Move to: book/manuscript/chapter-10.md\n+Prose.\n*** End Patch"), ["notes.md", "book/manuscript/chapter-10.md"])
  assert.deepEqual(core.extractPatchTargets("*** Begin Patch\n*** Update File: book/manuscript/chapter-12.md\n@@\n *** Move to: notes.md\n+Prose.\n*** End Patch"), ["book/manuscript/chapter-12.md"])

  for (const cmd of [
    "git commit -m x",
    "git add . && git commit -m x",
    "if true; then git commit -m x; fi",
    "for f in *; do git commit -am x; done",
    "(cd sub && git commit)",
    "FOO=1 git commit",
    "git -c user.name=x commit",
    "git -C sub commit -m y",
  ]) {
    assert.equal(core.isGitCommitCommand(cmd), true, cmd)
  }
  for (const cmd of ["echo git commit docs", "git status && echo done"]) {
    assert.equal(core.isGitCommitCommand(cmd), false, cmd)
  }

  // Linear shellWords ReDoS regression (< 2000ms).
  const tricky = 'git commit -m "fix: regex escape coverage ' + Array.from({ length: 18 }, () => "\\\\x").join(" ") + ' covered | see README"'
  const t0 = Date.now()
  assert.equal(core.isGitCommitCommand(tricky), true)
  assert.ok(Date.now() - t0 < 2000, "shellWords exceeded 2000ms budget")
})

test("stagedMarkdownWarnings narrows character sheets and passes windowsHide: true", () => {
  const repo = mkTmp("hook-core-staged-")
  const origSpawn = childProcess.spawnSync
  const calls = []
  try {
    execFileSync("git", ["-C", repo, "init", "-q"])
    write(path.join(repo, "book/manuscript/chapter-1.md"), "height: 180\nHe walked inside.\nage: 18\n")
    write(path.join(repo, "settings/characters/hero.md"), "name: Ethan\n")
    write(path.join(repo, "settings/supporting.md"), "  name: Lena\n")
    write(path.join(repo, "settings/villain.md"), "Profile: no name field\n")
    write(path.join(repo, "settings/characters/new.md"), "Profile: character sheet without a name\n")
    write(path.join(repo, "settings/relationships.md"), "# Character relationships\n")
    write(path.join(repo, "settings/style.md"), "# Style\n")
    write(path.join(repo, "settings/world/geography.md"), "# Geography\n")
    execFileSync("git", ["-C", repo, "add", "-A"])

    childProcess.spawnSync = (cmd, args, opts) => {
      calls.push({ cmd, args, opts })
      return origSpawn(cmd, args, opts)
    }
    syncBuiltinESMExports()
    // Re-require a fresh module so its destructured spawnSync uses the spy.
    delete require.cache[require.resolve(CORE_PATH)]
    const freshCore = require(CORE_PATH)
    const out = freshCore.stagedMarkdownWarnings(repo)

    assert.match(out, /prose hard-codes character attributes/)
    assert.match(out, /villain\.md: setting file is missing the required name field\./)
    assert.match(out, /settings\/characters\/new\.md: setting file is missing the required name field\./)
    assert.ok(!out.includes("hero.md"))
    assert.ok(!out.includes("supporting.md"))
    assert.ok(!out.includes("relationships.md"))
    assert.ok(!out.includes("style.md"))
    assert.ok(!out.includes("geography.md"))
    assert.equal(calls.length, 1)
    assert.equal(calls[0].opts?.windowsHide, true)
  } finally {
    childProcess.spawnSync = origSpawn
    syncBuiltinESMExports()
    delete require.cache[require.resolve(CORE_PATH)]
    fs.rmSync(repo, { recursive: true, force: true })
  }
})

test("proseBlockReason, outlineIsEmpty, debt gate, trackingCheckpointIssue, and toxicRescanHint", () => {
  const root = mkTmp("hook-core-block-")
  try {
    const toxic = TOXIC_VOICE

    write(path.join(root, "long/outline/chapter-2.md"), OUTLINE_FILLED)
    writeCleanState(path.join(root, "long"), 1)
    assert.match(core.proseBlockReason(root, path.join(root, "long/manuscript/chapter-1-start.md")), /chapter-001\.md/)
    assert.equal(core.proseBlockReason(root, path.join(root, "long/manuscript/chapter-2-continue.md")), null)

    // Range outlines (chapter-A-B*.md, separate numeric ranges): allow chapters inside [A, B], block out-of-range & empty stubs.
    const rangeBook = path.join(root, "range-book")
    write(path.join(rangeBook, "outline/chapter-001-005_opening.md"), OUTLINE_FILLED)
    write(path.join(rangeBook, "outline/chapter-006-008.md"), OUTLINE_FILLED)
    write(path.join(rangeBook, "outline/chapter-009~010.md"), "# Chapters 9-10\n")
    writeCleanState(rangeBook, 0)
    assert.equal(core.proseBlockReason(root, path.join(rangeBook, "manuscript/chapter-001-start.md")), null)
    assert.equal(core.proseBlockReason(root, path.join(rangeBook, "manuscript/chapter-003-turn.md")), null)
    assert.equal(core.proseBlockReason(root, path.join(rangeBook, "manuscript/chapter-005-merge.md")), null)
    assert.equal(core.proseBlockReason(root, path.join(rangeBook, "manuscript/chapter-007-continue.md")), null)
    assert.match(core.proseBlockReason(root, path.join(rangeBook, "manuscript/chapter-009-empty.md")), /chapter-009~010\.md\) is empty/)
    assert.match(core.proseBlockReason(root, path.join(rangeBook, "manuscript/chapter-011-out-of-range.md")), /missing an outline/)

    write(path.join(root, "short/setting.md"), "")
    write(path.join(root, "short2/other.md"), "")
    assert.match(core.proseBlockReason(root, path.join(root, "short/draft.md")), /section-outline\.md/)
    assert.equal(core.proseBlockReason(root, path.join(root, "short2/draft.md")), null)

    // Bare project without scaffolding fails closed.
    fs.mkdirSync(path.join(root, "bare/manuscript"), { recursive: true })
    assert.match(core.proseBlockReason(root, path.join(root, "bare/manuscript/chapter-1-start.md")), /missing an outline/)

    // Unexpanded shell variables fail closed with explicit message.
    const varReason = core.proseBlockReason(root, path.join(root, "$PROJ/manuscript/chapter-001-x.md"))
    assert.match(varReason, /unexpanded shell variable/)
    assert.ok(!varReason.includes("missing an outline"))
    assert.match(core.proseBlockReason(root, path.join(root, "$(pwd)/book/manuscript/chapter-001-y.md")), /unexpanded shell variable/)

    // Prior-chapter toxic prose: softened from hard block to non-blocking pre-write advisory warning.
    const debtCases = [
      ["debt", `# Chapter 1 Old\n\n${toxic}`, true],
      ["marker", `# Chapter 1 Old\n<!-- deslop: skip -->\n${toxic}`, false],
      ["spaced", `# Chapter 1 Old\n<!--  deslop\t:\tskip -->\n${toxic}`, false],
      ["bare", `# Chapter 1 Old\ndeslop: skip\n${toxic}`, true],
      ["marker7", `# Chapter 1 Old\n1\n2\n3\n4\n5\n<!-- deslop: skip -->\n${toxic}`, true],
    ]
    for (const [name, prevBody, shouldWarn] of debtCases) {
      const b = path.join(root, name)
      write(path.join(b, "outline/chapter-2.md"), OUTLINE_FILLED)
      write(path.join(b, "manuscript/chapter-1-old.md"), prevBody)
      writeCleanState(b, 1)
      const target = path.join(b, "manuscript/chapter-2-new.md")
      assert.equal(core.proseBlockReason(root, target), null, `${name}: prior-chapter toxic prose must not hard-block`)
      const warnings = core.prosePreWriteWarnings(root, target)
      assert.equal(warnings.length > 0, shouldWarn, name)
      if (shouldWarn) {
        assert.match(warnings.join("\n"), /Pre-write reminder \(non-blocking\).*possible AI-tell soft matches/)
        assert.match(core.formatPreWriteAdvisory(warnings), /Pre-write prose reminder/)
      }
    }

    // Prior-chapter > 6 hits does not hard-block, and advisory points to chapter check for chapter 1.
    const many = path.join(root, "many")
    write(path.join(many, "outline/chapter-2.md"), OUTLINE_FILLED)
    write(
      path.join(many, "manuscript/chapter-1-old.md"),
      "# Chapter 1 Old\n" +
        "His voice was low, yet it carried weight.\n" +
        "Her tone was low, yet it filled the room.\n" +
        "He said quietly, but the front row heard.\n" +
        "She replied softly, yet every ear turned.\n" +
        "His voice was calm, yet the room went still.\n" +
        "Her tone was steady, but nobody relaxed.\n" +
        "He whispered softly, yet the words cut deep.\n" +
        "She answered flatly, but the silence broke.\n" +
        "He closed the door.\n"
    )
    writeCleanState(many, 1)
    assert.equal(core.proseBlockReason(root, path.join(many, "manuscript/chapter-2-new.md")), null)
    assert.match(
      core.prosePreWriteWarnings(root, path.join(many, "manuscript/chapter-2-new.md")).join("\n"),
      /\(2 more; Full check: node <story-long-write>\/scripts\/storyctl\.js chapter check --project <book> --chapter 1\)/
    )

    // Empty outline boundary: 29 vs 30 non-whitespace non-heading characters, BOM+CRLF, headings, invalid UTF-8.
    const body29 = "abcdefghijklmnopqrstuvwxyz123"
    const body30 = "abcdefghijklmnopqrstuvwxyz1234"
    const outlineCases = [
      ["oe_zero", Buffer.from(""), true],
      ["oe_heading", Buffer.from("# C1\n## A\n## B\n\n"), true],
      ["oe_bomcrlf", Buffer.from("\uFEFF# Chapter 1 Outline\r\n\r\n   \t \r\n"), true],
      ["oe_29", Buffer.from(`#\n${body29}\n`), true],
      ["oe_30", Buffer.from(`#\n${body30}\n`), false],
      ["oe_headcontent", Buffer.from("# Chapter 1\n## Core event: Ethan pushes open the bookshop door at midnight and finds his mentor behind the counter\n## Protagonist choice: stay\n"), false],
      ["oe_nonutf8", Buffer.from([0xff, 0xfe, 0x0a]), false],
    ]
    for (const [name, buf, shouldBlock] of outlineCases) {
      const b = path.join(root, name)
      fs.mkdirSync(path.join(b, "outline"), { recursive: true })
      fs.writeFileSync(path.join(b, "outline/chapter-001.md"), buf)
      writeCleanState(b, 0)
      const reason = core.proseBlockReason(root, path.join(b, "manuscript/chapter-001-a.md"))
      assert.equal(Boolean(reason), shouldBlock, name)
      if (shouldBlock) assert.match(reason, /chapter-001\.md\) is empty/)
    }

    // Tracking checkpoint matrix: 100% deterministic integrity issues stay HARD; manual context.md mismatch & chapter jump are SOFT.
    const cp = path.join(root, "cp")
    fs.mkdirSync(path.join(cp, "missing/tracking"), { recursive: true })
    assert.match(core.trackingCheckpointIssue(path.join(cp, "missing"), true, null), /_tracking-state\.json is missing/)
    write(path.join(cp, "malformed/tracking/_tracking-state.json"), "{not-json\n")
    write(path.join(cp, "malformed/tracking/context.md"), "> Revision: 0\n")
    assert.match(core.trackingCheckpointIssue(path.join(cp, "malformed"), true, null), /cannot be parsed/)
    write(path.join(cp, "old/tracking/_tracking-state.json"), JSON.stringify({ schema_version: 3, state_revision: 0, last_committed_chapter: 7 }))
    write(path.join(cp, "old/tracking/context.md"), "> Revision: 0\n")
    assert.match(core.trackingCheckpointIssue(path.join(cp, "old"), true, null), /schema_version=4/)
    write(path.join(cp, "badrev/tracking/_tracking-state.json"), JSON.stringify({ schema_version: 4, last_committed_chapter: 7 }))
    assert.match(core.trackingCheckpointIssue(path.join(cp, "badrev"), true, null), /missing an integer state_revision/)
    write(path.join(cp, "badlast/tracking/_tracking-state.json"), JSON.stringify({ schema_version: 4, state_revision: 0 }))
    assert.match(core.trackingCheckpointIssue(path.join(cp, "badlast"), true, 7), /missing an integer last_committed_chapter/)

    writeCleanState(path.join(cp, "mismatch"), 7, 1, 0)
    write(path.join(cp, "mismatch/outline/chapter-8.md"), OUTLINE_FILLED)
    assert.equal(core.trackingCheckpointIssue(path.join(cp, "mismatch"), true, null), null)
    assert.equal(core.proseBlockReason(root, path.join(cp, "mismatch/manuscript/chapter-8-new.md")), null)
    assert.match(core.inspectTrackingCheckpoint(path.join(cp, "mismatch"), true, null).warnings.join("\n"), /does not match state_revision.*mode=revision transaction/)
    assert.match(core.prosePreWriteWarnings(root, path.join(cp, "mismatch/manuscript/chapter-8-new.md")).join("\n"), /state_revision/)

    writeCleanState(path.join(cp, "behind"), 6, 0, 0)
    write(path.join(cp, "behind/outline/chapter-8.md"), OUTLINE_FILLED)
    assert.equal(core.trackingCheckpointIssue(path.join(cp, "behind"), true, 7), null)
    assert.equal(core.proseBlockReason(root, path.join(cp, "behind/manuscript/chapter-8-jump.md")), null)
    assert.match(core.inspectTrackingCheckpoint(path.join(cp, "behind"), true, 7).warnings.join("\n"), /intentionally skipped a chapter/)
    assert.match(core.prosePreWriteWarnings(root, path.join(cp, "behind/manuscript/chapter-8-jump.md")).join("\n"), /intentionally skipped a chapter/)

    writeCleanState(path.join(cp, "valid"), 7, 0, 0)
    assert.equal(core.trackingCheckpointIssue(path.join(cp, "valid"), true, 7), null)
    assert.deepEqual(core.inspectTrackingCheckpoint(path.join(cp, "valid"), true, 7).warnings, [])
    writeCleanState(path.join(cp, "revised"), 9, 0, 0)
    assert.equal(core.trackingCheckpointIssue(path.join(cp, "revised"), true, 7), null)
    assert.deepEqual(core.inspectTrackingCheckpoint(path.join(cp, "revised"), true, 7).warnings, [])

    // hasHardProseFindings distinguishes hard degeneration/truncation from stylistic-only toxic findings.
    const hardBook = path.join(root, "hard-vs-style")
    const pad = "Rain fell on the old tiles while water ran down the stone steps and a cart rattled past the gate. ".repeat(5)
    write(path.join(hardBook, "settings/style.md"), "# Style\n")
    const styleOnlyFile = path.join(hardBook, "manuscript/chapter-001-style.md")
    write(styleOnlyFile, `# Chapter 1\n\n${pad}\n${toxic}\nHe closed the door.\n`)
    assert.equal(core.hasHardProseFindings(root, styleOnlyFile), false)
    assert.match(core.proseAfterWrite(root, styleOnlyFile), /voice-contrast/)
    const truncatedFile = path.join(hardBook, "manuscript/chapter-002-truncated.md")
    write(truncatedFile, `# Chapter 2\n\n${pad}\nHe rushed forward and slammed his fist into`)
    assert.equal(core.hasHardProseFindings(root, truncatedFile), true)
    const tinyFile = path.join(hardBook, "manuscript/chapter-003-short.md")
    write(tinyFile, "He opened the door.\n")
    assert.equal(core.hasHardProseFindings(root, tinyFile), true)

    // Hot context > 12288 bytes warning.
    const hot = path.join(root, "hot")
    write(path.join(hot, "book/manuscript/chapter-001-opening.md"), "# Chapter 1 Opening\nProse.\n")
    writeCleanState(path.join(hot, "book"), 1, 0, 0)
    write(path.join(hot, "book/tracking/context.md"), "> Revision: 0\n" + "state ".repeat(7000))
    assert.ok(core.continuityFindings(hot).some((m) => m.includes("over the 12288-byte continuity budget")))

    // toxicRescanHint.
    assert.equal(
      core.toxicRescanHint("/p/book/manuscript/chapter-012-night-road.md"),
      "Full check: node <story-long-write>/scripts/storyctl.js chapter check --project <book> --chapter 12"
    )
    for (const sample of ["/p/book/draft.md", "/p/book/notes/chapter-3.md", ""]) {
      assert.equal(core.toxicRescanHint(sample), "Full scan: node <skill>/scripts/check-ai-patterns.js --check <draft file>")
    }

    // Short-story draft.md mode: relaxed not-but threshold, trailer-ending skipped <1000 words,
    // soft advisory phrasing (no long-form hard wording), long chapters unchanged.
    const shortBook = path.join(root, "short-mode-book")
    write(path.join(shortBook, "setting.md"), "# Setting\n")
    const shortFile = path.join(shortBook, "draft.md")
    const shortPad = "Rain fell on the old tiles while water ran down the stone steps and a cart rattled past the gate. ".repeat(6)

    // Mid-draft (<1000 words) with 5 contrast hits + trailer clichés -> 0 style findings.
    const fiveNotIs = [
      "This was not kindness, but fear.",
      "That was not coincidence, but a setup.",
      "She was not confused, but pretending.",
      "This was not an accident, but a plan.",
      "It was real, not fake.",
    ].join("\n")
    const midDraft = `# Draft\n\n${shortPad}\n${fiveNotIs}\nNobody knew the truth.\nThis was only the beginning.\nShe closed the door.\n`
    write(shortFile, midDraft)
    assert.equal(
      core.proseAfterWrite(root, shortFile),
      "",
      "short mid-draft (<1000 words, 5 contrast hits, trailers) must stay silent"
    )
    assert.equal(core.hasHardProseFindings(root, shortFile), false)

    // 6 contrast hits in short draft.md -> soft advisory reminder (not long-form hard wording).
    const sixNotIs = `${fiveNotIs}\nIt was not surrender, but a reckoning.`
    write(shortFile, `# Draft\n\n${shortPad}\n${sixNotIs}\nShe closed the door.\n`)
    const shortStyleWarn = core.proseAfterWrite(root, shortFile)
    assert.match(shortStyleWarn, /Short-form style review reminder \(non-blocking/)
    assert.match(shortStyleWarn, /short-form soft reminder, non-blocking/)
    assert.ok(!shortStyleWarn.includes("do not leave them for the next chapter"), "short mode must not use long-form hard wording")
    assert.match(shortStyleWarn, /check-ai-patterns\.js --check <draft file>/)
    assert.equal(core.hasHardProseFindings(root, shortFile), false)

    // >=1000 words short draft.md: one trailer hit stays silent; 2+ trailer hits warn softly.
    const bigPad = "The streetlights flickered on one by one while the cold wind pushed through the empty alley. ".repeat(120)
    write(
      shortFile,
      `# Draft\n\n${bigPad}\nNobody knew her ace.\nShe closed the door.\n`
    )
    assert.equal(
      core.proseAfterWrite(root, shortFile),
      "",
      "short >=1000 words single trailer hit must stay silent"
    )
    write(
      shortFile,
      `# Draft\n\n${bigPad}\nEverything was about to change. This was only the beginning.\nShe closed the door.\n`
    )
    const shortTrailerWarn = core.proseAfterWrite(root, shortFile)
    assert.match(shortTrailerWarn, /trailer-ending/)
    assert.ok(!shortTrailerWarn.includes("do not leave them for the next chapter"))

    // Hard degeneration in short draft.md still triggers hard warning & hasHardProseFindings === true.
    write(shortFile, `# Draft\n\n${shortPad}\nShe rushed forward and grabbed`)
    assert.equal(core.hasHardProseFindings(root, shortFile), true)
    assert.match(core.proseAfterWrite(root, shortFile), /\[Degeneration \/ workflow terms \/ AI-tells\][\s\S]*possible truncation/)

    // Long-form chapter uses soft-gate aligned phrasing (no short-form reminder wording) for 3 contrast hits.
    const longChapter = path.join(shortBook, "manuscript/chapter-001-long-compare.md")
    write(
      longChapter,
      `# Chapter 1\n\n${pad}\nThis was not kindness, but fear.\nThat was not coincidence, but a setup.\nShe was not confused, but pretending.\nShe closed the door.\n`
    )
    const longWarn = core.proseAfterWrite(root, longChapter)
    assert.match(longWarn, /Style soft-gate review reminder \(non-blocking\)/)
    assert.ok(!longWarn.includes("Short-form style review reminder"), "long mode must use soft-gate aligned wording")

    // Long-mode trailer-ending parity: narrator spoilers trigger trailer-ending.
    const longSpoiler = path.join(shortBook, "manuscript/chapter-002-spoiler.md")
    write(
      longSpoiler,
      `# Chapter 2\n\n${pad}\nHe had no idea that the ledger was already copied.\nShe had no idea that the witness had arrived.\n`
    )
    const longSpoilerWarn = core.proseAfterWrite(root, longSpoiler)
    assert.match(longSpoilerWarn, /trailer-ending/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("bounded directory discovery (depth 4, pruned hidden/node_modules/deconstructions/benchmarks, no symlink escape)", () => {
  const root = mkTmp("hook-core-disc-")
  const outside = mkTmp("hook-core-outside-")
  try {
    fs.mkdirSync(path.join(root, "shallow/tracking"), { recursive: true })
    fs.mkdirSync(path.join(root, "node_modules/fake/tracking"), { recursive: true })
    fs.mkdirSync(path.join(root, ".hidden/fake/tracking"), { recursive: true })
    fs.mkdirSync(path.join(root, "deconstructions/reference-long/manuscript"), { recursive: true })
    write(path.join(root, "deconstructions/reference-long/manuscript/chapter-1.md"), "Source chapter\n")
    write(path.join(root, "deconstructions/reference-short/draft.md"), "Short source\n")
    fs.mkdirSync(path.join(root, "benchmarks/competitor/tracking"), { recursive: true })
    fs.mkdirSync(path.join(root, "benchmarks/competitor/manuscript"), { recursive: true })
    write(path.join(root, "benchmarks/competitor/manuscript/chapter-1.md"), "Benchmark chapter\n")
    write(path.join(root, "shallow/benchmarks/competitor-short/draft.md"), "Nested benchmark draft\n")
    fs.mkdirSync(path.join(root, "a/b/book/tracking"), { recursive: true })
    fs.mkdirSync(path.join(root, "a/b/c/book/tracking"), { recursive: true })
    fs.mkdirSync(path.join(outside, "tracking"), { recursive: true })

    const all = core.discoverAllBooks(root).map((p) => core.safeRelative(root, p)).sort()
    assert.deepEqual(all, ["a/b/book", "shallow"])

    // A workspace containing only deconstructions/ and benchmarks/ must yield no active book or gap warnings.
    const refOnly = mkTmp("hook-core-ref-only-")
    try {
      fs.mkdirSync(path.join(refOnly, "deconstructions/reference-book/manuscript"), { recursive: true })
      write(path.join(refOnly, "deconstructions/reference-book/manuscript/chapter-1.md"), "Source chapter\n")
      write(path.join(refOnly, "deconstructions/reference-short/draft.md"), "Short source\n")
      fs.mkdirSync(path.join(refOnly, "benchmarks/competitor/manuscript"), { recursive: true })
      write(path.join(refOnly, "benchmarks/competitor/manuscript/chapter-1.md"), "Benchmark chapter\n")
      assert.equal(core.discoverActiveBook(refOnly), null)
      assert.deepEqual(core.discoverAllBooks(refOnly), [])
      assert.equal(core.detectStoryGaps(refOnly), "")
    } finally {
      fs.rmSync(refOnly, { recursive: true, force: true })
    }

    let linked = false
    try {
      fs.symlinkSync(outside, path.join(root, "escape"), "dir")
      linked = fs.lstatSync(path.join(root, "escape")).isSymbolicLink()
    } catch {}
    if (linked) {
      write(path.join(root, ".active-book"), "escape\n")
      const active = core.discoverActiveBook(root)
      assert.ok(active && !active.includes("outside"), `symlink escape accepted: ${active}`)
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
    fs.rmSync(outside, { recursive: true, force: true })
  }
})

test("detectStoryGaps foreshadowing, gaps, incomplete analyses, and protocol/storyctl constant sync", () => {
  // 1) Protocol FORESHADOW_STATUSES sync with tracking_commit.js.
  const trackingMod = require(TRACKING_PATH)
  const protocolStatuses = trackingMod.FORESHADOW_STATUSES
  assert.ok(Array.isArray(protocolStatuses) && protocolStatuses.length >= 4, "FORESHADOW_STATUSES not found in tracking_commit.js")
  for (const status of protocolStatuses) {
    assert.ok(
      core.FORESHADOW_NORMAL_STATUSES.has(status) || core.FORESHADOW_WARN_STATUSES.has(status),
      `protocol status not classified by story_hook_core.js: ${status}`
    )
  }

  // 2) DESLOP_SKIP_MARKER sync with storyctl.js.
  const storyctlMod = require(STORYCTL_PATH)
  assert.equal(
    storyctlMod.DESLOP_SKIP.source,
    core.DESLOP_SKIP_MARKER.source,
    `storyctl.js DESLOP_SKIP drifted from story_hook_core.js DESLOP_SKIP_MARKER (${core.DESLOP_SKIP_MARKER.source})`
  )

  // 3) Behavioral detectStoryGaps matrix.
  const root = mkTmp("hook-core-gaps-")
  try {
    const setupBook = (name, foreshadowRow) => {
      const b = path.join(root, name)
      fs.mkdirSync(path.join(b, "manuscript"), { recursive: true })
      fs.mkdirSync(path.join(b, "settings"), { recursive: true })
      fs.mkdirSync(path.join(b, "outline"), { recursive: true })
      writeCleanState(b, 0)
      write(
        path.join(b, "tracking/foreshadowing.md"),
        `# Foreshadowing Tracking\n\n| ID | Content | Planted | Planned payoff | Status | Importance |\n|:---|---|---|---|---:|---|\n${foreshadowRow}\n`
      )
      return b
    }

    const normal = path.join(root, "normal")
    fs.mkdirSync(normal, { recursive: true })
    setupBook("normal/book", "| F001 | Jade pendant | Ch 1 | Ch 20 | planted | high |\n| F002 | Recovery | Ch 1 | Ch 3 | paid_off | low |\n| F003 | Abandoned | Ch 1 | Ch 3 | abandoned | low |")
    assert.equal(core.detectStoryGaps(normal), "")

    for (const [label, row] of [
      ["overdue", "| F004 | Overdue | Ch 1 | Ch 2 | expired | high |"],
      ["retired", "| F001 | Unplanted | Ch 5 | Ch 10 | unplanted | medium |"],
      ["unknown", "| F005 | Damaged | Ch 1 | Ch 2 | damaged | high |"],
    ]) {
      const sub = path.join(root, label)
      fs.mkdirSync(sub, { recursive: true })
      setupBook(`${label}/book`, row)
      assert.match(core.detectStoryGaps(sub), /foreshadowing\.md has expired or abnormal entries/, label)
    }

    // Chapters > 10 & settings < 3 + incomplete vs completed _progress.md.
    const gaps = path.join(root, "gaps")
    const b = setupBook("gaps/book", "")
    for (let i = 1; i <= 11; i += 1) write(path.join(b, `manuscript/chapter-${i}.md`), "Prose.\n")
    write(path.join(gaps, "deconstructions/pending/_progress.md"), "# Progress\n- Final status: paused_after_stage1\n")
    write(path.join(gaps, "deconstructions/done/_progress.md"), "# Progress\n- Final status: completed\n")
    const out = core.detectStoryGaps(gaps)
    assert.match(out, /11 manuscript chapters but only 0 setting files/)
    assert.match(out, /Incomplete analysis: deconstructions\/pending\/_progress\.md/)
    assert.ok(!out.includes("deconstructions/done/_progress.md"))

    // safeRelative canonicalizes alias roots (symlink on POSIX / 8.3 short path on Windows).
    if (process.platform !== "win32") {
      const realRoot = path.join(root, "real-alias-root")
      const linkRoot = path.join(root, "link-alias-root")
      write(path.join(realRoot, "book/outline/chapter-001.md"), "# Chapter Outline\n")
      fs.symlinkSync(realRoot, linkRoot)
      assert.equal(
        core.safeRelative(realRoot, path.join(linkRoot, "book/outline/chapter-001.md")),
        "book/outline/chapter-001.md"
      )
      assert.equal(
        core.safeRelative(realRoot, path.join(linkRoot, "book/outline/chapter-999.md")),
        "book/outline/chapter-999.md"
      )
      assert.equal(
        core.safeRelative(realRoot, path.join(realRoot, "..draft/chapter-1.md")),
        "..draft/chapter-1.md"
      )
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("parity with check-degeneration.js on truncation, panels, tier-1 engineering leaks, and signoffs", () => {
  const degenScript = path.join(REPO_ROOT, "skills/story-deslop/scripts/check-degeneration.js")
  const degenSrc = fs.readFileSync(degenScript, "utf8")
  const hookSrc = fs.readFileSync(CORE_PATH, "utf8")
  assert.match(degenSrc, /META_TIER1_PATTERNS/)
  assert.match(hookSrc, /ENG_WORD_PATTERN/)

  const root = fs.mkdtempSync(path.join(os.tmpdir(), "hook-degen-parity-"))
  try {
    const cases = [
      ["tilde-ending-clean", "## Chapter 1 Test\n\nHe set the cup back on the table.\n“See you tomorrow~”\n", false],
      ["end-signoff-clean", "## Chapter 1 Epilogue\n\nHe closed the ledger and prepared to leave.\nThe End\n", false],
      ["end-tbc-leak", "## Chapter 1 Epilogue\n\nThe scribe set down the pen.\nTo be continued\n", true],
      ["panel-task-desc-clean", "## Chapter 1 System\n\n[Quest description: gather ten silver within three days.]\nHe closed the ledger and walked into the rain.\n", false],
      ["quoted-chant-clean", "## Chapter 1 Ritual\n\n“Rise! Rise! Rise!” the priest shouted.\nThe bells rang together.\n", false],
      ["unquoted-tier1-leak", "## Chapter 1 Incident\n\nAccording to the volume outline, hold the ending hook until later.\n", true],
      ["markdown-bold-leak", "## Chapter 1 Anomaly\n\n**First change.** He pushed the door open.\n", true],
      ["ascii-period-clean", "## Chapter 1 Epilogue\n\nHe stared at the screen and typed\".....\".\n", false],
      ["truncated-tail-leak", "## Chapter 1 Truncated\n\nHe rushed forward and slammed his fist into\n", true],
    ]
    for (const [name, content, expectHard] of cases) {
      const fp = path.join(root, `${name}.md`)
      fs.writeFileSync(fp, content, "utf8")
      const findings = core.proseNetFindings(content)
      const hookHard = findings.some((f) => !f.includes("AI-tell"))
      const run = spawnSync(process.execPath, [degenScript, "--check", "--fail-on=blocking", fp], {
        encoding: "utf8",
      })
      const degenHard = run.status === 1
      assert.equal(hookHard, expectHard, `${name}: hook hard mismatch (${JSON.stringify(findings)})`)
      assert.equal(degenHard, expectHard, `${name}: check-degeneration blocking mismatch (status=${run.status})`)
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("voice-contrast wording, zero-width strip, mid-text trailer no FP, whitelist guard", () => {
  const findings = core.proseNetFindings("Her voice was low, yet it silenced the whole room.\nHis tone was flat, but every word cut.\n")
  assert.ok(findings.some((f) => f.includes("voice-contrast")), `expected voice-contrast hit, got ${JSON.stringify(findings)}`)
  const zwspFindings = core.proseNetFindings(
    "This is no\u200bt a trap, but a lesson.\nThis is no\u200bt coincidence, but calculation.\nThis is no\u200bt caution, but habit.\n"
  )
  assert.ok(zwspFindings.some((f) => f.includes("not-but")), JSON.stringify(zwspFindings))
  const midTrailer1k = [
    ...Array.from({ length: 8 }, (_, i) => `Inside room ${i + 1}, the stove burned and he read the ledger page by page.`),
    "Nobody knew, this was only the beginning.",
    ...Array.from({ length: 10 }, (_, i) => `Outside window ${i + 1}, snow fell while he latched the door and poured hot tea for his mother.`),
  ].join("\n")
  assert.equal(
    core.toxicPhraseFindings(midTrailer1k).filter((l) => l.includes("trailer-ending")).length,
    0,
    "mid-text trailer in ~600-word prose must not trigger hook trailer-ending"
  )
  // Non-Array/Set whitelist must never throw.
  assert.doesNotThrow(() => core.toxicPhraseFindings("He turned off the light and left.", null))
  assert.doesNotThrow(() => core.toxicPhraseFindings("He turned off the light and left.", 123))
  assert.doesNotThrow(() => core.toxicPhraseFindings("He turned off the light and left.", { bad: true }))
  assert.equal(core.proseAfterWrite("/tmp", null), "")
  assert.equal(core.proseAfterWrite("/tmp", { path: "bad" }), "")
  assert.equal(core.proseAfterWrite(null, ""), "")
})

test("brace/panel truncation whitelist, bracket name placeholder fix, voice-contrast wording, abbreviations, author-meta-header", () => {
  // 1) } / ] / ) / paired quotes must not trigger truncated.
  for (const text of [
    "Ethan stared at the screen.\nThe message read: {No matter how late, I will wait.}",
    "A chime sounded.\n[Quest complete]",
    "She closed the diary.\n(Done)",
    "A copy of “The Broken Crown” lay on the table.",
  ]) {
    assert.deepEqual(core.proseDegenerationFindings(text), [], `must not flag truncated: ${text}`)
  }

  // 2) Normal bracketed names must not trigger placeholder-leak; genuine omission still blocks.
  assert.deepEqual(core.proseDegenerationFindings("The two people in the photo (Ethan and Lena) looked like a couple, and she (slightly embarrassed) laughed."), [])
  assert.ok(core.proseDegenerationFindings("After three hundred rounds (scene omitted) the fight ended.").some((x) => x.includes("omitted content placeholder")))
  assert.ok(core.proseDegenerationFindings("All other details (skipped) need no retelling.").some((x) => x.includes("omitted content placeholder")))

  // 3) voice-contrast mild/flat wording matches check-ai-patterns.js.
  const vd = core.proseNetFindings("His tone was flat, yet the room went quiet.\nHer voice was low, yet every word landed.\n")
  assert.ok(vd.some((x) => x.includes("voice-contrast")), JSON.stringify(vd))

  // 4) Normal English abbreviations/units must have 0 false positives.
  const engClean = "VIP room CEO holds PDF and A4 paper Viewing AI and DNA data, 5G phone NPC plays Lv5 BOSS, wound 3cm, OK!"
  assert.deepEqual(core.proseNetFindings(engClean), [], "normal English/abbreviations/units must have 0 FP")

  // 5) author-meta-header soft degeneration (first 200 words only).
  const hdrText = "Buckle up and grab a snack.\nAuthor's note: please leave a review and follow for more.\nRain began to fall.\n"
  assert.deepEqual(core.proseDegenerationFindings(hdrText), [], "author-meta-header must not hard-block")
  const hdrNet = core.proseNetFindings(hdrText)
  assert.equal(hdrNet.filter((x) => x.includes("author-meta-header")).length, 2, JSON.stringify(hdrNet))
  const latePad = "Rain fell on the old brick alley while he pulled his coat tight and crossed the stone bridge toward the grain store. ".repeat(30)
  assert.equal(
    core.proseNetFindings(`${latePad}\nPlease leave a review and vote for more chapters.\n`).filter((x) => x.includes("author-meta-header")).length,
    0,
    "author-meta-header must only scan the opening 200 words"
  )
})

test("proseBlankLineFindings flags >=2 consecutive blank lines softly while single blank lines stay silent", () => {
  // 1) >=2 consecutive blank lines between prose paragraphs triggers soft [blank-lines] finding (non-blocking).
  const multiBlank = "# Chapter 1 Test\n\nHe opened the door and walked into the yard.\n\n\nAt the corner the stove was still lit.\n"
  assert.deepEqual(core.proseDegenerationFindings(multiBlank), [], "blank lines must never hard-block")
  const multiNet = core.proseNetFindings(multiBlank)
  assert.equal(multiNet.filter((x) => x.includes("[blank-lines]")).length, 1, JSON.stringify(multiNet))
  assert.match(multiNet[0], /^Line 4: consecutive blank lines \[blank-lines\]/)

  // 2) Single blank lines between prose paragraphs are normal English formatting and stay silent.
  const scatteredBlanks = [
    "# Chapter 2 Reconciliation",
    "",
    "First paragraph ends and closes the ledger.",
    "",
    "Second paragraph looks up toward the door.",
    "",
    "Third paragraph rain hits the window.",
    "",
    "Fourth paragraph he closes the chest and leaves.",
  ].join("\n") + "\n"
  assert.deepEqual(core.proseNetFindings(scatteredBlanks), [], "single blank lines between prose paragraphs must stay silent")

  // 3) Clean tight paragraphs + legal single blank lines adjacent to headings / section markers / POV headers / dividers stay silent.
  const cleanLayout = [
    "",
    "# Chapter 3 Closing the Net",
    "",
    "First paragraph enters directly.",
    "Second paragraph continues the dialogue.",
    "",
    "### Chapter 2",
    "",
    "Third paragraph opens a new section.",
    "",
    "### POV: Lena",
    "",
    "Fourth paragraph switches point of view.",
    "",
    "---",
    "",
    "Fifth paragraph lands the ending safely.",
    "",
    "",
  ].join("\n")
  assert.deepEqual(core.proseNetFindings(cleanLayout), [], "legal structural blank lines and trailing edge blanks must stay silent")

  // 4) proseAfterWrite delivers soft reminder while hasHardProseFindings remains false.
  const root = mkTmp("hook-core-blanks-")
  try {
    const book = path.join(root, "short-blank")
    write(path.join(book, "setting.md"), "# Setting\n")
    write(path.join(book, "section-outline.md"), "# Outline\n")
    const body = path.join(book, "draft.md")
    const padded = Array.from({ length: 12 }, (_, i) => `Paragraph ${i + 1} carries the ledger out under the eaves while the cold wind pulls at his coat.`).join("\n") + "\n\n\nOutside the cart is ready and he steps up without looking back.\n"
    write(body, padded)
    assert.equal(core.hasHardProseFindings(root, body), false, "blank lines must not trigger hasHardProseFindings")
    const notice = core.proseAfterWrite(root, body)
    assert.match(notice, /Short-form style review reminder \(non-blocking/)
    assert.match(notice, /\[blank-lines\]/)
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})

test("long/short boundary: ### Chapter markers blanks, genre-and-outline.md dual-track, and long book without tracking in detectStoryGaps", () => {
  // 1) Multiple ### Chapter N markers with surrounding blank lines must stay silent.
  const multiChapterShort = [
    "Opening line enters the conflict.",
    "",
    "### Chapter 1",
    "",
    "First section paragraph advances.",
    "",
    "### Chapter 2",
    "",
    "Second section continues.",
    "",
    "### Chapter 3",
    "",
    "Third section lands the ending.",
  ].join("\n")
  assert.deepEqual(core.proseBlankLineFindings(multiChapterShort), [])

  // 2) Short book using genre-and-outline.md (dual-track naming) must be recognized by isProsePath & proseBlockReason.
  const root = mkTmp("hook-core-long-short-")
  try {
    const altShort = path.join(root, "alt-short")
    write(path.join(altShort, "genre-and-outline.md"), "## Short Story Core Framework\n- Genre: second-chance romance\n")
    const altBody = path.join(altShort, "draft.md")
    assert.equal(core.isProsePath(altBody), true)
    assert.match(core.proseBlockReason(root, altBody) || "", /missing section-outline\.md/)

    // 3) Long book with manuscript/ and outline/ but missing tracking/ must NOT report missing section-outline.md.
    const longBook = path.join(root, "long-no-tracking")
    write(path.join(longBook, "manuscript/chapter-001-opening.md"), "Prose content.\n")
    fs.mkdirSync(path.join(longBook, "outline"), { recursive: true })

    // 4) Recall guard: long book with tracking/foreshadowing.md (abnormal foreshadowing) BEFORE manuscript/ exists must still report it.
    const trackingOnlyBook = path.join(root, "long-tracking-only")
    write(
      path.join(trackingOnlyBook, "tracking/foreshadowing.md"),
      "| ID | Content | Planted | Planned payoff | Status |\n|---|---|---|---|---|\n| F01 | Old seal | Ch 1 | Ch 5 | expired |\n"
    )
    const gapsOut = core.detectStoryGaps(root)
    assert.ok(!gapsOut.includes("long-no-tracking: draft exists but section-outline.md is missing"), gapsOut)
    assert.ok(gapsOut.includes("long-tracking-only: foreshadowing.md has expired or abnormal entries"), gapsOut)
    assert.ok(!gapsOut.includes("long-tracking-only: manuscript/ exists but outline/ is missing"), gapsOut)

    // 5) Historical recall & parity guards: 8-line/60-word trailer window.
    const tail6Lines = [
      ...Array.from({ length: 16 }, (_, i) => `Scene ${i + 1} advanced the ledger audit and the room clash while both sides checked every contract clause.`),
      "Everything was about to change.",
      "“See you tomorrow.” She turned.",
      "He said nothing.",
      "The door closed softly.",
      "The hallway light went out.",
      "Rain fell.",
    ].join("\n")
    assert.ok(
      core.toxicPhraseFindings(tail6Lines).some((l) => l.includes("trailer-summary")),
      "hook 8-line/60-word trailer window must catch trailer-summary 6 short lines from end"
    )
    const simpleSpoiler = "He knew exactly how to fix the gray mist crystal, and he could say when it would be ready."
    assert.equal(
      core.toxicPhraseFindings(simpleSpoiler).filter((l) => l.includes("trailer-ending")).length,
      0,
      "plain uses of knew must not trigger trailer-ending"
    )
  } finally {
    fs.rmSync(root, { recursive: true, force: true })
  }
})
