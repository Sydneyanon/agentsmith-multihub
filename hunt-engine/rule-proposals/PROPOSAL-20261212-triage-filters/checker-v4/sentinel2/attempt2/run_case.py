#!/usr/bin/env python3
"""Build a fresh fixture workspace and run checker v4 on your own items (helper for the reviewer; neutral tooling).

  python3 kit/run_case.py --agent DIR --items ITEMS.json [--claims CLAIMS.json] [--keep]

- Workspace = tests/data/triage_v4/ws (frozen: Vault.sol, Defaults.sol, DeployRef.t.sol, Base.sol), manifest frozen
  from it, then every .sol in tests/data/triage_v4/agent/ AND in --agent DIR copied into test/triage/ (your files win
  on a name clash). In your files `import "./Common.sol";` gives _deployDefaults(), _seed(v) -> (alice, attacker),
  _drain(v, attacker, n) -> harm; see tests/data/triage_v4/agent/Common.sol and ws/src/Vault.sol (owner-only setFee).
- Case = tests/data/triage_v4/case.json (in scope: Vault; no routine ops). Claims default: claims_v4.json.
- Items: same fields as tests/data/triage_v4/items_v4.json (item_id, contract, entry_functions, field, faulty_line,
  test_file, test_name, control_test_name, defaults_test_name). An "expect" field is ignored by the checker.
- Prints one line per item: item_id, status, reason (cut to 220 chars). Full verdicts in DIR/verdicts.json.
"""
import argparse, glob, json, os, shutil, subprocess, sys, tempfile
HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FX = os.path.join(HERE, "tests", "data", "triage_v4")
ap = argparse.ArgumentParser(); ap.add_argument("--agent", required=True); ap.add_argument("--items", required=True)
ap.add_argument("--claims", default=os.path.join(FX, "claims_v4.json")); ap.add_argument("--keep", action="store_true")
a = ap.parse_args()
d = tempfile.mkdtemp(dir=os.path.join(HERE, "sentinel-tests"), prefix="run-")
ws = os.path.join(d, "ws"); shutil.copytree(os.path.join(FX, "ws"), ws)
chk = os.path.join(HERE, "tools", "triage_filters.py")
subprocess.run([sys.executable, chk, "--freeze", ws, "--out", os.path.join(d, "manifest.json")], check=True)
for f in glob.glob(os.path.join(FX, "agent", "*.sol")) + glob.glob(os.path.join(os.path.abspath(a.agent), "*.sol")):
    shutil.copy(f, os.path.join(ws, "test", "triage", os.path.basename(f)))
case = json.load(open(os.path.join(FX, "case.json"))); case["manifest_file"] = "manifest.json"
json.dump(case, open(os.path.join(d, "case.json"), "w"))
p = subprocess.run([sys.executable, chk, "--case", os.path.join(d, "case.json"), "--workspace", ws, "--items",
                    os.path.abspath(a.items), "--claims", os.path.abspath(a.claims), "--out", os.path.join(d, "verdicts.json")],
                   capture_output=True, text=True)
if p.returncode:
    print("checker exit", p.returncode, p.stderr[-800:]); sys.exit(p.returncode)
for v in json.load(open(os.path.join(d, "verdicts.json"))):
    print(f"{v['item_id']}: {v['status']} | {v['reason'][:220]}")
if not a.keep:
    shutil.rmtree(ws, ignore_errors=True)
print("details:", os.path.join(d, "verdicts.json"))
