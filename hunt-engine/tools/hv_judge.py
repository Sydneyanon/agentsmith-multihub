#!/usr/bin/env python3
"""Independent model judge for harm_verifier_v2 (TSK, 12 Dec 2026: "a separate reviewer examines every proposed
VERIFIED finding. Anything questionable goes to human review, never automatic acceptance").

Runs one capped, isolated agent (tools/capped_agent.py: bubblewrap sandbox, no network for tools, no keys, enforced
token cap) on the evidence pack the verifier wrote. The agent reads the pack and writes PACK/judge.json. The verifier
accepts only an exact {"decision": "CONFIRM"} from an uncapped run; anything else is HUMAN_REVIEW.

Usage: hv_judge.py --pack DIR [--model fable] [--cap-tokens 60000] [--margin 12000] [--budget-usd 3] [--max-seconds 1200]
Writes PACK/judge.json (by the agent) and PACK.run/ (the runner's stream, guard log and summary.json).
"""
import argparse, hashlib, os, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))
PROMPT = os.path.join(HERE, "hv_judge_prompt.txt")
PROMPT_SHA256 = "25dcb610d079b188dd82908eebeee4b875a33b20157dd7772c76cfb155a26c0b"   # pinned; changing the prompt is a new version


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--pack", required=True)
    ap.add_argument("--model", default="fable")
    ap.add_argument("--cap-tokens", type=int, default=60000)
    ap.add_argument("--margin", type=int, default=12000)
    ap.add_argument("--budget-usd", type=float, default=3.0)
    ap.add_argument("--max-seconds", type=int, default=1200)
    a = ap.parse_args(argv)
    pack = os.path.abspath(a.pack)
    raw = open(PROMPT, "rb").read()
    if PROMPT_SHA256 and hashlib.sha256(raw).hexdigest() != PROMPT_SHA256:
        print("ERROR: judge prompt does not match its pinned sha256", file=sys.stderr)
        return 2
    if os.path.exists(os.path.join(pack, "judge.json")):
        os.remove(os.path.join(pack, "judge.json"))
    run = pack + ".run"
    os.makedirs(run, exist_ok=True)
    pf = os.path.join(run, "prompt.txt")
    open(pf, "w").write(raw.decode().replace("{PACK}", pack))
    p = subprocess.run([sys.executable, os.path.join(HERE, "capped_agent.py"), "--root", pack, "--prompt-file", pf,
                        "--cap-tokens", str(a.cap_tokens), "--margin", str(a.margin), "--model", a.model,
                        "--guard", os.path.join(HERE, "iso_guard.py"), "--guard-log", os.path.join(run, "guard.jsonl"),
                        "--budget-usd", str(a.budget_usd), "--max-seconds", str(a.max_seconds), "--no-bash",
                        "--out", run], capture_output=True, text=True)
    open(os.path.join(run, "runner.txt"), "w").write(p.stdout[-4000:] + "\n" + p.stderr[-4000:])
    return 0 if p.returncode == 0 and os.path.isfile(os.path.join(pack, "judge.json")) else 1


if __name__ == "__main__":
    sys.exit(main())
