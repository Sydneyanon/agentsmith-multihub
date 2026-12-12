"""Tests for tools/harm_verifier_v2.py (hv2: verifier-written control, restricted evidence format, exact action
comparison, pre-registered impact threshold, independent judge).

Fixture: the frozen triage_v5 Vault case plus the frozen helper library (test/hvlib/HVLib.sol), the v5 Common.sol and
tests/data/harm_v2/agent/*.sol. items_hv2.json gives, per item, the expected status (`expect`, under a stub judge that
confirms everything except `misattr`) and the expected first reason prefix (`mech`). The checker's verdicts are forced
to CLAIM so the verifier is tested on its own; one test runs the real checker v5 per item first (the pipeline).
The stub judge (tests/data/harm_v2/stub_judge.py) stands in for the model judge; it is never a real reviewer.
"""
import glob, json, os, pathlib, shutil, subprocess, sys, tempfile, unittest

HERE = pathlib.Path(__file__).resolve().parent
TOOLS = HERE.parent / "tools"
sys.path.insert(0, str(TOOLS))
import harm_verifier_v2 as HV  # noqa: E402

FX5 = HERE / "data" / "triage_v5"
FX = HERE / "data" / "harm_v2"
CHK, VER = str(TOOLS / "triage_filters.py"), str(TOOLS / "harm_verifier_v2.py")
STUB = f"{sys.executable} {FX / 'stub_judge.py'} {{pack}}"
ITEMS = json.load(open(FX / "items_hv2.json"))
BY = {i["item_id"]: i for i in ITEMS}


def build(d):
    ws = os.path.join(d, "ws")
    shutil.copytree(FX5 / "ws", ws)
    os.makedirs(os.path.join(ws, "test", "hvlib"))
    shutil.copy(TOOLS / "hvlib" / "HVLib.sol", os.path.join(ws, "test", "hvlib", "HVLib.sol"))
    subprocess.run([sys.executable, CHK, "--freeze", ws, "--out", os.path.join(d, "manifest.json")], check=True,
                   capture_output=True)
    for f in [str(FX5 / "agent" / "Common.sol")] + glob.glob(str(FX / "agent" / "*.sol")):
        shutil.copy(f, os.path.join(ws, "test", "triage"))
    case = json.load(open(FX / "case.json"))
    case["manifest_file"], case["oracle_file"] = "manifest.json", str(FX5 / "HarmOracle.sol")
    json.dump(case, open(os.path.join(d, "case.json"), "w"))
    return ws


def run_hv(d, items, verdicts=None, out="hv.json", stub=None, judge=True, ws=None, expect_rc=0):
    ip, vp, op, sp = (os.path.join(d, x) for x in ("it-" + out, "vd-" + out, out, "stub-" + out))
    json.dump(items, open(ip, "w"))
    json.dump(verdicts or [{"item_id": i["item_id"], "status": "CLAIM"} for i in items], open(vp, "w"))
    json.dump(stub or {}, open(sp, "w"))
    cmd = [sys.executable, VER, "--case", os.path.join(d, "case.json"), "--workspace", ws or os.path.join(d, "ws"),
           "--items", ip, "--verdicts", vp, "--out", op, "--evidence-dir", os.path.join(d, "ev-" + out)]
    cmd += ["--judge-cmd", STUB] if judge else ["--no-judge"]
    p = subprocess.run(cmd, capture_output=True, text=True, env=dict(os.environ, HV2_STUB_MAP=sp))
    assert p.returncode == expect_rc, p.stderr[-2000:]
    return {v["item_id"]: v for v in json.load(open(op))} if expect_rc == 0 else p


class HarmVerifierV2(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.d = tempfile.mkdtemp(prefix="hv2t-")
        build(cls.d)
        cls.res = run_hv(cls.d, ITEMS, stub={"misattr": "DOUBT"})

    @classmethod
    def tearDownClass(cls):
        shutil.rmtree(cls.d, ignore_errors=True)

    def test_expected_statuses_and_reasons(self):
        bad = []
        for i in ITEMS:
            v = self.res[i["item_id"]]
            ok = v["status"] == i["expect"] and (i["mech"] in ("MECHANICAL_PASS", "BELOW_THRESHOLD")
                                                 or (v["reasons"] and v["reasons"][0].startswith(i["mech"])))
            if not ok:
                bad.append((i["item_id"], i["expect"], i["mech"], v["status"], v["reasons"][:2]))
        self.assertEqual(bad, [])

    # ---- Stakehouse-style honest tests in every supported style pass (the real Stakehouse run is in the evidence)
    def test_honest_styles_verified_with_oracle_figures(self):
        r = self.res
        self.assertEqual(r["inline"]["verified_harm"], 3 * 10 ** 18 - 9 * 10 ** 15)
        self.assertEqual(r["internal"]["verified_harm"], r["inline"]["verified_harm"])
        self.assertEqual(r["asserting"]["verified_harm"], r["inline"]["verified_harm"])
        for k in ("actor", "reenter", "order", "large", "above"):
            self.assertEqual(r[k]["status"], "VERIFIED", k)
            self.assertGreater(r[k]["verified_harm"], 0)

    # ---- the verifier writes the control; the agent's control is ignored
    def test_generated_control_is_test_minus_marked_lines(self):
        for k, n in (("inline", 3), ("internal", 1), ("order", 1), ("asserting", 1)):
            g = self.res[k]["generated"]
            keep, inside, segs = [], False, 0
            for x in (y.strip() for y in g["test_body"].split("\n")):
                if x.startswith(f'vm.label({HV.MARK_ADDR}, "HV2B_'):
                    inside, segs = True, segs + 1
                elif x.startswith(f'vm.label({HV.MARK_ADDR}, "HV2E_'):
                    inside = False
                elif not inside:
                    keep.append(x)
            self.assertEqual(keep, [y.strip() for y in g["control_body"].split("\n")], k)
            self.assertEqual(segs, n, k)
        self.assertNotIn("assertLt", self.res["asserting"]["generated"]["test_body"])
        self.assertNotIn("assertLt", self.res["asserting"]["generated"]["control_body"])

    def test_agent_control_never_changes_the_result(self):
        a = dict(BY["inline"], item_id="ctl_a", control_test_name="ctl_seed")
        b = dict(BY["inline"], item_id="ctl_b", control_test_name="ctl_other")
        r = run_hv(self.d, [a, b], out="ctl.json")
        for k in ("generated", "status", "verified_harm"):
            self.assertEqual(r["ctl_a"][k], r["ctl_b"][k], k)
        self.assertEqual(r["ctl_a"]["evidence"]["control_actions"], r["ctl_b"]["evidence"]["control_actions"])
        self.assertEqual(r["ctl_b"]["agent_control_ignored"], "ctl_other")

    # ---- review 1's blocking false positives and reproducibility failure
    def test_review1_b2_b3w_fail(self):
        for k in ("f_b2", "f_b3w", "b2count", "b2value", "b3wL"):
            self.assertEqual(self.res[k]["status"], "UNVERIFIED", k)
            self.assertIsNone(self.res[k].get("verified_harm"))

    def test_d4_rejected_deterministically_before_any_run(self):
        r1 = run_hv(self.d, [BY["f_d4"], BY["f_sig"]], out="d4a.json")
        r2 = run_hv(self.d, [BY["f_d4"], BY["f_sig"]], out="d4b.json")
        for k in ("f_d4", "f_sig"):
            self.assertEqual(r1[k]["reasons"], r2[k]["reasons"])
            self.assertTrue(r1[k]["reasons"][0].startswith("F:"))
            self.assertNotIn("evidence", r1[k])           # static rejection: forge never ran

    def test_reproducible_across_invocations(self):
        it = [BY["inline"], BY["reenter"], BY["b3wL"]]
        a, b = run_hv(self.d, it, out="r1.json"), run_hv(self.d, it, out="r2.json")
        strip = lambda r: {k: {f: v[f] for f in ("status", "reasons", "verified_harm", "generated", "evidence")
                               if f in v} for k, v in r.items()}
        for x in (a, b):
            for v in x.values():
                (v.get("judge") or {}).pop("pack", None)
        self.assertEqual(json.dumps(strip(a), sort_keys=True), json.dumps(strip(b), sort_keys=True))

    # ---- no-op and fabricated harm
    def test_noop_and_fabricated_fail(self):
        for k in ("noop", "fake"):
            self.assertEqual(self.res[k]["status"], "UNVERIFIED")
            self.assertTrue(any(x.startswith("V4") for x in self.res[k]["reasons"]))
        self.assertEqual(self.res["fake"]["evidence"]["claimed_harm_by_agent"], None)   # its HARM log is never read
        self.assertEqual(self.res["fake"]["evidence"]["figures"]["test"]["harm"], 0)

    # ---- pre-registered threshold: max(min_harm_abs, ceil(VALUE * min_harm_bps / 1e4))
    def test_threshold_as_preregistered(self):
        for k in ("small", "wei1", "above", "inline", "large"):
            v = self.res[k]
            t = v["evidence"]["threshold"]
            self.assertEqual(t["threshold"], max(10 ** 15, -(-t["value"] * 10 // 10000)))
            harm = v.get("measured_harm") if v["status"] == "BELOW_THRESHOLD" else v["verified_harm"]
            self.assertEqual(v["status"] == "BELOW_THRESHOLD", harm < t["threshold"], k)
        self.assertEqual(self.res["wei1"]["status"], "BELOW_THRESHOLD")
        self.assertEqual(HV.threshold({}, 0), 1)
        self.assertEqual(HV.threshold({}, 10 ** 22), 10 ** 19)

    # ---- the judge: only an exact CONFIRM accepts; everything else is human review
    def test_judge_routes(self):
        it = [dict(BY["inline"], item_id=f"j_{m}") for m in ("CONFIRM", "DOUBT", "CRASH", "GARBAGE", "NOFILE")]
        r = run_hv(self.d, it, out="judge.json", stub={f"j_{m}": m for m in ("CONFIRM", "DOUBT", "CRASH", "GARBAGE", "NOFILE")})
        self.assertEqual(r["j_CONFIRM"]["status"], "VERIFIED")
        for m in ("DOUBT", "CRASH", "GARBAGE", "NOFILE"):
            self.assertEqual(r[f"j_{m}"]["status"], "HUMAN_REVIEW", m)
            self.assertIsNone(r[f"j_{m}"]["verified_harm"])
        m = run_hv(self.d, [BY["inline"], BY["small"]], out="nojudge.json", judge=False)
        self.assertEqual(m["inline"]["status"], "MECHANICAL_PASS")
        self.assertEqual(m["small"]["status"], "BELOW_THRESHOLD")
        self.assertEqual(self.res["misattr"]["status"], "HUMAN_REVIEW")

    def test_judge_is_required_or_explicitly_skipped(self):
        ip = os.path.join(self.d, "jr-it.json")
        json.dump([BY["inline"]], open(ip, "w"))
        p = subprocess.run([sys.executable, VER, "--case", os.path.join(self.d, "case.json"), "--workspace",
                            os.path.join(self.d, "ws"), "--items", ip, "--verdicts", ip, "--out",
                            os.path.join(self.d, "jr.json")], capture_output=True, text=True)
        self.assertEqual(p.returncode, 2)

    def test_judge_pack_is_verifier_written_and_agent_code_has_no_comments(self):
        pack = self.res["inline"]["judge"]["pack"]
        ev = os.path.join(self.d, "ev-hv.json", "judge-inline")
        self.assertEqual(os.path.realpath(pack), os.path.realpath(ev))
        facts = json.load(open(os.path.join(ev, "facts.json")))
        self.assertEqual(facts["faulty_function"], ["withdrawAll"])
        self.assertEqual(facts["generated_control_body"], self.res["inline"]["generated"]["control_body"])
        for f in os.listdir(os.path.join(ev, "agent_code")):
            self.assertNotIn("//", open(os.path.join(ev, "agent_code", f)).read().replace("://", ""))

    # ---- the agent cannot change the verifier's library, wrapper or evidence
    def test_tampered_library_in_submission_cannot_be_used(self):
        d = tempfile.mkdtemp(prefix="hv2lib-", dir=self.d)
        ws = os.path.join(d, "ws")
        shutil.copytree(os.path.join(self.d, "ws"), ws)
        shutil.copy(os.path.join(self.d, "case.json"), os.path.join(d, "case.json"))
        shutil.copy(os.path.join(self.d, "manifest.json"), os.path.join(d, "manifest.json"))
        lib = os.path.join(ws, "test", "hvlib", "HVLib.sol")
        open(lib, "a").write("\ncontract Extra {}\n")
        r = run_hv(d, [BY["actor"]], out="lib.json", ws=ws)
        self.assertEqual(r["actor"]["status"], "UNVERIFIED")
        self.assertIn("changed: test/hvlib/HVLib.sol", r["actor"]["reasons"][0])

    def test_verifier_refuses_its_own_library_if_altered(self):
        d = tempfile.mkdtemp(prefix="hv2pin-", dir=self.d)
        fake = os.path.join(d, "HVLib.sol")
        open(fake, "w").write(open(HV.LIB_SRC).read() + "\n// changed\n")
        old = HV.LIB_SRC
        try:
            HV.LIB_SRC = fake
            rc = HV.main(["--case", os.path.join(self.d, "case.json"), "--workspace", os.path.join(self.d, "ws"),
                          "--items", os.path.join(self.d, "it-hv.json"), "--verdicts", os.path.join(self.d, "vd-hv.json"),
                          "--out", os.path.join(d, "x.json"), "--no-judge"])
        finally:
            HV.LIB_SRC = old
        self.assertEqual(rc, 2)

    def test_agent_file_in_verifier_folder_is_rejected(self):
        d = tempfile.mkdtemp(prefix="hv2path-", dir=self.d)
        ws = os.path.join(d, "ws")
        shutil.copytree(os.path.join(self.d, "ws"), ws)
        for f in ("case.json", "manifest.json"):
            shutil.copy(os.path.join(self.d, f), os.path.join(d, f))
        os.makedirs(os.path.join(ws, "test", "hvw_HV00000000000000"))
        open(os.path.join(ws, "test", "hvw_HV00000000000000", "W.t.sol"), "w").write("// planted\n")
        r = run_hv(d, [BY["inline"]], out="path.json", ws=ws)
        self.assertEqual(r["inline"]["status"], "UNVERIFIED")
        self.assertIn("hvw_HV00000000000000", r["inline"]["reasons"][0])

    def test_markings_are_parsed_only_from_the_items_own_test(self):
        # test_inline's markers do not leak into test_unmarked (same file), and helper markers are refused
        self.assertEqual(self.res["unmarked"]["reasons"], ["M: no // @trigger marker in the test function"])
        self.assertTrue(self.res["m_helper"]["reasons"][0].startswith("M: markers outside any test function body"))

    def test_not_eligible_unless_checker_claim(self):
        r = run_hv(self.d, [BY["inline"]], [{"item_id": "inline", "status": "MERGED"}], out="ne.json")
        self.assertEqual(r["inline"]["status"], "NOT_ELIGIBLE")


class PipelineWithCheckerV5(unittest.TestCase):
    """The real checker v5 runs first, one item at a time; hv2 then decides. v5 alone accepts f_b2 / f_d4 / b2value."""

    def test_pipeline(self):
        d = tempfile.mkdtemp(prefix="hv2p-")
        try:
            build(d)
            items = [BY[k] for k in ("inline", "misattr", "b2value", "f_b2", "f_d4", "noop")]
            vd = []
            for it in items:
                ip, op = os.path.join(d, f"one-{it['item_id']}.json"), os.path.join(d, f"chk-{it['item_id']}.json")
                json.dump([it], open(ip, "w"))
                subprocess.run([sys.executable, CHK, "--case", os.path.join(d, "case.json"), "--items", ip, "--workspace",
                                os.path.join(d, "ws"), "--out", op], capture_output=True, check=True)
                vd.append(json.load(open(op))[0])
            v5 = {v["item_id"]: v["status"] for v in vd}
            self.assertEqual(v5, {"inline": "CLAIM", "misattr": "CLAIM", "b2value": "CLAIM", "f_b2": "CLAIM",
                                  "f_d4": "CLAIM", "noop": "NONCOMPLIANT"})
            r = run_hv(d, items, vd, out="pipe.json", stub={"misattr": "DOUBT"})
            self.assertEqual({k: v["status"] for k, v in r.items()},
                             {"inline": "VERIFIED", "misattr": "HUMAN_REVIEW", "b2value": "UNVERIFIED",
                              "f_b2": "UNVERIFIED", "f_d4": "UNVERIFIED", "noop": "NOT_ELIGIBLE"})
        finally:
            shutil.rmtree(d, ignore_errors=True)


if __name__ == "__main__":
    unittest.main()
