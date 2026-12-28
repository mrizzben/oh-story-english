#!/usr/bin/env python3
"""Public CLI regression: genre-pack slicing, volume-outline closure, prompt assembly, and recall downgrade."""
import json
import os
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import (
    LONG_WRITE_SCRIPTS as SCRIPTS,
)
from _test_helpers import (
    NODE,
    default_context_md,
    make_memory_pref,
    make_memory_remember,
    read_text,
    write_json,
    write_text,
)


def run_node(script, *args, cwd=None, env=None):
    merged = {**os.environ, **env} if env is not None else None
    return subprocess.run(
        [NODE, str(script), *map(str, args)],
        cwd=str(cwd) if cwd is not None else None,
        env=merged,
        capture_output=True,
        text=True,
        encoding='utf-8',
        check=False,
    )


def template_block(text, tag):
    # templateBlock is exported on the module; call it directly through node -e instead of CLI.
    code = (
        'const fs=require("fs");const m=require(process.argv[1]);'
        'process.stdout.write(m.templateBlock(fs.readFileSync(0,"utf8"),process.argv[2]));'
    )
    completed = subprocess.run(
        [NODE, '-e', code, str(SCRIPTS / 'build_architect_brief.js'), tag],
        cwd=str(SCRIPTS),
        input=text,
        capture_output=True,
        text=True,
        encoding='utf-8',
        check=False,
    )
    if completed.returncode != 0:
        raise RuntimeError(completed.stderr or completed.stdout)
    return completed.stdout


class PipelineTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='writer-pipeline-')
        self.addCleanup(self.tmp.cleanup)
        self.book = Path(self.tmp.name) / 'novels' / 'Lantern Harbor'
        self.put('settings/genre-positioning.md', self.profile_text())
        self.put('outline/chapter-001.md', self.outline_text())
        self.put('outline/volume-001.md', self.volume_text())
        self.put('tracking/context.md', default_context_md())

    def put(self, name, body):
        return write_text(self.book / name, body)

    def call(self, script, *args, env=None):
        return run_node(SCRIPTS / script, *args, cwd=self.tmp.name, env=env)

    def view(self, *args):
        return self.call('outline_view.js', *args, self.book / 'outline' / 'volume-001.md')

    def build(self, chapter=1, *extra):
        return self.call('build_writer_prompt.js', '--project', self.book, '--chapter', chapter, *extra)

    def brief(self, task, *extra):
        res = self.call('build_architect_brief.js', '--project', self.book, '--task', task, *extra)
        self.assertEqual(res.returncode, 0, res.stderr)
        info = json.loads(res.stdout)
        return info, read_text(Path(info['brief']))

    def profile_text(self):
        return (
            '# Genre Positioning\n'
            '## Basic Information\n'
            '- Title: Lantern Harbor\n'
            '- Genre: Epic Fantasy\n'
            '- Genre pack: epic-fantasy\n'
            '- Secondary genre pack:\n'
            '- Paragraph rhythm: standard\n'
            '- Target platform: Royal Road\n\n'
            '## Benchmark Register\n'
            '- Primary benchmark: none\n\n'
            '## Author Decisions\n'
            '- Keep the sibling alive.\n'
        )

    def volume_text(self, unit='L1-01'):
        return f'''# Lantern Harbor — Volume Outline
## Volume Rules
Do not open the second seal.
### Arc 1: The Sealed Letter <!-- {unit} -->
> Scope: arc-level {unit}
- Chapter range: Chapters 1-3
- What readers want from this arc: dread then resolve
- How this arc is structured: Chapter 1 receives, Chapter 2 doubts, Chapter 3 hides
### Arc 2: The Other Road <!-- L1-010 -->
> Scope: arc-level L1-010
This card must not leak into arc 1.
'''

    def outline_text(self):
        return (
            '## Chapter Outline (Chapter 1)\n'
            '### Chapter 1: The Lantern Letter\n'
            '- Core event: Mara receives a sealed letter\n'
            '- Word target: 2200 words\n'
            '- Story arc: L1-01\n'
            '- Target emotion: unease then resolve\n'
            '- Protagonist goal / key choice: keep the letter and lie to the clerk\n'
            '- Opening hook: a sealed letter under the door\n'
            '- Payoff: she hides it before the knock\n'
        )

    def test_builder_native_path_and_recall_downgrade(self):
        out = self.book / 'prompt.txt'
        result = self.build(1, '--out', out)
        self.assertEqual(result.returncode, 0, result.stderr)
        prompt = out.read_text(encoding='utf-8')
        self.assertIn(str((self.book / 'manuscript/chapter-001.md').resolve()), prompt)
        self.assertIn('Chapter 1 receives', prompt)
        self.assertNotIn('must not leak', prompt)
        self.assertIn('Recall downgrade: valid', result.stdout)
        self.assertNotIn('Above is the prompt body', prompt)

    def test_builder_missing_outline_and_title_errors(self):
        (self.book / 'outline' / 'chapter-001.md').unlink()
        result = self.build()
        self.assertEqual(result.returncode, 2)
        self.assertIn('no chapter 1 outline', result.stderr)
        self.put('outline/chapter-001.md', '### Chapter 1: No fields\n- Core event: only event\n')
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Target emotion', result.stdout)

    def test_builder_requires_seven_continuity_sections(self):
        self.put('tracking/context.md', default_context_md().replace('## Continuity Risks\nNone', ''))
        result = self.build()
        self.assertEqual(result.returncode, 2)
        self.assertIn('Continuity Risks', result.stderr)

    def test_builder_previous_chapter_heading_and_tail(self):
        self.put('manuscript/chapter-001.md', '# Chapter 1: The Lantern Letter\n\n' + ('word ' * 400) + '\n')
        self.put('outline/chapter-002.md', '### Chapter 2: The Knocking\n- Story arc: L1-01\n- Target emotion: fear\n- Protagonist goal / key choice: hide the letter\n')
        result = self.build(2)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Heading line (copy verbatim', result.stdout)
        self.assertIn('# Chapter 2: The Knocking', result.stdout)
        self.assertIn('Previous chapter ending:', result.stdout)
        self.assertRegex(result.stdout, r'\d+ words')

        (self.book / 'manuscript' / 'chapter-001.md').unlink()
        missing = self.build(2)
        self.assertEqual(missing.returncode, 2)
        self.assertIn('--allow-gap', missing.stderr)
        gap = self.build(2, '--allow-gap')
        self.assertEqual(gap.returncode, 0, gap.stderr)
        self.assertIn('--allow-gap enabled', gap.stdout)

    def test_builder_genre_cards_and_warnings(self):
        self.put('settings/genre-positioning.md', self.profile_text().replace('- Secondary genre pack:\n', '- Secondary genre pack: horror\n'))
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Main genre pack: agent-references/genre-styles/epic-fantasy.md (confidence high)', result.stdout)
        self.assertIn('Secondary genre pack: agent-references/genre-styles/horror.md (confidence high)', result.stdout)
        self.assertIn('Genre prose techniques (epic-fantasy', result.stdout)

        self.put('settings/genre-positioning.md', self.profile_text().replace('- Genre pack: epic-fantasy', '- Genre pack: `epic-fantasy`').replace('- Secondary genre pack:\n', '- Secondary genre pack: missing-pack\n'))
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Main genre pack: agent-references/genre-styles/epic-fantasy.md', result.stdout)
        self.assertIn('Secondary genre pack is invalid', result.stdout)
        self.assertNotIn('Secondary genre pack: agent-references', result.stdout)

        self.put('settings/genre-positioning.md', self.profile_text().replace('- Genre pack: epic-fantasy', '- Genre pack: bogus-pack'))
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Warning: this chapter prompt has no genre pack', result.stderr)
        self.assertIn('not an existing long-form pack', result.stderr)
        self.assertIn('fill the single "Genre pack" official slug', result.stdout)

    def test_builder_author_decisions_cap_and_placeholders(self):
        self.put(
            'settings/genre-positioning.md',
            self.profile_text().replace(
                '- Keep the sibling alive.\n',
                '- Keep the sibling alive.\n- {placeholder to ignore}\n- Never cut the ledger subplot.\n',
            ),
        )
        result = self.build()
        self.assertIn('Author decisions: injected', result.stdout)
        self.assertIn('- Never cut the ledger subplot.', result.stdout)
        self.assertNotIn('{placeholder to ignore}', result.stdout)

        many = ''.join(f'- Red line {i}: ' + ('forbid ' * 12) + '\n' for i in range(40))
        base = self.profile_text().split('## Author Decisions')[0]
        self.put('settings/genre-positioning.md', base + '## Author Decisions\n' + many)
        long = self.build()
        self.assertIn('Truncated after 140 words', long.stdout)
        self.assertIn('Red line 0', long.stdout)
        self.assertNotIn('Red line 39', long.stdout)

    def test_builder_author_memory_query_and_missing_workspace(self):
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Author memory: no relevant active items', result.stdout)
        self.assertIn('Author preferences', result.stdout)

        workspace = self.book.parent.parent
        self.assertEqual(self.call('author_memory_commit.js', 'init', '--workspace', workspace).returncode, 0)
        pref = make_memory_pref(
            'Keep chapter endings on a short hook',
            quote='End every chapter on a short hook.',
            scope_level='global',
            source_ref='test',
            reason='author explicit request',
        )
        memory_input = write_json(Path(self.tmp.name) / 'memory.json', make_memory_remember('e1', pref))
        recorded = self.call('author_memory_commit.js', 'record', '--workspace', workspace, '--book-root', self.book, '--input', memory_input)
        self.assertEqual(recorded.returncode, 0, recorded.stdout + recorded.stderr)
        result = self.build()
        self.assertIn('Keep chapter endings on a short hook', result.stdout)
        self.assertIn('Author memory: injected 1 item(s)', result.stdout)


    def test_builder_workspace_detection_and_global_memory(self):
        workspace = self.book.parent.parent
        self.assertTrue((workspace / '.active-book').write_text('novels/Lantern Harbor\n', encoding='utf-8'))
        self.assertEqual(self.call('author_memory_commit.js', 'init', '--workspace', workspace, '--book-root', self.book).returncode, 0)
        pref = make_memory_pref('Use plain concrete verbs', quote='Use plain verbs.', source_ref='test', reason='author explicit request')
        memory_input = write_json(Path(self.tmp.name) / 'memory-global.json', make_memory_remember('g1', pref))
        recorded = self.call('author_memory_commit.js', 'record', '--workspace', workspace, '--book-root', self.book, '--input', memory_input)
        self.assertEqual(recorded.returncode, 0, recorded.stdout + recorded.stderr)
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Use plain concrete verbs', result.stdout)

    def test_builder_custom_style_and_prose_slices(self):
        self.put(
            'settings/style.md',
            '# Style\n## Original voice anchor slices\n### Excerpt 1 slice\n```text\nRain drummed on the tin roof while Mara counted every knock.\n```\n',
        )
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Style: read', result.stdout)
        self.assertIn('Rain drummed on the tin roof', result.stdout)

    def test_builder_timeline_entity_state_and_relationships(self):
        self.put(
            'settings/relationships.md',
            '# Character Relationships\n| Character A | Character B | Relationship type | Current state | Change nodes |\n'
            '|---|---|---|---|---|\n'
            '| Mara | Ethan | Allies | guarded | Chapter 1: Mara hides the letter |\n',
        )
        self.put('settings/characters/Mara.md', '# Mara\n- Identity: junior clerk\n- Personality contrast: quiet but exact\n- Speaking style: clipped\n')
        self.put('settings/world/background.md', '# Background\nA harbor town under curfew.\n')
        self.put(
            'outline/chapter-001.md',
            self.outline_text() + '- Cast and relationships: Mara, Ethan\n- Read `settings/world/background.md`\n',
        )
        state = {
            'last_committed_chapter': 0,
            'context': {
                'position': {'story_time': 'Dusk before the curfew bell'},
                'active_character_names': ['Mara'],
                'long_term_constraints': ['Never open the second seal early.'],
            },
            'characters': {'Mara': {'identity': 'junior clerk', 'state': 'uneasy'}},
            'timeline_events': [
                {'id': 'T1', 'story_time': 'Two days ago', 'reveal_status': 'revealed', 'reveal_chapter': 1, 'objective_fact': 'Mara found the letter.'},
                {'id': 'T2', 'story_time': 'Tonight', 'reveal_status': 'hidden', 'reader_knowledge': 'A knock is coming.'},
            ],
            'foreshadow': {
                'F001': {'status': 'planted', 'summary': 'The second seal is missing', 'planted_chapter': 1, 'planned_resolution_chapter': 2, 'importance': 'high'},
                'F002': {'status': 'paid_off', 'summary': 'Old debt settled', 'planted_chapter': 1, 'importance': 'low'},
            },
        }
        self.put('tracking/_tracking-state.json', json.dumps(state))
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Recent timeline anchors: injected 2', result.stdout)
        self.assertIn('Recent timeline anchors (relative time', result.stdout)
        self.assertIn('Character relationships in this chapter (settings/relationships.md)', result.stdout)
        self.assertIn('Mara ↔ Ethan (Allies)', result.stdout)
        self.assertIn('Foreshadowing related to or nearing payoff', result.stdout)
        self.assertIn('do not reveal early', result.stdout)
        self.assertIn('Character voice and settings relevant to this chapter', result.stdout)
        self.assertIn('settings/world/background.md', result.stdout)

    def test_builder_benchmark_guardrails_golden_chapter_and_isolation(self):
        bench = self.book / 'benchmarks' / 'Iron Ledger'
        write_text(
            bench / 'style.md',
            '# Style\n## Quantitative Style Metrics\n- Paragraphs & line breaks: mean 19 words per paragraph\n'
            '- Dialogue & POV: distinct voices\n- Emotion punctuation & spoken voice: clipped retorts\n'
            '- Chapter-title style baseline: short conflict titles\n'
            '## Standout Lines and Memorable Dialogue\n| Scene | Quote | Why it works | Adaptation |\n|---|---|---|---|\n'
            '| Climax reveal | "The seal is wrong." | closes the gap | swap the proof |\n'
            '## Avoid imitating\n- Do not stack numbers.\n'
            '## Original voice anchor slices\n### Excerpt 1 slice\n```text\nRain drummed on the canvas.\n```\n',
        )
        write_text(
            bench / 'breakdown-report.md',
            '# Breakdown\n## Avoid Imitating\n- Do not stack numbers.\n',
        )
        write_text(
            bench / 'chapters' / 'chapter-001-breakdown.md',
            '# Chapter 1\n**Opening hook**: a sealed letter arrives.\n**Payoff analysis**: a quiet reversal.\n'
            '**Reaction layer breakdown**:\n| Layer | Character | Reaction |\n|---|---|---|\n'
            '| First | clerk | shock |\n| Second | captain | anger |\n| Third | crowd | uproar |\n'
            '**Ending hook**: the lock turns.\n**Borrowable elements**: seal comparison.\n',
        )
        self.put(
            'settings/genre-positioning.md',
            self.profile_text().replace(
                '- Primary benchmark: none',
                '- Primary benchmark: Iron Ledger\n| Title | Genre | Usage strength | Purpose | Style borrowing |\n|---|---|---|---|---|\n'
                '| Iron Ledger | Epic Fantasy | primary | pacing and voice | same genre |\n'
                '| Secondary Ledger | Epic Fantasy | secondary | structure only | structure only |',
            ),
        )
        write_text(bench / 'style.md', read_text(bench / 'style.md'))
        secondary = self.book / 'benchmarks' / 'Secondary Ledger'
        write_text(secondary / 'style.md', '# Secondary\n## Standout Lines and Memorable Dialogue\n| Scene | Quote | Why it works | Adaptation |\n|---|---|---|---|\n| Private | "Secondary secret line." | secret | none |\n')
        result = self.build()
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Primary benchmark "Iron Ledger" pitfalls and craft notes', result.stdout)
        self.assertIn('golden three chapters reference', result.stdout)
        self.assertIn('Rain drummed on the canvas', result.stdout)
        self.assertNotIn('Secondary secret line', result.stdout)

        self.put(
            'settings/genre-positioning.md',
            self.profile_text().replace(
                '- Primary benchmark: none',
                '- Primary benchmark: Iron Ledger\n| Title | Genre | Usage strength | Purpose | Style borrowing |\n|---|---|---|---|---|\n'
                '| Iron Ledger | Epic Fantasy | primary | structure only | structure only |\n',
            ),
        )
        cross = self.build()
        self.assertEqual(cross.returncode, 0, cross.stderr)
        self.assertIn('Primary benchmark style isolation', cross.stdout)
        self.assertNotIn('Rain drummed on the canvas', cross.stdout)
        self.assertIn('style isolated', cross.stdout)

    def test_builder_title_clash_precheck_and_review_or_words(self):
        self.put('outline/chapter-002.md', '### Chapter 2: The Lantern Letter\n- Story arc: L1-01\n- Target emotion: fear\n- Protagonist goal / key choice: hide it\n')
        self.put('manuscript/chapter-001-the-lantern-letter.md', '# Chapter 1: The Lantern Letter\n\nA short chapter.\n')
        result = self.build(2)
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Title precheck: "The Lantern Letter" duplicates', result.stdout)

    def test_slice_long_genre_pack_cli(self):
        slicer = SCRIPTS / 'slice_long_genre_pack.js'
        listed = json.loads(run_node(slicer, '--list', '--json').stdout)
        self.assertEqual(len(listed['packs']), 15)
        self.assertIn('epic-fantasy', listed['packs'])
        self.assertIn('general-long', listed['packs'])

        plan = json.loads(run_node(slicer, '--stage', 'plan', '--genre', 'epic-fantasy', '--json').stdout)
        self.assertEqual(plan['pack'], 'epic-fantasy')
        self.assertTrue(plan['sliced'])
        self.assertEqual(plan['sections'], [1, 2, 3])
        for heading in ['1. Storyline Design', '2. Common Plot Patterns', '3. Character Design']:
            self.assertIn(heading, plan['text'])
        self.assertNotIn('4. Prose Techniques', plan['text'])
        self.assertLess(plan['char_count'], plan['full_char_count'])

        write_stage = json.loads(run_node(slicer, '--stage', 'write', '--genre', 'epic-fantasy', '--no-examples', '--json').stdout)
        self.assertEqual(write_stage['sections'], [4])
        self.assertIn('4. Prose Techniques', write_stage['text'])
        self.assertNotIn('5. Sample Excerpts', write_stage['text'])

        by_project = json.loads(run_node(slicer, '--stage', 'character', '--project', self.book, '--json').stdout)
        self.assertEqual(by_project['matched_by'], 'project')
        self.assertIn('3. Character Design', by_project['text'])

        missing = run_node(slicer, '--stage', 'plan', '--genre', 'nope')
        self.assertEqual(missing.returncode, 2)
        self.assertIn('Invalid genre pack', missing.stderr)

        self.put('settings/genre-positioning.md', self.profile_text().replace('- Genre pack: epic-fantasy', '- Genre pack: '))
        no_pack = run_node(slicer, '--stage', 'plan', '--project', self.book)
        self.assertEqual(no_pack.returncode, 2)
        self.assertIn('No valid long-form "Genre pack"', no_pack.stderr)

        nonstandard = Path(self.tmp.name) / 'custom.md'
        nonstandard.write_text('# Custom\n## Old Heading\nText\n', encoding='utf-8')
        bad = run_node(slicer, '--stage', 'write', '--file', nonstandard, '--no-examples')
        self.assertEqual(bad.returncode, 2)
        self.assertIn('Non-standard five-section genre pack', bad.stderr)

    def test_outline_view_slicing_and_closure(self):
        result = self.view('--unit', 'L1-01')
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertIn('Do not open the second seal', result.stdout)
        self.assertNotIn('must not leak', result.stdout)
        self.assertEqual(self.view('--check', '--strict').returncode, 0)

        broken = self.volume_text().replace('### Arc 1: The Sealed Letter <!-- L1-01 -->', '### Arc 1: The Sealed Letter').replace('> Scope: arc-level L1-01', '> Scope: nonsense')
        (self.book / 'outline' / 'volume-001.md').write_text(broken, encoding='utf-8')
        strict = self.view('--check', '--strict')
        self.assertEqual(strict.returncode, 1)

    def test_architect_world_volume_outline_briefs(self):
        (self.book / 'settings/genre-positioning.md').write_text(
            self.profile_text().replace(
                '- Primary benchmark: none',
                '- Primary benchmark: none\n## Genre Framework\n- Key turning points: Volume 1 midpoint seal reveal\n',
            ),
            encoding='utf-8',
        )
        info, text = self.brief('world')
        self.assertIn('flow-opening-plan.md (core setup method)', info['includes'])
        self.assertIn('Core Setup Method', text)
        self.assertIn('settings/genre-positioning.md', text)
        self.assertIn('### settings/characters/{Name}.md (protagonist)', text)
        self.assertIn('flow-opening-plan.md (setting and character templates)', info['includes'])
        self.assertIn('genre-styles/epic-fantasy.md (sections 1-3: Storyline / Plot / Character)', info['includes'])
        self.assertIn('SKILL.md (three tiers for new additions)', info['includes'])

        info, text = self.brief('volume', '--volume', '1')
        self.assertIn('flow-opening-plan.md (volume outlining method)', info['includes'])
        self.assertIn('Volume Outlining Method', text)
        self.assertIn('outline/volume-001.md', text)
        self.assertIn('outline/outline.md', text)
        self.assertIn('flow-opening-plan.md (outline and volume-outline templates)', info['includes'])

        info, text = self.brief('outline', '--chapters', '1-3')
        self.assertIn('flow-outline.md (outlining method, including first three chapters)', info['includes'])
        self.assertIn('Volume-outline slice: volume-001.md · Story arc L1-01', text)
        self.assertIn('outline/chapter-001.md', text)
        self.assertNotIn('must not leak', text)

        rules, rules_text = self.brief('outline', '--chapters', '1-3', '--rules-only')
        self.assertNotIn('Volume-outline slice:', rules_text)
        self.assertIn('flow-outline.md (chapter-outline and outlining-notes templates)', rules['includes'])

        err = self.call('build_architect_brief.js', '--project', self.book, '--task', 'outline', '--chapters', '1-12')
        self.assertEqual(err.returncode, 2)
        self.assertIn('at most 10 chapters', err.stderr)

    def test_architect_closure_errors_and_template_block(self):
        self.put('outline/volume-001.md', self.volume_text().replace('- Chapter range: Chapters 1-3', '- Chapter range: Chapters 1-1'))
        res = self.call('build_architect_brief.js', '--project', self.book, '--task', 'outline', '--chapters', '1-3')
        self.assertEqual(res.returncode, 2)
        self.assertIn('arcs only partially cover', res.stderr)
        self.assertIn('outline_view.js --check --strict', res.stderr)

        rendered = template_block('before\n```markdown template=demo\nBody line\n```\nafter', 'demo')
        self.assertEqual(rendered, 'Body line')
        with self.assertRaises(RuntimeError):
            template_block('```markdown template=other\nBody\n```', 'demo')

    def test_architect_tracking_continuity_digest(self):
        state = {
            'last_committed_chapter': 2,
            'context': {
                'position': {'volume': 'Volume 1', 'volume_start_chapter': 1, 'story_time': 'Dusk', 'scene': 'Harbor gate'},
                'long_term_constraints': ['Never open the second seal early.'],
                'continuity_risks': ['The key still hangs at the gate.'],
                'active_character_names': ['Mara'],
            },
            'characters': {'Mara': {'identity': 'clerk', 'location': 'harbor gate', 'state': 'watching'}},
            'foreshadow': {
                'F001': {'status': 'planted', 'summary': 'The second seal is missing', 'planted_chapter': 1, 'planned_resolution_chapter': 3, 'importance': 'high'},
                'F002': {'status': 'paid_off', 'summary': 'Old debt settled', 'planted_chapter': 1, 'importance': 'low'},
            },
        }
        self.put('tracking/_tracking-state.json', json.dumps(state))
        res = self.call('build_architect_brief.js', '--project', self.book, '--task', 'volume', '--volume', '2')
        self.assertEqual(res.returncode, 0, res.stderr)
        info = json.loads(res.stdout)
        text = read_text(Path(info['brief']))
        self.assertIn('Cross-volume continuity handoff (written through Chapter 2; for Volume 2)', text)
        self.assertIn('Cross-volume handoff hard checks (Volume 2)', text)
        self.assertIn('Current writing progress and stopping point', text)
        self.assertIn('Paid-off foreshadowing (never plant again): F002', text)
        self.assertIn('Long-term constraints and continuity risks', text)
        self.assertIn('Never open the second seal early.', text)
        self.assertIn('The key still hangs at the gate.', text)

    def test_recall_skip_when_no_benchmark(self):
        recall = SCRIPTS / 'recall_long_benchmark.js'
        result = run_node(recall, '--stage', 'world', '--project', self.book, '--json')
        self.assertEqual(result.returncode, 0, result.stderr)
        data = json.loads(result.stdout)
        self.assertEqual(data['found'], False)
        self.assertEqual(data['disabled'], True)
        self.assertIn('skipped benchmark recall', data['message'])

        err = run_node(recall, '--stage', 'bogus')
        self.assertEqual(err.returncode, 2)
        self.assertIn('Argument error', err.stderr)

    def test_check_outline_copy_word_based(self):
        prose = self.put('manuscript/chapter-001.md', 'he gripped the old knife in the rain and did not move all night, then walked.\n')
        outline = self.put('outline/chapter-001.md', self.outline_text() + '- Beat 1: he gripped the old knife in the rain and did not move all night.\n')
        res = self.call('check-outline-copy.js', prose)
        self.assertEqual(res.returncode, 1, res.stdout + res.stderr)
        self.assertIn('14 words', res.stdout)
        self.assertIn('Outline-copy check', res.stdout)
        self.assertTrue(outline.exists())


if __name__ == '__main__':
    unittest.main()
