"""HUNTER-2 (fork of eval/brief/FEEDER-1/scripts/hints.py at 41ef08a; changes: CAP 15 -> 3, schema name, arm name H):
build the arm-H tip list per pick from Phase B's existing raw engine output (frozen).

usage: python3 -I hints.py <sample.json> <PHASE-B raw/engines-raw.json> <out hints.json>

Finding-blind: from sample.json this reads ONLY each pick's `pick`, `unit` and `main`. It never reads the DEV-LIB manifest, the
finding's lines, functions, class or title. Nothing in a hint is derived from the finding.

Sources (Phase B engines-raw.json, the unit's own record; only items whose file is the unit's main file):
  - Structural: each `structural.findings[]` -> engine "Structural", rule = its `class`, function, lines [line, line].
  - Weirdness:  each `weirdness.questions[]` -> engine "Weirdness", rule = "<rule> <class without 'anomaly/'>"
                (e.g. "W2 w2-cowrite-gap"), function, lines [min, max] over `line` and `mechanism_lines`.
  - Slither:    each `slither.detections[]` with >= 1 element in the main file -> engine "Slither", rule = `check`,
                function = name of the first element of type "function" in the main file (none -> null),
                lines = `lines` of the first element in the main file. Detections whose `check` is in STYLE are dropped.
  - APEX and Foundry: Phase B produced no APEX violation for any unit, and every Foundry anchor is an abstained re-use of a
    Structural or Slither lead; they add no hint. The per-pick engine states are recorded for the record.
Dedupe: identical (engine, rule, function, lines) kept once.
Ranking (frozen): Structural first, then Weirdness, then Slither; Slither by impact High > Medium > Low > Informational >
Optimization; then by first line, last line, function, rule. The first CAP hints are shown; the rest are recorded, not shown.
"""
import json
import sys

CAP = 3
STYLE = sorted(["naming-convention", "solc-version", "pragma", "too-many-digits", "assembly", "dead-code", "boolean-equal",
                "cyclomatic-complexity", "missing-inheritance", "redundant-statements", "unused-state", "constable-states",
                "immutable-states", "cache-array-length", "costly-loop"])
TIER = {"Structural": 0, "Weirdness": 1, "Slither": 2}
IMPACT = {"High": 0, "Medium": 1, "Low": 2, "Informational": 3, "Optimization": 4}


def collect(u):
    main = u["main"]
    out, style = [], []
    for f in u["structural"].get("findings", []):
        if f["file"] == main:
            out.append({"engine": "Structural", "rule": f["class"], "function": f.get("function"), "lines": [f["line"], f["line"]],
                        "_imp": 9})
    for q in u["weirdness"].get("questions", []):
        if q["file"] == main:
            ls = [q["line"]] + list(q.get("mechanism_lines") or [])
            out.append({"engine": "Weirdness", "rule": f"{q['rule']} {q['class'].replace('anomaly/', '')}",
                        "function": q.get("function"), "lines": [min(ls), max(ls)], "_imp": 9})
    for d in u["slither"].get("detections", []):
        el = [e for e in d["elements"] if e["file"] == main]
        if not el:
            continue
        fn = next((e["name"] for e in el if e["type"] == "function"), None)
        h = {"engine": "Slither", "rule": d["check"], "function": fn, "lines": list(el[0]["lines"]), "_imp": IMPACT.get(d["impact"], 5)}
        (style if d["check"] in STYLE else out).append(h)
    return out, style


def key(h):
    return (TIER[h["engine"]], h["_imp"], h["lines"][0], h["lines"][1], h["function"] or "", h["rule"])


def main():
    sample, raw, out = sys.argv[1:4]
    eng = json.load(open(raw))
    res = []
    for p in json.load(open(sample))["picks"]:
        u = eng[p["unit"]]
        assert u["main"] == p["main"] and u["role"] == "vulnerable", p["unit"]
        cand, style = collect(u)
        cand.sort(key=key)
        seen, ranked = set(), []
        for h in cand:
            k = (h["engine"], h["rule"], h["function"], tuple(h["lines"]))
            if k in seen:
                continue
            seen.add(k)
            ranked.append({x: h[x] for x in ("engine", "rule", "function", "lines")})
        res.append({"pick": p["pick"], "unit": p["unit"], "main": p["main"],
                    "engine_states": {"structural": u["structural"]["state"], "weirdness": u["weirdness"]["state"],
                                      "slither": u["slither"]["state"], "slither_reason": u["slither"].get("reason"),
                                      "apex": u["apex"]["state"], "apex_violations": len(u["apex"]["violations"]),
                                      "foundry": u["foundry"]["state"],
                                      "foundry_anchor_verdicts": sorted({a["verdict"] for a in u["foundry"]["anchors"]})},
                    "n_ranked": len(ranked), "n_style_dropped": len(style), "n_shown": min(CAP, len(ranked)),
                    "shown": ranked[:CAP], "not_shown": ranked[CAP:],
                    "style_dropped": [{x: h[x] for x in ("engine", "rule", "function", "lines")} for h in style]})
    json.dump({"schema": "agentsmith-hunter-2-hints/1", "cap": CAP, "style_dropped_checks": STYLE, "picks": res}, open(out, "w"), indent=1)
    for r in res:
        print(r["pick"], r["main"], "shown", r["n_shown"], "ranked", r["n_ranked"], "style", r["n_style_dropped"], r["engine_states"]["slither"])


if __name__ == "__main__":
    main()
