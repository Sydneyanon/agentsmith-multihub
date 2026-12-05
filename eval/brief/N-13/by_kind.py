import json, sys, collections
cells_p, controls_p = sys.argv[1], sys.argv[2]
c = json.load(open(cells_p)); c = c['cells'] if isinstance(c, dict) else c
ctl = json.load(open(controls_p)); ctl = ctl['controls'] if isinstance(ctl, dict) else ctl
kind = {x['id']: x['kind'].lower() for x in ctl if x.get('included', True)}
cnt = collections.Counter(kind.values())
print('controls per kind', dict(sorted(cnt.items())))
cell = {(x['entry'], x['version'], x['engine']): x for x in c}
for eng in ('structural', 'slither'):
    for k in ('uc-require', 're-guard', 're-transfer', 'ac-guard', 'ar-check'):
        ids = [i for i, kk in kind.items() if kk == k]
        det = [i for i in ids if (v := cell.get((i, 'vulnerable', eng))) and v['state'] == 'ran' and v['outcome'] == 'detected']
        fx = [cell.get((i, 'fixed', eng)) for i in ids]
        ana = [f for f in fx if f and f['state'] == 'ran']
        fa = sum(1 for f in ana if f['outcome'] == 'false-alarm')
        noticed = sum(1 for i in det if (f := cell.get((i, 'fixed', eng))) and f['state'] == 'ran' and f['outcome'] != 'false-alarm')
        print(f"{eng} {k} {len(det)} | {fa}/{len(ana)} | {noticed}/{len(det)}")
