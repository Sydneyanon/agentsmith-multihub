"""The one current-rules pointer (RULES-CURRENT.json; AUTOPILOT.md step 0). Read-only.
  python3 hunt-engine/tools/rules_current.py [--json]
Checks that every file it names exists and holds its section heading, and that at most one candidate is registered;
prints the rules version and a sha256 per file, which the run copies into run.json and its run record, so a grade
always knows exactly which text the run read. Exit 1 if anything is missing: stop and report, do not hunt."""
import hashlib, json, sys
sys.path.insert(0, __import__("os").path.dirname(__file__))
import apcommon as C


def check(r, root=C.ROOT):
    problems, files = [], {}
    if not r or "current" not in r:
        return ["RULES-CURRENT.json missing or has no 'current'"], files
    for key, e in r["current"].items():
        p = root / e["path"]
        if not p.exists():
            problems.append(f"{key}: {e['path']} does not exist"); continue
        text = p.read_text(errors="replace")
        if e.get("section") and e["section"] not in text:
            problems.append(f"{key}: section {e['section']!r} not found in {e['path']}")
        files[key] = {"path": e["path"], "version": e.get("version"), "sha256": hashlib.sha256(p.read_bytes()).hexdigest()}
    cand = r.get("candidate")
    if isinstance(cand, list):
        problems.append("more than one candidate rule change registered (one at a time)")
    elif cand:
        for k in ("id", "replaces", "weakness", "tuned_on", "condition", "registered_on"):
            if not cand.get(k):
                problems.append(f"candidate is missing {k!r}")
        for key, e in (cand.get("replaces") or {}).items():
            if key not in r["current"]:
                problems.append(f"candidate replaces unknown key {key!r}")
            if not (root / e.get("path", "")).exists():
                problems.append(f"candidate file {e.get('path')} does not exist")
    return problems, files


def main(argv):
    r = C.rules()
    problems, files = check(r)
    out = {"rules_version": r.get("rules_version"), "files": files, "candidate": (r.get("candidate") or {}).get("id"), "problems": problems}
    if "--json" in argv:
        print(json.dumps(out, indent=1))
    else:
        print(f"rules {out['rules_version']}; candidate: {out['candidate'] or 'none'}")
        for k, f in files.items():
            print(f"  {k:20s} {f['path']} (v{f['version']}) {f['sha256'][:12]}")
        for p in problems:
            print("PROBLEM", p)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
