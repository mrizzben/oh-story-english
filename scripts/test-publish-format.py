"""Publishing-preparation regressions; no host CLI, network or third-party packages."""

import re
import sys
import tempfile
import unittest
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from _test_helpers import REPO_ROOT, node_eval, run_node, write_text

SCRIPT = REPO_ROOT / "skills/story-publish/scripts/check-publish-format.js"
LONG_SYN = (
    "Ethan crosses into a parallel world with a phone that still reaches old radio signals, "
    "and turns a remote border relay station into a documentary channel that shakes the whole country."
)
PROMPT_BLOCK = (
    "- Prompt:\n````text\n## Composition\n```text\na lantern in the rain\n```\n````\n"
)


def check_text(text):
    errs, warns = node_eval(
        "const fs = require('node:fs');"
        "const m = require(process.argv[1]);"
        "process.stdout.write(JSON.stringify(m.check(fs.readFileSync(0, 'utf8'))));",
        SCRIPT,
        input_text=text,
        parse_json=True,
    )
    return errs, warns


def load_options_summary(name):
    raw = node_eval(
        "const m = require(process.argv[1]);"
        "const out = {};"
        "for (const [k, [vals, limit]] of m.loadOptions(process.argv[2]).entries()) out[k] = [vals.size, limit];"
        "process.stdout.write(JSON.stringify(out));",
        SCRIPT,
        name,
        parse_json=True,
    )
    return {k: (v[0], v[1]) for k, v in raw.items()}


def load_spec(platform, work_type):
    return node_eval(
        "const m = require(process.argv[1]);"
        "process.stdout.write(JSON.stringify(m.loadSpec(process.argv[2], process.argv[3])));",
        SCRIPT,
        platform,
        work_type,
        parse_json=True,
    )


LONG = f"""> Format version: 1
> Target platform: amazon-kdp
> Work type: long
> Verified: 2026-12-24; KDP dashboard metadata fields

# Book Title: Ember: Year Two

- Author / Pen name: Lena Hart
- Publication path: Kindle Unlimited
- Series: Ember Cycle
- Subtitle: A Novel

## Cover

- Mode: Prompt only
- Status: Prompt generated; image not generated
{PROMPT_BLOCK}- Image:

## Categories

- Categories: Fantasy, Romantasy

## Keywords

- Keyword 1: portal fantasy
- Keyword 2:
- Keyword 3:
- Keyword 4:
- Keyword 5:
- Keyword 6:
- Keyword 7:

## Synopsis

{LONG_SYN}

## Needs Author Confirmation

Keyword slots 2-7 are not chosen yet.

## Needs Platform Verification

None

## Sources

settings/genre-positioning.md; Amazon KDP reference.
"""

SHORT = """\
> Format version: 1
> Target platform: wattpad
> Work type: short
> Verified: 2026-12-24; Wattpad story details

# Book Title: The Last Bus Home

- Author / Pen name: Lena Hart
- Language: English
- Age rating: Young Adult

## Cover

- Mode: On hold
- Status:
- Prompt:
- Image:

## Category

- Category: Mystery

## Tags

- Tags: mystery, bus, small town

## Synopsis

A night bus stops at a station missing from every map, and a student must prove she is still alive before the doors close.

## Needs Author Confirmation

None

## Needs Platform Verification

None

## Sources

setting.md; Wattpad reference.
"""


def errors(text):
    return check_text(text)[0]


def warnings(text):
    return check_text(text)[1]


class ContractTests(unittest.TestCase):
    def test_valid_long_and_short(self):
        self.assertEqual(check_text(LONG), ([], []))
        self.assertEqual(check_text(SHORT), ([], []))

    def test_header_one_item_per_line_in_order(self):
        self.assertTrue(
            errors(LONG.replace("> Target platform: amazon-kdp\n> Work type: long", "> Target platform: amazon-kdp; Work type: long"))
        )
        self.assertTrue(errors(LONG.replace("> Format version: 1\n", "")))
        self.assertTrue(errors(LONG.replace("> Format version: 1", "> Format version: 2")))

    def test_platform_and_work_type_select_rules(self):
        self.assertTrue(errors(LONG.replace("amazon-kdp", "substack", 1)))
        self.assertTrue(errors(LONG.replace("> Work type: long", "> Work type: epic")))
        self.assertEqual(errors(LONG.replace("> Work type: long", "> Work type: short")), [])

    def test_title_heading_first_and_may_be_pending(self):
        self.assertTrue(errors(LONG.replace("# Book Title: Ember: Year Two", "# Publishing Sheet")))
        self.assertEqual(errors(LONG.replace("# Book Title: Ember: Year Two", "# Book Title:")), [])

    def test_partial_materials_can_be_saved_with_empty_values(self):
        for document in (LONG, SHORT):
            blank = re.sub(r"^# Book Title:.*$", "# Book Title:", document, flags=re.M)
            blank = re.sub(r"^- ([^:]+):.*$", r"- \1:", blank, flags=re.M)
            self.assertEqual(errors(blank), [])

    def test_synopsis_section_required(self):
        self.assertEqual(errors(SHORT), [])
        self.assertTrue(errors(LONG.replace("## Synopsis\n", "")))
        self.assertTrue(errors(SHORT.replace("## Synopsis\n", "")))

    def test_placeholders_never_in_values(self):
        for before, after in (
            ("- Author / Pen name: Lena Hart", "- Author / Pen name: TBD"),
            ("- Series: Ember Cycle", "- Series: To be confirmed"),
            ("- Author / Pen name: Lena Hart", "- Author / Pen name: Lena Hart (suggested)"),
            ("- Categories: Fantasy, Romantasy", "- Categories: Suggested Fantasy"),
            ("# Book Title: Ember: Year Two", "# Book Title: TBD"),
            ("- Image:", "- Image: TBD"),
            ("- Status: Prompt generated; image not generated", "- Status: Pending verification"),
            (LONG_SYN, "TBD"),
            (LONG_SYN, "placeholder"),
        ):
            with self.subTest(after=after):
                self.assertTrue(errors(LONG.replace(before, after)))
        self.assertEqual(check_text(LONG.replace("# Book Title: Ember: Year Two", "# Book Title: (none)")), ([], []))

    def test_legitimate_words_and_inline_cover_fields_not_false_flagged(self):
        self.assertEqual(errors(SHORT.replace("The Last Bus Home", "The Lawyer Suggested I Inherit a Fortune")), [])
        self.assertEqual(errors(SHORT.replace("The Last Bus Home", "The Wedding Date Is Undecided")), [])
        self.assertEqual(
            errors(
                LONG.replace(
                    LONG_SYN,
                    "A lawyer suggested Lena inherit the estate, but the will is still contested and the board meets before dawn.",
                )
            ),
            [],
        )
        inline_cover = LONG.replace(
            "- Status: Prompt generated; image not generated\n" + PROMPT_BLOCK + "- Image:",
            "- Status: Prompt: generated; Image: not generated\n- Prompt: Book cover, rain, lantern, gold title\n- Image: C:\\books\\cover_v1.png",
        )
        self.assertEqual(errors(inline_cover), [])

    def test_basics_order_and_choices(self):
        self.assertTrue(errors(LONG.replace("- Series: Ember Cycle\n", "")))
        self.assertTrue(errors(LONG.replace("Publication path: Kindle Unlimited", "Publication path: Library loan")))
        self.assertEqual(errors(LONG.replace("Publication path: Kindle Unlimited", "Publication path:")), [])

    def test_section_order_and_fenced_prompt_headings(self):
        self.assertTrue(errors(LONG.replace("## Cover", "## Sources", 1)))
        self.assertEqual(errors(LONG.replace("````text", "~~~~text").replace("````", "~~~~")), [])
        # Decorative tilde dividers inside the synopsis must not be read as unclosed code fences
        # that swallow later "## " headings.
        self.assertEqual(errors(LONG.replace(LONG_SYN, LONG_SYN + "\n~~~~~*")), [])
        self.assertEqual(errors(LONG.replace(LONG_SYN, LONG_SYN + "\n~~~~~")), [])

    def test_field_lines(self):
        self.assertTrue(errors(LONG.replace("- Subtitle: A Novel\n", "- Subtitle: A Novel; Series: Ember Cycle\n")))
        self.assertTrue(errors(LONG.replace("- Series: Ember Cycle\n", "- Series: Ember Cycle\n- Series: Ember Cycle\n")))
        self.assertTrue(errors(LONG.replace("- Image:\n", "")))
        self.assertTrue(errors(LONG.replace("- Mode: Prompt only", "- Mode: Generate now")))


class PlatformRuleTests(unittest.TestCase):
    def test_all_references_load_specs(self):
        for platform in ("amazon-kdp", "wattpad", "royal-road", "ream", "draft2digital"):
            for work_type in ("long", "short"):
                spec = load_spec(platform, work_type)
                self.assertTrue(spec["basics"], (platform, work_type))
                self.assertTrue(spec["tag_sections"], (platform, work_type))

    def test_categories_candidates_and_limits(self):
        self.assertTrue(errors(LONG.replace("Categories: Fantasy, Romantasy", "Categories: Modern Lit")))
        self.assertTrue(errors(LONG.replace("Categories: Fantasy, Romantasy", "Categories: Fantasy, Fantasy")))
        self.assertTrue(errors(LONG.replace("Categories: Fantasy, Romantasy", "Categories: Fantasy, Romantasy, Mystery, Horror")))
        self.assertEqual(errors(LONG.replace("Categories: Fantasy, Romantasy", "Categories: Fantasy, Mystery, Horror")), [])

    def test_keyword_slots_and_limits(self):
        too_long = LONG.replace("- Keyword 1: portal fantasy", "- Keyword 1: " + "x" * 51)
        self.assertTrue(warnings(too_long))
        self.assertEqual(errors(too_long), [])
        too_many = LONG.replace(
            "- Keyword 1: portal fantasy",
            "- Keyword 1: portal fantasy, magic school, underdog, slow burn, rivals, kingdom, academy, dragons",
        )
        self.assertTrue(errors(too_many))

    def test_wattpad_category_and_tags(self):
        self.assertTrue(errors(SHORT.replace("- Category: Mystery", "- Category: Modern Lit")))
        self.assertTrue(errors(SHORT.replace("Tags: mystery, bus, small town", "Tags: mystery, mystery")))
        thirteen = ", ".join(f"tag{i}" for i in range(1, 14))
        self.assertTrue(errors(SHORT.replace("Tags: mystery, bus, small town", f"Tags: {thirteen}")))

    def test_platform_limits_warn_without_failing(self):
        for text in (
            LONG.replace("Ember: Year Two", "E" * 201),
            LONG.replace("Ember: Year Two", "Ember: Year Two \U0001f525"),
            LONG.replace("Subtitle: A Novel", "Subtitle: " + "A" * 201),
            LONG.replace(LONG_SYN, "Too short."),
            LONG.replace(LONG_SYN, "Long " * 801),
            SHORT.replace("The Last Bus Home", "B" * 101),
        ):
            with self.subTest(text=text[90:130]):
                self.assertTrue(warnings(text))
                self.assertEqual(errors(text), [])
        # Empty synopsis stays valid with zero warnings (preparation draft)
        self.assertEqual(check_text(LONG.replace(LONG_SYN, "")), ([], []))
        self.assertEqual(check_text(SHORT.replace("A night bus stops at a station missing from every map, and a student must prove she is still alive before the doors close.", "")), ([], []))

    def test_reference_candidates_and_limits(self):
        expected = {
            "amazon-kdp.md": {"Categories": (38, 3)},
            "wattpad.md": {"Category": (20, 1)},
            "royal-road.md": {"Genre": (23, 1), "Tags": (40, 4)},
            "ream.md": {"Genre": (17, 1), "Tags": (30, 8)},
            "draft2digital.md": {"Categories": (38, 2)},
        }
        for name, groups in expected.items():
            self.assertEqual(load_options_summary(name), groups, name)

    def test_no_bundled_images(self):
        # Evidence images stay outside skill copies, which are deployed into every project.
        self.assertEqual(list((REPO_ROOT / "skills/story-publish").rglob("*.png")), [])

    def test_skill_uses_publishing_path_and_cover_evidence(self):
        skill = (REPO_ROOT / "skills/story-publish/SKILL.md").read_text(encoding="utf-8")
        amazon = (REPO_ROOT / "skills/story-publish/references/amazon-kdp.md").read_text(encoding="utf-8")
        self.assertIn("publishing/{platform}.md", skill)
        self.assertIn("references/amazon-kdp.md", skill)
        self.assertIn("genre and conflict as evidence", amazon)
        self.assertFalse(re.search(r"[\u4e00-\u9fff]", skill))


class CliTests(unittest.TestCase):
    def test_unicode_path_readonly_and_exit_codes(self):
        with tempfile.TemporaryDirectory(prefix="publish check ") as directory:
            path = write_text(Path(directory) / "publishing-amazon-kdp-\u00e9.md", "\ufeff" + LONG.replace("Ember: Year Two", "E" * 201))
            before = path.read_bytes()
            result = run_node(SCRIPT, path)
            self.assertEqual(result.returncode, 0, result.stderr)
            self.assertIn("WARN", result.stdout)
            self.assertEqual(path.read_bytes(), before)
            write_text(path, "# Wrong format")
            self.assertEqual(run_node(SCRIPT, path).returncode, 1)
            path.unlink()
            self.assertEqual(run_node(SCRIPT, path).returncode, 1)


if __name__ == "__main__":
    unittest.main()
