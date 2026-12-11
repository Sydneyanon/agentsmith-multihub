#!/usr/bin/env python3
"""Operator replay of every reviewer test (both arms, identical procedure).
Usage: replay.py <bid>...  -> replay/<bid>.json"""
import json, os, subprocess, sys, shutil, glob, time
R=os.path.dirname(os.path.abspath(__file__)); FORGE='/root/.foundry/bin/forge'
M={v['bid']:dict(v,key=k) for k,v in json.load(open(f'{R}/map/MAP.json')).items()}
T0=os.path.getmtime(f'{R}/map/wave1-start.txt')
def run(ws,L,ffi):
    env=dict(os.environ,FOUNDRY_TEST=f'test/review{L}')
    cmd=[FORGE,'test','--offline','--match-path',f'test/review{L}/*','--json']+(['--ffi'] if ffi else [])
    p=subprocess.run(cmd,cwd=ws,env=env,capture_output=True,text=True,timeout=1200)
    return p
for bid in sys.argv[1:]:
    v=M[bid]; L=v['letter']; root=v['root']; ws=f'{root}/workspace'
    out={'bid':bid,'case':v['key'],'letter':L}
    td=f'{ws}/test/review{L}'; cp=f'{root}/ai-tasks/review/{L}/test'
    out['test_dir_present']=os.path.isdir(td)
    if not os.path.isdir(td) and os.path.isdir(cp):
        shutil.copytree(cp,td); out['restored_from_copy']=True
    # source integrity: any non-test .sol modified after wave-1 start
    mod=[]
    for f in glob.glob(f'{ws}/**/*.sol',recursive=True):
        rel=os.path.relpath(f,ws)
        if rel.startswith(f'test/review'): continue
        if os.path.getmtime(f)>T0: mod.append(rel)
    out['modified_sources']=sorted(mod)
    t=time.time(); p=run(ws,L,False); ffi=False
    txt=p.stdout+p.stderr
    if p.returncode!=0 and ('ffi' in txt.lower()):
        p=run(ws,L,True); ffi=True; txt=p.stdout+p.stderr
    out['ffi']=ffi; out['rc']=p.returncode; out['secs']=round(time.time()-t)
    res={}
    try:
        j=json.loads(p.stdout[p.stdout.index('{'):])
        for suite,s in j.items():
            for tn,tr in s.get('test_results',{}).items():
                res[f"{suite.split(':')[-1]}::{tn.split('(')[0]}"]=tr.get('status')
    except Exception as e:
        out['parse_error']=str(e); out['tail']=txt[-3000:]
    out['tests']=res
    json.dump(out,open(f'{R}/replay/{bid}.json','w'),indent=1)
    for d in ('out','cache'): shutil.rmtree(f'{ws}/{d}',ignore_errors=True)
    print(bid,v['key'],'rc',p.returncode,'ffi',ffi,'pass',sum(1 for x in res.values() if x=='Success'),'/',len(res),'mod',len(mod))
