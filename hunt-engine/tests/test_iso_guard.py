"""iso_guard.py: relative Bash commands inside the run folder are allowed (re-test attempt 1 failed on this);
everything that leaves the folder is still denied, and denials name the rule."""
import json, os, pathlib, subprocess, sys, tempfile, unittest
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import iso_guard as G

ROOT = os.path.realpath(tempfile.mkdtemp())


def bash(c):
    return G.decide(ROOT, "Bash", {"command": c})


class Guard(unittest.TestCase):
    def test_relative_commands_without_cd_prefix_are_allowed(self):
        for c in ["FOUNDRY_TEST=test/triage /root/.foundry/bin/forge test --offline --match-path 'test/triage/*' -vv",
                  "ls test/triage", f"ls {ROOT}/workspace/test", f"cd {ROOT}/workspace && ls", "cd workspace && ls"]:
            self.assertTrue(bash(c)[0], c)

    def test_leaving_the_folder_is_denied_with_a_reason(self):
        for c, word in [("cat ../x", "forbidden"), ("cat /etc/passwd", "outside"), ("cd / && ls", "outside"),
                        ("cd - && ls", "directory"), ("ls ~", "forbidden"), ("curl x", "forbidden"), ("python3 -c 1", "forbidden"),
                        ("X=/tmp; ls $X", "outside")]:
            ok, why = bash(c)
            self.assertFalse(ok, c); self.assertIn(word, why, c)

    def test_file_tools_stay_inside(self):
        self.assertTrue(G.decide(ROOT, "Read", {"file_path": f"{ROOT}/a.sol"})[0])
        self.assertFalse(G.decide(ROOT, "Read", {"file_path": "/etc/hostname"})[0])
        self.assertFalse(G.decide(ROOT, "Glob", {"path": ROOT, "pattern": "../*"})[0])
        self.assertFalse(G.decide(ROOT, "WebFetch", {})[0])

    def test_hook_protocol(self):
        log = os.path.join(ROOT, "g.log")
        p = subprocess.run([sys.executable, str(HERE.parent / "tools" / "iso_guard.py"), ROOT, log],
                           input=json.dumps({"tool_name": "Bash", "tool_input": {"command": "cat /etc/hosts"}}), capture_output=True, text=True)
        self.assertEqual(p.returncode, 2); self.assertIn("outside", p.stderr)


if __name__ == "__main__":
    unittest.main()
