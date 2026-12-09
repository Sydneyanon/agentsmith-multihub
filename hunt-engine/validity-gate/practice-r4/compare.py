"""Practice r4 (Rust, mantra-dex): compare the SEALED gate verdicts with the per-claim grade. Pre-registered: committed
before any claim existed. Run only after verdicts/ and the seal are committed AND the grade file is committed.
   python3 hunt-engine/validity-gate/practice-r4/compare.py > hunt-engine/validity-gate/practice-r4/comparison.json
Inputs:
  verdicts/claims-index.json   [{"id","tier"}...]   every claim of the run (A, B, C), from the seal
  verdicts/opus-*.json         {"claims":[{"id","c1":{"verdict"},"c2":..,"c3":..,"c4":{"duplicate_of","keep"},"c5":{"verdict","severity"}}]}
  verdicts/fable-*.json        {"claims":[{"id","verdict","severity"}]}
  ../../practice/grades/rust-04-mantra-dex.json
      "per_claim": {claim_id: "H-01" | "M-03" | null}, "bugs": [{"id","severity","n_finders"}], "hm_pool_usd"
Gate v1 (VALIDITY-GATE.md as pre-registered): survives iff Opus c1, c2, c3 PASS, c4 kept, and BOTH judges VALID.
Gate v2 (proposed there): survives iff Opus c3 PASS, c4 kept, and EITHER judge VALID (c1, c2 are shown, never remove).
Payout: Code4rena formula as rust-track/tools/payout.py (High 10, Medium 3 shares x 0.9^(n-1), split n ways, we are one
extra finder on each bug we catch). v2 promotion: precision >= 0.75, payout kept >= 80% of all matched payout, no High lost."""
import json, glob
from pathlib import Path

H = Path(__file__).resolve().parent
grade = json.load(open(H.parents[1] / "practice/grades/rust-04-mantra-dex.json"))
bug_of = {k: v for k, v in grade["per_claim"].items() if v}
BUGS = {b["id"]: b for b in grade["bugs"]}
POOL = float(grade["hm_pool_usd"])
idx = json.load(open(H / "verdicts/claims-index.json"))
ids = [c["id"] for c in idx]
tier = {c["id"]: c["tier"] for c in idx}
opus, fable = {}, {}
for f in sorted(glob.glob(str(H / "verdicts/opus-*.json"))):
    for c in json.load(open(f))["claims"]:
        opus[c["id"]] = c
for f in sorted(glob.glob(str(H / "verdicts/fable-*.json"))):
    for c in json.load(open(f))["claims"]:
        fable[c["id"]] = c
assert set(opus) == set(ids) == set(fable), (set(ids) - set(opus), set(ids) - set(fable))


def up(x):
    return str(x or "").upper().strip()


def payout(bugs):
    tot = ours = 0.0
    for b in BUGS.values():
        n = int(b["n_finders"]) + (1 if b["id"] in bugs else 0)
        s = (10 if b["severity"].lower().startswith("h") else 3) * 0.9 ** (n - 1)
        tot += s
        if b["id"] in bugs:
            ours += s / n
    return round(POOL * ours / tot) if tot else 0


F = {}
for i in ids:
    o, f = opus[i], fable[i]
    c4 = o.get("c4") or {}
    dup = bool(c4.get("duplicate_of")) and c4.get("keep") not in (None, i)
    ov, fv = up(o["c5"]["verdict"]), up(f["verdict"])
    F[i] = {"c1": up(o["c1"]["verdict"]) != "PASS", "c2": up(o["c2"]["verdict"]) != "PASS",
            "c3": up(o["c3"]["verdict"]) != "PASS", "c4": dup, "opus": ov, "fable": fv,
            "c5_both": not (ov == "VALID" and fv == "VALID"), "c5_either": not (ov == "VALID" or fv == "VALID"),
            "opus_alone": ov != "VALID", "fable_alone": fv != "VALID"}


def summarize(name, keep):
    surv = [i for i in ids if keep(i)]
    sm = [i for i in surv if i in bug_of]
    bugs = sorted(set(bug_of[i] for i in sm))
    all_bugs = sorted(set(bug_of.values()))
    return {"set": name, "claims": len(surv), "matched": len(sm),
            "precision": round(len(sm) / len(surv), 3) if surv else None,
            "judged_bugs_caught": bugs, "judged_bugs_caught_n": len(bugs), "judged_hm_total": len(BUGS),
            "highs_caught": [b for b in bugs if BUGS[b]["severity"].lower().startswith("h")],
            "highs_lost_vs_all_claims": [b for b in all_bugs if b not in bugs and BUGS[b]["severity"].lower().startswith("h")],
            "est_payout_usd": payout(bugs), "payout_all_matched_usd": payout(all_bugs),
            "unmatched_survivors": [i for i in surv if i not in bug_of], "surviving": surv}


sets = [
    summarize("all claims", lambda i: True),
    summarize("sure tier", lambda i: tier[i] == "sure"),
    summarize("gate v1 survivors", lambda i: not any(F[i][c] for c in ("c1", "c2", "c3", "c4", "c5_both"))),
    summarize("gate v2 survivors", lambda i: not any(F[i][c] for c in ("c3", "c4", "c5_either"))),
    summarize("gate v2 without check 4", lambda i: not any(F[i][c] for c in ("c3", "c5_either"))),
    summarize("Opus judge alone (VALID)", lambda i: not F[i]["opus_alone"]),
    summarize("Fable judge alone (VALID)", lambda i: not F[i]["fable_alone"]),
]
v2 = sets[3]
allm = sets[0]["est_payout_usd"]
cond = {"precision_ge_0.75": (v2["precision"] or 0) >= 0.75,
        "payout_kept_ge_80pct": allm == 0 or v2["est_payout_usd"] >= 0.8 * allm,
        "no_high_lost": not v2["highs_lost_vs_all_claims"]}
out = {"sets": sets, "v2_promotion_condition": {**cond, "met": all(cond.values()),
       "payout_kept_fraction": round(v2["est_payout_usd"] / allm, 3) if allm else None},
       "per_claim": {i: {"tier": tier[i], "label": bug_of.get(i, "unmatched"), **F[i]} for i in ids}}
print(json.dumps(out, indent=1))
