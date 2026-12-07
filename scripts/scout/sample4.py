#!/usr/bin/env python3
"""SCOUT-4 answer key (prereg §3), fixed blind before any attempt: SCOUT-2's located graded locations for the 2 pilot projects
(gate4.json `pilot`), with SCOUT-3's key fix (sample3.py rules A and B; sample3.scan and sample3.title_rule imported unchanged,
and the per-project loop below is sample3.main's loop body without its project filter).

    python3 -I scripts/scout/sample4.py <SCOUT-2 sample.json> <located candidates.json> <work dir> <gate4.json> \
        <SCOUT-3 sample3.json> <out sample4.json> <out sample4-log.md>

A project already fixed in SCOUT-3 (2023-09-asymmetry, the reserve) must come out identical to its sample3.json entry, or this
script stops. Only paths, names, line numbers and counts are written to the log; finding titles stay in sample4.json, which the
parent does not open before every hand-check verdict is committed (prereg §5.4).
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import sample3  # noqa: E402


def fix_project(p, cand, wd):
    p = json.loads(json.dumps(p))
    c = p["contest"]
    before = len(p["known_locations"])
    fix = {"refused": [], "title_rule_added": [], "still_excluded": []}
    kept = []
    for loc in p["known_locations"]:
        if not loc["lines"] and not loc["functions"]:
            fix["refused"].append({"loc": loc["loc"], "file": loc["file"], "findings": loc["findings"]})
            for fid in loc["findings"]:
                p["excluded_findings"].append({"id": fid, "reason": "location has no lines and no functions (SCOUT-3 refusal)",
                                               "file": loc["file"], "lines": [], "functions": []})
        else:
            kept.append(loc)
    fns, cons = sample3.scan(wd, p)
    nxt = len(p["known_locations"])
    new_excl = []
    for e in p["excluded_findings"]:
        if e.get("reason") != "no location in the report text":
            new_excl.append(e)
            continue
        fid = e["id"]
        row = cand[tuple(fid.split(":", 1))]
        r = sample3.title_rule(row, fns, cons)
        if r["rule"] is None:
            fix["still_excluded"].append(dict(id=fid, **r))
            new_excl.append(e)
            continue
        sev = row["severity"]
        tgt = next((l for l in kept if l["file"] == r["file"] and r["functions"] and sorted(l["functions"]) == r["functions"]), None)
        if tgt:
            tgt["findings"].append(fid)
            if sev == "High":
                tgt["max_severity"] = "High"
            loc_id = tgt["loc"]
        else:
            nxt += 1
            loc_id = f"{c}#L{nxt:02d}"
            kept.append({"loc": loc_id, "file": r["file"], "functions": r["functions"], "lines": r["lines"], "findings": [fid],
                         "max_severity": "High" if sev == "High" else "Medium", "added_by": "SCOUT-3 title rule"})
        fix["title_rule_added"].append(dict(id=fid, loc=loc_id, **r))
    p["known_locations"] = kept
    p["excluded_findings"] = new_excl
    p["answer_key_fix"] = fix
    p["graded_before_fix"] = before
    return p


def main():
    s2f, candf, wd, gatef, s3f, outf, logf = sys.argv[1:8]
    s2 = {p["contest"]: p for p in json.load(open(s2f))["projects"]}
    cand = {(r["contest"], r["finding"]): r for r in json.load(open(candf))["rows"]}
    s3 = {p["contest"]: p for p in json.load(open(s3f))["projects"]}
    pilot = json.load(open(gatef))["pilot"]
    out, log = [], ["# SCOUT-4 answer-key fix log (scripts/scout/sample4.py)", "", f"Pilot (gate4.json): {', '.join(pilot)}.", ""]
    for c in pilot:
        p = fix_project(s2[c], cand, wd)
        p["role"] = "sample"
        if c in s3:
            a = [(l["loc"], l["file"], l["functions"], l["lines"], l["findings"]) for l in p["known_locations"]]
            b = [(l["loc"], l["file"], l["functions"], l["lines"], l["findings"]) for l in s3[c]["known_locations"]]
            if a != b:
                sys.exit(f"{c}: key differs from SCOUT-3 sample3.json; stop")
            log.append(f"- {c}: identical to its SCOUT-3 sample3.json entry")
        f = p["answer_key_fix"]
        log.append(f"## {c}: graded locations {p['graded_before_fix']} -> {len(p['known_locations'])} "
                   f"({sum(l['max_severity'] == 'High' for l in p['known_locations'])} with a High); refused {len(f['refused'])}, "
                   f"added by the title rule {len(f['title_rule_added'])}, still excluded {len(f['still_excluded'])}")
        out.append(p)
    doc = {"schema": "agentsmith-scout-4-sample/1", "rules": sample3.__doc__, "projects": out,
           "summary": {"projects": len(out), "graded_locations": sum(len(p["known_locations"]) for p in out),
                       "scope_lines": sum(p["scope_lines"] for p in out)}}
    json.dump(doc, open(outf, "w"), indent=1)
    open(logf, "w").write("\n".join(log) + "\n")
    print(json.dumps(doc["summary"]))


if __name__ == "__main__":
    main()
