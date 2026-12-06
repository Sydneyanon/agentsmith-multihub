#!/usr/bin/env python3
"""RE-CORPUS: rebuild the import closure of one Solidity file at a public commit, from the same origin, without changing any text.

    python3 -I scripts/re-corpus/fetch_closure.py <spec.json> <cache dir> <out dir>

<spec.json>: {"id", "repository" (https://github.com/o/r), "commit", "path", "sha256" (the main file's recorded sha256),
  optional "project_root" (the folder holding the build files, e.g. "contracts"), "npm_root" (the folder holding package.json) and
  "npm_cutoff" (ISO date: the contest or report start date)}.

Resolution follows the repository's own build configuration at that commit:
  - remappings from remappings.txt and foundry.toml (`remappings = [...]`), longest prefix first;
  - Foundry's automatic `<lib>/` -> lib/<lib>/src|contracts|. remapping when nothing else matches;
  - relative imports against the importing file's source unit name;
  - submodules (`lib/...`) at the gitlink commit recorded in the tree, recursively;
  - node_modules/<package>/... from the npm registry at the version pinned by yarn.lock or package-lock.json;
  - a bare package import with no lock file: the highest version the package.json range allows that was published before
    npm_cutoff, or, with no package.json entry at all, the highest version published before npm_cutoff. Each package's
    version and how it was chosen is recorded in closure.json ("npm").
Each file is written to <out dir>/<its path in the repository's tree>, byte for byte. <out dir>/closure.json lists every file with
its origin (repository@commit:path or npm package@version:path) and sha256, and the remappings solc needs. The main file's sha256
must equal the recorded one, or the run stops. Nothing is compiled here.
"""
import hashlib, io, json, os, re, subprocess, sys, tarfile, urllib.request

spec_f, cache, out = sys.argv[1:4]
spec = json.load(open(spec_f))
sha = lambda b: hashlib.sha256(b).hexdigest()
os.makedirs(cache, exist_ok=True)


def repo_dir(url):
    m = re.match(r"https://github.com/([^/]+)/([^/.]+?)(?:\.git)?/?$", url)
    if not m:
        raise SystemExit(f"unsupported repository url {url}")
    d = os.path.join(cache, f"{m.group(1)}_{m.group(2)}".lower())
    if not os.path.isdir(d):
        subprocess.run(["git", "clone", "-q", "--filter=blob:none", "--no-checkout", f"https://github.com/{m.group(1)}/{m.group(2)}", d], check=True)
    return d


def git_show(d, commit, path):
    r = subprocess.run(["git", "-C", d, "show", f"{commit}:{path}"], capture_output=True)
    if r.returncode != 0:
        # the commit may be missing from a blobless clone of a submodule pinned to an unmerged commit
        subprocess.run(["git", "-C", d, "fetch", "-q", "origin", commit], capture_output=True)
        r = subprocess.run(["git", "-C", d, "show", f"{commit}:{path}"], capture_output=True)
    return r.stdout if r.returncode == 0 else None


class Tree:
    """One repository at one commit, with its submodules and node_modules mounted where its build expects them."""

    def __init__(self, url, commit):
        self.url, self.commit, self.d = url, commit, repo_dir(url)
        self.subs = {}
        gm = git_show(self.d, commit, ".gitmodules")
        if gm:
            cur = None
            for line in gm.decode().splitlines():
                m = re.match(r"\s*path\s*=\s*(\S+)", line)
                if m:
                    cur = m.group(1)
                m = re.match(r"\s*url\s*=\s*(\S+)", line)
                if m and cur:
                    ls = subprocess.run(["git", "-C", self.d, "ls-tree", commit, cur], capture_output=True, text=True).stdout.split()
                    if len(ls) >= 3 and ls[1] == "commit":
                        u = m.group(1)
                        if u.startswith("git@github.com:"):
                            u = "https://github.com/" + u.split(":", 1)[1]
                        self.subs[cur] = (u.removesuffix(".git"), ls[2])
        self._trees = {}
        self.npm = {}
        for lock in ("yarn.lock", "package-lock.json"):
            b = git_show(self.d, commit, lock)
            if not b:
                continue
            t = b.decode("utf8", "replace")
            if lock == "yarn.lock":
                for m in re.finditer(r'^"?(@?[^@\s"]+)@[^\n]*:\n\s+version "([^"]+)"', t, re.M):
                    self.npm.setdefault(m.group(1), m.group(2))
            else:
                j = json.loads(t)
                for k, v in (j.get("packages") or {}).items():
                    if k.startswith("node_modules/") and "version" in v:
                        self.npm.setdefault(k[len("node_modules/"):], v["version"])
                for k, v in (j.get("dependencies") or {}).items():
                    self.npm.setdefault(k, v.get("version"))

    def get(self, path):
        """(bytes, origin) for a path of this tree, or None."""
        for sp, (u, c) in sorted(self.subs.items(), key=lambda x: -len(x[0])):
            if path.startswith(sp + "/"):
                t = self._trees.get(sp) or self._trees.setdefault(sp, Tree(u, c))
                r = t.get(path[len(sp) + 1:])
                return r
        if path.startswith("node_modules/"):
            rest = path[len("node_modules/"):].split("/")
            pkg = "/".join(rest[:2]) if rest[0].startswith("@") else rest[0]
            inner = "/".join(rest[2:] if rest[0].startswith("@") else rest[1:])
            v = self.npm.get(pkg)
            if not v:
                return None
            files = npm_files(pkg, v)
            b = files.get(inner)
            return (b, f"npm:{pkg}@{v}:{inner}") if b is not None else None
        b = git_show(self.d, self.commit, path)
        if b is not None:
            return (b, f"{self.url}@{self.commit}:{path}")
        # the project built on a case-insensitive file system: an import whose case differs from the stored name is served the
        # stored file (recorded as case_fold in closure.json); the file's bytes are unchanged
        ls = subprocess.run(["git", "-C", self.d, "ls-tree", "--name-only", self.commit, os.path.dirname(path) + "/"], capture_output=True, text=True).stdout.split()
        hit = [x for x in ls if x.lower() == path.lower()]
        if len(hit) == 1:
            CASE_FOLD.append({"import_path": path, "stored_path": hit[0]})
            return (git_show(self.d, self.commit, hit[0]), f"{self.url}@{self.commit}:{hit[0]}")
        return None


_npm = {}
CASE_FOLD = []


def npm_files(pkg, v):
    k = f"{pkg}@{v}"
    if k in _npm:
        return _npm[k]
    tgz = os.path.join(cache, "npm", k.replace("/", "_") + ".tgz")
    if not os.path.exists(tgz):
        os.makedirs(os.path.dirname(tgz), exist_ok=True)
        base = pkg.split("/")[-1]
        urllib.request.urlretrieve(f"https://registry.npmjs.org/{pkg}/-/{base}-{v}.tgz", tgz)
    files = {}
    with tarfile.open(tgz) as tf:
        for m in tf.getmembers():
            if m.isfile():
                files[m.name.split("/", 1)[1]] = tf.extractfile(m).read()
    _npm[k] = files
    return files


root = Tree(spec["repository"], spec["commit"])
PR = spec.get("project_root", "").strip("/")
PRP = PR + "/" if PR else ""
remaps = []
b = git_show(root.d, root.commit, PRP + "remappings.txt")
if b:
    remaps += [l.strip() for l in b.decode().splitlines() if "=" in l and not l.strip().startswith("#")]
b = git_show(root.d, root.commit, PRP + "foundry.toml")
if b:
    m = re.search(r"remappings\s*=\s*\[(.*?)\]", b.decode(), re.S)
    if m:
        remaps += re.findall(r'"([^"]+=[^"]*)"', m.group(1))
rm = []
for r in remaps:
    ctx = ""
    if ":" in r.split("=")[0]:
        ctx, r = r.split(":", 1)
    a, t = r.split("=", 1)
    if a.endswith("/") and t and not t.endswith("/"):
        t += "/"  # as Foundry normalises a directory remapping
    rm.append((a, PRP + t))
rm.sort(key=lambda x: -len(x[0]))


def norm(p):
    parts = []
    for s in p.split("/"):
        if s in ("", "."):
            continue
        if s == "..":
            if parts:
                parts.pop()
            continue
        parts.append(s)
    return "/".join(parts)


def resolve(imp, importer):
    """the tree path an import string names, and the remapping used (or None)"""
    if imp.startswith("./") or imp.startswith("../"):
        return norm(os.path.dirname(importer) + "/" + imp), None
    for a, t in rm:
        if imp.startswith(a):
            return norm(t + imp[len(a):]), (a, t)
    first = imp.split("/")[0]
    for cand in (f"lib/{first}/src/", f"lib/{first}/contracts/", f"lib/{first}/"):
        p = norm(cand + imp[len(first) + 1:])
        if root.get(p):
            return p, (first + "/", cand)
    if root.get(imp):
        return imp, None
    if spec.get("npm_root") is not None or spec.get("npm_cutoff"):
        pkg = "/".join(imp.split("/")[:2]) if imp.startswith("@") else imp.split("/")[0]
        if pkg not in NPM_PICK:
            NPM_PICK[pkg] = pick_npm(pkg)
        if NPM_PICK[pkg]:
            v = NPM_PICK[pkg]["version"]
            inner = imp[len(pkg) + 1:]
            if inner in npm_files(pkg, v):
                p = f"node_modules/{pkg}/{inner}"
                VIRTUAL[p] = (npm_files(pkg, v)[inner], f"npm:{pkg}@{v}:{inner}")
                return p, (pkg + "/", f"node_modules/{pkg}/")
    if root.get("node_modules/" + imp):
        return "node_modules/" + imp, (imp.split("/")[0] + ("/" + imp.split("/")[1] if imp.startswith("@") else "") + "/", "node_modules/" + imp.split("/")[0] + ("/" + imp.split("/")[1] if imp.startswith("@") else "") + "/")
    return None, None


NPM_PICK, VIRTUAL = {}, {}


def vt(v):
    m = re.match(r"^(\d+)\.(\d+)\.(\d+)$", v)
    return tuple(map(int, m.groups())) if m else None


def satisfies(v, rng):
    x = vt(v)
    if x is None:
        return False
    for part in rng.split("||"):
        ok = True
        for tok in part.split():
            m = re.match(r"^(\^|~|>=|<=|>|<|=)?v?(\d+)(?:\.(\d+))?(?:\.(\d+))?$", tok)
            if not m:
                ok = False
                break
            op, a, b_, c = m.group(1) or "", int(m.group(2)), int(m.group(3) or 0), int(m.group(4) or 0)
            w = (a, b_, c)
            if op == "^":
                up = (a + 1, 0, 0) if a > 0 else ((0, b_ + 1, 0) if b_ > 0 else (0, 0, c + 1))
                ok = w <= x < up
            elif op == "~":
                ok = w <= x < (a, b_ + 1, 0)
            elif op == ">=":
                ok = x >= w
            elif op == "<=":
                ok = x <= w
            elif op == ">":
                ok = x > w
            elif op == "<":
                ok = x < w
            else:
                ok = x == w
            if not ok:
                break
        if ok:
            return True
    return False


def pick_npm(pkg):
    """the version of a bare-imported package: lock file, else package.json range before the cutoff, else latest before it"""
    nr = (spec.get("npm_root") or "").strip("/")
    nrp = nr + "/" if nr else ""
    for lock in (("yarn.lock", "package-lock.json") if spec.get("npm_root") is not None else ()):
        b = git_show(root.d, root.commit, nrp + lock)
        if not b:
            continue
        t = b.decode("utf8", "replace")
        if lock == "yarn.lock":
            m = re.search(r'^"?' + re.escape(pkg) + r'@[^\n]*:\n\s+version "([^"]+)"', t, re.M)
            if m:
                return {"version": m.group(1), "how": f"{nrp}yarn.lock"}
        else:
            j = json.loads(t)
            v = ((j.get("packages") or {}).get("node_modules/" + pkg) or (j.get("dependencies") or {}).get(pkg) or {}).get("version")
            if v:
                return {"version": v, "how": f"{nrp}package-lock.json"}
    meta = json.loads(urllib.request.urlopen(f"https://registry.npmjs.org/{pkg.replace('/', '%2F')}").read())
    cutoff = spec.get("npm_cutoff") or "9999"
    vers = [v for v, t in (meta.get("time") or {}).items() if vt(v) and t < cutoff]
    rng = None
    b = git_show(root.d, root.commit, nrp + "package.json") if spec.get("npm_root") is not None else None
    if b:
        pj = json.loads(b)
        rng = (pj.get("dependencies") or {}).get(pkg) or (pj.get("devDependencies") or {}).get(pkg)
    cands = [v for v in vers if satisfies(v, rng)] if rng else vers
    if not cands:
        return None
    best = max(cands, key=vt)
    return {"version": best, "how": (f"{nrp}package.json range {rng}, highest published before {cutoff}" if rng else f"no manifest entry: highest published before {cutoff}")}


def npm_virtual(q):
    """a file under node_modules/<package>/ of a package already picked by pick_npm (relative imports inside a package)"""
    if not q.startswith("node_modules/"):
        return None
    for pkg, pick in NPM_PICK.items():
        if pick and q.startswith(f"node_modules/{pkg}/"):
            inner = q[len(f"node_modules/{pkg}/"):]
            b = npm_files(pkg, pick["version"]).get(inner)
            return (b, f"npm:{pkg}@{pick['version']}:{inner}") if b is not None else None
    return None


IMP = re.compile(r'^\s*import\s+(?:[^;]*?\bfrom\s+)?["\']([^"\']+)["\']', re.M | re.S)
main = root.get(spec["path"])
if not main or sha(main[0]) != spec["sha256"]:
    raise SystemExit(f"{spec['id']}: main file missing or sha256 differs from the record")
files, used, missing, queue = {}, set(), [], [spec["path"]]
files[spec["path"]] = main
while queue:
    p = queue.pop()
    text = files[p][0].decode("utf8", "replace")
    text_nc = re.sub(r"//[^\n]*|/\*.*?\*/", "", text, flags=re.S)
    for imp in IMP.findall(text_nc):
        q, r = resolve(imp, p)
        if r:
            used.add(r)
        if q is None:
            missing.append({"from": p, "import": imp})
            continue
        if q in files:
            continue
        g = VIRTUAL.get(q) or npm_virtual(q) or root.get(q)
        if not g:
            missing.append({"from": p, "import": imp, "resolved": q})
            continue
        files[q] = g
        queue.append(q)
os.makedirs(out, exist_ok=True)
for p, (bts, _) in files.items():
    fp = os.path.join(out, p)
    os.makedirs(os.path.dirname(fp), exist_ok=True)
    open(fp, "wb").write(bts)
doc = {"id": spec["id"], "main": spec["path"], "main_sha256": spec["sha256"], "repository": spec["repository"], "commit": spec["commit"],
       "remappings": sorted(f"{a}={t}" for a, t in used), "missing": missing, "case_fold": CASE_FOLD, "project_root": PR, "npm": NPM_PICK,
       "files": sorted(({"path": p, "origin": o, "sha256": sha(b)} for p, (b, o) in files.items()), key=lambda x: x["path"])}
json.dump(doc, open(os.path.join(out, "closure.json"), "w"), indent=1)
print(f"[re-corpus] {spec['id']}: {len(files)} files, {len(missing)} unresolved imports, {len(used)} remappings")
