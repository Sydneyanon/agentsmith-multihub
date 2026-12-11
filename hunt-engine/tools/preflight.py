#!/usr/bin/env python3
"""Before a hunt: build the contest and run its own tests, then hand the reviewers one working testbed.

  tools/preflight.py <clone-dir-with-its-tests> <run-dir>

Why (11 Dec 2026, from the runs so far):
- Foundry 1.10 runs every call in a test as its own transaction by default (isolate = true). Temporary (EIP-1153)
  storage is wiped between calls, so GTE's own test failed and reviewers had to work around it. Contest-era Foundry
  ran a test as one transaction. The testbed and the contest tests run with isolate off, as the contest did.
- Reviewers built their own testbeds from symlinks; plain `forge test` then failed (sources outside the allowed
  paths, duplicate source units: Covenant, Panoptic). The testbed here is a real copy, so no symlink is needed.
- A broken build was found by the reviewers mid-hunt. Here it stops the prep before any reviewer starts.

Writes <run>/testbed (a copy of the contest without its tests; reviewers put tests in testbed/test) and
<run>/ai-tasks/review/preflight.json. Exit 0: build ok (contest tests may fail; their names are listed, nothing more).
Exit 3: build failed, or every contest test failed: the hunt must not start.
Only test NAMES and counts are recorded, never the contest tests' text (they stay out of the reviewers' view).
"""
import json, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

SKIP = {".git", "out", "cache", ".hunt-removed", "broadcast"}
TEST_DIRS = ("test", "tests")
RESULT = re.compile(r"^\[(PASS|FAIL)[^\]]*\]\s+(\S+?)\(")


def env(isolate=False):
    e = dict(os.environ)
    e["FOUNDRY_ISOLATE"] = "true" if isolate else "false"
    return e


def set_isolate_off(toml: Path) -> bool:
    """add `isolate = false` under [profile.default] unless an isolate key is already there; True if changed"""
    if not toml.exists(): return False
    text = toml.read_text()
    if re.search(r"(?m)^\s*isolate\s*=", text): return False
    if re.search(r"(?m)^\[profile\.default\]\s*$", text):
        text = re.sub(r"(?m)^\[profile\.default\]\s*$", "[profile.default]\nisolate = false", text, count=1)
    else:
        text = "[profile.default]\nisolate = false\n\n" + text
    toml.write_text(text); return True


def copy_tree(src: Path, dst: Path, drop_tests=False):
    def ignore(d, names):
        out = {n for n in names if n in SKIP}
        if drop_tests and Path(d) == src: out |= {n for n in names if n in TEST_DIRS}
        return out
    shutil.copytree(src, dst, symlinks=False, ignore=ignore, dirs_exist_ok=False)


def run(cmd, cwd, timeout, isolate=False):
    try:
        r = subprocess.run(cmd, cwd=cwd, capture_output=True, text=True, timeout=timeout, env=env(isolate))
        return r.returncode, r.stdout + r.stderr
    except subprocess.TimeoutExpired:
        return None, f"timed out after {timeout}s"
    except OSError as e:
        return None, str(e)


def results(text):
    out = {}
    for line in text.splitlines():
        m = RESULT.match(line.strip())
        if m: out[m.group(2)] = m.group(1)
    return out


def preflight(clone: Path, rundir: Path, build_timeout=1800, test_timeout=1800):
    rep = {"tool": "preflight", "framework": None, "isolate": False, "build": None, "tests": None, "testbed": None, "stop": None}
    errs = rundir / "ai-tasks" / "review" / "prep-errors"; errs.mkdir(parents=True, exist_ok=True)
    if not (clone / "foundry.toml").exists():
        rep["framework"] = "not foundry"
        rep["stop"] = None
        rep["note"] = "no foundry.toml: build and tests not checked here; reviewers set up their own runner"
        return rep
    rep["framework"] = "foundry"
    with tempfile.TemporaryDirectory(prefix="preflight-") as tmp:
        work = Path(tmp) / "c"; copy_tree(clone, work)
        set_isolate_off(work / "foundry.toml")
        code, out = run(["forge", "build"], work, build_timeout)
        (errs / "preflight-build.log").write_text(out[-200000:])
        rep["build"] = "ok" if code == 0 else "failed"
        if code != 0:
            rep["stop"] = "the contest does not build (see prep-errors/preflight-build.log)"
            return rep
        has_tests = any((work / d).is_dir() for d in TEST_DIRS)
        if has_tests:
            code, out = run(["forge", "test"], work, test_timeout)
            (errs / "preflight-tests.log").write_text("\n".join(l for l in out.splitlines() if RESULT.match(l.strip()) or "Suite result" in l or "Ran " in l)[-100000:])
            res = results(out)
            failed = sorted(n for n, s in res.items() if s == "FAIL")
            rep["tests"] = {"ran": len(res), "passed": len(res) - len(failed), "failed": failed[:200], "timed_out": code is None}
            if failed:
                # the same failures with isolate on: tells reviewers which ones the Foundry default would have broken
                code2, out2 = run(["forge", "test", "--match-test", "|".join(re.escape(n) for n in failed[:50])], work, test_timeout, isolate=True)
                rep["tests"]["fail_with_isolate_too"] = sorted(n for n, s in results(out2).items() if s == "FAIL")
            if res and not (len(res) - len(failed)):
                rep["stop"] = "every contest test failed: the toolchain does not match the contest (see prep-errors/preflight-tests.log)"
                return rep
        else:
            rep["tests"] = {"ran": 0, "note": "the contest ships no test folder"}
    tb = rundir / "testbed"
    if tb.exists(): shutil.rmtree(tb)
    copy_tree(clone, tb, drop_tests=True); (tb / "test").mkdir(exist_ok=True)
    set_isolate_off(tb / "foundry.toml")
    rep["testbed"] = str(tb.relative_to(rundir))
    rep["note"] = ("testbed is a real copy (no symlinks), the contest's own tests left out, isolate off as in contest-era "
                   "Foundry. Put tests in testbed/test and run `forge test` there. A proof that passes only with isolate "
                   "off must also say why one transaction is realistic (live_package replays it both ways).")
    return rep


def main(argv):
    if len(argv) != 3:
        print(__doc__); return 2
    clone, rundir = Path(argv[1]).resolve(), Path(argv[2]).resolve()
    rep = preflight(clone, rundir)
    out = rundir / "ai-tasks" / "review" / "preflight.json"; out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(rep, indent=1))
    if rep["stop"]:
        print(f"PREFLIGHT FAILED: {rep['stop']}"); return 3
    t = rep.get("tests") or {}
    print(f"PREFLIGHT OK: {rep['framework']}, build {rep['build']}, contest tests {t.get('passed', '-')}/{t.get('ran', '-')} passed, testbed {rep['testbed']}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv))
