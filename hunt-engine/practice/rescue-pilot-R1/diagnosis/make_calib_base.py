#!/usr/bin/env python3
"""Calibration (DIAGNOSIS-1 §5a): engine stage0 + stage1 + AI task emit for LW-1 dev case P08 (Renzo 2024-04; replaces Venus Prime, whose scope is only 74.5 KB: TSK, 12 Dec 2026),
on a hardlinked copy of LW-1's built folder (configs de-linked). Same steps as tools/make_base.py."""
import sys, json, shutil, subprocess, time
from pathlib import Path
S = '/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad'
H = f'{S}/wt-integ-1210/hunt-engine'; sys.path.insert(0, H)
from engine.common import Run
from engine import stage0_setup, stage1_static, ai_tasks
from engine.cli import stage
src = Path(f'{S}/lw1-run/tool/work/P08-vuln'); base = Path(f'{S}/calib/renzo')
run = Run(base, {'budget_minutes': 120, 'library': f'{S}/wt-integ-1210/hunt-library', 'name': 'renzo'})
if not run.ws.exists():
    subprocess.run(['cp', '-al', str(src), str(run.ws)], check=True)
    for f in run.ws.iterdir():
        if f.is_file() and not f.name.endswith('.sol'):
            d = f.read_bytes(); f.unlink(); f.write_bytes(d)
    for d in ('out', 'cache'): shutil.rmtree(run.ws / d, ignore_errors=True)
run.deadline = time.time() + 7200; run.cfg['t_static'] = 600
info = stage(run, 'stage0', stage0_setup.run_stage0, run, src)
stage(run, 'stage1', stage1_static.run_stage1, run, info)
s1 = json.load(open(base / 'stage1/summary.json')) if (base / 'stage1/summary.json').exists() else {}
pr = json.load(open(base / 'stage1/promises-selected.json')) if (base / 'stage1/promises-selected.json').exists() else {}
ai_tasks.emit(run, s1.get('protocol_types'), pr.get('checklist'))
print('build_ok', (info or {}).get('build_ok'), 'leads', s1.get('n_leads'), 'scope', len((info or {}).get('scope', [])), flush=True)
