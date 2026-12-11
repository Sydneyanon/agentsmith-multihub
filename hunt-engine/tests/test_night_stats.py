import sys, unittest
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools")); sys.path.insert(0, str(HE / "tests"))
import night_stats as NS
import run_record as RR
from test_autopilot_tools import record


def L(c, cm, p, pm, pay=0):
    return {"CERTAIN": {"count": c, "matched": cm, "payout_usd": 0}, "PROBABLE": {"count": p, "matched": pm, "payout_usd": pay}}


class NightStats(unittest.TestCase):
    def test_noise_gap(self):
        r = record(grade_state="graded", lists=L(0, 0, 10, 4, 2000)); r["replicate_arm"] = {"lists": L(1, 1, 5, 2, 500)}
        n = NS.noise([r, record()])
        self.assertEqual(n["nights"], 1); self.assertEqual(n["largest_payout_gap_usd"], 1500); self.assertEqual(n["largest_precision_gap"], 0.1)

    def test_cost_average(self):
        a, b = record(), record(); a["tokens_by_step"] = {"gate": 100, "prove": 10}; b["tokens_by_step"] = {"gate": 300}
        c = NS.cost([a, b]); self.assertEqual(c["average_tokens_by_step"], {"gate": 200, "prove": 10})

    def test_live_bar_counts_only_unseen_graded_passing_runs(self):
        good = record(grade_state="graded", lists=L(1, 1, 1, 0), dates={**record()["dates"], "graded": "2027-04-20", "results_public": "2027-04-01"})
        res = NS.live_bar([good, record(kind="past", grade_state="graded", lists=L(1, 1, 0, 0))])
        self.assertFalse(res["met"]); self.assertLessEqual(len(res["passing"]), 1)

    def test_tokens_by_step_required_from_12_dec(self):
        r = record(); r["dates"]["hunt_start"] = "2026-12-12"
        self.assertTrue(any("tokens_by_step" in p for p in RR.problems(r)))
        r["tokens_by_step"] = {"gate": 1}; self.assertFalse(any("tokens_by_step" in p for p in RR.problems(r)))


if __name__ == "__main__":
    unittest.main()
