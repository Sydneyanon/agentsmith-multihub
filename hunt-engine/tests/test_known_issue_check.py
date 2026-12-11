import json, sys, tempfile, unittest
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import known_issue_check as K


class Check(unittest.TestCase):
    def test_finds_drops_and_sound_notes_skips_kept_and_read_lists(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d)
            (p / "dropped-a.json").write_text(json.dumps([{"id": "A-D01", "reason": "known-issue: README says so"},
                                                          {"id": "A-D02", "reason": "did-not-replay"}]))
            (p / "claims-a.json").write_text(json.dumps([{"id": "A-01"}]))
            (p / "notes-a.md").write_text("- sound: left alone as publicly disclosed\n- A-01: known issue nearby but root cause differs\n"
                                          "- sound: I did not look up any report. Known-issue sources read: README\n- sound: math is fine\n")
            hits = K.scan(d)
            self.assertEqual([(h["kind"], h["id"]) for h in hits], [("KI-DROP", "A-D01"), ("KI-NOTE", "notes-a.md:1")])
            self.assertEqual(K.main([d]), 1)
            self.assertEqual(len(json.loads((p / "known-issue-reopen.json").read_text())["items"]), 2)

    def test_gte_h03_chain_is_caught(self):
        run = HE / "practice/sealed/12-2025-07-gte-clob"
        if not run.exists(): self.skipTest("sealed GTE run not present")
        ids = {h["id"] for f in ("hunt", "hunt-arm-K", "hunt-arm-X") for h in K.scan(str(run / f))}
        self.assertIn("K-D02", ids); self.assertIn("X-D04", ids); self.assertIn("notes-b.md:23", ids)


if __name__ == "__main__": unittest.main()
