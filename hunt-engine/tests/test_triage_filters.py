"""triage_filters.py: every filter is mechanical and is checked here on a synthetic forge fixture, one item per
failure mode plus one clean claim (tests/data/triage_filters). Needs forge; skipped without it."""
import json, os, shutil, subprocess, sys, tempfile, unittest, pathlib
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import triage_filters as TF

FORGE = os.environ.get("FORGE", "/root/.foundry/bin/forge")


@unittest.skipUnless(os.path.exists(FORGE), "forge not installed")
class TriageFilters(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = pathlib.Path(tempfile.mkdtemp())
        shutil.copytree(HERE / "data" / "triage_filters", cls.tmp / "fx")
        cls.fx = cls.tmp / "fx"

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    def run_case(self, **over):
        case = json.loads((self.fx / "case.json").read_text())
        case["workspace"] = str(self.fx / "ws")
        case.update(over)
        cp = self.fx / "case.run.json"
        cp.write_text(json.dumps(case))
        out = self.fx / "verdicts.json"
        TF.main(["--case", str(cp), "--items", str(self.fx / "items.json"), "--claims", str(self.fx / "claims.json"), "--out", str(out)])
        return {v["item_id"]: v for v in json.loads(out.read_text())}

    def test_every_failure_mode_gets_its_status(self):
        got = self.run_case()
        items = json.loads((self.fx / "items.json").read_text())
        wrong = {i["item_id"]: (i["expect"], got[i["item_id"]]["status"], got[i["item_id"]].get("reason"))
                 for i in items if got[i["item_id"]]["status"] != i["expect"]}
        self.assertEqual(wrong, {})

    def test_routine_admin_step_is_excluded_when_admins_are_trusted(self):
        got = self.run_case(routine=["Vault.setFee"])
        self.assertEqual(got["priv"]["status"], "EXCLUDED")
        self.assertTrue(got["priv"]["flags"]["F2"]["privileged_routine_and_admin_trusted"])

    def test_routine_admin_step_passes_without_trust_text(self):
        got = self.run_case(routine=["Vault.setFee"], trust_text="", exclusion_text="")
        self.assertEqual(got["priv"]["status"], "CLAIM")


class TraceParser(unittest.TestCase):
    def test_prank_scoping(self):
        trace = ("    ├─ [0] VM::prank(alice: [0x1])\n    │   └─ ← [Return]\n    ├─ [10] Vault::deposit{value: 1000000000000000000}()\n"
                 "    ├─ [10] Vault::setFee(1)\n    ├─ [0] VM::startPrank(attacker: [0x2])\n    ├─ [10] Vault::withdrawAll()\n"
                 "    │   ├─ [0] attacker::receive()\n    ├─ [0] VM::stopPrank()\n    └─ [10] Vault::skim(1)\n")
        c = [(x["actor"], x["fn"]) for x in TF.top_calls(trace)]
        self.assertEqual(c, [("alice", "deposit"), ("TEST", "setFee"), ("attacker", "withdrawAll"), ("TEST", "skim")])


if __name__ == "__main__":
    unittest.main()
