#!/usr/bin/env python3
"""DEV-LIB builder: hashes, sealed check, dedupe, licences, closures and compile inputs. No engine, no rule, no grading.

    python3 -I build_devlib.py <repo root> <candidates.json> <c4-meta.json> <contests clone dir> <work dir> <flat-index.json> <library store>

  - Each finding's located file is read at its audited commit with `git show`, and its sha256 taken (Vyper files are hashed but not
    compiled).
  - Sealed check, hashes only (as scripts/readiness.ts): every *sha256 value inside the pairs of eval/brief/Q-017/heldout-manifest.json
    and eval/brief/N-12/heldout-2-manifest.json. Only counts are printed or written.
  - Dedupe by sha256 against RE-CORPUS (manifest rows, fixed twins, closure files), RE-PRECISION v1's universe, v2's fresh universe,
    every .sol file of the Library store, and the recovered flat index. A finding whose file matches RE-PRECISION, the Library or the
    recovered index is dropped (those files were seen by an engine or the Library). A finding already in RE-CORPUS (same contest and
    finding id) is dropped; another finding in a file RE-CORPUS also holds is kept and flagged.
  - Licence: the file's SPDX-License-Identifier and the repository's LICENSE file at that commit.
  - Each kept file's import closure is fetched with scripts/re-corpus/fetch_closure.py; <work>/compile-inputs.json is written.
"""
import glob, hashlib, json, os, re, subprocess, sys
ROOT, CIN, META, CDIR, WORK, FLAT, LIB = sys.argv[1:8]
sha = lambda b: hashlib.sha256(b).hexdigest()
meta = json.load(open(META)); cand = json.load(open(CIN))
os.makedirs(WORK, exist_ok=True)
CACHE = os.path.join(WORK, "cache"); os.makedirs(CACHE, exist_ok=True)
def git(d, *a):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True)
    return r.stdout if r.returncode == 0 else None
def sha_fields(o, acc):
    if isinstance(o, dict):
        for k, v in o.items():
            if k.lower().endswith("sha256") and isinstance(v, str) and re.fullmatch(r"[0-9a-f]{64}", v): acc.add(v)
            else: sha_fields(v, acc)
    elif isinstance(o, list):
        for v in o: sha_fields(v, acc)
    return acc
sealed = set()
for p in ("eval/brief/Q-017/heldout-manifest.json", "eval/brief/N-12/heldout-2-manifest.json"):
    sha_fields(json.load(open(os.path.join(ROOT, p))).get("pairs", []), sealed)
rc = json.load(open(os.path.join(ROOT, "eval/brief/RE-CORPUS/manifest.json")))
rcset = {r["sha256"] for r in rc["rows"]} | {(r.get("fixed") or {}).get("sha256") for r in rc["rows"]} - {None}
for f in glob.glob(os.path.join(ROOT, "eval/brief/RE-CORPUS/closures/*.json")):
    rcset |= {x["sha256"] for x in json.load(open(f))["files"]}
rc_findings = set()
for r in rc["rows"]:
    m = re.match(r"web3bugs:w3b-(\d+)-", r["id"])
    if m:
        for fid in re.findall(r"\b([HM]-\d\d)\b", json.dumps(r.get("label_source", "")) + json.dumps(r.get("kind", ""))):
            rc_findings.add((m.group(1), fid))
dedupe = {"re-corpus": rcset,
          "re-precision-v1-universe": {r["sha256"] for r in json.load(open(os.path.join(ROOT, "eval/brief/RE-PRECISION/universe.json")))},
          "re-precision-v2-fresh": {r["sha256"] for r in json.load(open(os.path.join(ROOT, "eval/brief/RE-PRECISION/v2/universe-fresh.json")))},
          "library-store": {sha(open(f, "rb").read()) for f in glob.glob(os.path.join(LIB, "**", "*.sol"), recursive=True)}}
dedupe["recovered-index"] = {sha(open(x["path"], "rb").read()) for x in json.load(open(FLAT)) if x.get("path") and os.path.exists(x["path"])}
checks = {"sealed_hashes_read": len(sealed), "dedupe_set_sizes": {k: len(v) for k, v in dedupe.items()}, "files_checked": 0,
          "sealed_matches": 0, "dedupe_matches": {k: 0 for k in dedupe}, "dropped": {"sealed": 0, "seen-by-engine-or-library": 0, "already-in-re-corpus": 0, "no-location": 0}}
SPDX = re.compile(r"SPDX-License-Identifier:\s*([^\s*]+)")
files = {}
for r in cand["rows"]:
    loc = r["location"]
    if not loc["file"]:
        r["dropped"] = "no-location"; checks["dropped"]["no-location"] += 1; continue
    s = r["contest"]; d = os.path.join(CDIR, s); k = (s, r["commit"], loc["file"])
    if k not in files:
        b = git(d, "show", f"{r['commit']}:{loc['file']}")
        lic_file = None
        for n in ("LICENSE", "LICENSE.md", "LICENSE.txt", "LICENCE"):
            lb = git(d, "show", f"{r['commit']}:{n}")
            if lb: lic_file = lb.decode("utf8", "replace").strip().split("\n")[0][:80]; break
        m = SPDX.search(b.decode("utf8", "replace")) if b else None
        files[k] = {"sha256": sha(b), "spdx": m.group(1) if m else None, "repo_licence_file": lic_file, "bytes": len(b)}
        h = files[k]["sha256"]; checks["files_checked"] += 1
        files[k]["sealed"] = h in sealed; checks["sealed_matches"] += h in sealed
        files[k]["dedupe"] = {n: h in st for n, st in dedupe.items()}
        for n, st in dedupe.items(): checks["dedupe_matches"][n] += h in st
    f = files[k]
    if r.get("fixed"):
        fh = r["fixed"]["sha256"]; checks["files_checked"] += 1
        r["fixed"]["sealed_match"] = fh in sealed; checks["sealed_matches"] += fh in sealed
        r["fixed"]["dedupe"] = {n: fh in st for n, st in dedupe.items()}
        for n, st in dedupe.items(): checks["dedupe_matches"][n] += fh in st
        if fh in sealed or any(r["fixed"]["dedupe"][n] for n in ("re-precision-v1-universe", "re-precision-v2-fresh", "library-store", "recovered-index")):
            r["fixed"] = {"dropped": "sealed or seen", "fix_ref": r["fixed"]["fix_ref"]}
    r.update(sha256=f["sha256"], spdx=f["spdx"], repo_licence_file=f["repo_licence_file"], sealed_match=f["sealed"], dedupe=f["dedupe"])
    w = (r.get("web3bugs") or {}).get("contest_id")
    if f["sealed"]:
        r["dropped"] = "sealed"; checks["dropped"]["sealed"] += 1
    elif any(f["dedupe"][n] for n in ("re-precision-v1-universe", "re-precision-v2-fresh", "library-store", "recovered-index")):
        r["dropped"] = "seen-by-engine-or-library"; checks["dropped"]["seen-by-engine-or-library"] += 1
    elif w and (w, r["finding"]) in rc_findings:
        r["dropped"] = "already-in-re-corpus"; checks["dropped"]["already-in-re-corpus"] += 1
def repo_profile(d, commit, proj, npm_root):
    """optimizer flags from the origin repository's own build file at that commit: foundry.toml [profile.default] (as RE-CORPUS),
    else the first `optimizer: { enabled: true, runs: N }` of hardhat.config.{ts,js}; [] when it declares none"""
    pre = proj + "/" if proj else ""
    t = git(d, "show", f"{commit}:{pre}foundry.toml")
    if t:
        m = re.search(r"\[profile\.default\](.*?)(?:\n\[|$)", t.decode(), re.S); body = m.group(1) if m else ""
        flags = ["--via-ir"] if re.search(r"^\s*via_ir\s*=\s*true", body, re.M) else []
        opt = re.search(r"^\s*optimizer\s*=\s*(true|false)", body, re.M); runs = re.search(r"^\s*optimizer_runs\s*=\s*(\d+)", body, re.M)
        if (opt and opt.group(1) == "true") or (not opt and (runs or flags)):
            flags += ["--optimize"] + (["--optimize-runs", runs.group(1)] if runs else [])
        return flags
    pre = npm_root + "/" if npm_root else ""
    for n in ("hardhat.config.ts", "hardhat.config.js"):
        t = git(d, "show", f"{commit}:{pre}{n}")
        if t:
            m = re.search(r"optimizer\s*:\s*\{\s*enabled\s*:\s*true\s*,\s*runs\s*:\s*(\d+)", t.decode("utf8", "replace"))
            return ["--optimize", "--optimize-runs", m.group(1)] if m else []
    return []


# closures
inputs, done = [], {}
for r in cand["rows"]:
    if r.get("dropped") or not r["location"]["file"].endswith(".sol"):
        continue
    s, p = r["contest"], r["location"]["file"]; k = (s, r["commit"], p)
    if k in done:
        r["compile_id"] = done[k]; continue
    d = os.path.join(CDIR, s)
    link = os.path.join(CACHE, f"code-423n4_{s}".lower())
    if not os.path.exists(link): os.symlink(os.path.abspath(d), link)
    tree = git(d, "ls-tree", "-r", "--name-only", r["commit"]).decode().split("\n")
    parts = p.split("/"); npm_root = None; proj = ""
    for i in range(len(parts) - 1, -1, -1):
        base = "/".join(parts[:i])
        pre = base + "/" if base else ""
        if npm_root is None and pre + "package.json" in tree: npm_root = base
        if not proj and (pre + "foundry.toml" in tree or pre + "remappings.txt" in tree): proj = base
    cid = re.sub(r"[^A-Za-z0-9_.-]", "_", f"{s}@{r['commit'][:10]}:{p}")
    spec = {"id": cid, "repository": f"https://github.com/code-423n4/{s}", "commit": r["commit"], "path": p, "sha256": r["sha256"],
            "npm_root": npm_root if npm_root is not None else "", "npm_cutoff": meta[s]["start"][:10], "project_root": proj}
    sf = os.path.join(WORK, "specs", cid + ".json"); os.makedirs(os.path.dirname(sf), exist_ok=True); json.dump(spec, open(sf, "w"))
    out = os.path.abspath(os.path.join(WORK, "closures", cid))
    if not os.path.exists(os.path.join(out, "closure.json")):
        rr = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts/re-corpus/fetch_closure.py"), sf, CACHE, out], capture_output=True, text=True)
        if rr.returncode != 0:
            r["closure_error"] = (rr.stderr.strip().split("\n") or [""])[-1][:300]; done[k] = None; print("closure failed", cid, r["closure_error"][:120]); continue
    cl = json.load(open(os.path.join(out, "closure.json")))
    inputs.append({"id": cid, "dir": out, "main": cl["main"], "remappings": cl["remappings"], "repo_profile": repo_profile(d, r["commit"], proj, npm_root or "")})
    r["compile_id"] = done[k] = cid
# fixed twins: the counterpart file in the sponsor repository at the fix PR head
for r in cand["rows"]:
    fx = r.get("fixed")
    if r.get("dropped") or not fx or fx.get("dropped") or not fx["path"].endswith(".sol"):
        continue
    k = ("fixed", fx["repository"], fx["commit"], fx["path"])
    if k in done:
        fx["compile_id"] = done[k]; continue
    o, rp = fx["repository"].split("/")[3:5]
    cid = re.sub(r"[^A-Za-z0-9_.-]", "_", f"fixed-{o}-{rp}@{fx['commit'][:10]}:{fx['path']}")
    d = os.path.join(CACHE, f"{o}_{rp}".lower())
    tree = git(d, "ls-tree", "-r", "--name-only", fx["commit"]).decode().split("\n")
    parts = fx["path"].split("/"); npm_root = None; proj = ""
    for i in range(len(parts) - 1, -1, -1):
        base = "/".join(parts[:i]); pre = base + "/" if base else ""
        if npm_root is None and pre + "package.json" in tree: npm_root = base
        if not proj and (pre + "foundry.toml" in tree or pre + "remappings.txt" in tree): proj = base
    spec = {"id": cid, "repository": fx["repository"], "commit": fx["commit"], "path": fx["path"], "sha256": fx["sha256"],
            "npm_root": npm_root if npm_root is not None else "", "npm_cutoff": meta[r["contest"]]["end"][:10], "project_root": proj}
    sf = os.path.join(WORK, "specs", cid + ".json"); json.dump(spec, open(sf, "w"))
    out = os.path.abspath(os.path.join(WORK, "closures", cid))
    if not os.path.exists(os.path.join(out, "closure.json")):
        rr = subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts/re-corpus/fetch_closure.py"), sf, CACHE, out], capture_output=True, text=True)
        if rr.returncode != 0:
            fx["closure_error"] = (rr.stderr.strip().split("\n") or [""])[-1][:300]; done[k] = None; continue
    cl = json.load(open(os.path.join(out, "closure.json")))
    inputs.append({"id": cid, "dir": out, "main": cl["main"], "remappings": cl["remappings"], "repo_profile": repo_profile(d, fx["commit"], proj, npm_root or "")})
    fx["compile_id"] = done[k] = cid
json.dump(inputs, open(os.path.join(WORK, "compile-inputs.json"), "w"), indent=1)
json.dump({"checks": checks, "rows": cand["rows"]}, open(os.path.join(WORK, "build.json"), "w"), indent=1)
print(json.dumps(checks)); print("compile inputs", len(inputs))
