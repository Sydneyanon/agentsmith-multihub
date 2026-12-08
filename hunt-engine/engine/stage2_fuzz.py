"""Stage 2: shared Chimera harness -> Foundry invariant, Medusa, Echidna 2.4, ItyFuzz. Short wide runs, then longer
runs restricted to money-function wrappers. Every failing sequence is turned into a Foundry repro test (stage4)."""
import os, json, re, time, shutil, concurrent.futures as cf
from pathlib import Path
from .common import write_json, read_json, which, tail
from . import harness as H



def _grace(seconds):
    """v1.7: time a fuzzer may run past its budget to shrink and exit. Was a flat 15-25 minutes, which let a 14-minute
    check run 50 (Munchables: Echidna shrinking at one step a second). Now half the budget, between 2 and 10 minutes."""
    return int(min(600, max(120, seconds * 0.5)))

def _split_top(s):
    """'(1, [2,3], "a,b")' -> ['1', '[2,3]', '"a,b"']: top-level comma split (medusa/echidna give one string)"""
    s = (s or "").strip()
    if s.startswith("(") and s.endswith(")"): s = s[1:-1]
    out, depth, cur, q = [], 0, "", False
    for ch in s:
        if ch == '"': q = not q
        if not q and ch in "([": depth += 1
        if not q and ch in ")]": depth -= 1
        if ch == "," and depth == 0 and not q: out.append(cur.strip()); cur = ""
        else: cur += ch
    if cur.strip(): out.append(cur.strip())
    return out

def _write_summary(run, res):
    """v1.3: every call's args stored as a list for all tools (medusa/echidna strings printed char by char before)"""
    for r in res.get("runs", []) or []:
        for b in r.get("breaks", []) or []:
            for c in b.get("sequence", []) or []:
                if isinstance(c.get("args"), str): c["args"] = _split_top(c["args"])
    write_json(run.dir / "stage2/summary.json", res)

def prepare_harness(run, model, promises, info):
    ws = run.ws
    mode = run.cfg.get("harness", "auto")
    ai_dir = Path(run.cfg.get("harness_dir") or (run.dir / "ai-tasks/harness"))
    res = {"mode": None}
    used = H.install_ai_harness(ws, ai_dir) if mode in ("auto", "ai") else []
    if used and (ws / H.HDIR / "Setup.sol").exists():
        res["mode"] = "ai"; res["ai_files"] = used; res["ai_dir"] = str(ai_dir)
        if not (ws / H.HDIR / "TargetFunctions.sol").exists() or not (ws / H.HDIR / "Properties.sol").exists():
            run.note("AI harness incomplete (need Setup.sol, Properties.sol, TargetFunctions.sol); falling back to generic for missing files")
    else:
        if mode == "ai":
            run.note(f"--harness ai requested but no AI harness in {ai_dir}; using generic")
        res["mode"] = "generic"
        res.update(H.generate_generic(ws, model, promises, info))
    props, wrappers = H.parse_harness(ws)
    try:
        pc = H.promise_coverage(ws, ai_dir, promises)
        write_json(run.dir / "stage2/promise-coverage.json", pc); res["promise_missing"] = pc["missing"]
        if pc["missing"]: run.note(f"harness leaves {len(pc['missing'])}/{pc['top']} top promises unbound and undeclared: {', '.join(pc['missing'])}")
    except Exception as ex:
        run.note(f"promise coverage check failed: {ex}")
    try:
        rv = H.review_intake(run, ws)
        if rv is not None:
            write_json(run.dir / "stage2/review-proofs.json", rv); res["review"] = {k: rv[k] for k in ("proven", "unbound")}
            run.note(f"AI review: {len(rv['claims'])} claims, {len(rv['proven'])} with a replayed proof, {len(rv['unbound'])} proven but not bound to a property: {', '.join(rv['unbound']) or 'none'}")
    except Exception as ex:
        run.note(f"review intake failed: {ex}")
    try:
        cg = H.coverage_gate(run, ws, model)
        write_json(run.dir / "stage2/coverage-gate.json", cg); res["money_never_exercised"] = len(cg["never_exercised"])
        if cg["never_exercised"]:
            run.note(f"coverage gate: {len(cg['never_exercised'])}/{cg['money_functions']} money functions are never exercised by the harness: "
                     + ", ".join(f"{g['contract']}.{g['function']}" for g in cg["never_exercised"][:12]))
    except Exception as ex:
        run.note(f"coverage gate failed: {ex}")
    res.update(H.write_runners(ws, props, wrappers))
    rc, dt, out = run.sh(["forge", "build", "--build-info"], "stage2-harness-build", timeout=2400)
    res["build_rc"], res["build_seconds"] = rc, dt
    if rc != 0:
        res["build_error_tail"] = out[-3000:]
    (run.dir / "stage2/harness").mkdir(exist_ok=True)
    for f in (ws / H.HDIR).glob("*.sol"):
        shutil.copy(f, run.dir / "stage2/harness" / f.name)
    write_json(run.dir / "stage2/harness.json", res)
    return res

# ---------------- Foundry invariant ----------------
def parse_foundry_text(txt):
    txt = re.sub(r"\x1b\[[0-9;]*m", "", txt)
    breaks = []
    heads = list(re.finditer(r"\[FAIL(?::\s*([^\]]*))?\]\s+(invariant_\w+)", txt))
    for i, m in enumerate(heads):
        endpos = heads[i + 1].start() if i + 1 < len(heads) else len(txt)
        b = txt[m.start():endpos]
        calls = []
        for cm in re.finditer(r"calldata=(\w+)\(([^)]*)\)\s+args=\[(.*)\]\s*$", b, re.M):
            args = re.sub(r"\s\[[-0-9.e+]+\]", "", cm.group(3))
            w = re.search(r"warp=(\d+)", b[:cm.start()].splitlines()[-1] if b[:cm.start()].splitlines() else "")
            line = [l for l in b[:cm.end()].splitlines() if l.strip()]
            line = line[-1] if line else ""
            snd = re.search(r"sender=(0x[0-9a-fA-F]+)", line)
            wr = re.search(r"\bwarp=(\d+)", line); rl = re.search(r"\broll=(\d+)", line)
            calls.append({"fn": cm.group(1), "types": cm.group(2), "args": args, "sender": snd.group(1) if snd else None,
                          "warp": int(wr.group(1)) if wr else None, "roll": int(rl.group(1)) if rl else None})
        breaks.append({"test": m.group(2), "property": m.group(2).replace("invariant_", ""), "reason": (m.group(1) or "")[:500],
                       "sequence": calls, "text": b[:4000]})
    # the -vvv log prints each failing invariant twice (live + summary): keep the copy that has the shrunk sequence
    best = {}
    for b in breaks:
        k = b["test"]
        if k not in best or len(b["sequence"]) > len(best[k]["sequence"]): best[k] = b
    return list(best.values())

def run_foundry(run, seconds, label, depth=100):
    out = {"tool": "foundry-invariant", "phase": label, "breaks": []}
    env_extra = f"FOUNDRY_INVARIANT_TIMEOUT={int(seconds)} FOUNDRY_INVARIANT_RUNS=100000000 FOUNDRY_INVARIANT_DEPTH={depth} FOUNDRY_INVARIANT_FAIL_ON_REVERT=false"
    # isolate Foundry's build: while it runs it writes a partial incremental build-info (source_edits only) into
    # out/build-info, which breaks crytic-compile for the Medusa/Echidna runs going in parallel
    cmd = f"{env_extra} FOUNDRY_OUT=out-foundry-inv FOUNDRY_CACHE_PATH=cache-foundry-inv forge test --match-contract '^CryticToFoundry$' -vvv"
    rc, dt, _ = run.sh(cmd, f"stage2-foundry-{label}", shell=True, timeout=int(seconds) + _grace(seconds))
    txt = (run.dir / f"logs/stage2-foundry-{label}.log").read_text(errors="replace").split("\n$ ")[-1]
    out["rc"], out["seconds"] = rc, dt
    out["breaks"] = parse_foundry_text(txt)
    m = re.search(r"invariants \(runs: (\d+), calls: (\d+), reverts: (\d+)\)", txt)
    if m: out["runs"], out["calls"], out["reverts"] = map(int, m.groups())
    if rc not in (0, 1) and not out["breaks"]: out["error_tail"] = txt[-2000:]
    return out

# ---------------- Medusa ----------------
def medusa_cfg(run, seconds, workers, target_sigs=None, label="short"):
    if not target_sigs:   # whitelist the harness wrappers: no direct calls to callbacks / hunt_assertAll / setup helpers
        target_sigs = [f"CryticTester.{s}" for s in H.target_signatures(run.ws)]
    cfg = {
        "fuzzing": {"workers": workers, "workerResetLimit": 50, "timeout": int(seconds), "testLimit": 0, "shrinkLimit": 500,
                    "callSequenceLength": 100, "pruneFrequency": 5, "corpusDirectory": f"medusa-corpus",
                    "coverageEnabled": True, "coverageFormats": ["lcov"], "coverageExclusions": [], "revertReporterEnabled": False,
                    "targetContracts": ["CryticTester"], "predeployedContracts": {}, "targetContractsBalances": [], "constructorArgs": {},
                    "deployerAddress": "0x30000", "senderAddresses": ["0x10000", "0x20000", "0x30000"],
                    "blockNumberDelayMax": 60480, "blockTimestampDelayMax": 604800, "transactionGasLimit": 12500000,
                    "testing": {"stopOnFailedTest": False, "stopOnFailedContractMatching": False, "stopOnNoTests": True,
                                "testAllContracts": False, "testViewMethods": True, "verbosity": 1,
                                "assertionTesting": {"enabled": True, "panicCodeConfig": {"failOnCompilerInsertedPanic": False, "failOnAssertion": True,
                                    "failOnArithmeticUnderflow": False, "failOnDivideByZero": True, "failOnEnumTypeConversionOutOfBounds": False,
                                    "failOnIncorrectStorageAccess": False, "failOnPopEmptyArray": False, "failOnOutOfBoundsArrayAccess": True,
                                    "failOnAllocateTooMuchMemory": False, "failOnCallUninitializedVariable": False}},
                                "propertyTesting": {"enabled": True, "testPrefixes": ["property_"]},
                                "optimizationTesting": {"enabled": False, "testPrefixes": ["optimize_"]},
                                "targetFunctionSignatures": target_sigs or [], "excludeFunctionSignatures": []},
                    "chainConfig": {"codeSizeCheckDisabled": True, "cheatCodes": {"cheatCodesEnabled": True, "enableFFI": False},
                                    "skipAccountChecks": True, "forkConfig": {"forkModeEnabled": False, "rpcUrl": "", "rpcBlock": 1, "poolSize": 20}}},
        "compilation": {"platform": "crytic-compile", "platformConfig": {"target": ".", "solcVersion": "", "exportDirectory": f"crytic-export-medusa-{label}",
                                                                          "args": ["--foundry-compile-all", "--ignore-compile"]}},
        "slither": {"useSlither": False, "cachePath": "slither_results.json", "args": []},
        "logging": {"level": "info", "logDirectory": "", "noColor": True}}
    p = run.ws / f"medusa-{label}.json"
    p.write_text(json.dumps(cfg, indent=1)); shutil.copy(p, run.dir / f"stage2/medusa-{label}.json")
    return p

def parse_medusa(logtext):
    logtext = re.sub(r"\x1b\[[0-9;]*m", "", logtext)
    breaks = []
    heads = list(re.finditer(r"\[FAILED\]\s+(Property|Assertion) Test:\s+CryticTester\.(\w+)\(", logtext))
    for i, m in enumerate(heads):
        endpos = heads[i + 1].start() if i + 1 < len(heads) else len(logtext)
        b = logtext[m.start():endpos]
        b = re.split(r"\n.*(?:\[PASSED\]|Test summary)", b)[0]
        calls = []
        for cm in re.finditer(r"\d+\)\s+CryticTester\.(\w+)\(([^)]*)\)\((.*?)\)\s*\(block=(\d+),\s*time=(\d+)[^\n]*?sender=(0x[0-9a-fA-F]+)", b):
            calls.append({"fn": cm.group(1), "types": cm.group(2), "args": cm.group(3), "block": int(cm.group(4)), "time": int(cm.group(5)), "sender": cm.group(6)})
        breaks.append({"kind": m.group(1).lower(), "property": m.group(2), "sequence": calls, "text": b[:4000]})
    return breaks

def run_medusa(run, seconds, workers, label, target_sigs=None):
    prepare_crytic_artifacts(run)
    out = {"tool": "medusa", "phase": label}
    if not which("medusa"): out["rc"] = "missing"; return out
    p = medusa_cfg(run, seconds, workers, target_sigs, label)
    rc, dt, _ = run.sh(["medusa", "fuzz", "--config", p.name], f"stage2-medusa-{label}", timeout=int(seconds) + _grace(seconds))
    txt = (run.dir / f"logs/stage2-medusa-{label}.log").read_text(errors="replace").split("\n$ ")[-1]
    out.update(rc=rc, seconds=dt, breaks=parse_medusa(txt))
    m = re.findall(r"calls: (\d+)", txt); out["calls"] = int(m[-1]) if m else None
    if "Error" in txt and not out["breaks"] and rc not in (0, "timeout"):
        out["error_tail"] = txt[-2000:]
    return out


def prepare_crytic_artifacts(run):
    """crytic-compile (Medusa/Echidna) fails on partial Foundry build-info files (only `source_edits`, no input/output):
    FileNotFoundError <id>.output.json / 'Unknown file: foundry-pp/DeployHelper...'. Seen when Forge invariant runs
    concurrently and writes an incremental build-info into out/build-info. Drop such files (copied to run/crytic-stray/)."""
    import glob, shutil
    removed = []
    for f in glob.glob(str(run.ws / "out*/build-info/*.json")):
        try: d = json.load(open(f))
        except Exception: continue
        if "input" not in d and "output" not in d:
            dst = run.dir / "crytic-stray"; dst.mkdir(exist_ok=True)
            # v1.2: Medusa and Echidna threads both call this; the other one may already have moved the file
            try:
                shutil.copy(f, dst / (Path(f).parent.parent.name + "-" + Path(f).name))
                os.remove(f); removed.append(f)
            except FileNotFoundError:
                continue
    if removed: run.log(f"removed {len(removed)} partial build-info file(s) before crytic-compile: {removed}")
    return removed

# ---------------- Echidna ----------------
def echidna_link_profile(run, profile="hunt_echidna", out_dir="out-echidna", cache_dir="cache-echidna", base=0xf01):
    """Echidna's crytic-compile auto-linking fails on projects with external libraries (seen on Ramses with 2.4.0).
    Workaround: predeploy every linked library at a fixed address (deployContracts) and compile with a foundry profile
    that links them there (separate out/cache dirs so it never clobbers the main build)."""
    import glob
    libs = {}
    for f in glob.glob(str(run.ws / "out/**/*.json"), recursive=True):
        if "build-info" in f: continue
        try: d = json.load(open(f))
        except Exception: continue
        for k in ("bytecode", "deployedBytecode"):
            for path, names in ((d.get(k) or {}).get("linkReferences") or {}).items():
                for n in names: libs[(path, n)] = 1
    libs = sorted(libs)
    tl = run.ws / "foundry.toml"
    txt = tl.read_text()
    # remove every existing block of this profile (a block may contain '[...]' arrays, e.g. libraries = [".."], so match
    # up to the next line that STARTS a table, not the next '[')
    txt = re.sub(rf"\n\[profile\.{re.escape(profile)}\]\n(?:(?!\n\[)[^\n]*\n?)*", "\n", txt)
    entries = [f'"{p}:{n}:0x{base + i:040x}"' for i, (p, n) in enumerate(libs)]
    txt = txt.rstrip("\n") + f"\n\n[profile.{profile}]\nout = '{out_dir}'\ncache_path = '{cache_dir}'\nlibraries = [" + ", ".join(entries) + "]\n"
    tl.write_text(txt)
    deploy = [[hex(base + i), n] for i, (p, n) in enumerate(libs)]
    write_json(run.dir / f"stage2/{profile}-libraries.json", {"libraries": [list(x) for x in libs], "deployContracts": deploy})
    if profile != "hunt_echidna": return deploy, libs
    return deploy

def echidna_cfg(run, seconds, workers, label, filter_fns=None, mode="property", deploy=None, autolink_probe=False):
    if not filter_fns and mode != "verification":   # whitelist harness wrappers (same surface as Foundry's targetSelector)
        filter_fns = H.target_signatures(run.ws)
    lines = [f"testMode: {mode}", "prefix: property_", "seqLen: 100", "shrinkLimit: 500", f"corpusDir: echidna-corpus-{label}",
             "coverage: true", "codeSize: 0xffffffffffff", "maxTimeDelay: 604800", "maxBlockDelay: 60480",
             'deployer: "0x30000"', 'sender: ["0x10000", "0x20000", "0x30000"]',
             # NOTE: Echidna always reads ./crytic-export; a custom --export-dir makes it fail with
             # "crytic-export: getDirectoryContents: does not exist" (seen 2026-12-08 rerun-ai). Medusa keeps its own dir.
             'cryticArgs: ["--foundry-compile-all", "--ignore-compile"]' if autolink_probe else 'cryticArgs: ["--foundry-compile-all"]',
             "allowFFI: false", "testLimit: 1000000000", "symExecSolverMemory: 4096", f"timeout: {int(seconds)}", f"workers: {workers}", "format: text",
             "disableSlither: true"]
    if deploy:
        lines.append("deployContracts: [" + ", ".join(f'["{a}", "{n}"]' for a, n in deploy) + "]")
    if filter_fns:
        lines += ["filterBlacklist: false", "filterFunctions: [" + ", ".join(f'"CryticTester.{f}"' for f in filter_fns) + "]"]
    p = run.ws / f"echidna-{label}.yaml"; p.write_text("\n".join(lines) + "\n"); shutil.copy(p, run.dir / f"stage2/echidna-{label}.yaml")
    return p

def parse_echidna(txt):
    breaks = []
    # Echidna 2.4 prints `name: failed!` (no parens) for property mode; older versions `name(): failed!`
    for m in re.finditer(r"(\w+)(?:\([^)]*\))?:\s+failed!.*?\n\s+Call sequence[^\n]*:\n(.*?)(?:\n\n|\nEvent sequence|\nTraces|\Z)", txt, re.S):
        calls = []
        for line in m.group(2).splitlines():
            cm = re.search(r"CryticTester\.(\w+)\((.*)\)(.*)$", line.strip())
            if not cm: continue
            rest = cm.group(3)
            td = re.search(r"Time delay:\s*(\d+)", rest); bd = re.search(r"Block delay:\s*(\d+)", rest); fr = re.search(r"from:\s*(0x[0-9a-fA-F]+)", rest)
            calls.append({"fn": cm.group(1), "args": cm.group(2), "time_delay": int(td.group(1)) if td else 0,
                          "block_delay": int(bd.group(1)) if bd else 0, "sender": fr.group(1) if fr else None})
        breaks.append({"property": m.group(1), "sequence": calls, "text": m.group(0)[:4000]})
    return breaks

def run_echidna(run, seconds, workers, label, filter_fns=None, contract="CryticTester", mode="property"):
    prepare_crytic_artifacts(run)
    out = {"tool": "echidna" if mode != "verification" else "echidna-verify", "phase": label}
    if not which("echidna"): out["rc"] = "missing"; return out
    from .common import tool_env
    link = run.state.setdefault("echidna_linking", {})
    if "autolink" not in link:
        # 1) probe Echidna 2.4 crytic-compile library auto-linking on the existing build (fast)
        prepare_crytic_artifacts(run)
        p = echidna_cfg(run, 30, 1, "autolink-probe", None, mode, None, autolink_probe=True)
        rc, dt, _ = run.sh(["echidna", ".", "--contract", contract, "--config", p.name], "stage2-echidna-autolink-probe", timeout=900)
        txt = (run.dir / "logs/stage2-echidna-autolink-probe.log").read_text(errors="replace").split("\n$ ")[-1]
        m = re.search(r"Unlinked libraries[^\n]*", txt)
        broken = re.search(r"Couldn't compile|Failed to compile|FileNotFoundError|getDirectoryContents|crytic-compile.*(error|Error)", txt)
        if m:
            link["autolink"] = "FAILED: " + m.group(0)
        elif broken:
            # probe could not compile at all -> unknown; assume the known Echidna 2.4 external-library problem and use the workaround
            link["autolink"] = "FAILED: probe did not compile (" + broken.group(0).strip() + "); workaround applied preemptively"
        else:
            link["autolink"] = "ok" if rc in (0, 1, "timeout") else f"rc={rc}"
        run.save()
    deploy = None
    env = tool_env()
    if link["autolink"].startswith("FAILED"):
        deploy = link.get("deploy") or echidna_link_profile(run)
        link["deploy"] = deploy; link["workaround"] = f"predeployed {len(deploy)} libraries via deployContracts + FOUNDRY_PROFILE=hunt_echidna libraries=[...]"
        env["FOUNDRY_PROFILE"] = "hunt_echidna"; run.save()
    p = echidna_cfg(run, seconds, workers, label, filter_fns, mode, deploy)
    extra = ["--sym-exec-timeout", "60"] if mode == "verification" else []
    rc, dt, _ = run.sh(["echidna", ".", "--contract", contract, "--config", p.name] + extra, f"stage{3 if mode == 'verification' else 2}-echidna-{label}", timeout=int(seconds) + _grace(seconds), env=env)
    txt = (run.dir / f"logs/stage{3 if mode == 'verification' else 2}-echidna-{label}.log").read_text(errors="replace").split("\n$ ")[-1]
    out.update(rc=rc, seconds=dt, breaks=parse_echidna(txt), library_linking=dict(link))
    out["echidna_foundry_reproducers"] = [str(x) for x in (run.ws / f"echidna-corpus-{label}").rglob("*.sol")][:20] if (run.ws / f"echidna-corpus-{label}").exists() else []
    if rc not in (0, 1, "timeout") and not out["breaks"]:
        out["error_tail"] = txt[-2000:]
    if mode == "verification":
        out["verified"] = len(re.findall(r"(check_\w+)\([^)]*\):\s*(?:passed|verified)", txt))
        out["unknown"] = len(re.findall(r"(check_\w+)\([^)]*\):\s*(?:unknown|error|timeout)", txt))
    return out

# ---------------- ItyFuzz ----------------
def run_ityfuzz(run, seconds):
    out = {"tool": "ityfuzz", "phase": "invariant"}
    if not which("ityfuzz"): out["rc"] = "missing"; return out
    wd = run.dir / "stage2/ityfuzz-work"
    rc, dt, _ = run.sh(["ityfuzz", "evm", "-m", f"{H.HDIR}/CryticToFoundry.sol:CryticToFoundry", "-w", str(wd), "-d", "all", "-f",
                        "--", "forge", "build", "--build-info"], "stage2-ityfuzz", timeout=int(seconds))
    txt = (run.dir / "logs/stage2-ityfuzz.log").read_text(errors="replace").split("\n$ ")[-1]
    objs = [int(x) for x in re.findall(r"objectives:\s*(\d+)", txt)]
    out.update(rc=rc, seconds=dt, objectives=max(objs) if objs else None)
    fuzz_secs = re.findall(r"run time: (\d+)h-(\d+)m-(\d+)s", txt)
    if fuzz_secs: h, m_, s_ = map(int, fuzz_secs[-1]); out["fuzz_seconds"] = h * 3600 + m_ * 60 + s_
    viol = re.findall(r"(?im)^.*(?:violat|objective found|found a bug|\[typed_bug\]|invariant \w+ (?:broken|failed)).*$", txt)
    out["raw_hits"] = viol[:20]
    names = sorted(set(re.findall(r"(invariant_\w+)", "\n".join(viol))))
    out["breaks"] = [{"property": n, "sequence": [], "text": "\n".join(viol)[:2000]} for n in names] if (out["objectives"] or 0) > 0 else []
    if (out["objectives"] or 0) > 0 and not out["breaks"]:
        out["breaks"] = [{"property": "ityfuzz_objective", "sequence": [], "text": "\n".join(viol)[:2000]}]
    vf = list(wd.rglob("vulnerabilities/*")) if wd.exists() else []
    out["vuln_files"] = [str(v) for v in vf][:20]
    if "error" in txt.lower() and not out["breaks"]:
        out["error_tail"] = txt[-2500:]
    return out

def run_stage2(run, hres, budget_s):
    t0 = time.time()
    res = {"harness": hres, "runs": []}
    if hres.get("build_rc") != 0:
        run.note("harness failed to compile - Stage 2 fuzzers skipped (see logs/stage2-harness-build.log)")
        _write_summary(run, res); return res
    nproc = run.cfg["resources"]["nproc"]
    w = max(1, (nproc - 2) // 2)
    from .common import tool_on
    ity_on = tool_on(run.cfg, "ityfuzz")
    # v1.5: ItyFuzz is off by default; its 20% of the stage goes back to the fuzzers that have confirmed things
    short = max(60, int(budget_s * (0.35 if ity_on else 0.44)))
    long_ = max(60, int(budget_s * (0.45 if ity_on else 0.56)))
    ity = max(60, int(budget_s * 0.20)) if ity_on else 0
    run.log(f"stage2: short={short}s long={long_}s ityfuzz={ity}s workers/tool={w}")
    # v1.2: Halmos prebuild in the background (library profile written first, synchronously, to avoid foundry.toml races)
    import threading
    from . import stage3_prove as S3
    try: S3.halmos_env(run, {})
    except Exception as ex: run.note(f"halmos library profile failed: {ex}")
    hp = threading.Thread(target=lambda: S3.prebuild_halmos(run), daemon=True); hp.start()
    # Phase A: short + wide, all tools in parallel (Foundry, Medusa, Echidna)
    with cf.ThreadPoolExecutor(3) as ex:
        futs = [ex.submit(run_foundry, run, short, "short"), ex.submit(run_medusa, run, short, w, "short"),
                ex.submit(run_echidna, run, short, w, "short")]
        for f in futs: res["runs"].append(f.result())
    _write_summary(run, dict(res, partial="after phase A"))  # v1.3: autopsy evidence survives a later crash
    # Phase B: longer runs, money-function wrappers + time/actor helpers only
    money = hres.get("money_wrappers") or []
    helpers = [x for x in hres.get("wrappers", []) if x.startswith("hunt_")]
    sigs = []
    tf_txt = "\n".join(p.read_text() for p in (run.ws / H.HDIR).glob("TargetFunctions*.sol"))
    for name in money + helpers + ["hunt_assertAll"]:
        m = re.search(rf"function\s+{name}\s*\(([^)]*)\)", tf_txt + "\nfunction hunt_assertAll()")
        if m:
            types = ",".join(re.split(r"\s+", a.strip())[0] for a in m.group(1).split(",") if a.strip())
            sigs.append(f"CryticTester.{name}({types})")
    if money:
        # include non-money wrappers that set up state (deposits/mints) - restrict only if harness tags money explicitly
        with cf.ThreadPoolExecutor(3) as ex:
            futs = [ex.submit(run_foundry, run, long_, "long", 200),
                    ex.submit(run_medusa, run, long_, w, "long", None),
                    ex.submit(run_echidna, run, long_, w, "long", None)]
            for f in futs: res["runs"].append(f.result())
        res["long_phase_note"] = "long phase runs the full harness with longer sequences (depth 200 for Foundry); money-only restriction is kept as medusa signature list in stage2/money-signatures.json for manual focus runs"
        write_json(run.dir / "stage2/money-signatures.json", sigs)
        _write_summary(run, dict(res, partial="after phase B"))
    res["runs"].append(run_ityfuzz(run, ity) if ity_on else
                       {"tool": "ityfuzz", "phase": "invariant", "rc": "off-by-default", "breaks": [], "note": "enable with --enable-tool ityfuzz"})
    hp.join(timeout=60)
    res["halmos_prebuild"] = run.state.get("halmos_prebuild", "still running at end of stage 2")
    res["seconds"] = round(time.time() - t0, 1)
    _write_summary(run, res)
    return res
