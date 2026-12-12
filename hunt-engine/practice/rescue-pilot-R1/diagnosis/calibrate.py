#!/usr/bin/env python3
"""DIAGNOSIS-1 §5a calibration, approved by TSK 12 Dec 2026: one Opus first-pass reviewer (lens A) on LW-1 dev case
P08 (Renzo 2024-04; Venus Prime replaced by TSK's choice, 12 Dec 2026: its scope is only 74.5 KB), same run-folder assembly as tools/pilot.py base runs, plus the code map and MAP-PREAMBLE.txt,
under runner v2. Approved limits: 300K new tokens, US$12. No grading, no answer key, no checker or judge.

  calibrate.py prepare   build the run folder and the code map (free)
  calibrate.py launch    the single paid run (refuses if a run already started)
"""
import json, shutil, subprocess, sys, time
from pathlib import Path

S = Path('/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad')
H = S / 'wt-integ-1210/hunt-engine'; R1 = Path(__file__).resolve().parent.parent
BASE = S / 'calib/renzo'; ROOT = S / 'calib/run-A'; OPS = S / 'calib/ops'
SLITHER_PY = '/root/.local/share/uv/tools/slither-analyzer/bin/python'
LIMITS = ['--model', 'opus', '--cap-new', '300000', '--budget-usd', '12', '--price', '4,5,0.2,20',
          '--cap-processed', '8000000', '--compact-window', '160000', '--peak-backstop', '220000',
          '--max-seconds', '3600']
sys.path.insert(0, str(R1 / 'tools'))
import pilot  # noqa: E402  (copy_ws, fill, LENS: the frozen pilot's own helpers)


def prepare():
    if ROOT.exists():
        sys.exit('run folder exists')
    ROOT.mkdir(parents=True)
    for sub in ('stage0', 'stage1', 'ai-tasks'):
        shutil.copytree(BASE / sub, ROOT / sub)
    for f in (ROOT / 'ai-tasks').rglob('*.md'):
        f.write_text(f.read_text().replace(str(BASE), str(ROOT)))
    (ROOT / 'ai-tasks/review/A').mkdir(parents=True, exist_ok=True)
    (ROOT / 'ai-tasks/review/similar-patterns.json').write_text('[]')
    pilot.copy_ws(BASE / 'workspace', ROOT / 'workspace')
    r = subprocess.run([SLITHER_PY, str(H / 'tools/codemap.py'), '.', '--scope', str(BASE / 'stage1/scope.json'),
                        '--out', str(ROOT / 'codemap')], cwd=BASE / 'workspace', capture_output=True, text=True)
    # mapped from the base workspace: it holds forge's build output, which the run copy (like the pilot's) leaves out
    shutil.rmtree(BASE / 'workspace/crytic-export', ignore_errors=True)
    print(r.stdout.strip().splitlines()[-1] if r.returncode == 0 else r.stderr[-2000:])
    pre = (R1 / 'diagnosis/MAP-PREAMBLE.txt').read_text().split('\n', 2)[2]  # drop the "PROPOSED" header lines
    prompt = pilot.fill((R1 / 'prompts/WRAPPER-R1.txt').read_text(), LETTER='A', LENS=pilot.LENS['A'], ROOT=ROOT)
    prompt = prompt.rstrip('\n') + '\n\n' + pilot.fill(pre, ROOT=ROOT)
    OPS.mkdir(parents=True, exist_ok=True)
    (OPS / 'prompt.txt').write_text(prompt)
    print('prepared', ROOT)


def launch():
    if (OPS / 'out').exists():
        sys.exit('a calibration run already started: no re-run without TSK')
    (OPS / 'ledger.jsonl').open('a').write(json.dumps({'ev': 'start', 't': time.time(), 'limits': LIMITS}) + '\n')
    subprocess.run([sys.executable, str(H / 'tools/capped_agent_v2.py'), '--root', str(ROOT),
                    '--prompt-file', str(OPS / 'prompt.txt'), '--guard', str(H / 'tools/iso_guard.py'),
                    '--guard-log', str(OPS / 'guard/guard.log'), '--out', str(OPS / 'out'), *LIMITS])
    s = json.load(open(OPS / 'out/summary.json'))
    (OPS / 'ledger.jsonl').open('a').write(json.dumps({'ev': 'done', 't': time.time(), **{
        k: s.get(k) for k in ('stop', 'peak_context', 'new_tokens', 'processed_tokens', 'requests', 'tool_calls',
                              'compactions', 'cost_usd', 'est_usd', 'seconds')}}) + '\n')


if __name__ == '__main__':
    {'prepare': prepare, 'launch': launch}[sys.argv[1]]()
