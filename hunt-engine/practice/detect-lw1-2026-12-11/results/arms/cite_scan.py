#!/usr/bin/env python3
"""Find every reviewer item that cites an LW-1 lead (protocol item 6). Scans both arms;
the current arm is a control (it never saw the leads, so hits there are coincidental field overlap)."""
import json,os,re,collections
S='/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad'
M=json.load(open('map/MAP.json')); out=[]
def leads(case):
    f=f'{S}/lw1-run/tool/{case}.r1.json'
    return json.load(open(f)) if os.path.exists(f) else []
for k,v in M.items():
    case,arm,r=k.split('|'); L=leads(case)
    for kind in ('claims','seen-low','dropped'):
        f=f"{v['root']}/ai-tasks/review/{v['letter']}/{kind}.json"
        try: items=json.load(open(f))
        except Exception: continue
        if isinstance(items,dict): items=items.get('items',list(items.values()))
        for it in items:
            t=json.dumps(it)
            why=[]
            if re.search(r'lost[-_ ]?write',t,re.I): why.append('mentions lost_write')
            for l in L:
                fld=l['field'].split('.')[-1].split('[')[0]
                base=os.path.basename(l['file'])
                if re.search(r'\b'+re.escape(fld)+r'\b',t) and (base in t or (l['function'] and l['function'] in t)):
                    why.append(f"field {l['field']} @ {base}:{l['line']} ({l['kind']}/{l['confidence']})")
            if why: out.append(dict(case=case,arm=arm,run=v['bid'],kind=kind,id=it.get('id') if isinstance(it,dict) else None,
                                    title=(it.get('title') or it.get('summary') or '')[:160] if isinstance(it,dict) else str(it)[:160],why=sorted(set(why))))
json.dump(out,open('replay/CITES.json','w'),indent=1)
c=collections.Counter((o['arm'],o['kind']) for o in out); print(c)
for o in out:
    if o['arm']=='lw1': print(o['case'],o['run'],o['kind'],o['id'],'|',o['title'][:90],'|',o['why'][:2])
