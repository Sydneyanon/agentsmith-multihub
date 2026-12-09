"""Sort one run's claims into CERTAIN / PROBABLE / LEADS under the RC-20261210-certain-evidence candidate.
  python3 hunt-engine/certain-study/lists_v5.py <opus reader.json> <fable reader.json> <fixcheck.json> <gate verdicts dir> [--e1-failed A-01,B-02]
Readers and fix-check use the shapes in certain-study/prompts/. Gate verdicts: opus*.json / fable*.json with c5.verdict."""
import json, sys, glob, re
def first(v): return re.split(r"[\s:(;,]", str(v or "").strip().lower(), maxsplit=1)[0]
op = {c["id"]: c for c in json.load(open(sys.argv[1]))["claims"]}
fa = {c["id"]: c for c in json.load(open(sys.argv[2]))["claims"]}
fx = {c["id"]: c for c in json.load(open(sys.argv[3]))["claims"]} if sys.argv[3] != "-" else {}
judge = {}
for f in glob.glob(sys.argv[4] + "/*.json"):
    n = f.split("/")[-1]
    if not n.startswith(("opus", "fable")) or "round2" in n: continue
    for c in json.load(open(f)).get("claims", []):
        d = c.get("c5") or c
        judge.setdefault(c["id"], []).append((str(d.get("verdict")).upper(), d.get("severity_borderline")))
e1_failed = set(sys.argv[sys.argv.index("--e1-failed") + 1].split(",")) if "--e1-failed" in sys.argv else set()
both = lambda i, k, ok: first(op[i].get(k)) in ok and first(fa[i].get(k)) in ok
out = {}
for i in op:
    e = {"E1": i not in e1_failed and both(i, "unmodified_code", {"yes"}),
         "E2": both(i, "actor_unprivileged", {"yes"}),
         "E3": both(i, "harm_assert", {"loss-numeric", "accounting-numeric"}),
         "E4": first(op[i].get("harm_size")) not in ("dust", "none") and first(fa[i].get("harm_size")) not in ("dust", "none"),
         "E5": (fx.get(i) or {}).get("result") == "flips",
         "E6": i.startswith("A-")}  # direct claim: first-pass reviewer (chain-step claims are B/C/D)
    known = both(i, "intended_same_root", {"yes"})
    one_valid = any(v == "VALID" and not bl for v, bl in judge.get(i, []))
    dos_permanent = both(i, "harm_assert", {"revert-or-dos"}) and both(i, "harm_recoverable", {"permanent"})
    if all(e.values()) and not known: L = "CERTAIN"
    elif (one_valid or (e["E1"] and e["E2"] and e["E5"] and dos_permanent) or all(e[k] for k in ("E1", "E2", "E3", "E4"))) and not known: L = "PROBABLE"
    else: L = "LEADS"
    doubt = next((k for k, v in e.items() if not v), "known issue (same root, quoted)" if known else None)
    out[i] = dict(list=L, evidence=e, doubt=doubt, refuter=[op[i].get("refuter_text"), fa[i].get("refuter_text")])
print(json.dumps(out, indent=1))
