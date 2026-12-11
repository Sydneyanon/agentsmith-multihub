"""Three numbers TSK asked to see (11 Dec 2026, "do what needs to be done"), read from the run records only.

  python3 hunt-engine/tools/night_stats.py noise      how much two identical arms differ on the same night (luck)
  python3 hunt-engine/tools/night_stats.py cost       tokens per step, averaged over the nights that recorded them
  python3 hunt-engine/tools/night_stats.py live-bar   progress toward the bar for live mode (LIVE-READINESS.md)

noise: a run record's `replicate_arm` {lists, tokens} is a second copy of the current arm (fresh reviewers, same
prompts and models, sealed with the rest). The gap between the two in matched payout and precision (CERTAIN+PROBABLE)
is the noise a single night carries; a candidate that beats the current arm by less than the largest gap seen so far
has not shown it is better (reported beside rule_candidate.py's decision, which is unchanged).
cost: `tokens_by_step` {step: tokens}.
live-bar: counted unseen graded runs (run_record.scorecard_rule) that put at least one judged High or Medium in
CERTAIN+PROBABLE with precision at least 0.5 there. The bar is LIVE_BAR_RUNS such runs; switching to live is still
TSK's dated word in MODE.json, never this tool's."""
import json, sys
from collections import defaultdict
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C

LIVE_BAR_RUNS = 3
LIVE_BAR_PRECISION = 0.5


def cp(lists):
    """(matched, count, matched payout, precision) of CERTAIN+PROBABLE"""
    L = lists or {}
    n = sum((L.get(k) or {}).get("count") or 0 for k in ("CERTAIN", "PROBABLE"))
    m = sum((L.get(k) or {}).get("matched") or 0 for k in ("CERTAIN", "PROBABLE"))
    pay = sum((L.get(k) or {}).get("payout_usd") or 0 for k in ("CERTAIN", "PROBABLE"))
    return m, n, pay, (m / n if n else 1.0)


def noise(recs):
    rows = []
    for r in recs:
        rep = r.get("replicate_arm")
        if not rep or r.get("grade_state") != "graded": continue
        a, b = cp(r.get("lists")), cp(rep.get("lists"))
        rows.append({"run": r["run_id"], "payout_gap_usd": abs(a[2] - b[2]), "precision_gap": round(abs(a[3] - b[3]), 3),
                     "matched": [a[0], b[0]]})
    return {"nights": len(rows), "rows": rows,
            "largest_payout_gap_usd": max((x["payout_gap_usd"] for x in rows), default=None),
            "largest_precision_gap": max((x["precision_gap"] for x in rows), default=None)}


def cost(recs):
    tot, n = defaultdict(int), defaultdict(int)
    for r in recs:
        for k, v in (r.get("tokens_by_step") or {}).items():
            if isinstance(v, (int, float)): tot[k] += v; n[k] += 1
    avg = {k: round(tot[k] / n[k]) for k in tot}
    return {"nights": max(n.values(), default=0), "average_tokens_by_step": dict(sorted(avg.items(), key=lambda kv: -kv[1]))}


def live_bar(recs):
    import run_record as RR
    passing, counted = [], []
    for r in recs:
        ok, _ = RR.scorecard_rule(r)
        if not ok or r.get("grade_state") != "graded": continue
        m, n, _, prec = cp(r.get("lists"))
        counted.append(r["run_id"])
        if m >= 1 and n and prec >= LIVE_BAR_PRECISION: passing.append(r["run_id"])
    return {"bar": f"{LIVE_BAR_RUNS} unseen graded runs, each with >= 1 judged High/Medium in CERTAIN+PROBABLE and precision >= {LIVE_BAR_PRECISION} there",
            "unseen_graded": len(counted), "passing": passing, "met": len(passing) >= LIVE_BAR_RUNS,
            "note": "information for TSK; live mode is switched only by TSK's dated word in MODE.json"}


def main(argv):
    cmd = argv[0] if argv else ""
    fn = {"noise": noise, "cost": cost, "live-bar": live_bar}.get(cmd)
    if not fn: print(__doc__); return 2
    print(json.dumps(fn(C.records()), indent=1)); return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
