# Short-Story Source Genre Detection Guide

> Identify the genre from the source's reader promise, conflict vehicle, and payoff/closure, aligned one-to-one with the 12 English-market short-story genre packs.

## How to use

First assign one primary genre from whole-text evidence, adding a secondary genre or element tags when needed. A genre is never determined by period setting or a single beat alone.

`_meta.json.genre_detected` takes only one of the 12 pack slugs in the table (or `unknown` / `unclassified` when evidence is thin); secondary elements are recorded as separate tags. Pack slugs are also the names used for writing-side benchmark selection: `/story-short-write` reads the chosen pack reference by slug.

Every genre judgment must answer:

1. What core emotion or payoff does the source consistently deliver?
2. Which locatable events carry that promise?
3. What does the ending actually settle or deliver?
4. If genres are mixed, which one owns the main climax, and which only supplies a device or shell?

## Genre routing

The current session decides from the whole text, based on main conflict, reader promise, and ending delivery; keywords only suggest candidates. The writing side selects its own genre pack independently from this analysis.

| Slug / pack | Common keywords | Identifying traits | Core reader promise | Easily confused with |
|---|---|---|---|---|
| `meet-cute-romance` — Meet-Cute Romance | meet-cute, forced proximity, fake dating, workplace romance, one bed, holiday romance | An accidental or forced first meeting sparks dating tension; banter, misunderstanding, and escalating vulnerability lead to an emotional confession | The thrill of chemistry and a satisfying romantic payoff | `second-chance-romance` when the pair has shared history; `literary-short` when romance is only a device |
| `second-chance-romance` — Second-Chance Romance | exes, reunion, divorce papers, small town, groveling, second chance | A formerly broken relationship reopens; past wounds, a concrete change, and mutual accountability earn a credible reconciliation (or a dignified refusal) | Redemption after regret; the longing to heal what broke | `meet-cute-romance` when the past is only a light setup; `family-drama` when children or in-laws own the conflict |
| `revenge-comeuppance` — Revenge & Comeuppance | payback, exposed, public humiliation, toxic family, cheating spouse, lawsuit, accounting | Calm collection of proof under pressure, then a public reversal where the abuser's own tactics or words are turned against them with concrete cost | Vindication; watching unfair treatment receive a clean, proportionate reckoning | `thriller-short` when revenge involves danger/crime; `family-drama` when reconciliation outweighs payback |
| `thriller-short` — Thriller Short | stalker, missing person, deadline, safe house, escape, betrayal, countdown | Accelerating danger and a ticking clock; the protagonist must act under threat with limited information and a final survival turn | Relentless tension and a hard-won escape or reversal | `mystery-short` when the question is "whodunit"; `horror-short` when the threat is supernatural |
| `mystery-short` — Mystery Short | detective, alibi, clue, suspect, locked room, witness, confession | Fairly planted clues, misdirection, and a logical turn that reinterprets old facts without contradicting them | The satisfying click of a fair solution | `thriller-short` when suspense beats deduction; `horror-short` when no man-made explanation holds |
| `horror-short` — Horror Short | haunted, curse, ritual, forbidden rule, doppelgänger, basement, wrong house | An uncanny rule or intrusion builds dread; transgression triggers consequence, and the ending often leaves an unsettling residue | Controlled fear and a lingering chill | `mystery-short` when the ending resolves with a natural culprit; `fantasy-short` when wonder outweighs dread |
| `fantasy-short` — Fantasy Short | magic, fae bargain, quest, sword, wizards, portal, prophecy | A concrete magical rule or bargain drives choices; wonder and cost balance, with a clever magical solution or bittersweet turn | Wonder plus a clear magical consequence | `sci-fi-short` when the mechanism is technological rather than numinous |
| `sci-fi-short` — Sci-Fi Short | AI, colony, time loop, android, first contact, simulation, gene edit | One changed premise (technology, physics, or society) generates a logical dilemma and consequence explored through a personal stake | A fresh "what if" and intellectual-emotional payoff | `fantasy-short` when magic is unexplained and mythic; `thriller-short` when tech is only a prop |
| `family-drama` — Family Drama | siblings, inheritance, caregiver, estrangement, family business, secret child, reunion | Kin obligation, money, legacy, or old grievance forces a reckoning; choices carry real relational cost and a family-level resolution | Painful recognition and earned healing, boundary, or consequence | `revenge-comeuppance` when public retribution is the point; `literary-short` when formal ambiguity carries the meaning |
| `literary-short` — Literary Short | quiet, memory, loss, coming of age, immigration, art, interiority | Character and image carry the story; a subtle turn reveals a truth about a life or relationship, often with restrained closure | Emotional recognition and resonance rather than a mechanical twist | `general-short` when a genre plot clearly owns the climax; `family-drama` when a family conflict structures the whole |
| `feel-good` — Feel-Good & Uplifting | small town, rescue, kindness, found family, second chance, cozy, happy ending | A humble goal or wounded character is met with warmth, community, and small concrete wins that build toward an earned happy or hopeful close | Comfort, warmth, and lifted spirits | `meet-cute-romance` when romance is primary; `general-short` when the ending is neutral or bleak |
| `general-short` — General Short Story (fallback) | any | No single pack dominates; a clear short-story arc still delivers a complete turn | A satisfying short-fiction experience without a narrower promise | Use only when none of the above owns the main promise |

`unknown` / `unclassified` are accepted only when the evidence is too thin to choose a pack; record the missing evidence and element tags instead of guessing.

## Mixed-genre judgment

Separate primary and secondary by evidence priority:

1. **Main-line ownership**: if this genre is removed, does the core conflict and causal chain still hold?
2. **Climax ownership**: which contradiction does the final reckoning settle?
3. **Emotion ownership**: what does the reader finally consume — vindication, regret, sweetness, high-concept contrast, comfort, wonder, or dread?
4. **Device vs. purpose**: is the system/rebirth/mystery/fantasy the core selling point, or a tool serving another main line?

When evidence is thin, assign `general-short` (or `unknown`/`unclassified`) plus element tags and note the uncertainty.

## Report format

```markdown
Primary genre: {one of the 12 slugs, or unknown/unclassified}
Secondary genre / element tags: {optional, e.g. fake-dating / locked-room / dark academia / immigrant family / fair-play clue}
Positioning evidence: {section / source line / beat}
Main-line ownership: {which conflict owns the climax and reckoning}
Matches common pattern: {observed functions; do not grade pass/fail}
Deviation or variation: {how the source changes the common pattern}
Uncertain: {insufficient evidence / to re-verify}
```
