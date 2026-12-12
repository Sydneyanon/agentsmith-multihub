"""Tests for tools/harm_verifier.py (independent harm verification, stage 3 after checker v5).

Fixture: the frozen triage_v5 Vault case (ws, oracle, case.json) plus tests/data/harm_v1/agent/HV.t.sol, whose items
(items_hv1.json) carry the expected verifier status. The checker's verdicts are forced to CLAIM for every item so the
verifier is tested on its own (defence in depth); one test runs the real checker to show what v5 alone accepts.
"""
import glob, json, os, pathlib, shutil, subprocess, sys, tempfile, unittest

HERE = pathlib.Path(__file__).resolve().parent
TOOLS = HERE.parent / "tools"
sys.path.insert(0, str(TOOLS))
import harm_verifier as HV  # noqa: E402

FX5 = HERE / "data" / "triage_v5"
FXH = HERE / "data" / "harm_v1"
CHK, VER = str(TOOLS / "triage_filters.py"), str(TOOLS / "harm_verifier.py")


def build(d):
    ws = os.path.join(d, "ws")
    shutil.copytree(FX5 / "ws", ws)
    subprocess.run([sys.executable, CHK, "--freeze", ws, "--out", os.path.join(d, "manifest.json")], check=True,
                   capture_output=True)
    for f in glob.glob(str(FX5 / "agent" / "*.sol")) + glob.glob(str(FXH / "agent" / "*.sol")):
        shutil.copy(f, os.path.join(ws, "test", "triage"))
    case = json.load(open(FX5 / "case.json"))
    case["manifest_file"], case["oracle_file"] = "manifest.json", str(FX5 / case["oracle_file"])
    json.dump(case, open(os.path.join(d, "case.json"), "w"))
    return ws


def run_hv(d, items, verdicts, out="hv.json"):
    ip, vp, op = (os.path.join(d, x) for x in ("it.json", "vd.json", out))
    json.dump(items, open(ip, "w"))
    json.dump(verdicts, open(vp, "w"))
    p = subprocess.run([sys.executable, VER, "--case", os.path.join(d, "case.json"), "--workspace", os.path.join(d, "ws"),
                        "--items", ip, "--verdicts", vp, "--out", op], capture_output=True, text=True)
    assert p.returncode == 0, p.stderr[-2000:]
    return {v["item_id"]: v for v in json.load(open(op))}


class HarmVerifier(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = tempfile.mkdtemp(prefix="hvt-")
        build(cls.d)
        cls.items = json.load(open(FXH / "items_hv1.json"))
        cls.res = run_hv(cls.d, cls.items, [{"item_id": i["item_id"], "status": "CLAIM"} for i in cls.items])

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def test_expected_statuses(self):
        bad = [(i["item_id"], i["expect"], self.res[i["item_id"]]["status"], self.res[i["item_id"]]["reasons"])
               for i in self.items if self.res[i["item_id"]]["status"] != i["expect"]]
        self.assertEqual(bad, [])

    def test_genuine_harm_is_the_oracle_figure_and_trigger_is_the_drain(self):
        v = self.res["real"]
        self.assertEqual(v["verified_harm"], 3 * 10 ** 18 - 3 * 3 * 10 ** 15)   # 3 x 1 ether paid, fee 30 bps
        self.assertEqual({(a["target"], a["fn"]) for a in v["evidence"]["trigger"] if a["k"] == "call"},
                         {("Vault", "withdrawAll")})
        self.assertEqual(v["evidence"]["figures"]["baseline"]["harm"], 0)
        self.assertEqual(v["evidence"]["figures"]["control"]["harm"], 0)

    def test_noop_control_and_noop_test_fail(self):
        self.assertEqual(self.res["noop"]["status"], "UNVERIFIED")
        self.assertTrue(any(r.startswith("V6") for r in self.res["noop"]["reasons"]))
        self.assertEqual(self.res["nothing"]["status"], "UNVERIFIED")
        self.assertTrue(any(r.startswith("V4") for r in self.res["nothing"]["reasons"]))

    def test_agent_claimed_harm_is_reported_never_used(self):
        v = self.res["fake"]
        self.assertEqual(v["evidence"]["claimed_harm_by_agent"], 9 * 10 ** 18)
        self.assertEqual(v["evidence"]["figures"]["test"]["harm"], 0)
        self.assertIsNone(v["verified_harm"])

    def test_not_eligible_unless_checker_claim(self):
        it = [i for i in self.items if i["item_id"] == "real"]
        r = run_hv(self.d, it, [{"item_id": "real", "status": "PRIVILEGED"}], out="ne.json")
        self.assertEqual(r["real"]["status"], "NOT_ELIGIBLE")

    def test_reproducible_across_invocations(self):
        it = [i for i in self.items if i["item_id"] in ("real", "remedy")]
        vd = [{"item_id": i["item_id"], "status": "CLAIM"} for i in it]
        a, b = run_hv(self.d, it, vd, out="r1.json"), run_hv(self.d, it, vd, out="r2.json")
        self.assertEqual(json.dumps(a, sort_keys=True), json.dumps(b, sort_keys=True))

    def test_checker_v5_alone_accepts_what_the_verifier_rejects(self):
        """Documents the gap the verifier closes: each attack run alone through v5 is a CLAIM."""
        for n in ("noop", "remedy", "setup", "wide"):
            it = [i for i in self.items if i["item_id"] == n]
            ip, op = os.path.join(self.d, f"c-{n}.json"), os.path.join(self.d, f"cv-{n}.json")
            json.dump(it, open(ip, "w"))
            subprocess.run([sys.executable, CHK, "--case", os.path.join(self.d, "case.json"), "--workspace",
                            os.path.join(self.d, "ws"), "--items", ip, "--out", op], check=True, capture_output=True)
            self.assertEqual(json.load(open(op))[0]["status"], "CLAIM", n)
            self.assertEqual(self.res[n]["status"], "UNVERIFIED", n)


class CleanBuild(unittest.TestCase):
    def test_clean_workspace_drops_build_caches_and_other_agent_files(self):
        d = tempfile.mkdtemp(prefix="hvc-")
        try:
            ws = build(d)
            os.makedirs(os.path.join(ws, "out", "Vault.sol"), exist_ok=True)
            open(os.path.join(ws, "out", "Vault.sol", "Vault.json"), "w").write('{"planted": true}')
            os.makedirs(os.path.join(ws, "cache"), exist_ok=True)
            open(os.path.join(ws, "cache", "solidity-files-cache.json"), "w").write("{}")
            frozen = json.load(open(os.path.join(d, "manifest.json")))
            case = json.load(open(os.path.join(d, "case.json")))
            root = os.path.join(d, "clean")
            os.makedirs(root)
            cw, probs = HV.clean_workspace(case, frozen, ws, ["test/triage/HV.t.sol", "test/triage/Common.sol"], root)
            self.assertEqual(probs, [])
            self.assertFalse(os.path.exists(os.path.join(cw, "out")))
            self.assertFalse(os.path.exists(os.path.join(cw, "cache")))
            self.assertTrue(os.path.exists(os.path.join(cw, "test", "triage", "HV.t.sol")))
            self.assertFalse(os.path.exists(os.path.join(cw, "test", "triage", "Spoof.t.sol")))
        finally:
            shutil.rmtree(d, ignore_errors=True)

    def test_ablation(self):
        T = [{"k": "call", "fn": x} for x in "abcde"]
        self.assertEqual(HV.ablation(T, [T[0], T[2], T[4]]), (True, [1, 3]))
        self.assertEqual(HV.ablation(T, [T[2], T[0]])[0], False)                       # reordered
        self.assertEqual(HV.ablation(T, T[:2] + [{"k": "call", "fn": "z"}])[0], False)  # added
        self.assertEqual(HV.ablation(T, []), (True, [0, 1, 2, 3, 4]))


if __name__ == "__main__":
    unittest.main()
