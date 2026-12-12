#!/usr/bin/env python3
"""Pilot R1: engine stage0 + stage1 + AI task emit per case, on a hardlinked copy of the built source (configs de-linked)."""
import sys, os, json, shutil, subprocess, time
S='/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad'
H=f'{S}/wt-integ-1210/hunt-engine'; sys.path.insert(0,H)
from pathlib import Path
from engine.common import Run
from engine import stage0_setup, stage1_static, ai_tasks
from engine.cli import stage
SRC={'sukukfi':'2025-11-sukukfi','bitvault':'2025-04-bitvault/contracts','hybra':'2025-10-hybra-finance/ve33'}
def delink(ws):
    for f in ws.iterdir():
        if f.is_file() and not f.name.endswith('.sol'):
            d=f.read_bytes(); f.unlink(); f.write_bytes(d)
for case in sys.argv[1:]:
    src=Path(f'{S}/unseen1/src/{SRC[case]}')
    base=Path(f'{S}/unseen1/base/{case}')
    if (base/'stage1/static-leads.json').exists(): print(case,'exists'); continue
    run=Run(base, {'budget_minutes':120,'library':f'{S}/wt-integ-1210/hunt-library','name':case})
    if not run.ws.exists():
        subprocess.run(['cp','-al',str(src),str(run.ws)],check=True); delink(run.ws)
        for d in ('out','cache'): shutil.rmtree(run.ws/d, ignore_errors=True)
    run.deadline=time.time()+7200; run.cfg['t_static']=600
    info=stage(run,'stage0',stage0_setup.run_stage0,run,src)
    stage(run,'stage1',stage1_static.run_stage1,run,info)
    s1=json.load(open(base/'stage1/summary.json')) if (base/'stage1/summary.json').exists() else {}
    pr=json.load(open(base/'stage1/promises-selected.json')) if (base/'stage1/promises-selected.json').exists() else {}
    ai_tasks.emit(run, s1.get('protocol_types'), pr.get('checklist'))
    print(case, 'build_ok', (info or {}).get('build_ok'), 'leads', s1.get('n_leads'), 'scope', len((info or {}).get('scope',[])), flush=True)
