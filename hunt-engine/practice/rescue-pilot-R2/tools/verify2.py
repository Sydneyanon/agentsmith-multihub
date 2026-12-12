#!/usr/bin/env python3
"""R2 verification glue (PREREG: rescue claims -> checker v5 -> hv2.1 --runs 2 -> judge via judge_gate). No model call
except the judge, which goes through judge_gate's limits. Works on a copy of the rescue workspace so the rescue output
stays as the agent left it. Prior claims for the checker's duplicate rule = every claim of the case's base runs (N).
Base claims with no File.sol:N location cannot be keyed by the checker (it refuses to run with them); they are left
out of the prior list and listed in prior-unkeyed.json (the matcher still sees them at grading).
Usage: verify2.py CASE   (writes U/verify2/<case>/: items.json, prior.json, checker.json, hv.json, evidence/, log.txt)"""
import json, shutil, subprocess, sys
from pathlib import Path
sys.argv, _argv = sys.argv[:1], sys.argv[1:]
sys.path.insert(0, str(Path(__file__).resolve().parent)); sys.path.insert(0, str(Path(__file__).resolve().parents[3] / 'tools'))
import pilot2 as P  # noqa: E402
import triage_filters as TF  # noqa: E402

case = _argv[0]
M = P.load_map()
rescue = [(rid, m) for rid, m in M.items() if m['kind'] == 'rescue' and m['case'] == case]
assert len(rescue) == 1, f'{case}: expected one rescue run, found {len(rescue)}'
rrid, rm = rescue[0]
root = Path(rm['root'])
V = P.U / 'verify2' / case
if V.exists():
    sys.exit(f'{V} exists: verification runs once (no retries)')
V.mkdir(parents=True)
log = open(V / 'log.txt', 'w')

prior, unkeyed = [], []
for rid, m in M.items():
    if m['kind'] == 'base' and m['case'] == case:
        try:
            L = json.load(open(Path(m['root']) / 'ai-tasks/review' / m['letter'] / 'claims.json'))
        except Exception as ex:  # noqa: BLE001
            print(f'base {rid}: claims.json unreadable: {ex}', file=log); L = []
        for i, c in enumerate(L if isinstance(L, list) else []):
            c = dict(c) if isinstance(c, dict) else {'title': str(c)}
            c['item_id'] = f"N-{rid}-{c.get('id') or c.get('item_id') or i}"
            (prior if TF.claim_key(c) else unkeyed).append(c)
json.dump(prior, open(V / 'prior.json', 'w'), indent=1)
json.dump(unkeyed, open(V / 'prior-unkeyed.json', 'w'), indent=1)

try:
    items = json.load(open(root / 'ai-tasks/triage/claims.json'))
    assert isinstance(items, list)
except Exception as ex:  # noqa: BLE001
    print(f'rescue claims.json unreadable: {ex}', file=log); items = []
for it in items:
    it['item_id'] = f"{rrid}-{it.get('item_id')}"
json.dump(items, open(V / 'items.json', 'w'), indent=1)
summary = {'case': case, 'rescue_rid': rrid, 'claims': len(items), 'prior': len(prior), 'prior_unkeyed': len(unkeyed)}
if not items:
    json.dump([], open(V / 'checker.json', 'w')); json.dump([], open(V / 'hv.json', 'w'))
    (V / 'summary.json').write_text(json.dumps(summary, indent=1)); print(json.dumps(summary)); sys.exit(0)

ws = V / 'ws'
shutil.copytree(root / 'workspace', ws, symlinks=True, ignore=shutil.ignore_patterns('out', 'cache'))
cj = P.U / 'frozen2' / case / 'case.json'
r = subprocess.run([sys.executable, str(P.H / 'tools/triage_filters.py'), '--case', str(cj), '--items', str(V / 'items.json'),
                    '--claims', str(V / 'prior.json'), '--workspace', str(ws), '--out', str(V / 'checker.json')],
                   capture_output=True, text=True)
print('checker rc', r.returncode, r.stdout[-3000:], r.stderr[-3000:], file=log)
if r.returncode != 0:
    summary['checker_error'] = r.stderr[-500:]
    (V / 'summary.json').write_text(json.dumps(summary, indent=1)); print(json.dumps(summary)); sys.exit(1)
chk = json.load(open(V / 'checker.json'))
summary['checker'] = {s: sum(1 for v in chk if v['status'] == s) for s in sorted({v['status'] for v in chk})}
r = subprocess.run([sys.executable, str(P.H / 'tools/harm_verifier_v2.py'), '--case', str(cj), '--workspace', str(ws),
                    '--items', str(V / 'items.json'), '--verdicts', str(V / 'checker.json'), '--out', str(V / 'hv.json'),
                    '--evidence-dir', str(V / 'evidence'), '--runs', '2',
                    '--judge-cmd', f"{sys.executable} {Path(__file__).resolve().parent / 'judge_gate.py'} {{pack}}"],
                   capture_output=True, text=True)
print('hv rc', r.returncode, r.stdout[-3000:], r.stderr[-3000:], file=log)
if r.returncode == 0:
    hv = json.load(open(V / 'hv.json'))
    summary['hv'] = {s: sum(1 for v in hv if v['status'] == s) for s in sorted({v['status'] for v in hv})}
else:
    summary['hv_error'] = r.stderr[-500:]
(V / 'summary.json').write_text(json.dumps(summary, indent=1))
print(json.dumps(summary))
