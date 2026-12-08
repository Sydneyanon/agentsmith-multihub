"""Stage 3: prove. forge --symbolic + Halmos on single money-function checks (HuntSymbolic), Echidna verification
mode (HuntVerify), Certora Prover (local open-source build, AI-written or generic sanity specs), Foundry mutation
testing to score harness strength."""
import json, re, time, os, shutil, concurrent.futures as cf
from pathlib import Path
from .common import ENGINE_ROOT, write_json, read_json, which, tool_env
from . import harness as H

CERT = ENGINE_ROOT / "opt"

def run_forge_symbolic(run, seconds):
    out = {"tool": "forge-symbolic"}
    jf = run.dir / "stage3/forge-symbolic.json"
    cmd = (f"forge test --symbolic --match-contract '^HuntSymbolic$' --symbolic-timeout 60 --symbolic-loop 2 "
           f"--emit-regression --regression-out {H.HDIR}/symbolic-regressions --json > {jf} 2> {run.dir}/logs/stage3-forge-symbolic.stderr")
    rc, dt, _ = run.sh(cmd, "stage3-forge-symbolic", shell=True, timeout=int(seconds))
    d = read_json(jf, {}) or {}
    res = []
    for suite, s in d.items():
        for t, tr in (s.get("test_results") or {}).items():
            res.append({"test": t, "status": tr.get("status"), "reason": (tr.get("reason") or "")[:400],
                        "counterexample": tr.get("counterexample")})
    out.update(rc=rc, seconds=dt, results=res,
               breaks=[r for r in res if r["status"] == "Failure" and "timeout" not in (r["reason"] or "").lower() and "unsupported" not in (r["reason"] or "").lower()],
               passed=sum(r["status"] == "Success" for r in res))
    stderr = (run.dir / "logs/stage3-forge-symbolic.stderr").read_text(errors="replace") if (run.dir / "logs/stage3-forge-symbolic.stderr").exists() else ""
    if not res: out["error_tail"] = stderr[-2000:]
    return out

def halmos_linked_runner(run):
    """Halmos can't load bytecode with library placeholders (wiki: library-placeholder). Workaround: a foundry profile that
    links every external library at a fixed address + a HuntHalmos copy of HuntSymbolic whose setUp etches each library's
    runtime code at that address before the normal setup()."""
    from .stage2_fuzz import echidna_link_profile
    deploy, libs = echidna_link_profile(run, "hunt_halmos", "out-halmos-linked", "cache-halmos-linked", 0xa11)
    hd = run.ws / H.HDIR
    src = (hd / "HuntSymbolic.sol").read_text()
    imps = "\n".join(f'import {{{n} as HuntLib{i}}} from "{p}";' for i, (p, n) in enumerate(libs))
    etch = "".join(f"        IHuntEtch(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D).etch(address({deploy[i][0]}), type(HuntLib{i}).runtimeCode);\n" for i in range(len(libs)))
    src = src.replace("contract HuntSymbolic is", imps + "\ninterface IHuntEtch { function etch(address, bytes calldata) external; }\n\ncontract HuntHalmos is")
    src = src.replace("    function setUp() public { setup(); }", "    function setUp() public {\n" + etch + "        setup();\n    }")
    (hd / "HuntHalmos.sol").write_text(src)
    return len(libs)

def halmos_env(run, out):
    """env + contract + build-out dir for Halmos (library workaround applied once and cached in run.state)."""
    env = tool_env()
    contract = "HuntSymbolic"; env["FOUNDRY_OUT"] = "out-halmos"; env["FOUNDRY_CACHE_PATH"] = "cache-halmos"; bout = "out-halmos"
    nl = run.state.get("halmos_libs")
    if nl is None:
        try:
            nl = halmos_linked_runner(run); run.state["halmos_libs"] = nl
        except Exception as ex:
            out["library_workaround"] = f"not applied: {ex}"; nl = 0
    if nl:
        contract = "HuntHalmos"; env["FOUNDRY_PROFILE"] = "hunt_halmos"; env.pop("FOUNDRY_OUT"); env.pop("FOUNDRY_CACHE_PATH"); bout = "out-halmos-linked"
        out["library_workaround"] = f"{nl} libraries linked at fixed addresses (profile hunt_halmos) and etched in HuntHalmos.setUp"
    return env, contract, bout

def prebuild_halmos(run):
    """v1.2: run Halmos' own build command (forge build --ast --extra-output storageLayout metadata, same out dir/profile)
    during stage 2 at low priority, so Halmos' stage-3 build is a cache hit and its slot goes to solving, not compiling."""
    out = {}
    env, contract, bout = halmos_env(run, out)
    rc, dt, _ = run.sh("nice -n 10 forge build --ast --root . --extra-output storageLayout metadata", "stage2-halmos-prebuild", shell=True, timeout=2400, env=env)
    run.state["halmos_prebuild"] = {"rc": rc, "seconds": dt, **out}; run.save()
    return rc

def run_halmos(run, seconds):
    out = {"tool": "halmos"}
    if not which("halmos"): out["rc"] = "missing"; return out
    jf = run.dir / "stage3/halmos.json"
    env, contract, bout = halmos_env(run, out)
    out["prebuild"] = run.state.get("halmos_prebuild")
    rc, dt, _ = run.sh(["halmos", "--contract", contract, "--function", "check_", "--loop", "2", "--solver-timeout-assertion", "60000",
                        "--forge-build-out", bout, "--json-output", str(jf), "--early-exit"], "stage3-halmos", timeout=int(seconds), env=env)
    d = read_json(jf, {}) or {}
    res = []
    for cname, tests in (d.get("test_results") or {}).items():
        for t in tests:
            res.append({"test": t.get("name"), "exitcode": t.get("exitcode"), "num_models": t.get("num_models"),
                        "models": t.get("models"), "timeouts": t.get("num_bounded_loops") })
    txt = (run.dir / "logs/stage3-halmos.log").read_text(errors="replace").split("\n$ ")[-1]
    fails = re.findall(r"\[FAIL\]\s+(\w+)\(", txt); passes = re.findall(r"\[PASS\]\s+(\w+)\(", txt); tos = re.findall(r"\[TIMEOUT\]\s+(\w+)\(", txt)
    out.update(rc=rc, seconds=dt, results=res, passed=len(passes), timeouts=len(tos),
               breaks=[{"test": f, "text": "\n".join(l for l in txt.splitlines() if f in l or "Counterexample" in l)[:2000]} for f in sorted(set(fails))])
    if not (fails or passes or tos): out["error_tail"] = txt[-2000:]
    out["setup_failed"] = bool(re.search(r"setUp\(\) failed", txt))
    tm = re.findall(r"time: ([0-9.]+)s", txt); out["symbolic_seconds"] = round(sum(map(float, tm)), 1) if tm else None
    return out

def run_echidna_verify(run, seconds, workers):
    from .stage2_fuzz import run_echidna
    return run_echidna(run, seconds, workers, "verify", None, "HuntVerify", "verification")

def certora_env():
    e = tool_env()
    e["JAVA_HOME"] = str(CERT / "jdk"); e["CERTORA"] = str(CERT / "certora-out")
    e["PATH"] = f"{CERT/'jdk/bin'}:{CERT/'certora-out'}:{CERT/'solvers'}:" + e["PATH"]
    e.pop("CERTORAKEY", None)
    return e

def generic_cvl(contract):
    return f"""// GENERATED by hunt-engine: generic sanity + reachability for {contract}. Replace with AI-written money rules.
rule sanity_reachable(method f) {{
    env e; calldataarg args;
    f(e, args);
    satisfy true;
}}
"""

def run_certora(run, seconds, model, info):
    out = {"tool": "certora"}
    jar = CERT / "certora-out/emv.jar"
    if not jar.exists():
        out.update(rc="skipped", reason="open-source CertoraProver not built locally (install/certora.sh); cloud mode needs a paid/registered CERTORAKEY - not used"); return out
    ai = run.dir / "ai-tasks/certora"
    confs = sorted(ai.glob("*.conf")) if ai.exists() else []
    cdir = run.ws / "certora-hunt"; cdir.mkdir(exist_ok=True)
    mode = "ai"
    if not confs:
        mode = "generic-sanity"
        mf = model.get("money_functions", [])
        tops = []
        for m in mf:
            if m["contract"] not in tops: tops.append(m["contract"])
        files = {c["name"]: c["file"] for c in model.get("contracts", [])}
        for c in tops[:3]:
            (cdir / f"{c}.spec").write_text(generic_cvl(c))
            solc = info.get("solc_final") or "0.8.26"
            remaps = [l for l in (run.ws / "remappings.txt").read_text().splitlines() if "=" in l]
            remaps += ["@openzeppelin/=node_modules/@openzeppelin/"] if (run.ws / "node_modules/@openzeppelin").exists() else []
            conf = {"files": [files[c]], "verify": f"{c}:certora-hunt/{c}.spec", "packages": remaps,
                    "solc_via_ir": True, "solc_optimize": "800", "rule_sanity": "none", "global_timeout": str(max(300, int(seconds / 3))),
                    "msg": f"hunt-engine generic sanity {c}"}
            p = cdir / f"{c}.conf"; p.write_text(json.dumps(conf, indent=1)); confs.append(p)
    else:
        for c in confs: shutil.copy(c, cdir / c.name)
        for s in ai.glob("*.spec"): shutil.copy(s, cdir / s.name)
        confs = [cdir / c.name for c in confs]
    out["mode"] = mode
    # need a 'solc' binary of the right version on PATH
    run.sh(f"solc-select install {info.get('solc_final') or '0.8.26'} >/dev/null 2>&1; true", "stage3-certora", shell=True, timeout=300)
    results = []
    py = CERT / "CertoraProver/.venv/bin/python"
    per = max(60, int(seconds / max(1, len(confs))))
    for c in confs[:5]:
        env = certora_env(); env["SOLC_VERSION"] = info.get("solc_final") or "0.8.26"
        rc, dt, tl = run.sh([str(py), str(CERT / "certora-out/certoraRun.py"), str(c.relative_to(run.ws))], f"stage3-certora-{c.stem}", timeout=per, env=env)
        txt = (run.dir / f"logs/stage3-certora-{c.stem}.log").read_text(errors="replace").split("\n$ ")[-1]
        viol = re.findall(r"(?im)^.*\b(violated|VIOLATED)\b.*$", txt)
        results.append({"conf": c.name, "rc": rc, "seconds": dt, "violations": viol[:10],
                        "verified": bool(re.search(r"(?i)no errors found|verified", txt)), "tail": txt[-1200:]})
    out.update(rc=0, seconds=sum(r["seconds"] for r in results), results=results,
               breaks=[{"test": r["conf"], "text": "\n".join(r["violations"])} for r in results if r["violations"] and mode == "ai"])
    return out

def run_mutation(run, seconds, model):
    out = {"tool": "forge-mutate"}
    files = []
    for m in model.get("money_functions", []):
        f = m["file"].lstrip("./")
        if f not in files: files.append(f)
    files = files[:2]
    if not files: out["rc"] = "skipped (no money files)"; return out
    env_extra = "FOUNDRY_INVARIANT_RUNS=4 FOUNDRY_INVARIANT_DEPTH=25 FOUNDRY_INVARIANT_FAIL_ON_REVERT=false"
    nj = max(1, run.cfg["resources"]["nproc"] - 2)
    cmd = f"{env_extra} forge test --match-contract '^CryticToFoundry$' --mutate {' '.join(files)} --mutation-jobs {nj} --mutation-timeout 600 --mutation-via-ir true"
    rc, dt, _ = run.sh(cmd, "stage3-mutation", shell=True, timeout=int(seconds))
    txt = (run.dir / "logs/stage3-mutation.log").read_text(errors="replace").split("\n$ ")[-1]
    nums = {}
    for k in ("killed", "survived", "invalid", "skipped", "timed out", "total"):
        m = re.findall(rf"(?i){k}[^0-9\n]{{0,20}}(\d+)", txt)
        if m: nums[k.replace(' ', '_')] = int(m[-1])
    ms = re.search(r"Mutation Score:\s*([0-9.]+)%", txt)
    if ms: nums["score_pct_forge"] = float(ms.group(1))
    if "killed" in nums and ("survived" in nums):
        tot = nums["killed"] + nums["survived"]
        nums["score_pct"] = round(100 * nums["killed"] / tot, 1) if tot else None
    out.update(rc=rc, seconds=dt, files=files, counts=nums)
    if rc == "timeout": out["note"] = "mutation run hit its time budget; counts are partial"
    return out

def run_stage3(run, hres, model, info, budget_s):
    t0 = time.time()
    res = {"runs": []}
    if hres.get("build_rc") != 0:
        run.note("harness did not compile - Stage 3 symbolic tools skipped"); write_json(run.dir / "stage3/summary.json", res); return res
    w = max(1, (run.cfg["resources"]["nproc"] - 2) // 2)
    sym, cert, mut = int(budget_s * 0.45), int(budget_s * 0.20), int(budget_s * 0.35)
    with cf.ThreadPoolExecutor(3) as ex:
        from .common import tool_on
        f1 = ex.submit(run_forge_symbolic, run, sym) if tool_on(run.cfg, "forge-symbolic") else \
            ex.submit(lambda: {"tool": "forge-symbolic", "rc": "off-by-default", "note": "enable with --enable-tool forge-symbolic"})
        # v1.2: Halmos gets a guaranteed slot (>= 420 s) - it was starved at 45 s on Ramses (0 checks ran)
        f2 = ex.submit(run_halmos, run, max(sym, 420))
        f3 = ex.submit(run_echidna_verify, run, sym, w)
        for f in (f1, f2, f3): res["runs"].append(f.result())
    res["runs"].append(run_certora(run, cert, model, info))
    res["runs"].append(run_mutation(run, mut, model))
    res["seconds"] = round(time.time() - t0, 1)
    write_json(run.dir / "stage3/summary.json", res)
    return res
