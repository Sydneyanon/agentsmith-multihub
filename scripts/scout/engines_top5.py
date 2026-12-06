#!/usr/bin/env python3
"""SCOUT-1 arm E, step 2: today's engines' ranking of a whole project, cut to a top 5 in the scouts' answer format.

    python3 -I scripts/scout/engines_top5.py <universe.json> <engines-raw.json> <out answer.json>

<universe.json> from scripts/scout/engines-universe.mts; <engines-raw.json> is the unchanged Phase B collector's output on it
(scripts/phase-b/collect.mts at d7322c9). Finding-blind: nothing here reads a finding, a sample row or a scout answer.

Reused, not invented: the per-file tip list is HUNTER-2's scripts/hints.py (FEEDER-1's ranking, CAP aside), copied below unchanged:
  - Structural findings, then Weirdness questions, then Slither detections (Slither by impact High > Medium > Low > Informational >
    Optimization), each in the unit's own main file only; Slither checks in STYLE are dropped; identical (engine, rule, function,
    lines) kept once.
Project-wide (the only additions, because a project has many files and hints.py ranked inside one file):
  1. All units' tips go into one list, ranked by hints.py's key with the file path inserted right after the engine tier and impact:
     (tier, impact, file, first line, last line, function, rule).
  2. A suspect is a place, so tips at the same (file, function) collapse into the first one; a tip with no function is its own place
     (file, lines).
  3. The first 5 places are E's answer. Fewer than 5 when the engines produced fewer places.
The answer uses the scouts' JSON fields; `reason` is "<engine> <rule>" and `class` is the engine rule's library class where Slither
gives one (SLITHER bugClass), else "other".
"""
import json
import sys

STYLE = sorted(["naming-convention", "solc-version", "pragma", "too-many-digits", "assembly", "dead-code", "boolean-equal",
                "cyclomatic-complexity", "missing-inheritance", "redundant-statements", "unused-state", "constable-states",
                "immutable-states", "cache-array-length", "costly-loop"])
TIER = {"Structural": 0, "Weirdness": 1, "Slither": 2}
IMPACT = {"High": 0, "Medium": 1, "Low": 2, "Informational": 3, "Optimization": 4}
TOP = 5


def collect(u):
    """hints.py collect(), unchanged except that the Slither detection's bugClass and the contract are carried along"""
    main = u["main"]
    out, style = [], []
    for f in u["structural"].get("findings", []):
        if f["file"] == main:
            out.append({"engine": "Structural", "rule": f["class"], "function": f.get("function"), "lines": [f["line"], f["line"]],
                        "_imp": 9, "contract": f.get("contract"), "cls": f["class"]})
    for q in u["weirdness"].get("questions", []):
        if q["file"] == main:
            ls = [q["line"]] + list(q.get("mechanism_lines") or [])
            out.append({"engine": "Weirdness", "rule": f"{q['rule']} {q['class'].replace('anomaly/', '')}",
                        "function": q.get("function"), "lines": [min(ls), max(ls)], "_imp": 9, "contract": q.get("contract"), "cls": None})
    for d in u["slither"].get("detections", []):
        el = [e for e in d["elements"] if e["file"] == main]
        if not el:
            continue
        fn = next((e["name"] for e in el if e["type"] == "function"), None)
        h = {"engine": "Slither", "rule": d["check"], "function": fn, "lines": list(el[0]["lines"]), "_imp": IMPACT.get(d["impact"], 5),
             "contract": el[0].get("contract"), "cls": d.get("bugClass")}
        (style if d["check"] in STYLE else out).append(h)
    return out, style


def key(h):
    return (TIER[h["engine"]], h["_imp"], h["file"], h["lines"][0], h["lines"][-1], h["function"] or "", h["rule"])


def main():
    uni, raw, outf = sys.argv[1:4]
    universe = json.load(open(uni))
    eng = json.load(open(raw))
    tips, states = [], {}
    for u in universe["units"]:
        r = eng.get(u["id"])
        if r is None:
            states[u["project_path"]] = "missing from engines-raw"
            continue
        assert r["main"] == u["main"]
        states[u["project_path"]] = {k: r[k]["state"] for k in ("structural", "weirdness", "slither")}
        cand, _ = collect(r)
        seen = set()
        for h in cand:
            k = (h["engine"], h["rule"], h["function"], tuple(h["lines"]))
            if k in seen:
                continue
            seen.add(k)
            h["file"] = u["project_path"]
            tips.append(h)
    tips.sort(key=key)
    places, suspects = set(), []
    for h in tips:
        place = (h["file"], h["function"]) if h["function"] else (h["file"], tuple(h["lines"]))
        if place in places:
            continue
        places.add(place)
        suspects.append({"rank": len(suspects) + 1, "file": h["file"], "contract": h.get("contract") or "", "function": h["function"] or "",
                         "lines": [h["lines"][0], h["lines"][-1]], "class": h.get("cls") or "other", "reason": f"{h['engine']} {h['rule']}"})
        if len(suspects) == TOP:
            break
    json.dump({"schema": "agentsmith-scout-1-answer/1", "arm": "E", "contest": universe["contest"], "suspects": suspects,
               "tips_ranked": len(tips), "places": len(places), "engine_states": states, "unresolved": universe.get("unresolved", [])},
              open(outf, "w"), indent=1)
    print(universe["contest"], "tips", len(tips), "suspects", len(suspects))


if __name__ == "__main__":
    main()
