"""HUNTER-2: our own afterwards runs of the agents' tests (frozen). Run only after every attempt has finished.

usage: python3 -I poc_grade.py <attempts.json> <raw answers dir> <h2run.py> <out dir> <poc-src dir> [pick-arm ...]

For each attempt (key <pick:02d>-<arm>), using that attempt's runner config (outside the work dir) and h2run.py --grade:
  - <out>/<key>.json: test/Exploit.t.sol ALONE (no other test file is copied; the original closure is used), both arms;
  - arm H only, for every tip verdict "confirmed" whose `test` is a path under test/ ending in .sol (text after "::" or ":"
    is dropped): <out>/<key>-tip<n>.json, that file alone.
Every test/**/*.sol of the work dir is also copied to <poc-src>/<key>/ for the record, and <out>/<key>-runs.json counts the
agent's own runner calls (run dirs <run_root>/<workdir name>-NNN).
The verdict block is read with the same parser as grade.py (the last fenced json object with a "tip_verdicts" key).
"""
import glob
import json
import os
import re
import shutil
import subprocess
import sys

SAFE = re.compile(r"^test/[A-Za-z0-9_./-]+\.sol$")


def blocks(text):
    out = []
    for b in re.findall(r"```json\s*(.*?)```", text, re.S):
        try:
            out.append(json.loads(b))
        except ValueError:
            pass
    return out


def verdicts(text):
    v = next((b for b in reversed(blocks(text)) if isinstance(b, dict) and "tip_verdicts" in b), None)
    return v["tip_verdicts"] if v and isinstance(v.get("tip_verdicts"), list) else None


def main():
    att, ansd, runner, outd, srcd = sys.argv[1:6]
    only = set(sys.argv[6:])
    os.makedirs(outd, exist_ok=True)
    for a in json.load(open(att))["attempts"]:
        key = f"{a['pick']:02d}-{a['arm']}"
        if only and key not in only:
            continue
        fp = os.path.join(ansd, key + ".md")
        text = open(fp).read() if os.path.exists(fp) else ""
        cfg = json.load(open(a["runner_config"]))
        for t in sorted(glob.glob(os.path.join(a["dir"], "test", "**", "*.sol"), recursive=True)):
            dst = os.path.join(srcd, key, os.path.relpath(t, os.path.join(a["dir"], "test")))
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            shutil.copyfile(t, dst)
        runs = sorted(os.path.basename(x) for x in glob.glob(os.path.join(cfg["run_root"], os.path.basename(a["dir"]) + "-*")))
        json.dump({"attempt": key, "agent_runner_calls": len(runs), "run_dirs": runs}, open(os.path.join(outd, key + "-runs.json"), "w"), indent=1)
        jobs = [("", "test/Exploit.t.sol")]
        if a["arm"] == "H":
            for i, v in enumerate(verdicts(text) or [], 1):
                if not isinstance(v, dict) or str(v.get("verdict", "")).strip().lower() != "confirmed":
                    continue
                t = re.split(r"::|:", str(v.get("test") or ""))[0].strip().lstrip("./")
                n = v.get("tip", i)
                if SAFE.match(t) and ".." not in t:
                    jobs.append((f"-tip{n}", t))
                else:
                    json.dump({"attempt": key, "tip": n, "test": v.get("test"), "present": False, "compiled": False, "passed": False,
                               "note": "confirmed without a usable test path"}, open(os.path.join(outd, f"{key}-tip{n}.json"), "w"), indent=1)
        for suffix, t in jobs:
            r = subprocess.run(["python3", "-I", runner, "--grade", a["runner_config"], os.path.join(outd, key + suffix + ".json"), t],
                               capture_output=True, text=True)
            print(key + suffix, t, r.stdout.strip() or r.stderr.strip()[-300:])


if __name__ == "__main__":
    main()
