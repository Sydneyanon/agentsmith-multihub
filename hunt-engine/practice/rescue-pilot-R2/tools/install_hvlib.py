"""DEVIATION-3 (R2): put the frozen helper library at test/hvlib/HVLib.sol in each frozen reference workspace, re-freeze
its manifest and update case.json's manifest_sha256. This matches the hv2 design (tests/test_harm_verifier_v2.py builds
the workspace with the library before --freeze). Run once per case, before any rescue run.
Usage: install_hvlib.py CASE"""
import hashlib, json, shutil, subprocess, sys
from pathlib import Path
H = Path(__file__).resolve().parents[3]
U = H.parent.parent / 'unseen1'
LIB, PIN = H / 'tools/hvlib/HVLib.sol', '458f6d1f66c779b560a4e111786a8b82820b25b7f5a72c461b19fd8fcbaffaf2'
sha = lambda p: hashlib.sha256(open(p, 'rb').read()).hexdigest()
assert sha(LIB) == PIN, 'HVLib.sol does not match its pinned sha256'
case = sys.argv[1]
F = U / 'frozen2' / case
ws = F / 'ws_ref'
(ws / 'test/hvlib').mkdir(parents=True, exist_ok=True)
shutil.copy(LIB, ws / 'test/hvlib/HVLib.sol')
old = sha(F / 'manifest.json')
subprocess.run([sys.executable, str(H / 'tools/triage_filters.py'), '--freeze', str(ws), '--out', str(F / 'manifest.json')],
               check=True)
m = json.load(open(F / 'manifest.json'))
assert 'test/hvlib/HVLib.sol' in m, 'library not in manifest'
cj = json.load(open(F / 'case.json'))
cj['manifest_sha256'] = sha(F / 'manifest.json')
(F / 'case.json').write_text(json.dumps(cj, indent=1))
print(json.dumps({'case': case, 'manifest_old': old, 'manifest_new': cj['manifest_sha256'], 'files': len(m)}))
