#!/usr/bin/env python3
"""RE-CORPUS: write eval/brief/RE-CORPUS/{manifest.json, closures/, raw/, src/} from the builder and compile-check outputs.

    python3 -I scripts/re-corpus/finalize.py <repo root> <work dir>

Sources are copied into src/ only when their licence allows it (STORE below); every other file is recorded by sha256 and URL only.
"""
import json, os, re, shutil, sys, hashlib

ROOT, WORK = sys.argv[1:3]
OUT = os.path.join(ROOT, "eval/brief/RE-CORPUS")
build = json.load(open(os.path.join(WORK, "build.json")))
comp = json.load(open(os.path.join(WORK, "compile.json")))
sha = lambda b: hashlib.sha256(b).hexdigest()
# licence permits redistribution: ISC (Kuiper contest package.json) and SPDX MIT (Ethernaut level file). Q-017 sources follow the
# Q-017 store rule (not committed); BUSL-1.1 and files with no licence are recorded by hash and URL only.
STORE = {"web3bugs:w3b-36-auction", "web3bugs:w3b-36-basket", "web3bugs:w3b-41-factory", "ethernaut:ethernaut-reentrance"}
name = lambda i: re.sub(r"[^A-Za-z0-9_.-]", "_", i)
os.makedirs(os.path.join(OUT, "closures"), exist_ok=True)
os.makedirs(os.path.join(OUT, "raw"), exist_ok=True)


def url(repo, commit, path):
    return f"{repo}/blob/{commit}/{path}"


rows = []
for r in build["rows"]:
    if r.get("dropped"):
        continue
    sides = {}
    for side in ("vulnerable", "fixed"):
        cid = f"{r['id']}/{side}"
        if cid not in comp["rows"]:
            continue
        c = comp["rows"][cid]
        cl = json.load(open(os.path.join(WORK, "closures", name(cid), "closure.json")))
        json.dump(cl, open(os.path.join(OUT, "closures", name(cid) + ".json"), "w"), indent=1)
        sides[side] = {"compiles": c["compiled"], "solc": c["solc"], "solc_flags": c["profile"], "tried": c["tried"],
                       "reason": c["reason"], "error": (c["detail"] or "").split("\n")[0][:200] or None,
                       "closure_files": len(cl["files"]), "unresolved_imports": len(cl["missing"]), "remappings": cl["remappings"],
                       "case_fold": cl["case_fold"], "npm": cl.get("npm") or {}, "closure": f"closures/{name(cid)}.json"}
        if r["id"] in STORE:
            rel = f"src/{name(r['id'])}/{side}/" + (r.get("fixed_path") if side == "fixed" and r.get("fixed_path") else r["path"]).split("/")[-1]
            dst = os.path.join(OUT, rel)
            os.makedirs(os.path.dirname(dst), exist_ok=True)
            src = os.path.join(WORK, "closures", name(cid), cl["main"])
            shutil.copyfile(src, dst)
            assert sha(open(dst, "rb").read()) == (r["fixed_sha256"] if side == "fixed" else r["sha256"])
            sides[side]["stored"] = rel
    fixed_path = r.get("fixed_path") or r["path"]
    rows.append({
        "id": r["id"], "step": r["step"], "source": r["source"], "kind": r["kind"],
        "sha256": r["sha256"],
        "origin": url(r["repository"], r["vulnerable_commit"], r["path"]),
        "licence": r["licence"], **({"dataset_licence": r["dataset_licence"]} if r.get("dataset_licence") else {}),
        "label": r["label"], "label_source": r["label_source"], "location": r["location"],
        "has_fixed_twin": bool(r.get("fixed_sha256")),
        **({"fixed": {"sha256": r["fixed_sha256"], "origin": url(r["repository"], r["fixed_commit"], fixed_path),
                      **({"evidence": r["fixed_evidence"]} if r.get("fixed_evidence") else {}),
                      "compiles": sides["fixed"]["compiles"], "solc": sides["fixed"]["solc"]}} if r.get("fixed_sha256") else {}),
        "compiles": sides["vulnerable"]["compiles"], "solc": sides["vulnerable"]["solc"],
        "compile": sides,
        "sealed_match": r["sealed_match"], "dedupe": r["dedupe"],
        "stored": "src/" if r["id"] in STORE else "hash and URL only",
    })

pos = len(rows)
summary = {
    "positives": pos,
    "positives_compiling": sum(x["compiles"] for x in rows),
    "fixed_twins": sum(x["has_fixed_twin"] for x in rows),
    "fixed_twins_compiling": sum(x.get("fixed", {}).get("compiles", False) for x in rows),
    "pairs_both_compiling": sum(x["compiles"] and x.get("fixed", {}).get("compiles", False) for x in rows),
    "by_step": {str(s): {"positives": sum(x["step"] == s for x in rows), "compiling": sum(x["step"] == s and x["compiles"] for x in rows)} for s in (1, 2)},
    "by_source": {s: {"positives": sum(x["source"] == s for x in rows), "compiling": sum(x["source"] == s and x["compiles"] for x in rows)} for s in sorted({x["source"] for x in rows})},
}
doc = {"schema": "agentsmith-re-corpus/1", "data_kind": "dev (corpus building only: no engine, rule or grader was run on any file)",
       "built": comp.get("finished_at"), "tools_image": comp["image"], "checks": build["checks"], "summary": summary, "rows": rows}
json.dump(doc, open(os.path.join(OUT, "manifest.json"), "w"), indent=1)
shutil.copyfile(os.path.join(WORK, "compile.json"), os.path.join(OUT, "raw/compile.json"))
print(json.dumps(summary))
