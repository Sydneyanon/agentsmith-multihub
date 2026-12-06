"""HUNTER-2 sample draw (frozen). Deterministic: same inputs and seed -> same sample.
Fork of eval/brief/FEEDER-1/scripts/sample.py (commit 41ef08a); changes: also excludes FEEDER-1, tip-first order, alternating arms.

usage: python3 -I sample.py <DEV-LIB manifest.json> <PHASE-B universe.json> <PHASE-B raw/engines-raw.json>
                            <CHECKLIST-PILOT classmap.json> <CHECKLIST-PILOT sample.json> <FEEDER-1 sample.json> <out sample.json>

Eligible rows (all must hold), as FEEDER-1:
  - compiles is true and location.tier == "report-lines";
  - licence.stored is true;
  - the row's located file is a vulnerable unit of the Phase B universe (so Phase B engine output exists for it);
and, new here:
  - the row is NOT one of the 20 CHECKLIST-PILOT picks or the 15 FEEDER-1 picks, and its file (contest + path) is not the file
    of any of those 35 picks.
Accepted report classes (secondary only): the CHECKLIST-PILOT classmap rule, exactly as FEEDER-1.
Tips available: the number of RANKED tips Phase B engines give for the row's file (the hints.py rule, before the cap; finding-
blind: it depends only on the unit). A row "has tips" if that number is >= 1.
Draw: rows sorted by id, shuffled with random.Random(SEED); then stably re-ordered so rows that have tips come first (the
preference asked for in the brief); taken in that order, skipping a row whose contest already has MAX_PER_CONTEST picks or whose
file is already picked, until N = 15 or the pool is exhausted. Then from the same rng: one coin (rng.random() < 0.5 -> pick 1
runs A first, else H first) and the arms alternate from there (pick 2 the other way, and so on); then, in pick order, one opaque
12-hex work-dir name per arm (A, H).
"""
import json
import random
import re
import sys

SEED = 20261208
N = 15
MAX_PER_CONTEST = 3
ARMS = ("A", "H")
STYLE = {"naming-convention", "solc-version", "pragma", "too-many-digits", "assembly", "dead-code", "boolean-equal",
         "cyclomatic-complexity", "missing-inheritance", "redundant-statements", "unused-state", "constable-states",
         "immutable-states", "cache-array-length", "costly-loop"}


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


def n_tips(u):
    """distinct ranked tips in the main file (same sources, drop list and dedupe key as hints.py)"""
    main, seen = u["main"], set()
    for f in u["structural"].get("findings", []):
        if f["file"] == main:
            seen.add(("Structural", f["class"], f.get("function"), (f["line"], f["line"])))
    for q in u["weirdness"].get("questions", []):
        if q["file"] == main:
            ls = [q["line"]] + list(q.get("mechanism_lines") or [])
            seen.add(("Weirdness", f"{q['rule']} {q['class'].replace('anomaly/', '')}", q.get("function"), (min(ls), max(ls))))
    for d in u["slither"].get("detections", []):
        el = [e for e in d["elements"] if e["file"] == main]
        if el and d["check"] not in STYLE:
            fn = next((e["name"] for e in el if e["type"] == "function"), None)
            seen.add(("Slither", d["check"], fn, tuple(el[0]["lines"])))
    return len(seen)


def main():
    man, uni, raw, cmp_, pilot, feeder, out = sys.argv[1:8]
    rows = json.load(open(man))["rows"]
    units = {(u["closure"].split("/")[-1][:-5]): u for u in json.load(open(uni))["units"] if u["role"] == "vulnerable"}
    eng = json.load(open(raw))
    cm = json.load(open(cmp_))
    prev = json.load(open(pilot))["picks"] + json.load(open(feeder))["picks"]
    prev_ids = {p["id"] for p in prev}
    prev_files = {(p["contest"], p["main"]) for p in prev}
    assert len(prev_ids) == 35 and len(prev_files) == 35
    elig, excluded = [], []
    for r in rows:
        if not (r["compiles"] and r["location"]["tier"] == "report-lines" and r["licence"]["stored"]):
            continue
        uid = r["compile"]["closure"].split("/")[-1][:-5]
        if uid not in units:
            continue
        main_ = units[uid]["main"]
        if r["id"] in prev_ids or (r["contest"], main_) in prev_files:
            excluded.append(r["id"])
            continue
        assert eng[uid]["main"] == main_
        acc, how = accepted(r, cm)
        elig.append({"id": r["id"], "contest": r["contest"], "class": r["class"], "title": r["original_label"]["title"],
                     "accepted": acc, "accepted_from": how, "unit": uid, "main": main_, "solc": r["compile"]["solc"],
                     "solc_flags": r["compile"]["solc_flags"], "remappings": units[uid]["remappings"],
                     "lines": r["location"]["lines"], "functions": r["location"]["functions"], "severity": r["severity"],
                     "n_tips_ranked": n_tips(eng[uid])})
    elig.sort(key=lambda x: x["id"])
    rng = random.Random(SEED)
    order = list(elig)
    rng.shuffle(order)
    order.sort(key=lambda x: x["n_tips_ranked"] == 0)  # stable: tip rows first, shuffled order kept within each group
    picks, per_c, files = [], {}, set()
    for x in order:
        if len(picks) == N:
            break
        if per_c.get(x["contest"], 0) >= MAX_PER_CONTEST or (x["contest"], x["main"]) in files:
            continue
        picks.append(x)
        per_c[x["contest"]] = per_c.get(x["contest"], 0) + 1
        files.add((x["contest"], x["main"]))
    first = "A" if rng.random() < 0.5 else "H"
    for i, p in enumerate(picks, 1):
        p["pick"] = i
        a = first if i % 2 == 1 else ("H" if first == "A" else "A")
        p["arm_order"] = [a, "H" if a == "A" else "A"]
    for p in picks:
        p["workdir"] = {a: "%012x" % rng.getrandbits(48) for a in ARMS}
    json.dump({"schema": "agentsmith-hunter-2-sample/1", "seed": SEED, "n_target": N, "n": len(picks),
               "max_per_contest": MAX_PER_CONTEST, "excluded_previous": sorted(excluded), "eligible": len(elig),
               "eligible_files": len({(e["contest"], e["main"]) for e in elig}),
               "eligible_with_tips": sum(1 for e in elig if e["n_tips_ranked"]),
               "eligible_by_contest": {c: sum(1 for e in elig if e["contest"] == c) for c in sorted({e["contest"] for e in elig})},
               "eligible_ids": [e["id"] for e in elig], "picks": picks}, open(out, "w"), indent=1)
    print(f"excluded (previous) {len(excluded)}, eligible {len(elig)}, picked {len(picks)}, "
          f"picks with tips {sum(1 for p in picks if p['n_tips_ranked'])}")


if __name__ == "__main__":
    main()
