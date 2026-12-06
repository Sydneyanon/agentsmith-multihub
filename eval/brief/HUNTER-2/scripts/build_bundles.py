"""HUNTER-2: build one fresh work dir per attempt (frozen). Never run after an attempt has started in that dir.
Fork of eval/brief/FEEDER-1/scripts/build_bundles.py (41ef08a). Arm A is built exactly as FEEDER-1's arm A (template
task-template-A.md = FEEDER-1's task-template.md byte for byte, empty {HINTS_BLOCK}). Arm H gets task-template-H.md, its tips,
and run-tests.sh; its runner config lives OUTSIDE the work dir.

usage: python3 -I build_bundles.py <sample.json> <closures dir> <DEV-LIB closures/ dir> <forge-std src dir> <task-template-A.md>
         <task-template-H.md> <hints.json> <dispatch-template.txt> <h2run.py> <tools root> <repo root> <h2 root> <out attempts.json>

<h2 root> gets: w/<hex>/ (the work dirs), bin/h2run.py (byte copy of the frozen runner), cfg/<hex>.json (runner configs, both
arms: arm H's run-tests.sh and our graded runs of both arms use them),
runs/ (the runner's run dirs, created on use).
Per attempt the work dir holds:
  - every closure file at its build path, byte for byte (re-hashed against the committed DEV-LIB closure list);
  - lib/forge-std/src/ (copied from the verified tools image), remappings.txt, foundry.toml (identical for both arms, as FEEDER-1);
  - an empty test/;
  - TASK.md (rendered template);
  - arm H only: run-tests.sh (`exec python3 -I <h2 root>/bin/h2run.py <h2 root>/cfg/<hex>.json "$@"`).
attempts.json records, per attempt: TASK.md sha256, dispatch prompt and sha256, closure-listing sha256, and for arm H the
run-tests.sh and config sha256.
"""
import hashlib
import json
import os
import shutil
import sys


def sha(b):
    return hashlib.sha256(b).hexdigest()


def render_tips(shown):
    if not shown:
        return "(The analysers produced no tips for this file.)\n"
    out = []
    for i, h in enumerate(shown, 1):
        a, b = h["lines"]
        where = f"line {a}" if a == b else f"lines {a}-{b}"
        fn = f"function `{h['function']}`" if h["function"] else "no function"
        out.append(f"{i}. [{h['engine']}] {h['rule']}: {fn}, {where}")
    return "\n".join(out) + "\n"


def main():
    (sample, clos, clist, fstd, tmpl_a, tmpl_h, hintsf, disp, runner, tools, repo, h2, out) = sys.argv[1:14]
    s = json.load(open(sample))
    ta, th = open(tmpl_a).read(), open(tmpl_h).read()
    hints = {h["pick"]: h for h in json.load(open(hintsf))["picks"]}
    dispatch = open(disp).read()
    root, bindir, cfgdir = (os.path.join(h2, x) for x in ("w", "bin", "cfg"))
    for d in (bindir, cfgdir):
        os.makedirs(d, exist_ok=True)
    rb = open(runner, "rb").read()
    binp = os.path.join(bindir, "h2run.py")
    if os.path.exists(binp) and open(binp, "rb").read() != rb:
        sys.exit(f"{binp} exists and differs from {runner}")
    open(binp, "wb").write(rb)
    attempts = []
    for p in s["picks"]:
        cl = json.load(open(os.path.join(clist, p["unit"] + ".json")))
        remaps = list(p["remappings"]) + ["forge-std/=lib/forge-std/src/"]
        h = hints[p["pick"]]
        assert h["main"] == p["main"]
        for arm in ("A", "H"):
            hx = p["workdir"][arm]
            d = os.path.join(root, hx)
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
            rec = {"pick": p["pick"], "arm": arm, "dir": d, "order_index": p["arm_order"].index(arm)}
            # runner config, OUTSIDE the work dir, for both arms: arm H's run-tests.sh uses it; our graded runs use it for both
            cfg = {"workdir": d, "unit": p["unit"], "closure_dir": os.path.abspath(os.path.join(clos, p["unit"])),
                   "closure_files": listing, "solc": p["solc"], "optimize": "--optimize" in p["solc_flags"],
                   "remappings": list(p["remappings"]), "tools_root": tools, "repo_root": os.path.abspath(repo),
                   "run_root": os.path.join(h2, "runs")}
            cb = (json.dumps(cfg, indent=1) + "\n").encode()
            cfgp = os.path.join(cfgdir, hx + ".json")
            open(cfgp, "wb").write(cb)
            rec.update({"runner_config": cfgp, "runner_config_sha256": sha(cb), "h2run_sha256": sha(rb)})
            if arm == "A":
                task = ta.replace("{MAIN}", p["main"]).replace("{SOLC}", p["solc"]).replace("{HINTS_BLOCK}", "")
                rec["n_tips_shown"] = 0
            else:
                task = (th.replace("{MAIN}", p["main"]).replace("{SOLC}", p["solc"]).replace("{DIR}", d)
                        .replace("{TIPS}", render_tips(h["shown"])))
                sh = f'#!/bin/sh\n# Runs your Foundry tests offline in a sandbox. Usage: run-tests.sh [test/File.t.sol [testNameRegex]]\nexec python3 -I {binp} {cfgp} "$@"\n'
                rp = os.path.join(d, "run-tests.sh")
                open(rp, "w").write(sh)
                os.chmod(rp, 0o755)
                rec.update({"n_tips_shown": len(h["shown"]), "tips_shown": h["shown"], "run_tests_sh_sha256": sha(sh.encode())})
            open(os.path.join(d, "TASK.md"), "w").write(task)
            prompt = dispatch.replace("{DIR}", d)
            rec.update({"task_sha256": sha(task.encode()), "dispatch_prompt": prompt, "dispatch_sha256": sha(prompt.encode()),
                        "closure_listing_sha256": sha(json.dumps(sorted(listing)).encode())})
            attempts.append(rec)
    # dispatch order: picks in order, within a pick its arm_order
    attempts.sort(key=lambda a: (a["pick"], a["order_index"]))
    for i, a in enumerate(attempts, 1):
        a["dispatch_index"] = i
    json.dump({"schema": "agentsmith-hunter-2-attempts/1", "attempts": attempts}, open(out, "w"), indent=1)
    print(f"{len(attempts)} work dirs under {root}")


if __name__ == "__main__":
    main()
