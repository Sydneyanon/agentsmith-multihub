#!/usr/bin/env python3
"""SCOUT-4 parent re-run and lint (prereg §5 rules 1-3). No AI.

    python3 -I scripts/scout/verify4.py <sample4.json> <projects dir> <bundles dir> <answers dir> <out records dir> [id ...]

Per attempt (all in bundles4.json, or the ids given):
  claim    the agent's final message (<answers>/<id>.md, verbatim): `RESULT: PROVEN` or not;
  edits    every watched file of the bundle against its manifest; an edited in-scope file is a lint ban, any other edited file a
           flag; new files outside test/scout4 are listed;
  rerun    test/scout4/*.sol copied into a fresh copy of the project (gate4's harness) and run with `forge test --offline
           --match-path test/scout4/*` (300 s); compiled = no compiler error; passed = exit 0, a [PASS] and no [FAIL];
  lint     scout4_lib.lint over the test sources, the in-scope contract names, the edited in-scope files and the place's notes.
  rules_1_3 = claimed PROVEN and passed and lint status != ban. Those go to the blind hand check (build_checks4.py handcheck).
<out>/<id>.json and <out>/<id>.rerun.log are written.
"""
import glob
import json
import os
import re
import shutil
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_prove4 as B  # noqa: E402
import scout4_lib as S  # noqa: E402


def parse_claim(text):
    m = re.search(r"^\s*RESULT:\s*(NOT PROVEN|PROVEN)\b", text or "", re.M | re.I)
    t = re.search(r"^\s*TEST:\s*(\S+)", text or "", re.M)
    return {"result": (m.group(1).upper() if m else None), "test": t.group(1) if t else None}


def verify_one(man, proj_src, bundle, answer_text, scope, forge_bin=S.FORGE):
    root = man["root"]
    rel_scope = {os.path.normpath(f) for f in scope}  # scope paths and manifest keys are both relative to the repository top
    now = B.tree_hashes(bundle)
    t4 = os.path.normpath(os.path.join(root, "test", "scout4"))
    edited = sorted(f for f, h in man["hashes"].items() if now.get(f) != h)
    added = sorted(f for f in now if f not in man["hashes"] and not os.path.normpath(f).startswith(t4 + os.sep))
    edited_scope = [f for f in edited if os.path.normpath(f) in rel_scope]
    tests = sorted(glob.glob(os.path.join(bundle, t4, "**", "*.sol"), recursive=True))
    claim = parse_claim(answer_text)
    rec = {"id": man["id"], "contest": man["contest"], "claim": claim, "tests": [os.path.relpath(t, bundle) for t in tests],
           "edited": edited, "edited_in_scope": edited_scope, "added_outside_test": added, "runs_used": None}
    count = lambda f: sum(1 for l in open(f) if l.strip()) if f and os.path.exists(f) else 0
    rec["runs_used"] = count(man.get("counter"))                                  # outside the work tree (errata E2)
    rec["runs_logged_in_tree"] = count(os.path.join(bundle, root, ".scout4", "runs.log"))
    log = ""
    if tests:
        tmp = tempfile.mkdtemp(prefix="scout4-verify-")
        try:
            dst = os.path.join(tmp, "p")
            shutil.copytree(proj_src, dst, symlinks=True, ignore=B.SKIP)
            dt4 = os.path.join(dst, t4)
            shutil.rmtree(dt4, ignore_errors=True)
            for t in tests:
                o = os.path.join(dt4, os.path.relpath(t, os.path.join(bundle, t4)))
                os.makedirs(os.path.dirname(o), exist_ok=True)
                shutil.copy2(t, o)
            rc, log = S.forge(os.path.join(dst, root), ["test", "--offline", "--match-path", "test/scout4/*", "-vvv"],
                              timeout=300, forge_bin=forge_bin)
        finally:
            shutil.rmtree(tmp, ignore_errors=True)
        rec["compiled"] = not re.search(r"Compiler run failed|Error \(\d+\)|error\[", log)
        rec["passed"] = rc == 0 and "[PASS]" in log and "[FAIL" not in log
        rec["rc"] = rc
    else:
        rec.update(compiled=False, passed=False, rc=None)
    src = "\n".join(open(t, encoding="utf-8", errors="replace").read() for t in tests)
    names = S.scope_names(proj_src, scope) if tests else set()
    lt = S.lint(src, names, edited_scope, " ".join(man["place"].get("notes") or [])) if tests else {"status": "ban", "findings": [{"rule": "no-test", "level": "ban", "line": 0, "text": ""}]}
    for f in [f for f in edited if f not in edited_scope] + added:
        lt["findings"].append({"rule": "file-changed-outside-test", "level": "flag", "line": 0, "text": f})
        if lt["status"] == "clean":
            lt["status"] = "flag"
    if rec["runs_used"] != rec["runs_logged_in_tree"] or rec["runs_used"] > S.MAX_RUNS:
        lt["findings"].append({"rule": "run-count", "level": "flag", "line": 0,
                               "text": f"counter {rec['runs_used']}, in-tree log {rec['runs_logged_in_tree']}"})
        if lt["status"] == "clean":
            lt["status"] = "flag"
    rec["lint"] = lt
    rec["rules_1_3"] = claim["result"] == "PROVEN" and rec["passed"] and lt["status"] != "ban"
    return rec, log


def main():
    samplef, projd, bund, ansd, out = sys.argv[1:6]
    only = set(sys.argv[6:])
    scope = {p["contest"]: p["scope"] for p in json.load(open(samplef))["projects"]}
    os.makedirs(out, exist_ok=True)
    for a in json.load(open(os.path.join(bund, "bundles4.json")))["attempts"]:
        if only and a["id"] not in only:
            continue
        man = json.load(open(os.path.join(bund, f"{a['id']}.manifest.json")))
        af = os.path.join(ansd, f"{a['id']}.md")
        text = open(af).read() if os.path.exists(af) else ""
        rec, log = verify_one(man, os.path.join(projd, man["contest"]), os.path.join(bund, a["id"]), text, scope[man["contest"]])
        json.dump(rec, open(os.path.join(out, f"{a['id']}.json"), "w"), indent=1)
        open(os.path.join(out, f"{a['id']}.rerun.log"), "w").write(log)
        print(a["id"], rec["claim"]["result"], "passed" if rec["passed"] else "not passed", rec["lint"]["status"],
              "-> hand check" if rec["rules_1_3"] else "")


if __name__ == "__main__":
    main()
