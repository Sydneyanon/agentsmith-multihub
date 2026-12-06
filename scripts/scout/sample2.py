#!/usr/bin/env python3
"""SCOUT-2 sample: fresh whole contest projects (2023-2025) with known High/Medium locations, none used by an earlier experiment.

    python3 -I scripts/scout/sample2.py <repo root> <work dir> <meta.json> <located candidates.json> <prior sample.json>... -- <out sample.json>

<work dir>/ext/contests/<slug> is a clone of the contest repository; <meta.json> is scripts/scout/scout2_meta.py's output and
<located candidates.json> DEV-LIB's parse_reports.py + locate.py output (41ef08a, unchanged) on the same contests. The prior
sample files are CHECKLIST-PILOT, FEEDER-1, HUNTER-2 and SCOUT-1's sample.json.

Rules, fixed before any scout, checker or engine output exists on these projects (SCOUT-1's rules, adapted where stated):
  1. Candidates: public Code4rena and Sherlock contests of 2023-2025 whose report is public and dated 2025-12-31 or earlier and names
     the audited commit (scout2_meta.py). Each was pre-checked before any file of it was fetched: the blind-half rule on the contest
     and report repositories and scripts/scout/scout2-precheck.mts (project-check.ts minus eval/blind-exclusions.json); the full
     project check is a pending step for the main session. Out: any contest named in an earlier experiment's sample (all of them
     are DEV-LIB 2021-22 contests; the check is repeated here) and non-Solidity contests (no .sol file in scope).
  2. Scope: the contest's own in-scope list at the audited commit: `scope.txt` in the repository root when present (Code4rena 2024),
     else the `.sol` paths in the README's scope section (from the first heading that contains "scope", not "out of scope" and is not
     a Sherlock question heading "Q: ...", to
     the next heading that contains "out of scope", or the next top-level heading). A path is mapped to the tree exactly, else by a
     unique path suffix. Files under test/, mock(s)/, script(s)/ or named *.t.sol are dropped. Interfaces stay in scope.
     project_root / npm_root for scripts/scout/project_deps.py: the deepest common folder of the scope files holding a build file
     (foundry.toml, remappings.txt, hardhat.config.*, package.json) / a package.json, else the repository root.
  3. Size: in-scope file lines (wc -l) between 450 and 5000, as SCOUT-1.
  4. Known bugs: located High/Medium rows whose location tier is `report-lines` or `report-file` and whose file is in scope;
     `report-identifier` rows are kept apart (identifier_only, not graded); rows located outside the scope list are excluded but
     still count as known bugs. Rows at the same file and function set are one graded location (SCOUT-1's rule). A project needs
     at least 4 graded locations.
  5. Sealed check, hashes only (SCOUT-1's method): sha256 of every .sol file in the tree at the audited commit against every
     *sha256 value of eval/brief/Q-017/heldout-manifest.json and eval/brief/N-12/heldout-2-manifest.json (pairs rule and wide rule).
     Name tokens of eval/reserved-sources.json on every in-scope path. Any hit: out.
  6. Selection among the eligible: one contest per sponsor (the sponsor key is the first word of the slug after the date; the
     latest contest of a sponsor is kept); then a seeded shuffle (seed 20261207) within each report year, and projects are taken
     round-robin over the years 2023, 2024, 2025 until 12 projects are taken or the eligible list is empty.
Only counts, paths, line numbers and hashes are written; nothing here reads a sealed folder.
"""
import hashlib
import json
import os
import random
import re
import subprocess
import sys

argv = sys.argv[1:]
cut = argv.index("--")
ROOT, WD, META, CAND = argv[:4]
PRIORS = argv[4:cut]
OUT = argv[cut + 1]
sha = lambda b: hashlib.sha256(b).hexdigest()
LO, HI, MIN_LOCS, TARGET, SEED = 450, 5000, 4, 12, 20261207
TESTY = re.compile(r"(^|/)(test|tests|mock|mocks|script|scripts)(/|$)|\.t\.sol$", re.I)


def git(d, *a, text=True):
    r = subprocess.run(["git", "-C", d, *a], capture_output=True, text=text)
    return r.stdout if r.returncode == 0 else None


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


def map_path(p, tree):
    p = p.strip().lstrip("./").split("#")[0]
    if p in tree:
        return p
    hits = [t for t in tree if t.endswith("/" + p)]
    if len(hits) == 1:
        return hits[0]
    # a README path may carry a leading folder the tree does not (or a blob URL's leading repository folder)
    parts = p.split("/")
    for i in range(1, len(parts)):
        q = "/".join(parts[i:])
        hits = [t for t in tree if t == q or t.endswith("/" + q)]
        if len(hits) == 1:
            return hits[0]
    return None


def scope_of(d, commit, slug, org, tree):
    sols = set(t for t in tree if t.endswith(".sol"))
    st = git(d, "show", f"{commit}:scope.txt")
    if st:
        raw = [l.strip() for l in st.splitlines() if l.strip().endswith(".sol")]
        src = "scope.txt at the audited commit"
    else:
        readme = git(d, "show", f"{commit}:README.md") or ""
        lines = readme.split("\n")
        start = next((i for i, l in enumerate(lines) if l.startswith("#") and "scope" in l.lower() and "out of scope" not in l.lower()
                      and not l.lstrip("# ").startswith("Q:")), None)
        if start is None:
            return None, "no scope section in README", []
        lvl = len(lines[start]) - len(lines[start].lstrip("#"))
        end = len(lines)
        for j in range(start + 1, len(lines)):
            l = lines[j]
            if l.startswith("#"):
                if "out of scope" in l.lower() or (len(l) - len(l.lstrip("#"))) < lvl or (len(l) - len(l.lstrip("#"))) == 1:
                    end = j
                    break
        sec = "\n".join(lines[start:end])
        raw = []
        for m in re.finditer(r"github\.com/" + org + "/" + re.escape(slug) + r"/blob/[^/\s)]+/([^)\s#]+\.sol)", sec, re.I):
            raw.append(m.group(1))
        for m in re.finditer(r"(?<![\w/.:-])((?:[\w.@-]+/)*[\w.@-]+\.sol)\b", sec):
            raw.append(m.group(1))
        src = f"README lines {start + 1}-{end} ('{lines[start].strip('# ').strip()[:40]}')"
    scope, unmapped = [], []
    for r in raw:
        p = map_path(r, sols)
        if p is None:
            if r.split("/")[-1] != r or not any(t.endswith("/" + r) for t in sols):
                unmapped.append(r)
            continue
        if not TESTY.search(p) and p not in scope:
            scope.append(p)
    return sorted(scope), src, sorted(set(unmapped))


def roots(scope, tree):
    """project_root: the deepest common folder of the scope files that holds a build file (foundry.toml, remappings.txt,
    hardhat.config.*, package.json), else ""; npm_root: the deepest such folder that holds package.json, else "" """
    common = os.path.commonpath([os.path.dirname(x) for x in scope]) if scope else ""
    parts = common.split("/") if common else []
    cands = ["/".join(parts[:i]) for i in range(len(parts), -1, -1)]
    has = lambda d, names: any((f"{d}/{n}" if d else n) in tree for n in names)
    build = ("foundry.toml", "remappings.txt", "hardhat.config.js", "hardhat.config.ts", "package.json")
    pr = next((d for d in cands if has(d, build)), "")
    nr = next((d for d in cands if has(d, ("package.json",))), "")
    return {"project_root": pr, "npm_root": nr}


def where(loc):
    return {"file": loc["file"], "lines": loc.get("lines") or [], "functions": loc.get("functions") or []}


def main():
    meta = json.load(open(META))
    cand = json.load(open(CAND))["rows"]
    prior_contests = set()
    for p in PRIORS:
        prior_contests |= set(re.findall(r"20\d\d-\d\d-[A-Za-z0-9-]+", open(p).read()))
    sealed_pairs, sealed_wide = set(), set()
    for p in ("eval/brief/Q-017/heldout-manifest.json", "eval/brief/N-12/heldout-2-manifest.json"):
        raw = open(os.path.join(ROOT, p), "rb").read()
        sha_fields(json.loads(raw).get("pairs", []), sealed_pairs)
        sealed_wide |= {x.decode() for x in re.findall(rb"\b[0-9a-f]{64}\b", raw)}
    res = json.load(open(os.path.join(ROOT, "eval/reserved-sources.json")))
    tokens = [t.lower() for r in res["reservations"] if r["kind"] == "name-token" for t in r["match"]]
    token_hit = lambda text: any(t in set(re.findall(r"[a-z0-9]+", text.lower())) for t in tokens)
    checks = {"sealed_hashes_pairs_rule": len(sealed_pairs), "sealed_hashes_wide_rule": len(sealed_wide), "sol_files_hashed": 0,
              "sealed_matches_pairs_rule": 0, "sealed_matches_wide_rule": 0, "name_token_hits": 0, "prior_contest_hits": 0}
    projects, skipped = [], []
    for slug in sorted(meta):
        m = meta[slug]
        if "audit_commit" not in m:
            skipped.append({"contest": slug, "reason": m.get("skip", "no audited commit")})
            continue
        if slug in prior_contests:
            checks["prior_contest_hits"] += 1
            skipped.append({"contest": slug, "reason": "named in an earlier experiment's sample"})
            continue
        if not m.get("report_date") or m["report_date"] > "2025-12-31":
            skipped.append({"contest": slug, "reason": "report not dated 2025-12-31 or earlier"})
            continue
        d = os.path.join(WD, "ext/contests", slug)
        commit = m["audit_commit"]
        tree = (git(d, "ls-tree", "-r", "--name-only", commit) or "").split("\n")
        scope, src, unmapped = scope_of(d, commit, slug, m["org"], tree)
        if not scope:
            skipped.append({"contest": slug, "reason": "no Solidity file in scope" + (f" ({src})" if src else "")})
            continue
        lines = sum((git(d, "show", f"{commit}:{s}", text=False) or b"").count(b"\n") for s in scope)
        rows = [r for r in cand if r["contest"] == slug]
        known, ident, excluded = [], [], []
        for r in sorted(rows, key=lambda r: r["finding"]):
            loc = r["location"]
            rid = f"{slug}:{r['finding']}"
            if loc["tier"] == "none" or not loc["file"]:
                excluded.append({"id": rid, "reason": "no location in the report text", "file": None, "lines": [], "functions": []})
                continue
            if loc["file"] not in scope:
                excluded.append({"id": rid, "reason": f"located outside the scope list ({loc['file']})", **where(loc)})
                continue
            row = {"id": rid, "severity": r["severity"], "tier": loc["tier"], "file": loc["file"],
                   "lines": loc.get("lines") or [], "functions": loc.get("functions") or [], "commit": r.get("commit")}
            (known if loc["tier"] in ("report-lines", "report-file") else ident).append(row)
        locs = {}
        for k in known:
            key = (k["file"], tuple(sorted(k["functions"]))) if k["functions"] else (k["file"], tuple(map(tuple, k["lines"])))
            locs.setdefault(key, []).append(k)
        located = [{"loc": f"{slug}#L{i + 1:02d}", "file": key[0], "functions": sorted({f for x in ms for f in x["functions"]}),
                    "lines": [ln for x in ms for ln in x["lines"]], "findings": [x["id"] for x in ms],
                    "max_severity": "High" if any(x["severity"] == "High" for x in ms) else "Medium"}
                   for i, (key, ms) in enumerate(sorted(locs.items(), key=lambda kv: (kv[0][0], str(kv[0][1]))))]
        entry = {"contest": slug, "platform": m["platform"], "repository": m["repository"], "report_repository": m["report_repository"],
                 "commit": commit, "commit_date": m["audit_commit_date"], "report_date": m["report_date"], "scope_source": src,
                 "scope": scope, "scope_unmapped": unmapped, "scope_lines": lines, "tree_sol_files": sum(1 for t in tree if t.endswith(".sol")),
                 **roots(scope, set(tree)), "npm_cutoff": m["audit_commit_date"],
                 "known_findings": len(known), "known_locations": located, "identifier_only": ident, "excluded_findings": excluded}
        why = None
        if not LO <= lines <= HI:
            why = "size"
        elif len(located) < MIN_LOCS:
            why = f"fewer than {MIN_LOCS} graded locations"
        else:
            th = [x for x in scope if token_hit(x)]
            checks["name_token_hits"] += len(th)
            sealed = {"pairs": 0, "wide": 0}
            for p in (t for t in tree if t.endswith(".sol")):
                h = sha(git(d, "show", f"{commit}:{p}", text=False) or b"")
                checks["sol_files_hashed"] += 1
                sealed["pairs"] += h in sealed_pairs
                sealed["wide"] += h in sealed_wide
            checks["sealed_matches_pairs_rule"] += sealed["pairs"]
            checks["sealed_matches_wide_rule"] += sealed["wide"]
            entry.update(sealed_matches=sealed, name_token_hits=th)
            if th or sealed["pairs"] or sealed["wide"]:
                why = "reservation/sealed"
        entry["role"] = "eligible" if why is None else "out"
        if why:
            entry["out_reason"] = why
        projects.append(entry)
    # rule 6: one contest per sponsor (the latest), then a seeded shuffle within each report year, round-robin over the years
    el = [p for p in projects if p["role"] == "eligible"]
    sponsor = lambda p: p["contest"][8:].split("-")[0].lower()
    latest = {}
    for p in sorted(el, key=lambda p: p["contest"]):
        latest[sponsor(p)] = p["contest"]
    for p in el:
        if latest[sponsor(p)] != p["contest"]:
            p["role"], p["out_reason"] = "out", f"a later contest of the same sponsor is eligible ({latest[sponsor(p)]})"
    el = [p for p in el if p["role"] == "eligible"]
    rng = random.Random(SEED)
    years = {}
    for y in ("2023", "2024", "2025"):
        ys = sorted((p for p in el if p["report_date"][:4] == y), key=lambda p: p["contest"])
        rng.shuffle(ys)
        years[y] = ys
    picked = []
    while len(picked) < TARGET and any(years.values()):
        for y in ("2023", "2024", "2025"):
            if years[y] and len(picked) < TARGET:
                picked.append(years[y].pop(0))
    for p in el:
        p["role"] = "sample" if p in picked else "reserve"
    sample = [p for p in projects if p["role"] == "sample"]
    doc = {"schema": "agentsmith-scout-2-sample/1", "rules": __doc__.split("Rules, fixed")[1].strip(), "checks": checks,
           "skipped": skipped, "selection_order": [p["contest"] for p in picked], "projects": projects,
           "summary": {"sample_projects": len(sample), "graded_locations": sum(len(p["known_locations"]) for p in sample),
                       "graded_findings": sum(p["known_findings"] for p in sample),
                       "high_locations": sum(1 for p in sample for l in p["known_locations"] if l["max_severity"] == "High"),
                       "identifier_only": sum(len(p["identifier_only"]) for p in sample), "scope_lines": sum(p["scope_lines"] for p in sample)}}
    json.dump(doc, open(OUT, "w"), indent=1)
    for p in projects:
        print(f"{p['contest']:38s} {p['role']:8s} lines={p['scope_lines']:6d} files={len(p['scope']):3d} locs={len(p['known_locations']):2d} "
              f"findings={p['known_findings']:2d} ident={len(p['identifier_only'])} excl={len(p['excluded_findings'])} {p.get('out_reason', '')}")
    for s in skipped:
        print(f"{s['contest']:38s} skipped  {s['reason']}")
    print(json.dumps(doc["summary"]), json.dumps(checks))


if __name__ == "__main__":
    main()
