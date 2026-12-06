#!/usr/bin/env python3
"""RE-CORPUS builder: hashes, sealed check, dedupe, closures and compile inputs. No engine, no rule, no grading.

    python3 -I scripts/re-corpus/build_corpus.py <repo root> <work dir> <recovered flat-index.json> <library store dir>

Reads eval/brief/RE-CORPUS/candidates.json (step 2) and eval/brief/Q-017/dev-pairs.json (step 1: the reentrancy pairs only).
  - Every file (vulnerable and fixed) is read at its public commit with `git show`, and its sha256 taken.
  - Sealed check, hashes only (as scripts/readiness.ts): every *sha256 value inside the pairs of eval/brief/Q-017/heldout-manifest.json
    and eval/brief/N-12/heldout-2-manifest.json. Only the match count is printed or written.
  - Dedupe by sha256 against: RE-PRECISION v1's universe (623 files), v2's fresh universe (159), every .sol file of the Library store,
    and every file of the recovered flat index. Counts per set are written; a step-2 file that matches is dropped.
  - Each kept file's import closure is fetched with fetch_closure.py, and <work>/compile-inputs.json is written for compile-check.ts.
Writes <work>/build.json. Never reads a sealed path other than the two manifests' hash fields.
"""
import glob, hashlib, json, os, re, subprocess, sys

ROOT, WORK, FLAT, LIB = sys.argv[1:5]
sha = lambda b: hashlib.sha256(b).hexdigest()
os.makedirs(WORK, exist_ok=True)
CACHE = os.path.join(WORK, "cache")


def clone(url):
    m = re.match(r"https://github.com/([^/]+)/([^/]+)$", url)
    d = os.path.join(CACHE, f"{m.group(1)}_{m.group(2)}".lower())
    if not os.path.isdir(d):
        subprocess.run(["git", "clone", "-q", "--filter=blob:none", "--no-checkout", url, d], check=True)
    return d


def show(url, commit, path):
    return subprocess.run(["git", "-C", clone(url), "show", f"{commit}:{path}"], capture_output=True, check=True).stdout


def block_end(lines, i):
    """the 1-based last line of the brace block that opens at or after line index i; None for a declaration without a body"""
    depth, started, j = 0, False, i
    while j < len(lines):
        if not started and ";" in lines[j] and "{" not in lines[j]:
            return None
        depth += lines[j].count("{") - lines[j].count("}")
        started = started or "{" in lines[j]
        if started and depth <= 0:
            return j + 1
        j += 1
    return None


def fn_lines(text, contract_names, fns):
    """1-based line ranges of each documented function defined (with a body) inside one of the documented contracts"""
    # comments and strings blanked (newlines kept), so braces in them do not count
    clean = re.sub(r"/\*.*?\*/|//[^\n]*|\"(?:\\.|[^\"\\])*\"", lambda m: re.sub(r"[^\n]", " ", m.group(0)), text, flags=re.S)
    lines = clean.split("\n")
    names = [c.strip() for c in contract_names.split(",")]
    spans = []
    for i, l in enumerate(lines):
        m = re.match(r"\s*(?:abstract\s+)?(?:contract|library)\s+(\w+)", l)
        if m and m.group(1) in names:
            e = block_end(lines, i)
            if e:
                spans.append((i + 1, e))
    out = {}
    for fn in fns:
        for i, l in enumerate(lines):
            if re.search(r"\bfunction\s+" + re.escape(fn) + r"\s*\(", l) and any(a <= i + 1 <= b for a, b in spans):
                e = block_end(lines, i)
                if e:
                    out.setdefault(fn, []).append([i + 1, e])
    return out


# --- sealed hashes (hash fields only) ---
def sha_fields(o, acc):
    if isinstance(o, dict):
        for k, v in o.items():
            if k.lower().endswith("sha256") and isinstance(v, str) and re.fullmatch(r"[0-9a-f]{64}", v):
                acc.add(v)
            else:
                sha_fields(v, acc)
    elif isinstance(o, list):
        for v in o:
            sha_fields(v, acc)
    return acc


sealed = set()
for p in ("eval/brief/Q-017/heldout-manifest.json", "eval/brief/N-12/heldout-2-manifest.json"):
    d = json.load(open(os.path.join(ROOT, p)))
    sha_fields(d.get("pairs", []), sealed)

# --- dedupe sets ---
dedupe = {}
dedupe["re-precision-v1-universe"] = {r["sha256"] for r in json.load(open(os.path.join(ROOT, "eval/brief/RE-PRECISION/universe.json")))}
dedupe["re-precision-v2-fresh"] = {r["sha256"] for r in json.load(open(os.path.join(ROOT, "eval/brief/RE-PRECISION/v2/universe-fresh.json")))}
dedupe["library-store"] = {sha(open(f, "rb").read()) for f in glob.glob(os.path.join(LIB, "**", "*.sol"), recursive=True)}
flat = json.load(open(FLAT))
dedupe["recovered-index"] = {sha(open(x["path"], "rb").read()) for x in flat if x.get("path") and os.path.exists(x["path"])}
sizes = {k: len(v) for k, v in dedupe.items()}

rows = []
# --- step 1: the Q-017 development reentrancy pairs ---
dev = json.load(open(os.path.join(ROOT, "eval/brief/Q-017/dev-pairs.json")))
for p in dev["pairs"]:
    if p["class"] != "reentrancy":
        continue
    pv = p["provenance"]
    for side in ("vulnerable", "fixed"):
        b = show(pv["repository"], pv[side + "_commit"], pv["path"])
        if sha(b) != p[side + "_sha256"]:
            raise SystemExit(f"{p['id']}/{side}: sha256 differs from dev-pairs.json")
    rows.append({"id": f"q017:{p['id']}", "step": 1, "source": "Q-017 development pairs", "repository": pv["repository"], "path": pv["path"],
                 "vulnerable_commit": pv["vulnerable_commit"], "fixed_commit": pv["fixed_commit"], "licence": pv["licence"],
                 "label": "reentrancy", "label_source": f"eval/brief/Q-017/dev-pairs.json (finding {p['confirmation']['finding']}; fix {p['confirmation']['fix']})",
                 "location": {"contract": p["location"]["contract"], "functions": [f.strip() for f in p["location"]["function"].split(",")], "lines": p["location"]["lines"], "lines_from": "dev-pairs.json"},
                 "sha256": p["vulnerable_sha256"], "fixed_sha256": p["fixed_sha256"], "kind": f"audit finding ({p['severity']})", "spec_extra": {},
                 "round": 1, "prior_exposure": "RE-PRECISION/2 fresh universe (engines run there)"})

# --- step 2: public datasets ---
cand = json.load(open(os.path.join(ROOT, "eval/brief/RE-CORPUS/candidates.json")))
for c in cand["candidates"]:
    ds = cand["datasets"][c["dataset"]]
    b = show(ds["repository"], ds["commit"], c["path"])
    text = b.decode("utf8", "replace")
    loc = dict(c["location"])
    loc["lines"] = fn_lines(text, loc["contract"], loc["functions"])
    loc["lines_from"] = "computed from the file: the documented functions' definitions"
    row = {"id": f"{c['dataset']}:{c['id']}", "step": 2, "source": c["dataset"], "repository": ds["repository"], "path": c["path"],
           "vulnerable_commit": ds["commit"], "fixed_commit": ds["commit"] if c.get("fixed") else None, "fixed_path": (c.get("fixed") or {}).get("path"),
           "fixed_evidence": (c.get("fixed") or {}).get("evidence"), "licence": c["licence"], "dataset_licence": ds["licence"],
           "label": c["label"], "label_source": f"{ds['label_doc']}: {c['label_source']}", "location": loc, "sha256": sha(b), "kind": c["kind"],
           "round": c.get("round", 1), "prior_exposure": c.get("prior_exposure"),
           "spec_extra": {k: c[k] for k in ("npm_root", "npm_cutoff", "project_root") if k in c}}
    if c.get("fixed"):
        row["fixed_sha256"] = sha(show(ds["repository"], ds["commit"], c["fixed"]["path"]))
    rows.append(row)

# --- checks ---
checks = {"sealed_hashes_read": len(sealed), "dedupe_set_sizes": sizes, "files_checked": 0, "sealed_matches": 0, "dedupe_matches": {k: 0 for k in dedupe}, "dropped": 0}
kept = []
for r in rows:
    hs = [r["sha256"]] + ([r["fixed_sha256"]] if r.get("fixed_sha256") else [])
    checks["files_checked"] += len(hs)
    r["sealed_match"] = any(h in sealed for h in hs)
    checks["sealed_matches"] += sum(h in sealed for h in hs)
    r["dedupe"] = {k: [h in s for h in hs] for k, s in dedupe.items()}
    for k, s in dedupe.items():
        checks["dedupe_matches"][k] += sum(h in s for h in hs)
    # step 1 files are expected in v2's fresh universe (they are its 7 positives and 7 twins); anything else drops a step-2 file
    drop = r["sealed_match"] or (r["step"] == 2 and any(any(v) for v in r["dedupe"].values()))
    if drop:
        checks["dropped"] += 1
        r["dropped"] = True
    else:
        kept.append(r)

def repo_profile(spec):
    """optimizer flags from the origin repository's own foundry.toml [profile.default] at that commit (none when it has none)"""
    pr = spec.get("project_root", "").strip("/")
    try:
        t = show(spec["repository"], spec["commit"], (pr + "/" if pr else "") + "foundry.toml").decode()
    except subprocess.CalledProcessError:
        return []
    m = re.search(r"\[profile\.default\](.*?)(?:\n\[|$)", t, re.S)
    body = m.group(1) if m else ""
    flags = []
    if re.search(r"^\s*via_ir\s*=\s*true", body, re.M):
        flags.append("--via-ir")
    opt = re.search(r"^\s*optimizer\s*=\s*(true|false)", body, re.M)
    runs = re.search(r"^\s*optimizer_runs\s*=\s*(\d+)", body, re.M)
    if (opt and opt.group(1) == "true") or (not opt and (runs or flags)):
        flags += ["--optimize"] + (["--optimize-runs", runs.group(1)] if runs else [])
    return flags


# --- closures and compile inputs ---
inputs = []
for r in kept:
    for side in ("vulnerable", "fixed"):
        if side == "fixed" and not r.get("fixed_sha256"):
            continue
        path = (r.get("fixed_path") or r["path"]) if side == "fixed" else r["path"]
        h = r["fixed_sha256"] if side == "fixed" else r["sha256"]
        extra = dict(r["spec_extra"])
        if side == "fixed" and r.get("fixed_path") and extra.get("npm_root"):
            # the fixed twin of a Web3Bugs file sits in the next contest's folder: use that folder's package.json and start date
            nxt = next(c for c in cand["candidates"] if c["path"].split("/")[1] == r["fixed_path"].split("/")[1])
            extra["npm_root"], extra["npm_cutoff"] = nxt["npm_root"], nxt["npm_cutoff"]
        spec = {"id": f"{r['id']}/{side}", "repository": r["repository"], "commit": r[side + "_commit"], "path": path, "sha256": h, **extra}
        name = re.sub(r"[^A-Za-z0-9_.-]", "_", spec["id"])
        sf = os.path.join(WORK, "specs", name + ".json")
        os.makedirs(os.path.dirname(sf), exist_ok=True)
        json.dump(spec, open(sf, "w"))
        out = os.path.join(WORK, "closures", name)
        if not os.path.exists(os.path.join(out, "closure.json")):
            subprocess.run([sys.executable, "-I", os.path.join(ROOT, "scripts/re-corpus/fetch_closure.py"), sf, CACHE, out], check=True)
        cl = json.load(open(os.path.join(out, "closure.json")))
        r.setdefault("closure", {})[side] = {"files": len(cl["files"]), "unresolved": len(cl["missing"]), "remappings": cl["remappings"], "case_fold": cl["case_fold"], "npm": cl.get("npm", {}), "closure_sha256": sha(json.dumps(cl["files"], sort_keys=True).encode())}
        inputs.append({"id": spec["id"], "dir": out, "main": cl["main"], "remappings": cl["remappings"], "repo_profile": repo_profile(spec)})
json.dump(inputs, open(os.path.join(WORK, "compile-inputs.json"), "w"), indent=1)
for r in rows:
    r.pop("spec_extra", None)
json.dump({"checks": checks, "rows": rows}, open(os.path.join(WORK, "build.json"), "w"), indent=1)
print(f"[re-corpus] {len(rows)} positives read ({sum(r['step'] == 1 for r in rows)} step 1, {sum(r['step'] == 2 for r in rows)} step 2); "
      f"files checked {checks['files_checked']}; sealed hashes read {len(sealed)}, sealed matches {checks['sealed_matches']}; "
      f"dedupe matches {checks['dedupe_matches']}; dropped {checks['dropped']}; compile inputs {len(inputs)}")
