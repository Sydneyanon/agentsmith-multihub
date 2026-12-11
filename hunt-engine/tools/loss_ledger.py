"""Finding-loss ledger (TSK, 12 Dec 2026): for every judged High/Medium, where it was lost, the decision made, the
reasoning behind it and what would have kept it. A dataset for improving the decision layer (the reviewers, the drop
rule, the gate judges and the list rule), kept apart from the finding engines.

  python3 hunt-engine/tools/loss_ledger.py build        writes autopilot/finding-loss-ledger.json
  python3 hunt-engine/tools/loss_ledger.py show         prints the summary

Sources: the miss_breakdown rows in runs-index/records/*.json, plus autopilot/loss-ledger-backfill.jsonl (rows for
records graded before 12 Dec 2026: {run_id, judged_id | claim_id, decision, decision_kind, decided_by, reasoning,
would_have_kept, source}; it adds fields, never changes lost_at, severity or payout). Unseen and practice are never
added together. Public contests only (the origin rule of miss_breakdown.py applies to the records it reads)."""
import collections, json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C
import miss_breakdown as MB
import run_record as RR

KINDS = ("known_issue", "severity", "not_reproduced", "trusted_role", "out_of_scope", "eligibility", "duplicate",
         "intended_design", "list_rule", "wrong_angle", "not_suspected", "not_looked_at", "other")
OUT = C.AP / "finding-loss-ledger.json"
BACKFILL = C.AP / "loss-ledger-backfill.jsonl"


def backfill():
    out = {}
    if BACKFILL.exists():
        for line in BACKFILL.read_text().splitlines():
            if line.strip():
                b = json.loads(line); out[(b["run_id"], b.get("judged_id") or b.get("claim_id"))] = b
    return out


def default_kind(row):
    return {"stone_unturned": "not_looked_at", "examined_not_suspected": "not_suspected"}.get(row["lost_at"])


def rows(records=None, extra=None):
    extra = backfill() if extra is None else extra
    out = []
    for rec in (records if records is not None else MB.all_records()):
        side = "unseen" if RR.scorecard_rule(rec)[0] else "practice"
        for r in (rec.get("miss_breakdown") or {}).get("rows") or []:
            key = (rec["run_id"], r.get("judged_id") or r.get("claim_id"))
            b = extra.get(key, {})
            row = {"run_id": rec["run_id"], "side": side, **{k: r.get(k) for k in ("judged_id", "claim_id", "severity", "payout_usd", "lost_at", "why")}}
            for k in ("decision", "decision_kind", "decided_by", "reasoning", "would_have_kept"):
                row[k] = r.get(k) or b.get(k) or (default_kind(r) if k == "decision_kind" else None)
            row["note"] = r.get("note") or b.get("note")
            for k in ("status", "note_history"):   # note_history keeps withdrawn notes and why (12 Dec 2026)
                if r.get(k) or b.get(k): row[k] = r.get(k) or b.get(k)
            row["recorded"] = "with the grade" if r.get("decision") else ("backfill" if b else ("not needed" if r["lost_at"] in ("caught", "stone_unturned", "examined_not_suspected") and not b else "missing"))
            out.append(row)
    return out


def summary(rs):
    s = {}
    for side in ("unseen", "practice"):
        lost = [r for r in rs if r["side"] == side and r["lost_at"] in MB.LOSS]
        by = collections.defaultdict(lambda: {"bugs": 0, "highs": 0, "payout_usd": 0})
        for r in lost:
            b = by[r["decision_kind"] or "unrecorded"]; b["bugs"] += 1; b["highs"] += r["severity"] == "High"; b["payout_usd"] += r["payout_usd"] or 0
        wrong = [r for r in rs if r["side"] == side and r["lost_at"] == "false_in_list"]
        s[side] = {"lost_by_kind": dict(sorted(by.items(), key=lambda kv: -kv[1]["payout_usd"])),
                   "decided_losses_missing_reasoning": sum(1 for r in lost if r["lost_at"] in MB.DECIDED and not r["reasoning"]),
                   "wrong_claims_kept": len(wrong)}
    return s


def build():
    rs = rows()
    doc = {"what": __doc__.split("\n\n")[0], "updated_at": C.now_utc(), "rule": "unseen and practice are never added together; practice is information only",
           "summary": summary(rs), "rows": rs}
    C.write_json(OUT, doc); return doc


def main(argv):
    cmd = argv[0] if argv else "show"
    if cmd == "build": d = build(); print(json.dumps(d["summary"], indent=1)); return 0
    if cmd == "show": print(json.dumps(summary(rows()), indent=1)); return 0
    print(__doc__); return 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
