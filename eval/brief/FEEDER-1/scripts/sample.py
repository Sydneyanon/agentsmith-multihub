"""FEEDER-1 sample draw (frozen). Deterministic: same inputs and seed -> same sample.

usage: python3 -I sample.py <DEV-LIB manifest.json> <PHASE-B universe.json> <CHECKLIST-PILOT classmap.json>
                            <CHECKLIST-PILOT sample.json> <out sample.json>

Eligible rows (all must hold):
  - compiles is true and location.tier == "report-lines" (Phase B T1 headline set, 186 rows);
  - licence.stored is true (answers and PoC tests may quote the code and are committed);
  - the row's located file is a vulnerable unit of the Phase B universe (so Phase B engine output exists for it);
  - the row is NOT one of the 20 CHECKLIST-PILOT picks, and its file (contest + path, any commit) is not the file of any of them.
Any class. Accepted report classes (secondary metric only): the CHECKLIST-PILOT classmap (direct, or business-logic title rules);
a row the classmap does not cover (input-validation, unchecked-call, arbitrary-call, other, or business-logic with no matching
title rule) accepts exactly ["other"].
Draw: rows sorted by id, shuffled with random.Random(SEED); taken in that order, skipping a row whose contest already has
MAX_PER_CONTEST picks or whose file (contest + path) is already picked, until N = 15. Then, from the same rng, in pick order:
arm order (rng.random() < 0.5 -> ["A", "T"] else ["T", "A"]); then, in pick order, one opaque 12-hex work-dir name per arm (A, T).
"""
import json
import random
import re
import sys

SEED = 20261207
N = 15
MAX_PER_CONTEST = 3
ARMS = ("A", "T")


def accepted(row, cm):
    c = row["class"]
    if c in cm["direct"]:
        return list(cm["direct"][c]), "direct"
    if c == "business-logic":
        t = row["original_label"]["title"]
        acc = [k for k, rx in cm["business_logic_title_rules"]["rules"] if re.search(rx, t, re.I)]
        if acc:
            return acc, "title-rule"
    return ["other"], "fallback-other"


def main():
    man, uni, cmp_, pilot, out = sys.argv[1:6]
    rows = json.load(open(man))["rows"]
    units = {(u["closure"].split("/")[-1][:-5]): u for u in json.load(open(uni))["units"] if u["role"] == "vulnerable"}
    cm = json.load(open(cmp_))
    pp = json.load(open(pilot))["picks"]
    pilot_ids = {p["id"] for p in pp}
    pilot_files = {(p["contest"], p["main"]) for p in pp}
    assert len(pilot_ids) == 20 and len(pilot_files) == 20
    elig, excluded = [], []
    for r in rows:
        if not (r["compiles"] and r["location"]["tier"] == "report-lines" and r["licence"]["stored"]):
            continue
        uid = r["compile"]["closure"].split("/")[-1][:-5]
        if uid not in units:
            continue
        main_ = units[uid]["main"]
        if r["id"] in pilot_ids or (r["contest"], main_) in pilot_files:
            excluded.append(r["id"])
            continue
        acc, how = accepted(r, cm)
        elig.append({"id": r["id"], "contest": r["contest"], "class": r["class"], "title": r["original_label"]["title"],
                     "accepted": acc, "accepted_from": how, "unit": uid, "main": main_, "solc": r["compile"]["solc"],
                     "solc_flags": r["compile"]["solc_flags"], "remappings": units[uid]["remappings"],
                     "lines": r["location"]["lines"], "functions": r["location"]["functions"], "severity": r["severity"]})
    elig.sort(key=lambda x: x["id"])
    rng = random.Random(SEED)
    order = list(elig)
    rng.shuffle(order)
    picks, per_c, files = [], {}, set()
    for x in order:
        if len(picks) == N:
            break
        if per_c.get(x["contest"], 0) >= MAX_PER_CONTEST or (x["contest"], x["main"]) in files:
            continue
        picks.append(x)
        per_c[x["contest"]] = per_c.get(x["contest"], 0) + 1
        files.add((x["contest"], x["main"]))
    assert len(picks) == N
    for i, p in enumerate(picks, 1):
        p["pick"] = i
        p["arm_order"] = ["A", "T"] if rng.random() < 0.5 else ["T", "A"]
    for p in picks:
        p["workdir"] = {a: "%012x" % rng.getrandbits(48) for a in ARMS}
    json.dump({"schema": "agentsmith-feeder-1-sample/1", "seed": SEED, "n": N, "max_per_contest": MAX_PER_CONTEST,
               "excluded_checklist_pilot": sorted(excluded), "eligible": len(elig),
               "eligible_by_contest": {c: sum(1 for e in elig if e["contest"] == c) for c in sorted({e["contest"] for e in elig})},
               "eligible_ids": [e["id"] for e in elig], "picks": picks}, open(out, "w"), indent=1)
    print(f"excluded (pilot) {len(excluded)}, eligible {len(elig)}, picked {len(picks)}")


if __name__ == "__main__":
    main()
