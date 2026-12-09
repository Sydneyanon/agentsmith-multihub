"""Tests for the 9 Dec 2026 wiring (branch claude/hunt-wire-1): the report-writer hook in live_package.py, the
registered rule candidate RC-20261209-judge-reasons, and the AUTOPILOT.md rules around it. Offline.
  python3 -m unittest discover -s hunt-engine/tests -v"""
import json, re, shutil, sys, tempfile, unittest
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import apcommon as C
import live_package as LP
import rule_candidate as RCAND
import rules_current as RC
import run_record as RR

CID = "A-01"
TEST_NAME = "hunt_a01_flash_liquidation_repays_once"
REPLAY = [f"test hunt_a::{TEST_NAME} ... ok", "  debt before 7000000000 after 0", "  router balance 7000000000"]


def make_run(root, certain=True, mock=False):
    run = Path(root) / "run"; (run / "hunt").mkdir(parents=True)
    claim = {"id": CID, "title": "x", "proof_test": TEST_NAME, "proof_file": "tests/hunt_a.rs", "proof_cmd": f"cargo test {TEST_NAME}"}
    (run / "hunt/claims-a.json").write_text(json.dumps({"claims": [claim]}))
    (run / "hunt/lists.json").write_text(json.dumps({"claims": {CID: {"list": "CERTAIN" if certain else "PROBABLE"}}}))
    (run / "hunt/replay-all.log").write_text("noise line\n" + "\n".join(REPLAY) + "\n")
    (run / "tests").mkdir(); (run / "tests/hunt_a.rs").write_text("struct MockOracle;\n" if mock else "fn t() {}\n")
    return run


GOOD_REPORT = """# `execute_liquidation` burns the debt without funding it, so suppliers lose the repaid amount

The router repays the flash loan once and burns the user's debt. A price oracle mock stands in for the real oracle;
the real oracle returns the same stored price (oracle.rs:40).

```rust
#[test] fn test_flash_liquidation_leaves_debt_unfunded() {}
```

Output:

```
test liquidation::test_flash_liquidation_leaves_debt_unfunded ... ok
  debt before 7000000000 after 0
```
"""
GOOD_COVER = """PRACTICE: never sent.
## What it is
x
## Why it is valid under the rules
x
## What a judge may push back on
x
## Eligibility notes
x
## Rubric score
Rubric score: 8.5/10
G1: yes
G2: yes
G3: yes
G4: yes
"""


class WriterHook(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.mkdtemp()

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def test_prompt_renumbered_and_one_07(self):
        self.assertTrue((HE / "prompts/08-write-report.md").exists())
        self.assertEqual(sorted(p.name for p in (HE / "prompts").glob("07-*")), ["07-gate-judge-v4.md"])
        self.assertEqual(LP.WRITER_PROMPT, HE / "prompts/08-write-report.md")
        text = (HE / "prompts/08-write-report.md").read_text()
        for must in ("Paste the real test output", "No internal names", "mock stands in for a real dependency", "Pre-send checks", "Stop rule"):
            self.assertIn(must, text)
        for p in list(HE.glob("*.md")) + list((HE / "tools").glob("*.py")) + [HE / "report-study/STUDY.md"]:
            self.assertNotIn("08-report-writer", p.read_text(), p)
            self.assertNotIn("prompts/07-write-report.md", p.read_text(), p)

    def test_practice_prepares_inside_run_never_sent(self):
        run = make_run(self.tmp)
        before = sorted((HE / "bounties").rglob("*")) if (HE / "bounties").exists() else []
        code, msg = LP.prepare(run, CID, mode_code=0)
        self.assertEqual(code, 0, msg)
        pkg = run / "packages" / CID
        self.assertEqual(json.loads((pkg / "SEND.json").read_text())["send"], "never (practice)")
        self.assertIn(REPLAY[1].strip(), (pkg / "PROOF.md").read_text())
        self.assertTrue((pkg / "test/hunt_a.rs").exists())
        self.assertIn("08-write-report.md", (pkg / "WRITER.md").read_text())
        self.assertFalse((pkg / "READINESS.json").exists())
        self.assertEqual(before, sorted((HE / "bounties").rglob("*")) if (HE / "bounties").exists() else [])

    def test_refused_mode_writes_nothing(self):
        run = make_run(self.tmp)
        self.assertEqual(LP.prepare(run, CID, mode_code=2)[0], 2)
        self.assertFalse((run / "packages").exists())

    def test_live_needs_slug(self):
        self.assertEqual(LP.prepare(make_run(self.tmp), CID, mode_code=10)[0], 1)

    def test_practice_packages_probable_marked_live_does_not(self):
        # TSK, 9 Dec 2026: CERTAIN was empty on K2, so practice also writes up PROBABLE (marked); live stays CERTAIN-only
        run = make_run(self.tmp, certain=False)
        code, _ = LP.prepare(run, CID, mode_code=0)
        self.assertEqual(code, 0); self.assertEqual((run / "packages" / CID / "TIER.txt").read_text().strip(), "PROBABLE")
        code, msg = LP.prepare(run, CID, mode_code=10, slug="some-bounty")
        self.assertEqual(code, 1); self.assertIn("not on the CERTAIN list", msg)

    def test_leads_never_packaged(self):
        run = make_run(self.tmp, certain=False)
        (run / "hunt/lists.json").write_text(json.dumps({"claims": {CID: {"list": "LEADS"}}}))
        code, msg = LP.prepare(run, CID, mode_code=0)
        self.assertEqual(code, 1); self.assertIn("not on the CERTAIN list", msg)

    def write(self, pkg, report=GOOD_REPORT, cover=GOOD_COVER, run_md=f"{TEST_NAME} -> test_flash_liquidation_leaves_debt_unfunded\nhunt_a -> liquidation\n"):
        (pkg / "REPORT.md").write_text(report); (pkg / "COVER.md").write_text(cover); (pkg / "RUN.md").write_text(run_md)

    def pkg(self, mock=True):
        run = make_run(self.tmp, mock=mock); LP.prepare(run, CID, mode_code=0); return run / "packages" / CID

    def test_check_good_package(self):
        pkg = self.pkg(); self.write(pkg)
        self.assertEqual(LP.check(pkg), [])

    def test_check_needs_pasted_output(self):
        pkg = self.pkg(); self.write(pkg, report=GOOD_REPORT.replace("  debt before 7000000000 after 0", "debt went to zero").replace("test liquidation::test_flash_liquidation_leaves_debt_unfunded ... ok", ""))
        self.assertTrue(any("replay output" in p for p in LP.check(pkg)))

    def test_check_internal_names(self):
        pkg = self.pkg(); self.write(pkg, report=GOOD_REPORT + f"\nSee {TEST_NAME} (claim A-01).\n")
        self.assertTrue(any("internal names" in p for p in LP.check(pkg)))

    def test_check_mock_must_be_disclosed(self):
        pkg = self.pkg(); self.write(pkg, report=GOOD_REPORT.replace("A price oracle mock stands in for the real oracle;\nthe real oracle returns the same stored price (oracle.rs:40).", "The oracle returns a price."))
        self.assertTrue(any("mock" in p for p in LP.check(pkg)))
        pkg2 = Path(self.tmp) / "nomock"; shutil.copytree(pkg, pkg2)
        (pkg2 / "test/hunt_a.rs").write_text("fn t() {}\n")
        self.assertFalse(any("mock" in p for p in LP.check(pkg2)))

    def test_check_stop_alone(self):
        pkg = self.pkg(); (pkg / "STOP.md").write_text("test shows no loss")
        self.assertEqual(LP.check(pkg), [])
        (pkg / "REPORT.md").write_text("x"); self.assertTrue(LP.check(pkg))

    def test_check_gate_no_and_practice_marker(self):
        pkg = self.pkg(); self.write(pkg, cover=GOOD_COVER.replace("G3: yes", "G3: no"))
        self.assertTrue(any("gate failed" in p for p in LP.check(pkg)))
        self.write(pkg, cover=GOOD_COVER.replace("PRACTICE: never sent.\n", ""))
        self.assertTrue(any("PRACTICE" in p for p in LP.check(pkg)))

    def test_check_refuses_sent(self):
        pkg = self.pkg(); self.write(pkg)
        s = json.loads((pkg / "SEND.json").read_text()); s["sent"] = True; (pkg / "SEND.json").write_text(json.dumps(s))
        self.assertTrue(any("never sends" in p for p in LP.check(pkg)))


CAND_DIR = HE / "rule-proposals/RC-20261209-judge-reasons"


class Candidate(unittest.TestCase):
    def test_registered_and_pointer_ok(self):
        r = C.rules(); cand = r["candidate"]; prop = json.loads((CAND_DIR / "PROPOSAL.json").read_text())
        self.assertEqual(cand["id"], "RC-20261209-judge-reasons")
        for k in ("weakness", "from_run", "tuned_on", "replaces", "condition"):
            self.assertEqual(cand[k], prop[k], k)
        self.assertEqual(RC.check(r)[0], [])
        self.assertEqual(r["current"]["gate_judge_prompt"]["path"], "hunt-engine/prompts/07-gate-judge-v4.md")   # not adopted

    def test_condition_is_the_fixed_one(self):
        doc = " ".join(RCAND.__doc__.split())
        self.assertIn(C.rules()["candidate"]["condition"], doc)

    def test_tuned_on(self):
        t = C.rules()["candidate"]["tuned_on"]
        self.assertIn("2026-04-k2", t)
        for l in (HE / "report-study/MANIFEST.jsonl").read_text().splitlines():
            if l.strip(): self.assertIn(json.loads(l)["contest"], t)

    def test_prompt_is_complete(self):
        text = (CAND_DIR / "07-gate-judge-v5-candidate.md").read_text()
        v4 = (HE / "prompts/07-gate-judge-v4.md").read_text().split("\n", 1)[1]
        self.assertIn(v4.strip(), text)
        jr = (HE / "JUDGE-REASONS.md").read_text()
        for line in jr[jr.index("## 5."):].splitlines()[1:8]:
            if line.strip(): self.assertIn(line.strip(), text)
        for rule in ("R2 (known issue", "R3 (trusted role", "R4 (too small", "R5 (likelihood", "R6 (impact not shown", "R7 (record the category"):
            self.assertIn(rule, text)
        self.assertNotRegex(text, r"(?i)see (the )?other file|see PROPOSAL")

    def test_practice_record_cannot_decide(self):
        cand = C.rules()["candidate"]
        for rec in RR.backfill():
            rec = {**rec, "candidate_arm": {"candidate_id": cand["id"], "lists": {"CERTAIN": {"count": 5, "matched": 5, "payout_usd": 10 ** 6}}}}
            self.assertEqual(RCAND.decide(cand, rec)[0], "not-a-test", rec["run_id"])

    def test_unseen_untuned_run_can_decide(self):
        cand = C.rules()["candidate"]
        rec = {"kind": "shadow", "grade_state": "graded", "mode": "practice", "judged_hm": 4,
               "dates": {"sealed": "2027-01-10", "results_public": "2027-03-01"}, "target": {"contest": "2027-01-newthing"},
               "lists": {"CERTAIN": {"count": 1, "matched": 1, "payout_usd": 100}},
               "candidate_arm": {"candidate_id": cand["id"], "lists": {"CERTAIN": {"count": 2, "matched": 2, "payout_usd": 300}}}}
        self.assertEqual(RCAND.decide(cand, rec)[0], "adopt")
        self.assertEqual(RCAND.decide(cand, {**rec, "target": {"contest": "2026-04-k2"}})[0], "not-a-test")


class Autopilot(unittest.TestCase):
    def test_arms_rules(self):
        a = (HE / "AUTOPILOT.md").read_text()
        for must in ("every night while a candidate is registered", "Both arms are judged blind", "Both arms are sealed in the same commit",
                     "Only an unseen graded run decides", "5b. Report packages for CERTAIN claims", "nothing is ever sent"):
            self.assertIn(must, a)
        self.assertNotIn("08-report-writer", a)


if __name__ == "__main__":
    unittest.main()
