# How to organize a story bible: character, timeline and character-knowledge templates

A long-form story bible keeps stable facts and state that changes with the plot separate. Character cards hold identity, bottom lines and long-term goals; current status records only the latest location, resources, relationships, known information and open threads; the timeline records events in objective order, while what characters know and what readers know are recorded separately. When plot changes, edit only the matching place so files do not contradict one another.

## A story bible that is enough

| Module | What it stores | When to change it |
|---|---|---|
| Character card | Identity, history, ability limits, long-term goal | When the setting is formally changed |
| Current status | Location, resources, relationships, known information, open threads | Whenever an effective change happens |
| Relationship map | Both sides' promises, debts, public and private positions | When relationship actions land |
| Author truth timeline | Order and dates of objective events | When a new fact is confirmed |
| Reader-known | What the prose has already revealed | After a chapter is written |
| World rules | Conditions, exceptions, costs | When a rule is established or revised |

Each fact is fixed in exactly one place; other files either reference it or record only the latest result.

## Copyable character status template

```md
Through chapter:
Location:
Current goal:
Physical/mental state:
Abilities & resources:
Key relationships: (for each important person: promises, debts and boundaries)
Known information / misbeliefs / secrets kept:
Open threads:
Source of this change: (which chapter and scene in the prose)
```

Create status pages only for characters who will appear again; one-off passersby stay in chapter records so the bible does not bloat. When revising an old chapter, recompute affected statuses forward from the changed chapter.

## Original worked example: the old water-station manager

```md
Through chapter: 12
Location: Old water-station duty room, preparing to close the north line valve
Current goal: Prove the contamination came from the return pipe before the inspection crew arrives
Physical/mental state: Tired, two hours of sleep; right hand bandaged
Abilities & resources: Duty keys, pressure logs from the last three days; no sampling authorization
Key relationships: Owes the resident representative a public explanation; verbal secrecy agreement with the station chief is broken
Known information / misbeliefs / secrets kept: Knows night pressure on the north line was abnormal; wrongly believes the inspection crew received the complete records
Open threads: Who deleted the early-morning data; why the keys were copied once
Source of this change: Chapter 12, duty-room scene
```

This card leaves out childhood and appearance and keeps only facts that would constrain the protagonist's actions next chapter.

## Update one change without wiping other facts

Continue the example. In chapter 13 prose, the resident representative holds out a hand for the keys in the duty room. The protagonist hands them over, keeps the pressure logs in front of herself, says the public explanation is still owed and that she will keep checking records. This handover changes only who holds the keys:

| State | Chapter 12 | Chapter 13 |
|---|---|---|
| Keys | Held by protagonist | Handed to resident representative, noting the handover scene |
| Location and permission | At the station, no sampling authorization | Still at the station, permission unchanged |
| Relationships and open threads | Secrecy agreement broken, key copying unresolved | Both remain; handing over keys does not mean reconciliation |
| Known information and misbeliefs | Still wrongly believes the crew has complete records | Not corrected this chapter; stays as is |

Update only the keys row; carry every other item unchanged into chapter 13. Likewise, the representative receiving the keys does not mean residents know the full investigation; record only the handover that happened, who was present and what was actually said. Plans intended for later live in the outline, not in status.

## Grading conflicts when you find them

Look for explicit facts in the prose first, then check rule conditions, chronological order, causality and cost. Fix conflicts that directly contradict or harm the main line first, then hidden causal breaks, then minor appearance differences; overdue setups are only a reminder. For each issue, state the premise, triggering event and conflict point. The story bible only lays out facts; the author decides where the plot goes.

## Using this repository's skills

The above is manual maintenance. With Oh Story long-form writing, [story-long-write](../skills/story-long-write/SKILL.md) maintains this state: after each chapter, the agent commits only that chapter's changes, and scripts update the master tracking state and regenerate character status, foreshadowing, author-truth and reader-known files under the book's `tracking/` directory. A core character status card over 16 KiB gets a trim reminder with a 64 KiB hard cap; when assembling writing material before continuing, `build_writer_prompt.js` pins "new this chapter" character cards at the top and marks the last active chapter of characters returning after an absence. Do not hand-edit generated files; if you have, the default check outputs non-blocking `drift_warnings` suggesting either absorbing the change into the master state or rebuilding the file (only `--strict` fails and refuses). For how the four layers divide work, see [AI long-novel character consistency](ai-long-novel-character-consistency.md).

If the manuscript was not written in Oh Story, import it first with `/story-import`; it reorganizes existing chapters into a project with settings, outlines and tracking. If already in an Oh Story project and you want to check the bible against the prose, say in Claude Code (in Codex, use `$`):

> Use /story-long-write to check the story bible against the written prose, separated into stable settings, full status through chapter 12, objective events and each party's knowledge. Cite the prose for every change, update only what changed and keep other still-valid facts. Do not write prose this round.

Checking tools confirm that tracking files match the master state, but they cannot decide whether the novel itself omitted or misremembered something; the author still needs to read it once.

## Related

- Site article (with more examples and related guides): https://zenstory.ai/oh-story/story-bible-template
- [Tracking state update guide](../skills/story-long-write/references/tracking-protocol.md)
- [Checking status forward from the changed point after revisions](../skills/story-long-write/references/flow-revision.md)
- [Writing settled changes into coherent scenes](../skills/story-long-write/references/flow-drafting.md)
- Repository: https://github.com/zenstory-ai/oh-story
