import sys, tempfile, unittest
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import judging_rules as JR


class JudgingRules(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp()); (self.d / "platform").mkdir()
        page = b"> For the complete documentation index, see x\n\n# Severity\n\n* 3 - High: assets stolen.\n\n---\n\n# Agent Instructions\nGET ...\n"
        (self.d / "platform/code4rena.md").write_text(JR.build_code4rena([("https://docs.code4rena.com/x.md", page)], "2026-12-11"))
        self.readme = self.d / "README.md"
        self.readme.write_text("# A\n## Publicly Known Issues\n\n### Fill rounding\nMay have valid issues if severe loss is shown.\n## Next\nother\n")

    def rules(self, text):
        p = self.d / "code4rena-2099-01-x.md"; p.write_text(text); return p

    def test_platform_file_has_no_banner_or_footer(self):
        t = (self.d / "platform/code4rena.md").read_text()
        self.assertIn("3 - High: assets stolen.", t); self.assertNotIn("Agent Instructions", t); self.assertNotIn("documentation index", t)

    def test_good_file_passes(self):
        good = "### Fill rounding\nMay have valid issues if severe loss is shown.\n\n# Severity\n\n* 3 - High: assets stolen.\n"
        self.assertEqual(JR.check(self.rules(good), self.readme, self.d / "platform"), [])

    def test_memory_text_and_missing_parts_fail(self):
        probs = JR.check(self.rules("## Severity (FROM MEMORY)\n- High: stolen\n"), self.readme, self.d / "platform")
        self.assertTrue(any("from memory" in p for p in probs))
        self.assertTrue(any("missing Code4rena's verbatim text" in p for p in probs))
        self.assertTrue(any("known-issues line not copied" in p for p in probs))

    def test_known_issue_section_bounds(self):
        self.assertEqual(JR.known_issue_lines(self.readme.read_text()), ["### Fill rounding", "May have valid issues if severe loss is shown."])

    def test_real_platform_file_is_current(self):
        t = (HE / "validity-gate/rules/platform/code4rena.md").read_text()
        self.assertIn("substantively distinct or higher-severity attack path", t)
        self.assertNotIn("Agent Instructions", t)


if __name__ == "__main__":
    unittest.main()
