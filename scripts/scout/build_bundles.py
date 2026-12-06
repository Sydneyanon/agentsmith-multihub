#!/usr/bin/env python3
"""SCOUT-1: build one read-only task folder per (sample project, scout arm), and the dispatch order.

    python3 -I scripts/scout/build_bundles.py <sample.json> <projects dir> <maps dir> <CHECKLIST.md> <prompts dir> <out dir> <token cap>

<projects dir>/<contest>/ is scripts/scout/project_deps.py's output (the repository at the audited commit plus its dependency
closure); <maps dir>/<contest>/MAP.md is scripts/scout/build-map.mts's. Finding-blind: nothing here reads a known location.

<out>/<contest>-<arm>/ holds:
  TASK.md        prompts/task-template-<arm>.md with {TOKEN_CAP} filled in
  scope.txt      the sample's scope list, one path per line
  project/       the project folder, byte for byte (without .scout-deps.json, our own bookkeeping)
  MAP.md         arms S2 and S3 only
  CHECKLIST.md   arm S3 only
<out>/bundles.json: per folder the sha256 of TASK.md, scope.txt, MAP.md, CHECKLIST.md and of the project file list
("<path>\\t<sha256>\\n" lines, sorted), and the dispatch order: projects in the order of a seeded shuffle (seed 20261206), the three
scouts of a project dispatched together, S1, S2, S3.
"""
import hashlib
import json
import os
import random
import shutil
import sys

ARMS = ("S1", "S2", "S3")
SEED = 20261206


def sha(b):
    return hashlib.sha256(b).hexdigest()


def tree_sha(root):
    lines = []
    for d, ds, fs in os.walk(root):
        ds.sort()
        for f in sorted(fs):
            p = os.path.join(d, f)
            if os.path.islink(p):
                continue
            lines.append(f"{os.path.relpath(p, root)}\t{sha(open(p, 'rb').read())}\n")
    return sha("".join(sorted(lines)).encode()), len(lines)


def main():
    samplef, projd, mapd, checklist, promptd, out, cap = sys.argv[1:8]
    projects = [p for p in json.load(open(samplef))["projects"] if p.get("role") == "sample"]
    os.makedirs(out, exist_ok=True)
    rows = {}
    for p in projects:
        c = p["contest"]
        for arm in ARMS:
            d = os.path.join(out, f"{c}-{arm}")
            if os.path.exists(d):
                shutil.rmtree(d)
            shutil.copytree(os.path.join(projd, c), os.path.join(d, "project"), symlinks=True,
                            ignore=lambda src, names: [n for n in names if n == ".scout-deps.json" and src == os.path.join(projd, c)])
            task = open(os.path.join(promptd, f"task-template-{arm}.md")).read().replace("{TOKEN_CAP}", cap)
            assert "{" + "TOKEN_CAP}" not in task
            open(os.path.join(d, "TASK.md"), "w").write(task)
            open(os.path.join(d, "scope.txt"), "w").write("".join(f"{s}\n" for s in p["scope"]))
            if arm in ("S2", "S3"):
                shutil.copyfile(os.path.join(mapd, c, "MAP.md"), os.path.join(d, "MAP.md"))
            if arm == "S3":
                shutil.copyfile(checklist, os.path.join(d, "CHECKLIST.md"))
            ts, n = tree_sha(os.path.join(d, "project"))
            rows[f"{c}-{arm}"] = {"contest": c, "arm": arm, "project_tree_sha256": ts, "project_files": n,
                                  **{k: sha(open(os.path.join(d, k), "rb").read()) if os.path.exists(os.path.join(d, k)) else None
                                     for k in ("TASK.md", "scope.txt", "MAP.md", "CHECKLIST.md")}}
    order = sorted(p["contest"] for p in projects)
    random.Random(SEED).shuffle(order)
    json.dump({"schema": "agentsmith-scout-1-bundles/1", "seed": SEED, "dispatch_order": [[f"{c}-{a}" for a in ARMS] for c in order],
               "bundles": rows}, open(os.path.join(out, "bundles.json"), "w"), indent=1)
    print(len(rows), "bundles;", "order:", " ".join(order))


if __name__ == "__main__":
    main()
