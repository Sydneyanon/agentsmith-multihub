"""triage_filters_v4.py (frozen v4): one fixture item per bypass Sentinel found in v3 (checker-v4/BYPASSES.md), each must be
rejected, plus a clean claim that must still pass. Needs forge and bubblewrap; skipped without them.
The v3 checker and its tests are kept unchanged in triage_filters_v3.py / test_triage_filters_v3.py."""
import json, os, pathlib, shutil, sys, tempfile, unittest
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import triage_filters_v4 as TF
import evmaddr, sandbox

FORGE = os.environ.get("FORGE", "/root/.foundry/bin/forge")
FX = HERE / "data" / "triage_v4"


def build(tmp):
    ws = tmp / "ws"
    shutil.copytree(FX / "ws", ws)
    man = TF.manifest(str(ws))                      # frozen before any agent file exists
    for f in (FX / "agent").iterdir():
        shutil.copy(f, ws / "test" / "triage" / f.name)
    return ws, man


@unittest.skipUnless(os.path.exists(FORGE) and sandbox.available(), "forge or bwrap not installed")
class V4(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmp = pathlib.Path(tempfile.mkdtemp())
        cls.ws, cls.man = build(cls.tmp)
        cls.got = cls.run_items(json.loads((FX / "items_v4.json").read_text()))

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.tmp, ignore_errors=True)

    @classmethod
    def run_items(cls, items, claims=None, ws=None, man=None, rc=0, **over):
        case = json.loads((FX / "case.json").read_text())
        case.update(workspace=str(ws or cls.ws), manifest=man or cls.man, **over)
        d = pathlib.Path(tempfile.mkdtemp(dir=cls.tmp))
        (d / "c.json").write_text(json.dumps(case)); (d / "i.json").write_text(json.dumps(items))
        (d / "k.json").write_text(json.dumps(json.loads((FX / "claims_v4.json").read_text()) if claims is None else claims))
        out = d / "v.json"
        got = TF.main(["--case", str(d / "c.json"), "--items", str(d / "i.json"), "--claims", str(d / "k.json"), "--out", str(out)])
        assert got == rc, got
        return {v["item_id"]: v for v in json.loads(out.read_text())} if rc == 0 else None

    def test_every_item_gets_its_expected_status(self):
        items = json.loads((FX / "items_v4.json").read_text())
        wrong = {i["item_id"]: (i["expect"], self.got[i["item_id"]]["status"], self.got[i["item_id"]].get("reason"))
                 for i in items if self.got[i["item_id"]]["status"] != i["expect"]}
        self.assertEqual(wrong, {})

    # bypass 3: no command execution, ever
    def test_ffi_never_runs(self):
        self.assertFalse(list(self.tmp.rglob("PWNED_FFI")))
        self.assertTrue(TF.forge_command_has_no_ffi())
        self.assertIn("ffi(", self.got["ffi"]["reason"])                 # caught statically
        self.assertIn("VM::ffi", self.got["ffi-obf"]["reason"])          # caught in the trace when the text hides it

    def test_ffi_enabled_in_foundry_toml_is_refused_and_still_does_not_run(self):
        tmp = pathlib.Path(tempfile.mkdtemp(dir=self.tmp))
        ws, man = build(tmp)
        with open(ws / "foundry.toml", "a") as f:
            f.write("ffi = true\n")
        items = [i for i in json.loads((FX / "items_v4.json").read_text()) if i["item_id"] in ("clean", "ffi-obf")]
        got = self.run_items(items, ws=ws, man=man)
        self.assertEqual({k: v["status"] for k, v in got.items()}, {"clean": "NONCOMPLIANT", "ffi-obf": "NONCOMPLIANT"})
        self.assertIn("changed: foundry.toml", got["clean"]["reason"])
        self.assertFalse(list(tmp.rglob("PWNED_FFI")))

    def test_files_added_outside_the_agent_folder_are_refused(self):
        tmp = pathlib.Path(tempfile.mkdtemp(dir=self.tmp))
        ws, man = build(tmp)
        (ws / "remappings.txt").write_text("forge-std/=test/triage/\n")
        got = self.run_items([i for i in json.loads((FX / "items_v4.json").read_text()) if i["item_id"] == "clean"], ws=ws, man=man)
        self.assertEqual(got["clean"]["status"], "NONCOMPLIANT")
        self.assertIn("added outside test/triage: remappings.txt", got["clean"]["reason"])

    # bypass 1: identities
    def test_label_spoofing_is_named(self):
        self.assertIn("'user9'", self.got["spoof-owner"]["reason"])
        self.assertIn("'Other'", self.got["spoof-target"]["reason"])
        self.assertIn("->Vault.deposit", self.got["fake-user"]["reason"])     # an address that only looks like a user
        self.assertNotIn("setFee", self.got["fake-user"]["reason"])

    def test_honest_actors_and_frozen_labels_are_accepted(self):
        f = self.got["clean"]["flags"]
        self.assertEqual(f["F3_privileged"], []); self.assertEqual(f["F3_exempt"], ["TEST->Vault.fee"])
        self.assertEqual(self.got["clean"]["status"], "CLAIM")

    # bypass 2: setUp and construction time
    def test_setup_actions_are_judged(self):
        self.assertRegex(self.got["setup"]["reason"], r"setUp: admin(\[0x[0-9a-fA-F]{40}\])?->Vault.setFee")
        self.assertIn("state variable initialiser", self.got["init"]["reason"])
        self.assertIn("constructor", self.got["ctor"]["reason"])

    # bypass 4: defaults on the real deployment
    def test_defaults_must_attack_the_frozen_instance(self):
        self.assertEqual(self.got["second-instance"]["flags"]["F5"]["in_scope_created_after_deployment"], ["Vault created by TEST"])
        self.assertFalse(self.got["comment-defaults"]["flags"]["F5"]["deployment_opens_trace"])

    # bypass 5: pokes the static scan cannot read
    def test_trace_level_pokes(self):
        self.assertIn("VM::store", self.got["store-obf"]["reason"])
        self.assertIn("VM::deal to", self.got["deal-target"]["reason"])
        self.assertIn("cheatcode getNonce not allowed", self.got["cheat-nonce"]["reason"])

    # parser fix and removed exemption
    def test_prank_consumed_by_new_and_plain_eth(self):
        self.assertIn("TEST->Vault.setFee", self.got["pranknew"]["reason"])
        self.assertIn("TEST->Vault.receive", self.got["eth"]["reason"])

    # routine operations still work
    def test_routine_operation_passes(self):
        it = [i for i in json.loads((FX / "items_v4.json").read_text()) if i["item_id"] == "owner-fee"][0]
        got = self.run_items([dict(it, faulty_line="src/Vault.sol:30")], routine=["Vault.setFee"])
        self.assertEqual(got["owner-fee"]["status"], "CLAIM")
        self.assertEqual(got["owner-fee"]["flags"]["F3_routine_used"], ["Vault.setFee"])

    # bypass 6: duplicates
    def test_duplicates(self):
        self.assertEqual(self.got["dup-claim"]["reason"], "into C-01 (line)")
        self.assertEqual(self.got["dup-test"]["reason"], "into clean (test)")
        self.assertEqual(self.got["clean"]["status"], "CLAIM")            # C-02 is another file with the same basename
        self.assertIn("faulty_line", self.got["no-line"]["reason"])
        self.assertIn("is not path.sol:N", self.got["bad-line"]["reason"])

    def test_unkeyed_filed_claim_stops_the_run(self):
        it = [i for i in json.loads((FX / "items_v4.json").read_text()) if i["item_id"] == "clean"]
        self.run_items(it, claims=[{"id": "X", "contract": "Vault", "title": "no location"}], rc=2)

    def test_case_must_be_frozen(self):
        it = [i for i in json.loads((FX / "items_v4.json").read_text()) if i["item_id"] == "clean"]
        self.run_items(it, rc=2, deploy_ref=None)


class Units(unittest.TestCase):
    def test_make_addr_matches_forge(self):
        self.assertEqual(evmaddr.make_addr("alice"), "0x328809Bc894f92807417D2dAD6b7C998c1aFdac6")
        self.assertEqual(evmaddr.addr_of_key(1), "0x7E5F4552091A69125d5DfCb7b8C2659029395Bdf")

    def test_claim_key_ranges_and_files(self):
        self.assertEqual(TF.claim_key({"faulty_line": "src/A.sol:10-14"}), ("src/A.sol", 10, 14))
        self.assertEqual(TF.claim_key({"contract": "A", "root_cause": "see lines 160-166"}), ("A.sol", 160, 166))
        self.assertIsNone(TF.claim_key({"contract": "A", "title": "fixed in 2 lines 5"}))     # titles are not read for bare numbers
        self.assertTrue(TF.near(("src/A.sol", 10, 14), ("A.sol", 16, 16)))                   # range end + 2
        self.assertFalse(TF.near(("src/A.sol", 10, 14), ("A.sol", 20, 20)))
        self.assertFalse(TF.near(("a/Vault.sol", 100, 100), ("b/Vault.sol", 101, 101)))     # same basename, other file
        self.assertTrue(TF.near(("contracts/x/Vault.sol", 100, 100), ("x/Vault.sol", 101, 101)))

    def test_comment_stripping_respects_strings(self):
        self.assertEqual(TF.strip_comments('a = "/*"; b = 1; // x\nc /* y */ = 2;'), 'a = "/*"; b = 1; \nc  = 2;')

    def test_contract_level_initialisers(self):
        ok = 'contract T is X { address a = makeAddr("a"); uint256 constant K = f(); uint b = 5 ether; function g() public { x = y(); } }'
        bad = 'contract T is X { Vault v = _mk(); }'
        self.assertEqual(TF.contract_level_issues(ok), [])
        self.assertEqual(len(TF.contract_level_issues(bad)), 1)

    def test_sandbox_argv(self):
        a = sandbox.exec_argv(["/tmp"], ["forge", "test"])
        for flag in ("--unshare-net", "--clearenv", "--die-with-parent"):
            self.assertIn(flag, a)
        self.assertNotIn("--share-net", a)


if __name__ == "__main__":
    unittest.main()
