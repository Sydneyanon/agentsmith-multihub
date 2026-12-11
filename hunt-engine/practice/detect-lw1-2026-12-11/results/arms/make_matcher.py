#!/usr/bin/env python3
"""Build blind matcher packet: per case, the key bug + all claims from its 4 runs,
shuffled, labelled by blind run id only; LW-1 wording redacted equally."""
import json, os, re, random
R=os.path.dirname(os.path.abspath(__file__)); S=os.path.dirname(R)
K=json.load(open(f'{S}/lw1-set/KEY.json'))
M=json.load(open(f'{R}/map/MAP.json'))
RED=re.compile(r'lost[-_ ]?write[-_ ]?[ab]?|lost_write|LW-?1',re.I)
red=lambda s: RED.sub('[static-lead]',s) if isinstance(s,str) else s
pos={p['id']:p for p in K['positives']}
os.makedirs(f'{R}/matcher/in',exist_ok=True)
rng=random.Random(20261211); index={}
for case in sorted({k.split('|')[0] for k in M}):
    p=pos[case.split('-')[0]]
    key={k:p.get(k) for k in ('id','contest','finding_id','title','severity','files','contract','functions','field','lost_write_kind','root_cause')}
    claims=[]
    for k,v in M.items():
        if not k.startswith(case+'|'): continue
        f=f"{v['root']}/ai-tasks/review/{v['letter']}/claims.json"
        try: cl=json.load(open(f))
        except Exception as e: cl=[]; index.setdefault('unreadable',[]).append([v['bid'],str(e)])
        for c in cl:
            claims.append({'run':v['bid'],'claim_id':c.get('id'),**{x:red(c.get(x)) for x in ('title','contract','functions','severity','condition','root_cause','test_name')}})
    rng.shuffle(claims)
    json.dump({'case':case,'key_bug':key,'claims':claims},open(f'{R}/matcher/in/{case}.json','w'),indent=1)
    index[case]=len(claims)
json.dump(index,open(f'{R}/matcher/in/INDEX.json','w'),indent=1); print(index)
