#!/usr/bin/env python3
"""SCOUT-5 proof list (prereg §5): TRIAGE's ranked High/Medium candidates, top 10, as SCOUT-4 attempts. No AI.

    python3 -I scripts/scout/lists5.py <sample5.json> <hunt answers dir> <out lists5.json>

Per chosen contest: <answers>/<contest>-TRIAGE.md parsed by scout2_lib.parse_anomalies (the last ```json block with "anomalies");
items whose severity is High or Medium; grouped into places in TRIAGE's own order (scout3_lib.raw_order, SCOUT-1's place rule);
first 10 places; list-blind shuffled ids (scout4_lib.attempt_ids). The format is lists4.json's, so build_prove4, verify4 and
build_checks4 read it unchanged. Each item keeps TRIAGE's found_by, evidence and chain.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scout2_lib as L  # noqa: E402
import scout3_lib as T  # noqa: E402
import scout4_lib as S  # noqa: E402

N = 10


def project_list(c, text):
    items, mode = L.parse_anomalies(text)
    hm = [it for it in items if str(it.get("severity", "")).strip().lower() in ("high", "medium")]
    entries = T.raw_order(hm)[:N]
    attempts = [{"id": i, "place": S.place_of(e), "grade_place": e["place"], "arms": ["HUNT"],
                 "items": [m["item"] for m in e["members"]]} for i, e in S.attempt_ids(entries, c)]
    return {"contest": c, "parse_mode": mode, "items": len(items), "hm_items": len(hm), "hunt": entries, "attempts": attempts}


def main():
    s5f, ansd, outf = sys.argv[1:4]
    out = {"schema": "agentsmith-scout-5-lists/1", "N": N, "projects": []}
    for c in json.load(open(s5f))["chosen"]:
        f = os.path.join(ansd, f"{c}-TRIAGE.md")
        d = project_list(c, L.read_text(f) if os.path.exists(f) else "")
        out["projects"].append(d)
        print(c, "items", d["items"], "H/M", d["hm_items"], "attempts", len(d["attempts"]), "parse", d["parse_mode"])
    json.dump(out, open(outf, "w"), indent=1)


if __name__ == "__main__":
    main()
