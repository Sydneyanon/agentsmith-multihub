"""history_pack.py: only ancestors of the scope commit, in-scope source only, never a later fix."""
import subprocess, sys, tempfile, unittest, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "tools"))
import history_pack as H


def g(d, *a):
    subprocess.run(["git", "-C", str(d), "-c", "user.name=t", "-c", "user.email=t@t", "-c", "commit.gpgsign=false", *a], check=True, capture_output=True)


class T(unittest.TestCase):
    def repo(self):
        d = pathlib.Path(tempfile.mkdtemp()); g(d, "init", "-q")
        def commit(files, msg):
            for p, t in files.items(): (d / p).parent.mkdir(parents=True, exist_ok=True); (d / p).write_text(t)
            g(d, "add", "-A"); g(d, "commit", "-q", "-m", msg)
            return subprocess.run(["git", "-C", str(d), "rev-parse", "HEAD"], capture_output=True, text=True).stdout.strip()
        commit({"src/Vault.sol": "require(ok);\nx=1;\n"}, "vault")
        scope = commit({"src/Vault.sol": "x=1;\n", "test/Vault.t.sol": "SECRETTEST\n"}, "simplify withdraw")
        commit({"src/Vault.sol": "require(ok);\nx=1;\n"}, "FIX-AFTER-CONTEST restore the check")
        return d, scope

    def test_only_ancestors_and_source(self):
        d, scope = self.repo()
        text, n = H.pack(d, scope)
        self.assertEqual(n, 2)
        self.assertIn("simplify withdraw", text); self.assertIn("-require(ok);", text)
        self.assertNotIn("FIX-AFTER-CONTEST", text); self.assertNotIn("SECRETTEST", text)

    def test_missing_commit_refused_and_single_commit_is_none(self):
        d, scope = self.repo()
        with self.assertRaises(SystemExit): H.pack(d, "0" * 40)
        first = subprocess.run(["git", "-C", str(d), "rev-list", "--max-parents=0", "HEAD"], capture_output=True, text=True).stdout.strip()
        text, _ = H.pack(d, first)
        self.assertTrue(text.startswith("HISTORY: none"))

    def test_path_filter(self):
        d, scope = self.repo()
        self.assertTrue(H.pack(d, scope, roots=["contracts"])[0].startswith("HISTORY: none"))


if __name__ == "__main__":
    unittest.main()
