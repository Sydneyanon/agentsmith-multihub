"""HUNTER-2 Foundry runner (frozen). One code path for (a) the arm-H agent's own test runs and (b) our graded runs afterwards.

usage: python3 -I h2run.py <config.json> [test/File.t.sol [testNameRegex]]          agent mode (what ./run-tests.sh calls)
       python3 -I h2run.py --grade <config.json> <out.json> <test/File.t.sol> [testNameRegex]   graded mode

config.json (written by build_bundles.py, kept OUTSIDE the work dir): workdir, unit, closure_dir, closure_files [[path, sha256]],
solc, optimize, remappings, tools_root, repo_root, run_root.

Each run gets a FRESH run dir <run_root>/<workdir name>-<n>/ (graded runs: <run_root>-grade/...; so the count of agent runs
per attempt can be read off <run_root>) holding:
  - the ORIGINAL closure files (re-hashed against config; an agent's edits to sources are never used);
  - agent mode: every test/**/*.sol of the work dir; graded mode: only the one named test file;
  - a generated foundry.toml: exactly CHECKLIST-PILOT poc_run.py's (image solc for the row's version, the row's optimizer flag,
    closure remappings, forge-std from the verified image, offline, ffi off, fs closed, out/cache in the sandbox workspace),
    plus fixed fuzz/invariant settings: fuzz runs 256 seed 0x2026, invariant runs 64 depth 64 seed 0x2026, failure files in
    the sandbox workspace (inline
    `forge-config` comments in a test may change them for that test).
It then runs `scripts/tools-image.sh run --src <run dir> -- <image>/bin/forge test --offline <-vvv | --json> [--match-path F]
[--match-test R]` from repo_root: the repo's sandbox (no network, non-root, read-only src, fresh workspace, verified image).
Time limit: 120 s in agent mode, 600 s in graded mode (as poc_run.py). Agent mode prints the combined output, ANSI stripped,
cut to the first 3000 and last 9000 characters when longer, then one summary line; the exit code is forge's (124 on timeout).
Graded mode writes JSON: present, compiled, passed (>= 1 test passed and none failed), counts, exit code, timed out, log tails.
"""
import glob
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys

AGENT_TIMEOUT_MS = 120_000
GRADE_TIMEOUT_MS = 600_000
HEAD, TAIL = 3000, 9000
ANSI = re.compile(r"\x1b\[[0-9;]*[A-Za-z]")
SAFE = re.compile(r"^test/[A-Za-z0-9_./-]+\.sol$")


def die(msg, code=2):
    print(f"run-tests: {msg}")
    sys.exit(code)


def toml(c):
    std = os.path.join(c["tools_root"], "lib", "forge-std", "src")
    remaps = [f'"{r}"' for r in c["remappings"]] + [f'"forge-std/={std}/"']
    return ("[profile.default]\n" f"remappings = [{', '.join(remaps)}]\n" f'allow_paths = ["{std}"]\n'
            'src = "."\ntest = "test"\nlibs = []\noffline = true\nffi = false\nfs_permissions = []\nauto_detect_solc = false\n'
            f'solc = "{os.path.join(c["tools_root"], "solc", c["solc"], "solc")}"\n' f"optimizer = {'true' if c['optimize'] else 'false'}\n"
            'out = "/agentsmith-work/out"\ncache_path = "/agentsmith-work/cache"\nbroadcast = "/agentsmith-work/broadcast"\n'
            '\n[profile.default.fuzz]\nruns = 256\nseed = "0x2026"\nfailure_persist_dir = "/agentsmith-work/cache/fuzz"\n'
            '\n[profile.default.invariant]\nruns = 64\ndepth = 64\nseed = "0x2026"\nfailure_persist_dir = "/agentsmith-work/cache/invariant"\n')


def prepare(c, tests, root):
    os.makedirs(root, exist_ok=True)
    base = os.path.basename(os.path.normpath(c["workdir"]))
    n = 1
    while True:  # O_EXCL-style claim of the next free run dir (safe when runs of one attempt overlap)
        rd = os.path.join(root, f"{base}-{n:03d}")
        try:
            os.mkdir(rd)
            break
        except FileExistsError:
            n += 1
    for rel, h in c["closure_files"]:
        b = open(os.path.join(c["closure_dir"], rel), "rb").read()
        if hashlib.sha256(b).hexdigest() != h:
            die(f"internal: closure hash mismatch {rel}", 3)
        dst = os.path.join(rd, rel)
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        open(dst, "wb").write(b)
    for t in tests:
        dst = os.path.join(rd, os.path.relpath(t, c["workdir"]))
        os.makedirs(os.path.dirname(dst), exist_ok=True)
        shutil.copyfile(t, dst)
    open(os.path.join(rd, "foundry.toml"), "w").write(toml(c))
    return rd


def forge(c, rd, extra, timeout_ms):
    env = {"PATH": os.environ.get("PATH", "/usr/local/bin:/usr/bin:/bin"), "HOME": os.environ.get("HOME", "/root"),
           "AGENTSMITH_TOOLS_ROOT": c["tools_root"], "TOOLS_RUN_TIMEOUT_MS": str(timeout_ms)}
    cmd = [os.path.join(c["repo_root"], "scripts", "tools-image.sh"), "run", "--src", rd, "--",
           os.path.join(c["tools_root"], "bin", "forge"), "test", "--offline"] + extra
    try:
        return subprocess.run(cmd, cwd=c["repo_root"], env=env, capture_output=True, text=True, timeout=timeout_ms / 1000 + 60)
    except subprocess.TimeoutExpired as e:
        return subprocess.CompletedProcess(cmd, 124, e.stdout or "", (e.stderr or "") + "\nrun-tests: outer timeout\n")


def meta(stderr):
    for line in reversed(stderr.splitlines()):
        if line.startswith('{"exitCode"'):
            try:
                return json.loads(line)
            except ValueError:
                return {}
    return {}


def match_args(path, rx):
    extra = []
    if path:
        if not SAFE.match(path) or ".." in path:
            die("the file argument must be a path under test/ ending in .sol, e.g. test/Exploit.t.sol")
        extra += ["--match-path", path]
    if rx:
        if not re.match(r"^[A-Za-z0-9_|.*^$()\[\]-]{1,120}$", rx):
            die("the test-name argument must be a simple regex of letters, digits and _ | . * ^ $ ( ) [ ] -")
        extra += ["--match-test", rx]
    return extra


def agent(cfgp, args):
    c = json.load(open(cfgp))
    if len(args) > 2:
        die("usage: ./run-tests.sh [test/File.t.sol [testNameRegex]]")
    path, rx = (args + [None, None])[:2]
    tests = sorted(glob.glob(os.path.join(c["workdir"], "test", "**", "*.sol"), recursive=True))
    if not tests:
        die("no test files: write one under test/ first")
    if path and not os.path.isfile(os.path.join(c["workdir"], path)):
        die(f"no such test file: {path}")
    rd = prepare(c, tests, c["run_root"])
    r = forge(c, rd, ["-vvv"] + match_args(path, rx), AGENT_TIMEOUT_MS)
    m = meta(r.stderr)
    err = "\n".join(l for l in r.stderr.splitlines() if not l.startswith('{"exitCode"'))
    out = ANSI.sub("", (r.stdout + ("\n" + err if err.strip() else "")))
    if len(out) > HEAD + TAIL:
        out = out[:HEAD] + f"\n... [{len(out) - HEAD - TAIL} characters cut] ...\n" + out[-TAIL:]
    print(out.rstrip())
    to = bool(m.get("timedOut")) or r.returncode == 124
    code = 124 if to else r.returncode
    print(f"run-tests: exit {code}{' (time limit 120 s reached)' if to else ''}, {m.get('durationMs', '?')} ms")
    sys.exit(code)


def grade(cfgp, outp, path, rx):
    c = json.load(open(cfgp))
    res = {"config": os.path.basename(cfgp), "test": path, "match_test": rx, "present": False, "compiled": False, "passed": False}
    full = os.path.join(c["workdir"], path or "")
    if path and SAFE.match(path) and ".." not in path and os.path.isfile(full):
        res["present"] = True
        rd = prepare(c, [full], c["run_root"] + "-grade")
        r = forge(c, rd, ["--json", "--match-path", path] + (["--match-test", rx] if rx else []), GRADE_TIMEOUT_MS)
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
        m = meta(r.stderr)
        res.update({"run_dir": rd, "compiled": compiled, "passed": compiled and npass > 0 and nfail == 0, "n_pass": npass,
                    "n_fail": nfail, "exit_code": r.returncode, "timed_out": bool(m.get("timedOut")),
                    "stdout_tail": r.stdout[-3000:], "stderr_tail": r.stderr[-3000:]})
    json.dump(res, open(outp, "w"), indent=1)
    return res


if __name__ == "__main__":
    a = sys.argv[1:]
    if a and a[0] == "--grade":
        if len(a) not in (4, 5):
            die("usage: --grade <config.json> <out.json> <test/File.t.sol> [testNameRegex]")
        r = grade(a[1], a[2], a[3], a[4] if len(a) == 5 else None)
        print({k: r[k] for k in ("present", "compiled", "passed")})
    elif a:
        agent(a[0], a[1:])
    else:
        die("usage: run-tests.sh [test/File.t.sol [testNameRegex]]")
