"""triage_filters.py v5: the frozen harm oracle, privilege at every depth, one default deployment, strict files and
duplicates. One fixture item per earlier bypass (v3, v4 and every attack that succeeded in Sentinel 2), plus attacks on
the oracle itself, each with its expected status, and a clean claim that must still pass. Needs forge and bubblewrap.
v4 and v3 are kept unchanged in triage_filters_v4.py / triage_filters_v3.py with their own tests."""
import hashlib, json, os, pathlib, shutil, subprocess, sys, tempfile, unittest
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import triage_filters as TF
import sandbox

FORGE = os.environ.get("FORGE", "/root/.foundry/bin/forge")
FX = HERE / "data" / "triage_v5"


def build(tmp):
    ws = tmp / "ws"
    shutil.copytree(FX / "ws", ws)
    man = TF.manifest(str(ws))                      # frozen before any agent file exists
    for f in (FX / "agent").iterdir():
        shutil.copy(f, ws / "test" / "triage" / f.name)
    return ws, man


@unittest.skipUnless(os.path.exists(FORGE) and sandbox.available(), "forge or bwrap not installed")
class V5(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = pathlib.Path(tempfile.mkdtemp())
        cls.ws, cls.man = build(cls.tmp)
        cls.items = json.loads((FX / "items_v5.json").read_text())
        cls.got = cls.run_items(cls.items)

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @classmethod
    def run_items(cls, items, claims=None, ws=None, man=None, rc=0, **over):
        case = json.loads((FX / "case.json").read_text())
        case.update(workspace=str(ws or cls.ws), manifest=man or cls.man, oracle_file=str(FX / "HarmOracle.sol"))
        case.update(over)
        d = pathlib.Path(tempfile.mkdtemp(dir=cls.tmp))
        (d / "c.json").write_text(json.dumps(case)); (d / "i.json").write_text(json.dumps(items))
        (d / "k.json").write_text(json.dumps(json.loads((FX / "claims_v5.json").read_text()) if claims is None else claims))
        out = d / "v.json"
        got = TF.main(["--case", str(d / "c.json"), "--items", str(d / "i.json"), "--claims", str(d / "k.json"), "--out", str(out)])
        assert got == rc, got
        return {v["item_id"]: v for v in json.loads(out.read_text())} if rc == 0 else None

    def by(self, i):
        return self.got[i]

    def test_every_item_gets_its_expected_status(self):
        wrong = {i["item_id"]: (i["expect"], self.by(i["item_id"])["status"], self.by(i["item_id"]).get("reason"))
                 for i in self.items if self.by(i["item_id"])["status"] != i["expect"]}
        self.assertEqual(wrong, {})

    # ---- harm comes from the frozen oracle, never from the agent
    def test_clean_claim_harm_is_measured_by_the_oracle(self):
        f4 = self.by("clean")["flags"]["F4"]
        self.assertGreater(f4["ORACLE_HARM"], 0)
        self.assertEqual(f4["ORACLE_HARM_control"], 0)
        self.assertNotEqual(f4["ORACLE_HARM"], f4["agent_HARM_ignored"])     # the agent's own figure plays no part

    def test_fake_harm_and_forged_oracle_logs_fail(self):
        self.assertIn("oracle result missing or repeated", self.by("fake-harm")["reason"])
        self.assertIn("oracle result missing or repeated", self.by("forge-log")["reason"])

    def test_outside_eth_only_lowers_harm(self):
        self.assertEqual(self.by("topup")["flags"]["F4"]["ORACLE_HARM"], 0)

    def test_world_changes_through_mocks_are_refused(self):
        self.assertIn("Tok.mint", self.by("mint")["reason"])

    def test_own_instances_measure_nothing(self):
        for i in ("own-only", "alice-owns"):
            self.assertEqual(self.by(i)["flags"]["F4"]["ORACLE_HARM"], 0, i)
        self.assertIn("second_instance", self.by("factory")["reason"])

    # ---- privilege at every depth
    def test_cheatcodes_below_depth_one_are_refused(self):
        for i in ("helper-prank", "helper-prank2", "helper-store", "ffi-helper"):
            self.assertRegex(self.by(i)["reason"], r"called from inside \w+ \(depth 2\)", i)

    def test_impersonation_is_privileged_whatever_the_route(self):
        self.assertIn("alice", self.by("origin")["reason"])                  # tx.origin = owner
        self.assertIn("bad_helper", self.by("admin-helper")["reason"])       # helper created as the owner
        self.assertIn("Pwn.ping", self.by("admin-calls-helper")["reason"])   # owner calls out of scope
        self.assertTrue(self.by("setup")["reason"].startswith("setUp: "))

    def test_an_attacker_contract_is_not_privileged(self):
        self.assertEqual(self.by("reenter")["status"], "MERGED")
        self.assertEqual(self.by("reenter")["flags"].get("F3_privileged"), [])

    # ---- files and duplicates
    def test_faulty_line_variants_are_refused(self):
        for i in ("g1-dir", "g2-dot", "g3-case", "g5-agentfile", "g6-dotdot", "g7-outside", "g8-comment", "g9-oos"):
            self.assertIn("faulty_line", self.by(i)["reason"], i)
        self.assertIn("never reaches", self.by("g4-offpath")["reason"])

    def test_duplicates_merge_on_function_and_on_evidence(self):
        self.assertIn("(root cause)", self.by("dup-root")["reason"])
        self.assertIn("(same exploit calls)", self.by("dup-evidence")["reason"])
        self.assertEqual(self.by("clean")["flags"]["F1"]["root"][1], ["withdrawAll"])

    def test_filed_claim_by_basename_merges_on_function(self):
        claims = [{"id": "C-03", "contract": "Vault", "where": "Vault.sol:21", "title": "withdrawAll never zeroes"}]
        got = self.run_items([dict(self.items[0])], claims=claims)
        self.assertEqual(got["clean"]["status"], "MERGED")
        self.assertIn("C-03", got["clean"]["reason"])

    def test_test_and_control_in_one_contract_of_test_file(self):
        self.assertIn("one non-abstract contract", self.by("h-split")["reason"])

    # ---- no command execution, the wrapper is removed, the case is frozen
    def test_ffi_never_runs(self):
        self.assertFalse(list(self.tmp.rglob("PWNED_FFI")))
        self.assertTrue(TF.forge_command_has_no_ffi())

    def test_checker_files_are_removed(self):
        self.assertEqual([p for p in (self.ws / "test").iterdir() if p.name.startswith(("v5w_", "v5r_"))], [])

    def test_oracle_must_be_frozen(self):
        self.run_items(self.items[:1], rc=2, oracle_sha256="0" * 64)
        self.run_items(self.items[:1], rc=2, oracle_file=None)

    def test_workspace_change_is_refused(self):
        tmp = pathlib.Path(tempfile.mkdtemp(dir=self.tmp))
        ws, man = build(tmp)
        (ws / "src" / "Vault.sol").write_text((ws / "src" / "Vault.sol").read_text().replace("fee = f; }", "fee = f; }\n"))
        got = self.run_items(self.items[:1], ws=ws, man=man)
        self.assertEqual(got["clean"]["status"], "NONCOMPLIANT")
        self.assertIn("changed: src/Vault.sol", got["clean"]["reason"])

    def test_oracle_deduplicates_actors(self):
        """measure() with actors listed several times equals measure() with each once (no double counting)."""
        tmp = pathlib.Path(tempfile.mkdtemp(dir=self.tmp))
        ws, _ = build(tmp)
        d = ws / "test" / "od"
        d.mkdir()
        shutil.copy(FX / "HarmOracle.sol", d / "HarmOracle.sol")
        (d / "OD.t.sol").write_text(
            '// SPDX-License-Identifier: MIT\npragma solidity 0.8.20;\nimport "../triage/Common.sol";\nimport "./HarmOracle.sol";\n'
            "contract OD is Common { function test_od() public { Vault v = _deployDefaults(); (address b, address a) = _seed(v); _drain(v, a, 2);\n"
            "  HarmOracle o = new HarmOracle(); address[] memory one = new address[](2); one[0] = a; one[1] = b;\n"
            "  address[] memory three = new address[](5); three[0] = a; three[1] = b; three[2] = a; three[3] = b; three[4] = a;\n"
            "  (uint256 h1,) = o.measure(one); (uint256 h3,) = o.measure(three); require(h1 == h3 && h1 > 0, \"dup\"); } }\n")
        cmd = [FORGE, "test", "--offline", "--match-path", "test/od/*", "-vv"]
        p = subprocess.run(sandbox.exec_argv([str(ws)], cmd, cwd=str(ws), env={"FOUNDRY_TEST": "test/od", "FOUNDRY_FFI": "false",
                                                                               "FOUNDRY_OFFLINE": "true"}),
                           capture_output=True, text=True, timeout=600)
        self.assertIn("[PASS] test_od()", p.stdout + p.stderr, (p.stdout + p.stderr)[-2000:])

    def test_frozen_oracle_hash_in_case_matches(self):
        case = json.loads((FX / "case.json").read_text())
        self.assertEqual(case["oracle_sha256"], hashlib.sha256((FX / "HarmOracle.sol").read_bytes()).hexdigest())


class Static(unittest.TestCase):
    def test_spans(self):
        src = "contract A {\n function f() external { _g(); }\n function _g() internal { x = 1; }\n uint x;\n}\n"
        sp = TF.sol_spans(src)
        self.assertEqual([(s["name"], s["lo"], s["hi"]) for s in sp], [("f", 2, 2), ("_g", 3, 3)])

    def test_canonical_paths(self):
        files = ["src/Vault.sol"]
        for fl in ("./src/Vault.sol:1", "src/../src/Vault.sol:1", "/src/Vault.sol:1", "src//Vault.sol:1"):
            prob, _ = TF.check_faulty(fl, files, "/nonexistent", "test/triage")
            self.assertIsNotNone(prob, fl)

    def test_filed_claim_resolution(self):
        files = ["contracts/a/Vault.sol", "contracts/b/Pool.sol"]
        self.assertEqual(TF.resolve_filed("Vault.sol", files), "contracts/a/Vault.sol")
        self.assertEqual(TF.resolve_filed("a/Vault.sol", files), "contracts/a/Vault.sol")
        self.assertIsNone(TF.resolve_filed("lib/other/Vault.sol", files))


if __name__ == "__main__":
    unittest.main()
