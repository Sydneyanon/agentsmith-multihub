#!/usr/bin/env python3
"""Run one isolated agent with an ENFORCED token cap (TSK, 12 Dec 2026: "Future agent and reviewer runs must have
enforceable token caps, including independent review. No more uncapped reviewer runs.").

The agent is a non-interactive `claude -p` process streaming JSON. This wrapper reads every assistant message as it
arrives, keeps a running token count and kills the process as soon as the count reaches the cap minus a safety margin.
A dollar cap (--max-budget-usd) is passed as a second, independent stop.

Token count ("tokens", the same basis as the agent token figures reported earlier): the largest context any single
message used (input + cache read + cache write) plus every output token. The cumulative processed total (every
message's full input, the billing basis) and the CLI's own dollar cost are recorded alongside.

Overshoot bound: the process is killed when the count reaches cap - margin, checked after every message, so the only
way past the cap is one message growing the count by more than the margin (default 15k tokens).

Isolation: the run sees only --root. Tools are limited to Read/Glob/Grep/Write/Edit/Bash (Bash optional), every call
passes the PreToolUse guard (--guard ROOT LOG), no MCP servers, no user or project settings, no saved session.

Usage: capped_agent.py --root DIR --prompt-file F --cap-tokens N --model M --guard GUARD.py --out DIR
                       [--budget-usd X] [--margin N] [--no-bash]
Writes OUT/stream.jsonl (raw events), OUT/summary.json (tokens, processed, cost, capped, exit, result text).
"""
import argparse, json, os, signal, subprocess, sys, time

CLAUDE = os.environ.get("CLAUDE_BIN", "claude")


class Meter:
    def __init__(self):
        self.msgs = {}  # message id -> usage (last seen)

    def add(self, ev):
        if ev.get("type") != "assistant":
            return
        m = ev.get("message") or {}
        u = m.get("usage")
        if u:
            self.msgs[m.get("id") or f"anon{len(self.msgs)}"] = u

    @staticmethod
    def ctx(u):
        return u.get("input_tokens", 0) + u.get("cache_read_input_tokens", 0) + u.get("cache_creation_input_tokens", 0)

    def tokens(self):
        us = list(self.msgs.values())
        return (max((self.ctx(u) for u in us), default=0)) + sum(u.get("output_tokens", 0) for u in us)

    def processed(self):
        return sum(self.ctx(u) + u.get("output_tokens", 0) for u in self.msgs.values())


def build_cmd(a, prompt):
    tools = ["Read", "Glob", "Grep", "Write", "Edit"] + ([] if a.no_bash else ["Bash"])
    settings = {"hooks": {"PreToolUse": [{"matcher": ".*", "hooks": [{"type": "command",
                "command": f"python3 {a.guard} {a.root} {a.guard_log}"}]}]}}
    return [CLAUDE, "-p", prompt, "--model", a.model, "--output-format", "stream-json", "--verbose",
            "--max-budget-usd", str(a.budget_usd), "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
            "--setting-sources", "project", "--settings", json.dumps(settings), "--no-session-persistence",
            "--permission-mode", "dontAsk", "--allowedTools", *tools,
            "--disallowedTools", "WebFetch", "WebSearch", "Agent", "Task", "NotebookEdit"]


def run(a):
    os.makedirs(a.out, exist_ok=True)
    prompt = open(a.prompt_file).read()
    limit = a.cap_tokens - a.margin
    meter, capped, result = Meter(), False, {}
    t0 = time.time()
    p = subprocess.Popen(build_cmd(a, prompt), cwd=a.root, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True,
                         start_new_session=True)
    with open(os.path.join(a.out, "stream.jsonl"), "w") as log:
        for line in p.stdout:
            log.write(line)
            try:
                ev = json.loads(line)
            except ValueError:
                continue
            meter.add(ev)
            if ev.get("type") == "result":
                result = ev
            if meter.tokens() >= limit and p.poll() is None and not result:
                capped = True
                os.killpg(p.pid, signal.SIGTERM)
                try:
                    p.wait(10)
                except subprocess.TimeoutExpired:
                    os.killpg(p.pid, signal.SIGKILL)
                break
    try:
        p.wait(30)
    except subprocess.TimeoutExpired:
        os.killpg(p.pid, signal.SIGKILL)
    s = {"cap_tokens": a.cap_tokens, "kill_at": limit, "tokens": meter.tokens(), "processed_tokens": meter.processed(),
         "messages": len(meter.msgs), "capped": capped, "exit": p.returncode, "seconds": round(time.time() - t0),
         "cost_usd": result.get("total_cost_usd"), "result_subtype": result.get("subtype"),
         "result": (result.get("result") or "")[:4000], "model": a.model}
    json.dump(s, open(os.path.join(a.out, "summary.json"), "w"), indent=1)
    print(json.dumps({k: s[k] for k in ("tokens", "processed_tokens", "capped", "cost_usd", "result_subtype")}))
    return s


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--prompt-file", required=True)
    ap.add_argument("--cap-tokens", type=int, required=True)
    ap.add_argument("--margin", type=int, default=15000)
    ap.add_argument("--model", required=True)
    ap.add_argument("--guard", required=True)
    ap.add_argument("--guard-log", default=None)
    ap.add_argument("--budget-usd", type=float, default=5.0)
    ap.add_argument("--no-bash", action="store_true")
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    a.root = os.path.realpath(a.root)
    a.guard_log = a.guard_log or os.path.join(a.out, "guard.log")
    if a.cap_tokens <= a.margin:
        ap.error("cap must exceed margin")
    s = run(a)
    return 0 if not s["capped"] else 3


if __name__ == "__main__":
    sys.exit(main())
