#!/usr/bin/env python3
"""SCOUT-5 root-cause inputs (prereg §5). No AI. Run only after every hand-check verdict and TSK ruling is committed.

  Report texts (report.md only; SCOUT-4 errata T19 showed other .md files can hold a same-numbered heading):
    python3 -I scripts/scout/rc5.py texts <key5.json> <reports dir> <out texts dir>
    <out>/<contest>/<code>.md = "**Title:** <title>" + the report.md section for that code (report_text4.section, unchanged).
    These feed SCOUT-4's AT check (build_checks4.py rootcause, unchanged) and ROOTCAUSE-ANY.

  ROOTCAUSE-ANY bundles, one per hand-check PASS:
    python3 -I scripts/scout/rc5.py any <records dir> <bundles dir> <proof answers dir> <hand-check answers dir> <rulings.json> \
        <key5.json> <texts dir> <prompts dir> <out dir>
    RC-ANY-<id>/: TASK.md (ROOTCAUSE-ANY-template.md), CLAIM.md, test/, KNOWN.md (every H/M finding of the contest).
"""
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_checks4 as C  # noqa: E402
import report_text4 as R  # noqa: E402


def texts(keyf, reportd, out):
    n = 0
    for p in json.load(open(keyf))["projects"]:
        c = p["contest"]
        rep = os.path.join(reportd, f"{c}.md")
        os.makedirs(os.path.join(out, c), exist_ok=True)
        for f in p["findings5"]:
            s = R.section([rep], f["id"])
            body = s[2] if s else "(no report section found; title only)"
            open(os.path.join(out, c, f"{f['id']}.md"), "w").write(f"**Title:** {f['title']}\n\n{body}\n")
            n += 1
    print(n, "report texts")


def any_bundles(recd, bund, ansd, hcd, rulingsf, keyf, textd, promptd, out):
    tmpl = open(os.path.join(promptd, "ROOTCAUSE-ANY-template.md")).read()
    rulings = json.load(open(rulingsf)) if os.path.exists(rulingsf) else {}
    keys = {p["contest"]: p for p in json.load(open(keyf))["projects"]}
    n = 0
    for f in sorted(os.listdir(recd)):
        if not f.endswith(".json"):
            continue
        rec = json.load(open(os.path.join(recd, f)))
        if not rec.get("rules_1_3"):
            continue
        _, fin = C.final_handcheck(rec["id"], hcd, rulings)
        if fin is None:
            sys.exit(f"{rec['id']}: hand check not settled; stop")
        if fin != "PASS":
            continue
        d = os.path.join(out, f"RC-ANY-{rec['id']}")
        shutil.rmtree(d, ignore_errors=True)
        os.makedirs(os.path.join(d, "test"))
        open(os.path.join(d, "TASK.md"), "w").write(tmpl)
        shutil.copy2(os.path.join(ansd, f"{rec['id']}.md"), os.path.join(d, "CLAIM.md"))
        for t in rec["tests"]:
            shutil.copy2(os.path.join(bund, rec["id"], t), os.path.join(d, "test", os.path.basename(t)))
        c = rec["contest"]
        known = [f"## {c}:{fd['id']}\n\n" + open(os.path.join(textd, c, f"{fd['id']}.md")).read() for fd in keys[c]["findings5"]]
        open(os.path.join(d, "KNOWN.md"), "w").write("\n".join(known))
        n += 1
    print(n, "ROOTCAUSE-ANY bundles")


if __name__ == "__main__":
    if sys.argv[1] == "texts":
        texts(*sys.argv[2:5])
    elif sys.argv[1] == "any":
        any_bundles(*sys.argv[2:11])
    else:
        sys.exit("mode: texts | any")
