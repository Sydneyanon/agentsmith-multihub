import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import scoreboards as S, loss_ledger as LL, miss_breakdown as MB


def rec(run, kind, unseen, rows=None, lists=None):
    d = {"run_id": run, "kind": kind, "mode": "practice", "grade_state": "graded", "target": {"contest": run, "platform": "x"},
         "judged_hm": 2, "matched_judged": 1, "highs": {}, "lists": lists or {"PROBABLE": {"count": 2, "matched": 1}},
         "payout_estimate_usd": {"certain_plus_probable": 10}, "dates": {}}
    if unseen: d.update(kind="holdout", dates={"sealed": "2026-01-01", "results_public": "2026-02-01"})
    if rows: d["miss_breakdown"] = {"rows": rows}
    return d


class Boards(unittest.TestCase):
    def test_never_mixed(self):
        h = S.board([S.run_row(rec("a", "past", False))]); u = S.board([S.run_row(rec("b", "holdout", True))])
        self.assertEqual((h["runs"], u["runs"]), (1, 1))
        self.assertNotIn("TOTAL", S.__doc__.upper().replace("NO TOTAL", ""))

    def test_ledger_sides_and_backfill(self):
        rows = [{"judged_id": "H-1", "severity": "High", "payout_usd": 5, "lost_at": "suspected_dropped", "why": "w"}]
        extra = {("a", "H-1"): {"decision": "dropped", "decision_kind": "known_issue", "decided_by": "reviewer-A", "reasoning": "r", "would_have_kept": "k"}}
        out = LL.rows([rec("a", "past", False, rows)], extra)
        self.assertEqual((out[0]["side"], out[0]["decision_kind"], out[0]["recorded"]), ("practice", "known_issue", "backfill"))
        self.assertEqual(LL.summary(out)["unseen"]["lost_by_kind"], {})

    def test_add_refuses_decided_loss_without_reasoning(self):
        rows = [{"judged_id": "H-1", "severity": "High", "lost_at": "proven_judged_out", "claim_id": "A-1", "why": "w"}]
        self.assertTrue(any("reasoning" in p for p in MB.check(rows)))
        rows[0].update(decision="d", decision_kind="severity", decided_by="judge-opus", reasoning="r", would_have_kept="k")
        self.assertEqual(MB.check(rows), [])


if __name__ == "__main__": unittest.main()
