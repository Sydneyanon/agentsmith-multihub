"""Compare the sealed gate verdicts with the practice-6 grade. Run only after verdicts/ is committed.
   python3 hunt-engine/validity-gate/practice-6/compare.py > hunt-engine/validity-gate/practice-6/comparison.json"""
import json
from pathlib import Path

H = Path(__file__).resolve().parent
grade = json.load(open(H.parents[1] / "practice/grades/06-2025-07-cap.json"))
# claim -> judged bug, from the grade file (sure_matches + judges_call_matches)
bug_of = {k: v.split(" ")[0] for k, v in {**grade["sure_matches"], **grade["judges_call_matches"]}.items()}
ids = json.load(open(H / "batches.json"))
ids = ids["B1"] + ids["B2"]

V = H / "verdicts"
opus, fable = {}, {}
for b in ("B1", "B2"):
    for c in json.load(open(V / f"opus-{b}.json"))["claims"]:
        opus[c["id"]] = c
    for c in json.load(open(V / f"fable-{b}.json"))["claims"]:
        fable[c["id"]] = c
assert set(opus) == set(ids) == set(fable), (set(ids) - set(opus), set(ids) - set(fable))

# per-bug payout: the grade's own formula and finder counts (reproduces est_payout_usd_with_judges_call = 13114
# and est_payout_usd_sure_tier = 1517)
N = {"M-01": 5, "M-02": 4, "M-03": 7, "M-04": 8, "M-05": 1, "M-06": 3, "M-07": 3, "M-08": 4, "M-09": 7, "M-10": 9}
POOL = grade["pool_usd"]


def payout(bugs):
    nn = {k: v + (1 if k in bugs else 0) for k, v in N.items()}
    tot = sum(0.9 ** (v - 1) for v in nn.values())
    return round(sum(POOL * 0.9 ** (nn[k] - 1) / nn[k] / tot for k in bugs))


def up(x):
    return str(x or "").upper().strip()


fails = {}
for i in ids:
    o, f = opus[i], fable[i]
    c4 = o.get("c4") or {}
    dup = bool(c4.get("duplicate_of")) and c4.get("keep") not in (None, i)
    fails[i] = {
        "c1": up(o["c1"]["verdict"]) != "PASS",
        "c2": up(o["c2"]["verdict"]) != "PASS",
        "c3": up(o["c3"]["verdict"]) != "PASS",
        "c4": dup,
        "c5": not (up(o["c5"]["verdict"]) == "VALID" and up(f["verdict"]) == "VALID"),
        "c5_loose": up(o["c5"]["verdict"]) == "INVALID" or up(f["verdict"]) == "INVALID",
        "opus_c5": up(o["c5"]["verdict"]), "fable": up(f["verdict"]),
    }

matched = [i for i in ids if i in bug_of]
unmatched = [i for i in ids if i not in bug_of]
all_bugs = sorted(set(bug_of.values()))


def summarize(checks):
    surv = [i for i in ids if not any(fails[i][c] for c in checks)]
    sm = [i for i in surv if i in bug_of]
    bugs = sorted(set(bug_of[i] for i in sm))
    return {
        "checks": checks, "surviving": surv, "surviving_n": len(surv), "surviving_matched": sm,
        "precision_by_claim": round(len(sm) / len(surv), 3) if surv else None,
        "unmatched_removed": len([i for i in unmatched if i not in surv]), "unmatched_total": len(unmatched),
        "matched_removed": [i for i in matched if i not in surv], "matched_total": len(matched),
        "judged_bugs_kept": bugs, "judged_bugs_lost": [b for b in all_bugs if b not in bugs],
        "payout_kept_usd": payout(bugs), "payout_all_matched_usd": payout(all_bugs),
    }


out = {
    "per_check_alone": {c: summarize([c]) for c in ("c1", "c2", "c3", "c4", "c5", "c5_loose")},
    "gate_primary": summarize(["c1", "c2", "c3", "c4", "c5"]),
    "gate_with_c5_loose": summarize(["c1", "c2", "c3", "c4", "c5_loose"]),
    "checks_1_to_4_only": summarize(["c1", "c2", "c3", "c4"]),
    "c5_only_both_judges": summarize(["c5"]),
    "per_claim": {i: {"label": bug_of.get(i, "unmatched"), **fails[i]} for i in ids},
}
print(json.dumps(out, indent=1))
