#!/usr/bin/env python3
"""SCOUT-2: build the read-only task folders. Code only: no MAP.md, no CHECKLIST.md (SCOUT-1: the map and checklist added nothing).

    python3 -I scripts/scout/build_bundles2.py sweep <sample.json> <projects dir> <prompts dir> <out dir> <token cap>
    python3 -I scripts/scout/build_bundles2.py rank  <sample.json> <projects dir> <prompts dir> <answers dir> <out dir> <token cap>

<projects dir>/<contest>/ is scripts/scout/project_deps.py's output (the repository at the audited commit plus its dependency
closure). Finding-blind: nothing here reads a known location; the sample is read for contest, scope and the report repository's
name only.

sweep: <out>/<contest>-<arm>/ for arm in MONEY, PERMS, MATHS, ORDER (lens sweeps), PLAIN1..PLAIN4 (four independent unlensed
  sweeps, all from prompts/task-template-PLAIN.md) and CTRL (SCOUT-1's S1 prompt, verbatim), each holding TASK.md
  (prompts/task-template-<arm>.md with {TOKEN_CAP} filled in), scope.txt and project/ (byte for byte, without
  .scout-deps.json). <out>/bundles-sweep.json: per folder the sha256 of TASK.md and scope.txt and of the project file list, and the
  dispatch order: projects in a seeded shuffle (seed 20261207), the nine attempts of a project dispatched together.
rank (after every lens sweep of a project is in <answers dir>): <out>/<contest>-RANK/ holds TASK.md, scope.txt, project/ and
  UNION.json (scripts/scout/scout2_lib.py build_union of the four parsed lens answers; the PLAIN and CTRL answers are never
  read).
  <out>/bundles-rank.json as above, plus the sha256 of UNION.json and the union size.

Answer-key guard: every bundle is scanned for the contest's report repository name (`<slug>-findings` / `<slug>-judging`); a
hit stops the build (a project tree that cites its own findings would leak them).
"""
import hashlib
import json
import os
import random
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_bundles  # noqa: E402  (SCOUT-1's, frozen: tree_sha)
import scout2_lib as L  # noqa: E402

SWEEP_ARMS = L.LENS_ARMS + L.PLAIN_ARMS + (L.CTRL,)
SEED = 20261207


def sha(b):
    return hashlib.sha256(b).hexdigest()


def leak_guard(d, contest):
    needles = [f"{contest}-findings".lower().encode(), f"{contest}-judging".lower().encode()]
    hits = []
    for root, _, fs in os.walk(d):
        for f in fs:
            p = os.path.join(root, f)
            if os.path.islink(p):
                continue
            b = open(p, "rb").read().lower()
            if any(n in b for n in needles):
                hits.append(os.path.relpath(p, d))
    if hits:
        raise SystemExit(f"{contest}: bundle cites its report repository in {hits[:5]}")


def make(out, projd, p, arm, task):
    c = p["contest"]
    d = os.path.join(out, f"{c}-{arm}")
    if os.path.exists(d):
        shutil.rmtree(d)
    shutil.copytree(os.path.join(projd, c), os.path.join(d, "project"), symlinks=True,
                    ignore=lambda src, names: [n for n in names if n == ".scout-deps.json" and src == os.path.join(projd, c)])
    assert "{" + "TOKEN_CAP}" not in task
    open(os.path.join(d, "TASK.md"), "w").write(task)
    open(os.path.join(d, "scope.txt"), "w").write("".join(f"{s}\n" for s in p["scope"]))
    return d


def row(d, c, arm, extra=()):
    ts, n = build_bundles.tree_sha(os.path.join(d, "project"))
    r = {"contest": c, "arm": arm, "project_tree_sha256": ts, "project_files": n}
    for k in ("TASK.md", "scope.txt") + tuple(extra):
        fp = os.path.join(d, k)
        r[k] = sha(open(fp, "rb").read()) if os.path.exists(fp) else None
    return r


def template(arm):
    """PLAIN1..PLAIN4 share task-template-PLAIN.md (four independent agents, one prompt)"""
    return "PLAIN" if arm in L.PLAIN_ARMS else arm


def order_of(projects):
    order = sorted(p["contest"] for p in projects)
    random.Random(SEED).shuffle(order)
    return order


def main():
    mode = sys.argv[1]
    if mode == "sweep":
        samplef, projd, promptd, out, cap = sys.argv[2:7]
    elif mode == "rank":
        samplef, projd, promptd, ansd, out, cap = sys.argv[2:8]
    else:
        raise SystemExit("mode is sweep or rank")
    projects = [p for p in json.load(open(samplef))["projects"] if p.get("role") == "sample"]
    os.makedirs(out, exist_ok=True)
    rows = {}
    if mode == "sweep":
        for p in projects:
            for arm in SWEEP_ARMS:
                task = open(os.path.join(promptd, f"task-template-{template(arm)}.md")).read().replace("{TOKEN_CAP}", cap)
                d = make(out, projd, p, arm, task)
                leak_guard(d, p["contest"])
                rows[f"{p['contest']}-{arm}"] = row(d, p["contest"], arm)
        order = order_of(projects)
        doc = {"schema": "agentsmith-scout-2-bundles-sweep/1", "seed": SEED, "token_cap": int(cap),
               "dispatch_order": [[f"{c}-{a}" for a in SWEEP_ARMS] for c in order], "bundles": rows}
        json.dump(doc, open(os.path.join(out, "bundles-sweep.json"), "w"), indent=1)
        print(len(rows), "sweep bundles; order:", " ".join(order))
        return
    built, waiting = [], []
    for p in projects:
        c = p["contest"]
        texts = {a: L.read_text(os.path.join(ansd, f"{c}-{a}.md")) for a in L.LENS_ARMS}
        if any(t is None for t in texts.values()):
            waiting.append(c)
            continue
        lists = {a: L.parse_anomalies(t)[0] for a, t in texts.items()}
        entries = L.build_union(lists)
        task = open(os.path.join(promptd, "task-template-RANK.md")).read().replace("{TOKEN_CAP}", cap)
        d = make(out, projd, p, L.RANK, task)
        json.dump({"project": c, "entries": L.union_public(entries)}, open(os.path.join(d, "UNION.json"), "w"), indent=1)
        leak_guard(d, c)
        rows[f"{c}-{L.RANK}"] = dict(row(d, c, L.RANK, ("UNION.json",)), union_entries=len(entries),
                                     union_items=sum(len(e["members"]) for e in entries))
        built.append(c)
    doc = {"schema": "agentsmith-scout-2-bundles-rank/1", "token_cap": int(cap), "waiting_for_sweeps": waiting, "bundles": rows}
    json.dump(doc, open(os.path.join(out, "bundles-rank.json"), "w"), indent=1)
    print(len(built), "rank bundles;", "waiting:", " ".join(waiting) or "none")


if __name__ == "__main__":
    main()
