"""POST-HOC variant (written after seeing the v4 verdicts): the judge prompt gave no allowed values for c1/c2 verdicts,
so the Opus judge wrote "shows claim" / "reachable" instead of PASS, and both judges listed the prior audits' full text
as "not checked" (they read only the findings index and status lines). This maps Opus's words to PASS/FAIL and ignores
the prior-audit partial-read entry, then reuses lists_v4.sort unchanged. Reported next to the pre-registered result."""
import json, sys, copy
import lists_v4

def fix(x):
    x = copy.deepcopy(x)
    for c, ok in (("c1", "shows claim"), ("c2", "reachable")):
        v = str((x.get(c) or {}).get("verdict", ""))
        if v.startswith(ok):
            x[c]["verdict"] = "PASS"
        elif v and v != "PASS":
            x[c]["verdict"] = "FAIL"
    snc = (x.get("c3") or {}).get("sources_not_checked") or []
    x.setdefault("c3", {})["sources_not_checked"] = [s for s in snc if "audit" not in str(s).lower() and "halborn" not in str(s).lower()]
    return x

O, F = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
for D in (O, F):
    D["claims"] = [fix(x) for x in D["claims"]]
    for d in D.get("drops", []):
        if d.get("gate"):
            d["gate"] = fix(d["gate"])
json.dump(O, open("/tmp/o.json", "w")); json.dump(F, open("/tmp/f.json", "w"))
sys.argv = ["", "/tmp/o.json", "/tmp/f.json"]
lists_v4.main()
