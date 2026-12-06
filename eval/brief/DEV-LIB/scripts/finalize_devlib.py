#!/usr/bin/env python3
"""DEV-LIB: write eval/brief/DEV-LIB/{manifest.json, closures/, raw/, src/} from the builder and compile-check outputs.

    python3 -I finalize_devlib.py <repo root> <work dir> <c4-meta.json> <contests clone dir>

One manifest row per finding. A located file is copied into src/ only when its SPDX licence allows redistribution (STORABLE);
everything else is recorded by sha256, origin URL and commit only.
"""
import hashlib, json, os, re, shutil, subprocess, sys, collections
ROOT, WORK, META, CDIR = sys.argv[1:5]
OUT = os.path.join(ROOT, "eval/brief/DEV-LIB")
b = json.load(open(os.path.join(WORK, "build.json"))); meta = json.load(open(META))
comp = json.load(open(os.path.join(WORK, "compile.json")))
sha = lambda x: hashlib.sha256(x).hexdigest()
STORABLE = re.compile(r"^(MIT|ISC|Apache-2\.0|BSD-[23]-Clause|(A|L)?GPL-[23]\.0(-only|-or-later)?|GPL-[23]\.0\+?|MPL-2\.0|Unlicense|CC0-1\.0|WTFPL)$")
for d in ("closures", "raw", "src"):
    os.makedirs(os.path.join(OUT, d), exist_ok=True)
def comp_of(cid):
    if not cid or cid not in comp["rows"]:
        return {"compiles": None, "reason": "not compiled (no closure)"}
    c = comp["rows"][cid]
    cl = json.load(open(os.path.join(WORK, "closures", cid, "closure.json")))
    dst = os.path.join(OUT, "closures", cid + ".json")
    if not os.path.exists(dst):
        json.dump(cl, open(dst, "w"), indent=1)
    return {"compiles": c["compiled"], "solc": c["solc"], "solc_flags": c["profile"], "tried": c["tried"], "reason": c["reason"],
            "error": (c["detail"] or "").split("\n")[0][:200] or None, "closure_files": len(cl["files"]),
            "unresolved_imports": len(cl["missing"]), "remappings": cl["remappings"], "npm": cl.get("npm") or {}, "closure": f"closures/{cid}.json"}
rows = []
for r in b["rows"]:
    if r.get("dropped"):
        continue
    s = r["contest"]; m = meta[s]; loc = r["location"]
    repo = f"https://github.com/{m['org']}/{s}"
    spdx = r.get("spdx"); stored = None
    if spdx and STORABLE.match(spdx):
        rel = f"src/{s}/{r['commit'][:10]}/{loc['file']}"
        dst = os.path.join(OUT, rel)
        if not os.path.exists(dst):
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            data = subprocess.run(["git", "-C", os.path.join(CDIR, s), "show", f"{r['commit']}:{loc['file']}"], capture_output=True, check=True).stdout
            assert sha(data) == r["sha256"]; open(dst, "wb").write(data)
        stored = rel
    is_vy = loc["file"].endswith(".vy")
    c = {"compiles": None, "reason": "Vyper file: no solc check"} if is_vy else comp_of(r.get("compile_id"))
    fx = r.get("fixed") or None
    fixed = None
    if fx and not fx.get("dropped"):
        fixed = {k: fx[k] for k in ("fix_ref", "repository", "commit", "path", "sha256", "evidence", "sealed_match", "dedupe") if k in fx}
        fixed["origin"] = f"{fx['repository']}/blob/{fx['commit']}/{fx['path']}"
        fixed["compile"] = comp_of(fx.get("compile_id"))
        fixed["stored"] = None
    rows.append({
        "id": f"{m['platform']}:{s}:{r['finding']}", "platform": m["platform"], "contest": s, "sponsor": m["sponsor"],
        "contest_dates": [m["start"][:10], m["end"][:10]], "report_date": r["report_date"], "finding": r["finding"], "severity": r["severity"],
        "class": r["class"], "class_from": r["class_from"], "original_label": r["original_label"],
        "report_url": r["report_url"], "issue_url": r["issue_url"],
        "production_code": True, "kind": f"audit contest finding ({r['severity']})",
        "origin": {"repository": repo, "commit": r["commit"], "commit_rule": r["commit_rule"], "path": loc["file"], "url": f"{repo}/blob/{r['commit']}/{loc['file']}"},
        "sha256": r["sha256"], "licence": {"spdx": spdx, "repository_licence_file": r.get("repo_licence_file"), "stored": stored is not None},
        "stored": stored,
        "location": {"tier": loc["tier"], "file": loc["file"], "lines": loc["lines"], "functions": loc["functions"], "functions_from": loc.get("functions_from"),
                     "report_links": loc["all_links"], "identifiers_named_in_report": r["functions_named"], "files_named_in_report": r["files_named"]},
        "location_documented": loc["tier"] in ("report-lines", "report-file"),
        "compile": c, "compiles": c["compiles"],
        "has_fix_reference": bool(r["fix_refs"]), "fix_refs": r["fix_refs"], "has_fixed_twin": fixed is not None, "fixed": fixed,
        "sealed_match": r["sealed_match"], "dedupe": r["dedupe"], "also_in_re_corpus_file": bool(r["dedupe"].get("re-corpus")),
        "web3bugs": r.get("web3bugs"),
    })
drops = collections.Counter(r["dropped"] for r in b["rows"] if r.get("dropped"))
summary = {
    "findings": len(rows), "contests": len({r["contest"] for r in rows}),
    "by_class": dict(collections.Counter(r["class"] for r in rows).most_common()),
    "by_severity": dict(collections.Counter(r["severity"] for r in rows)),
    "by_platform": dict(collections.Counter(r["platform"] for r in rows)),
    "by_location_tier": dict(collections.Counter(r["location"]["tier"] for r in rows)),
    "compiles": dict(collections.Counter(str(r["compiles"]) for r in rows)),
    "unique_files": len({(r["contest"], r["origin"]["commit"], r["origin"]["path"]) for r in rows}),
    "unique_files_compile": len({(r["contest"], r["origin"]["commit"], r["origin"]["path"]) for r in rows if r["compiles"]}),
    "has_fix_reference": sum(r["has_fix_reference"] for r in rows), "has_fixed_twin": sum(r["has_fixed_twin"] for r in rows),
    "fixed_twin_compiles": sum(bool(r["fixed"] and r["fixed"]["compile"]["compiles"]) for r in rows),
    "stored": sum(r["stored"] is not None for r in rows), "production_code": len(rows), "teaching": 0,
    "dropped": dict(drops),
    "by_class_compiles": {k: sum(1 for r in rows if r["class"] == k and r["compiles"]) for k in collections.Counter(r["class"] for r in rows)},
}
doc = {"schema": "agentsmith-dev-lib/1", "data_kind": "DEVELOPMENT practice library: corpus building only; no engine, analyser, grader or detection tool was run on it (solc compile check only)",
       "built": "2026-12-06", "class_vocabulary": "apps/api/src/library/classes.ts (library-classes/2026-12-03)",
       "tools_image": {"root": comp["image"]["root"], "lock_sha256": comp["image"]["lock_sha256"]},
       "checks": b["checks"], "summary": summary, "rows": rows}
json.dump(doc, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
shutil.copyfile(os.path.join(WORK, "compile.json"), os.path.join(OUT, "raw/compile.json"))
print(json.dumps(summary, indent=1))
