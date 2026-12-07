#!/usr/bin/env python3
"""SCOUT-4b project setup (errata E3): the contest repository at the audited commit plus every library its in-scope files import,
installed at the exact versions the repository itself pins. Network only here, never in a proof attempt. Fails loudly.

    python3 -I scripts/scout/deps4.py <project.json> <repo checkout> <cache dir> <out project dir>

1. Tree: `git archive <commit>` of the checkout into <out> (which must not exist yet).
2. Git submodules: every gitlink (mode 160000) in the tree at its recorded commit, URL from the .gitmodules that names its path
   (or, for a vendored copy whose own .gitmodules is not in the tree, the URL of a submodule with the same folder name). Fetched by
   commit (`git fetch --depth 1 <url> <sha>`), unpacked at its path; its own gitlinks are installed the same way (depth <= 4).
3. npm: the in-scope import closure is walked (solc remapping rules: context, longest prefix; Foundry's lib/ and node_modules/
   lookups). An import that is still missing and names a package (`@scope/name/...` or `name/...`) is looked up in the lock file
   (yarn.lock or package-lock.json) of the nearest folder with a package.json above the importing file: exact version, `resolved`
   tarball and `integrity`. The tarball is downloaded, its integrity checked, and unpacked at <that folder>/node_modules/<name>.
   A package not in the lock file, a lock file with several versions of it and no direct pin in package.json, or an integrity
   mismatch stops the setup. Repeated until nothing new is needed.
4. Remappings: each sub-folder with its own foundry.toml or remappings.txt gets its remappings as context remappings
   (`<dir>/:<prefix>=<dir>/<target>`), and a sub-folder with a foundry.toml also gets `<dir>/:<sub>/=<dir>/<sub>/` for each of its
   own folders (its forge root resolves `src/...` from there); each installed npm package gets `<prefix>=<folder>/node_modules/<name>/` (context
   `<folder>/` unless the folder is the project root). Written to <root>/.scout-deps.json, which scout4_lib.read_remappings reads.
5. Check: every import of the in-scope closure must resolve to a file; otherwise exit 1 listing each missing import.
<out>/.deps4.json records each library (kind, name, version or commit, URL, pin source, sha256 of the folder) and the check.
Project scripts (code generators, build hooks) are never run.
"""
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import urllib.request

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import scout4_lib as S  # noqa: E402

IMPORT = re.compile(r"""\bimport\s+(?:[^'";]*?\bfrom\s+)?["']([^"']+)["']""")
LIBS = ("lib", "node_modules")



class SetupError(Exception):
    pass


def sh(args, cwd=None):
    r = subprocess.run(args, cwd=cwd, capture_output=True)
    if r.returncode != 0:
        raise SetupError(f"{' '.join(args[:4])}...: {r.stderr.decode(errors='replace').strip()[:300]}")
    return r.stdout


def tree_sha(d):
    h = hashlib.sha256()
    for top, ds, fs in os.walk(d):
        ds.sort()
        for f in sorted(fs):
            p = os.path.join(top, f)
            if os.path.islink(p):
                continue
            h.update(os.path.relpath(p, d).encode() + b"\0" + hashlib.sha256(open(p, "rb").read()).hexdigest().encode() + b"\n")
    return h.hexdigest()


# ---------------------------------------------------------------- git submodules
def gitmodules(text):
    out, cur = {}, {}
    for line in text.splitlines():
        if line.strip().startswith("[submodule"):
            cur = {}
        m = re.match(r"\s*(path|url)\s*=\s*(\S+)", line)
        if m:
            cur[m.group(1)] = m.group(2).strip('"')
            if "path" in cur and "url" in cur:
                out[cur["path"].rstrip("/")] = cur["url"]
    return out


def unpack_commit(url, sha, dst, cache):
    tf = os.path.join(cache, "git", f"{sha}.tar")
    if not os.path.exists(tf):
        os.makedirs(os.path.dirname(tf), exist_ok=True)
        with tempfile.TemporaryDirectory() as g:
            sh(["git", "init", "-q", g])
            sh(["git", "-C", g, "fetch", "-q", "--depth", "1", url, sha])
            open(tf + ".part", "wb").write(sh(["git", "-C", g, "archive", "--format=tar", "FETCH_HEAD"]))
            gl = sh(["git", "-C", g, "ls-tree", "-r", "FETCH_HEAD"]).decode()
            open(tf + ".links", "w").write(gl)
            gm = subprocess.run(["git", "-C", g, "show", "FETCH_HEAD:.gitmodules"], capture_output=True)
            open(tf + ".gitmodules", "wb").write(gm.stdout if gm.returncode == 0 else b"")
        os.replace(tf + ".part", tf)
    os.makedirs(dst, exist_ok=True)
    with tarfile.open(tf) as t:
        t.extractall(dst, filter="data")
    gm = open(tf + ".gitmodules").read() if os.path.exists(tf + ".gitmodules") else ""
    if not gm and os.path.exists(os.path.join(dst, ".gitmodules")):
        gm = open(os.path.join(dst, ".gitmodules")).read()
    return open(tf + ".links").read(), gm


def gitlinks(ls_tree):
    return [(l.split("\t", 1)[1], l.split()[2]) for l in ls_tree.splitlines() if l.startswith("160000 commit ")]


def install_submodules(top, prefix, ls_tree, urls, cache, libs, depth=0, gm_text=None):
    if depth > 4:
        raise SetupError(f"submodules nested deeper than 4 under {prefix}")
    gm = os.path.join(top, prefix, ".gitmodules")
    if gm_text is None:  # the .gitmodules as committed (git archive may leave it out through export-ignore)
        gm_text = open(gm).read() if os.path.exists(gm) else ""
    local = gitmodules(gm_text)
    for path, sha in gitlinks(ls_tree):
        url = local.get(path) or urls.get(os.path.join(prefix, path)) or urls.get(("name", os.path.basename(path)))
        if not url:
            raise SetupError(f"no URL for submodule {os.path.join(prefix, path)}")
        rel = os.path.normpath(os.path.join(prefix, path))
        sub, sub_gm = unpack_commit(url, sha, os.path.join(top, rel), cache)
        libs.append({"kind": "git", "path": rel, "url": url, "commit": sha, "pin": "gitlink in the tree at its parent's commit"})
        for p, u in gitmodules(sub_gm).items():
            urls.setdefault(("name", os.path.basename(p)), u)
        install_submodules(top, rel, sub, urls, cache, libs, depth + 1, sub_gm)


# ---------------------------------------------------------------- remappings and import resolution
def parse_remapping(r, ctx_dir=""):
    ctx, rest = (r.split(":", 1) if ":" in r.split("=", 1)[0] else ("", r))
    pre, tgt = rest.split("=", 1)
    if ctx_dir:
        ctx = os.path.join(ctx_dir, ctx) if ctx else ctx_dir.rstrip("/") + "/"
        tgt = os.path.join(ctx_dir, tgt)
    return (ctx, pre, tgt)


def dir_remappings(d):
    out = []
    rt = os.path.join(d, "remappings.txt")
    if os.path.exists(rt):
        out += [l.strip() for l in open(rt) if "=" in l and not l.strip().startswith("#")]
    ft = os.path.join(d, "foundry.toml")
    if os.path.exists(ft):
        m = re.search(r"remappings\s*=\s*\[(.*?)\]", open(ft).read(), re.S)
        if m:
            out += [x for x in re.findall(r"['\"]([^'\"]+)['\"]", m.group(1)) if "=" in x]
    return out


def resolve(root, frm, imp, remaps):
    if imp.startswith("."):
        r = os.path.normpath(os.path.join(os.path.dirname(frm), imp))
        return r if os.path.isfile(os.path.join(root, r)) else None
    best = None
    for ctx, pre, tgt in remaps:
        if frm.startswith(ctx) and imp.startswith(pre):
            k = (len(ctx), len(pre))
            if best is None or k > best[0]:
                best = (k, tgt + imp[len(pre):])
    cands = [best[1]] if best else []
    cands.append(imp)
    seg = imp.split("/")
    for lib in LIBS:  # Foundry's automatic library lookups
        n = 2 if imp.startswith("@") else 1
        name, rest = "/".join(seg[:n]), "/".join(seg[n:])
        for sub in ("src", "contracts", ""):
            cands.append(os.path.join(lib, name, sub, rest))
    for c in cands:
        if os.path.isfile(os.path.join(root, os.path.normpath(c))):
            return os.path.normpath(c)
    return None


def closure(root, scope, remaps):
    seen, todo, missing = set(), list(scope), []
    while todo:
        f = todo.pop()
        if f in seen:
            continue
        seen.add(f)
        src = S.strip_comments_keep_strings(open(os.path.join(root, f), encoding="utf-8", errors="replace").read())
        for imp in IMPORT.findall(src):
            r = resolve(root, f, imp, remaps)
            if r is None:
                missing.append((f, imp))
            elif r not in seen:
                todo.append(r)
    return seen, missing


# ---------------------------------------------------------------- npm from lock files
def target_of(frm, imp, remaps):
    """the import as rewritten by the best remapping, from its node_modules/ part on (so the package is the one the remapping
    points at: `@prb/=node_modules/@prb/math/src/` names @prb/math), or None"""
    best = None
    for ctx, pre, tgt in remaps:
        if frm.startswith(ctx) and imp.startswith(pre) and (best is None or (len(ctx), len(pre)) > best[0]):
            best = ((len(ctx), len(pre)), tgt + imp[len(pre):])
    if best and "node_modules/" in best[1]:
        return best[1].split("node_modules/", 1)[1]
    return None


def package_name(imp):
    seg = imp.split("/")
    if imp.startswith(".") or len(seg) < 2:
        return None
    return "/".join(seg[:2]) if imp.startswith("@") else seg[0]


def npm_folder(root, f):
    d = os.path.dirname(f)
    while True:
        if os.path.exists(os.path.join(root, d, "package.json")) and "node_modules" not in d.split(os.sep):
            return d
        if not d:
            return None
        d = os.path.dirname(d)


def lock_entry(pkgdir, name):
    pj = json.load(open(os.path.join(pkgdir, "package.json")))
    want = {**pj.get("devDependencies", {}), **pj.get("dependencies", {})}.get(name)
    pl = os.path.join(pkgdir, "package-lock.json")
    yl = os.path.join(pkgdir, "yarn.lock")
    if os.path.exists(pl):
        lk = json.load(open(pl))
        e = (lk.get("packages") or {}).get(f"node_modules/{name}") or (lk.get("dependencies") or {}).get(name)
        if not e or not e.get("resolved"):
            raise SetupError(f"{name}: not in {pl}")
        return {"version": e["version"], "resolved": e["resolved"], "integrity": e.get("integrity"), "lock": "package-lock.json"}
    if os.path.exists(yl):
        blocks = re.split(r"\n(?=\S)", open(yl).read())
        hits = []
        for b in blocks:
            head = b.split("\n", 1)[0]
            specs = [s.strip().strip('"') for s in head.rstrip(":").split(",")]
            if any(s.rsplit("@", 1)[0] == name for s in specs if "@" in s.lstrip("@")):
                v = re.search(r'\n\s+version "([^"]+)"', b)
                r = re.search(r'\n\s+resolved "([^"]+)"', b)
                i = re.search(r"\n\s+integrity (\S+)", b)
                hits.append({"specs": specs, "version": v.group(1), "resolved": r.group(1) if r else None,
                             "integrity": i.group(1) if i else None, "lock": "yarn.lock"})
        if want and len(hits) > 1:
            hits = [h for h in hits if f"{name}@{want}" in h["specs"]]
        if len(hits) != 1 or not hits[0]["resolved"]:
            raise SetupError(f"{name}: {len(hits)} entries in {yl} (package.json pin {want!r})")
        h = hits[0]
        h.pop("specs")
        return h
    raise SetupError(f"{name}: no lock file in {pkgdir}")


def fetch_tarball(e, cache):
    url = e["resolved"].split("#")[0]
    tf = os.path.join(cache, "npm", hashlib.sha256(url.encode()).hexdigest() + ".tgz")
    if not os.path.exists(tf):
        os.makedirs(os.path.dirname(tf), exist_ok=True)
        data = urllib.request.urlopen(url, timeout=120).read()
        open(tf, "wb").write(data)
    data = open(tf, "rb").read()
    if e.get("integrity"):
        algo, want = e["integrity"].split()[0].split("-", 1)
        got = base64.b64encode(hashlib.new(algo, data).digest()).decode()
        if got != want:
            raise SetupError(f"integrity mismatch for {url}")
    elif "#" in e["resolved"]:
        if hashlib.sha1(data).hexdigest() != e["resolved"].split("#")[1]:
            raise SetupError(f"sha1 mismatch for {url}")
    else:
        raise SetupError(f"no integrity pin for {url}")
    return data


def unpack_npm(data, dst):
    os.makedirs(dst, exist_ok=True)
    with tarfile.open(fileobj=io.BytesIO(data)) as t:
        for m in t.getmembers():
            parts = m.name.split("/", 1)
            if len(parts) < 2 or not (m.isfile() or m.isdir()):
                continue
            m.name = parts[1]
            t.extract(m, dst, filter="data")


# ---------------------------------------------------------------- main
def setup(pj, checkout, cache, out):
    if os.path.exists(out):
        raise SetupError(f"{out} exists; the setup starts from scratch")
    commit = pj["commit"]
    os.makedirs(out)
    tar = sh(["git", "-C", checkout, "archive", "--format=tar", commit])
    with tarfile.open(fileobj=io.BytesIO(tar)) as t:
        t.extractall(out, filter="data")
    libs = []
    urls = {}
    for top, ds, fs in os.walk(out):
        if ".gitmodules" in fs:
            for p, u in gitmodules(open(os.path.join(top, ".gitmodules")).read()).items():
                urls.setdefault(("name", os.path.basename(p)), u)
    top_gm = subprocess.run(["git", "-C", checkout, "show", f"{commit}:.gitmodules"], capture_output=True)
    install_submodules(out, "", sh(["git", "-C", checkout, "ls-tree", "-r", commit]).decode(), urls, cache, libs,
                       gm_text=top_gm.stdout.decode() if top_gm.returncode == 0 else "")

    root_rel = (pj.get("project_root") or "").rstrip("/")
    root = os.path.join(out, root_rel)
    scope = [f[len(root_rel) + 1:] if root_rel else f for f in pj["scope"]]
    scope = [f for f in scope if os.path.isfile(os.path.join(root, f))]
    if not scope:
        raise SetupError("no in-scope file found in the tree")
    sub = []
    for top, ds, fs in os.walk(root):
        ds[:] = [d for d in ds if d not in ("node_modules", ".git")]
        rel = os.path.relpath(top, root)
        if rel != "." and ("foundry.toml" in fs or "remappings.txt" in fs) and not rel.split(os.sep)[0] in LIBS:
            sub += [parse_remapping(r, rel) for r in dir_remappings(top)]
            if "foundry.toml" in fs:  # a sub-project resolves `src/...`, `test/...` from its own folder, as its own forge root does
                sub += [(rel + "/", d + "/", os.path.join(rel, d) + "/") for d in sorted(ds)]
    base = [parse_remapping(r) for r in dir_remappings(root)]
    npm_maps = []
    installed = set()
    while True:
        remaps = base + sub + npm_maps
        files, missing = closure(root, scope, remaps)
        new = []
        for f, imp in missing:
            name = package_name(target_of(f, imp, remaps) or imp)
            folder = npm_folder(root, f) if name else None
            if name and folder is not None and (folder, name) not in installed:
                new.append((folder, name))
        if not new:
            break
        for folder, name in sorted(set(new)):
            e = lock_entry(os.path.join(root, folder), name)
            dst = os.path.join(folder, "node_modules", name)
            unpack_npm(fetch_tarball(e, cache), os.path.join(root, dst))
            installed.add((folder, name))
            libs.append({"kind": "npm", "path": os.path.normpath(os.path.join(root_rel, dst)), "name": name, **e,
                         "pin": f"{os.path.join(root_rel, folder, e['lock'])}"})
            npm_maps.append((folder.rstrip("/") + "/" if folder else "", f"{name}/", f"{dst}/"))
    fmt = lambda c, p, t: (f"{c}:" if c else "") + f"{p}={t}"
    rem = [fmt(*x) for x in sub + npm_maps]
    json.dump({"per_scope_file": [{"remappings": rem}]}, open(os.path.join(root, ".scout-deps.json"), "w"), indent=1)
    for l in libs:
        l["sha256"] = tree_sha(os.path.join(out, l["path"]))
    doc = {"schema": "agentsmith-scout-4b-deps/1", "contest": pj["contest"], "commit": commit, "libraries": libs,
           "remappings_added": rem, "closure_files": len(files),
           "missing": [{"from": f, "import": i} for f, i in missing]}
    json.dump(doc, open(os.path.join(out, ".deps4.json"), "w"), indent=1)
    if missing:
        raise SetupError(f"{len(missing)} imports do not resolve, e.g. {missing[0][1]!r} from {missing[0][0]}")
    return doc


def main():
    pjf, checkout, cache, out = sys.argv[1:5]
    try:
        doc = setup(json.load(open(pjf)), checkout, cache, out)
    except SetupError as e:
        print(f"[deps4] FAIL: {e}", file=sys.stderr)
        sys.exit(1)
    print(f"[deps4] ok: {len(doc['libraries'])} libraries, {doc['closure_files']} files in the in-scope closure")


if __name__ == "__main__":
    main()
