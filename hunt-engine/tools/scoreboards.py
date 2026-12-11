"""Three scoreboards, never combined into one headline (TSK, 12 Dec 2026).

  python3 hunt-engine/tools/scoreboards.py build    writes autopilot/scoreboards.json
  python3 hunt-engine/tools/scoreboards.py show     prints it in plain lines

HISTORICAL   performance on contests whose judged results existed before the run (practice, past, blind-on-old). The
             models may have seen these contests in training: no improvement may be claimed from this board.
UNSEEN       performance on runs sealed before the judged results existed (run_record.scorecard_rule): the only board
             that can show the system is improving. Hack replays count here as one found yes/no each.
LIVE READINESS  decision quality a live programme cares about: precision of the top lists, judged bugs lost to scope
             or known-issue decisions (scope accuracy), and the live bar (night_stats.py). Shown separately for unseen
             and historical runs; only the unseen column can meet the bar.
There is no total across boards and no blended number. Source: runs-index/records, autopilot/finding-loss-ledger.json."""
import json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import run_record as RR
import night_stats as NS
import loss_ledger as LL

OUT = C.AP / "scoreboards.json"
SCOPE_KINDS = ("known_issue", "out_of_scope", "eligibility")


def run_row(r):
    L = r.get("lists") or {}
    m, n, pay, prec = NS.cp(L)
    cert = L.get("CERTAIN") or {}
    return {"run_id": r["run_id"], "contest": r["target"]["contest"], "kind": r["kind"], "memory_risk": r.get("memory_risk"),
            "judged_hm": r.get("judged_hm"), "matched_judged": r.get("matched_judged"),
            "recall": round(r["matched_judged"] / r["judged_hm"], 3) if r.get("judged_hm") and r.get("matched_judged") is not None else None,
            "highs": r.get("highs"), "top_lists": {"claims": n, "matched": m, "precision": round(prec, 3) if n else None,
            "certain_claims": cert.get("count"), "certain_matched": cert.get("matched")},
            "payout_c_plus_p_usd": (r.get("payout_estimate_usd") or {}).get("certain_plus_probable")}


def board(rows):
    sm = lambda k: sum((x.get(k) or 0) for x in rows)
    n = sum(x["top_lists"]["claims"] or 0 for x in rows); m = sum(x["top_lists"]["matched"] or 0 for x in rows)
    return {"runs": len(rows), "judged_hm": sm("judged_hm"), "matched_judged": sm("matched_judged"),
            "top_lists_claims": n, "top_lists_matched": m, "top_lists_precision": round(m / n, 3) if n else None,
            "payout_c_plus_p_usd": sm("payout_c_plus_p_usd"), "per_run": rows}


def readiness(rows, ledger_rows, side):
    lost = [x for x in ledger_rows if x["side"] == side and x["lost_at"] not in ("caught", "false_in_list")]
    caught = [x for x in ledger_rows if x["side"] == side and x["lost_at"] == "caught"]
    scope_lost = [x for x in lost if x.get("decision_kind") in SCOPE_KINDS]
    seen = len(caught) + len(scope_lost)
    certs = [x["top_lists"] for x in rows if x["top_lists"]["certain_claims"]]
    cn = sum(c["certain_claims"] for c in certs); cm = sum(c["certain_matched"] or 0 for c in certs)
    b = board(rows)
    return {"top_lists_precision": b["top_lists_precision"], "certain_precision": round(cm / cn, 3) if cn else None,
            "wrong_claims_in_top_lists": b["top_lists_claims"] - b["top_lists_matched"],
            "scope_accuracy": {"judged_bugs_lost_to_scope_or_known_issue_decisions": len(scope_lost),
                               "payout_usd": sum(x["payout_usd"] or 0 for x in scope_lost),
                               "share_of_caught_or_scope_lost_that_were_lost": round(len(scope_lost) / seen, 3) if seen else None,
                               "basis": "runs with a finding-loss breakdown only"},
            "evidence_quality": "not recorded per run yet: from the next run, harm.json shares (asserted / range / not shown) per list"}


def build():
    recs = [r for r in C.records() if r.get("grade_state") == "graded"]
    unseen = [run_row(r) for r in recs if RR.scorecard_rule(r)[0]]
    hist = [run_row(r) for r in recs if not RR.scorecard_rule(r)[0] and r.get("kind") != "live"]
    lrows = LL.rows()
    doc = {"rule": __doc__.split("\n\n")[0], "updated_at": C.now_utc(),
           "HISTORICAL": {"warning": "models may have seen these contests: information only, never evidence of improvement", **board(hist)},
           "UNSEEN": {"warning": "the only board that can show improvement" + ("" if unseen else "; EMPTY: no unseen graded run yet"), **board(unseen)},
           "LIVE_READINESS": {"unseen": readiness(unseen, lrows, "unseen"), "historical_for_reference": readiness(hist, lrows, "practice"),
                              "live_bar": NS.live_bar(recs)}}
    C.write_json(OUT, doc); return doc


def show(d):
    h, u, lr = d["HISTORICAL"], d["UNSEEN"], d["LIVE_READINESS"]
    print(f"HISTORICAL ({h['warning']}): {h['runs']} runs, {h['matched_judged']} of {h['judged_hm']} judged H/M found, top lists {h['top_lists_matched']}/{h['top_lists_claims']} right")
    print(f"UNSEEN ({u['warning']}): {u['runs']} runs, {u['matched_judged']} of {u['judged_hm']} judged H/M found")
    lb = lr["live_bar"]; print(f"LIVE READINESS: bar met: {lb['met']} ({len(lb['passing'])} of {NS.LIVE_BAR_RUNS} unseen runs pass); "
                               f"historical top-list precision {lr['historical_for_reference']['top_lists_precision']}, unseen {lr['unseen']['top_lists_precision']}")


def main(argv):
    cmd = argv[0] if argv else "show"
    if cmd in ("build", "show"): show(build() if cmd == "build" else (C.load_json(OUT, None) or build())); return 0
    print(__doc__); return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
