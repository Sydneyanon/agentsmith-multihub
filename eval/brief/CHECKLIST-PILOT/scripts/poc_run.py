"""CHECKLIST-PILOT: compile and run each attempt's Foundry test (frozen).

usage: python3 -I poc_run.py <repo root> <attempts.json> <sample.json> <closures dir> <DEV-LIB closures/ dir> <tools image root>
                              <run root> <out dir> [pick-arm ...]

For each attempt whose work dir has test/**/*.sol: a fresh run dir gets the ORIGINAL closure (re-hashed; edits an agent made to
source files are not carried over) plus only the agent's test/**/*.sol, and a generated foundry.toml (the image's solc for the
row's version, the row's solc flags, the closure remappings, forge-std from the image, offline, ffi off, fs closed). It then runs
`scripts/tools-image.sh run --src <run dir> -- <image>/bin/forge test --offline --json` (the repo's sandbox runner).
Writes <out dir>/<pick>-<arm>.json: present, compiled, passed (>= 1 test passed and none failed), counts, exit code, log tail.
"""
import glob
import hashlib
import json
import os
import shutil
import subprocess
import sys


def main():
    repo, att, sample, clos, clist, img, runroot, outd = sys.argv[1:9]
    only = set(sys.argv[9:])
    picks = {p["pick"]: p for p in json.load(open(sample))["picks"]}
    os.makedirs(outd, exist_ok=True)
    for a in json.load(open(att))["attempts"]:
        key = f"{a['pick']:02d}-{a['arm']}"
        if only and key not in only:
            continue
        p = picks[a["pick"]]
        tests = sorted(glob.glob(os.path.join(a["dir"], "test", "**", "*.sol"), recursive=True))
        res = {"attempt": key, "present": bool(tests), "tests": [os.path.relpath(t, a["dir"]) for t in tests]}
        if tests:
            rd = os.path.join(runroot, key)
            if os.path.exists(rd):
                shutil.rmtree(rd)
            cl = json.load(open(os.path.join(clist, p["unit"] + ".json")))
            for f in cl["files"]:
                b = open(os.path.join(clos, p["unit"], f["path"]), "rb").read()
                assert hashlib.sha256(b).hexdigest() == f["sha256"], f["path"]
                dst = os.path.join(rd, f["path"])
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                open(dst, "wb").write(b)
            for t in tests:
                dst = os.path.join(rd, os.path.relpath(t, a["dir"]))
                os.makedirs(os.path.dirname(dst), exist_ok=True)
                shutil.copyfile(t, dst)
            std = os.path.join(img, "lib", "forge-std", "src")
            remaps = [f'"{r}"' for r in p["remappings"]] + [f'"forge-std/={std}/"']
            opt = "--optimize" in p["solc_flags"]
            toml = ("[profile.default]\n" f"remappings = [{', '.join(remaps)}]\n" f'allow_paths = ["{std}"]\n'
                    'src = "."\ntest = "test"\nlibs = []\noffline = true\nffi = false\nfs_permissions = []\nauto_detect_solc = false\n'
                    f'solc = "{os.path.join(img, "solc", p["solc"], "solc")}"\n' f"optimizer = {'true' if opt else 'false'}\n"
                    'out = "/agentsmith-work/out"\ncache_path = "/agentsmith-work/cache"\nbroadcast = "/agentsmith-work/broadcast"\n')
            open(os.path.join(rd, "foundry.toml"), "w").write(toml)
            env = dict(os.environ, AGENTSMITH_TOOLS_ROOT=img, TOOLS_RUN_TIMEOUT_MS="600000")
            r = subprocess.run(["scripts/tools-image.sh", "run", "--src", rd, "--", os.path.join(img, "bin", "forge"), "test", "--offline", "--json"],
                               cwd=repo, env=env, capture_output=True, text=True)
            npass = nfail = 0
            compiled = False
            for line in r.stdout.splitlines():
                line = line.strip()
                if not line.startswith("{"):
                    continue
                try:
                    j = json.loads(line)
                except ValueError:
                    continue
                for suite in j.values():
                    if isinstance(suite, dict) and "test_results" in suite:
                        compiled = True
                        for tr in suite["test_results"].values():
                            if tr.get("status") == "Success":
                                npass += 1
                            else:
                                nfail += 1
            res.update({"compiled": compiled, "passed": compiled and npass > 0 and nfail == 0, "n_pass": npass, "n_fail": nfail,
                        "exit_code": r.returncode, "stdout_tail": r.stdout[-3000:], "stderr_tail": r.stderr[-3000:]})
        else:
            res.update({"compiled": False, "passed": False})
        json.dump(res, open(os.path.join(outd, key + ".json"), "w"), indent=1)
        print(key, {k: res[k] for k in ("present", "compiled", "passed")})


if __name__ == "__main__":
    main()
