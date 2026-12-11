"""Where was each judged bug lost? (TSK, 9 Dec 2026: the system must improve itself, so it must know which step failed.)

  python3 hunt-engine/tools/miss_breakdown.py add <run record.json> <misses.json>     check, write into the record, update the ledger
  python3 hunt-engine/tools/miss_breakdown.py ledger                                  rebuild autopilot/weakness-ledger.json from all records
  python3 hunt-engine/tools/miss_breakdown.py steer                                   what the loop should work on next (printed, and in the ledger)

misses.json is written by the grader after the answers are open: ONE row per judged High/Medium in the hunted scope,
{judged_id, severity, payout_usd, lost_at, claim_id?, stone?, why}, plus one row per WRONG claim that reached
CERTAIN or PROBABLE: {claim_id, lost_at: "false_in_list", why}. `lost_at` is the FIRST step that failed:
  stone_unturned          nobody examined the function (coverage ledger: unturned)
  examined_not_suspected  it was read and marked sound, or read with no note
  suspected_dropped       a reviewer suspected it; it was dropped or left as a note (drop rule)
  claimed_not_proven      it was claimed; no test passed or replayed
  proven_judged_out       proven, then ruled out by the gate or the judges, or left in LEADS
  caught                  in CERTAIN or PROBABLE with the right root cause
  false_in_list           (wrong claims only) a claim in CERTAIN or PROBABLE that matched nothing
Finding-loss ledger (TSK, 12 Dec 2026): rows lost at suspected_dropped or proven_judged_out also carry decision (what
was decided, e.g. "dropped as known-issue"), decision_kind (tools/loss_ledger.py KINDS), decided_by (reviewer-<arm>,
judge-opus, judge-fable, list-rule, orchestrator), reasoning (the reason given at the time, quoted) and would_have_kept
(what rule or evidence would have kept it). `add` refuses such rows without them; tools/loss_ledger.py builds the ledger.
The ledger adds these up over graded runs, unseen and practice kept apart, and names the step losing the most payout.
`steer` then says which queued candidates aim at that step and, if none does, that tonight's ONE rule proposal must.
Nothing here adopts or changes a rule: adoption stays with rule_candidate.py.
Origin rule (12 Dec 2026; AUTOPILOT.md hard rule 12; tools/provenance.py): `add` refuses, in both modes, a live run's
record, rows that say origin live or name a live run or a private folder, and rows whose text carries a term of a live
run or repeats a private live lesson. The weakness ledger is built from public contests only."""
import collections, json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import provenance as PV

STAGES = ("stone_unturned", "examined_not_suspected", "suspected_dropped", "claimed_not_proven", "proven_judged_out", "caught", "false_in_list")
LOSS = STAGES[:5]
DECIDED = ("suspected_dropped", "proven_judged_out")     # lost by a decision someone made, not by not looking
LEDGER = C.AP / "weakness-ledger.json"
RECORDS = C.RUNS_INDEX / "records"
PLAIN = {"stone_unturned": "never looked at", "examined_not_suspected": "looked at, not suspected", "suspected_dropped": "suspected, then dropped",
         "claimed_not_proven": "claimed, not proven", "proven_judged_out": "proven, then judged out", "caught": "caught", "false_in_list": "wrong claim put forward"}
# candidates registered or queued before 'targets_stage' existed
TARGETS = {"RC-20261209-judge-reasons": ["proven_judged_out"], "RC-20261210-certain-evidence": ["proven_judged_out", "false_in_list"]}


def check(rows, judged_hm=None, require_decision_free=False):
    probs, seen = [], set()
    for i, r in enumerate(rows):
        s = r.get("lost_at")
        if s not in STAGES: probs.append(f"row {i}: lost_at {s!r}"); continue
        if not str(r.get("why") or "").strip(): probs.append(f"row {i}: why is empty")
        if s == "false_in_list":
            if not r.get("claim_id"): probs.append(f"row {i}: false_in_list needs claim_id")
            continue
        j = r.get("judged_id")
        if not j: probs.append(f"row {i}: judged_id missing")
        elif j in seen: probs.append(f"row {i}: {j} listed twice")
        seen.add(j)
        if r.get("severity") not in ("High", "Medium"): probs.append(f"row {i}: severity must be High or Medium")
        if s in ("claimed_not_proven", "proven_judged_out", "caught") and not r.get("claim_id"): probs.append(f"row {i}: {s} needs claim_id")
        # finding-loss ledger (TSK, 12 Dec 2026): a bug lost by a DECISION records the decision, its reasoning and what
        # would have kept it (tools/loss_ledger.py). Rows written before 12 Dec 2026 are not re-checked.
        if s in DECIDED and not require_decision_free:
            for k in ("decision", "decision_kind", "decided_by", "reasoning", "would_have_kept"):
                if not str(r.get(k) or "").strip(): probs.append(f"row {i}: {s} needs {k} (finding-loss ledger)")
    if judged_hm is not None and len(seen) != judged_hm: probs.append(f"{len(seen)} judged bugs listed but the record says judged_hm = {judged_hm}: every one needs a row")
    return probs


def origin_refusal(rec, rows, he=None):
    """None, or why these rows may not go into a committed record and the weakness ledger"""
    if not isinstance(rec, dict) or rec.get("mode") == "live" or rec.get("kind") == "live" or rec.get("redacted") or PV.LIVE_ID_ANY.search(str(rec.get("run_id") or "").lower()):
        return "the record is a live run's: what it taught is held with live_learning.py"
    return PV.refuse_reason({"rows": rows}, he or C.HE, need_origin=False)


def fold(rows):
    out = {s: {"bugs": 0, "highs": 0, "payout_usd": 0} for s in STAGES}
    for r in rows:
        b = out[r["lost_at"]]; b["bugs"] += 1; b["highs"] += r.get("severity") == "High"; b["payout_usd"] += r.get("payout_usd") or 0
    return out


def build_ledger(records):
    L = {"what": "Judged bugs by the first step that lost them, added up over graded runs. Unseen runs are the evidence; practice runs are information (the models may remember them).",
         "unseen": fold([]), "practice": fold([]), "runs": []}
    for r in records:
        mb = r.get("miss_breakdown")
        if not mb or r.get("grade_state") != "graded": continue
        side = "unseen" if r.get("counts_on_scorecard") else "practice"
        for s in STAGES:
            for k in ("bugs", "highs", "payout_usd"): L[side][s][k] += mb["by_stage"][s][k]
        L["runs"].append({"run_id": r["run_id"], "side": side, "top_loss": mb.get("top_loss")})
    for side in ("unseen", "practice"):
        tot = sum(L[side][s]["bugs"] for s in LOSS)
        L[side + "_top_loss"] = max(LOSS, key=lambda s: (L[side][s]["payout_usd"], L[side][s]["bugs"])) if tot else None
    L["top_loss"] = L["unseen_top_loss"] or L["practice_top_loss"]
    L["top_loss_basis"] = "unseen runs" if L["unseen_top_loss"] else "practice runs only (no unseen graded run has a breakdown yet)" if L["practice_top_loss"] else "no graded run has a breakdown yet"
    return L


def targets_of(cid, proposal):
    return (proposal or {}).get("targets_stage") or TARGETS.get(cid) or []


ARMS_PER_NIGHT = 2


def steer(ledger, rules, queue):
    top = ledger.get("top_loss"); cands = []
    reg = (rules or {}).get("candidate")
    if reg: cands.append((reg["id"], targets_of(reg["id"], reg), "being tested"))
    for e in (queue or {}).get("queue", []):
        cands.append((e["id"], targets_of(e["id"], (C.load_json(C.ROOT / e["proposal"], {}) if str(e.get("proposal", "")).endswith(".json") else {})), "waiting"))
    aimed = [(c, st) for c, t, st in cands if top in t]
    s = {"top_loss": top, "plain": PLAIN.get(top), "basis": ledger.get("top_loss_basis"), "aimed_at_it": [{"id": c, "state": st} for c, st in aimed],
         "register_order": [c for c, t, st in cands if st == "waiting" and top in t] + [c for c, t, st in cands if st == "waiting" and top not in t]}
    # register_first (QUEUE.json; TSK's word, 12 Dec 2026: "Move the known-issue-scope fix to the front"): candidates the
    # owner put at the front go first in register_order, in the order given; the measured order follows for the rest.
    # Written only by `rule_candidate.py first <id> ...`. It changes the order of testing, never adoption.
    pinned = [c for c in dict.fromkeys((queue or {}).get("register_first") or []) if c in s["register_order"]]
    s["register_order"] = pinned + [c for c in s["register_order"] if c not in pinned]
    # information_first (QUEUE.json; TSK's word, 10 Dec 2026): candidates whose information arm runs before the others on a
    # practice night. It changes which comparisons are run first when time is short, nothing else: which candidate is
    # registered next still follows register_order.
    waiting = set(s["register_order"])
    first = [c for c in dict.fromkeys((queue or {}).get("information_first") or []) if c in waiting]
    s["information_order"] = first + [c for c in s["register_order"] if c not in first]
    # rotation (TSK, 10 Dec 2026, "Yes do both"): at most ARMS_PER_NIGHT information arms a night, the candidates with
    # the fewest finished arms first, ties in information_order, so every queued candidate gets measured in turn
    done = collections.Counter(d.get("id") for d in (queue or {}).get("information_done") or [])
    s["information_tonight"] = sorted(s["information_order"], key=lambda c: (done[c], s["information_order"].index(c)))[:ARMS_PER_NIGHT]
    s["next"] = (None if not top else f"propose: no candidate aims at '{PLAIN[top]}'. Tonight's one rule proposal must target it (PROPOSAL.json targets_stage: [\"{top}\"])." if not aimed
                 else f"test first: {', '.join(c for c, _ in aimed)} (they aim at '{PLAIN[top]}')")
    return s


def all_records():
    return [json.loads(p.read_text()) for p in sorted(RECORDS.glob("*.json"))]


def main(argv):
    cmd = argv[0] if argv else "steer"
    if cmd == "add":
        rp = __import__("pathlib").Path(argv[1]); rec = json.loads(rp.read_text()); rows = json.loads(open(argv[2]).read())
        why = origin_refusal(rec, rows)
        if why: print(f"REFUSED: origin rule: {why}; nothing written"); return 2
        probs = check(rows, rec.get("judged_hm"))
        if probs:
            for p in probs: print("PROBLEM:", p)
            return 1
        by = fold(rows); lost = [s for s in LOSS if by[s]["bugs"]]
        rec["miss_breakdown"] = {"by_stage": by, "top_loss": max(lost, key=lambda s: (by[s]["payout_usd"], by[s]["bugs"])) if lost else None, "rows": rows}
        rp.write_text(json.dumps(rec, indent=1) + "\n")
        print(f"[misses] {rec['run_id']}: " + ", ".join(f"{PLAIN[s]} {by[s]['bugs']}" for s in STAGES if by[s]["bugs"])); cmd = "ledger"
    L = build_ledger(all_records())
    L["steer"] = steer(L, C.rules(), C.load_json(C.HE / "rule-proposals/QUEUE.json", {}))
    if cmd in ("ledger", "add"): LEDGER.write_text(json.dumps(L, indent=1) + "\n")
    print(json.dumps(L["steer"], indent=1)); return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
