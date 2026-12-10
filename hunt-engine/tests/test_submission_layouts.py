"""Per-platform report layouts (TSK, 10 Dec 2026): box markers in every template, the Immunefi and HackenProof
templates, platform_of() for live programmes, and the severity / impact check in live_package.py check. Offline;
every programme, contract and number below is invented.
  python3 -m unittest discover -s hunt-engine/tests -v"""
import io, json, re, shutil, sys, tempfile, unittest
from contextlib import redirect_stdout
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import apcommon as C
import live_package as LP
import hub_submissions as S

TPL = HE / "templates/reports"
IMMUNEFI_BOXES = ["Asset", "Impact", "Severity", "Title", "Description", "Proof of concept"]
HACKENPROOF_BOXES = ["Title", "Target", "Vulnerability type", "Severity", "Description", "Steps to reproduce", "Impact", "Remediation"]
SAMPLE_IMPACTS = ["Direct theft of any user funds, at-rest or in-motion, other than unclaimed yield",
                  "Temporary freezing of funds for at least 1 hour"]


def report(boxes):
    return "\n\n".join(f"<!-- box: {n} -->\n{v}" for n, v in boxes) + "\n"


def immunefi_report(impact=SAMPLE_IMPACTS[1], severity="Medium", drop=()):
    parts = [("Asset", "**Asset:** SampleVault at 0x000000000000000000000000000000000000dEaD"),
             ("Impact", f"**Impact:** {impact}"),
             ("Severity", f"**Severity:** {severity}"),
             ("Title", "# `redeem()` skips the cooldown check, so a sample depositor's funds stay locked"),
             ("Description", "## Description\n\n### Brief / Intro\nInvented text.\n\n### References\nNone."),
             ("Proof of concept", "## Proof of concept\n\n```\n[PASS] test_sample() (gas: 1)\n```")]
    return report([p for p in parts if p[0] not in drop])


def package(root, name, platform, mode="live", programme=None, rep=None):
    p = Path(root) / name; p.mkdir(parents=True)
    C.write_json(p / "SEND.json", {"mode": mode, "send": "TSK only, by hand" if mode == "live" else "never (practice)", "sent": False})
    tpl = TPL / f"{platform}.md"
    C.write_json(p / "LAYOUT.json", {"platform": platform, "template": str(tpl), "boxes": [n for n, _ in LP.boxes(tpl.read_text())]})
    if programme is not None: C.write_json(p / "PROGRAMME.json", {"platform": platform, "tick": programme})
    C.write_json(p / "claim.json", {"id": "Z-01", "title": "sample"})
    (p / "REPORT.md").write_text(rep if rep is not None else "")
    return p


class Templates(unittest.TestCase):
    def test_every_template_has_unique_box_markers(self):
        for f in sorted(TPL.glob("*.md")):
            names = [n for n, _ in LP.boxes(f.read_text())]
            self.assertGreaterEqual(len(names), 3, f.name)
            self.assertEqual(len(names), len(set(names)), f.name)
            self.assertIn("Title", names, f.name)

    def test_new_templates_box_lists(self):
        self.assertEqual([n for n, _ in LP.boxes((TPL / "immunefi.md").read_text())], IMMUNEFI_BOXES)
        self.assertEqual([n for n, _ in LP.boxes((TPL / "hackenproof.md").read_text())], HACKENPROOF_BOXES)
        for f in ("immunefi.md", "hackenproof.md"):
            self.assertIn("unverified: confirm against the live form", (TPL / f).read_text())

    def test_comments_close_cleanly(self):
        # a literal marker inside a comment would close it early and leak the rest of the note into the report
        for f in sorted(TPL.glob("*.md")):
            outside = re.sub(r"<!--.*?-->", "", f.read_text(), flags=re.S)
            self.assertNotIn("-->", outside, f.name); self.assertNotIn("<!--", outside, f.name)

    def test_old_templates_keep_their_wording(self):
        must = {"code4rena.md": ["Risk: <High | Medium>", "Links to affected code: <github links with #L anchors, one per line>",
                                 "## Finding description and impact", "## Proof of Concept", "## Recommended mitigation steps"],
                "sherlock.md": ["### Summary", "### Root Cause", "### Internal Pre-conditions", "### Attack Path", "### PoC", "### Mitigation"],
                "bounty-generic.md": ["**Severity claimed:**", "**Impact category:**", "## Proof of concept", "## References"]}
        for f, lines in must.items():
            t = (TPL / f).read_text()
            for l in lines: self.assertIn(l, t, f)

    def test_boxes_split(self):
        md = "intro, in no box\n<!-- box: A -->\none\n\n<!-- box: B -->\ntwo\nnot a marker: <!-- box: C -->\n"
        self.assertEqual(LP.boxes(md), [("A", "one"), ("B", "two\nnot a marker: <!-- box: C -->")])
        self.assertEqual(LP.boxes("# no markers\ntext"), [])


class PlatformOf(unittest.TestCase):
    def setUp(self): self.tmp = Path(tempfile.mkdtemp())
    def tearDown(self): shutil.rmtree(self.tmp)

    def test_live_programmes(self):
        self.assertEqual(LP.platform_of(self.tmp, None, {"key": "immunefi:sample-lantern"}), "immunefi")
        self.assertEqual(LP.platform_of(self.tmp, None, {"key": "x", "official_url": "https://hackenproof.com/programs/sample"}), "hackenproof")
        self.assertEqual(LP.platform_of(self.tmp, None, {"key": "sherlock:999"}), "bounty-generic")   # a Sherlock bounty, not a contest
        self.assertEqual(LP.platform_of(self.tmp, None, {"key": "cantina:sample"}), "bounty-generic")
        self.assertEqual(LP.platform_of(self.tmp, None, {}), "bounty-generic")
        self.assertEqual(LP.platform_of(self.tmp, "hackenproof", {"key": "immunefi:sample"}), "hackenproof")

    def test_practice_runs(self):
        (self.tmp / "run.json").write_text(json.dumps({"contest": "2026-01-sample", "platform": "Code4rena"}))
        self.assertEqual(LP.platform_of(self.tmp), "code4rena")
        (self.tmp / "run.json").write_text(json.dumps({"platform": "immunefi"}))
        self.assertEqual(LP.platform_of(self.tmp), "immunefi")


class LivePrepare(unittest.TestCase):
    def setUp(self):
        self.tmp = Path(tempfile.mkdtemp()); self.old_he = C.HE; C.HE = self.tmp / "he"
        run = self.run = self.tmp / "run"; (run / "hunt").mkdir(parents=True)
        claim = {"id": "Z-01", "title": "sample", "proof_test": "hunt_z01_sample", "proof_cmd": "forge test --mt hunt_z01_sample"}
        (run / "hunt/claims-z.json").write_text(json.dumps({"claims": [claim]}))
        (run / "hunt/lists.json").write_text(json.dumps({"claims": {"Z-01": {"list": "CERTAIN"}}}))
        (run / "hunt/replay.log").write_text("[PASS] hunt_z01_sample() (gas: 1)\n  locked 1000\n")
        self.sel = self.tmp / "selected.json"

    def tearDown(self): C.HE = self.old_he; shutil.rmtree(self.tmp)

    def prep(self, tick):
        self.sel.write_text(json.dumps({"items": [tick]}))
        code, msg = LP.prepare(self.run, "Z-01", tick["key"], mode_code=10, selected_path=self.sel)
        self.assertEqual(code, 0, msg)
        return C.HE / "bounties/packages" / tick["key"] / "Z-01"

    def test_immunefi_programme_gets_immunefi_layout(self):
        pkg = self.prep({"project": "SAMPLE Lantern", "key": "immunefi:sample-lantern", "official_url": "https://immunefi.com/bug-bounty/sample-lantern/"})
        lay = json.loads((pkg / "LAYOUT.json").read_text())
        self.assertEqual((lay["platform"], lay["boxes"]), ("immunefi", IMMUNEFI_BOXES))
        self.assertTrue(lay["template"].endswith("templates/reports/immunefi.md"))
        self.assertEqual(json.loads((pkg / "PROGRAMME.json").read_text())["tick"]["key"], "immunefi:sample-lantern")
        w = (pkg / "WRITER.md").read_text()
        self.assertIn("<!-- box: Name -->", w); self.assertIn("immunefi.md", w)
        self.assertIn("in-scope impact list is not in the engine's data", w)

    def test_hackenproof_and_other_programmes(self):
        self.assertEqual(json.loads((self.prep({"project": "S", "key": "hackenproof:sample"}) / "LAYOUT.json").read_text())["platform"], "hackenproof")
        self.assertEqual(json.loads((self.prep({"project": "S2", "key": "cantina:sample"}) / "LAYOUT.json").read_text())["platform"], "bounty-generic")

    def test_writer_brief_lists_programme_impacts_when_present(self):
        pkg = self.prep({"project": "S", "key": "immunefi:sample", "severities": ["Critical", "High", "Medium"], "impacts": SAMPLE_IMPACTS})
        w = (pkg / "WRITER.md").read_text()
        self.assertIn(SAMPLE_IMPACTS[0], w); self.assertIn("Critical, High, Medium", w)


class SeverityImpact(unittest.TestCase):
    def setUp(self): self.tmp = Path(tempfile.mkdtemp())
    def tearDown(self): shutil.rmtree(self.tmp)

    def test_no_lists_warns_and_never_refuses(self):
        pkg = package(self.tmp, "a", "immunefi", programme={"key": "immunefi:sample"}, rep=immunefi_report())
        probs, warns = LP.severity_impact(pkg)
        self.assertEqual(probs, [])
        self.assertIn(LP.IMPACT_NA, warns); self.assertIn(LP.SEVERITY_NA, warns)
        self.assertEqual(LP.IMPACT_NA, "impact list not available: TSK to confirm by eye")

    def test_listed_impact_and_severity_pass(self):
        prog = {"key": "immunefi:sample", "severities": ["Critical", "High", "Medium"], "impacts": SAMPLE_IMPACTS}
        pkg = package(self.tmp, "b", "immunefi", programme=prog, rep=immunefi_report())
        self.assertEqual(LP.severity_impact(pkg), ([], []))

    def test_impact_not_listed_or_severity_not_accepted(self):
        prog = {"key": "immunefi:sample", "severities": ["Critical", "High"], "impacts": SAMPLE_IMPACTS}
        pkg = package(self.tmp, "c", "immunefi", programme=prog, rep=immunefi_report(impact="Griefing of a sample kind", severity="Medium"))
        probs, _ = LP.severity_impact(pkg)
        self.assertTrue(any(p.startswith("impact:") for p in probs)); self.assertTrue(any(p.startswith("severity:") for p in probs))

    def test_impact_severity_pairs(self):
        prog = {"key": "immunefi:sample", "impacts": [{"impact": SAMPLE_IMPACTS[0], "severity": "Critical"}, {"impact": SAMPLE_IMPACTS[1], "severity": "Medium"}]}
        ok = package(self.tmp, "d", "immunefi", programme=prog, rep=immunefi_report(impact=SAMPLE_IMPACTS[1] + ".", severity="Medium"))
        self.assertEqual(LP.severity_impact(ok), ([], []))
        bad = package(self.tmp, "e", "immunefi", programme=prog, rep=immunefi_report(impact=SAMPLE_IMPACTS[1], severity="High"))
        self.assertTrue(any("lists this impact as Medium" in p for p in LP.severity_impact(bad)[0]))

    def test_hub_tiers_shape_gives_severities(self):
        prog = {"key": "hackenproof:sample", "tiers": [{"severity": "critical", "max": 1}, {"severity": "high", "max": 1}]}
        rep = report([("Severity", "**Severity:** Low")])
        probs, warns = LP.severity_impact(package(self.tmp, "f", "hackenproof", programme=prog, rep=rep))
        self.assertTrue(any("'low' is not a level" in p for p in probs)); self.assertNotIn(LP.IMPACT_NA, warns)

    def test_contest_levels_and_generic_line(self):
        pkg = package(self.tmp, "g", "code4rena", mode="practice", rep=report([("Risk", "Risk: Low")]))
        self.assertTrue(any("'low'" in p for p in LP.severity_impact(pkg)[0]))
        pkg = package(self.tmp, "h", "code4rena", mode="practice", rep=report([("Risk", "Risk: High")]))
        self.assertEqual(LP.severity_impact(pkg), ([], []))
        pkg = package(self.tmp, "i", "bounty-generic", programme={"key": "x"}, rep=report([("Severity claimed", "**Severity claimed:** <the program's own level name>")]))
        self.assertIn(LP.SEVERITY_NA, LP.severity_impact(pkg)[1])

    def test_layout_missing_box_live_problem_practice_warning(self):
        rep = immunefi_report(drop=("Proof of concept",))
        live = package(self.tmp, "j", "immunefi", programme={}, rep=rep)
        self.assertTrue(any("Proof of concept" in p for p in LP.layout_check(live, rep)[0]))
        prac = package(self.tmp, "k", "immunefi", mode="practice", rep=rep)
        probs, warns = LP.layout_check(prac, rep)
        self.assertEqual(probs, []); self.assertTrue(any("Proof of concept" in w for w in warns))
        self.assertEqual(LP.layout_check(live, immunefi_report()), ([], []))

    def test_cli_check_writes_warning_line_into_the_package(self):
        pkg = package(self.tmp, "m", "immunefi", programme={"key": "immunefi:sample"}, rep=immunefi_report())
        out = io.StringIO()
        with redirect_stdout(out): LP.main(["check", str(pkg)])
        self.assertIn("WARNING " + LP.IMPACT_NA, out.getvalue())
        self.assertIn("WARNING " + LP.IMPACT_NA, (pkg / "CHECK-WARNINGS.txt").read_text())


class HubBody(unittest.TestCase):
    def setUp(self): self.tmp = Path(tempfile.mkdtemp()); self.old = S.LP.check; S.LP.check = lambda pkg: []
    def tearDown(self): S.LP.check = self.old; shutil.rmtree(self.tmp)

    def test_warnings_and_platform_travel_report_unchanged(self):
        rep = immunefi_report()
        pkg = package(self.tmp / "sample-lantern", "z-01", "immunefi", programme={"key": "immunefi:sample"}, rep=rep)
        (pkg / "PROOF.md").write_text("    [PASS] test_sample() (gas: 1)\n")
        body, why = S.build(pkg, {}, mode_code=10, selected={"items": []})
        self.assertIsNone(why)
        self.assertEqual(body["platform"], "immunefi"); self.assertEqual(body["report_text"], rep)
        self.assertIn(S.WARN_HEAD, body["proof_text"]); self.assertIn("WARNING " + LP.IMPACT_NA, body["proof_text"])


if __name__ == "__main__":
    unittest.main()
