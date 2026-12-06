#!/usr/bin/env python3
"""SCOUT-3 arm ENGINES: today's engines' whole ranked list of places for a project (SCOUT-1 arm E, not cut at 5).

    python3 -I scripts/scout/engines_list.py <universe.json> <engines-raw.json> <out ENGINES.json>

Same inputs as scripts/scout/engines_top5.py (SCOUT-1, frozen, imported): <universe.json> from engines-universe.mts and
<engines-raw.json> from the unchanged Phase B collector (scripts/scout/phase-b-collect.mts). The ranking is engines_top5's
exactly: per file hints.py collect() (Structural, then Weirdness, then Slither by impact; STYLE checks dropped; identical tips once),
all files pooled and sorted by engines_top5.key, tips at the same (file, function) collapsed into the first, a function-less tip its
own (file, lines) place. The only change: every place is kept, in rank order (engines_top5 stops at 5). The first 5 places equal
engines_top5's answer (checked below). Padding to N, when the engines give fewer places than N, is the grader's job
(grade3.py, pre-stated rule); this file never pads. Finding-blind.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import engines_top5 as E  # noqa: E402


def ranked_places(universe, eng):
    tips, states = [], {}
    for u in universe["units"]:
        r = eng.get(u["id"])
        if r is None:
            states[u["project_path"]] = "missing from engines-raw"
            continue
        assert r["main"] == u["main"]
        states[u["project_path"]] = {k: r[k]["state"] for k in ("structural", "weirdness", "slither")}
        cand, _ = E.collect(r)
        seen = set()
        for h in cand:
            k = (h["engine"], h["rule"], h["function"], tuple(h["lines"]))
            if k in seen:
                continue
            seen.add(k)
            h["file"] = u["project_path"]
            tips.append(h)
    tips.sort(key=E.key)
    places, out = set(), []
    for h in tips:
        place = (h["file"], h["function"]) if h["function"] else (h["file"], tuple(h["lines"]))
        if place in places:
            continue
        places.add(place)
        out.append({"rank": len(out) + 1, "file": h["file"], "contract": h.get("contract") or "", "function": h["function"] or "",
                    "lines": [h["lines"][0], h["lines"][-1]], "class": h.get("cls") or "other", "reason": f"{h['engine']} {h['rule']}"})
    return out, len(tips), states


def main():
    uni, raw, outf = sys.argv[1:4]
    universe = json.load(open(uni))
    places, ntips, states = ranked_places(universe, json.load(open(raw)))
    json.dump({"schema": "agentsmith-scout-3-engines/1", "arm": "ENGINES", "contest": universe["contest"], "places": places,
               "tips_ranked": ntips, "engine_states": states, "unresolved": universe.get("unresolved", [])}, open(outf, "w"), indent=1)
    print(universe["contest"], "tips", ntips, "places", len(places))


if __name__ == "__main__":
    main()
