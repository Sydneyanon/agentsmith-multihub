import json, sys, tempfile, unittest
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import seal_practice as SP


class SealPractice(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        self.he = self.d / "hunt-engine"; (self.he / "practice/sealed/12-old").mkdir(parents=True)
        (self.he / "rule-proposals/RC-x").mkdir(parents=True); (self.he / "rule-proposals/RC-x/PROPOSAL.json").write_text("{}")
        self.run = self.d / "run"; (self.run / "hunt").mkdir(parents=True)
        (self.run / "hunt/claims-a.json").write_text("[]")
        (self.run / "hunt/lists.json").write_text(json.dumps({"CERTAIN": [{"id": "A-01"}], "PROBABLE": ["A-02"], "LEADS": []}))
        (self.run / "run.json").write_text("{}")
        (self.run / "hunt-arm-K").mkdir(); (self.run / "hunt-arm-K/lists.json").write_text(json.dumps({"lists": {"CERTAIN": [], "PROBABLE": ["K-1"], "LEADS": []}}))
        (self.run / "workspace").mkdir(); (self.run / "workspace/big.sol").write_text("contract C {}")

    def args(self, *extra):
        return ["--contest", "code4rena-2099-01-x", "--version", "t", "--lists", str(self.run / "hunt/lists.json"),
                "--info", f"RC-x={self.run / 'hunt-arm-K/lists.json'}", "--names", "2099-01-x"] + list(extra)

    def test_refuses_without_replay_logs(self):
        code, msg = SP.seal(self.run, self.args(), he=self.he)
        self.assertEqual(code, 1); self.assertIn("replay", msg)
        self.assertFalse((self.he / "practice/sealed/13-code4rena-2099-01-x").exists())

    def test_seals_with_lists_fingerprints_and_hashes(self):
        (self.run / "hunt/replay-1.log").write_text("[PASS] test_A01() (gas: 1)")
        code, msg = SP.seal(self.run, self.args("--note", "k=v"), he=self.he)
        self.assertEqual(code, 0, msg)
        out = self.he / "practice/sealed/13-code4rena-2099-01-x"
        s = json.loads((out / "SEAL.json").read_text())
        self.assertEqual(s["lists"]["CERTAIN"], ["A-01"])
        self.assertEqual(s["candidate_info"][0]["lists"]["PROBABLE"], ["K-1"])
        self.assertEqual(len(s["candidate_info"][0]["fingerprint"]), 64)
        self.assertIn("hunt/replay-1.log", s["files"]); self.assertIn("hunt-arm-K/lists.json", s["files"])
        self.assertFalse((out / "workspace").exists())                 # the contest's code is not copied
        self.assertEqual(s["notes"], {"k": "v"})

    def test_answer_address_blocks_unless_accepted(self):
        (self.run / "hunt/replay-1.log").write_text("ok")
        (self.run / "hunt/notes-a.md").write_text("see https://code4rena.com/reports/2099-01-x")
        self.assertEqual(SP.seal(self.run, self.args(), he=self.he)[0], 1)
        code, _ = SP.seal(self.run, self.args("--accept", "link pasted by the README copy, never opened"), he=self.he)
        self.assertEqual(code, 0)


if __name__ == "__main__":
    unittest.main()
