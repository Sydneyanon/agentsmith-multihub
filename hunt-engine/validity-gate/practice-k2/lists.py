"""Sort K2 claims into CERTAIN / PROBABLE / LEADS per PREREG.md (gate v3 rule 4; precedent check OFF).
  python3 lists.py <verdicts_dir>   -> writes lists.json there (before and after the strengthening round)"""
import json, sys, os
D = sys.argv[1]
def load(name):
    return {c['id']: c for c in json.load(open(os.path.join(D, name)))['claims']}
r1 = {j: load(f'{j}.json') for j in ('opus', 'fable')}
r2 = {j: (load(f'{j}-round2.json') if os.path.exists(os.path.join(D, f'{j}-round2.json')) else {}) for j in ('opus', 'fable')}
ids = sorted(r1['opus'])
def verdicts(after):
    return {j: {i: (r2[j].get(i) if after and i in r2[j] else r1[j][i]) for i in ids} for j in ('opus', 'fable')}
def sort(V):
    out = {}
    for i in ids:
        o, f = V['opus'][i], V['fable'][i]
        valid = [j for j, c in (('opus', o), ('fable', f)) if c['c5']['verdict'] == 'VALID']
        fails = [f"{j} c{k} FAIL" for j, c in (('opus', o), ('fable', f)) for k in (1, 2, 3) if c[f'c{k}']['verdict'] == 'FAIL']
        nc = [s for c in (o, f) for s in (c['c3'].get('sources_not_checked') or [])]
        border = [j for j, c in (('opus', o), ('fable', f)) if c['c5'].get('severity_borderline')]
        dup = [f"{j}: duplicate of {c['c4']['duplicate_of']}" for j, c in (('opus', o), ('fable', f))
               if c['c4'].get('duplicate_of') and c['c4'].get('keep') not in (i, None)]
        if len(valid) == 2 and not (fails or nc or border or dup):
            lst, doubt = 'CERTAIN', ''
        elif len(valid) == 2:
            lst, doubt = 'PROBABLE', '; '.join(fails + [f'not checked: {s}' for s in nc] + [f'{j}: severity borderline' for j in border] + dup)[:200]
        elif len(valid) == 1:
            other = 'fable' if valid[0] == 'opus' else 'opus'
            oc = V[other][i]['c5']
            lst, doubt = 'PROBABLE', f"{other}: {oc['verdict']}; " + (oc.get('evidence_ask') or oc.get('no_test_can_change') or oc.get('why') or '')[:160]
        else:
            lst, doubt = 'LEADS', f"opus {o['c5']['verdict']}, fable {f['c5']['verdict']}"
        out[i] = {'list': lst, 'doubt': doubt, 'opus': o['c5']['verdict'], 'fable': f['c5']['verdict'],
                  'precedents': 'skipped: precedent check off for this run'}
    return out
res = {'before_round': sort(verdicts(False)), 'after_round': sort(verdicts(True))}
for k in list(res):
    res[k + '_counts'] = {l: [i for i, v in res[k].items() if v['list'] == l] for l in ('CERTAIN', 'PROBABLE', 'LEADS')}
json.dump(res, open(os.path.join(D, 'lists.json'), 'w'), indent=1)
print(json.dumps({k: v for k, v in res.items() if k.endswith('counts')}, indent=1))
