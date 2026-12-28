---
name: story-short-write
version: 2.0.0
description: "Short fiction writing for English-market readers. Takes a commercial short story from premise and genre pack to final draft and payoff cleanup across Amazon Kindle Short Reads, Wattpad, Ream, Substack, Royal Road, magazines and anthologies. Trigger with /story-short-write, or ask for \"write a short story\" or \"draft a short story\"."
metadata: {"openclaw":{"source":"https://github.com/zenstory-ai/oh-story"}}
---
# story-short-write: Short Fiction Writing

## 1. Read Rules (load by phase, read before writing)

Complete Phases 1–4 in one session. By default read this file plus genre-pack slices (`node {skill root}/scripts/slice-genre-pack.js --stage plan|write`: `plan` returns sections 1–3, `write` returns sections 4–5).

12 short packs (`references/genre-styles/`): `meet-cute-romance`, `second-chance-romance`, `revenge-comeuppance`, `thriller-short`, `mystery-short`, `horror-short`, `fantasy-short`, `sci-fi-short`, `family-drama`, `literary-short`, `feel-good`, `general-short`.

**Load by phase and trigger** (do not preload before the phase or trigger):
- **Phase 1–2 (premise, pack choice, writing `setting.md` and `section-outline.md`)** → [references/short-plan.md](references/short-plan.md)
- **Phase 4 (post-draft checks, short-form deslop, script verification, delivery)** → [references/short-delivery.md](references/short-delivery.md)
- Reference books in `benchmarks/` or `deconstructions/` → [references/benchmark-recall.md](references/benchmark-recall.md); author habits → [references/author-memory.md](references/author-memory.md) (stop after); delegating to a subagent → [references/agent-calls.md](references/agent-calls.md).

> Host dispatch: Claude `.claude/agents` (`subagent_type`), OpenCode `.opencode/agents` (`subagent`), Codex `.codex/agents` TOML (`agent_type`), Antigravity `.agents/agents` (`invoke_subagent`), ZCode plugin-registered roles (`Agent`); on OpenClaw/Reasonix or when the role is missing, just write it yourself and say “I’ll write this one myself.” `.story-deployed` with `agents_version` ≠ `agents_version: 51` still allows dispatch; only suggest rerunning `/story-setup` (>51 first update the repo). With author memory, query before writing: `node {skill root}/scripts/author_memory_commit.js query --workspace {workspace} --book-root {short-story dir} --kind prose_style --kind story_design [--genre {genre}] [--workflow short]` (deslop: only `prose_style`); treat `lines` as preferences and quote anything not captured back to the author verbatim.

Priority: this request > `setting.md` “Style agreement” and “Author's fixed decisions” > author memory > benchmark source excerpts > genre pack > this file's defaults.

---

## 2. Short Fiction Craft and Platform Table

**Core rule: protect opening sting and lively, sharp, natural voice; don't flatten conflict to seem literary or restrained. Open within the first one or two paragraphs on conflict/hook and pace by selling point and fixed ending**: (1) **comeuppance** (let pressure build until payback can fire); (2) **whimsical / sweet** (high-density banter or sugar, no forced villain); (3) **bittersweet / loss / second chance** (establish sacrifice and late realization, deliver through collapse or evidence reversal); (4) **mystery with open space** (plant fair clues, let the answer resonate after the reveal). No front-loaded backstory, circular rehashing, or unearned whitewashing. **Avoid misogynist tropes and cheap female rivalry**: no condescending pet names, hair-pulling, or begging for love; genuine abuse or infidelity does not earn a tidy HE; state monogamy, male-lead swap, or no-romance in section 1.

1. **POV and tense**: default first person “I” (fantasy or when specified, third person). Write emotion directly, let banter be natural, rarely narrate spoilers. **Never half-way tag a first-person story into a villain POV**: villain collapse must be witnessed by the protagonist or arrive through an in-story channel; don't skip the climax. Side stories are separate.
2. **Short breathing room, few receipts**: put action and dialogue on their own lines, let needle lines stand alone; **cut climaxes into short sentences, but keep scene-setting, itemized calculations and cross-examination in full paragraphs of roughly 40–65 words, not choppy fragments** (use single `\n`, no Markdown). Outside business or legal plots, keep only key evidence and 1–2 chips; spend the first 30% on real grievance and natural `?`/`...` — don't open like a cold evidence machine.
3. **Dialogue and punctuation**: high-conflict comeuppance runs on direct confrontation; put core exchanges in quotation marks rather than summary; for whimsical or mystery stories, interior banter or deduction is fine. Keep dialogue short and brisk, line by line; never monologue exposition (break it into quick Q&A). Narration mostly periods; avoid exclamation marks and narrative em dashes.
4. **Open in medias res (optional `Opening hook`, ~150–300 words)**: there is no separate lead section; open directly on event, dialogue, or stakes with no scenic warm-up. **Never restate the hook or replay an already-staged action after a section break**; continue directly with one of four moves: (1) act on the hook's last line, (2) break tension with dry banter, (3) raise the stakes, (4) probe the hidden advantage on the spot. Section 1 carries concrete everyday detail and real injustice; if `setting.md` records an `Opening hook`, section 1 must deliver it.
5. **Paywall point (serial platforms only)**: only for serial platforms (Ream, Substack, paid serials): declare `Paywall point: Section N` in `setting.md` and mark it at the end of that section in `section-outline.md`; place it around section 3–4 (roughly 35–45% through). If absent, skip paywall checks. Free sections (1–3) each focus on **one scene**, keep them lean. Five paywall shapes: **countdown door closing / smile then dagger / open door on blood + evidence switch / trump-card detonation / stop mid-showdown**; deliver right after the paywall. **Iron rule: don't spend all cards in the free part, don't repeat core evidence, keep the heavy reversal for the middle-to-late; check seasons and era details across sections**; leave a hook on every non-final section.
6. **Reveal big set-pieces beat by beat**: build setup, paywall and climax scenes as **hint/anomaly → misread or first reaction → pressure/obstacle → reveal and second reaction**, not two lines straight to the result; transitional scenes can move quick.
7. **Close on concrete action, bookend, and three endings to avoid**: antagonist pays a real price and we see the concrete aftermath (not a report of it); echo the opening's object or line; social dramas may end with restrained warmth, mysteries may leave space; **end on a concrete action or a silent image**. **Three bans**: (1) convenient coincidences wiping out everyone, (2) summarizing the ending in a news item or verdict, (3) empty inspirational uplift.
   - ❌ “Later I heard he went to prison, and I would shine.” → ✅ “He knelt on the wet porch holding the mended lamp. I let the ring drop through the storm drain, stepped around him into the car: ‘A broken lamp can't light my road.’”

| Platform | Tone | Format, markers and quotes | Words | Opening and paywall |
|---|---|---|---|---|
| Amazon Kindle Short Reads | Commercial genre, clean hook, satisfying payoff | Short paragraphs, dialogue lines; `### 1.`; “…” | 1,500–5,000 | Open in conflict; no paywall |
| Wattpad | Fast, voice-driven, trope-forward | Short paragraphs, frequent beats; `### 1.` or `### Chapter 1`; “…” | 5,000–12,000 | Hook in first two paragraphs; no paywall |
| Ream | Serial romance or niche, subscriber-first | `### 1.`; optional paywall | 5,000–12,000 | End-of-section hook; optional `Paywall point` |
| Substack | Newsletter episodic or literary | `### 1.`; optional paywall | 5,000–12,000 | Tease the next installment; optional `Paywall point` |
| Royal Road | Web-serial pacing, progression or speculative | `### 1.` or `### Chapter 1`; “…” | 5,000–12,000 | Immediate stakes; no paywall |
| Magazine / anthology | Literary, crime, speculative | `### 1.` or `### Section 1`; “…” | 1,500–7,500 | Concept-forward, polished; no paywall |

Section markers sit on their own line with no inline title; platform undecided → write `Undecided`; default `### 1.`, “…” and 5,000–9,000 words (6–8 sections, 600–1,200 words each).

---

## 3. Phase Execution

- **Phase 1–2 (selling point and light planning)**: read [references/short-plan.md](references/short-plan.md); choose a genre pack, write `setting.md` and `section-outline.md`, pass the Phase 2 contract check; after confirmation **continue to Phase 3 in the same session**.
- **Phase 3 (score the voice by slices, continuous drafting)**:
  - **Imported books**: read “How the written part reads”, continue from section N+1, don't rewrite written sections.
  1. **Lock parameters**: author word range first (single number → 95%–105% of it; otherwise take `setting.md` and outline section count). Before writing run `check-delivery-contract.js --json --check-contract --min-words {MIN} --max-words {MAX} --sections {N} {short-story dir}` (exit 2 → adjust parameters).
  2. **Calibrate voice**: before each batch run `slice-genre-pack.js --stage write --project {short-story dir}` and read sections **4–5**. If a same-genre source was recalled, add `--no-examples` to avoid duplicates. Missing or invalid genre → re-choose before writing.
  3. **Write 2–3 sections per batch into `draft.md`** (on continuation reread the opening hook and the last 400 words; **after the first 2 sections, at the paywall point, and after every batch run `check-delivery-contract.js --counts --json` and `recall_short_benchmark.js --stage state-check`**, watching average sentence length ≤ 18 words, cumulative paywall share ≤ target × 0.44, and name/money/time consistency): if an opening hook exists, continue straight into section 1 (never restate it) → section 2 through the paywall with escalating pressure → deliver right after paywall → close with comeuppance or bookend.
  4. **Red lines**: narration, dialogue and interiority must never say `Chapter X`, `last chapter`, `this chapter`, `earlier`, `later`, `foreshadowing`, `outline`, or `reader` (allowed only in titles and section markers); under target → expand scenes and dialogue; over → compress repeated explanation.
  5. **Word counts**: whole story, per-section and opening-hook counts come from `check-delivery-contract.js --counts [--json] {short-story dir}`.
- **Phase 4 (quick check, short-form deslop, delivery)**: after the draft is finished read [references/short-delivery.md](references/short-delivery.md) to complete the self-check, deslop and script verification.

## Handoffs

Deconstruct → `/story-short-analyze`; deep deslop → `/story-deslop`; review → `/story-review`; scan market → `/story-short-scan`; publish → `/story-publish`; over 20,000 words → `/story-long-write`.
