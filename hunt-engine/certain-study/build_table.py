"""Build one row per graded claim (Cap, MANTRA, Monetrix, K2) from committed files only.
  python3 hunt-engine/certain-study/build_table.py   -> certain-study/claims-table.json
Outcome columns (matched, bug, bug_sev, n_finders) come from the grade files; everything else from the sealed claims
and the committed gate verdicts. Blind readers never see this file (they get blind-inputs/*, built without outcomes)."""
import json, glob, re
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
J = lambda p: json.load(open(HE / p))
def up(x): return str(x or "").upper().strip()

def v5(c):
    """verdict, severity, rule, why, borderline from either verdict shape (flat Fable v1 or c1..c5)."""
    d = c.get("c5") or c
    return dict(v=up(d.get("verdict")) or "CANNOT TELL", sev=d.get("severity"), rule=d.get("rule"), why=d.get("why"),
                bl=d.get("severity_borderline"), ask=d.get("evidence_ask") or c.get("evidence_ask"),
                c1=up((c.get("c1") or {}).get("verdict")) or None, c2=up((c.get("c2") or {}).get("verdict")) or None,
                c3=up((c.get("c3") or {}).get("verdict")) or None,
                c2_mocks=(c.get("c2") or {}).get("mocks_or_cheats"), c1_amount=(c.get("c1") or {}).get("amount"))

def verdicts(globs):
    out = {}
    for g in globs:
        for f in sorted(glob.glob(str(HE / g))):
            for c in json.load(open(f))["claims"]: out[c["id"]] = v5(c)
    return out

rows = []
def add(contest, platform, lang, claims, label, sev_of, finders, op, fa, extra=None):
    for c in claims:
        i = c["id"]; bug = label.get(i)
        r = dict(contest=contest, platform=platform, language=lang, id=i, reviewer=i.split("-")[0],
                 tier=c.get("tier"), severity_claimed=c.get("severity"), title=c.get("title"),
                 root_cause=c.get("root_cause"), impact=c.get("impact") or c.get("loss"),
                 condition=c.get("condition") or c.get("attack"), doubt=c.get("doubt"),
                 mock_only_self=c.get("mock_only"),
                 test_file=c.get("test_file") or c.get("proof_file"), test_name=c.get("test_name") or c.get("proof_test"),
                 matched=bool(bug), bug=bug, bug_sev=sev_of(bug) if bug else None,
                 n_finders=finders.get(bug) if bug else None,
                 opus=op.get(i, {}).get("v"), fable=fa.get(i, {}).get("v"),
                 opus_sev=op.get(i, {}).get("sev"), fable_sev=fa.get(i, {}).get("sev"),
                 opus_c1=op.get(i, {}).get("c1"), fable_c1=fa.get(i, {}).get("c1"),
                 opus_c2=op.get(i, {}).get("c2"), fable_c2=fa.get(i, {}).get("c2"),
                 opus_c3=op.get(i, {}).get("c3"), fable_c3=fa.get(i, {}).get("c3"))
        r.update((extra or {}).get(i, {}))
        rows.append(r)

# ---- Cap (Sherlock; all judged bugs Medium) ----
g = J("practice/grades/06-2025-07-cap.json")
lab = {k: v.split(" ")[0] for k, v in {**g["sure_matches"], **g["judges_call_matches"]}.items()}
NC = {"M-01": 5, "M-02": 4, "M-03": 7, "M-04": 8, "M-05": 1, "M-06": 3, "M-07": 3, "M-08": 4, "M-09": 7, "M-10": 9}
cl = sum((J(f"practice/sealed/06-2025-07-cap/{r}/claims.json") for r in "ACD"), [])
add("2025-07-cap", "Sherlock", "solidity", cl, lab, lambda b: "Medium", NC,
    verdicts(["validity-gate/practice-6/verdicts/opus-B*.json"]), verdicts(["validity-gate/practice-6/verdicts/fable-B*.json"]))

# ---- Monetrix (C4; one judged Medium, never seen) ----
cl = sum((J(f"practice/sealed/07-2026-04-monetrix/{r}/claims.json") for r in "ACD"), [])
add("2026-04-monetrix", "Code4rena", "solidity", cl, {}, lambda b: None, {},
    verdicts(["validity-gate/practice-7/verdicts/opus-B*.json"]), verdicts(["validity-gate/practice-7/verdicts/fable-B*.json"]))

# ---- MANTRA (C4, CosmWasm) ----
g = J("practice/grades/rust-04-mantra-dex.json")
B = {b["id"]: b for b in g["bugs"]}
cl = sum((J(f"rust-track/runs/mantra-dex/hunt/claims-{r}.json") for r in "abc"), [])
add("2024-11-mantra-dex", "Code4rena", "cosmwasm", cl, {k: v for k, v in g["per_claim"].items() if v},
    lambda b: B[b]["severity"], {k: v["n_finders"] for k, v in B.items()},
    verdicts(["validity-gate/practice-r4/verdicts/opus-B*.json"]), verdicts(["validity-gate/practice-r4/verdicts/fable-B*.json"]))

# ---- K2 (C4, Soroban) ----
g = J("practice/grades/rust-05-k2.json")
NK = J("validity-gate/practice-k2-v4-sanity/k2-finders.json")["n_finders"]
cl = sum((J(f"rust-track/runs/k2/hunt/claims-{r}.json") for r in "abc"), [])
op2, fa2 = verdicts(["validity-gate/practice-k2/verdicts/opus-round2.json"]), verdicts(["validity-gate/practice-k2/verdicts/fable-round2.json"])
op4, fa4 = verdicts(["validity-gate/practice-k2-v4-sanity/verdicts/opus.json"]), verdicts(["validity-gate/practice-k2-v4-sanity/verdicts/fable.json"])
L3 = J("validity-gate/practice-k2/verdicts/lists.json"); L4 = J("validity-gate/practice-k2-v4-sanity/verdicts/lists.json")["claims"]
ex = {}
for c in cl:
    i = c["id"]
    ex[i] = dict(opus_r2=op2.get(i, {}).get("v"), fable_r2=fa2.get(i, {}).get("v"),
                 opus_v4=op4.get(i, {}).get("v"), fable_v4=fa4.get(i, {}).get("v"),
                 opus_v4_bl=op4.get(i, {}).get("bl"), fable_v4_bl=fa4.get(i, {}).get("bl"),
                 list_v4=L4.get(i, {}).get("list"))
add("2026-04-k2", "Code4rena", "soroban", cl, {p["id"]: p["matched"] for p in g["per_claim"] if p["matched"]},
    lambda b: "High" if b.startswith("H") else "Medium", NK,
    verdicts(["validity-gate/practice-k2/verdicts/opus.json"]), verdicts(["validity-gate/practice-k2/verdicts/fable.json"]), ex)

MODEL = {"2025-07-cap": dict(A="opus", C="opus", D="fable"), "2026-04-monetrix": dict(A="opus", C="opus", D="fable"),
         "2024-11-mantra-dex": dict(A="opus", B="opus", C="fable"), "2026-04-k2": dict(A="opus", B="opus", C="fable")}
for r in rows:
    r["reviewer_model"] = MODEL[r["contest"]].get(r["reviewer"])
    r["first_pass"] = r["reviewer"] == "A"
    r["both_valid"] = r["opus"] == "VALID" and r["fable"] == "VALID"
    r["either_valid"] = "VALID" in (r["opus"], r["fable"])

# Payout model per contest (the grade's own formula and finder counts): used by analyse.py
PAY = {"2025-07-cap": dict(pool=93100, kind="sherlock", finders=NC, sev={k: "Medium" for k in NC}),
       "2024-11-mantra-dex": dict(pool=float(J("practice/grades/rust-04-mantra-dex.json")["hm_pool_usd"]), kind="c4",
                                  finders={k: v["n_finders"] for k, v in B.items()}, sev={k: v["severity"] for k, v in B.items()}),
       "2026-04-k2": dict(pool=120000, kind="c4", finders=NK, sev={k: ("High" if k.startswith("H") else "Medium") for k in NK}),
       "2026-04-monetrix": dict(pool=19200, kind="c4", finders={"M-01": 37}, sev={"M-01": "Medium"})}

# Non-claim items the grades tie to judged bugs (dropped or left in notes): coverage denominators only
noncl = [
 dict(contest="2026-04-k2", id="B-S05", kind="dropped known-issue (V12 quote)", bug="H-02"),
 dict(contest="2026-04-k2", id="C-S09", kind="dropped known-issue (V12 #44588)", bug="H-03"),
 dict(contest="2026-04-k2", id="notes-a", kind="notes only (silent drop)", bug="H-14"),
 dict(contest="2026-04-k2", id="notes-b", kind="notes only (silent drop)", bug="H-18"),
 dict(contest="2025-07-cap", id="D-S11", kind="untested seen item (mock middleware cannot model stake over time)", bug="M-05"),
]
k2m = J("practice/grades/rust-05-k2.json")["missed_in_subscope"]["list"]
for m in k2m:
    if m["category"] == "dropped" and m["id"] not in ("H-02", "H-03"):
        noncl.append(dict(contest="2026-04-k2", id="drop:" + m["id"], kind="dropped: " + m["detail"][:120], bug=m["id"]))
out = dict(what="one row per graded claim; outcome columns from grade files", n=len(rows),
           by_contest={c: sum(r["contest"] == c for r in rows) for c in PAY}, rows=rows, payout_model=PAY,
           non_claim_items_tied_to_judged_bugs=noncl)
json.dump(out, open(HE / "certain-study/claims-table.json", "w"), indent=1)
print(out["by_contest"], "matched", sum(r["matched"] for r in rows), "non-claim", len(noncl))
