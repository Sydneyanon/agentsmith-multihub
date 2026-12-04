import json, os, sys, glob, hashlib
sys.path.insert(0, os.path.dirname(__file__)); from flatten import flatten
R = os.path.expanduser('~/.cache/agentsmith-library/recovered'); OUT = sys.argv[1]; os.makedirs(f'{OUT}/flat', exist_ok=True)
idx = []
for base in sorted(glob.glob(f'{R}/dfhl-*/*/')):
    eid = base.rstrip('/').split('/')[-2]; tag = base.rstrip('/').split('/')[-1]; meta = json.load(open(f'{base}/meta.json'))
    r, err = flatten(base)
    row = {'entry': eid, 'target': tag, 'role': meta['role'], 'match': meta['match'], 'spdx': meta['spdx'], 'url': meta['url']}
    if err: row['error'] = err
    else:
        p = f'{OUT}/flat/{eid}__{tag}.sol'; open(p, 'w').write(r['text'])
        row.update(path=p, sha256=hashlib.sha256(r['text'].encode()).hexdigest(), contract=r['contract'], compiler=r['compiler'], files_used=r['files_used'], unresolved_imports=r['unresolved_imports'])
    idx.append(row)
json.dump(idx, open(f'{OUT}/flat-index.json', 'w'), indent=1); print(len(idx), sum('error' in x for x in idx), sum(bool(x.get('unresolved_imports')) for x in idx))
