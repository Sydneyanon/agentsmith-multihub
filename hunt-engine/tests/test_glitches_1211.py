"""Tool glitches the worker hit on the GTE night (11 Dec 2026)."""
import sys, tempfile, unittest
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import live_package as LP
import pick_target as PT


class TestNames(unittest.TestCase):
    def test_lists_regexes_and_notes(self):
        c = {"test_name": "test_B01_fokRevertsOnSubLotRemainder ; test_B01_route (control: test_B01_control_same)",
             "test_file": "test/review/B/A.t.sol ; test/review/B/B.t.sol", "test": "test_D02_x|test_DS_y"}
        self.assertEqual(LP.test_names(c), ["test_D02_x", "test_DS_y", "test_B01_fokRevertsOnSubLotRemainder", "test_B01_route", "test_B01_control_same"])
        self.assertEqual(LP.test_files(c), ["test/review/B/A.t.sol", "test/review/B/B.t.sol"])

    def test_block_found_with_parsed_names(self):
        lines = ["Ran 1 test", "[PASS] test_D02_x() (gas: 1)", "Logs:", "  paid 500", "", "other"]
        self.assertEqual(LP.replay_block(lines, LP.test_names({"test": "test_D02_x|test_DS_y"})), lines[1:4])


class Selections(unittest.TestCase):
    def test_second_pick_same_day_never_overwrites(self):
        d = Path(tempfile.mkdtemp())
        self.assertEqual(PT.free_selection_path(d, "2026-12-11").name, "2026-12-11.json")
        (d / "2026-12-11.json").write_text("{}")
        self.assertEqual(PT.free_selection_path(d, "2026-12-11").name, "2026-12-11-b.json")


if __name__ == "__main__":
    unittest.main()
