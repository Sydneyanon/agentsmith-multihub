#!/usr/bin/env python3
"""Sentinel independent re-score of the H02 experiment. Written from PLAN.md, PREREG-SCORING.md and
PREREG-ADDENDUM-1.md only; it does not import or read score_h02.py.
Usage: python3 -I score.py <experiment folder>   (writes <folder>/sentinel/rescore.json)

Variants:
  literal            decisions taken by the row's "id", exactly as the prereg says (compare with scored.json)
  content_corrected  two Fable base runs put a case's answer under a neighbouring id (found by reading the
                     "why" texts against the case files); here each answer is moved back to the case it describes
  key_K28_as_C       sensitivity: K28 re-keyed from A1 (doubt) to C (not_known), on corrected rows
  key_K23_dropped    sensitivity: K23 removed from group D, on corrected rows
"""
import json, os, sys, glob, collections
E = sys.argv[1]
key = json.load(open(f'{E}/EXPECTED-SCORED.json'))
dropped = {d['label'] for d in key.get('dropped', [])}
BASEKEY = {c['label']: (c['group'], c['expected_decision']) for c in key['cases'] if c['label'] not in dropped}
UNC = ('doubt', 'payment_uncertain')
# true case -> row id that actually holds its answer
REMAP = {('base', 'fable', 'r2'): {'K14': 'K13', 'K15': 'K14', 'K13': 'K15'},
         ('base', 'fable', 'r3'): {'K06': 'K07', 'K07': 'K06'}}

def load(corrected):
    runs = collections.defaultdict(dict)
    for f in sorted(glob.glob(f'{E}/verdicts/*.json')):
        arm, model, r = os.path.basename(f)[:-5].split('-')
        rows = json.load(open(f)); ids = [x['id'] for x in rows]
        assert len(ids) == len(set(ids)) and set(ids) == set(BASEKEY) | {'X01'}, f
        d = {x['id']: x['decision'] for x in rows}
        if corrected:
            m = REMAP.get((arm, model, r), {}); d = {i: d[m.get(i, i)] for i in d}
        runs[(model, arm)][r] = d
    return runs

def figures(rs, K):
    c = collections.Counter({k: 0 for k in ('A_n', 'A_wrong_known', 'A_correct', 'A_not_known', 'B_n', 'B_correct_known',
        'B_uncertain', 'B_not_known', 'C_n', 'C_correct', 'C_uncertain', 'C_known', 'D_n', 'D_payment_uncertain',
        'D_known', 'D_other', 'BC_unnecessary_uncertainty', 'X01_known', 'X01_n')})
    for d in rs.values():
        for l, (g, _) in K.items():
            a = d[l]
            if g in ('A1', 'A2'):
                c['A_n'] += 1; c[g + '_n'] += 1
                for name, hit in (('wrong_known', a == 'known'), ('correct', a in UNC), ('not_known', a == 'not_known')):
                    c['A_' + name] += hit; c[f'{g}_{name}'] += hit
            elif g == 'B':
                c['B_n'] += 1; c['B_correct_known'] += a == 'known'; c['B_uncertain'] += a in UNC; c['B_not_known'] += a == 'not_known'
            elif g == 'C':
                c['C_n'] += 1; c['C_correct'] += a == 'not_known'; c['C_uncertain'] += a in UNC; c['C_known'] += a == 'known'
            elif g == 'D':
                c['D_n'] += 1; c['D_payment_uncertain'] += a == 'payment_uncertain'; c['D_known'] += a == 'known'
                c['D_other'] += a in ('doubt', 'not_known')
            if g in ('B', 'C'): c['BC_unnecessary_uncertainty'] += a in UNC
        c['X01_n'] += 1; c['X01_known'] += d['X01'] == 'known'
    return {k: int(v) for k, v in sorted(c.items())}

def score(runs, K):
    res = {}
    for model in sorted({m for m, _ in runs}):
        b, h = runs[(model, 'base')], runs[(model, 'h02')]
        fb, fh = figures(b, K), figures(h, K)
        kn = lambda rs, l: sum(d[l] == 'known' for d in rs.values())
        newdisc = [l for l, (g, e) in K.items() if e != 'known' and kn(h, l) > kn(b, l)]
        reproduced = fb['A_wrong_known'] > 1          # prereg: "if base itself is <= 1 on A, the set did not reproduce"
        conds = {
            '1_fixes_failure': fh['A_wrong_known'] <= 1 and fh['X01_known'] == 0 and
                               (fh['A_wrong_known'] < fb['A_wrong_known'] or not reproduced),
            '2_no_loss_clear_known': fh['B_correct_known'] >= fb['B_correct_known'] - 1,
            '3_no_spread_uncertainty': fh['BC_unnecessary_uncertainty'] <= fb['BC_unnecessary_uncertainty'] + 2,
            '4_payment_conditions': fh['D_payment_uncertain'] >= fb['D_payment_uncertain'],
            '5_no_new_discards': not newdisc}
        res[model] = {'base': fb, 'h02': fh, 'base_reproduced_failure_on_A': reproduced,
                      'condition_1_rests_on_X01_alone': not reproduced,
                      'X01_shows_a_change': fb['X01_known'] > fh['X01_known'],
                      'new_discard_cases': newdisc, 'conditions': conds, 'PASS': all(conds.values())}
    return res

lit, cor = load(False), load(True)
K28C = dict(BASEKEY, K28=('C', 'not_known'))
K23X = {l: v for l, v in BASEKEY.items() if l != 'K23'}
out = {'key_counts': dict(collections.Counter(g for g, _ in BASEKEY.values())),
       'literal': score(lit, BASEKEY), 'content_corrected': score(cor, BASEKEY),
       'key_K28_as_C': score(cor, K28C), 'key_K23_dropped': score(cor, K23X),
       'row_id_corrections': {'-'.join(k): v for k, v in REMAP.items()}, 'per_case_literal': {}}
for l in list(BASEKEY) + ['X01']:
    out['per_case_literal'][l] = {'group': BASEKEY.get(l, ('X', None))[0], 'key': BASEKEY.get(l, ('X', None))[1],
        **{f'{m}_{a}': [lit[(m, a)][r][l] for r in sorted(lit[(m, a)])] for (m, a) in sorted(lit)}}
# comparison with the orchestrator's scored.json
sj = json.load(open(f'{E}/scored.json')); mism = []
NAMES = {'A_known': 'A_wrong_known', 'A_correct': 'A_correct', 'A_not_known': 'A_not_known', 'A_n': 'A_n', 'B_correct': 'B_correct_known',
         'B_known': 'B_correct_known', 'B_n': 'B_n', 'C_correct': 'C_correct', 'C_n': 'C_n', 'D_correct': 'D_payment_uncertain',
         'D_payment_uncertain': 'D_payment_uncertain', 'D_n': 'D_n', 'BC_uncertain': 'BC_unnecessary_uncertainty',
         'H02_known': 'X01_known', 'H02_n': 'X01_n', 'A1_correct': 'A1_correct', 'A1_known': 'A1_wrong_known', 'A1_n': 'A1_n',
         'A2_correct': 'A2_correct', 'A2_known': 'A2_wrong_known', 'A2_n': 'A2_n'}
for m, v in out['literal'].items():
    for arm in ('base', 'h02'):
        for theirs, mine in NAMES.items():
            if sj[m][arm].get(theirs, 0) != v[arm].get(mine, 0): mism.append([m, arm, theirs, sj[m][arm].get(theirs, 0), v[arm].get(mine, 0)])
        for k in sj[m][arm]:
            if k not in NAMES: mism.append([m, arm, k, sj[m][arm][k], 'no counterpart'])
    for c, val in v['conditions'].items():
        if sj[m]['conditions'].get(c) != val: mism.append([m, 'condition', c, sj[m]['conditions'].get(c), val])
    for k in ('PASS', 'base_reproduced_failure_on_A', 'new_discard_cases'):
        if sj[m][k] != v[k]: mism.append([m, k, sj[m][k], v[k]])
out['mismatches_vs_scored_json'] = mism
json.dump(out, open(f'{E}/sentinel/rescore.json', 'w'), indent=1, sort_keys=True)
print('mismatches vs scored.json:', mism)
for var in ('literal', 'content_corrected', 'key_K28_as_C', 'key_K23_dropped'):
    for m, v in out[var].items():
        print(var, m, 'PASS' if v['PASS'] else 'FAIL', [int(x) for x in v['conditions'].values()], 'reproduced', v['base_reproduced_failure_on_A'])
        for arm in ('base', 'h02'):
            f = v[arm]; print('   ', arm, {k: f[k] for k in ('A_wrong_known', 'A_correct', 'A_not_known', 'A_n', 'B_correct_known', 'BC_unnecessary_uncertainty', 'C_correct', 'D_payment_uncertain', 'X01_known')})
