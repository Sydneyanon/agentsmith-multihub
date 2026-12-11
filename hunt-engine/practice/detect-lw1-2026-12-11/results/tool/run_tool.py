#!/usr/bin/env python3
"""Runs the frozen LW-1 tool on every positive, fixed version and codebase control (on copies), twice, and records raw output."""
import json, subprocess, shutil, os, time, sys, hashlib
S='/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad'
SET=f'{S}/lw1-set'; TOOL=f'{S}/wt-integ-1210/hunt-engine/practice/detect-lw1-2026-12-11/candidate/lost_write.py'; OUT=f'{S}/lw1-run/tool'
k=json.load(open(f'{SET}/KEY.json'))
jobs=[]
for p in k['positives']:
    jobs.append((p['id']+'-vuln', p['local_clone']))
    fc=p.get('fixed_commit')
    if isinstance(fc,dict) and fc.get('local_clone'): jobs.append((p['id']+'-fixed', fc['local_clone']))
for c in k['codebase_controls']: jobs.append((c['id'], c['local_clone']))
seen={}
res={}
for name, rel in jobs:
    w=f'{OUT}/work/{name}'
    if not os.path.exists(w): shutil.copytree(f'{SET}/{rel}', w, symlinks=True, ignore=shutil.ignore_patterns('.git'))
    sub={'C02':'contracts','C04':'juice-buyback','P02-vuln':'contracts'}.get(name)
    tw=f'{w}/{sub}' if sub else w
    outs=[]
    for r in (1,2):
        t=time.time(); pr=subprocess.run([sys.executable, TOOL, tw, '--out', f'{OUT}/{name}.r{r}.json'], capture_output=True, text=True, timeout=1800)
        outs.append({'rc':pr.returncode,'sec':round(time.time()-t,1),'stderr_tail':pr.stderr[-600:]})
    h=[hashlib.sha256(open(f'{OUT}/{name}.r{r}.json','rb').read()).hexdigest() if os.path.exists(f'{OUT}/{name}.r{r}.json') else None for r in (1,2)]
    res[name]={'src':rel,'target':tw,'runs':outs,'identical':h[0]==h[1] and h[0] is not None,'leads':len(json.load(open(f'{OUT}/{name}.r1.json'))) if h[0] else None}
    print(name, res[name]['runs'][0]['rc'], res[name]['runs'][0]['sec'], res[name]['leads'], res[name]['identical'], flush=True)
json.dump(res, open(f'{OUT}/RUNS.json','w'), indent=1)
