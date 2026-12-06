#!/usr/bin/env python3
"""SCOUT-1: build one scout project folder: the contest repository at the audited commit, plus the third-party files its in-scope
sources import, so the project map can compile it. Offline for npm: nothing is downloaded from the npm registry.

    python3 -I scripts/scout/project_deps.py <project.json> <repo checkout> <cache dir> <out project dir>

<project.json>: {"contest", "repository", "commit", "scope": [paths], "project_root", "npm_root", "npm_cutoff"} (one row of
eval/brief/SCOUT-1/sample.json, or a practice row).

1. The repository tree at the commit (`git archive` of <repo checkout>, which must be at that commit) is copied to <out>, without
   `.git`.
2. For every in-scope file, `scripts/re-corpus/fetch_closure.py` (unchanged, the DEV-LIB/RE-CORPUS resolver) rebuilds its import
   closure. It runs in this process with two network calls replaced:
     - npm tarball download: refused; only tarballs already in <cache>/npm/ are used;
     - npm registry metadata (used when there is no lock file): answered from the cached tarballs only, as if each had been published
       before the cutoff. The version picked is therefore the highest CACHED version that the package.json range allows.
   GitHub git fetches of the contest repository and its submodules work as in fetch_closure.py (the cache holds blobless clones).
3. Every closure file that is not already in the tree (node_modules/..., lib/... submodule files) is written to <out> at its path.
   Two closures giving different bytes for one path is an error. Nothing in the tree is overwritten or edited.
<out>/.scout-deps.json records, per in-scope file, the closure size, unresolved imports, npm picks and remappings, and every added
file with its origin and sha256.
"""
import glob
import hashlib
import io
import json
import os
import runpy
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
FETCH = os.path.join(HERE, "..", "re-corpus", "fetch_closure.py")
sha = lambda b: hashlib.sha256(b).hexdigest()


def offline_npm(cache):
    """replace urllib's network calls with answers from <cache>/npm only"""
    def cached_versions(pkg):
        pre = os.path.join(cache, "npm", pkg.replace("/", "_") + "@")
        return sorted(p[len(pre):-4] for p in glob.glob(glob.escape(pre) + "*.tgz"))

    def urlopen(url, *a, **k):
        u = url if isinstance(url, str) else url.full_url
        if u.startswith("https://registry.npmjs.org/"):
            pkg = urllib.request.unquote(u[len("https://registry.npmjs.org/"):])
            return io.BytesIO(json.dumps({"time": {v: "1970-01-01T00:00:00.000Z" for v in cached_versions(pkg)}}).encode())
        raise OSError(f"scout: network refused for {u}")

    def urlretrieve(url, *a, **k):
        raise OSError(f"scout: npm download refused (not cached): {url}")

    urllib.request.urlopen = urlopen
    urllib.request.urlretrieve = urlretrieve


def main():
    pj, checkout, cache, out = sys.argv[1:5]
    p = json.load(open(pj))
    head = subprocess.run(["git", "-C", checkout, "rev-parse", "HEAD"], capture_output=True, text=True, check=True).stdout.strip()
    if head != p["commit"]:
        raise SystemExit(f"{checkout} is at {head}, not {p['commit']}")
    if os.path.exists(out) and os.listdir(out):
        raise SystemExit(f"{out} exists and is not empty")
    os.makedirs(out, exist_ok=True)
    tar = subprocess.run(["git", "-C", checkout, "archive", "--format=tar", "HEAD"], capture_output=True, check=True).stdout
    with tarfile.open(fileobj=io.BytesIO(tar)) as tf:
        tree = {}
        for m in tf.getmembers():
            if m.isfile():
                tree[m.name] = tf.extractfile(m).read()
    for path, b in tree.items():
        fp = os.path.join(out, path)
        os.makedirs(os.path.dirname(fp), exist_ok=True)
        open(fp, "wb").write(b)
    offline_npm(cache)
    added, per_file = {}, []
    for f in p["scope"]:
        if f not in tree:
            raise SystemExit(f"scope file {f} is not in the tree")
        spec = {"id": f"{p['contest']}:{f}", "repository": p["repository"], "commit": p["commit"], "path": f, "sha256": sha(tree[f]),
                "project_root": p.get("project_root", ""), "npm_cutoff": p.get("npm_cutoff")}
        if p.get("npm_root") is not None:
            spec["npm_root"] = p["npm_root"]
        with tempfile.TemporaryDirectory() as td:
            sf = os.path.join(td, "spec.json")
            json.dump(spec, open(sf, "w"))
            od = os.path.join(td, "out")
            saved = sys.argv
            sys.argv = [FETCH, sf, cache, od]
            try:
                runpy.run_path(FETCH, run_name="__main__")
                err = None
            except (SystemExit, Exception) as e:  # one file's failure is recorded, never silent
                err = f"{type(e).__name__}: {e}"[:400]
            finally:
                sys.argv = saved
            if err:
                per_file.append({"file": f, "error": err})
                continue
            doc = json.load(open(os.path.join(od, "closure.json")))
            for x in doc["files"]:
                b = open(os.path.join(od, x["path"]), "rb").read()
                assert sha(b) == x["sha256"]
                if x["path"] in tree:
                    if sha(tree[x["path"]]) != x["sha256"]:
                        raise SystemExit(f"{x['path']}: closure bytes differ from the tree")
                    continue
                if x["path"] in added:
                    if added[x["path"]]["sha256"] != x["sha256"]:
                        raise SystemExit(f"{x['path']}: two closures give different bytes")
                    continue
                added[x["path"]] = {"origin": x["origin"], "sha256": x["sha256"]}
                fp = os.path.join(out, x["path"])
                os.makedirs(os.path.dirname(fp), exist_ok=True)
                open(fp, "wb").write(b)
            per_file.append({"file": f, "files": len(doc["files"]), "missing": doc["missing"], "npm": doc["npm"],
                             "remappings": doc["remappings"]})
    json.dump({"schema": "agentsmith-scout-deps/1", "contest": p["contest"], "repository": p["repository"], "commit": p["commit"],
               "tree_files": len(tree), "per_scope_file": per_file,
               "added": [{"path": k, **v} for k, v in sorted(added.items())]}, open(os.path.join(out, ".scout-deps.json"), "w"), indent=1)
    bad = [x for x in per_file if x.get("error") or x.get("missing")]
    print(f"[scout] {p['contest']}: {len(tree)} tree files, {len(added)} dependency files added, {len(bad)} of {len(per_file)} scope files "
          f"with an error or unresolved import")


if __name__ == "__main__":
    main()
