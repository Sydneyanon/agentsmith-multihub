#!/usr/bin/env python3
"""DEV-LIB: turn each finding's report-text location into a file + lines at the audited commit. No compile, no engine.

    python3 -I locate.py <candidates in> <c4-meta.json> <contests clone dir> <candidates out>

Location tiers (recorded per row as location.tier):
  report-lines      the report links the file with line anchors (lines are the report's own)
  report-file       the report names the file (link without anchor, or `X.sol` in the text) and functions; lines are the named
                    functions' definitions, computed from the file
  report-identifier the report names functions only; the file is the unique non-test file of the contest code that defines one of
                    them; lines computed as above
  none              no location in the report text
The audited commit is the commit the report's links name when it exists in the contest repository, else the last commit at or
before the contest end (c4-meta.json).
"""
import json, os, re, subprocess, sys
CIN, META, CDIR, COUT = sys.argv[1:5]
meta = json.load(open(META)); cand = json.load(open(CIN))
def git(d, *a):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True)
    return r.stdout if r.returncode == 0 else None
_ls, _show = {}, {}
def ls(d, c):
    k = (d, c)
    if k not in _ls:
        o = git(d, "ls-tree", "-r", "--name-only", c)
        _ls[k] = o.decode().split("\n") if o else []
    return _ls[k]
def show(d, c, p):
    k = (d, c, p)
    if k not in _show:
        _show[k] = git(d, "show", f"{c}:{p}")
    return _show[k]
def commit_ok(d, c):
    return re.fullmatch(r"[0-9a-f]{7,40}", c or "") and git(d, "cat-file", "-e", c + "^{commit}") is not None
TESTY = re.compile(r"(^|/)(test|tests|mock|mocks|node_modules|lib/forge-std|script|scripts)(/|$)|\.t\.sol$|Mock|Test", re.I)
def blank(text):
    return re.sub(r"/\*.*?\*/|//[^\n]*|\"(?:\\.|[^\"\\])*\"", lambda m: re.sub(r"[^\n]", " ", m.group(0)), text, flags=re.S)
def block_end(lines, i):
    depth, started, j = 0, False, i
    while j < len(lines):
        if not started and ";" in lines[j] and "{" not in lines[j]:
            return None
        depth += lines[j].count("{") - lines[j].count("}"); started = started or "{" in lines[j]
        if started and depth <= 0:
            return j + 1
        j += 1
    return None
def fn_defs(text):
    """[(name, start, end)] of functions / modifiers with a body (1-based lines)"""
    lines = blank(text).split("\n"); out = []
    for i, l in enumerate(lines):
        m = re.search(r"\b(?:function|modifier)\s+([A-Za-z_]\w*)\s*\(", l) or (re.search(r"\b(constructor|fallback|receive)\s*\(", l))
        if m:
            e = block_end(lines, i)
            if e: out.append((m.group(1), i + 1, e))
    return out
for r in cand["rows"]:
    s = r["contest"]; d = os.path.join(CDIR, s); audit = meta[s]["audit_commit"]
    refs = [l["ref"] for l in r["code_links"] if commit_ok(d, l["ref"])]
    commit = refs[0] if refs else audit
    r["commit"] = commit
    r["commit_rule"] = "commit named by the report's code links" if refs else meta[s]["audit_commit_rule"]
    tree = ls(d, commit)
    loc = {"tier": "none", "file": None, "lines": None, "functions": [], "all_links": []}
    sol_links = [l for l in r["code_links"] if l["path"].endswith((".sol", ".vy"))]
    for l in sol_links:
        p = l["path"] if l["path"] in tree else None
        if p is None:  # link names a branch whose tree moved: match by path suffix in the audited tree
            hits = [t for t in tree if t.endswith("/" + l["path"].split("/")[-1])]
            p = hits[0] if len(hits) == 1 else None
        loc["all_links"].append({"path": p, "report_path": l["path"], "lines": l["lines"], "anchor_text": l["anchor_text"]})
    linked = [x for x in loc["all_links"] if x["path"]]
    named = r["functions_named"]
    def defs_of(p):
        b = show(d, commit, p)
        return fn_defs(b.decode("utf8", "replace")) if b else []
    if linked:
        counts = {}
        for x in linked: counts[x["path"]] = counts.get(x["path"], 0) + 1
        prim = max(counts, key=lambda p: (counts[p], -[x["path"] for x in linked].index(p)))
        anchored = [x["lines"] for x in linked if x["path"] == prim and x["lines"]]
        defs = defs_of(prim) if prim.endswith(".sol") else []
        loc.update(file=prim, tier="report-lines" if anchored else "report-file")
        if anchored:
            loc["lines"] = anchored
            loc["functions"] = sorted({n for n, a, b in defs for (x, y) in anchored if a <= y and x <= b})
            loc["functions_from"] = "functions whose definitions overlap the report's line anchors (computed from the file)"
        else:
            hit = [[a, b] for n, a, b in defs if n in named]
            loc["functions"] = sorted({n for n, a, b in defs if n in named}); loc["lines"] = hit or None
            loc["functions_from"] = "functions the report names, defined in the linked file"
    else:
        sols = [t for t in tree if t.endswith(".sol") and not TESTY.search(t)]
        fnamed = [f for f in r["files_named"] if any(t.endswith("/" + f + ".sol") or t == f + ".sol" for t in sols)]
        cands = []
        if fnamed:
            for f in fnamed:
                ps = [t for t in sols if t.endswith("/" + f + ".sol") or t == f + ".sol"]
                if len(ps) == 1: cands.append((ps[0], "report-file"))
        if not cands and named:
            found = {}
            for t in sols:
                for n, a, b in defs_of(t):
                    if n in named: found.setdefault(n, set()).add(t)
            for n in named:
                if len(found.get(n, ())) == 1:
                    cands.append((next(iter(found[n])), "report-identifier")); break
        if cands:
            prim, tier = cands[0]
            defs = defs_of(prim)
            hit = [[a, b] for n, a, b in defs if n in named]
            loc.update(file=prim, tier=tier, lines=hit or None, functions=sorted({n for n, a, b in defs if n in named}),
                       functions_from="functions the report names, defined in that file (lines computed from the file)")
    r["location"] = loc
json.dump(cand, open(COUT, "w"), indent=1)
from collections import Counter
print(Counter(r["location"]["tier"] for r in cand["rows"]), "with function:", sum(bool(r["location"]["functions"]) for r in cand["rows"]))
