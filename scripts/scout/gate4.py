#!/usr/bin/env python3
"""SCOUT-4 build gate (prereg §3; no AI, outcome-blind). Picks the 2 pilot projects from SCOUT-2's five reserves.

    python3 -I scripts/scout/gate4.py <SCOUT-2 sample.json> <contests dir> <cache dir> <projects dir> <out gate4.json> <out gate4-log.md>

1. Order: the reserve names sorted, shuffled with random.Random(20261208).
2. In that order, per project (nothing read from its answer key):
   a. project tree: scripts/scout/project_deps.py (SCOUT-1, unchanged) from <contests dir>/<slug> (the clone at the audited
      commit) into <projects dir>/<slug>, unless it is already there;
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


def try_project(p, contests, cache, projd, forge_bin=S.FORGE, deps=True):
    c = p["contest"]
    out = {"contest": c, "steps": []}
    proj = os.path.join(projd, c)
    if not os.path.isdir(proj):
        if not deps:
            out.update(passed=False, failed_step="a", error="no project tree")
            return out
        pj = os.path.join(projd, f".{c}.project.json")
        os.makedirs(projd, exist_ok=True)
        json.dump({k: p.get(k) for k in ("contest", "repository", "commit", "scope", "project_root", "npm_root", "npm_cutoff")},
                  open(pj, "w"))
        cmd = [sys.executable, "-I", os.path.join(HERE, "project_deps.py"), pj, os.path.join(contests, c), cache, proj]
        r = subprocess.run(cmd, capture_output=True, text=True)
        out["steps"].append({"step": "a", "cmd": " ".join(cmd[2:]), "rc": r.returncode})
        if r.returncode != 0:
            out.update(passed=False, failed_step="a", error=S.first_error(r.stdout + r.stderr))
            return out
    rootd = os.path.join(proj, p.get("project_root") or "")
    S.write_harness(rootd)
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
    s2f, contests, cache, projd, outj, outmd = sys.argv[1:7]
    s2 = json.load(open(s2f))
    res = {p["contest"]: p for p in s2["projects"] if p.get("role") == "reserve"}
    seq = order(res)
    S.ensure_svm()
    tried, chosen = [], []
    for c in seq:
        if len(chosen) == PILOT_SIZE:
            break
        r = try_project(res[c], contests, cache, projd)
        tried.append(r)
        if r["passed"]:
            chosen.append(c)
    doc = {"schema": "agentsmith-scout-4-gate/1", "seed": S.SEED, "order": seq, "tried": tried, "pilot": chosen,
           "not_tried": [c for c in seq if c not in [t["contest"] for t in tried]]}
    json.dump(doc, open(outj, "w"), indent=1)
    md = ["# SCOUT-4 build gate log (scripts/scout/gate4.py)", "", f"Seed {S.SEED}. Order: {', '.join(seq)}.", ""]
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
