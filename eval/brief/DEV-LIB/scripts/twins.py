#!/usr/bin/env python3
"""DEV-LIB fixed twins: for a finding whose report links a fix pull request in a sponsor repository that passed the project check,
the fixed file is the located file's counterpart at that pull request's head commit. No engine, no compile here.

    python3 -I twins.py <candidates.json (rewritten in place)> <cache dir> <allowed repos, comma separated>

The counterpart is the file at the same path, or the unique file with the same path suffix / name, in the sponsor repository at
the PR head. It is kept only if it differs from the vulnerable file at the audited commit (the PRs are merged, so the head may also carry
earlier merged fixes; that is recorded).
Writes twin specs (for fetch_closure.py) and adds row["fixed"].
"""
import hashlib, json, os, re, subprocess, sys
BUILD, CACHE, ALLOWED, CDIR = sys.argv[1:5]
allowed = set(ALLOWED.lower().split(","))
b = json.load(open(BUILD)); sha = lambda x: hashlib.sha256(x).hexdigest()
def git(d, *a):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True)
    return r.stdout if r.returncode == 0 else None
n = 0
for r in b["rows"]:
    if not r["location"]["file"]:
        continue
    for ref in r["fix_refs"]:
        o, rp, kind, num = ref.split("/")[3:7]
        if f"{o}/{rp}".lower() not in allowed or kind != "pull":
            continue
        d = os.path.join(CACHE, f"{o}_{rp}".lower())
        head = (git(d, "rev-parse", f"refs/remotes/pr/{num}") or b"").decode().strip()
        if not head:
            continue
        tree = git(d, "ls-tree", "-r", "--name-only", head).decode().split("\n")
        p = r["location"]["file"]
        cands = [t for t in tree if t == p] or [t for t in tree if p.endswith("/" + t) or t.endswith("/" + p)] or [t for t in tree if t.split("/")[-1] == p.split("/")[-1] and not re.search(r"test|mock", t, re.I)]
        if len(cands) != 1:
            continue
        new = git(d, "show", f"{head}:{cands[0]}"); old = git(os.path.join(CDIR, r["contest"]), "show", f"{r['commit']}:{p}")
        if new is None or old == new:
            continue
        r["fixed"] = {"fix_ref": ref, "repository": f"https://github.com/{o}/{rp}", "commit": head, "path": cands[0], "sha256": sha(new),
                      "differs_from_vulnerable": True,
                      "evidence": "the report's sponsor comment links this pull request as the fix; file at the PR head commit (merged; may include earlier merged fixes)"}
        n += 1
        break
json.dump(b, open(BUILD, "w"), indent=1)
print("fixed twins", n)
