#!/usr/bin/env python3
"""Compare benchmark results for two versions: efficiency change plus quality non-inferiority gates.

Usage:
  compare.py --base <run directory>... --cand <run directory>... --coverage <judge coverage directory>
             --pairwise <judge pairwise directory> [--tell <tell repo>] [--json]

Gates (non-inferiority; all must pass. Numbers are frozen in the pre-registered protocol; these are defaults):
  Q1 Beat payoff rate (landed=1, summarized=0.5, missing=0; uncommitted chapters count as 0): candidate − base ≥ −0.05
  Q2 Unauthorized additions per chapter: candidate − base ≤ +0.3
  Q3 Pairwise blind review: candidate win rate among decisive pairs ≥ 0.35; fewer than 6 decisive pairs is 'insufficient evidence'
  Q4 Detector advisories per chapter: candidate − base ≤ +1.0; with --tell, difference in median human-range out-of-range items ≤ +1
"""
import argparse
import json
import statistics
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import metrics  # noqa: E402

SCORE = {'landed': 1.0, 'summarized': 0.5, 'missing': 0.0}


def coverage_rows(cov_dir, runs):
    names = {Path(r).name for r in runs}
    rows = {}
    for f in Path(cov_dir).glob('*.json'):
        d = json.loads(f.read_text(encoding='utf-8'))
        if d['run'] not in names or not d.get('result'):
            continue
        beats = d['result'].get('beats') or []
        rate = sum(SCORE.get(b.get('status'), 0) for b in beats) / len(beats) if beats else 0.0
        rows[(d['host'], d['case'], d['chapter'])] = (rate, len(d['result'].get('unauthorized') or []))
    return rows


def side(runs, cov_dir, tell):
    summaries = [metrics.summarize(r, tell) for r in runs]
    cov = coverage_rows(cov_dir, runs)
    rates, unauth, adv, tells = [], [], [], []
    for s in summaries:
        goal_chapters = s['chapters_goal']
        committed = {p['chapter']: p for p in s['prose'] if not p.get('missing')}
        keys = [k for k in cov if k[0] == s['host'] and k[1] == s['case']]
        for k in keys:
            rates.append(cov[k][0])
            unauth.append(cov[k][1])
        rates.extend([0.0] * max(0, goal_chapters - len(keys)))  # chapters never written count as fully missed
        for p in committed.values():
            adv.append(p.get('detector', {}).get('advisory', 0))
            if p.get('human_ref_out_of_range') is not None:
                tells.append(p['human_ref_out_of_range'])
    eff = {}
    for key in ('wall_min', 'input_tokens_total_M', 'main_calls', 'spawns'):
        eff[key] = round(statistics.mean(s['per_chapter'][key] for s in summaries), 2)
    eff['compactions'] = sum(s['compactions'] for s in summaries)
    eff['chapters'] = f"{sum(s['chapters_committed'] for s in summaries)}/{sum(s['chapters_goal'] for s in summaries)}"
    return {
        'efficiency': eff,
        'coverage': round(statistics.mean(rates), 3) if rates else None,
        'unauthorized_per_chapter': round(statistics.mean(unauth), 2) if unauth else None,
        'advisory_per_chapter': round(statistics.mean(adv), 2) if adv else None,
        'tell_median': statistics.median(tells) if tells else None,
    }


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--base', nargs='+', required=True)
    ap.add_argument('--cand', nargs='+', required=True)
    ap.add_argument('--coverage', required=True)
    ap.add_argument('--pairwise', required=True)
    ap.add_argument('--tell')
    ap.add_argument('--json', action='store_true')
    a = ap.parse_args()
    base, cand = side(a.base, a.coverage, a.tell), side(a.cand, a.coverage, a.tell)
    finals = [json.loads(f.read_text(encoding='utf-8'))['final'] for f in Path(a.pairwise).glob('*.json')]
    decisive = [f for f in finals if f in ('base', 'cand')]
    win = sum(f == 'cand' for f in decisive) / len(decisive) if decisive else None
    gates = {
        'Q1_coverage': (cand['coverage'] - base['coverage']) >= -0.05,
        'Q2_unauthorized': (cand['unauthorized_per_chapter'] - base['unauthorized_per_chapter']) <= 0.3,
        'Q3_pairwise': ('insufficient evidence' if len(decisive) < 6 else win >= 0.35),
        'Q4_advisory': (cand['advisory_per_chapter'] - base['advisory_per_chapter']) <= 1.0,
    }
    if base['tell_median'] is not None and cand['tell_median'] is not None:
        gates['Q4_tell'] = (cand['tell_median'] - base['tell_median']) <= 1
    report = {'base': base, 'cand': cand,
              'pairwise': {'pairs': len(finals), 'decisive': len(decisive), 'cand_win_rate': win,
                           'tally': {k: finals.count(k) for k in ('cand', 'base', 'tie')}},
              'gates': gates}
    if a.json:
        print(json.dumps(report, ensure_ascii=False, indent=1))
        return
    print('| Metric | Base | Candidate |\n|---|---|---|')
    for k in base['efficiency']:
        print(f"| {k} | {base['efficiency'][k]} | {cand['efficiency'][k]} |")
    for k in ('coverage', 'unauthorized_per_chapter', 'advisory_per_chapter', 'tell_median'):
        print(f'| {k} | {base[k]} | {cand[k]} |')
    print(f"\nPairwise blind review: {report['pairwise']}")
    print('Gates: ' + ', '.join(f'{k}={v}' for k, v in gates.items()))


if __name__ == '__main__':
    main()
