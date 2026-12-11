"""Checks added with the 10 Dec 2026 audit fixes (TSK, "Yes do both")."""
import json, os, subprocess, sys, tempfile, unittest
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools")); sys.path.insert(0, str(HE.parent / "hunt-library/scripts"))
import apcommon as C
import blind_check as BC
import miss_breakdown as MB
import run_record as RR
from test_autopilot_tools import record


class BlindCheck(unittest.TestCase):
    def run_dir(self, files):
        d = tempfile.mkdtemp()
        for rel, text in files.items():
            p = Path(d) / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
        return d

    def test_clean_run(self):
        d = self.run_dir({"hunt/notes-a.md": "rounding loss in withdraw()", "workspace/README.md": "see code4rena.com/reports/x"})
        self.assertEqual(BC.scan(d, ["2026-07-gte"]), [])          # the contest's own files are not the hunt's writing

    def test_answer_addresses_found(self):
        d = self.run_dir({"hunt/notes-a.md": "per https://code4rena.com/reports/2025-07-gte-clob H-01",
                          "ai-tasks/x.json": '{"u": "https://github.com/sherlock-audit/2025-08-malda-judging/issues/1"}'})
        hits = BC.scan(d, [])
        self.assertEqual(len(hits), 2)
        self.assertEqual(BC.main([d, "--names", "x"]), 1)

    def test_library_row_from_this_contest(self):
        pats = [{"bug_class": "rounding", "similar_past_findings": [{"title": "t", "contest": "2025-08-malda", "source": "https://github.com/x/2025-07-malda-judging"}]}]
        d = self.run_dir({"ai-tasks/review/similar-patterns.json": json.dumps(pats)})
        self.assertTrue(any("library row from this contest" in h for h in BC.scan(d, ["Malda"])))
        self.assertFalse(any("library row" in h for h in BC.scan(d, ["Ekubo"])))


class HmCounts(unittest.TestCase):
    def test_code4rena_ids(self):
        self.assertEqual(C._hm_count("[H-01] a [H-01] again [M-01] b [M-02] c [L-01] d", C._C4_ID), {"high": 1, "medium": 2})

    def test_sherlock_ids(self):
        txt = "# Issue H-1: Reentrancy\n...\n# Issue M-1: x\n# Issue M-2: y\n# Issue M-12: z\nIssue L-1"
        self.assertEqual(C._hm_count(txt, C._SH_ID), {"high": 1, "medium": 3})
        self.assertEqual(C._hm_count("", C._SH_ID), {"high": 0, "medium": 0})


class Dates(unittest.TestCase):
    def test_non_dates_refused(self):
        bad = record(); bad["dates"]["sealed"] = "yesterday"
        self.assertTrue(any("dates.sealed is not a date" in p for p in RR.problems(bad)))
        ok = record(); ok["dates"]["sealed"] = "2026-12-09T05:13:37Z"
        self.assertFalse(any("not a date" in p for p in RR.problems(ok)))


class ArmRotation(unittest.TestCase):
    def test_two_a_night_fewest_done_first(self):
        L = {"top_loss": None}
        q = {"queue": [{"id": i, "proposal": f"none/{i}.json"} for i in ("A", "B", "C", "D")], "information_first": ["C"], "information_done": []}
        self.assertEqual(MB.steer(L, {}, q)["information_tonight"], ["C", "A"])
        q["information_done"] = [{"id": "C", "run": "r1"}, {"id": "A", "run": "r1"}]
        self.assertEqual(MB.steer(L, {}, q)["information_tonight"], ["B", "D"])     # the rest get their turn next


class PrepScript(unittest.TestCase):
    def test_prep_script_parses_and_stops_on_errors(self):
        p = HE / "tools/practice_prep.sh"
        self.assertEqual(subprocess.run(["bash", "-n", str(p)]).returncode, 0)
        s = p.read_text()
        self.assertIn("set -euo pipefail", s)
        self.assertNotIn("2>/dev/null\n", s.replace("2>/dev/null || true", ""))   # no step's errors thrown away
        self.assertIn("blind_check.py", s)


if __name__ == "__main__":
    unittest.main()
