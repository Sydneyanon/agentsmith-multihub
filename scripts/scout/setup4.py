#!/usr/bin/env python3
"""SCOUT-4b setup (errata E3): every SCOUT-2 reserve set up from scratch with deps4.py, before the tools freeze. No AI.

    python3 -I scripts/scout/setup4.py <SCOUT-2 sample.json> <contests dir> <cache dir> <projects dir (must not exist)> <out deps4-lock.json>

All five are set up (not only the first two), in the gate's order, so the lock covers whatever the gate reaches. A failed setup is
recorded with its error and fails the gate's step a for that project. The lock (each library's kind, path, version or commit,
URL, pin source and folder sha256) goes into prereg-tools.json.
"""
import json
import os
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import gate4 as G  # noqa: E402


def main():
    s2f, contests, cache, projd, outf = sys.argv[1:6]
    if os.path.exists(projd):
        sys.exit(f"{projd} exists; the setup starts from scratch")
    os.makedirs(projd)
    res = {p["contest"]: p for p in json.load(open(s2f))["projects"] if p.get("role") == "reserve"}
    lock = {"schema": "agentsmith-scout-4b-deps-lock/1", "order": G.order(res), "projects": {}}
    for c in lock["order"]:
        p = res[c]
        pj = os.path.join(projd, f".{c}.project.json")
        json.dump({k: p.get(k) for k in ("contest", "repository", "commit", "scope", "project_root")}, open(pj, "w"))
        r = subprocess.run([sys.executable, "-I", os.path.join(HERE, "deps4.py"), pj, os.path.join(contests, c), cache,
                            os.path.join(projd, c)], capture_output=True, text=True)
        rec = os.path.join(projd, c, ".deps4.json")
        doc = json.load(open(rec)) if os.path.exists(rec) else {}
        lock["projects"][c] = {"ok": r.returncode == 0, "error": (r.stderr.strip().splitlines() or [""])[-1] if r.returncode else None,
                               "libraries": doc.get("libraries", []), "remappings_added": doc.get("remappings_added", []),
                               "missing": doc.get("missing", [])}
        print(c, "ok" if r.returncode == 0 else "FAIL", (r.stdout + r.stderr).strip().splitlines()[-1:])
    json.dump(lock, open(outf, "w"), indent=1)


if __name__ == "__main__":
    main()
