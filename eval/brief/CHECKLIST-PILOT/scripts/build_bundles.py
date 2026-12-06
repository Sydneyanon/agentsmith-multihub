"""CHECKLIST-PILOT: build one fresh work dir per attempt (frozen). Never run after an attempt has started in that dir.

usage: python3 -I build_bundles.py <sample.json> <closures dir> <DEV-LIB closures/ dir> <forge-std src dir> <task-template.md>
                                    <checklist-v0.md> <dispatch-template.txt> <out root> <out attempts.json>

Per attempt (pick, arm) the dir <out root>/<workdir hex>/ holds:
  - every closure file at its build path, byte for byte (each re-hashed against the committed DEV-LIB closure list; a mismatch aborts);
  - lib/forge-std/src/ (copied from the verified tools image), remappings.txt, foundry.toml (identical for both arms);
  - TASK.md: task-template.md rendered; arm B's {CHECKLIST_BLOCK} carries the full checklist-v0.md text, arm A's is empty.
Nothing else. attempts.json records, per attempt, the sha256 of TASK.md, of the dispatch prompt, and of the file listing.
"""
import hashlib
import json
import os
import shutil
import sys

CHECKLIST_WRAP = "\n## Hunting checklist\n\nUse this checklist while you hunt.\n\n<checklist>\n{text}</checklist>\n"


def sha(b):
    return hashlib.sha256(b).hexdigest()


def main():
    sample, clos, clist, fstd, tmpl, ckl, disp, root, out = sys.argv[1:10]
    s = json.load(open(sample))
    template = open(tmpl).read()
    checklist = open(ckl).read()
    dispatch = open(disp).read()
    attempts = []
    for p in s["picks"]:
        cl = json.load(open(os.path.join(clist, p["unit"] + ".json")))
        remaps = list(p["remappings"]) + ["forge-std/=lib/forge-std/src/"]
        for arm in ("A", "B"):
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
            block = CHECKLIST_WRAP.format(text=checklist) if arm == "B" else ""
            task = template.replace("{MAIN}", p["main"]).replace("{SOLC}", p["solc"]).replace("{CHECKLIST_BLOCK}", block)
            open(os.path.join(d, "TASK.md"), "w").write(task)
            prompt = dispatch.replace("{DIR}", d)
            attempts.append({"pick": p["pick"], "arm": arm, "dir": d, "order_index": p["arm_order"].index(arm),
                             "task_sha256": sha(task.encode()), "dispatch_prompt": prompt, "dispatch_sha256": sha(prompt.encode()),
                             "closure_listing_sha256": sha(json.dumps(sorted(listing)).encode())})
    json.dump({"schema": "agentsmith-checklist-pilot-attempts/1", "attempts": attempts}, open(out, "w"), indent=1)
    print(f"{len(attempts)} work dirs under {root}")


if __name__ == "__main__":
    main()
