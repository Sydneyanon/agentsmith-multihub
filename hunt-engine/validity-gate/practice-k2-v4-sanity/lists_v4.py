"""Sort gated items into CERTAIN / PROBABLE / LEADS under VALIDITY-GATE.md Version 4 (written before any v4 verdict).

  python3 lists_v4.py <opus.json> <fable.json> > lists.json

Each verdict file: {"claims": [per-item], "drops": [...], "notes": [...]}; reopened drops carry a "gate" per-item output.
Version 4 rules applied here (see VALIDITY-GATE.md, Version 4):
- A not-VALID ruling is VOID (counted as CANNOT TELL) when: its ground is payout eligibility; its ground is `severity`
  without both a quoted severity rule and a named unmet condition; its ground is `known-issue` without
  known_issue_same_root == true and a quote; or it names no allowed ground.
- CERTAIN: both judges VALID, neither severity_borderline, both c1 and c2 PASS, no known-issue source left unchecked,
  not ruled a duplicate by either judge, and no eligibility doubt noted by either judge.
- PROBABLE: not CERTAIN and (at least one judge VALID; or severity floor: every non-VALID ruling is void or on the
  `severity` ground, and at least one judge sets floor_applies).
- LEADS: everything else.
"""
import json, sys, re

ALLOWED = {"behaviour-not-real", "not-reachable", "trusted-role", "known-issue", "intended-design", "duplicate", "severity"}
ELIG = re.compile(r"v12|eligib|automated tool|bot finding|out of scope and ineligible", re.I)
NO_DOUBT = re.compile(r"^\s*(none|no\b|n/a|null|not found|no match|not in)", re.I)


def ruling(x):
    c5 = x.get("c5", {}) or {}
    v = (c5.get("verdict") or "CANNOT TELL").upper()
    if v == "VALID":
        return "VALID", None
    g = (c5.get("ground") or "").strip().lower()
    if g not in ALLOWED or ELIG.search(g):
        return "CANNOT TELL", f"void: ground '{g}' not allowed"
    if g == "severity" and not (c5.get("severity_rule_quote") and c5.get("condition_unmet")):
        return "CANNOT TELL", "void: severity opinion without quoted rule and unmet condition"
    if g == "known-issue":
        c3 = x.get("c3", {}) or {}
        if c3.get("known_issue_same_root") is not True or not c3.get("quote"):
            return "CANNOT TELL", "void: known-issue without same-root quote"
    return v, g


def elig_doubt(x):
    n = x.get("eligibility_note")
    return bool(n) and not NO_DOUBT.match(str(n))


def sort(o, f):
    ro, go = ruling(o)
    rf, gf = ruling(f)
    both = [(o, ro, go), (f, rf, gf)]
    doubts = []
    valid = [r == "VALID" for _, r, _ in both]
    if all(valid):
        fails = []
        for name, (x, _, _) in zip(("opus", "fable"), both):
            c5 = x.get("c5", {}) or {}
            if c5.get("severity_borderline"):
                fails.append(f"{name}: severity borderline")
            for c in ("c1", "c2"):
                if ((x.get(c) or {}).get("verdict") or "").upper() != "PASS":
                    fails.append(f"{name}: {c} not PASS")
            if (x.get("c3") or {}).get("sources_not_checked"):
                fails.append(f"{name}: known-issue source not checked")
            if (x.get("c4") or {}).get("duplicate_of"):
                fails.append(f"{name}: duplicate of {(x.get('c4') or {}).get('duplicate_of')}")
            if elig_doubt(x):
                fails.append(f"{name}: eligibility: {str(x.get('eligibility_note'))[:120]}")
        if not fails:
            return "CERTAIN", None, (ro, go, rf, gf)
        return "PROBABLE", "; ".join(fails), (ro, go, rf, gf)
    if any(valid):
        other = "fable" if valid[0] else "opus"
        x, r, g = both[1] if valid[0] else both[0]
        return "PROBABLE", f"{other}: {r} ({g}) {str((x.get('c5') or {}).get('why'))[:140]}", (ro, go, rf, gf)
    floor = any(((x.get("c1") or {}).get("floor_applies") is True) for x, _, _ in both)
    # a non-void ruling on any ground other than severity blocks the floor
    hard = [g for _, r, g in both if r != "VALID" and g and not g.startswith("void") and g != "severity"]
    if floor and not hard:
        return "PROBABLE", "severity floor: test shows loss of funds or broken core accounting; not VALID on severity only", (ro, go, rf, gf)
    return "LEADS", None, (ro, go, rf, gf)


def main():
    O, F = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
    out = {"claims": {}, "reopened_drops": {}, "drop_rulings": {}, "note_rulings": {}}
    fo = {x["id"]: x for x in F["claims"]}
    for x in O["claims"]:
        lst, doubt, r = sort(x, fo.get(x["id"], {}))
        out["claims"][x["id"]] = {"list": lst, "doubt": doubt, "opus": r[:2], "fable": r[2:],
                                  "eligibility": [x.get("eligibility_note"), fo.get(x["id"], {}).get("eligibility_note")]}
    for key, src in (("drop_rulings", "drops"), ("note_rulings", "notes")):
        fd = {d["id"]: d for d in F.get(src, [])}
        for d in O.get(src, []):
            e = fd.get(d["id"], {})
            out[key][d["id"]] = {"opus": d.get("v4_ruling"), "fable": e.get("v4_ruling"),
                                 "opus_obs": d.get("observation"), "fable_obs": e.get("observation")}
            # reopened when EITHER judge says the drop does not stand on a v4 ground (in doubt the item stays)
            if src == "drops" and "reopen-as-claim" in (d.get("v4_ruling"), e.get("v4_ruling")):
                lst, doubt, r = sort(d.get("gate") or {}, e.get("gate") or {})
                out["reopened_drops"][d["id"]] = {"list": lst, "doubt": doubt, "opus": r[:2], "fable": r[2:]}
    json.dump(out, sys.stdout, indent=1)


if __name__ == "__main__":
    main()
