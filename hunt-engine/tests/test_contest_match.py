import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[2] / "hunt-library/scripts"))
import contest_match as CM

MALDA = {"contest": "2025-08-malda", "source_url": "https://github.com/sherlock-audit/2025-07-malda-judging/issues/12"}


class ContestMatch(unittest.TestCase):
    def test_malda_case(self):
        # 10 Dec 2026: library row filed as 2025-08-malda; the run excluded "2025-07-malda" and the title is "Malda"
        for name in ("2025-07-malda", "Malda", "https://github.com/sherlock-audit/2025-07-malda", "2025-08-malda"):
            self.assertTrue(CM.matches(name, MALDA), name)

    def test_other_contests_do_not_match(self):
        for name in ("2025-07-lido-finance", "Notional Exponent", "", "2025-07-"):
            self.assertFalse(CM.matches(name, MALDA), name)

    def test_cores(self):
        self.assertEqual(CM.core("sherlock-audit/2025-07-malda-judging"), "malda")
        self.assertEqual(CM.core("Notional Exponent"), "notionalexponent")
        self.assertEqual(CM.core("2025-06-notional-exponent"), "notionalexponent")
        self.assertEqual(CM.core("2025-05-lend-audit-contest"), "lend")


if __name__ == "__main__":
    unittest.main()
