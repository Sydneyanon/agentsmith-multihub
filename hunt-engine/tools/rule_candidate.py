"""Rule changes are adopted only by measurement (TSK, 9 Dec 2026; AUTOPILOT.md step 9).

  python3 hunt-engine/tools/rule_candidate.py register <hunt-engine/rule-proposals/<id>/PROPOSAL.json>
  python3 hunt-engine/tools/rule_candidate.py decide <run record.json> [--dry]
  python3 hunt-engine/tools/rule_candidate.py status

A run may PROPOSE a change: a folder hunt-engine/rule-proposals/<id>/ holding the new version file(s) and PROPOSAL.json
{id, weakness, from_run, tuned_on: [contests], replaces: {<RULES-CURRENT key>: {path, version}}, condition}.
'register' puts it in RULES-CURRENT.json's single candidate slot (refused if one is already there; one at a time).
'decide' applies the condition fixed below to a graded run record that carries a candidate arm:

CONDITION (written 9 Dec 2026, before any candidate exists or is tested): on the next graded UNSEEN run (shadow or
hold-out, sealed before its judged results were public; run_record.scorecard_rule) whose contest is not in the
candidate's tuned_on list, both arms sealed in the same commit:
  adopt  iff  candidate matched payout in CERTAIN+PROBABLE  >  current matched payout in CERTAIN+PROBABLE
         and  candidate precision in CERTAIN+PROBABLE       >= current precision in CERTAIN+PROBABLE
(precision = matched claims / claims; an empty CERTAIN+PROBABLE has precision 1.0: nothing wrong was put forward).
Otherwise the candidate FAILS: it is recorded (RESULT.json) and kept, and the slot is freed. If the run had no judged
High/Medium in the hunted scope the result is "no contest": the candidate waits for the next unseen graded run.
A practice run never decides: it can only be where a candidate was tuned."""
import json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import run_record as RR


def cp(arm):
    """(matched payout, precision) of CERTAIN+PROBABLE for one arm: {"lists": {...}}"""
    L = arm.get("lists") or {}
    n = sum((L.get(k) or {}).get("count") or 0 for k in ("CERTAIN", "PROBABLE"))
    m = sum((L.get(k) or {}).get("matched") or 0 for k in ("CERTAIN", "PROBABLE"))
    pay = sum((L.get(k) or {}).get("payout_usd") or 0 for k in ("CERTAIN", "PROBABLE"))
    return pay, (m / n if n else 1.0)


def decide(cand, rec):
    """(outcome, why): adopt / fail / no-contest / not-a-test"""
    unseen, why = RR.scorecard_rule(rec)
    if not unseen: return "not-a-test", f"run does not count as unseen ({why})"
    if any(C.norm(t) and C.norm(t) in C.norm(rec["target"]["contest"]) for t in cand.get("tuned_on", [])):
        return "not-a-test", "the candidate was tuned on this contest (never tune and test on the same contest)"
    arm = rec.get("candidate_arm") or {}
    if arm.get("candidate_id") != cand["id"]: return "not-a-test", "the run sealed no arm for this candidate"
    if not rec.get("judged_hm"): return "no-contest", "no judged High/Medium in the hunted scope"
    cur_pay, cur_prec = cp({"lists": rec["lists"]}); new_pay, new_prec = cp(arm)
    detail = f"C+P matched payout {new_pay} vs {cur_pay}; precision {new_prec:.2f} vs {cur_prec:.2f}"
    if new_pay > cur_pay and new_prec >= cur_prec: return "adopt", detail
    return "fail", detail


def main(argv):
    r = C.rules()
    cmd = argv[0] if argv else "status"
    if cmd == "status":
        print(json.dumps({"rules_version": r.get("rules_version"), "candidate": r.get("candidate")}, indent=1)); return 0
    if cmd == "register":
        if r.get("candidate"): print(f"REFUSED: candidate {r['candidate']['id']} is already being tested (one at a time)"); return 1
        p = json.loads(open(argv[1]).read())
        miss = [k for k in ("id", "weakness", "from_run", "tuned_on", "replaces", "condition") if not p.get(k)]
        miss += [f"{k}: {v.get('path')} missing" for k, v in (p.get("replaces") or {}).items() if k not in r["current"] or not (C.ROOT / v.get("path", "")).exists()]
        if miss: print("REFUSED: " + "; ".join(miss)); return 1
        r["candidate"] = {**{k: p[k] for k in ("id", "weakness", "from_run", "tuned_on", "replaces", "condition")}, "proposal": argv[1], "registered_on": C.today(), "tries": 0}
        C.write_json(C.RULES_FILE, r); print(f"registered {p['id']}"); return 0
    if cmd == "decide":
        cand = r.get("candidate")
        if not cand: print("no candidate"); return 0
        rec = json.loads(open(argv[1]).read())
        outcome, why = decide(cand, rec)
        print(f"{cand['id']}: {outcome} ({why})")
        if "--dry" in argv or outcome == "not-a-test": return 0
        res = {"id": cand["id"], "decided_on": C.today(), "run_id": rec["run_id"], "outcome": outcome, "why": why, "condition": cand["condition"]}
        if outcome == "no-contest":
            cand["tries"] = cand.get("tries", 0) + 1; C.write_json(C.RULES_FILE, r); return 0
        C.write_json(C.HE / "rule-proposals" / cand["id"] / "RESULT.json", res)
        if outcome == "adopt":
            old = r["rules_version"]; new = f"{old}+{cand['id']}"
            for k, v in cand["replaces"].items(): r["current"][k] = {**r["current"][k], **v}
            for h in r.get("history", []):
                if h.get("to") is None: h["to"] = C.today()
            r.setdefault("history", []).append({"rules_version": new, "from": C.today(), "to": None, "how": f"adopted by measurement on {rec['run_id']}: {why}"})
            r["rules_version"], r["adopted_on"], r["adopted_how"] = new, C.today(), f"measured on {rec['run_id']}"
        r["candidate"] = None
        C.write_json(C.RULES_FILE, r); return 0
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
