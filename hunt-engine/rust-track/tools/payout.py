"""Estimated Code4rena payout for one graded practice contest (same formula as the Solidity grades).
  python3 rust-track/tools/payout.py <bugs.json> <hm_pool_usd>
bugs.json: [{"id": "H-01", "severity": "High", "n_finders": 3, "ours": true}, ...]  (n_finders = judged count, without us)
Each bug: base shares (High 10, Medium 3) x 0.9^(n-1), split n ways; n counts us as one extra finder when we found it.
Our payout = pool x (sum of our split shares) / (sum of all bug shares)."""
import sys, json
bugs, pool = json.load(open(sys.argv[1])), float(sys.argv[2])
tot = ours = 0.0
for b in bugs:
    n = (b.get("n_finders") or 1) + (1 if b.get("ours") else 0)
    s = (10 if b["severity"].lower().startswith("h") else 3) * 0.9 ** (n - 1)
    tot += s
    if b.get("ours"): ours += s / n
print(json.dumps({"est_payout_usd": round(pool * ours / tot) if tot else 0, "hm_pool_usd": pool}))
