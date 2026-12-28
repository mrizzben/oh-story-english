#!/usr/bin/env python3
"""Book-local expression exceptions through the public scanners and shared hook runtime.

The book-local whitelist `.deslop-whitelist` is the runtime contract guarded here: approved
literal spans suppress style findings without hiding other problems on the same line, the
normalizer preserves approved pause punctuation, whitelists are not inherited and not regexes,
and the hook runtime keeps structural (placeholder/truncation) findings.
"""
import json
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import REPO_ROOT, node_eval, run_node, write_json, write_text

SCRIPTS = REPO_ROOT / 'skills/story-deslop/scripts'
HOOK = REPO_ROOT / 'skills/story-setup/references/templates/hooks/story_hook_core.js'

APPROVED = "He was not just tired, but broken."
NOT_IS_PAD = "She was not just angry, but afraid.\nThe plan was not only reckless but cruel."
BLOCKING_NOT_IS = APPROVED + "\n" + NOT_IS_PAD
OTHER = "The room was not just cold, but empty."
SIX_NOT_IS = '\n'.join([
    APPROVED,
    "She was not just angry, but afraid.",
    "The plan was not only reckless but cruel.",
    OTHER,
    "The night was not just long, but endless.",
    "Her answer was not just cold, but final.",
])
VOICE_1 = "Her voice was quiet, yet it cut through the hall."
VOICE_2 = "He said softly, but the words landed like stones."
FILLER = (
    "The rain kept falling on the old stone bridge while the lanterns swayed above the narrow "
    "lane and the clock in the market square counted each slow minute toward dawn. "
)


class StyleTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix='style-precedence-')
        self.addCleanup(self.tmp.cleanup)
        self.root = Path(self.tmp.name)
        self.book = self.root / 'novels' / 'Book A'
        (self.book / 'manuscript').mkdir(parents=True)
        (self.book / 'settings').mkdir()
        self.file = self.book / 'manuscript' / 'chapter-001.md'
        self.allow = self.book / '.deslop-whitelist'

    def node(self, script, *args):
        return run_node(script, *args)

    def hook_json(self, expr, *args):
        return node_eval(f"const h=require(process.argv[1]); console.log(JSON.stringify({expr}));", HOOK, *args, parse_json=True)

    def scan(self, fail_on='review_required', file=None):
        return self.node(SCRIPTS / 'check-ai-patterns.js', '--json', f'--fail-on={fail_on}', file or self.file)

    def test_default_check_still_blocks(self):
        dashes = '\n'.join(f"Key in hand, beat {i}—the door opened." for i in range(1, 9))
        self.file.write_text('## Chapter 1 Door\n“Key in hand—”\n' + dashes + '\n' + BLOCKING_NOT_IS, encoding='utf-8')
        self.assertEqual(self.scan('blocking').returncode, 0)
        result = self.scan()
        self.assertEqual(result.returncode, 1, result.stderr)
        payload = json.loads(result.stdout)
        findings = payload['findings']
        self.assertGreater(payload['review_required'], 0)
        self.assertEqual(payload['blocking'], 0)
        review_types = {f['type'] for f in findings if f['severity'] == 'review_required'}
        self.assertEqual({'em-dash', 'not-is-comparison'}, review_types)
        self.assertEqual([3], [f['line'] for f in findings if f['type'] == 'em-dash'])

    def test_allowed_span_does_not_hide_other_problem_same_line(self):
        self.file.write_text('## Chapter 1 Door\n😀' + BLOCKING_NOT_IS + VOICE_1 + VOICE_2, encoding='utf-8')
        self.allow.write_text('# Source: recurring reconciliation beat\n' + APPROVED + '\n', encoding='utf-8')
        result = self.scan()
        self.assertEqual(result.returncode, 1, result.stderr)
        findings = json.loads(result.stdout)['findings']
        review_req = [f for f in findings if f['severity'] == 'review_required']
        self.assertEqual(['voice-contrast', 'voice-contrast'], [f['type'] for f in review_req])
        self.assertIn('voice was quiet', review_req[0]['excerpt'])

    def test_pause_normalizer_keeps_author_choice_and_removes_unapproved_pause(self):
        self.allow.write_text('# Source: style; narration pauses keep em dash and ellipsis\n—\n…\n', encoding='utf-8')
        original = '## Chapter 1 Door\r\nKey in hand—the door opened.\n“You…also came.”\r\nHe--pushed the door.\n'
        self.file.write_bytes(original.encode())
        result = self.node(SCRIPTS / 'normalize-punctuation.js', '--check', self.file)
        self.assertEqual(result.returncode, 1)
        self.assertNotIn('em-dash', result.stdout)
        self.assertNotIn('ellipsis', result.stdout)
        self.assertIn('double-hyphen', result.stdout)
        self.assertEqual(self.file.read_bytes(), original.encode())
        self.assertEqual(self.node(SCRIPTS / 'normalize-punctuation.js', self.file).returncode, 0)
        output = self.file.read_bytes()
        self.assertIn('Key in hand—the door opened.'.encode(), output)
        self.assertIn('“You…also came.”'.encode(), output)
        self.assertNotIn(b'--', output)
        self.assertEqual(self.node(SCRIPTS / 'normalize-punctuation.js', '--check', self.file).returncode, 0)
        self.assertEqual(self.node(SCRIPTS / 'normalize-punctuation.js', self.file).returncode, 0)
        self.assertEqual(self.file.read_bytes(), output)

    def test_whitelist_does_not_escape_book_or_act_as_regex(self):
        self.file.write_text(BLOCKING_NOT_IS, encoding='utf-8')
        (self.root / '.deslop-whitelist').write_text(APPROVED + '\n', encoding='utf-8')
        self.assertEqual(self.scan().returncode, 1)
        self.allow.write_text('# comment\n.*\nnot.*but\n', encoding='utf-8')
        self.assertEqual(self.scan().returncode, 1)
        self.allow.write_text(APPROVED + '\n', encoding='utf-8')
        self.assertEqual(self.scan().returncode, 0)
        self.allow.unlink()
        self.assertEqual(self.scan().returncode, 1)

    def test_hook_runtime_and_structural_findings_survive(self):
        text = '\n'.join([BLOCKING_NOT_IS, OTHER, FILLER.strip(), FILLER.strip(), 'TODO', 'He walked toward the door, his hand still'])
        self.file.write_text(text, encoding='utf-8')
        self.allow.write_text(APPROVED + '\nTODO\n' + FILLER.strip() + '\nHe walked toward the door, his hand still\n', encoding='utf-8')
        result = node_eval(
            "const h=require(process.argv[1]); console.log(h.proseAfterWrite(process.argv[2],process.argv[3]));",
            HOOK, self.root, self.file,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertNotIn(APPROVED, result.stdout)
        self.assertIn('AI-tell', result.stdout)
        self.assertIn('placeholder', result.stdout)
        self.assertIn('truncation', result.stdout)

    def test_next_chapter_gate_honors_only_approved_sentence(self):
        outline = self.book / 'outline' / 'chapter-002.md'
        write_text(
            outline,
            '# Outline\nShe waits at the door all night; at dawn she decides not to turn back and leaves the key under the mat.',
        )
        write_json(
            self.book / 'tracking' / '_tracking-state.json',
            {'schema_version': 4, 'state_revision': 0, 'last_committed_chapter': 1},
        )
        write_text(self.book / 'tracking' / 'context.md', 'Revision: 0\n')
        next_file = self.book / 'manuscript' / 'chapter-002.md'
        for body, approved, should_warn in [
            (BLOCKING_NOT_IS, '', True),
            (BLOCKING_NOT_IS, APPROVED, False),
            (BLOCKING_NOT_IS + OTHER, APPROVED, True),
        ]:
            write_text(self.file, body)
            write_text(self.allow, approved)
            payload = self.hook_json(
                "{block: h.proseBlockReason(process.argv[2],process.argv[3]), warnings: h.prosePreWriteWarnings(process.argv[2],process.argv[3])}",
                self.root, next_file,
            )
            self.assertIsNone(payload['block'])
            warnings = payload['warnings']
            self.assertEqual(len(warnings) > 0, should_warn, payload)
            if should_warn:
                self.assertTrue(any('previous chapter' in w for w in warnings), warnings)
        outline.unlink()
        block = self.hook_json("h.proseBlockReason(process.argv[2],process.argv[3])", self.root, next_file)
        self.assertTrue(block)
        self.assertIn('outline', block.lower())

    def test_short_book_lookup(self):
        short_dir = self.root / 'short-stories' / 'Short Book'
        short_dir.mkdir(parents=True)
        draft = short_dir / 'draft.md'
        allow = short_dir / '.deslop-whitelist'
        write_text(short_dir / 'setting.md', '# Setting\n')
        write_text(draft, SIX_NOT_IS)
        self.assertEqual(self.scan(file=draft).returncode, 1)
        write_text(allow, APPROVED)
        self.assertEqual(self.scan(file=draft).returncode, 0)
        self.assertEqual(
            self.hook_json("h.loadStyleWhitelist(process.argv[2])", draft),
            [APPROVED],
        )


if __name__ == '__main__':
    unittest.main()
