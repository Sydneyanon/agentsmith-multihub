#!/usr/bin/env python3
"""SCOUT-4 check bundles (prereg §5.4 and §5 "known bug proven"). No AI.

  Hand check (blind; before the key is touched):
    python3 -I scripts/scout/build_checks4.py handcheck <records dir> <bundles dir> <answers dir> <prompts dir> <out dir>
    One folder HC-<id>/ per record with rules_1_3: TASK.md (HANDCHECK-template.md), PLACE.md (the place only, no list
    membership), CLAIM.md (the proof agent's final message), test/ (its test files), RERUN.log, LINT.json, project/ (the
    project's .sol sources, read-only copy, harness and build outputs left out). Nothing from the answer key or the report.

  Root cause (after every hand-check verdict and TSK ruling is committed):
    python3 -I scripts/scout/build_checks4.py rootcause <records dir> <bundles dir> <answers dir> <handcheck answers dir> \
        <rulings.json> <sample4.json> <lists4.json> <report texts dir> <prompts dir> <out dir>
    One folder RC-<id>-<loc>/ per (hand-check PASS record, graded location its place is AT by SCOUT-1's rule): TASK.md
    (ROOTCAUSE-template.md), CLAIM.md, test/, KNOWN.md (each finding at that location: id, title and report text from
    report_text4.py).
"""
import json
import os
import re
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scout2_lib as L  # noqa: E402

DROP = ("out-scout4", "cache-scout4", ".scout4", "lib-scout4", "node_modules", "out", "cache", ".git", "scout4")


def verdict(text, key="VERDICT", allowed=("PASS", "FAKE", "UNSURE")):
    m = re.search(rf"^\s*{key}:\s*([A-Z]+)", text or "", re.M)
    v = m.group(1) if m else None
    return v if v in allowed else None


def final_handcheck(rid, hcd, rulings):
    """PASS / FAKE after TSK's ruling on UNSURE (or on an unreadable answer); None while a ruling is missing"""
    f = os.path.join(hcd, f"HC-{rid}.md")
    v = verdict(open(f).read()) if os.path.exists(f) else None
    if v in ("PASS", "FAKE"):
        return v, v
    r = (rulings.get(rid) or {}).get("handcheck")
    return v, (r if r in ("PASS", "FAKE") else None)


def copy_sol(src, dst):
    for d, ds, fs in os.walk(src):
        ds[:] = [x for x in ds if x not in DROP]
        for f in fs:
            if f.endswith(".sol"):
                p = os.path.join(d, f)
                o = os.path.join(dst, os.path.relpath(p, src))
                os.makedirs(os.path.dirname(o), exist_ok=True)
                shutil.copy2(p, o)


def handcheck(recd, bund, ansd, promptd, out):
    tmpl = open(os.path.join(promptd, "HANDCHECK-template.md")).read()
    n = 0
    for f in sorted(os.listdir(recd)):
        if not f.endswith(".json"):
            continue
        rec = json.load(open(os.path.join(recd, f)))
        if not rec.get("rules_1_3"):
            continue
        rid = rec["id"]
        man = json.load(open(os.path.join(bund, f"{rid}.manifest.json")))
        d = os.path.join(out, f"HC-{rid}")
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(os.path.join(d, "test"))
        open(os.path.join(d, "TASK.md"), "w").write(tmpl)
        pl = man["place"]
        open(os.path.join(d, "PLACE.md"), "w").write(
            f"# Place\n- File: `{pl['file']}`\n- Contract: `{pl['contract'] or '-'}`\n- Function: `{pl['function'] or '-'}`\n"
            f"- Lines: {', '.join(f'{a}-{b}' for a, b in pl['lines']) or 'not given'}\n")
        shutil.copy2(os.path.join(ansd, f"{rid}.md"), os.path.join(d, "CLAIM.md"))
        for t in rec["tests"]:
            o = os.path.join(d, "test", os.path.basename(t))
            shutil.copy2(os.path.join(bund, rid, t), o)
        shutil.copy2(os.path.join(recd, f"{rid}.rerun.log"), os.path.join(d, "RERUN.log"))
        json.dump(rec["lint"], open(os.path.join(d, "LINT.json"), "w"), indent=1)
        copy_sol(os.path.join(bund, rid), os.path.join(d, "project"))
        n += 1
    print(n, "hand-check bundles")


def rootcause(recd, bund, ansd, hcd, rulingsf, samplef, listsf, reportd, promptd, out):
    tmpl = open(os.path.join(promptd, "ROOTCAUSE-template.md")).read()
    rulings = json.load(open(rulingsf)) if os.path.exists(rulingsf) else {}
    keys = {p["contest"]: p for p in json.load(open(samplef))["projects"]}
    atts = {a["id"]: a for pj in json.load(open(listsf))["projects"] for a in pj["attempts"]}
    n = 0
    for f in sorted(os.listdir(recd)):
        if not f.endswith(".json"):
            continue
        rec = json.load(open(os.path.join(recd, f)))
        if not rec.get("rules_1_3"):
            continue
        _, fin = final_handcheck(rec["id"], hcd, rulings)
        if fin is None:
            sys.exit(f"{rec['id']}: hand check not settled (UNSURE or unreadable without a TSK ruling); stop")
        if fin != "PASS":
            continue
        a = atts[rec["id"]]
        entry = {"members": [{"item": it} for it in a["items"]]}
        for loc in keys[rec["contest"]]["known_locations"]:
            if not L.entry_at(entry, loc):
                continue
            tag = loc["loc"].split("#")[-1]
            d = os.path.join(out, f"RC-{rec['id']}-{tag}")
            shutil.rmtree(d, ignore_errors=True)
            os.makedirs(os.path.join(d, "test"))
            open(os.path.join(d, "TASK.md"), "w").write(tmpl)
            shutil.copy2(os.path.join(ansd, f"{rec['id']}.md"), os.path.join(d, "CLAIM.md"))
            for t in rec["tests"]:
                shutil.copy2(os.path.join(bund, rec["id"], t), os.path.join(d, "test", os.path.basename(t)))
            known = []
            for fid in loc["findings"]:
                c, code = fid.split(":", 1)
                tf = os.path.join(reportd, c, f"{code}.md")
                known.append(f"## {fid}\n\n" + (open(tf).read() if os.path.exists(tf) else "(report text not found)\n"))
            open(os.path.join(d, "KNOWN.md"), "w").write("\n".join(known))
            n += 1
    print(n, "root-cause bundles")


if __name__ == "__main__":
    if sys.argv[1] == "handcheck":
        handcheck(*sys.argv[2:7])
    elif sys.argv[1] == "rootcause":
        rootcause(*sys.argv[2:12])
    else:
        sys.exit("mode: handcheck | rootcause")
