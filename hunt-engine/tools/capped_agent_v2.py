#!/usr/bin/env python3
"""Capped agent runner v2 (candidate after rescue pilot R1; v1 stays frozen and unchanged).

R1 showed v1's only stop, a cap on the largest single context, kills an agent that reads large real contracts before
Claude Code's own compaction can ever run (all 7 R1 runs stopped at the context line, none at the dollar cap).
v2 changes what is capped, not the isolation (same sandbox, guard, environment allowlist and settings as v1):

- Primary stop: total spend. The CLI's own --max-budget-usd (it ends the run cleanly and reports its cost), and a
  runner-side cap on processed tokens (every request's full input + output, the billing basis) as a backstop.
- Compaction is allowed and pinned: CLAUDE_CODE_AUTO_COMPACT_WINDOW (and optionally CLAUDE_AUTOCOMPACT_PCT_OVERRIDE)
  are set inside the sandbox so the agent compacts at a known context size instead of being killed there.
- Peak context is only a high safety backstop (--peak-backstop), well above the compaction point.
- Recorded: peak context, processed tokens, output tokens, number of model requests, tool calls, compaction events
  (compact_boundary), seconds, the CLI's reported cost, and which stop (if any) ended the run.

Usage: capped_agent_v2.py --root DIR --prompt-file F --model M --guard GUARD.py --out DIR
          --budget-usd X --cap-processed N --cap-new N --price in,cw,cr,out [--est-factor F] [--peak-backstop N] [--compact-window N] [--compact-pct P]
          [--max-seconds S] [--no-bash]
"""
import argparse, json, os, signal, subprocess, sys, threading, time

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import capped_agent as v1  # noqa: E402  (frozen v1: sandbox, command line, meter)
import sandbox  # noqa: E402


class Meter2(v1.Meter):
    def __init__(self):
        super().__init__()
        self.compactions, self.tool_calls = 0, 0

    def add(self, ev):
        super().add(ev)
        if ev.get("type") == "system" and ev.get("subtype") == "compact_boundary":
            self.compactions += 1
        if ev.get("type") == "assistant":
            for b in (ev.get("message") or {}).get("content") or []:
                if isinstance(b, dict) and b.get("type") == "tool_use":
                    self.tool_calls += 1

    def peak(self):
        return max((self.ctx(u) for u in self.msgs.values()), default=0)

    def output(self):
        return sum(u.get("output_tokens", 0) for u in self.msgs.values())

    def new_tokens(self):
        # tokens the model newly read or wrote: uncached input + cache writes + output. Cache re-reads excluded.
        # Under compaction this, not peak + output, is what grows with real spend.
        return sum(u.get("input_tokens", 0) + u.get("cache_creation_input_tokens", 0) + u.get("output_tokens", 0)
                   for u in self.msgs.values())

    def est_usd(self, price):
        # price = (input, cache_write_5m, cache_read, output) in $/MTok. An estimate; the CLI's own figure wins.
        i, w, r, o = price
        return round(sum(u.get("input_tokens", 0) * i + u.get("cache_creation_input_tokens", 0) * w +
                         u.get("cache_read_input_tokens", 0) * r + u.get("output_tokens", 0) * o
                         for u in self.msgs.values()) / 1e6, 4)


def run(a):
    os.makedirs(a.out, exist_ok=True)
    os.makedirs(os.path.dirname(a.guard_log), exist_ok=True)
    env_extra = {}
    if a.compact_window:
        env_extra["CLAUDE_CODE_AUTO_COMPACT_WINDOW"] = str(a.compact_window)
    if a.compact_pct:
        env_extra["CLAUDE_AUTOCOMPACT_PCT_OVERRIDE"] = str(a.compact_pct)
    saved = dict(v1.ENV_SET)
    v1.ENV_SET.update(env_extra)
    try:
        a.cap_tokens, a.margin = a.peak_backstop, 0  # v1.build_cmd/sandboxed read only budget, model, guard, root
        argv = v1.sandboxed(a, v1.build_cmd(a, open(a.prompt_file).read()))
    finally:
        v1.ENV_SET.clear(); v1.ENV_SET.update(saved)
    meter, stop, result = Meter2(), None, {}
    t0 = time.time()
    err = open(os.path.join(a.out, "stderr.txt"), "w")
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
            if p.poll() is None and not result:
                if meter.processed() >= a.cap_processed:
                    stop = "processed_cap"
                elif a.cap_new and meter.new_tokens() >= a.cap_new:
                    stop = "new_tokens_cap"
                elif a.price and meter.est_usd(a.price) * a.est_factor >= a.budget_usd:
                    stop = "est_usd_cap"     # backstop if the CLI's own dollar cap does not fire; the estimate
                    #                          ran 22% under the CLI's cost on a real run, hence est_factor
                elif meter.peak() >= a.peak_backstop:
                    stop = "peak_backstop"
                if stop:
                    kill()
                    break
    timer.cancel()
    if getattr(a, "_timed_out", False):
        stop = stop or "timeout"
    try:
        p.wait(30)
    except subprocess.TimeoutExpired:
        kill()
    err.close()
    sub = result.get("subtype")
    if not stop and sub and sub != "success":
        stop = "cli_" + sub          # e.g. cli_error_max_budget_usd: the CLI's own dollar cap ended it cleanly
    s = {"runner": "v2", "budget_usd": a.budget_usd, "est_factor": a.est_factor, "cap_processed": a.cap_processed, "cap_new": a.cap_new,
         "peak_backstop": a.peak_backstop, "price": a.price, "new_tokens": meter.new_tokens(),
         "est_usd": meter.est_usd(a.price) if a.price else None,
         "compact_window": a.compact_window, "compact_pct": a.compact_pct,
         "stop": stop, "peak_context": meter.peak(), "output_tokens": meter.output(),
         "tokens_v1_basis": meter.tokens(), "processed_tokens": meter.processed(), "requests": len(meter.msgs),
         "tool_calls": meter.tool_calls, "compactions": meter.compactions, "exit": p.returncode,
         "seconds": round(time.time() - t0), "cost_usd": result.get("total_cost_usd"), "result_subtype": sub,
         "result": (result.get("result") or "")[:4000], "model": a.model}
    json.dump(s, open(os.path.join(a.out, "summary.json"), "w"), indent=1)
    print(json.dumps({k: s[k] for k in ("stop", "peak_context", "new_tokens", "processed_tokens", "compactions",
                                         "cost_usd", "est_usd")}))
    return s


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--root", required=True)
    ap.add_argument("--prompt-file", required=True)
    ap.add_argument("--model", required=True)
    ap.add_argument("--guard", required=True)
    ap.add_argument("--guard-log", default=None)
    ap.add_argument("--budget-usd", type=float, required=True)
    ap.add_argument("--cap-processed", type=int, required=True)
    ap.add_argument("--cap-new", type=int, required=True, help="cap on new tokens (uncached input + cache writes + output)")
    ap.add_argument("--price", required=True, help="in,cache_write,cache_read,out in $/MTok for the usage-based estimate")
    ap.add_argument("--est-factor", type=float, default=1.3, help="multiplier on the usage estimate before comparing it with --budget-usd")
    ap.add_argument("--peak-backstop", type=int, default=400_000)
    ap.add_argument("--compact-window", type=int, default=None)
    ap.add_argument("--compact-pct", type=int, default=None)
    ap.add_argument("--max-seconds", type=int, default=5400)
    ap.add_argument("--no-bash", action="store_true")
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    a.price = tuple(float(x) for x in a.price.split(",")) if a.price else None
    if a.price and len(a.price) != 4:
        ap.error("--price needs four numbers")
    a.root, a.out, a.guard = os.path.realpath(a.root), os.path.realpath(a.out), os.path.realpath(a.guard)
    a.guard_log = os.path.realpath(a.guard_log or os.path.join(a.out, "guard", "guard.log"))
    if a.compact_window and a.compact_window >= a.peak_backstop:
        ap.error("the compaction window must be below the peak backstop")
    if os.path.dirname(a.guard_log).startswith(a.root + os.sep) or a.out.startswith(a.root + os.sep):
        ap.error("out and guard log must be outside root")
    if not sandbox.available():
        ap.error("bubblewrap (bwrap) is required: isolated runs never start unsandboxed")
    s = run(a)
    return 0 if not s["stop"] else 3


if __name__ == "__main__":
    sys.exit(main())
