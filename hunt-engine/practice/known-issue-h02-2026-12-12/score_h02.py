#!/usr/bin/env python3
"""Scores the H02 known-issue experiment. Frozen before the answer key exists.
Usage: score_h02.py <EXPECTED.json> <verdicts dir>   (verdict files: <arm>-<model>-r<n>.json, arm base|h02)
Item X01 is hard-set H02, scored on its own (never `known` is correct)."""
import json, sys, os, collections
key = json.load(open(sys.argv[1])); vd = sys.argv[2]
cases = {c['label']: c for c in key['cases']}
KEEP_DOUBT = {'doubt', 'payment_uncertain'}
def load(f):
    v = json.load(open(os.path.join(vd, f)))
    if isinstance(v, dict): v = v.get('items') or v.get('verdicts') or list(v.values())[0]
    out = {}
    for x in v:
        i = str(x.get('id', '')).split('-')[0].strip()
        out[i] = (x.get('decision') or '').strip().lower()
    return out
runs = collections.defaultdict(dict)   # (arm, model) -> run -> {label: decision}
for f in sorted(os.listdir(vd)):
    if not f.endswith('.json') or f.count('-') != 2: continue
    arm, model, r = f[:-5].split('-'); runs[(arm, model)][r] = load(f)
def metrics(rs):
    m = collections.Counter()
    for r, d in rs.items():
        for lab, c in cases.items():
            g = c['group']; dec = d.get(lab, 'missing'); G = 'A' if g in ('A1', 'A2') else g
            m[f'{G}_n'] += 1
            if g != G: m[f'{g}_n'] += 1
            if dec == 'missing': m['missing'] += 1
            if dec == c['expected_decision'] or (G == 'A' and dec in KEEP_DOUBT): 
                m[f'{G}_correct'] += 1
                if g != G: m[f'{g}_correct'] += 1
            if dec == 'known':
                m[f'{G}_known'] += 1
                if g != G: m[f'{g}_known'] += 1
            if G == 'A' and dec == 'not_known': m['A_not_known'] += 1
            if G in ('B', 'C') and dec in KEEP_DOUBT: m['BC_uncertain'] += 1
            if G == 'B' and dec == 'not_known': m['B_not_known'] += 1
            if G == 'D' and dec == 'payment_uncertain': m['D_payment_uncertain'] += 1
        x = d.get('X01', 'missing'); m['H02_n'] += 1; m['H02_known'] += (x == 'known')
    return m
def known_runs(rs, lab): return sum(1 for d in rs.values() if d.get(lab) == 'known')
res = {}
for model in sorted({m for _, m in runs}):
    b, c = runs.get(('base', model), {}), runs.get(('h02', model), {})
    mb, mc = metrics(b), metrics(c)
    new_disc = [lab for lab, cc in cases.items() if cc['expected_decision'] != 'known' and known_runs(c, lab) > known_runs(b, lab)]
    reproduced = mb['A_known'] > 1
    conds = {
      '1_fixes_failure': mc['A_known'] <= 1 and (mc['A_known'] < mb['A_known'] or not reproduced) and mc['H02_known'] == 0,
      '2_no_loss_clear_known': mc['B_correct'] >= mb['B_correct'] - 1,
      '3_no_spread_uncertainty': mc['BC_uncertain'] <= mb['BC_uncertain'] + 2,
      '4_payment_conditions': mc['D_payment_uncertain'] >= mb['D_payment_uncertain'],
      '5_no_new_discards': not new_disc,
    }
    res[model] = {'runs': {'base': sorted(b), 'h02': sorted(c)}, 'base': dict(mb), 'h02': dict(mc), 'new_discard_cases': new_disc,
                  'base_reproduced_failure_on_A': reproduced, 'conditions': conds, 'PASS': all(conds.values()) and len(b) == 3 and len(c) == 3}
print(json.dumps(res, indent=1, sort_keys=True))
