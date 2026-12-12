#!/usr/bin/env python3
"""R2 copy of R1 freeze_case.py (paths runs2, frozen2; otherwise unchanged). Freeze one case from its harness run: copy the harness files, build a reference workspace exactly
as pilot.py builds a rescue workspace, check test_deploy_ref and the oracle sanity test, freeze the manifest, write
case.json. Usage: freeze_case.py CASE HARNESS_RID"""
import hashlib, json, re, shutil, subprocess, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import pilot2 as pilot  # noqa: E402

case, hrid = sys.argv[1], sys.argv[2]
U, H = pilot.U, pilot.H
hroot = pilot.RUNS / hrid
F = U / 'frozen2' / case
if F.exists():
    shutil.rmtree(F)
F.mkdir(parents=True)
hx = json.load(open(hroot / 'harness.json'))
FILES = ('Defaults.sol', 'DeployRef.t.sol', 'HarmOracle.sol', 'OracleSanity.t.sol')
for f in FILES:
    shutil.copy(hroot / 'workspace/test/triage' / f, F / f)
shutil.copy(hroot / 'harness.json', F / 'harness.json')
scope = json.load(open(U / 'base' / case / 'stage1/scope.json'))
(F / 'scope.json').write_text(json.dumps(scope, indent=1))

ws = F / 'ws_ref'
pilot.copy_ws(U / 'base' / case / 'workspace', ws)
(ws / 'test/triage').mkdir(parents=True, exist_ok=True)
for f in FILES:
    shutil.copy(F / f, ws / 'test/triage' / f)
env = dict(FOUNDRY_TEST='test/triage', FOUNDRY_OFFLINE='true', PATH='/root/.foundry/bin:/usr/bin:/bin')
r = subprocess.run(['/root/.foundry/bin/forge', 'test', '--offline', '--match-path', 'test/triage/*', '-vv'],
                   cwd=ws, env=env, capture_output=True, text=True)
(F / 'harness-check.txt').write_text(r.stdout[-20000:] + r.stderr[-5000:])
dep = re.search(r'\[PASS\] test_deploy_ref\(\)', r.stdout) is not None
harm = re.findall(r'HARM:\s*(\d+)', r.stdout); val = re.findall(r'VALUE:\s*(\d+)', r.stdout)
sanity = r.returncode == 0 and bool(harm) and all(h == '0' for h in harm) and bool(val) and all(int(v) > 0 for v in val)
shutil.rmtree(ws / 'out', ignore_errors=True); shutil.rmtree(ws / 'cache', ignore_errors=True)
subprocess.run([sys.executable, str(H / 'tools/triage_filters.py'), '--freeze', str(ws), '--out', str(F / 'manifest.json')], check=True)

readme = ''
for p in sorted(ws.glob('README*.md')):
    readme += p.read_text(errors='replace') + '\n'
m = re.search(r'(^#+[^\n]*(known issue|publicly known)[^\n]*\n.*?)(?=^#{1,2} [^#]|\Z)', readme, re.I | re.M | re.S)
known = m.group(1) if m else ''
if (ws / 'KNOWN_ISSUES.md').exists():
    known += '\n' + (ws / 'KNOWN_ISSUES.md').read_text(errors='replace')
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
cj = {'case': case, 'workspace': '<rescue run root>/workspace', 'in_scope_contracts': hx['in_scope_contracts'],
      'routine': hx.get('routine', []), 'dust_bps': 1, 'exclusion_text': known, 'trust_text': '',
      'deploy_ref': {'test_file': 'test/triage/DeployRef.t.sol', 'test_name': 'test_deploy_ref'},
      'notes': f'Frozen by the operator from harness run {hrid} (blind to the key) before any rescue run.',
      'agent_dir': 'test/triage', 'manifest_file': 'manifest.json', 'manifest_sha256': sha(F / 'manifest.json'),
      'oracle_file': 'HarmOracle.sol', 'oracle_sha256': sha(F / 'HarmOracle.sol'), 'env_allow': hx.get('env_allow', {}),
      'min_harm_abs': int(hx.get('min_harm_abs') or 0), 'min_harm_bps': int(hx.get('min_harm_bps') or 10)}
(F / 'case.json').write_text(json.dumps(cj, indent=1))
print(json.dumps({'case': case, 'deploy_ref_pass': dep, 'oracle_sanity_ok': sanity, 'harm': harm, 'value': val,
                  'known_issues_chars': len(known), 'in_scope': len(cj['in_scope_contracts'])}))
