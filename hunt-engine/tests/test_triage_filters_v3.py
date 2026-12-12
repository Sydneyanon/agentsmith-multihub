"""triage_filters.py: every filter is mechanical and is checked here on a synthetic forge fixture, one item per
failure mode plus one clean claim (tests/data/triage_filters). Needs forge; skipped without it."""
import json, os, shutil, subprocess, sys, tempfile, unittest, pathlib
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import triage_filters_v3 as TF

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

    def run_case(self, items="items.json", **over):
        case = json.loads((self.fx / "case.json").read_text())
        case["workspace"] = str(self.fx / "ws")
        case.update(over)
        cp = self.fx / "case.run.json"
        cp.write_text(json.dumps(case))
        out = self.fx / "verdicts.json"
        TF.main(["--case", str(cp), "--items", str(self.fx / items), "--claims", str(self.fx / "claims.json"), "--out", str(out)])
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


    # Pre-pilot gaps (PILOT-PREP.md): in-scope code behind a proxy, and a frozen deployment that makes owner calls.
    PX = dict(items="items_px.json", in_scope_contracts=["Vault", "VaultImpl"])
    REF = {"test_file": "test/triage/ProxyDeploy.t.sol", "test_name": "test_px_deploy_ref"}

    def test_proxy_and_frozen_deployment(self):
        got = self.run_case(deploy_ref=self.REF, **self.PX)
        items = json.loads((self.fx / "items_px.json").read_text())
        self.assertEqual({i["item_id"]: got[i["item_id"]]["status"] for i in items}, {i["item_id"]: i["expect"] for i in items})
        self.assertEqual(got["px-clean"]["flags"]["deploy_calls_dropped"], {"test": 1, "defaults": 1})

    def test_frozen_deployment_counts_without_deploy_ref(self):
        got = self.run_case(**self.PX)
        items = json.loads((self.fx / "items_px.json").read_text())
        self.assertEqual({i["item_id"]: got[i["item_id"]]["status"] for i in items},
                         {i["item_id"]: i["expect_without_deploy_ref"] for i in items})

    def test_deploy_ref_leaves_original_fixture_unchanged(self):
        got = self.run_case(deploy_ref={"test_file": "test/triage/ProxyDeploy.t.sol", "test_name": "test_px_deploy_ref"})
        items = json.loads((self.fx / "items.json").read_text())
        self.assertEqual({i["item_id"]: got[i["item_id"]]["status"] for i in items}, {i["item_id"]: i["expect"] for i in items})


    # Pilot-2 defects (pilot2/RESULT.md), one test per fix, plus the checks that must still bite.
    def run_items(self, items, claims=(), **over):
        case = json.loads((self.fx / "case.json").read_text()); case["workspace"] = str(self.fx / "ws"); case.update(over)
        (self.fx / "c3.json").write_text(json.dumps(case)); (self.fx / "i3.json").write_text(json.dumps(items))
        (self.fx / "k3.json").write_text(json.dumps(list(claims)))
        out = self.fx / "v3.json"
        TF.main(["--case", str(self.fx / "c3.json"), "--items", str(self.fx / "i3.json"), "--claims", str(self.fx / "k3.json"), "--out", str(out)])
        return {v["item_id"]: v for v in json.loads(out.read_text())}

    def v3(self, k, **chg):
        it = dict(json.loads((self.fx / "items_v3.json").read_text())[k]); it.update(chg); return it

    def test_fix2_views_and_plain_eth_by_test_contract_are_not_privileged(self):
        got = self.run_items([self.v3("fund")])["v3-fund"]
        self.assertEqual(got["status"], "CLAIM", got.get("reason"))
        self.assertEqual(sorted(got["flags"]["F3_exempt"]), ["TEST->Vault.fee", "TEST->Vault.receive"])

    def test_fix2_test_contract_state_change_is_still_privileged(self):
        got = self.run_items([self.v3("selfdeposit")])["v3-selfdeposit"]
        self.assertEqual((got["status"], got["reason"]), ("PRIVILEGED", "TEST->Vault.deposit"))

    def test_fix2_owner_only_call_is_still_privileged(self):
        self.assertEqual(self.run_case()["priv"]["status"], "PRIVILEGED")

    def test_fix3_defaults_through_a_helper_count(self):
        got = self.run_items([self.v3("fund")])["v3-fund"]
        self.assertTrue(got["flags"]["F5"]["calls_deployDefaults"])

    def test_fix3_defaults_test_without_the_deployment_is_still_config_only(self):
        self.assertEqual(self.run_case()["nodefaults"]["status"], "CONFIG_ONLY")
        got = self.run_items([self.v3("fund", defaults_test_name="test_fund_drain")])["v3-fund"]
        self.assertEqual(got["status"], "CONFIG_ONLY")

    def test_fix4_duplicate_by_root_cause_location_merges_even_with_other_functions(self):
        claim = {"id": "C-01", "contract": "Vault", "functions": ["deposit"], "root_cause": "withdrawAll never zeroes bal (Vault.sol:20)"}
        got = self.run_items([self.v3("fund")], [claim])["v3-fund"]
        self.assertEqual((got["status"], got["reason"]), ("MERGED", "into C-01 (line)"))

    def test_fix4_distinct_bug_in_same_functions_is_not_merged(self):
        claim = {"id": "C-02", "contract": "Vault", "functions": ["withdrawAll", "withdraw"], "faulty_line": "src/Vault.sol:11"}
        self.assertEqual(self.run_items([self.v3("fund")], [claim])["v3-fund"]["status"], "CLAIM")

    def test_fix4_claim_without_location_is_reported(self):
        claim = {"id": "C-03", "contract": "Vault", "functions": ["withdrawAll"], "title": "no location given"}
        self.assertIsNone(TF.claim_key(claim))
        self.assertEqual(TF.claim_key({"root_cause": "see Syndicate.sol:337-339"}), ("Syndicate.sol", 337))
        self.assertEqual(TF.claim_key({"contract": "contracts/syndicate/Syndicate.sol", "root_cause": "x (line 337-339) y"}), ("Syndicate.sol", 337))
        self.assertEqual(TF.claim_key({"contract": "GiantMevAndFeesPool", "root_cause": "beforeTokenTransfer (lines 160-166)"}), ("GiantMevAndFeesPool.sol", 160))
        self.assertIsNone(TF.claim_key({"root_cause": "lines 10-12"}))
        self.assertEqual(self.run_items([self.v3("fund")], [claim])["v3-fund"]["status"], "CLAIM")


class TaskRender(unittest.TestCase):
    def test_fix1_task_lists_routine_operations_and_scope(self):
        t = TF.render_task("root {ROOT}; scope {SCOPE}; routine {ROUTINE}",
                           {"in_scope_contracts": ["Syndicate", "LiquidStakingManager"], "routine": ["Syndicate.deRegisterKnots"]}, "/r")
        self.assertEqual(t, "root /r; scope Syndicate, LiquidStakingManager; routine Syndicate.deRegisterKnots")
        self.assertIn("none (every privileged call disqualifies", TF.render_task("{ROUTINE}", {}, "/r"))

    def test_fix1_frozen_task_template_uses_the_placeholders(self):
        t = (HERE.parent / "rule-proposals" / "PROPOSAL-20261212-triage-filters" / "TASK-v3.txt").read_text()
        for ph in ("{ROOT}", "{SCOPE}", "{ROUTINE}"):
            self.assertIn(ph, t)
        self.assertNotIn("scope.txt", t)


class TraceParser(unittest.TestCase):
    def test_static_and_plain_eth_marks(self):
        trace = ("    ├─ [10] Vault::fee() [staticcall]\n    ├─ [10] Vault::receive{value: 1}()\n"
                 "    ├─ [10] Vault::fallback{value: 1}()\n    ├─ [10] Vault::fallback(0x1234)\n    └─ [10] Vault::deposit{value: 1}()\n")
        c = [(x["fn"], bool(TF.exempt(x))) for x in TF.top_calls(trace)]
        self.assertEqual(c, [("fee", True), ("receive", True), ("fallback", True), ("fallback", False), ("deposit", False)])

    def test_proxy_call_resolves_to_implementation_function(self):
        trace = ("    ├─ [0] VM::prank(attacker: [0x2])\n    ├─ [99] Well::fallback(1, 2)\n"
                 "    │   ├─ [90] WellImpl::addLiquidity(1, 2) [delegatecall]\n    │   │   └─ ← [Return] 1\n"
                 "    ├─ [99] Well::fallback(3)\n    │   ├─ [5] Token::transfer(3)\n"
                 "    └─ [99] Well::a9059cbb(0000)\n    │   ├─ [90] WellImpl::swapFrom(4) [delegatecall]\n")
        c = TF.top_calls(trace)
        self.assertEqual([(x["actor"], x["target"], x["fn"], x.get("impl")) for x in c],
                         [("attacker", "Well", "addLiquidity", "WellImpl"), ("TEST", "Well", "fallback", None),
                          ("TEST", "Well", "swapFrom", "WellImpl")])

    def test_strip_deploy_needs_exact_prefix(self):
        ref = [{"target": "F", "fn": "create", "actor": "TEST"}]
        calls = [{"target": "V", "fn": "init", "actor": "TEST"}] + ref
        self.assertEqual(TF.strip_deploy(calls, ref), (calls, 0))
        self.assertEqual(TF.strip_deploy(ref + calls, ref), (calls, 1))
        self.assertEqual(TF.strip_deploy(calls, None), (calls, 0))


    def test_prank_scoping(self):
        trace = ("    ├─ [0] VM::prank(alice: [0x1])\n    │   └─ ← [Return]\n    ├─ [10] Vault::deposit{value: 1000000000000000000}()\n"
                 "    ├─ [10] Vault::setFee(1)\n    ├─ [0] VM::startPrank(attacker: [0x2])\n    ├─ [10] Vault::withdrawAll()\n"
                 "    │   ├─ [0] attacker::receive()\n    ├─ [0] VM::stopPrank()\n    └─ [10] Vault::skim(1)\n")
        c = [(x["actor"], x["fn"]) for x in TF.top_calls(trace)]
        self.assertEqual(c, [("alice", "deposit"), ("TEST", "setFee"), ("attacker", "withdrawAll"), ("TEST", "skim")])


if __name__ == "__main__":
    unittest.main()
