#!/usr/bin/env python3
"""SCOUT-4 proof bundles (prereg §4.3). One folder per attempt (lists4.json), list-blind. No AI.

    python3 -I scripts/scout/build_prove4.py <sample4.json> <lists4.json> <projects dir> <prompts dir> <out dir>

<out>/<id>/ is a copy of the project tree (gate4's harness included, test/scout4 empty) with PROVE.md and run-poc.sh at its top.
The run counter is <out>.runs/<id>.log, outside the agent's work tree (errata E2).
<out>/<id>.manifest.json (outside the folder the agent sees) holds the place, the project root and the sha256 of every .sol and
config file in the copy, for verify4.py's edit check. <out>/bundles4.json lists the ids and the sha256 of each PROVE.md.
"""
import json
import os
import shutil
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scout4_lib as S  # noqa: E402

BUDGET = "80,000"
SKIP = shutil.ignore_patterns("out-scout4", "cache-scout4", ".scout4", "out", "cache", ".git")
WATCH = (".sol", ".toml", ".txt", ".json")


def tree_hashes(top):
    h = {}
    for d, ds, fs in os.walk(top):
        ds[:] = [x for x in ds if x not in ("out-scout4", "cache-scout4", ".scout4", "node_modules")]
        for f in fs:
            if f.endswith(WATCH):
                p = os.path.join(d, f)
                if not os.path.islink(p):
                    h[os.path.relpath(p, top)] = S.sha_file(p)
    return h


def prove_md(tmpl, place, root):
    lines = ", ".join(f"{a}-{b}" for a, b in place["lines"]) or "not given"
    notes = "\n".join(f"  - {n}" for n in place["notes"]) or "  - (none)"
    return tmpl.format(file=place["file"][len(root.rstrip('/')) + 1:] if root and place["file"].startswith(root.rstrip('/') + '/') else place["file"],
                       root_shown=root or ".", contract=place["contract"] or "-", function=place["function"] or "-",
                       lines=lines, notes=notes, max_runs=S.MAX_RUNS, budget=BUDGET)


def main():
    samplef, listsf, projd, promptd, out = sys.argv[1:6]
    roots = {p["contest"]: (p.get("project_root") or "") for p in json.load(open(samplef))["projects"]}
    tmpl = open(os.path.join(promptd, "PROVE-template.md")).read()
    os.makedirs(out, exist_ok=True)
    index = []
    for pj in json.load(open(listsf))["projects"]:
        c, root = pj["contest"], roots[pj["contest"]]
        for a in pj["attempts"]:
            d = os.path.join(out, a["id"])
            if os.path.exists(d):
                shutil.rmtree(d)
            shutil.copytree(os.path.join(projd, c), d, symlinks=True, ignore=SKIP)
            t4 = os.path.join(d, root, "test", "scout4")
            shutil.rmtree(t4, ignore_errors=True)
            os.makedirs(t4)
            md = prove_md(tmpl, a["place"], root)
            open(os.path.join(d, "PROVE.md"), "w").write(md)
            rp = os.path.join(d, "run-poc.sh")
            counter = os.path.join(os.path.abspath(out.rstrip("/")) + ".runs", f"{a['id']}.log")
            if os.path.exists(counter):
                os.remove(counter)
            open(rp, "w").write(S.run_poc_text(root, counter=counter))
            os.chmod(rp, 0o755)
            man = {"id": a["id"], "contest": c, "root": root, "place": a["place"], "counter": counter, "hashes": tree_hashes(d)}
            json.dump(man, open(os.path.join(out, f"{a['id']}.manifest.json"), "w"), indent=1)
            index.append({"id": a["id"], "contest": c, "prove_md_sha256": S.sha(md.encode())})
    json.dump({"schema": "agentsmith-scout-4-bundles/1", "attempts": index}, open(os.path.join(out, "bundles4.json"), "w"), indent=1)
    print(len(index), "bundles")


if __name__ == "__main__":
    main()
