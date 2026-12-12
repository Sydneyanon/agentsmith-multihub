#!/usr/bin/env python3
"""Run one isolated agent with an ENFORCED token cap (TSK, 12 Dec 2026: "Future agent and reviewer runs must have
enforceable token caps, including independent review. No more uncapped reviewer runs.").

The agent is a non-interactive `claude -p` process streaming JSON with partial messages. This wrapper reads every event
as it arrives, keeps a running token count and kills the whole process tree as soon as the count reaches the cap minus
a safety margin. A dollar cap (--max-budget-usd) and a wall-clock limit (--max-seconds) are independent second stops.

Token count ("tokens", the same basis as the agent token figures reported earlier): the largest context any single
model request used (input + cache read + cache write) plus every output token. The cumulative processed total (every
request's full input, the billing basis) and the CLI's own dollar cost are recorded alongside.

When the kill can happen: at the start of every model request (message_start carries that request's full context) and
after every streamed message. The only way past the line is the request in flight when it was crossed: its context
was already sent, and its output is cut off by the kill. So the overshoot is at most one request's context growth plus
the output streamed before the next event; with Bash output capped at 30,000 characters and Read at its built-in limit,
that is normally well inside the 15k margin, but a turn with several large parallel tool results can exceed it. The
dollar cap is the hard backstop.

Isolation (v2, after Sentinel's review of v1):
- The CLI runs inside bubblewrap (tools/sandbox.agent_argv): only --root (read-write), /usr, the forge toolchain, the
  CLI binary, the CA bundle and DNS files exist; own PID namespace; a private empty HOME.
- Its environment is an allowlist (model API endpoint, proxy, CA bundle): none of the container's tokens or keys.
- Every Bash call is rewritten by the guard hook (tools/iso_guard.py) to run in a second sandbox with no network.
- Settings: only the user source, from the empty private HOME, plus the hook passed here; no project settings from the
  audited folder, no MCP servers, no saved session, no subagents.

Usage: capped_agent.py --root DIR --prompt-file F --cap-tokens N --model M --guard GUARD.py --out DIR
                       [--budget-usd X] [--margin N] [--max-seconds S] [--no-bash]
Writes OUT/stream.jsonl (raw events), OUT/stderr.txt, OUT/guard/guard.log, OUT/summary.json.
"""
import argparse, json, os, shutil, signal, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sandbox  # noqa: E402

CLAUDE = os.environ.get("CLAUDE_BIN") or shutil.which("claude") or "claude"
ENV_ALLOW = ["ANTHROPIC_BASE_URL", "HTTPS_PROXY", "https_proxy", "NO_PROXY", "no_proxy", "SSL_CERT_FILE",
             "NODE_EXTRA_CA_CERTS"]
ENV_SET = {"BASH_MAX_OUTPUT_LENGTH": "30000", "DISABLE_AUTOUPDATER": "1", "CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC": "1",
           "DISABLE_TELEMETRY": "1"}
REMOTE_TOKEN = "/home/claude/.claude/remote/.oauth_token"
ETC_RO = ["/etc/resolv.conf", "/etc/hosts", "/etc/ssl", "/etc/ca-certificates", "/etc/passwd", "/etc/group",
          "/etc/nsswitch.conf", "/etc/localtime"]


class Meter:
    def __init__(self):
        self.msgs = {}  # message id -> usage (max seen per field)

    def _put(self, mid, u):
        old = self.msgs.get(mid, {})
        self.msgs[mid] = {k: max(int(u.get(k) or 0), int(old.get(k) or 0)) for k in
                          ("input_tokens", "cache_read_input_tokens", "cache_creation_input_tokens", "output_tokens")}

    def add(self, ev):
        t = ev.get("type")
        if t == "assistant":
            m = ev.get("message") or {}
            if m.get("usage"):
                self._put(m.get("id") or f"anon{len(self.msgs)}", m["usage"])
        elif t == "stream_event":
            e = ev.get("event") or {}
            if e.get("type") == "message_start":
                m = e.get("message") or {}
                if m.get("usage"):
                    self._put(m.get("id") or f"anon{len(self.msgs)}", m["usage"])
                    self._last = m.get("id")
            elif e.get("type") == "message_delta" and e.get("usage") and getattr(self, "_last", None):
                self._put(self._last, e["usage"])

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
            "--include-partial-messages",
            "--max-budget-usd", str(a.budget_usd), "--strict-mcp-config", "--mcp-config", '{"mcpServers":{}}',
            "--setting-sources", "user", "--settings", json.dumps(settings), "--no-session-persistence",
            "--permission-mode", "dontAsk", "--allowedTools", *tools,
            "--disallowedTools", "WebFetch", "WebSearch", "Agent", "Task", "NotebookEdit"]


def sandboxed(a, cmd):
    """The CLI command wrapped in sandbox.agent_argv (see module docstring)."""
    claude_real = os.path.realpath(CLAUDE)
    cdir = os.path.dirname(claude_real)
    if os.path.basename(cdir) == "bin":
        cdir = os.path.dirname(cdir)
    ro = [cdir, os.path.dirname(os.path.realpath(a.guard))] + [p for p in ETC_RO if os.path.exists(p)]
    for k in ("SSL_CERT_FILE", "NODE_EXTRA_CA_CERTS"):
        if os.environ.get(k) and os.path.exists(os.environ[k]):
            ro.append(os.environ[k])
    env = {k: os.environ[k] for k in ENV_ALLOW if os.environ.get(k)}
    env.update(ENV_SET)
    files = [(REMOTE_TOKEN, REMOTE_TOKEN)] if os.path.isfile(REMOTE_TOKEN) else []   # cloud sessions sign the CLI in from this fixed path
    return sandbox.agent_argv([a.root, os.path.dirname(a.guard_log)], [claude_real] + cmd[1:], env, ro=ro, cwd=a.root,
                              files=files)


def run(a):
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(os.path.dirname(a.guard_log), exist_ok=True)
    prompt = open(a.prompt_file).read()
    limit = a.cap_tokens - a.margin
    meter, capped, timed_out, result = Meter(), False, False, {}
    t0 = time.time()
    err = open(os.path.join(a.out, "stderr.txt"), "w")
    argv = sandboxed(a, build_cmd(a, prompt))
    p = subprocess.Popen(argv, cwd=a.root, stdout=subprocess.PIPE, stderr=err, text=True, start_new_session=True,
                         env={"PATH": sandbox.PATH})

    def kill():
        try:
            os.killpg(p.pid, signal.SIGTERM)
            p.wait(10)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            try:
                os.killpg(p.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    timer = threading.Timer(a.max_seconds, lambda: (setattr(a, "_timed_out", True), kill()))
    timer.daemon = True
    timer.start()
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
                kill()
                break
    timer.cancel()
    timed_out = getattr(a, "_timed_out", False)
    try:
        p.wait(30)
    except subprocess.TimeoutExpired:
        kill()
    err.close()
    s = {"cap_tokens": a.cap_tokens, "kill_at": limit, "tokens": meter.tokens(), "processed_tokens": meter.processed(),
         "messages": len(meter.msgs), "capped": capped, "timed_out": timed_out, "exit": p.returncode,
         "seconds": round(time.time() - t0), "cost_usd": result.get("total_cost_usd"),
         "result_subtype": result.get("subtype"), "result": (result.get("result") or "")[:4000], "model": a.model}
    json.dump(s, open(os.path.join(a.out, "summary.json"), "w"), indent=1)
    print(json.dumps({k: s[k] for k in ("tokens", "processed_tokens", "capped", "timed_out", "cost_usd", "result_subtype")}))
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
    ap.add_argument("--max-seconds", type=int, default=3600)
    ap.add_argument("--no-bash", action="store_true")
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    a.root = os.path.realpath(a.root)
    a.out = os.path.realpath(a.out)
    a.guard = os.path.realpath(a.guard)
    a.guard_log = os.path.realpath(a.guard_log or os.path.join(a.out, "guard", "guard.log"))
    if a.cap_tokens <= a.margin:
        ap.error("cap must exceed margin")
    if os.path.dirname(a.guard_log).startswith(a.root + os.sep) or a.out.startswith(a.root + os.sep):
        ap.error("out and guard log must be outside root")
    if not sandbox.available():
        ap.error("bubblewrap (bwrap) is required: isolated runs never start unsandboxed")
    s = run(a)
    return 0 if not (s["capped"] or s["timed_out"]) else 3


if __name__ == "__main__":
    sys.exit(main())
