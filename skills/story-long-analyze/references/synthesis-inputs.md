# Stage 3–5: Inputs and Fact Fidelity

Read this file at Stage 3, 4, and 5.

## Inputs

Use read-only `digest` to pull cross-chapter observations and per-chapter fields on demand (Markdown output); never rescan the whole cache or source text:

```text
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" digest --root "{deconstruction dir}" --part observations [--chapters 1-60]
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" digest --root "{deconstruction dir}" --part chapters --chapters 1-60 --fields Three-axis pacing,Involved,State changes --points brief
```

- `observations`: per-chapter cross-chapter observations (plot threads, disclosure candidates, relationship changes, peaks/troughs, cross-batch state), the primary material for Stages 3–4.
- `chapters`: extract per-chapter fields (Summary, Key events, Cause and effect, Outcome, Involved, Information changes, State changes, Three-dimensional pacing, Chapter-end hook, Evidence); `--points brief` gives title/type/tone, `full` includes the plain description. Input aliases `Key action`, `Situation outcome` / `Three-dimensional pacing` / `Characters involved` map to the canonical fields.
- When context fills up, merge windows via `--chapters`; only read a single chapter summary in place when key evidence conflicts. Legacy projects without caches reuse existing material directly and mark weak evidence as unknown/to verify; Stages 3–5 never reread source text, and Stage 6 reads only 4–6 anchor excerpts by index lines.

## Evidence levels and stage marking

Mark inferences in lower-level files with three levels: `A explicit` (material states directly), `B strong inference` (multiple details jointly support), `C tentative` (insufficient evidence, to verify); author reports omit letters and translate per author-facing.

Mark completion after writing Stage 3–5 outputs (Stage 3 needs `plot/pacing.md` and `plot/emotion-modules.md`; Stage 4 needs at least 1 character profile and 1 setting; Stage 5 needs the main report; `--output` can be repeated to register main outputs, and the script also checks output format and reports `contract_warnings`):

```text
node "{story-long-analyze skill root}/scripts/manage_analysis_run.js" mark-stage --root "{deconstruction dir}" --stage stage3 --output "plot/pacing.md" --output "plot/emotion-modules.md"
```

## Fact fidelity

Do not fill in information the material did not give: power levels, numbers, distances, faction counts, quote attribution, and appearance chapters must trace back to batch evidence or legacy output; if not found write "not stated in the source / not provided in legacy material" or delete it. Never cross-assign attributed traits, levels, dialogue, or statistics between neighboring entities; spot-check against evidence after writing.
