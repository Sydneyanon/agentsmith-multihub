"""Part 2: which evidence features separate matched from unmatched claims; small conjunctive rules; leave-one-contest-out.
  python3 hunt-engine/certain-study/analyse.py  -> certain-study/results.json (+ prints a summary)
Inputs: claims-table.json (build_table.py, mech_features.py), readers/<contest>.<model>.json, readers/clusters.<model>.json,
fixcheck/*.json. Outcome = matched (grade files). Payout = the grade's own formula per contest."""
import json, math, itertools, collections, glob, re
from pathlib import Path
H = Path(__file__).resolve().parent
T = json.load(open(H / "claims-table.json")); rows = T["rows"]; PAY = T["payout_model"]
CONTESTS = ["2025-07-cap", "2024-11-mantra-dex", "2026-04-k2", "2026-04-monetrix"]
def first(v):
    if v is None: return None
    if isinstance(v, (int, float)): return v
    return re.split(r"[\s:(;,]", str(v).strip().lower(), maxsplit=1)[0]

# ---------- reader features ----------
R = {}
for f in glob.glob(str(H / "readers/*.*.json")):
    if "clusters" in f: continue
    d = json.load(open(f))
    for c in d["claims"]: R[(d["contest"], d["reader"], c["id"])] = c
FIELDS = ["unmodified_code", "public_entry_only", "actor_unprivileged", "stand_in_price_or_state", "inscope_mock",
          "outside_mock_fidelity", "harm_assert", "harm_size", "harm_recoverable", "preconditions_public",
          "unrealistic_setup", "intended_same_root", "v12_listed", "bug_class", "test_strength", "refuter_flaw",
          "refuter_kind", "refuter_confidence"]
for r in rows:
    for m in ("opus", "fable"):
        c = R.get((r["contest"], m, r["id"]), {})
        for k in FIELDS: r[f"{m}_{k}"] = first(c.get(k))
        r[f"{m}_n_pre"] = len(c.get("preconditions") or []) if c else None

def kappa(a, b):
    pairs = [(x, y) for x, y in zip(a, b) if x is not None and y is not None]
    if not pairs: return None, 0, None
    n = len(pairs); po = sum(x == y for x, y in pairs) / n
    ca, cb = collections.Counter(x for x, _ in pairs), collections.Counter(y for _, y in pairs)
    pe = sum(ca[k] * cb[k] for k in set(ca) | set(cb)) / n / n
    return (round((po - pe) / (1 - pe), 2) if pe < 1 else 1.0), n, round(po, 2)
agreement = {}
for k in FIELDS:
    a = [r.get(f"opus_{k}") for r in rows]; b = [r.get(f"fable_{k}") for r in rows]
    kp, n, po = kappa(a, b); agreement[k] = dict(kappa=kp, n=n, raw_agreement=po)

# ---------- clusters: independent re-finding ----------
for m in ("opus", "fable"):
    p = H / f"readers/clusters.{m}.json"
    if not p.exists(): continue
    cl = json.load(open(p))["contests"]
    for r in rows:
        g = next((g["members"] for g in cl.get(r["contest"], []) if r["id"] in g["members"]), [r["id"]])
        r[f"{m}_n_reviewers"] = len({x.split("-")[0] for x in g}); r[f"{m}_group_size"] = len(g)

# ---------- fix-check ----------
FX = {}
for f in glob.glob(str(H / "fixcheck/*.json")):
    for c in json.load(open(f))["claims"]: FX[(json.load(open(f))["contest"], c["id"])] = c
for r in rows:
    c = FX.get((r["contest"], r["id"]))
    r["fix_result"] = c.get("result") if c else None
    r["fix_replayed"] = c.get("replays_before") if c else None

# ---------- binary features ----------
def both(k, ok):  # both readers say ok
    return lambda r: r.get(f"opus_{k}") in ok and r.get(f"fable_{k}") in ok
def either(k, ok): return lambda r: r.get(f"opus_{k}") in ok or r.get(f"fable_{k}") in ok
def nmax(k, n): return lambda r: (r.get(f"opus_{k}") or 0) >= n and (r.get(f"fable_{k}") or 0) >= n
F = {
 # opinion (today's CERTAIN ingredients) - reported for comparison, excluded from the evidence-only rule search
 "J:both_judges_valid": lambda r: r["both_valid"], "J:either_judge_valid": lambda r: r["either_valid"],
 "J:opus_judge_valid": lambda r: r["opus"] == "VALID", "J:fable_judge_valid": lambda r: r["fable"] == "VALID",
 "S:tier_sure": lambda r: r["tier"] == "sure",
 # claim facts
 "C:claimed_high": lambda r: str(r["severity_claimed"]).lower().startswith("h"),
 "C:claimed_medium_plus": lambda r: str(r["severity_claimed"]).lower()[:1] in ("h", "m", "c"),
 "C:first_pass_reviewer": lambda r: r["first_pass"],
 # mechanical
 "M:asserts>=1": lambda r: r["m_asserts"] >= 1, "M:asserts>=3": lambda r: r["m_asserts"] >= 3,
 "M:no_expect_revert": lambda r: r["m_expect_revert"] == 0,
 "M:no_storage_cheat": lambda r: not r["m_cheat_store"], "M:no_mock_in_test": lambda r: not r["m_mockcall"],
 "M:no_admin_prank": lambda r: not r["m_prank_admin"], "M:no_big_warp": lambda r: not r["m_big_warp"],
 "M:not_mock_only": lambda r: not r["m_mock_only_self"] and not r["m_name_says_attempt"],
 "M:no_console": lambda r: r["m_console"] == 0,
 # blind readers (both agree)
 "R:unmodified_code": both("unmodified_code", {"yes"}), "R:public_entry_only": both("public_entry_only", {"yes"}),
 "R:actor_unprivileged": both("actor_unprivileged", {"yes"}),
 "R:no_stand_in": both("stand_in_price_or_state", {"no"}), "R:no_inscope_mock": both("inscope_mock", {"no"}),
 "R:outside_mocks_ok": both("outside_mock_fidelity", {"none-mocked", "real-or-documented"}),
 "R:no_outside_mock": both("outside_mock_fidelity", {"none-mocked"}),
 "R:asserts_loss": both("harm_assert", {"loss-numeric"}),
 "R:asserts_loss_or_accounting": both("harm_assert", {"loss-numeric", "accounting-numeric"}),
 "R:asserts_loss_or_acct_either": either("harm_assert", {"loss-numeric", "accounting-numeric"}),
 "R:not_revert_only": lambda r: r.get("opus_harm_assert") not in ("revert-or-dos", "state-diff", "logged-only", "none") and r.get("fable_harm_assert") not in ("revert-or-dos", "state-diff", "logged-only", "none"),
 "R:harm_material+": both("harm_size", {"material", "large", "total"}),
 "R:harm_large+": both("harm_size", {"large", "total"}),
 "R:harm_not_dust": lambda r: r.get("opus_harm_size") not in ("dust", "none") and r.get("fable_harm_size") not in ("dust", "none"),
 "R:dos_permanent_or_value": lambda r: all(r.get(f"{m}_harm_recoverable") in ("permanent", "n/a", "until-admin-acts") for m in ("opus", "fable")),
 "R:preconds_all_public": both("preconditions_public", {"all"}),
 "R:preconds_some+_public": both("preconditions_public", {"all", "some"}),
 "R:realistic_setup": both("unrealistic_setup", {"no"}),
 "R:not_intended": both("intended_same_root", {"no", "related-only"}),
 "R:not_known_both": lambda r: not (r.get("opus_intended_same_root") == "yes" and r.get("fable_intended_same_root") == "yes"),
 "R:not_intended_strict": both("intended_same_root", {"no"}),
 "R:strength>=4": nmax("test_strength", 4), "R:strength>=3": nmax("test_strength", 3),
 "R:refuter_no_high": lambda r: r.get("opus_refuter_confidence") != "high" and r.get("fable_refuter_confidence") != "high",
 "R:refuter_no_flaw_either": lambda r: r.get("opus_refuter_flaw") == "no" or r.get("fable_refuter_flaw") == "no",
 "R:refuter_kind_benign": lambda r: all(r.get(f"{m}_refuter_kind") not in ("privileged-actor", "intended-or-known", "unreachable-state", "harm-not-real", "mock-or-stand-in") for m in ("opus", "fable")),
 "R:found_by_2+_reviewers": lambda r: max(r.get("opus_n_reviewers") or 1, r.get("fable_n_reviewers") or 1) >= 2,
 "R:class_accounting_or_liq": lambda r: r.get("opus_bug_class") in ("accounting/math", "liquidation", "rounding/precision", "reward-distribution"),
}
for k, f in F.items():
    for r in rows: r["f_" + k] = bool(f(r))

# ---------- metrics ----------
def wilson(k, n, z=1.96):
    if n == 0: return (None, None)
    p = k / n; d = 1 + z * z / n; c = p + z * z / (2 * n); s = z * math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))
    return (round((c - s) / d, 2), round((c + s) / d, 2))
def payout(contest, bugs):
    P = PAY[contest]; N = P["finders"]; bugs = set(b for b in bugs if b)
    if not bugs: return 0.0
    if P["kind"] == "sherlock":
        nn = {k: v + (k in bugs) for k, v in N.items()}; tot = sum(0.9 ** (v - 1) for v in nn.values())
        return sum(P["pool"] * 0.9 ** (nn[k] - 1) / nn[k] / tot for k in bugs)
    tot = ours = 0.0
    for k, v in N.items():
        n = v + (k in bugs); s = (10 if P["sev"][k].lower().startswith("h") else 3) * 0.9 ** (n - 1); tot += s
        if k in bugs: ours += s / n
    return P["pool"] * ours / tot
ALLBUGS = {c: {r["bug"] for r in rows if r["contest"] == c and r["matched"]} for c in CONTESTS}
ALLPAY = {c: payout(c, ALLBUGS[c]) for c in CONTESTS}
def evaluate(sel, contests=CONTESTS):
    S = [r for r in rows if r["contest"] in contests and sel(r)]
    k = sum(r["matched"] for r in S); n = len(S)
    bugs = {(r["contest"], r["bug"]) for r in S if r["matched"]}
    highs = {b for b in bugs if b[1].startswith("H")}
    pay = sum(payout(c, {b for cc, b in bugs if cc == c}) for c in contests)
    allpay = sum(ALLPAY[c] for c in contests)
    per = {c: dict(n=sum(r["contest"] == c for r in S), matched=sum(r["matched"] for r in S if r["contest"] == c),
                   bugs=sorted(b for cc, b in bugs if cc == c)) for c in contests}
    return dict(n=n, matched=k, precision=round(k / n, 3) if n else None, ci95=wilson(k, n), bugs=len(bugs),
                highs=len(highs), payout_usd=round(pay), payout_share=round(pay / allpay, 3) if allpay else None, per_contest=per)

single = {k: evaluate(lambda r, k=k: r["f_" + k]) for k in F}
base = evaluate(lambda r: True)

# ---------- rule search: conjunctions of <= 4 evidence features (no J:/S: opinion features) ----------
EV = [k for k in F if not k.startswith(("J:", "S:"))]
def rule_fn(ks): return lambda r: all(r["f_" + k] for k in ks)
def search(train, min_n=4, maxk=4, pmin=0.9, key="bugs", pool=None):
    """best rule on the training contests: precision >= pmin with >= min_n claims, then most distinct bugs, then payout"""
    idx = {k: {i for i, r in enumerate(rows) if r["contest"] in train and r["f_" + k]} for k in (pool or EV)}
    M = {i for i, r in enumerate(rows) if r["matched"]}
    best = []
    useful = [k for k in (pool or EV) if idx[k]]
    for size in range(1, maxk + 1):
        for ks in itertools.combinations(useful, size):
            s = set.intersection(*(idx[k] for k in ks))
            if len(s) < min_n: continue
            m = len(s & M)
            if m / len(s) < pmin: continue
            bugs = len({(rows[i]["contest"], rows[i]["bug"]) for i in s & M})
            lb = wilson(m, len(s))[0]
            best.append(((lb, bugs) if key == "wilson" else (bugs, m), m, -len(ks), ks, len(s)))
    best.sort(reverse=True)
    return best
results = dict(base=base, agreement=agreement, single=single)
loco = []
for test in CONTESTS:
    train = [c for c in CONTESTS if c != test]
    b = search(train)
    top = b[0] if b else None
    entry = dict(test=test, train=train, n_rules_meeting_0_9=len(b))
    if top:
        ks = top[3]
        entry.update(rule=list(ks), train_eval=evaluate(rule_fn(ks), train), test_eval=evaluate(rule_fn(ks), [test]))
    loco.append(entry)
results["loco_best_rule_per_fold"] = loco
# variant selections (all reported; none chosen after seeing the held-out fold)
STABLE = [k for k in EV if (agreement.get(k.split(":")[1].replace("R_", ""), {}) or {}).get("kappa", 1) is None or True]
variants = {}
for name, kw in {"max-bugs n>=4": dict(min_n=4), "max-bugs n>=8": dict(min_n=8),
                 "wilson n>=8": dict(min_n=8, key="wilson"), "wilson n>=8, <=3 conditions": dict(min_n=8, key="wilson", maxk=3),
                 "max-bugs n>=8, with judge features": dict(min_n=8, pool=list(F))}.items():
    folds = []; tot = [0, 0, 0, 0]
    for test in CONTESTS:
        train = [c for c in CONTESTS if c != test]; b = search(train, **kw)
        if not b: folds.append(dict(test=test, rule=None)); continue
        ks = b[0][3]; te = evaluate(rule_fn(ks), [test])
        folds.append(dict(test=test, rule=list(ks), train=evaluate(rule_fn(ks), train), held_out=te))
        tot[0] += te["n"]; tot[1] += te["matched"]; tot[2] += te["bugs"]; tot[3] += te["highs"]
    variants[name] = dict(folds=folds, pooled_held_out=dict(n=tot[0], matched=tot[1], precision=round(tot[1] / tot[0], 3) if tot[0] else None, ci95=wilson(tot[1], tot[0]), bugs=tot[2], highs=tot[3]))
results["loco_variants"] = variants
# pooled: all rules meeting 0.9 on all four; and their LOCO stability
allb = search(CONTESTS)
results["rules_meeting_0_9_on_all_four"] = [dict(rule=list(x[3]), n=x[4], matched=x[1], bugs=x[0], eval=evaluate(rule_fn(x[3]))) for x in allb[:25]]
# LOCO precision of a fixed rule list (named candidates, see PROPOSAL)
def loco_fixed(ks):
    out = {}
    for c in CONTESTS: out[c] = evaluate(rule_fn(ks), [c])
    return out
NAMED = {
 "today: both judges VALID": ["J:both_judges_valid"],
 "today: either judge VALID": ["J:either_judge_valid"],
}
results["named"] = {k: dict(all=evaluate(rule_fn(v)), per=loco_fixed(v)) for k, v in NAMED.items()}
for x in allb[:5]: results["named"]["pooled-top: " + " & ".join(x[3])] = dict(all=evaluate(rule_fn(x[3])), per=loco_fixed(x[3]))
# fix-check summary
fx = collections.Counter((r["fix_result"], r["matched"]) for r in rows if r["fix_result"])
results["fixcheck"] = {f"{a}|{'matched' if b else 'unmatched'}": v for (a, b), v in sorted(fx.items(), key=str)}
json.dump(results, open(H / "results.json", "w"), indent=1, default=str)
json.dump(dict(rows=rows), open(H / "claims-table-with-features.json", "w"), indent=1, default=str)
if __name__ == "__main__":
    print("base", {k: base[k] for k in ("n", "matched", "precision", "bugs", "highs", "payout_usd")})
    print("agreement", {k: v["kappa"] for k, v in agreement.items()})
    for k, v in sorted(single.items(), key=lambda kv: -(kv[1]["precision"] or 0)):
        print(f"{k:34s} n={v['n']:3d} m={v['matched']:3d} p={v['precision']} ci={v['ci95']} bugs={v['bugs']} H={v['highs']} pay={v['payout_share']}")
    for e in loco: print("LOCO", e["test"], e.get("rule"), e["n_rules_meeting_0_9"], {k: e.get("test_eval", {}).get(k) for k in ("n", "matched", "precision", "bugs", "highs", "payout_share")})
    for x in results["rules_meeting_0_9_on_all_four"][:10]: print("ALL4", x["rule"], x["n"], x["matched"], x["bugs"], x["eval"]["payout_share"])
    print("fixcheck", results["fixcheck"])
    for k, v in variants.items():
        print("VARIANT", k, v["pooled_held_out"])
        for f in v["folds"]: print("   ", f["test"], f.get("rule"), {x: (f.get("held_out") or {}).get(x) for x in ("n", "matched", "bugs", "highs", "payout_share")})
