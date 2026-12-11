"""Tell the hub where tonight's hunt is, so TSK sees it live on the Today page (TSK, 9 Dec 2026: "live animated data").
  python3 hunt-engine/tools/hub_progress.py --run <run_key> --target "<name>" --platform <Code4rena|Sherlock|...> --stage <stage> \\
      --message "<one short line>" [--mode practice|live (default: what MODE.json says)] [--claims N] [--proven N] [--certain N] [--probable N] [--leads N]
      [--tokens N] [--files-done N] [--files-total N] [--next-run <ISO time>]
Stages: pick prepare hunt chain prove harm gate seal grade learn done stopped.
The message is a status line, NEVER a finding: stage, counts and file or step names only. No bug description, no function
named as vulnerable, no severity of a specific claim (reports hold unsubmitted bugs; this line is shown on a dashboard).
It never stops a hunt: if the hub is unreachable, refuses, or the feed is not installed yet, it says so and exits 0.
Needs HUB_URL (or COUNCIL_API_URL) and COUNCIL_TOKEN; the token is never printed."""
import sys, os, re, json, time, urllib.request, urllib.error

STAGES = ("pick", "prepare", "hunt", "chain", "prove", "harm", "gate", "seal", "grade", "learn", "done", "stopped")
COUNTS = ("claims", "proven", "certain", "probable", "leads", "tokens")

def default_mode():
    """without --mode: live only if MODE.json says live (10 Dec 2026: a forgotten flag never shows a live run as practice)"""
    try:
        with open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "MODE.json")) as fh:
            return "live" if (json.loads(fh.read()) or {}).get("mode") == "live" else "practice"
    except (OSError, ValueError, AttributeError):
        return "practice"

def body_from(argv):
    def val(flag):
        return argv[argv.index(flag) + 1] if flag in argv and argv.index(flag) + 1 < len(argv) else None
    run, stage, msg = val("--run"), val("--stage"), val("--message")
    if not run or not stage or not msg: raise ValueError("--run, --stage and --message are required")
    run = re.sub(r"[^a-z0-9._-]+", "-", run.lower()).strip("-.")[:120]
    if len(run) < 3: raise ValueError("--run is too short")
    if stage not in STAGES: raise ValueError(f"--stage must be one of: {' '.join(STAGES)}")
    b = {"run_key": run, "target": (val("--target") or run)[:120], "platform": (val("--platform") or "unknown")[:40],
         "mode": val("--mode") or default_mode(), "stage": stage, "message": " ".join(msg.split())[:200]}
    if b["mode"] not in ("practice", "live"): raise ValueError("--mode must be practice or live")
    counts = {k: int(val("--" + k)) for k in COUNTS if val("--" + k) is not None}
    if any(v < 0 for v in counts.values()): raise ValueError("counts cannot be negative")
    if counts: b["counts"] = counts
    for flag, key in (("--files-done", "files_done"), ("--files-total", "files_total")):
        if val(flag) is not None: b[key] = max(0, int(val(flag)))
    if val("--next-run"): b["next_run_at"] = val("--next-run")
    return b

def main(argv):
    try: body = body_from(argv)
    except ValueError as e:
        print(f"progress not sent: {e}"); return 0
    url, tok = os.environ.get("HUB_URL") or os.environ.get("COUNCIL_API_URL"), os.environ.get("COUNCIL_TOKEN")
    if not url or not tok:
        print("progress not sent: HUB_URL/COUNCIL_API_URL or COUNCIL_TOKEN is not set"); return 0
    req = urllib.request.Request(url.rstrip("/") + "/v1/council/participant/hunt-progress", data=json.dumps(body).encode(), method="POST",
                                 headers={"authorization": "Bearer " + tok, "content-type": "application/json"})
    # the hub's database sleeps when idle and takes up to ~25 s to wake (fly.hub.toml): wait long enough, and try once
    # more after a timeout or a 5xx (11 Dec 2026, GTE: several progress lines timed out at 15 s)
    for attempt in (1, 2):
        try:
            with urllib.request.urlopen(req, timeout=45) as r: r.read(); print(f"progress sent: {body['stage']} · {body['message']}")
            return 0
        except urllib.error.HTTPError as e:
            if e.code >= 500 and attempt == 1: time.sleep(10); continue
            print("progress not sent: the hub has no live hunt feed yet (404)" if e.code == 404 else f"progress not sent: HTTP {e.code} {e.read()[:160].decode(errors='replace')}")
            return 0
        except OSError as e:
            if attempt == 1: time.sleep(10); continue
            print(f"progress not sent: hub unreachable ({type(e).__name__})")
    return 0

if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
