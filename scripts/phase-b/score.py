#!/usr/bin/env python3
"""PHASE-B scorer: location-checked recall of the existing engines on DEV-LIB, and false alarms on the compiling fixed twins.

    python3 -I scripts/phase-b/score.py <manifest.json> <universe.json> <raw.json> <out-dir>

Writes <out-dir>/result.json and <out-dir>/raw/per-row.json. The rules are those of eval/brief/PHASE-B/prereg.md (frozen); this
file is hashed in prereg.json. Pure: no engine runs here.
"""
import json, math, os, sys
from collections import defaultdict

# apps/api/src/library/classes.ts ENGINE_CLASSES (copied; its sha256 is pinned in prereg.json)
ENGINE_CLASSES = {
    "structural": {"reentrancy": ["reentrancy"], "access-control": ["access-control", "tx-origin", "delegatecall", "selfdestruct", "initializer"],
                   "initializer": ["initializer"], "unchecked-call": ["unchecked-call"]},
    "slither": {"reentrancy": ["reentrancy"], "access-control": ["access-control", "tx-origin", "delegatecall", "selfdestruct"],
                "unchecked-call": ["unchecked-call"], "bad-randomness": ["weak-randomness"]},
}
ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"]
LEAD_IMPACTS = {"High", "Medium", "Low"}
SKIP_ELEMENT_TYPES = {"contract", "pragma"}
BIG4 = {"2022-02-concur": "Concur", "2021-10-mochi": "Mochi", "2022-08-rigor": "Rigor", "2022-05-vetoken": "veToken"}


# ----------------------------------------------------------------------------------------------- statistics
def _binom_cdf(k, n, p):
    if k < 0:
        return 0.0
    if k >= n:
        return 1.0
    if p <= 0:
        return 1.0
    if p >= 1:
        return 0.0
    s = 0.0
    for i in range(0, k + 1):
        s += math.exp(math.lgamma(n + 1) - math.lgamma(i + 1) - math.lgamma(n - i + 1) + i * math.log(p) + (n - i) * math.log1p(-p))
    return min(1.0, s)


def clopper_pearson(k, n, alpha=0.05):
    """Exact two-sided interval by bisection: lower = p with P(X >= k | p) = alpha/2, upper = p with P(X <= k | p) = alpha/2."""
    if n == 0:
        return [None, None]
    def bisect(pred):  # largest p in [0,1] with pred(p) true, pred monotone (true then false)
        lo, hi = 0.0, 1.0
        for _ in range(200):
            mid = (lo + hi) / 2
            if pred(mid):
                lo = mid
            else:
                hi = mid
        return (lo + hi) / 2
    lower = 0.0 if k == 0 else bisect(lambda p: 1 - _binom_cdf(k - 1, n, p) < alpha / 2)
    upper = 1.0 if k == n else bisect(lambda p: _binom_cdf(k, n, p) > alpha / 2)
    return [round(lower, 4), round(upper, 4)]


def rate(k, n):
    return {"k": k, "n": n, "rate": round(k / n, 4) if n else None, "ci95": clopper_pearson(k, n)}


# ----------------------------------------------------------------------------------------------- location
def tier_of(row):
    loc = row["location"]
    if loc["tier"] == "report-lines":
        return "T1-lines"
    if loc["tier"] == "report-identifier":
        return "T3-function-only"
    return "T2-file+function" if (loc["lines"] or loc["functions"]) else "T4-file-only"


def intersects(a, b, ranges, tol=0):
    return any(a <= hi + tol and b >= lo - tol for lo, hi in ranges)


class Loc:
    def __init__(self, row, function_only=False, tol=0):
        loc = row["location"]
        self.ranges = [] if function_only else [tuple(r) for r in (loc["lines"] or [])]
        self.functions = set(loc["functions"] or [])
        self.tol = tol

    def line(self, a, b=None):
        return intersects(a, a if b is None else b, self.ranges, self.tol)

    def fn(self, name):
        return name in self.functions


def outputs_at(rec, main, loc):
    """Per engine: (class-matched candidates, lead-level hits) at the location. Returns dict engine -> list of output dicts."""
    hits = {e: [] for e in ENGINES}
    st = rec.get("structural", {})
    for i, f in enumerate(st.get("findings", [])):
        if f["file"] == main and (loc.line(f["line"]) or loc.fn(f["function"])):
            hits["structural"].append({"i": i, "class": f["class"], "function": f["function"], "line": f["line"]})
    for d in rec.get("slither", {}).get("detections", []):
        at = False
        for e in d["elements"]:
            if e["file"] != main or e["type"] in SKIP_ELEMENT_TYPES:
                continue
            if (e["lines"] and loc.line(e["lines"][0], e["lines"][1])) or (e["type"] == "function" and loc.fn(e["name"])):
                at = True
                break
        if at:
            hits["slither"].append({"check": d["check"], "impact": d["impact"], "class": d["bugClass"]})
    for q in rec.get("weirdness", {}).get("questions", []):
        if q["file"] == main and (loc.line(q["line"]) or any(loc.line(m) for m in q.get("mechanism_lines", [])) or loc.fn(q["function"])):
            hits["weirdness"].append({"rule": q["rule"], "function": q["function"]})
    for v in rec.get("apex", {}).get("violations", []):
        if v["function"] and loc.fn(v["function"]):
            hits["apex"].append({"candidate": v["candidate"], "function": v["function"]})
    for a in rec.get("foundry", {}).get("anchors", []):
        if loc.fn(a["function"]):
            hits["foundry"].append(a)
    return hits


def foundry_evidence(a):
    # scripts/brain-cycle/brain.ts evidenceOf: supports, not the measurement-only overflow template, not an APEX-only lead
    return a["verdict"] == "supports" and a.get("template") != "T-OVF-WRAP@1" and not (a["sources"] == ["apex"])


def judge(row_class, hits):
    """class-matched (detection) and lead-level flags per engine, plus the pipeline union."""
    det, lead = {}, {}
    det["structural"] = any(h["class"] in ENGINE_CLASSES["structural"].get(row_class, []) for h in hits["structural"])
    det["slither"] = any(h["class"] in ENGINE_CLASSES["slither"].get(row_class, []) for h in hits["slither"])
    det["foundry"] = any(foundry_evidence(a) and a["cls"] == row_class for a in hits["foundry"])
    det["weirdness"] = False
    det["apex"] = False
    lead["structural"] = bool(hits["structural"])
    lead["slither"] = any(h["impact"] in LEAD_IMPACTS for h in hits["slither"])
    lead["weirdness"] = bool(hits["weirdness"])
    lead["apex"] = bool(hits["apex"])
    lead["foundry"] = any(foundry_evidence(a) for a in hits["foundry"])
    det["pipeline"] = any(det[e] for e in ENGINES)
    lead["pipeline"] = any(lead[e] for e in ENGINES)
    return det, lead


def file_level(row_class, rec, main):
    loc = type("All", (), {"line": lambda self, a, b=None: True, "fn": lambda self, n: True})()
    hits = outputs_at(rec, main, loc)
    return judge(row_class, hits)


def ran(rec, e):
    x = rec.get(e, {})
    if e == "foundry":
        return x.get("state") in ("ran", "abstained", "not_applicable")
    return x.get("state") == "ran"


# ----------------------------------------------------------------------------------------------- main
def main():
    man_f, uni_f, raw_f, out = sys.argv[1:5]
    rows = json.load(open(man_f))["rows"]
    uni = json.load(open(uni_f))["units"]
    raw = json.load(open(raw_f))
    unit_of_closure = {u["closure"].split("DEV-LIB/")[1]: u for u in uni}
    per_row = []
    for r in rows:
        u = unit_of_closure[r["compile"]["closure"]]
        rec = raw.get(u["id"])
        tier = tier_of(r)
        x = {"id": r["id"], "contest": r["contest"], "class": r["class"], "severity": r["severity"], "tier": tier, "compiles": r["compiles"],
             "unit": u["id"], "engines_ran": {e: (ran(rec, e) if rec else False) for e in ENGINES} if rec else None}
        if rec is None:
            x["missing_raw"] = True
            per_row.append(x)
            continue
        main_path = u["main"]
        if tier == "T4-file-only":
            det, lead = file_level(r["class"], rec, main_path)
            x["file_level"] = {"detected": det, "lead": lead}
        else:
            hits = outputs_at(rec, main_path, Loc(r))
            det, lead = judge(r["class"], hits)
            x["detected"], x["lead"] = det, lead
            x["hits"] = {e: len(v) for e, v in hits.items()}
            x["hits_detail"] = {"structural": hits["structural"], "slither": [h for h in hits["slither"] if h["impact"] in LEAD_IMPACTS or h["class"]],
                                "foundry": [{k: a[k] for k in ("contract", "function", "cls", "verdict", "code", "sources")} for a in hits["foundry"]],
                                "apex": hits["apex"], "weirdness_rules": sorted({h["rule"] for h in hits["weirdness"]})}
            # challenge stage on the class-matched Structural findings (descriptive)
            ev = rec.get("challenge", {}).get("evaluations", [])
            matched = [h["i"] for h in hits["structural"] if h["class"] in ENGINE_CLASSES["structural"].get(r["class"], [])]
            x["challenge_on_detecting_structural"] = [e["outcome"] for e in ev if e["finding"] in matched and not e["evaluator"].startswith("condition-validator")]
            hits5 = outputs_at(rec, main_path, Loc(r, tol=5))
            x["detected_tol5"], x["lead_tol5"] = judge(r["class"], hits5)
            x["file_level"] = dict(zip(("detected", "lead"), file_level(r["class"], rec, main_path)))
        per_row.append(x)

    res = {"schema": "agentsmith-phase-b-result/1", "rows": len(rows)}

    def table(sel, key="detected", engines=ENGINES + ["pipeline"]):
        n = len(sel)
        return {e: rate(sum(1 for x in sel if x[key][e]), n) for e in engines}

    comp = [x for x in per_row if x["compiles"] and not x.get("missing_raw")]
    by_tier = defaultdict(list)
    for x in comp:
        by_tier[x["tier"]].append(x)
    res["missing_raw_rows"] = [x["id"] for x in per_row if x.get("missing_raw")]
    res["universe"] = {"compiling_rows": len([x for x in per_row if x["compiles"]]), "by_tier": {t: len(v) for t, v in sorted(by_tier.items())}}
    T1 = by_tier["T1-lines"]
    res["headline"] = {"tier": "T1-lines (report line anchors), compiling rows", "n": len(T1),
                       "detected": table(T1), "lead": table(T1, "lead")}
    classes = sorted({x["class"] for x in comp})
    res["per_class_T1"] = {c: {"n": len([x for x in T1 if x["class"] == c]),
                               "detected": table([x for x in T1 if x["class"] == c]), "lead": table([x for x in T1 if x["class"] == c], "lead")} for c in classes}
    res["per_tier"] = {}
    for t, sel in sorted(by_tier.items()):
        if t == "T4-file-only":
            res["per_tier"][t] = {"n": len(sel), "file_level_detected": {e: rate(sum(1 for x in sel if x["file_level"]["detected"][e]), len(sel)) for e in ENGINES + ["pipeline"]},
                                  "file_level_lead": {e: rate(sum(1 for x in sel if x["file_level"]["lead"][e]), len(sel)) for e in ENGINES + ["pipeline"]}}
        else:
            res["per_tier"][t] = {"n": len(sel), "detected": table(sel), "lead": table(sel, "lead"),
                                  "per_class_detected_pipeline": {c: rate(sum(1 for x in sel if x["class"] == c and x["detected"]["pipeline"]), sum(1 for x in sel if x["class"] == c)) for c in classes if any(x["class"] == c for x in sel)},
                                  "per_class_lead_pipeline": {c: rate(sum(1 for x in sel if x["class"] == c and x["lead"]["pipeline"]), sum(1 for x in sel if x["class"] == c)) for c in classes if any(x["class"] == c for x in sel)}}
    loc_rows = [x for x in comp if x["tier"] != "T4-file-only"]
    res["documented_T1_T2"] = {"n": len(T1) + len(by_tier["T2-file+function"]), "detected": table(T1 + by_tier["T2-file+function"]), "lead": table(T1 + by_tier["T2-file+function"], "lead")}
    res["sensitivity"] = {
        "T1_tolerance_5_lines": {"detected": table(T1, "detected_tol5"), "lead": table(T1, "lead_tol5")},
        "T1_file_level": {"detected": {e: rate(sum(1 for x in T1 if x["file_level"]["detected"][e]), len(T1)) for e in ENGINES + ["pipeline"]},
                          "lead": {e: rate(sum(1 for x in T1 if x["file_level"]["lead"][e]), len(T1)) for e in ENGINES + ["pipeline"]}},
        "T1_engine_ran_only": {e: rate(sum(1 for x in T1 if x["engines_ran"][e] and x["detected"][e]), sum(1 for x in T1 if x["engines_ran"][e])) for e in ENGINES},
        "T1_engine_ran_only_lead": {e: rate(sum(1 for x in T1 if x["engines_ran"][e] and x["lead"][e]), sum(1 for x in T1 if x["engines_ran"][e])) for e in ENGINES},
    }
    res["engine_ran_on_rows"] = {"compiling_T1": {e: sum(1 for x in T1 if x["engines_ran"][e]) for e in ENGINES},
                                 "compiling_all": {e: sum(1 for x in comp if x["engines_ran"][e]) for e in ENGINES}}
    # folds by contest
    res["by_contest"] = {}
    for c in sorted({x["contest"] for x in comp}):
        sel = [x for x in loc_rows if x["contest"] == c]
        s1 = [x for x in T1 if x["contest"] == c]
        res["by_contest"][c] = {"label": BIG4.get(c), "n_located": len(sel), "detected_pipeline": rate(sum(1 for x in sel if x["detected"]["pipeline"]), len(sel)),
                                "lead_pipeline": rate(sum(1 for x in sel if x["lead"]["pipeline"]), len(sel)), "n_T1": len(s1),
                                "T1_detected_pipeline": rate(sum(1 for x in s1 if x["detected"]["pipeline"]), len(s1)), "T1_lead_pipeline": rate(sum(1 for x in s1 if x["lead"]["pipeline"]), len(s1))}
    for name, keep in (("big4", lambda c: c in BIG4), ("other_contests", lambda c: c not in BIG4)):
        s1 = [x for x in T1 if keep(x["contest"])]
        res["by_contest"][f"_{name}_T1"] = {"n_T1": len(s1), "detected": table(s1), "lead": table(s1, "lead")}
    # diagnostic: non-compiling rows (parser engines only can run; never in the headline)
    nc = [x for x in per_row if not x["compiles"] and not x.get("missing_raw") and x["tier"] != "T4-file-only"]
    res["diagnostic_non_compiling"] = {"n_located": len(nc), "n_total": len([x for x in per_row if not x["compiles"]]),
                                       "detected": table(nc), "lead": table(nc, "lead"),
                                       "engine_ran": {e: sum(1 for x in nc if x["engines_ran"] and x["engines_ran"][e]) for e in ENGINES}}

    # fixed twins
    twins = []
    for r in rows:
        if not r.get("has_fixed_twin") or not (r["compiles"] and r["fixed"]["compile"]["compiles"]):
            continue
        fu = unit_of_closure[r["fixed"]["compile"]["closure"]]
        vu = unit_of_closure[r["compile"]["closure"]]
        frec, vrec = raw.get(fu["id"]), raw.get(vu["id"])
        if frec is None or vrec is None:
            twins.append({"id": r["id"], "missing_raw": True})
            continue
        loc = Loc(r, function_only=True)
        fdet, flead = judge(r["class"], outputs_at(frec, fu["main"], loc))
        vdet, vlead = judge(r["class"], outputs_at(vrec, vu["main"], loc))
        twins.append({"id": r["id"], "class": r["class"], "functions": r["location"]["functions"], "fixed_unit": fu["id"],
                      "fixed": {"detected": fdet, "lead": flead}, "vulnerable_function_rule": {"detected": vdet, "lead": vlead},
                      "fixed_engines_ran": {e: ran(frec, e) for e in ENGINES}})
    ok = [t for t in twins if not t.get("missing_raw")]
    res["fixed_twins"] = {
        "n": len(ok), "missing_raw": [t["id"] for t in twins if t.get("missing_raw")],
        "false_alarm_detected": {e: rate(sum(1 for t in ok if t["fixed"]["detected"][e]), len(ok)) for e in ENGINES + ["pipeline"]},
        "false_alarm_lead": {e: rate(sum(1 for t in ok if t["fixed"]["lead"][e]), len(ok)) for e in ENGINES + ["pipeline"]},
        "vulnerable_same_rule_detected": {e: rate(sum(1 for t in ok if t["vulnerable_function_rule"]["detected"][e]), len(ok)) for e in ENGINES + ["pipeline"]},
        "vulnerable_same_rule_lead": {e: rate(sum(1 for t in ok if t["vulnerable_function_rule"]["lead"][e]), len(ok)) for e in ENGINES + ["pipeline"]},
        "silenced_detected": sum(1 for t in ok if t["vulnerable_function_rule"]["detected"]["pipeline"] and not t["fixed"]["detected"]["pipeline"]),
        "silenced_lead": sum(1 for t in ok if t["vulnerable_function_rule"]["lead"]["pipeline"] and not t["fixed"]["lead"]["pipeline"]),
        "pairs": twins,
    }
    os.makedirs(os.path.join(out, "raw"), exist_ok=True)
    with open(os.path.join(out, "result.json"), "w") as f:
        json.dump(res, f, indent=1)
        f.write("\n")
    with open(os.path.join(out, "raw", "per-row.json"), "w") as f:
        json.dump(per_row, f, indent=1)
        f.write("\n")
    h = res["headline"]
    print(f"[phase-b] T1 n={h['n']} detected pipeline {h['detected']['pipeline']} lead pipeline {h['lead']['pipeline']}")
    print(f"[phase-b] twins n={res['fixed_twins']['n']} FA detected {res['fixed_twins']['false_alarm_detected']['pipeline']} FA lead {res['fixed_twins']['false_alarm_lead']['pipeline']}")


if __name__ == "__main__":
    main()
