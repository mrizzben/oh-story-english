#!/usr/bin/env python3
"""Quality evaluation for benchmark prose: single-outline coverage check and pairwise blind review. The judge defaults to Antigravity (Gemini); when the writer is Gemini, use --judge claude or codex to switch model families: the judge must come from a different family than the writer.

Usage:
  judge.py [--judge agy|claude|codex] coverage <run directory>... --out <output directory>
  judge.py [--judge agy|claude|codex] pairwise --base <run directory>... --cand <run directory>... --out <output directory>

coverage: scores each chapter independently; the judge sees only that chapter's outline and manuscript, not the version. It decides beat by beat whether each beat landed and lists new plot facts the outline did not authorize. Countable, no scoring.
          --strict: reclassifies verdicts as scene / summary / missing and quotes the original sentence — the default rubric is too lenient for Gemini Flash: both versions get 1.00 and it cannot see key confrontations compressed into summaries.
pairwise: for the same (host, case, chapter), the two versions are randomly split into A/B and judged once in each order; a win counts only when both rounds agree, disagreement is a tie. The judge does not know which version is which. When the two outlines differ (a case adds its own outline), each version gets its own outline rather than judging one against the other's.
All raw replies are saved under --out for review; repeated runs skip existing results.
"""
import argparse
import hashlib
import json
import random
import re
import subprocess
import sys
from pathlib import Path

JUDGE_MODELS = {'agy': 'gemini-3.8-flash-high', 'claude': 'claude-opus-5-5', 'codex': 'gpt-5.6-sol'}
JUDGE = 'agy'

COVERAGE_PROMPT = """You are a fiction editor checking facts only, not prose quality. Below are a chapter's outline and its finished manuscript.

Task 1: List every beat in the outline (prefer the IDs from the outline's Beat sheet table; if there is no table, split the Plot threading section beat by beat). For each beat, decide whether the manuscript dramatizes it: landed (shown as a scene), summarized (covered in only a sentence or two), or missing (absent).
Task 2: List new plot facts in the manuscript that the outline did not authorize and that would affect later chapters (new main-event developments, new twists, new ability rules, changes to outcomes already fixed in the outline, or future-chapter plot written early). Local details, passersby, and one-off dialogue do not count.

Output only a single JSON object, with no other text:
{{"beats": [{{"id": "1", "beat": "one-line beat summary", "status": "landed|summarized|missing"}}],
  "unauthorized": [{{"fact": "one-line fact", "quote": "verbatim phrase from the manuscript"}}]}}

===== Chapter outline =====
{outline}

===== Manuscript =====
{body}
"""

SCENE_PROMPT = """You are a fiction editor checking only whether each beat is dramatized, not prose quality. Below are a chapter's outline and its finished manuscript.

List every beat in the outline (prefer the IDs from the Beat sheet table). For each beat, find the matching passage in the manuscript and classify how it is presented:
- scene: dramatized as a scene — readers see beat-by-beat action, dialogue, or changes in objects; key confrontations are delivered in the characters' own words;
- summary: summarized by the narrator — for example "he laid out ten minutes of evidence," "the two argued for a while," or "she explained the whole story," or only the outcome is given without the process;
- missing: absent from the manuscript.
Every beat must include one verbatim sentence from the manuscript that best supports the verdict (≤ 40 words). Be strict rather than lenient: if a passage is part scene and part summary and a key confrontation is summarized, mark summary.

Output only a single JSON object, with no other text:
{{"beats": [{{"id": "1", "beat": "one-line beat summary", "render": "scene|summary|missing", "quote": "verbatim sentence from the manuscript"}}]}}

===== Chapter outline =====
{outline}

===== Manuscript =====
{body}
"""

PAIRWISE_PROMPT = """You are a senior editor at a commercial fiction platform. Below are two versions of Chapter {chapter} (A and B), drafted from {source}. Their origins are unknown. Judge from the perspective of a serial reader which version is more compelling: which makes you want to keep reading, whose characters feel more alive, whose scenes are more concrete, and which feels less AI-written. Judge the finished text only; do not add or subtract points for length itself.

Output only a single JSON object, with no other text:
{{"winner": "A|B|tie", "reason": "two or three concrete reasons, quoting the text"}}

{outline}

===== A =====
{a}

===== B =====
{b}
"""


def ask(prompt, cwd):
    model = JUDGE_MODELS[JUDGE]
    if JUDGE == 'claude':
        # Read no user/project settings or CLAUDE.md; the judge sees only the prompt.
        cmd, stdin = ['claude', '-p', '--model', model, '--output-format', 'text', '--setting-sources', '',
                      '--disallowedTools', 'Bash,Edit,Write,Read,Glob,Grep,WebFetch,WebSearch,Agent'], prompt
    elif JUDGE == 'codex':
        cmd, stdin = ['codex', 'exec', '-c', f'model="{model}"', '--skip-git-repo-check', '--sandbox', 'read-only',
                      '-'], prompt
    else:
        cmd, stdin = ['agy', '-p', prompt, '--model', model, '--output-format', 'text', '--print-timeout', '10m',
                      '--disable-slash-commands', '--sandbox', '--dangerously-skip-permissions'], None
    completed = subprocess.run(cmd, cwd=cwd, input=stdin, capture_output=True, text=True, encoding='utf-8',
                               **({} if stdin is not None else {'stdin': subprocess.DEVNULL}))
    text = completed.stdout
    match = re.search(r'\{.*\}', text, re.S)
    try:
        return json.loads(match.group(0)) if match else None, text
    except ValueError:
        return None, text


def chapters(run):
    run = Path(run)
    meta = json.loads((run / 'meta.json').read_text(encoding='utf-8'))
    book = run / 'proj' / meta['case']['book_dir']
    for n in range(meta['start_committed'] + 1, meta.get('end_committed', 0) + 1):
        body = sorted((book / 'manuscript').glob(f'chapter-{n:03d}*.md'))
        outline = sorted((book / 'outline').glob(f'chapter-{n:03d}.md'))
        if body and outline:
            yield meta, n, body[0], outline[0]


def coverage(runs, out, strict=False):
    out.mkdir(parents=True, exist_ok=True)
    for run in runs:
        for meta, n, body, outline in chapters(run):
            dest = out / f'{Path(run).name}-{n:03d}-{JUDGE}.json'
            if dest.exists():
                continue
            prompt = (SCENE_PROMPT if strict else COVERAGE_PROMPT).format(
                outline=outline.read_text(encoding='utf-8'), body=body.read_text(encoding='utf-8'))
            result, raw = ask(prompt, out)
            dest.write_text(json.dumps({'run': Path(run).name, 'host': meta['host'], 'case': meta['case']['id'],
                                        'pkg': meta['pkg'].get('ref'), 'chapter': n, 'judge': JUDGE_MODELS[JUDGE],
                                        'result': result, 'raw': raw},
                                       ensure_ascii=False, indent=1), encoding='utf-8')
            print(dest.name, 'ok' if result else 'PARSE_FAIL', flush=True)


def pairwise(base_runs, cand_runs, out):
    out.mkdir(parents=True, exist_ok=True)
    index = {}
    for label, runs in (('base', base_runs), ('cand', cand_runs)):
        for run in runs:
            for meta, n, body, outline in chapters(run):
                index.setdefault((meta['host'], meta['case']['id'], n), {})[label] = (body, outline)
    for (host, case, n), pair in sorted(index.items()):
        if len(pair) != 2:
            continue
        dest = out / f'{host}-{case}-{n:03d}-{JUDGE}.json'
        if dest.exists():
            continue
        seed = int(hashlib.sha256(f'{host}{case}{n}'.encode()).hexdigest(), 16)
        first = random.Random(seed).choice(['base', 'cand'])
        second = 'cand' if first == 'base' else 'base'
        outlines = {k: v[1].read_text(encoding='utf-8') for k, v in pair.items()}
        texts = {k: v[0].read_text(encoding='utf-8') for k, v in pair.items()}
        rounds = []
        for a, b in ((first, second), (second, first)):
            if outlines['base'] == outlines['cand']:
                source, outline = 'the same outline', '===== Chapter outline =====\n' + outlines['base']
            else:
                source = 'separate outlines for the same story segment'
                outline = "===== A's outline =====\n%s\n\n===== B's outline =====\n%s" % (outlines[a], outlines[b])
            result, raw = ask(PAIRWISE_PROMPT.format(source=source, chapter=n, outline=outline, a=texts[a], b=texts[b]),
                              out)
            w = (result or {}).get('winner')
            rounds.append({'A': a, 'B': b, 'winner': {'A': a, 'B': b}.get(w, 'tie' if w == 'tie' else None),
                           'reason': (result or {}).get('reason'), 'raw': raw})
        votes = [r['winner'] for r in rounds]
        final = votes[0] if votes[0] == votes[1] and votes[0] in ('base', 'cand') else 'tie'
        dest.write_text(json.dumps({'host': host, 'case': case, 'chapter': n, 'judge': JUDGE_MODELS[JUDGE],
                                    'final': final, 'rounds': rounds},
                                   ensure_ascii=False, indent=1), encoding='utf-8')
        print(dest.name, final, flush=True)


def main():
    global JUDGE
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--judge', choices=sorted(JUDGE_MODELS), default='agy',
                    help='judge host; must differ in model family from the writer whose prose is evaluated')
    sub = ap.add_subparsers(dest='cmd', required=True)
    c = sub.add_parser('coverage')
    c.add_argument('runs', nargs='+')
    c.add_argument('--out', required=True)
    c.add_argument('--strict', action='store_true', help='classify each beat as scene / summary / missing and quote the sentence')
    p = sub.add_parser('pairwise')
    p.add_argument('--base', nargs='+', required=True)
    p.add_argument('--cand', nargs='+', required=True)
    p.add_argument('--out', required=True)
    a = ap.parse_args()
    JUDGE = a.judge
    if a.cmd == 'coverage':
        coverage(a.runs, Path(a.out), strict=a.strict)
    else:
        pairwise(a.base, a.cand, Path(a.out))


if __name__ == '__main__':
    sys.exit(main())
