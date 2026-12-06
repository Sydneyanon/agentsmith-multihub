"""CHECKLIST-PILOT sample draw (frozen). Deterministic: same inputs and seed -> same sample.

usage: python3 -I sample.py <DEV-LIB manifest.json> <PHASE-B universe.json> <classmap.json> <out sample.json>

Eligible rows (all must hold):
  - compiles is true and location.tier == "report-lines" (Phase B T1 headline, 186 rows);
  - licence.stored is true (raw answers and PoC tests may quote the code and are committed);
  - class is covered: a `direct` library class, or business-logic whose title matches >= 1 rule;
  - the row's located file is a vulnerable unit of the Phase B universe.
Draw: rows sorted by id, shuffled with random.Random(SEED); taken in that order, skipping a row whose contest already has 4
picks or whose file (contest + path, any commit) is already picked, until N = 20. Arm order per pick: rng.random() < 0.5 -> "A,B" else "B,A",
drawn in pick order from the same rng after the draw. Each attempt gets an opaque 12-hex work-dir name from the same rng.
"""
import json
import random
import re
import sys

SEED = 20261206
N = 20
MAX_PER_CONTEST = 4


def accepted(row, cm):
    c = row["class"]
    if c in cm["direct"]:
        return list(cm["direct"][c]), "direct"
    if c == "business-logic":
        t = row["original_label"]["title"]
        acc = [k for k, rx in cm["business_logic_title_rules"]["rules"] if re.search(rx, t, re.I)]
        return acc, "title-rule" if acc else None
    return [], None


def main():
    man, uni, cmp_, out = sys.argv[1:5]
    rows = json.load(open(man))["rows"]
    units = {(u["closure"].split("/")[-1][:-5]): u for u in json.load(open(uni))["units"] if u["role"] == "vulnerable"}
    cm = json.load(open(cmp_))
    elig = []
    for r in rows:
        if not (r["compiles"] and r["location"]["tier"] == "report-lines" and r["licence"]["stored"]):
            continue
        acc, how = accepted(r, cm)
        if not acc:
            continue
        uid = r["compile"]["closure"].split("/")[-1][:-5]
        if uid not in units:
            continue
        elig.append({"id": r["id"], "contest": r["contest"], "class": r["class"], "accepted": acc, "accepted_from": how,
                     "unit": uid, "main": units[uid]["main"], "solc": r["compile"]["solc"], "solc_flags": r["compile"]["solc_flags"],
                     "remappings": units[uid]["remappings"], "lines": r["location"]["lines"], "functions": r["location"]["functions"],
                     "severity": r["severity"]})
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
    for i, p in enumerate(picks, 1):
        p["pick"] = i
        p["arm_order"] = ["A", "B"] if rng.random() < 0.5 else ["B", "A"]
    for p in picks:
        p["workdir"] = {a: "%012x" % rng.getrandbits(48) for a in ("A", "B")}
    json.dump({"schema": "agentsmith-checklist-pilot-sample/1", "seed": SEED, "n": N, "max_per_contest": MAX_PER_CONTEST,
               "eligible": len(elig), "eligible_by_contest": {c: sum(1 for e in elig if e["contest"] == c) for c in sorted({e["contest"] for e in elig})},
               "eligible_ids": [e["id"] for e in elig], "picks": picks}, open(out, "w"), indent=1)
    print(f"eligible {len(elig)}, picked {len(picks)}")


if __name__ == "__main__":
    main()
