"""Run records for the hub (AUTOPILOT.md step 8). One machine-readable JSON file per run, in a stable shape, under
hunt-engine/runs-index/records/<run_id>.json, plus runs-index/index.json (one line per run) and
autopilot/scorecard.json (written by rule, never by judgment).

  python3 hunt-engine/tools/run_record.py check <record.json>...     schema check; exit 1 on any problem
  python3 hunt-engine/tools/run_record.py add <record.json>          check, then copy into records/ and rebuild
  python3 hunt-engine/tools/run_record.py index                      rebuild index.json and scorecard.json
  python3 hunt-engine/tools/run_record.py backfill [--dry]           records for the runs graded before 9 Dec 2026

Scorecard rule (TSK, 9 Dec 2026: "only truly unseen graded runs count; practice never counts"): a run counts iff
kind is "shadow" or "holdout", grade_state is "graded", and it was sealed before its judged results were public
(dates.sealed < dates.results_public). Every other run is listed with the reason it does not count.

LIVE runs (10 Dec 2026; the repository is public and a live run's target is a programme with unfixed bugs): `add` keeps
the full record only in the git-ignored hunt-engine/autopilot/private-live/records/<run_id>.json (hub_results.py posts
from it) and writes to records/ the redacted shape `redact()` makes: the opaque run id (`live-YYYYMMDD-xxxxxxxx`, from
live_guard.py start), mode and kind live, the seal time, the grade state and the rules version; nothing else (no
programme, platform, repo, dates, lines, counts, lists, payouts, lessons or sources). A live record whose run id is not
opaque is refused.
Origin rule (12 Dec 2026; AUTOPILOT.md hard rule 12; tools/provenance.py): a record that is NOT a live run's is written
in full where git can see it, so `add` refuses one that says origin live, names a live run or a private folder, carries
a term of a live run or repeats a private live lesson (its `lessons`, `notes` and every other string are checked)."""
import json, re, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C

SCHEMA = "hunt-run-record/1"
KINDS = {"past", "shadow", "holdout", "blind", "live", "hack_replay"}
STATES = {"graded", "sealed-grade-due", "unscoreable"}
REQUIRED = {
    "schema": str, "run_id": str, "target": dict, "mode": str, "kind": str, "memory_risk": (str, type(None)),
    "dates": dict, "lines": dict, "lists": dict, "claims": (int, type(None)), "judged_hm": (int, type(None)),
    "matched_judged": (int, type(None)), "highs": dict, "payout_estimate_usd": dict, "grade_state": str,
    "counts_on_scorecard": bool, "scorecard_reason": str, "lessons": list, "rules_version": str,
    "tokens": (int, type(None)), "minutes": (int, float, type(None)), "sources": list,
}
TARGET_KEYS = ("platform", "contest", "repo")
DATE_RX = __import__("re").compile(r"^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])(T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:?\d{2})?)?$")
DATE_KEYS = ("hunt_start", "sealed", "results_public", "graded", "grade_due", "unscoreable_after")


LIVE_ID_RE = re.compile(r"^live-\d{8}-[0-9a-f]{8}$")
PRIVATE_LIVE = C.AP / "private-live" / "records"
REDACTED = "live (private)"


def is_live(r):
    return r.get("mode") == "live" or r.get("kind") == "live"


def redact(r):
    """the only shape of a live run's record that is ever written where git can see it"""
    return {"schema": SCHEMA, "run_id": r.get("run_id"), "redacted": True, "mode": "live", "kind": "live", "memory_risk": None,
            "target": {"platform": REDACTED, "contest": REDACTED, "repo": None},
            "dates": {k: ((r.get("dates") or {}).get("sealed") if k == "sealed" else None) for k in DATE_KEYS},
            "lines": {}, "lists": {"scheme": REDACTED}, "claims": None, "judged_hm": None, "matched_judged": None,
            "highs": {"judged": None, "found": None}, "payout_estimate_usd": {"certain_plus_probable": None, "all_lists": None, "hm_pool": None},
            "grade_state": r.get("grade_state"), "counts_on_scorecard": False,
            "scorecard_reason": "live bounty: recorded by TSK's outcomes, not the blind scorecard", "lessons": [],
            "rules_version": r.get("rules_version"), "tokens": None, "minutes": None, "sources": [],
            "notes": "live run: the details are in the hub only"}


def detail_free(r):
    """True iff r is a redacted live record and carries nothing else"""
    return (isinstance(r, dict) and r.get("redacted") is True and bool(LIVE_ID_RE.match(str(r.get("run_id") or "")))
            and r.get("grade_state") in STATES and isinstance(r.get("rules_version"), str) and r == redact(r))


def problems(r):
    out = []
    if isinstance(r, dict) and r.get("redacted"):
        return [] if detail_free(r) else ["a redacted live record must be exactly the shape redact() writes"]
    if isinstance(r, dict) and is_live(r) and not LIVE_ID_RE.match(str(r.get("run_id") or "")):
        out.append("a live run's run_id must be the opaque id from live_guard.py start (live-YYYYMMDD-xxxxxxxx)")
    for k, t in REQUIRED.items():
        if k not in r: out.append(f"missing {k}")
        elif not isinstance(r[k], t) or (t is int and isinstance(r[k], bool)): out.append(f"{k} has type {type(r[k]).__name__}")
    if out: return out
    if is_live(r) and (r["mode"], r["kind"]) != ("live", "live"): out.append("a live run has mode live and kind live")
    if r["schema"] != SCHEMA: out.append(f"schema is {r['schema']!r}, expected {SCHEMA}")
    if r["mode"] not in ("practice", "live"): out.append(f"mode {r['mode']!r}")
    if r["kind"] not in KINDS: out.append(f"kind {r['kind']!r}")
    if r["grade_state"] not in STATES: out.append(f"grade_state {r['grade_state']!r}")
    for k in TARGET_KEYS:
        if k not in r["target"]: out.append(f"target.{k} missing")
    for k in DATE_KEYS:
        if k not in r["dates"]: out.append(f"dates.{k} missing (null if not applicable)")
        elif r["dates"][k] is not None and not DATE_RX.match(str(r["dates"][k])):     # audit 10 Dec 2026: any text passed
            out.append(f"dates.{k} is not a date: {r['dates'][k]!r} (YYYY-MM-DD or an ISO time)")
    if r["grade_state"] == "graded" and not r["dates"].get("graded"): out.append("graded without dates.graded")
    if str(r["dates"].get("hunt_start") or "") >= "2026-12-12" and r.get("kind") != "live" and not isinstance(r.get("tokens_by_step"), dict):
        out.append("tokens_by_step missing (AUTOPILOT step 6, cost per step)")
    # TSK, 11 Dec 2026: from that night every arm carries the fingerprint of the candidate files it ran
    if str(r["dates"].get("hunt_start") or "") >= "2026-12-11":
        arms = list(r.get("candidate_info") or []) + ([r["candidate_arm"]] if isinstance(r.get("candidate_arm"), dict) else [])
        for a in arms:
            if not (a.get("fingerprint") or {}).get("sha256"): out.append(f"arm {a.get('candidate_id')} has no fingerprint (rule_candidate.py fingerprint)")
    if r["grade_state"] == "sealed-grade-due" and not r["dates"].get("grade_due"): out.append("sealed-grade-due without dates.grade_due")
    if "scheme" not in r["lists"]: out.append("lists.scheme missing")
    for name, L in r["lists"].items():
        if name in ("scheme", "note"): continue
        if not isinstance(L, dict) or "count" not in L or "matched" not in L: out.append(f"lists.{name} needs count and matched")
    for k in ("judged", "found"):
        if k not in r["highs"]: out.append(f"highs.{k} missing")
    for k in ("certain_plus_probable", "all_lists", "hm_pool"):
        if k not in r["payout_estimate_usd"]: out.append(f"payout_estimate_usd.{k} missing")
    want, why = scorecard_rule(r)
    if r["counts_on_scorecard"] != want: out.append(f"counts_on_scorecard is {r['counts_on_scorecard']} but the rule says {want} ({why})")
    return out


def scorecard_rule(r):
    if r.get("mode") != "practice" and r.get("kind") == "live": return False, "live bounty: recorded by TSK's outcomes, not the blind scorecard"
    if r.get("kind") == "hack_replay":
        # TSK, 9 Dec 2026 ("Yes count hack replays"): unseen because the hack is after the model cutoff and its note was withheld
        # from the hunt. It counts as one yes/no ("exploited bug found"), never as payout.
        h = r.get("hack_replay") or {}
        if r.get("grade_state") != "graded": return False, f"grade_state {r.get('grade_state')}"
        if not h.get("hack_date") or h["hack_date"][:10] <= C.MODEL_CUTOFF: return False, "hack replay without a hack date after the model cutoff"
        if h.get("found") not in ("yes", "no"): return False, "hack replay without a found: yes/no verdict from a fresh grader"
        return True, "unseen hack replay: hack after the model cutoff, note withheld, graded by a fresh grader (one yes/no, no payout)"
    if r.get("kind") not in ("shadow", "holdout"): return False, f"kind {r.get('kind')}: judged results existed before the run (practice never counts)"
    if r.get("grade_state") != "graded": return False, f"grade_state {r.get('grade_state')}"
    d = r.get("dates") or {}
    if not d.get("sealed") or not d.get("results_public") or d["sealed"][:10] >= d["results_public"][:10]:
        return False, "not shown to be sealed before the results were public"
    return True, "unseen: sealed before the judged results existed, then graded"


def index():
    recs = C.records()
    rows = [{"run_id": r["run_id"], "contest": r["target"]["contest"], "platform": r["target"]["platform"], "mode": r["mode"], "kind": r["kind"],
             "grade_state": r["grade_state"], "sealed": r["dates"].get("sealed"), "graded": r["dates"].get("graded"), "grade_due": r["dates"].get("grade_due"),
             "judged_hm": r["judged_hm"], "matched_judged": r["matched_judged"], "highs_found": r["highs"].get("found"),
             "payout_c_plus_p": r["payout_estimate_usd"].get("certain_plus_probable"), "payout_all": r["payout_estimate_usd"].get("all_lists"),
             "rules_version": r["rules_version"], "counts_on_scorecard": r["counts_on_scorecard"], "record": f"records/{r['run_id']}.json"} for r in recs]
    rows.sort(key=lambda x: (x["sealed"] or x["graded"] or "", x["run_id"]))
    C.write_json(C.RUNS_INDEX / "index.json", {"schema": "hunt-runs-index/1", "updated_at": C.now_utc(), "count": len(rows), "runs": rows})
    counted = [r for r in recs if scorecard_rule(r)[0]]
    C.write_json(C.AP / "scorecard.json", {
        "rule": "TSK, 9 Dec 2026: only truly unseen graded runs count; practice never counts. A run counts iff it is a shadow or hold-out run, graded, and sealed before its judged results were public. Written by tools/run_record.py, never by hand.",
        "updated_at": C.now_utc(), "runs_counted": len(counted),
        "judged_hm": sum(r["judged_hm"] or 0 for r in counted), "matched_judged": sum(r["matched_judged"] or 0 for r in counted),
        "highs_judged": sum(r["highs"].get("judged") or 0 for r in counted), "highs_found": sum(r["highs"].get("found") or 0 for r in counted),
        "payout_c_plus_p_usd": sum(r["payout_estimate_usd"].get("certain_plus_probable") or 0 for r in counted),
        "counted": [r["run_id"] for r in counted],
        "not_counted": [{"run_id": r["run_id"], "why": scorecard_rule(r)[1]} for r in recs if not scorecard_rule(r)[0]],
        "history_note": "The older 'blind 1 of 15' tally (PROGRESS.md) predates this rule; its runs had public results before they ran and are not on this scorecard."})
    return len(rows), len(counted)


def add(path, records=None, private=None, he=None):
    r = json.loads(open(path).read()); p = problems(r)
    if p: return p
    if r.get("redacted"): return ["add the full live record; the redacted one is written from it"]
    if not is_live(r):
        import provenance as PV
        why = PV.refuse_reason(r, he or C.HE, need_origin=False)
        if why: return [f"origin rule: {why}; a practice record is public and carries nothing from a live run"]
    records = records or C.RUNS_INDEX / "records"
    if is_live(r):
        C.write_json((private or PRIVATE_LIVE) / f"{r['run_id']}.json", r)
        r = redact(r)
    C.write_json(records / f"{r['run_id']}.json", r)
    if records == C.RUNS_INDEX / "records": index()
    return []


# ---------- backfill: from committed grade files only ----------
def _rec(**kw):
    r = {"schema": SCHEMA, "mode": "practice", "lessons": [], "notes": ""}
    r.update(kw)
    r["counts_on_scorecard"], r["scorecard_reason"] = scorecard_rule(r)
    return r


def backfill():
    G = C.HE / "practice/grades"
    cap, mon = json.loads((G / "06-2025-07-cap.json").read_text()), json.loads((G / "07-2026-04-monetrix.json").read_text())
    man, k2 = json.loads((G / "rust-04-mantra-dex.json").read_text()), json.loads((G / "rust-05-k2.json").read_text())
    trend = {json.loads(l)["contest"]: json.loads(l) for p in (C.HE / "practice/trend.jsonl", C.HE / "rust-track/trend.jsonl") for l in p.read_text().splitlines() if l.strip()}
    t_cap, t_mon, t_man, t_k2 = trend["2025-07-cap"], trend["2026-04-monetrix"], trend["2024-11-mantra-dex"], trend["2026-04-k2"]
    out = []
    out.append(_rec(
        run_id="2026-12-08-c4-2025-11-megapot-blind3", kind="blind", memory_risk="high",
        target={"platform": "Code4rena", "contest": "2025-11-megapot", "repo": "https://github.com/code-423n4/2025-11-megapot", "scope_commit": "f0a7297", "sub_scope": None, "language": "solidity"},
        dates={"hunt_start": "2026-12-08", "sealed": "2026-12-08", "results_public": None, "graded": "2026-12-08", "grade_due": None, "unscoreable_after": None},
        lines={"scope": None, "hunted": None},
        lists={"scheme": "none (tools-only harness, before the AI pipeline; no claim lists)", "TOOL_HITS": {"count": None, "matched": 1}},
        claims=None, judged_hm=11, matched_judged=1, highs={"judged": 3, "found": 0},
        payout_estimate_usd={"certain_plus_probable": None, "all_lists": None, "hm_pool": None},
        grade_state="graded", rules_version="pre-v1 (tools harness, --new-stages all)", tokens=None, minutes=45,
        lessons=["hunt-library/proposals/2026-12-08-megapot-blind3.jsonl"],
        sources=["hunt-engine/reports/BLIND-megapot-2026-12-08.md"],
        notes="Blind test #3 under the old protocol: 1 of 11 (one Medium, partial), 0 of 3 Highs. Minutes = the run's budget. Contest ended 2025-11-13, before the model cutoff."))
    out.append(_rec(
        run_id="2026-12-09-sherlock-2025-07-cap", kind="past", memory_risk="high",
        target={"platform": "Sherlock", "contest": "2025-07-cap", "repo": "https://github.com/sherlock-audit/2025-07-cap", "scope_commit": None, "sub_scope": None, "language": "solidity"},
        dates={"hunt_start": "2026-12-09", "sealed": "2026-12-09", "results_public": None, "graded": cap["date"], "grade_due": None, "unscoreable_after": None},
        lines={"scope": 2700, "hunted": 2700},
        lists={"scheme": "two tiers (sure / judge's call), before the three lists", "SURE": {"count": cap["sure_claims"], "matched": cap["sure_matched"]},
               "JUDGES_CALL": {"count": cap["judges_call_claims"], "matched": cap["judges_call_claims_matched"]}},
        claims=t_cap["claims"], judged_hm=cap["judged_hm"], matched_judged=cap["found"], highs={"judged": cap["judged_high"], "found": 0},
        payout_estimate_usd={"certain_plus_probable": None, "sure_tier": cap["est_payout_usd_sure_tier"], "all_lists": cap["est_payout_usd_with_judges_call"], "hm_pool": cap["pool_usd"]},
        grade_state="graded", rules_version="drop rule v2", tokens=cap["tokens"]["reviewers_total"], minutes=cap["minutes"]["total_to_grade"],
        lessons=["hunt-engine/DROP-RULE.md (Version 3 came from this run)"],
        sources=["hunt-engine/practice/grades/06-2025-07-cap.json", "hunt-engine/practice/trend.jsonl"],
        notes="tokens = reviewers only (orchestrator not measured)."))
    out.append(_rec(
        run_id="2026-12-09-c4-2024-11-mantra-dex", kind="past", memory_risk="high",
        target={"platform": "Code4rena", "contest": "2024-11-mantra-dex", "repo": "https://github.com/code-423n4/2024-11-mantra-dex", "scope_commit": None, "sub_scope": None, "language": "cosmwasm"},
        dates={"hunt_start": "2026-12-09", "sealed": "2026-12-09", "results_public": None, "graded": man["date"], "grade_due": None, "unscoreable_after": None},
        lines={"scope": None, "hunted": None},
        lists={"scheme": "two tiers (sure / judge's call), before the three lists", "SURE": {"count": t_man["claims_sure"], "matched": t_man["found_sure_tier"]},
               "JUDGES_CALL": {"count": t_man["judges_call_claims"], "matched": None}, "note": "SURE.matched counts judged bugs caught by the sure tier"},
        claims=man["claims"], judged_hm=man["judged_hm"], matched_judged=man["judged_bugs_caught_n"],
        highs={"judged": man["judged_high"], "found": sum(1 for b in man["judged_bugs_caught"] if b.startswith("H-"))},
        payout_estimate_usd={"certain_plus_probable": None, "sure_tier": t_man["est_payout_sure_only"], "all_lists": t_man["est_payout_usd"], "hm_pool": man["hm_pool_usd"]},
        grade_state="graded", rules_version="drop rule v3, gate v1/v2", tokens=man["tokens"]["subagents_total"], minutes=man["minutes"]["start_to_seal"],
        lessons=["hunt-engine/DROP-RULE.md (Trial 2)", "hunt-engine/VALIDITY-GATE.md (Rust practice 4)"],
        sources=["hunt-engine/practice/grades/rust-04-mantra-dex.json", "hunt-engine/rust-track/trend.jsonl"],
        notes="tokens = subagents only (orchestrator ~250k est.). Fallback contest; memory risk high (grade file)."))
    out.append(_rec(
        run_id="2026-12-09-c4-2026-04-monetrix", kind="past", memory_risk="medium",
        target={"platform": "Code4rena", "contest": "2026-04-monetrix", "repo": "https://github.com/code-423n4/2026-04-monetrix", "scope_commit": None, "sub_scope": None, "language": "solidity"},
        dates={"hunt_start": "2026-12-09", "sealed": "2026-12-09", "results_public": None, "graded": mon["date"], "grade_due": None, "unscoreable_after": None},
        lines={"scope": None, "hunted": None},
        lists={"scheme": "two tiers (sure / judge's call), before the three lists", "SURE": {"count": mon["claims_sure"], "matched": 0},
               "JUDGES_CALL": {"count": mon["claims_judges_call"], "matched": 0}},
        claims=mon["claims_total"], judged_hm=mon["judged_hm"], matched_judged=mon["found"], highs={"judged": mon["judged_high"], "found": 0},
        payout_estimate_usd={"certain_plus_probable": None, "sure_tier": 0, "all_lists": t_mon.get("est_payout_usd", 0), "hm_pool": mon["hm_pool_usd"]},
        grade_state="graded", rules_version="drop rule v3, gate v1 vs v2", tokens=mon["tokens"]["subagents_total"], minutes=t_mon.get("minutes") if isinstance(t_mon.get("minutes"), (int, float)) else mon["minutes"]["start_to_seal"],
        lessons=["hunt-library/proposals/2026-12-09-monetrix-autopsy.jsonl"],
        sources=["hunt-engine/practice/grades/07-2026-04-monetrix.json", "hunt-engine/practice/trend.jsonl"],
        notes="Code public before the cutoff; contest ended 2026-05-04, report after it."))
    L = k2["lists"]["after_round"]
    out.append(_rec(
        run_id="2026-12-09-c4-2026-04-k2", kind="past", memory_risk="medium",
        target={"platform": "Code4rena", "contest": "2026-04-k2", "repo": "https://github.com/code-423n4/2026-04-k2", "scope_commit": "2485e33",
                "sub_scope": k2["contest_facts"]["sub_scope"], "language": "soroban"},
        dates={"hunt_start": "2026-12-09T04:15:32Z", "sealed": "2026-12-09T05:13:37Z", "results_public": "2026-08-20", "graded": "2026-12-09T05:16:51Z", "grade_due": None, "unscoreable_after": None},
        lines={"scope": k2["contest_facts"]["scope_lines_full"], "hunted": 7670},
        lists={"scheme": "three lists (VALIDITY-GATE v3), after the strengthening round",
               **{n: {"count": L[n]["claims"], "matched": L[n]["matched"], "highs": len(L[n]["highs_caught"]), "payout_usd": L[n]["est_payout_usd"]} for n in ("CERTAIN", "PROBABLE", "LEADS")}},
        claims=t_k2["claims"], judged_hm=k2["contest_facts"]["judged_hm"], matched_judged=t_k2["found"], highs={"judged": k2["contest_facts"]["judged_high"], "found": t_k2["highs_found"]},
        payout_estimate_usd={"certain_plus_probable": L["CERTAIN"]["est_payout_usd"] + L["PROBABLE"]["est_payout_usd"], "all_lists": t_k2["est_payout_usd"], "hm_pool": k2["contest_facts"]["hm_pool_usd"]},
        grade_state="graded", rules_version="drop rule v3 + addendum, gate v3 (v4 written after this run)", tokens=k2["tokens"]["total_estimate"], minutes=k2["minutes"]["hunt_start_to_seal"],
        lessons=["hunt-engine/DROP-RULE.md (Version 4)", "hunt-engine/VALIDITY-GATE.md (Version 4)", "hunt-engine/practice/grades/rust-05-k2.CORRECTION.json"],
        sources=["hunt-engine/practice/grades/rust-05-k2.json", "hunt-engine/rust-track/trend.jsonl", "hunt-engine/practice/grades/rust-05-k2.CORRECTION.json"],
        notes="Practice: code public before the cutoff, judging published after it. Report after the seal. See the correction file for the notes-drop count and run.json round times."))
    return out


def main(argv):
    cmd = argv[0] if argv else "index"
    if cmd == "check":
        bad = 0
        for p in argv[1:]:
            pr = problems(json.loads(open(p).read()))
            print(f"{p}: {'ok' if not pr else '; '.join(pr)}"); bad += bool(pr)
        return 1 if bad else 0
    if cmd == "add":
        pr = add(argv[1]); print("added" if not pr else "REFUSED: " + "; ".join(pr)); return 1 if pr else 0
    if cmd == "backfill":
        recs = backfill(); bad = 0
        for r in recs:
            pr = problems(r); bad += bool(pr)
            print(f"{r['run_id']}: {'ok' if not pr else '; '.join(pr)}; counts on scorecard: {r['counts_on_scorecard']} ({r['scorecard_reason']})")
            if not pr and "--dry" not in argv: C.write_json(C.RUNS_INDEX / "records" / f"{r['run_id']}.json", r)
        if "--dry" not in argv: print("index: %d runs, %d on the scorecard" % index())
        return 1 if bad else 0
    if cmd == "index":
        print("index: %d runs, %d on the scorecard" % index()); return 0
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
