#!/usr/bin/env python3
"""SCOUT-4 lists and proof attempts (prereg §4), after the sweeps and engine runs, before any proof attempt. No AI.

    python3 -I scripts/scout/lists4.py <sample4.json> <pools4.json> <answers dir> <engines dir> <out lists4.json>

Per project (N = 10):
  AI    the sweep's places in its own order (scout3_lib.raw_order: SCOUT-3's SWEEP_RAW), first 10;
  ENG   <contest>-ENGINES.json places, padded to 10 with seeded pool draws (grade3.pad_engines, SCOUT-3's seed); no engine place
        (empty or missing file) = no ENG arm (None);
  MERGE AI and ENG interleaved (AI1, ENG1, AI2, ...), places already taken skipped, first 10; equals AI when ENG is None;
  RND0  random draw 0 (scout3_lib.draw, seed 20261208), kept for the record; the grader's Monte Carlo uses draws 0..9,999.
Attempts: every place in the union of the AI and ENG top 10 (SCOUT-1's place rule), once, with a shuffled list-blind id
(scout4_lib.attempt_ids). Membership is recorded here and never put in a proof bundle.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import grade  # noqa: E402
import grade3  # noqa: E402
import scout2_lib as L  # noqa: E402
import scout3_lib as T  # noqa: E402
import scout4_lib as S  # noqa: E402


def project_lists(p, pool, ans_text, eng_places):
    c = p["contest"]
    items, mode = L.parse_anomalies(ans_text)
    ai = T.raw_order(items)[:S.N]
    if eng_places:
        padded, short = grade3.pad_engines(eng_places, pool, S.N, c)
        eng = T.as_entries(padded, "E")
    else:
        eng, short = None, None
    mrg = S.merge(ai, eng) if eng else list(ai)
    rnd0 = T.as_entries(T.draw(pool, S.N, S.SEED, c, 0), "R")
    union = []
    for arm, lst in (("AI", ai), ("ENG", eng or [])):
        for e in lst:
            u = next((u for u in union if grade.same_place(u["entry"]["place"], e["place"])), None)
            if u is None:
                u = {"entry": {"place": e["place"], "members": []}, "arms": []}
                union.append(u)
            u["entry"]["members"] += e["members"]
            if arm not in u["arms"]:
                u["arms"].append(arm)
    attempts = [{"id": i, "place": S.place_of(u["entry"]), "grade_place": u["entry"]["place"], "arms": u["arms"],
                 "items": [m["item"] for m in u["entry"]["members"]]}
                for i, u in S.attempt_ids(union, c)]
    return {"contest": c, "parse_mode": mode, "items": len(items), "ai": ai, "eng": eng, "engines_shortfall": short, "merge": mrg,
            "rnd0": rnd0, "attempts": attempts}


def main():
    samplef, poolsf, ansd, engd, outf = sys.argv[1:6]
    pools = json.load(open(poolsf))["pools"]
    out = {"schema": "agentsmith-scout-4-lists/1", "N": S.N, "projects": []}
    for p in json.load(open(samplef))["projects"]:
        c = p["contest"]
        ef = os.path.join(engd, f"{c}-ENGINES.json")
        eng = json.load(open(ef))["places"] if os.path.exists(ef) else None
        d = project_lists(p, pools[c]["pool"], L.read_text(os.path.join(ansd, f"{c}-SWEEP.md")), eng)
        out["projects"].append(d)
        print(c, "attempts", len(d["attempts"]), "eng", "none" if d["eng"] is None else len(d["eng"]))
    json.dump(out, open(outf, "w"), indent=1)


if __name__ == "__main__":
    main()
