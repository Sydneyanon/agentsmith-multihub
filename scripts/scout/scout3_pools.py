#!/usr/bin/env python3
"""SCOUT-3 RANDOM baseline pool: every function, modifier, constructor, fallback and receive declared in each project's in-scope
files (the "flag every function" list of posthoc-pilot §1), one place per (file, name), built from the bundle's project tree before
any answer exists. Finding-blind: the sample is read for contest and scope only.

    python3 -I scripts/scout/scout3_pools.py <sample3.json> <projects dir> <out pools3.json>

A project whose tree is not in <projects dir> (the reserve, until it is built) is listed under `missing`.
"""
import json
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import scout3_lib as T  # noqa: E402

samplef, projd, outf = sys.argv[1:4]
out = {"schema": "agentsmith-scout-3-pools/1", "rule": "scout3_lib.function_pool", "pools": {}, "missing": []}
for p in json.load(open(samplef))["projects"]:
    d = os.path.join(projd, p["contest"])
    if not os.path.isdir(d):
        out["missing"].append(p["contest"])
        continue
    pool = T.function_pool(d, p["scope"])
    out["pools"][p["contest"]] = {"role": p["role"], "places": len(pool), "pool": pool}
    print(p["contest"], len(pool))
json.dump(out, open(outf, "w"), indent=1)
