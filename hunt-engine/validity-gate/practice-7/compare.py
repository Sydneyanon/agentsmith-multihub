"""Pre-registered comparison for practice 7. Run only after verdicts/ is committed (sealed) and grade is committed.
   python3 compare.py > comparison.json"""
import json
from pathlib import Path
H = Path(__file__).resolve().parent
HE = H.parents[1]
grade = json.load(open(HE / "practice/grades/07-2026-04-monetrix.json"))
claims = json.load(open(H / "claims-gated.json"))          # [{"id","tier"}] sealed with the verdicts
ids = [c["id"] for c in claims]; tier = {c["id"]: c["tier"] for c in claims}
bug_of = grade["claim_matches"]                              # {claim id: bug id}
N = grade["finders"]                                         # {bug id: n finders without us}
SEV = grade["severity"]                                      # {bug id: "High"|"Medium"}
POOL = grade["hm_pool_usd"]
W = {"High": 10, "Medium": 3}


def payout(bugs):
    bugs = set(bugs)
    nn = {k: v + (1 if k in bugs else 0) for k, v in N.items()}
    pie = {k: W[SEV[k]] * 0.9 ** (nn[k] - 1) for k in N}
    tot = sum(pie.values())
    return round(sum(POOL * pie[k] / nn[k] / tot for k in bugs)) if tot else 0


def up(x):
    return str(x or "").upper().strip()


V = H / "verdicts"
opus = {c["id"]: c for c in json.load(open(V / "opus.json"))["claims"]}
fable = {c["id"]: c for c in json.load(open(V / "fable.json"))["claims"]}
assert set(opus) == set(ids) == set(fable), (set(ids) - set(opus), set(ids) - set(fable))

f = {}
for i in ids:
    o, b = opus[i], fable[i]
    c4 = o.get("c4") or {}
    f[i] = {"c1": up(o["c1"]["verdict"]) == "PASS", "c2": up(o["c2"]["verdict"]) == "PASS",
            "c3": up(o["c3"]["verdict"]) == "PASS",
            "c4_kept": not (bool(c4.get("duplicate_of")) and c4.get("keep") not in (None, i)),
            "opus": up(o["c5"]["verdict"]), "fable": up(b["c5"]["verdict"]),
            "fable_c3": up(b["c3"]["verdict"]) == "PASS"}

RULES = {
    "all_claims": lambda x, i: True,
    "sure_tier": lambda x, i: tier[i] == "sure",
    "gate_v1": lambda x, i: x["c1"] and x["c2"] and x["c3"] and x["c4_kept"] and x["opus"] == "VALID" and x["fable"] == "VALID",
    "gate_v2": lambda x, i: x["c3"] and "VALID" in (x["opus"], x["fable"]),
    "gate_v2_plus_c4_merge": lambda x, i: x["c3"] and x["c4_kept"] and "VALID" in (x["opus"], x["fable"]),
    "opus_judge_alone": lambda x, i: x["opus"] == "VALID",
    "fable_judge_alone": lambda x, i: x["fable"] == "VALID",
}
all_bugs = sorted(set(bug_of.values()))
all_pay = payout(all_bugs)
out = {"sets": {}, "per_claim": {i: {"tier": tier[i], "label": bug_of.get(i, "unmatched"), **f[i]} for i in ids}}
for name, r in RULES.items():
    s = [i for i in ids if r(f[i], i)]
    m = [i for i in s if i in bug_of]
    bugs = sorted(set(bug_of[i] for i in m))
    out["sets"][name] = {"claims": len(s), "ids": s, "matched": len(m), "matched_ids": m,
                         "precision": round(len(m) / len(s), 3) if s else None,
                         "judged_bugs_caught": bugs, "highs_lost": [b for b in all_bugs if SEV[b] == "High" and b not in bugs],
                         "payout_usd": payout(bugs),
                         "payout_share_of_all_matched": round(payout(bugs) / all_pay, 3) if all_pay else None,
                         "unmatched_survivors": [i for i in s if i not in bug_of]}
v2 = out["sets"]["gate_v2"]
out["v2_promotion_condition"] = {
    "precision_ge_0.75": (v2["precision"] or 0) >= 0.75,
    "payout_ge_80pct": None if not all_pay else v2["payout_share_of_all_matched"] >= 0.8,
    "no_high_lost": not v2["highs_lost"],
}
out["v2_promotion_condition"]["met"] = all(v is True for v in out["v2_promotion_condition"].values())
print(json.dumps(out, indent=1))
