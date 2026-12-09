import sys, unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "tools"))
import hub_progress as HP

class Progress(unittest.TestCase):
    def test_body_is_the_hub_contract(self):
        b = HP.body_from(["--run", "2026-12-09 C4/Panoptic", "--target", "Panoptic", "--platform", "Code4rena", "--stage", "hunt",
                          "--message", "first pass:  file 12 of 40\n", "--claims", "7", "--tokens", "410000", "--files-done", "12", "--files-total", "40"])
        self.assertEqual(b, {"run_key": "2026-12-09-c4-panoptic", "target": "Panoptic", "platform": "Code4rena", "mode": "practice", "stage": "hunt",
                             "message": "first pass: file 12 of 40", "counts": {"claims": 7, "tokens": 410000}, "files_done": 12, "files_total": 40})

    def test_bad_input_never_stops_the_hunt(self):
        self.assertEqual(HP.main(["--run", "abc", "--stage", "nonsense", "--message", "x"]), 0)
        self.assertEqual(HP.main(["--stage", "hunt"]), 0)
        with self.assertRaises(ValueError): HP.body_from(["--run", "abc", "--stage", "hunt", "--message", "x", "--claims", "-1"])

if __name__ == "__main__": unittest.main()
