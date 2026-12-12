"""capped_agent.py: the token cap is enforced (the process is killed), not requested. Uses a fake `claude` binary."""
import json, os, pathlib, sys, tempfile, time, unittest
HERE = pathlib.Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent / "tools"))
import capped_agent as CA

FAKE = r'''#!/usr/bin/env python3
import json, sys, time
n = int(__import__("os").environ.get("FAKE_STEPS", "50"))
for i in range(n):
    # each message: context grows by 10k, 1k output; the same message id is streamed twice (dedupe check)
    u = {"input_tokens": 10, "cache_read_input_tokens": 10000 * (i + 1), "cache_creation_input_tokens": 0, "output_tokens": 1000}
    for _ in range(2):
        print(json.dumps({"type": "assistant", "message": {"id": f"m{i}", "usage": u}}), flush=True)
    time.sleep(0.05)
print(json.dumps({"type": "result", "subtype": "success", "result": "done", "total_cost_usd": 0.01}), flush=True)
'''


class Cap(unittest.TestCase):
    def setUp(self):
        self.d = pathlib.Path(tempfile.mkdtemp())
        fb = self.d / "fakeclaude"; fb.write_text(FAKE); fb.chmod(0o755)
        CA.CLAUDE = str(fb)
        (self.d / "root").mkdir(); (self.d / "p.txt").write_text("task")

    def args(self, cap, margin=15000):
        return ["--root", str(self.d / "root"), "--prompt-file", str(self.d / "p.txt"), "--cap-tokens", str(cap),
                "--margin", str(margin), "--model", "opus", "--guard", "/dev/null", "--out", str(self.d / "out")]

    def test_run_is_killed_at_the_cap(self):
        rc = CA.main(self.args(100000))
        s = json.loads((self.d / "out" / "summary.json").read_text())
        self.assertEqual(rc, 3); self.assertTrue(s["capped"])
        self.assertLessEqual(s["tokens"], 100000)            # never past the cap
        self.assertGreaterEqual(s["tokens"], 85000)          # stopped at cap - margin
        self.assertIsNone(s["result_subtype"])               # the agent never finished

    def test_run_under_the_cap_finishes(self):
        os.environ["FAKE_STEPS"] = "3"
        try:
            rc = CA.main(self.args(100000))
        finally:
            del os.environ["FAKE_STEPS"]
        s = json.loads((self.d / "out" / "summary.json").read_text())
        self.assertEqual((rc, s["capped"], s["result_subtype"]), (0, False, "success"))
        self.assertEqual(s["tokens"], 30010 + 3000)          # max context + all output, duplicates counted once
        self.assertEqual(s["processed_tokens"], 10010 + 20010 + 30010 + 3000)

    def test_command_is_isolated(self):
        a = type("A", (), dict(no_bash=True, guard="/g.py", root="/r", guard_log="/l", model="opus", budget_usd=1.5))()
        cmd = CA.build_cmd(a, "x")
        self.assertIn("--strict-mcp-config", cmd); self.assertIn("--no-session-persistence", cmd)
        self.assertNotIn("Bash", cmd[cmd.index("--allowedTools"):cmd.index("--disallowedTools")])
        self.assertEqual(cmd[cmd.index("--max-budget-usd") + 1], "1.5")
        self.assertIn("python3 /g.py /r /l", cmd[cmd.index("--settings") + 1])


if __name__ == "__main__":
    unittest.main()
