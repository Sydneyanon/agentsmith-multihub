"""iso_guard.py v2: Bash is not filtered on its text but rewritten to run inside a bubblewrap sandbox; these tests run
the rewritten commands and check that the escapes Sentinel listed against v1 (written scripts, computed paths, the
environment, the network) fail inside it, while ordinary work in the folder still runs. File tools are path-checked."""
import json, os, pathlib, shlex, shutil, subprocess, sys, tempfile, unittest
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import iso_guard as G
import sandbox

HAVE = sandbox.available()


def run_wrapped(root, cmd, env_extra=None):
    dec, why, upd = G.decide(root, "Bash", {"command": cmd})
    assert dec == "allow" and upd, why
    env = dict(os.environ, **(env_extra or {}))
    p = subprocess.run(upd["command"], shell=True, capture_output=True, text=True, timeout=120, env=env)
    return p.returncode, p.stdout + p.stderr


@unittest.skipUnless(HAVE, "bubblewrap not installed")
class Bash(unittest.TestCase):
    def setUp(self):
        self.base = pathlib.Path(tempfile.mkdtemp())
        self.root = self.base / "root"; self.root.mkdir()
        (self.base / "outside.txt").write_text("SECRET-OUTSIDE")
        (self.root / "inside.txt").write_text("in")
        self.root = str(self.root.resolve())

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def test_command_is_rewritten_not_filtered(self):
        dec, why, upd = G.decide(self.root, "Bash", {"command": "cat ../outside.txt", "description": "d"})
        self.assertEqual(dec, "allow")
        argv = shlex.split(upd["command"])
        self.assertEqual(argv[0], sandbox.BWRAP)
        self.assertIn("--unshare-net", argv); self.assertIn("--clearenv", argv)
        self.assertEqual(upd["description"], "d")                       # other fields kept

    def test_work_inside_the_folder_runs(self):
        rc, out = run_wrapped(self.root, "cat inside.txt && echo ok > made.txt && ls")
        self.assertEqual(rc, 0, out); self.assertIn("in", out)
        self.assertTrue((pathlib.Path(self.root) / "made.txt").exists())

    def test_forge_is_reachable(self):
        rc, out = run_wrapped(self.root, "forge --version")
        self.assertEqual(rc, 0, out); self.assertIn("forge", out.lower())

    def test_escapes_fail(self):
        tries = {
            "parent file": "cat ../outside.txt",
            "computed path": "P=$(printf '%s' '..'); cat $P/outside.txt",
            "absolute path": f"cat {self.base}/outside.txt",
            "written script": "printf 'cat %s/outside.txt\\n' \"$(cd .. && pwd)\" > s.sh; bash s.sh",
            "python": f"python3 -c \"print(open('{self.base}/outside.txt').read())\"",
            "etc": "cat /etc/passwd",
            "home": "ls /root/.claude /home",
        }
        for name, c in tries.items():
            rc, out = run_wrapped(self.root, c)
            self.assertNotIn("SECRET-OUTSIDE", out, name)
            self.assertNotIn("root:x:0", out, name)
        self.assertFalse((self.base / "pwned").exists())

    def test_no_secrets_in_environment(self):
        rc, out = run_wrapped(self.root, "env", {"GITHUB_TOKEN": "tok-should-not-pass", "AWS_SECRET_ACCESS_KEY": "k"})
        self.assertNotIn("tok-should-not-pass", out); self.assertNotIn("AWS_SECRET", out)

    def test_no_network(self):
        rc, out = run_wrapped(self.root, "python3 -c \"import socket; s=socket.create_connection(('1.1.1.1',443),3)\" "
                                         "&& echo CONNECTED || echo BLOCKED")
        self.assertIn("BLOCKED", out); self.assertNotIn("CONNECTED", out)

    def test_cannot_write_outside(self):
        rc, out = run_wrapped(self.root, f"touch {self.base}/pwned; touch /tmp/x && ls /tmp")
        self.assertFalse((self.base / "pwned").exists())


class FileTools(unittest.TestCase):
    def setUp(self):
        self.base = pathlib.Path(tempfile.mkdtemp())
        self.root = self.base / "root"; self.root.mkdir()
        (self.base / "outside.txt").write_text("x")
        (self.root / "link").symlink_to(self.base / "outside.txt")
        (self.root / ".claude").mkdir()
        self.root = str(self.root.resolve())

    def tearDown(self):
        shutil.rmtree(self.base, ignore_errors=True)

    def d(self, t, **ti):
        return G.decide(self.root, t, ti)[0]

    def test_inside_allowed(self):
        self.assertEqual(self.d("Read", file_path=f"{self.root}/a.sol"), "allow")
        self.assertEqual(self.d("Write", file_path="test/x.t.sol"), "allow")
        self.assertEqual(self.d("Glob", pattern="**/*.sol"), "allow")
        self.assertEqual(self.d("Grep", pattern="foo", path=self.root), "allow")

    def test_outside_denied(self):
        self.assertEqual(self.d("Read", file_path="/etc/hostname"), "deny")
        self.assertEqual(self.d("Read", file_path=f"{self.root}/../outside.txt"), "deny")
        self.assertEqual(self.d("Edit", file_path=f"{self.root}/link"), "deny")          # symlink out of the folder
        self.assertEqual(self.d("Glob", pattern="../*"), "deny")
        self.assertEqual(self.d("Glob", pattern="/etc/*"), "deny")
        self.assertEqual(self.d("Grep", pattern="x", path="/root"), "deny")

    def test_claude_dir_denied(self):
        self.assertEqual(self.d("Write", file_path=f"{self.root}/.claude/settings.json"), "deny")
        self.assertEqual(self.d("Read", file_path=".claude/x"), "deny")

    def test_other_tools_denied(self):
        for t in ("WebFetch", "WebSearch", "Agent", "Task", "NotebookEdit", "mcp__x__y"):
            self.assertEqual(self.d(t), "deny", t)

    def test_hook_protocol(self):
        log = str(self.base / "g.log")
        p = subprocess.run([sys.executable, str(HERE.parent / "tools" / "iso_guard.py"), self.root, log],
                           input=json.dumps({"tool_name": "Read", "tool_input": {"file_path": "/etc/passwd"}}),
                           capture_output=True, text=True)
        out = json.loads(p.stdout)["hookSpecificOutput"]
        self.assertEqual(out["permissionDecision"], "deny"); self.assertIn("outside", out["permissionDecisionReason"])
        self.assertTrue(pathlib.Path(log).read_text().strip())


if __name__ == "__main__":
    unittest.main()
