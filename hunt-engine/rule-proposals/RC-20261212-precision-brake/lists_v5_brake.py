"""Precision-brake list sort (candidate RC-20261212-precision-brake; VALIDITY-GATE v5 candidate). Deterministic.

  python3 lists_v5_brake.py <input.json> [<out.json>]

input: {"scope_files": ["src/A.sol", ...],
        "claims": [{"id", "harm": "asserted|added|dust|availability_only|not_shown|null",
                    "eligibility_note": str|null, "known_issue_doubt": bool, "sources_not_read": bool,
                    "opus": <v4 judge item>, "fable": <v4 judge item>}]}
A judge item is the v4 per-item JSON (c1..c5); the verdict used is the one after the round if the run had one.
"""
import json, sys

TIERS = {"high": "High", "medium": "Medium"}


def _v(j):  return ((j or {}).get("c5") or {}).get("verdict")
def _pass(j): return (((j or {}).get("c1") or {}).get("verdict") == "PASS") and (((j or {}).get("c2") or {}).get("verdict") == "PASS")
def _tier(j):
    s = str(((j or {}).get("c5") or {}).get("severity") or "").strip().lower()
    return next((v for k, v in TIERS.items() if s.startswith(k)), None)
def _border(j): return bool(((j or {}).get("c5") or {}).get("severity_borderline"))
def _amount(j):
    a = str(((j or {}).get("c1") or {}).get("amount") or "").strip().lower()
    return bool(a) and a not in ("none", "null", "n/a", "0", "-")
def _shows(j): return ((j or {}).get("c1") or {}).get("test_shows")
def _in_scope(j, scope):
    line = str(((j or {}).get("c5") or {}).get("code_line") or "")
    return bool(line) and any(f and f in line for f in scope)


def sort_one(c, scope):
    o, f = c.get("opus"), c.get("fable")
    valids = [j for j in (o, f) if _v(j) == "VALID"]
    if not valids: return "LEADS", None
    if len(valids) < 2: return "REVIEW", "second_valid"
    demonstrated = _pass(o) and _pass(f)
    impact = c.get("harm") in ("asserted", "added") or (_amount(o) and _amount(f)) or \
        (c.get("harm") == "availability_only" and _shows(o) == _shows(f) == "core_function_denied")
    scope_ok = _in_scope(o, scope) and _in_scope(f, scope)
    if not demonstrated: return "REVIEW", "demonstrated"
    if not impact: return "REVIEW", "impact"
    if not scope_ok: return "REVIEW", "scope"
    same_tier = _tier(o) is not None and _tier(o) == _tier(f) and not _border(o) and not _border(f)
    clean = not c.get("eligibility_note") and not c.get("known_issue_doubt") and not c.get("sources_not_read")
    if same_tier and clean: return "CERTAIN", None
    doubt = "severity" if not same_tier else ("eligibility_note" if c.get("eligibility_note") else
             "known_issue_doubt" if c.get("known_issue_doubt") else "sources_not_read")
    return "PROBABLE", doubt


def sort_all(inp):
    scope = inp.get("scope_files") or []
    out = {"CERTAIN": [], "PROBABLE": [], "REVIEW": [], "LEADS": []}
    for c in inp.get("claims") or []:
        lst, why = sort_one(c, scope)
        out[lst].append({"id": c["id"], **({"doubt" if lst == "PROBABLE" else "missing": why} if why else {})})
    return out


if __name__ == "__main__":
    res = sort_all(json.load(open(sys.argv[1])))
    s = json.dumps(res, indent=1)
    if len(sys.argv) > 2: open(sys.argv[2], "w").write(s + "\n")
    else: print(s)
