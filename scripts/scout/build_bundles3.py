#!/usr/bin/env python3
"""SCOUT-3: build the 11 read-only SWEEP folders and the fixed batch order. SCOUT-2's builder is imported, never edited.

    python3 -I scripts/scout/build_bundles3.py <sample3.json> <projects dir> <prompts dir> <out dir> <token cap>

One arm only: SWEEP, one plain unlensed whole-project sweep per project, from prompts/task-template-PLAIN.md (SCOUT-2's,
byte-identical) with {TOKEN_CAP} filled in. <out>/<contest>-SWEEP/ holds TASK.md, scope.txt and project/ (build_bundles2.make:
the repository at the audited commit plus its dependency closure, without .scout-deps.json), and passes build_bundles2's
answer-key leak guard. Finding-blind: the sample is read for contest, scope and role only.

<out>/bundles-sweep3.json: per folder the sha256 of TASK.md, scope.txt and the project file list; and the batch order:
projects (role "sample") sorted by name, shuffled with random.Random(BATCH_SEED), cut into batches of BATCH_SIZE in that order
(the last batch takes the remainder). If 2023-09-asymmetry replaces 2025-07-cap, it sorts
under cap's name, so it takes cap's slot and every other slot stays.
"""
import json
import os
import random
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_bundles2 as B  # noqa: E402

ARM = "SWEEP"
BATCH_SEED = 20261206
BATCH_SIZE = 3


SWAP = {"2023-09-asymmetry": "2025-07-cap"}  # if TSK swaps cap out, the reserve takes cap's slot; the order is otherwise unchanged


def batches(contests):
    order = sorted(contests, key=lambda c: SWAP.get(c, c))
    random.Random(BATCH_SEED).shuffle(order)
    return [order[i:i + BATCH_SIZE] for i in range(0, len(order), BATCH_SIZE)]


def main():
    samplef, projd, promptd, out, cap = sys.argv[1:6]
    projects = [p for p in json.load(open(samplef))["projects"] if p.get("role") == "sample"]
    os.makedirs(out, exist_ok=True)
    task = open(os.path.join(promptd, "task-template-PLAIN.md")).read().replace("{TOKEN_CAP}", cap)
    rows = {}
    for p in projects:
        d = B.make(out, projd, p, ARM, task)
        B.leak_guard(d, p["contest"])
        rows[f"{p['contest']}-{ARM}"] = B.row(d, p["contest"], ARM)
    bs = batches([p["contest"] for p in projects])
    doc = {"schema": "agentsmith-scout-3-bundles-sweep/1", "arm": ARM, "token_cap": int(cap), "batch_seed": BATCH_SEED,
           "batch_size": BATCH_SIZE, "batches": [[f"{c}-{ARM}" for c in b] for b in bs], "bundles": rows}
    json.dump(doc, open(os.path.join(out, "bundles-sweep3.json"), "w"), indent=1)
    print(len(rows), "SWEEP bundles; batches:", " | ".join(" ".join(b) for b in bs))


if __name__ == "__main__":
    main()
