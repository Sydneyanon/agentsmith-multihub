#!/usr/bin/env python3
"""PHASE-B universe: the DEV-LIB files the engines run on, one unit per distinct compile input (closure).

    python3 -I scripts/phase-b/universe.py <closures-root> eval/brief/PHASE-B/universe.json

<closures-root> holds one directory per closure id (`<id>/` with the whole import closure at its build paths), as built by the DEV-LIB
pipeline (scripts/re-corpus/fetch_closure.py). Every file of every closure is re-hashed and must equal the sha256 the committed
closure record (eval/brief/DEV-LIB/closures/<id>.json) lists; any difference aborts. Nothing is scored here and no engine runs.

Units:
  - role "vulnerable": every closure a manifest row names (row.compile.closure), compiling or not;
  - role "fixed": every closure a fixed twin names (row.fixed.compile.closure).
Each unit lists the finding rows it carries and, for Foundry scoping, the union of their location functions.
Sealed check: every main-file sha256 is compared with every `*sha256` field of the pairs in eval/brief/Q-017/heldout-manifest.json
and eval/brief/N-12/heldout-2-manifest.json (hash fields only). A match is dropped and only counted.
"""
import hashlib, json, os, sys

REPO = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", ".."))
LIB = os.path.join(REPO, "eval", "brief", "DEV-LIB")


def sha(p):
    with open(p, "rb") as f:
        return hashlib.sha256(f.read()).hexdigest()


def sealed_hashes():
    out = set()
    for rel in ("eval/brief/Q-017/heldout-manifest.json", "eval/brief/N-12/heldout-2-manifest.json"):
        doc = json.load(open(os.path.join(REPO, rel)))
        def walk(x):
            if isinstance(x, dict):
                for k, v in x.items():
                    if k.endswith("sha256") and isinstance(v, str) and len(v) == 64:
                        out.add(v)
                    else:
                        walk(v)
            elif isinstance(x, list):
                for v in x:
                    walk(v)
        walk(doc.get("pairs", doc))
    return out


def main():
    root, out = sys.argv[1], sys.argv[2]
    rows = json.load(open(os.path.join(LIB, "manifest.json")))["rows"]
    units = {}

    def unit(closure_rel, role, row):
        rec = json.load(open(os.path.join(LIB, closure_rel)))
        cid = rec["id"]
        u = units.get(cid)
        if u is None:
            d = os.path.join(root, cid)
            files = []
            for f in rec["files"]:
                p = os.path.join(d, f["path"])
                h = sha(p)
                if h != f["sha256"]:
                    raise SystemExit(f"{cid}: {f['path']} sha256 {h} differs from the committed closure record {f['sha256']}")
                files.append({"path": f["path"], "sha256": h})
            if rec["main_sha256"] != sha(os.path.join(d, rec["main"])):
                raise SystemExit(f"{cid}: main sha256 differs")
            files.sort(key=lambda x: x["path"])
            u = units[cid] = {
                "id": cid, "role": role, "closure": f"eval/brief/DEV-LIB/{closure_rel}", "main": rec["main"], "main_sha256": rec["main_sha256"],
                "remappings": rec.get("remappings", []), "files": len(files),
                "files_manifest_sha256": hashlib.sha256(json.dumps(files, separators=(",", ":")).encode()).hexdigest(),
                "rows": [], "scope_functions": [], "vulnerable_unit": None,
            }
        if u["role"] != role:
            raise SystemExit(f"{cid}: used as both {u['role']} and {role}")
        u["rows"].append(row["id"])
        u["scope_functions"] = sorted(set(u["scope_functions"]) | set(row["location"]["functions"] or []))
        return u

    for r in rows:
        unit(r["compile"]["closure"], "vulnerable", r)
    for r in rows:
        if r.get("has_fixed_twin"):
            u = unit(r["fixed"]["compile"]["closure"], "fixed", r)
            v = json.load(open(os.path.join(LIB, r["compile"]["closure"])))["id"]
            if u["vulnerable_unit"] not in (None, v):
                raise SystemExit(f"{u['id']}: twin of two vulnerable units")
            u["vulnerable_unit"] = v

    sealed = sealed_hashes()
    dropped = [u["id"] for u in units.values() if u["main_sha256"] in sealed]
    kept = [u for k, u in sorted(units.items()) if k not in dropped]
    doc = {"schema": "agentsmith-phase-b-universe/1", "library": "eval/brief/DEV-LIB/manifest.json",
           "library_sha256": sha(os.path.join(LIB, "manifest.json")),
           "sealed_check": {"hashes_compared": len(sealed), "units_checked": len(units), "dropped": len(dropped)},
           "units": kept}
    with open(out, "w") as f:
        json.dump(doc, f, indent=1)
        f.write("\n")
    roles = {}
    for u in kept:
        roles[u["role"]] = roles.get(u["role"], 0) + 1
    print(f"[phase-b] universe: {len(kept)} units {roles}; sealed hashes {len(sealed)}, dropped {len(dropped)}")


if __name__ == "__main__":
    main()
