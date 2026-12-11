"""Rule changes are adopted only by measurement (TSK, 9 Dec 2026; AUTOPILOT.md step 9).

  python3 hunt-engine/tools/rule_candidate.py register <hunt-engine/rule-proposals/<id>/PROPOSAL.json>
  python3 hunt-engine/tools/rule_candidate.py queue <hunt-engine/rule-proposals/<id>/PROPOSAL.json>
  python3 hunt-engine/tools/rule_candidate.py decide <run record.json> [--dry]
  python3 hunt-engine/tools/rule_candidate.py status
  python3 hunt-engine/tools/rule_candidate.py first <id> [<id> ...]   (TSK's word only: these go first in register and information order)
  python3 hunt-engine/tools/rule_candidate.py supersede <old id> <new id>   (TSK's word only: the old version is never registered; its files stay)
  python3 hunt-engine/tools/rule_candidate.py fingerprint <id>            (sha256 of the candidate's files, for the run record)
  python3 hunt-engine/tools/rule_candidate.py fingerprint-check <id> <sha256>   (exit 1 if its files changed since)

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
A practice run never decides: it can only be where a candidate was tuned.

ORIGIN (12 Dec 2026; AUTOPILOT.md hard rule 12; tools/provenance.py). The public queue takes proposals from public
contests and public hacks only. `register` and `queue` (which appends the proposal to rule-proposals/QUEUE.json; the
queue is no longer edited by hand) REFUSE, in both modes, a PROPOSAL.json that says origin live, says no origin
(`origin`: practice, shadow or hack-note; the proposals written before 12 Dec 2026 are listed in provenance.py), names
a live run or a private folder, or whose text or files carry a term of a live run or repeat a private live lesson.
A proposal that came from a live run or its outcome is held with live_learning.py and read by TSK in the hub."""
import json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import run_record as RR
import provenance as PV
from pathlib import Path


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


def proposal_problem(p, path, he=None):
    """None, or why this proposal may not enter the public slot or queue (the origin rule; a class, never its text)"""
    he = Path(he or C.HE); root = he.parent
    why = PV.origin_problem(p, grandfathered=isinstance(p, dict) and p.get("id") in PV.GRANDFATHERED)
    if why: return why
    files = [f for f in sorted(Path(path).parent.glob("*")) if f.is_file() and f.suffix in (".md", ".json", ".txt", ".jsonl", ".py")]
    files += [root / v["path"] for v in (p.get("replaces") or {}).values() if isinstance(v, dict) and isinstance(v.get("path"), str)]
    text = "\n".join(f.read_text(errors="replace") for f in dict.fromkeys(files) if f.is_file() and f.stat().st_size < 2_000_000)
    return PV.text_problem("\n".join(PV.strings(p)) + "\n" + text, he)


def queue(path, queue_file=None, he=None, today=None):
    """append a proposal to the waiting queue, after the origin rule; (exit code, line)"""
    try: p = json.loads(Path(path).read_text())
    except (OSError, ValueError): return 1, "REFUSED: the proposal cannot be read"
    why = proposal_problem(p, path, he)
    if why: return 2, f"REFUSED: origin rule: {why}; a proposal from a live run is held with live_learning.py, never queued"
    if not p.get("id"): return 1, "REFUSED: id missing"
    qf = Path(queue_file or C.HE / "rule-proposals/QUEUE.json"); q = C.load_json(qf, {}) or {}
    if any(e.get("id") == p["id"] for e in q.get("queue") or []): return 1, f"REFUSED: {p['id']} is already in the queue"
    try: rel = Path(path).resolve().relative_to(C.ROOT).as_posix()
    except ValueError: rel = str(path)
    q.setdefault("queue", []).append({"id": p["id"], "proposal": rel, "queued_on": today or C.today(), "origin": p.get("origin") or "practice"})
    C.write_json(qf, q)
    return 0, f"queued {p['id']}"


FP_SKIP = {"RESULT.json", "FINGERPRINTS.jsonl"}


def fingerprint(cid, he=None):
    """TSK, 11 Dec 2026 ("Yes"): every arm records the exact candidate files it ran, so a result can later be tied to
    files that have not changed since. Covers the proposal folder (minus its RESULT.json) and every file its
    `replaces` names. Returns {"id", "sha256", "files": {path: sha256}}; a missing proposal folder raises."""
    import hashlib
    he = Path(he or C.HE); root = he.parent
    folder = he / "rule-proposals" / cid
    if not folder.is_dir(): raise FileNotFoundError(f"no proposal folder {folder}")
    paths = {p for p in folder.rglob("*") if p.is_file() and p.name not in FP_SKIP and "__pycache__" not in p.parts}
    prop = C.load_json(folder / "PROPOSAL.json", {}) or {}
    for v in (prop.get("replaces") or {}).values():
        q = root / (v or {}).get("path", "")
        if q.is_file(): paths.add(q)
    files = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in sorted(paths)}
    whole = hashlib.sha256("".join(f"{k}\0{v}\n" for k, v in sorted(files.items())).encode()).hexdigest()
    return {"id": cid, "sha256": whole, "files": files}


def main(argv):
    r = C.rules()
    if argv[:1] == ["fingerprint"] and len(argv) == 2:
        print(json.dumps(fingerprint(argv[1]), indent=1)); return 0
    if argv[:1] == ["fingerprint-check"] and len(argv) == 3:
        now = fingerprint(argv[1])["sha256"]
        print("unchanged" if now == argv[2] else f"CHANGED: files of {argv[1]} differ from {argv[2][:12]} (now {now[:12]})")
        return 0 if now == argv[2] else 1
    cmd = argv[0] if argv else "status"
    if cmd == "first" and len(argv) >= 2:
        # TSK's word only (12 Dec 2026): put queued candidates at the front of the register and information order
        qf = C.HE / "rule-proposals/QUEUE.json"; q = C.load_json(qf, {}) or {}
        ids = {e.get("id") for e in q.get("queue") or []}
        miss = [i for i in argv[1:] if i not in ids]
        if miss: print("REFUSED: not in the queue: " + ", ".join(miss)); return 1
        q["register_first"] = list(dict.fromkeys(argv[1:] + [i for i in q.get("register_first") or [] if i not in argv[1:]]))
        q["information_first"] = list(dict.fromkeys(argv[1:] + [i for i in q.get("information_first") or [] if i not in argv[1:]]))
        C.write_json(qf, q); print("first: " + ", ".join(q["register_first"])); return 0
    if cmd == "supersede" and len(argv) == 3:
        # TSK's word only (12 Dec 2026): a fixed candidate goes in as a new version; the old one stays on file, never registered
        qf = C.HE / "rule-proposals/QUEUE.json"; q = C.load_json(qf, {}) or {}
        ids = {e.get("id") for e in q.get("queue") or []}
        old, new = argv[1], argv[2]
        if old not in ids or new not in ids: print("REFUSED: both must be in the queue"); return 1
        for e in q["queue"]:
            if e.get("id") == old: e["superseded_by"] = new
        for k in ("register_first", "information_first", "information_order"):
            if q.get(k): q[k] = [i if i != old else new for i in q[k]]; q[k] = list(dict.fromkeys(q[k]))
        q.setdefault("superseded", []).append({"id": old, "by": new, "on": C.today()})
        C.write_json(qf, q); print(f"superseded {old} by {new}"); return 0
    if cmd == "queue" and len(argv) == 2:
        code, line = queue(argv[1]); print(line); return code
    if cmd == "status":
        print(json.dumps({"rules_version": r.get("rules_version"), "candidate": r.get("candidate")}, indent=1)); return 0
    if cmd == "register":
        if r.get("candidate"): print(f"REFUSED: candidate {r['candidate']['id']} is already being tested (one at a time)"); return 1
        p = json.loads(open(argv[1]).read())
        sup = [e for e in (C.load_json(C.HE / "rule-proposals/QUEUE.json", {}) or {}).get("superseded") or [] if e.get("id") == p.get("id")]
        if sup: print(f"REFUSED: {p['id']} was superseded by {sup[0]['by']}; register that instead"); return 1
        miss = [k for k in ("id", "weakness", "from_run", "tuned_on", "replaces", "condition") if not p.get(k)]
        miss += [f"{k}: {v.get('path')} missing" for k, v in (p.get("replaces") or {}).items() if k not in r["current"] or not (C.ROOT / v.get("path", "")).exists()]
        if miss: print("REFUSED: " + "; ".join(miss)); return 1
        why = proposal_problem(p, argv[1])
        if why: print(f"REFUSED: origin rule: {why}; a proposal from a live run is held with live_learning.py, never registered"); return 2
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
