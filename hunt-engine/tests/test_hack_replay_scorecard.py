import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import run_record as RR

class HackReplayCounts(unittest.TestCase):
    def rec(self, **h):
        return {"mode": "practice", "kind": "hack_replay", "grade_state": "graded", "hack_replay": {"hack_date": "2026-11-20", "found": "no", **h}}

    def test_a_graded_replay_of_a_fresh_hack_counts_found_or_not(self):
        self.assertTrue(RR.scorecard_rule(self.rec())[0]); self.assertTrue(RR.scorecard_rule(self.rec(found="yes"))[0])

    def test_old_hack_ungraded_or_no_verdict_does_not_count(self):
        self.assertFalse(RR.scorecard_rule(self.rec(hack_date="2026-05-01"))[0])
        self.assertFalse(RR.scorecard_rule(self.rec(found=None))[0])
        self.assertFalse(RR.scorecard_rule({**self.rec(), "grade_state": "sealed"})[0])
        self.assertFalse(RR.scorecard_rule({"mode": "practice", "kind": "past", "grade_state": "graded"})[0])

if __name__ == "__main__": unittest.main()
