"""Pre-hunt check (11 Dec 2026): build, contest tests, one working testbed, isolate off; replays both ways."""
import os, shutil, sys, tempfile, unittest
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import preflight as PF
import live_package as LP


class Toml(unittest.TestCase):
    def test_isolate_off_added_once(self):
        d = Path(tempfile.mkdtemp()); t = d / "foundry.toml"
        t.write_text("[profile.default]\nsrc = 'src'\n")
        self.assertTrue(PF.set_isolate_off(t)); self.assertFalse(PF.set_isolate_off(t))
        self.assertEqual(t.read_text().count("isolate = false"), 1)

    def test_existing_isolate_key_left_alone(self):
        d = Path(tempfile.mkdtemp()); t = d / "foundry.toml"
        t.write_text("[profile.default]\nisolate = true\n")
        self.assertFalse(PF.set_isolate_off(t)); self.assertIn("isolate = true", t.read_text())


class Parsing(unittest.TestCase):
    def test_results_and_isolate_differences(self):
        off = "[PASS] test_a() (gas: 1)\n[PASS] test_b() (gas: 1)\n"
        on = "[FAIL: cleared] test_a() (gas: 1)\n[PASS] test_b() (gas: 1)\n"
        self.assertEqual(PF.results(on), {"test_a": "FAIL", "test_b": "PASS"})
        self.assertEqual(LP.isolate_differs(off, on), ["test_a"])


class NotFoundry(unittest.TestCase):
    def test_hardhat_contest_is_not_stopped(self):
        c, r = Path(tempfile.mkdtemp()), Path(tempfile.mkdtemp())
        (c / "hardhat.config.ts").write_text("")
        rep = PF.preflight(c, r)
        self.assertEqual(rep["framework"], "not foundry"); self.assertIsNone(rep["stop"])


@unittest.skipUnless(shutil.which("forge") and os.environ.get("PREFLIGHT_FORGE_TEST"), "needs forge and PREFLIGHT_FORGE_TEST=1")
class WithForge(unittest.TestCase):
    def test_broken_build_stops(self):
        c, r = Path(tempfile.mkdtemp()), Path(tempfile.mkdtemp())
        (c / "src").mkdir(); (c / "foundry.toml").write_text("[profile.default]\n")
        (c / "src" / "B.sol").write_text("contract Broken {")
        self.assertIn("does not build", PF.preflight(c, r)["stop"])


if __name__ == "__main__":
    unittest.main()
