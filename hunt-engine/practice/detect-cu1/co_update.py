#!/usr/bin/env python3
"""CU-1 (prototype): missing co-update leads for Solidity.

Idea: in a contract, state variables that move together are updated by the same functions (a balance and its total,
a count and the status it counts, a stake and its claim baseline). A function that updates most of a group but skips
one member is suspicious: the bug class of "written on one path but not another". This mines co-write rules A -> B
from the contract's own state-changing functions (writes followed through internal calls) and flags functions that
write A but never B.

Leads, not claims. Deterministic. Reuses LW-1's loader (forge + slither).

  python3 co_update.py <project> [--out leads.json] [--scope DIR ...] [--min-conf 0.6] [--min-support 2]
"""
import argparse, hashlib, json, os, sys

HERE = os.path.dirname(os.path.abspath(__file__))
LW1 = os.path.join(HERE, "..", "detect-lw1-2026-12-11", "candidate")
sys.path.insert(0, LW1)
import lost_write as LW  # noqa: E402  (re-execs under slither's python if needed)


def is_init(f):
    return f.is_constructor or LW.is_initializer(f)


def state_fns(c):
    out = []
    for f in c.functions:
        if not f.is_implemented or f.view or f.pure or is_init(f) or f.is_constructor_variables:
            continue
        if f.visibility not in ("public", "external"):
            continue
        out.append(f)
    return out


def writes(f):
    try:
        vs = f.all_state_variables_written()
    except Exception:
        vs = f.state_variables_written
    return {v.name for v in vs if not v.is_constant and not v.is_immutable}


ANTONYMS = [("deposit", "withdraw"), ("stake", "unstake"), ("mint", "burn"), ("add", "remove"),
            ("increase", "decrease"), ("lock", "unlock"), ("open", "close"), ("register", "deregister"),
            ("deploy", "undeploy"), ("enter", "exit"), ("join", "leave"), ("borrow", "repay"), ("supply", "redeem"),
            ("create", "cancel"), ("delegate", "undelegate"), ("bond", "unbond"), ("wrap", "unwrap"),
            ("allocate", "deallocate"), ("issue", "revoke"), ("attach", "detach"), ("activate", "deactivate")]


def words(name):
    import re
    n = name.lstrip("_")
    return [w.lower() for w in re.findall(r"[A-Z]?[a-z0-9]+|[A-Z]+(?![a-z])", n)]


def effects(f):
    """State variables written plus external functions called, both followed through internal calls."""
    eff = {"w:" + v for v in writes(f)}
    try:
        for _, hc in f.all_high_level_calls():
            fn = getattr(hc, "name", None) or getattr(getattr(hc, "function", None), "name", None)
            if fn:
                eff.add("x:" + fn)
    except Exception:
        pass
    return eff


def all_fns(c):
    return [f for f in c.functions if f.is_implemented and not f.view and not f.pure and not is_init(f)
            and not f.is_constructor_variables and f.name not in ("fallback", "receive")]


def siblings(c):
    """(f, g, kind): g should mirror f. kind 'inverse' for antonym pairs, 'variant' for same-stem variants."""
    fns = all_fns(c)
    out = []
    for f in fns:
        wf = words(f.name)
        for g in fns:
            if g is f:
                continue
            wg = words(g.name)
            for a, b in ANTONYMS:
                for x, y in ((a, b), (b, a)):
                    if x in wf and y in wg and [w for w in wf if w != x] == [w for w in wg if w != y]:
                        out.append((f, g, "inverse"))
            # variant: g's words contain all of f's words plus more, or share all but the last word
            if len(wf) >= 1 and len(wg) > len(wf) and all(w in wg for w in wf) and f.name.lstrip("_") != g.name.lstrip("_"):
                out.append((f, g, "variant"))
            elif len(wf) >= 2 and len(wf) == len(wg) and wf[:-1] == wg[:-1] and wf[-1] != wg[-1]:
                out.append((f, g, "variant"))
    return out


def sibling_leads(c):
    leads = []
    E = {f: effects(f) for f in all_fns(c)}
    for f, g, kind in siblings(c):
        ef, eg = E[f], E[g]
        if kind == "inverse":
            shared = {e for e in ef if e.startswith("w:")} & {e for e in eg if e.startswith("w:")}
            miss = sorted(e for e in ef if e.startswith("w:") and e not in eg)
        else:
            shared = ef & eg
            miss = sorted(ef - eg)
        if not shared:
            continue
        for m in miss:
            leads.append({"rule": "sibling-" + kind, "contract": c.name, "function": g.name,
                          "file": LW.src_file(g, ROOT), "line": LW.node_line(g), "wrote": ",".join(sorted(shared))[:200],
                          "missed": m, "conf": round(len(shared) / (len(shared) + len(miss)), 3),
                          "support": len(shared), "peers": [f.name]})
    return leads


def mine(c, min_conf, min_support):
    fns = state_fns(c)
    W = {f: writes(f) for f in fns}
    by_var = {}
    for f, ws in W.items():
        for v in ws:
            by_var.setdefault(v, set()).add(f)
    leads = []
    for a, fa in sorted(by_var.items()):
        if len(fa) < 2:
            continue
        for b, fb in sorted(by_var.items()):
            if a == b:
                continue
            both = fa & fb
            conf = len(both) / len(fa)
            if len(both) < min_support or conf < min_conf or conf == 1.0:
                continue
            for f in sorted(fa - fb, key=lambda f: f.canonical_name):
                leads.append({"rule": "co-write", "contract": c.name, "function": f.name, "file": LW.src_file(f, ROOT),
                              "line": LW.node_line(f), "wrote": a, "missed": b, "conf": round(conf, 3),
                              "support": len(both), "peers": sorted(g.name for g in both)})
    return leads


def main():
    global ROOT
    ap = argparse.ArgumentParser()
    ap.add_argument("target")
    ap.add_argument("--out")
    ap.add_argument("--scope", action="append")
    ap.add_argument("--min-conf", type=float, default=0.6)
    ap.add_argument("--min-support", type=int, default=2)
    a = ap.parse_args()
    sl, ROOT, scope = LW.load(a.target)
    scope = a.scope or scope or LW.default_scope(ROOT if isinstance(ROOT, str) else ROOT[1])
    an = type("A", (), {})()
    an.scope_dirs, an.root = scope, ROOT
    inscope = lambda obj: LW.Analyzer.in_scope_file(an, LW.src_file(obj, ROOT))  # noqa: E731
    leads, seen = [], set()
    for cu in sl.compilation_units:
        for c in cu.contracts:
            if c.is_interface or c.is_library or c.is_abstract or not inscope(c):
                continue
            if any(c in d.inheritance for d in cu.contracts if d is not c and not d.is_abstract and inscope(d)):
                continue                                   # analyse the most-derived concrete contracts only
            for l in mine(c, a.min_conf, a.min_support) + sibling_leads(c):
                k = (l["contract"], l["function"], l["wrote"], l["missed"])
                if k not in seen:
                    seen.add(k)
                    leads.append(l)
    # one lead per (contract, function, missed): keep the strongest rule
    best = {}
    for l in leads:
        k = (l["contract"], l["function"], l["missed"])
        if k not in best or (l["conf"], l["support"]) > (best[k]["conf"], best[k]["support"]):
            best[k] = l
    leads = sorted(best.values(), key=lambda l: (-l["conf"], -l["support"], l["file"], l["line"], l["missed"]))
    for l in leads:
        l["id"] = hashlib.sha256(json.dumps([l["contract"], l["function"], l["missed"]]).encode()).hexdigest()[:12]
    s = json.dumps(leads, indent=1)
    if a.out:
        open(a.out, "w").write(s)
    else:
        print(s)


if __name__ == "__main__":
    main()
