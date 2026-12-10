"""A3: practice packages only CERTAIN plus the top 2 PROBABLE (live unchanged); gate verdicts are reused only for an
arm that does not touch the judge step and whose judges would get byte-identical inputs; the runbook states no token
cap on reading. Synthetic data only."""
import json, shutil, sys, tempfile, unittest, contextlib, io
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import live_package as LP
import verdict_reuse as VR


def make_run(root):
    run = Path(root) / "run"; (run / "hunt").mkdir(parents=True)
    claims = [{"id": i, "title": i, "severity": s, "proof_test": f"t_{i}", "proof_file": "t.sol"} for i, s in
              (("A-01", "Medium"), ("A-02", "High"), ("B-01", "Medium"), ("B-02", "Medium"), ("C-01", "High"), ("D-01", "High"))]
    (run / "hunt/claims-a.json").write_text(json.dumps(claims))
    V, I = ["VALID", None], ["INVALID", "severity"]
    lists = {"claims": {"A-01": {"list": "PROBABLE", "opus": V, "fable": V},       # two VALIDs, Medium
                        "A-02": {"list": "PROBABLE", "opus": V, "fable": I},       # one VALID, High
                        "B-01": {"list": "PROBABLE", "opus": I, "fable": V},       # one VALID, Medium, harm asserted
                        "B-02": {"list": "PROBABLE", "opus": I, "fable": V},       # one VALID, Medium
                        "C-01": {"list": "CERTAIN", "opus": V, "fable": V},
                        "D-01": {"list": "LEADS", "opus": I, "fable": I}}}
    (run / "hunt/lists.json").write_text(json.dumps(lists))
    (run / "hunt/harm.json").write_text(json.dumps([{"claim_id": "B-01", "harm": "added", "amount": "100"}]))
    (run / "t.sol").write_text("contract T {}\n")
    return run


class PracticePackages(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp(); self.run = make_run(self.tmp)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_rank_and_select(self):
        lists = json.loads((self.run / "hunt/lists.json").read_text())
        self.assertEqual(LP.probable_rank(self.run, lists), ["A-01", "A-02", "B-01", "B-02"])
        pick, rest = LP.select(self.run)
        self.assertEqual(pick, ["C-01", "A-01", "A-02"]); self.assertEqual(rest, ["B-01", "B-02"])
        self.assertEqual(LP.select(self.run, live=True), (["C-01"], []))              # live: CERTAIN only, unchanged

    def test_prepare_refuses_probable_outside_top_two(self):
        self.assertEqual(LP.prepare(self.run, "A-02", mode_code=0)[0], 0)
        code, msg = LP.prepare(self.run, "B-02", mode_code=0)
        self.assertEqual(code, 1); self.assertIn("top 2", msg)
        self.assertEqual(LP.prepare(self.run, "C-01", mode_code=0)[0], 0)             # CERTAIN always
        self.assertEqual(LP.prepare(self.run, "D-01", mode_code=0)[0], 1)             # LEADS never
        self.assertEqual(LP.prepare(self.run, "A-01", "slug", mode_code=10)[0], 1)    # live: PROBABLE never, as before


class VerdictReuse(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        for arm in ("cur", "arm"):
            k = self.d / arm / "kit"; k.mkdir(parents=True)
            (k / "claims.json").write_text('[{"id": "A-01"}]'); (k / "replay.log").write_text("ok\n")
            (self.d / arm / "prompt-opus.md").write_text("judge prompt v4"); (self.d / arm / "prompt-fable.md").write_text("judge prompt v4")
        self.hunt = {"solidity_chain": {"path": "x"}}

    def tearDown(self):
        shutil.rmtree(self.d)

    def dec(self, replaces, **kw):
        a = dict(current_kit=self.d / "cur/kit", arm_kit=self.d / "arm/kit",
                 cur_prompts=[self.d / "cur/prompt-opus.md", self.d / "cur/prompt-fable.md"],
                 arm_prompts=[self.d / "arm/prompt-opus.md", self.d / "arm/prompt-fable.md"], models="opus,fable", arm_models="opus,fable")
        a.update(kw); return VR.decide("RC-x", replaces, **a)["decision"]

    def test_rules(self):
        self.assertEqual(self.dec(self.hunt), "reuse")
        self.assertEqual(self.dec({"gate_judge_prompt": {}}), "rejudge")              # the judge prompt is what is tested
        self.assertEqual(self.dec({"validity_gate": {}}), "own-rule")                 # gate arms follow their own text
        self.assertEqual(self.dec({"drop_rule": {}}), "own-rule")
        self.assertEqual(self.dec(None), "rejudge")                                   # unknown arm
        (self.d / "arm/kit/claims.json").write_text('[{"id": "A-01"}, {"id": "A-02"}]')
        self.assertEqual(self.dec(self.hunt), "rejudge")                              # different claim set
        (self.d / "arm/kit/claims.json").write_text('[{"id": "A-01"}]')
        (self.d / "arm/prompt-opus.md").write_text("judge prompt v5")
        self.assertEqual(self.dec(self.hunt), "rejudge")                              # different prompt as sent
        (self.d / "arm/prompt-opus.md").write_text("judge prompt v4")
        self.assertEqual(self.dec(self.hunt, arm_models="opus,opus"), "rejudge")

    def test_registered_candidate_is_never_reused(self):
        r = json.loads((HE / "RULES-CURRENT.json").read_text())
        cand = r.get("candidate") or {}
        if cand:
            self.assertNotEqual(self.dec(cand["replaces"]), "reuse")

    def test_copy_only_on_reuse(self):
        v = self.d / "verdicts"; v.mkdir(); (v / "current-opus.json").write_text("{}")
        dfile = self.d / "d.json"
        dfile.write_text(json.dumps({"arm": "RC-x", "decision": "rejudge"}))
        with contextlib.redirect_stdout(io.StringIO()):
            self.assertEqual(VR.copy(v, self.d / "out", dfile), 1)
            dfile.write_text(json.dumps(VR.decide("RC-x", self.hunt, self.d / "cur/kit", self.d / "arm/kit")))
            self.assertEqual(VR.copy(v, self.d / "out", dfile), 1)                   # prompts not given: in doubt, rejudge
            dfile.write_text(json.dumps({"arm": "RC-x", "decision": "reuse"}))
            self.assertEqual(VR.copy(v, self.d / "out", dfile), 0)
        self.assertTrue((self.d / "out/current-opus.json").exists()); self.assertTrue((self.d / "out/REUSED.json").exists())


class Runbook(unittest.TestCase):
    def test_no_token_cap_on_reading(self):
        t = (HE / "AUTOPILOT.md").read_text()
        self.assertNotIn("passes 2.2M before the seal", t)
        self.assertNotIn("about 2M tokens in all", t)
        self.assertIn("never cut", t)
        for tool in ("carry_forward.py carry", "carry_forward.py after-gate", "search_plan.py plan", "search_plan.py check",
                     "search_plan.py seal-check", "search_plan.py summary-check", "verdict_reuse.py decide", "live_package.py select"):
            self.assertRegex(t, tool.replace(".", r"\.").replace(" ", r"\s+"))


if __name__ == "__main__":
    unittest.main()
