#!/usr/bin/env python3
"""SCOUT-4 build gate (prereg §3; no AI, outcome-blind). Picks the 2 pilot projects from SCOUT-2's five reserves.

    python3 -I scripts/scout/gate4.py <SCOUT-2 sample.json> <projects dir> <deps4-lock.json> <out gate4.json> <out gate4-log.md>

SCOUT-4b (errata E3): step a no longer builds the project tree. setup4.py sets every reserve up with deps4.py beforehand (network
only there) and writes deps4-lock.json, which is frozen in prereg-tools.json; step a checks the tree against that lock.

1. Order: the reserve names sorted, shuffled with random.Random(20261208).
2. In that order, per project (nothing read from its answer key):
   a. project tree: set up by deps4.py (setup4.py), and every installed library folder still has the sha256 in the lock;
   b. harness: scout4_lib.write_harness at the project root (adds scout4.toml, lib-scout4/forge-std and empty harness folders;
      edits nothing), compilers linked from the verified tools image (scout4_lib.ensure_svm);
   c. `forge build --offline <every in-scope .sol file>`;
   d. stub test: imports the first in-scope file (sorted) that declares a contract or library, and forge-std's Test; one test
      that asserts true. `forge test --offline --match-path test/scout4/Gate.t.sol` must pass. The stub is then removed.
   A project passes iff a, c and d succeed. The first 2 that pass are the pilot; the rest are not tried.
3. The log records the seed, the order, each project tried, pass or fail, and for a failure the step, the command and the
   error's first line, so the choice can be repeated.
"""
import json
import os
import random
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import deps4 as D  # noqa: E402
import scout4_lib as S  # noqa: E402

PILOT_SIZE = 2


def order(reserves, seed=S.SEED):
    names = sorted(reserves)
    random.Random(seed).shuffle(names)
    return names


def rel_scope(p):
    root = p.get("project_root") or ""
    out = []
    for f in p["scope"]:
        if root and not f.startswith(root.rstrip("/") + "/"):
            continue
        out.append(f[len(root.rstrip("/")) + 1:] if root else f)
    return out


def stub_target(rootd, scope_rel):
    for f in sorted(scope_rel):
        fp = os.path.join(rootd, f)
        if os.path.exists(fp):
            src = open(fp, encoding="utf-8", errors="replace").read()
            if re.search(r"\b(?:abstract\s+)?(?:contract|library)\s+[A-Za-z_]\w*", S.T.strip_comments(src)):
                return f
    return None


STUB = """// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.6.2;
import "forge-std/Test.sol";
import "{target}";
contract Gate is Test {{
    function test_gate() public {{ assertTrue(true); }}
}}
"""


def check_setup(c, proj, lock):
    """step a (errata E3): the project was set up by deps4.py (setup4.py) and every library still matches the frozen lock"""
    e = lock["projects"].get(c)
    if e is None:
        return "not in the setup lock"
    if not e["ok"]:
        return f"setup failed: {e['error']}"
    rec = os.path.join(proj, ".deps4.json")
    if not os.path.exists(rec):
        return "no .deps4.json in the project tree"
    for l in e["libraries"]:
        d = os.path.join(proj, l["path"])
        if not os.path.isdir(d) or D.tree_sha(d) != l["sha256"]:
            return f"library {l['path']} differs from the frozen lock"
    return None


def try_project(p, projd, lock, forge_bin=S.FORGE):
    c = p["contest"]
    out = {"contest": c, "steps": []}
    proj = os.path.join(projd, c)
    err = check_setup(c, proj, lock)
    out["steps"].append({"step": "a", "cmd": "setup (deps4.py) matches deps4-lock.json", "rc": 0 if err is None else 1})
    if err:
        out.update(passed=False, failed_step="a", error=err)
        return out
    rootd = os.path.join(proj, p.get("project_root") or "")
    S.write_harness(rootd)
    out["forge_std"] = "project" if S.project_forge_std(S.read_remappings(rootd)) else "harness"
    scope = [f for f in rel_scope(p) if os.path.exists(os.path.join(rootd, f))]
    rc, log = S.forge(rootd, ["build", "--offline"] + scope, forge_bin=forge_bin)
    out["steps"].append({"step": "c", "cmd": "forge build --offline <%d in-scope files>" % len(scope), "rc": rc})
    if rc != 0:
        out.update(passed=False, failed_step="c", error=S.first_error(log))
        return out
    tgt = stub_target(rootd, scope)
    if not tgt:
        out.update(passed=False, failed_step="d", error="no in-scope file declares a contract or library")
        return out
    stub = os.path.join(rootd, "test", "scout4", "Gate.t.sol")
    open(stub, "w").write(STUB.format(target=tgt))
    rc, log = S.forge(rootd, ["test", "--offline", "--match-path", "test/scout4/Gate.t.sol"], forge_bin=forge_bin)
    os.remove(stub)
    out["steps"].append({"step": "d", "cmd": "forge test --offline --match-path test/scout4/Gate.t.sol", "rc": rc, "stub_import": tgt})
    ok = rc == 0 and "[PASS]" in log
    out.update(passed=ok, failed_step=None if ok else "d", error=None if ok else S.first_error(log))
    return out


def main():
    s2f, projd, lockf, outj, outmd = sys.argv[1:6]
    s2 = json.load(open(s2f))
    lock = json.load(open(lockf))
    res = {p["contest"]: p for p in s2["projects"] if p.get("role") == "reserve"}
    seq = order(res)
    S.ensure_svm()
    tried, chosen = [], []
    for c in seq:
        if len(chosen) == PILOT_SIZE:
            break
        r = try_project(res[c], projd, lock)
        tried.append(r)
        if r["passed"]:
            chosen.append(c)
    doc = {"schema": "agentsmith-scout-4b-gate/1", "lock_sha256": S.sha_file(lockf), "seed": S.SEED, "order": seq, "tried": tried, "pilot": chosen,
           "not_tried": [c for c in seq if c not in [t["contest"] for t in tried]]}
    json.dump(doc, open(outj, "w"), indent=1)
    md = ["# SCOUT-4b build gate log (scripts/scout/gate4.py)", "", f"Seed {S.SEED}. Order: {', '.join(seq)}.", ""]
    for t in tried:
        md.append(f"- **{t['contest']}**: {'PASS' if t['passed'] else 'FAIL at step ' + t['failed_step']}"
                  + (f": `{t['error']}`" if t.get("error") else ""))
        for s in t["steps"]:
            md.append(f"  - step {s['step']}: `{s['cmd']}` -> rc {s['rc']}")
    md += ["", f"Pilot: {', '.join(chosen) or 'none'}. Not tried: {', '.join(doc['not_tried']) or 'none'}."]
    open(outmd, "w").write("\n".join(md) + "\n")
    print(json.dumps({"pilot": chosen, "order": seq}))


if __name__ == "__main__":
    main()
