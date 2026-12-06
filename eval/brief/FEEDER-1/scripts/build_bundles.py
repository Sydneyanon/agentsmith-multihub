"""FEEDER-1: build one fresh work dir per attempt (frozen). Never run after an attempt has started in that dir.
Forked from eval/brief/CHECKLIST-PILOT/scripts/build_bundles.py; the only change is the arm block (hints instead of checklist).

usage: python3 -I build_bundles.py <sample.json> <closures dir> <DEV-LIB closures/ dir> <forge-std src dir> <task-template.md>
                                    <hints.json> <dispatch-template.txt> <out root> <out attempts.json>

Per attempt (pick, arm) the dir <out root>/<workdir hex>/ holds:
  - every closure file at its build path, byte for byte (each re-hashed against the committed DEV-LIB closure list; a mismatch aborts);
  - lib/forge-std/src/ (copied from the verified tools image), remappings.txt, foundry.toml (identical for both arms);
  - TASK.md: task-template.md rendered; arm T's {HINTS_BLOCK} carries the pick's shown hints (hints.json), arm A's is empty.
Nothing else. attempts.json records, per attempt, TASK.md's sha256, the dispatch prompt and its sha256, and the file-listing sha256.
"""
import hashlib
import json
import os
import shutil
import sys

HEADER = "Automated hints (from static analysers; many are noise, use your judgement)"


def sha(b):
    return hashlib.sha256(b).hexdigest()


def render_hints(main, shown):
    out = [f"\n## {HEADER}\n", f"Each hint names a place in `{main}` that an automated analyser flagged.\n"]
    if not shown:
        out.append("(The analysers produced no hints for this file.)\n")
    for i, h in enumerate(shown, 1):
        a, b = h["lines"]
        where = f"line {a}" if a == b else f"lines {a}-{b}"
        fn = f"function `{h['function']}`" if h["function"] else "no function"
        out.append(f"{i}. [{h['engine']}] {h['rule']}: {fn}, {where}")
    return "\n".join(out) + "\n"


def main():
    sample, clos, clist, fstd, tmpl, hintsf, disp, root, out = sys.argv[1:10]
    s = json.load(open(sample))
    template = open(tmpl).read()
    hints = {h["pick"]: h for h in json.load(open(hintsf))["picks"]}
    dispatch = open(disp).read()
    attempts = []
    for p in s["picks"]:
        cl = json.load(open(os.path.join(clist, p["unit"] + ".json")))
        remaps = list(p["remappings"]) + ["forge-std/=lib/forge-std/src/"]
        h = hints[p["pick"]]
        assert h["main"] == p["main"]
        for arm in ("A", "T"):
            d = os.path.join(root, p["workdir"][arm])
            if os.path.exists(d):
                sys.exit(f"exists, refusing to rebuild: {d}")
            listing = []
            for f in cl["files"]:
                src = os.path.join(clos, p["unit"], f["path"])
                b = open(src, "rb").read()
                if sha(b) != f["sha256"]:
                    sys.exit(f"hash mismatch {src}")
                dst = os.path.join(d, f["path"])
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                open(dst, "wb").write(b)
                listing.append([f["path"], f["sha256"]])
            shutil.copytree(fstd, os.path.join(d, "lib/forge-std/src"))
            os.makedirs(os.path.join(d, "test"))
            open(os.path.join(d, "remappings.txt"), "w").write("\n".join(remaps) + "\n")
            open(os.path.join(d, "foundry.toml"), "w").write(
                '[profile.default]\nsrc = "."\ntest = "test"\nlibs = ["lib"]\nsolc_version = "%s"\n' % p["solc"])
            block = render_hints(p["main"], h["shown"]) if arm == "T" else ""
            task = template.replace("{MAIN}", p["main"]).replace("{SOLC}", p["solc"]).replace("{HINTS_BLOCK}", block)
            open(os.path.join(d, "TASK.md"), "w").write(task)
            prompt = dispatch.replace("{DIR}", d)
            attempts.append({"pick": p["pick"], "arm": arm, "dir": d, "order_index": p["arm_order"].index(arm),
                             "n_hints_shown": len(h["shown"]) if arm == "T" else 0,
                             "task_sha256": sha(task.encode()), "dispatch_prompt": prompt, "dispatch_sha256": sha(prompt.encode()),
                             "closure_listing_sha256": sha(json.dumps(sorted(listing)).encode())})
    json.dump({"schema": "agentsmith-feeder-1-attempts/1", "attempts": attempts}, open(out, "w"), indent=1)
    print(f"{len(attempts)} work dirs under {root}")


if __name__ == "__main__":
    main()
