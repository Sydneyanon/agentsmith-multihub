"""untested_money: mutation testing focused on the money map. Mutants are generated ONLY inside money-function bodies
(arithmetic/comparison/accounting-update lines), run against the harness invariant suite, and survivors are overlaid on the
money map: money functions whose logic can be changed without any property noticing are ranked as leads.
Why not plain `forge test --mutate`: on Ramses it generates 839 mutants for one file, each needs a via-ir rebuild, and with
6 jobs it was OOM-killed (rc 137, smoke-ai run). This stage keeps forge's via-ir build + 600 s per-mutant timeout but
chooses a budgeted, money-focused subset and runs <=2 isolated workspaces in parallel."""
import re, os, shutil, time, json, concurrent.futures as cf
from pathlib import Path
from .common import lead, save, money_functions, function_ranges, strip_comments
from ..common import write_json

OPS = [  # (regex, replacement, label)
    (r"(?<![+\-*/=<>!])\s\+\s", " - ", "+ -> -"), (r"(?<![+\-*/=<>!])\s-\s", " + ", "- -> +"),
    (r"\s\*\s", " / ", "* -> /"), (r"\s/\s", " * ", "/ -> *"),
    (r"\+=", "-=", "+= -> -="), (r"-=", "+=", "-= -> +="),
    (r"\s<=\s", " < ", "<= -> <"), (r"\s<\s", " <= ", "< -> <="), (r"\s>=\s", " > ", ">= -> >"), (r"\s>\s", " >= ", "> -> >="),
]

def reachable_contracts(run):
    """contracts the harness deploys (only their mutants can be judged; others would 'survive' trivially)"""
    from .. import harness as H
    src = "\n".join(p.read_text() for p in (run.ws / H.HDIR).glob("*.sol"))
    return set(re.findall(r"\bnew\s+(\w+)\s*\(", src)) | set(re.findall(r"\b(\w+)\s*\(\s*factory\.createPool", src)) | \
           set(re.findall(r"^\s*(\w+)\s+internal\s+\w+\s*;", src, re.M))

def candidates(run, max_per_fn=6):
    out = []
    reach = reachable_contracts(run)
    for m in money_functions(run):
        if reach and m["contract"] not in reach: continue
        f = run.ws / m["file"].lstrip("./")
        if not f.exists(): continue
        src = f.read_text(errors="replace"); raw = src.split("\n"); clean = strip_comments(src).split("\n")
        rng = next((r for r in function_ranges(src).get(m["function"], []) if r[0] <= m["line"] + 3 and r[1] >= m["line"]), None)
        if not rng: continue
        flows = {fl.get("line") for fl in m.get("flows", [])}
        cs = []
        for i in range(rng[0], rng[1] + 1):
            c = clean[i - 1]
            if not c.strip() or re.match(r"\s*(emit|require|revert|//|import|event)\b", c) or "for (" in c: continue
            for rx, rep, lab in OPS:
                if re.search(rx, c):
                    new = re.sub(rx, rep, raw[i - 1], count=1)
                    if new != raw[i - 1]:
                        pri = (1 if i in flows else 0) + (2 if re.search(r"(fee|reward|amount|balance|owed|paid|liquidity|supply|share|period|seconds)", c, re.I) else 0) \
                              + (3 if re.search(r"[*/]", c) and "=" in c else 0) + (1 if re.search(r"[+-]=|=[^=]", c) else 0) \
                              - (3 if re.search(r"[<>]=?\s*0\b", c) else 0)
                        cs.append({"file": m["file"].lstrip("./"), "contract": m["contract"], "function": m["function"], "line": i,
                                   "op": lab, "orig": raw[i - 1].strip()[:160], "mut": new.strip()[:160], "new_line": new, "pri": pri})
        cs.sort(key=lambda c: -c["pri"])
        seen = set(); picked = []
        for c in cs:
            if c["line"] in seen: continue
            seen.add(c["line"]); picked.append(c)
            if len(picked) >= max_per_fn: break
        out.append(picked)
    # round-robin over money functions so every one gets tested
    order = []
    for k in range(max_per_fn):
        for p in out:
            if k < len(p): order.append(p[k])
    return order

IGN = shutil.ignore_patterns("out*", "cache*", "crytic-export*", "medusa-corpus*", "echidna-corpus*", "node_modules", ".git")

def _mk_copy(run, idx):
    d = run.dir / "new-stages/untested_money" / f"ws{idx}"
    if d.exists(): shutil.rmtree(d)
    shutil.copytree(run.ws, d, ignore=IGN, symlinks=True)
    if (run.ws / "node_modules").exists(): os.symlink(run.ws / "node_modules", d / "node_modules")
    # v1.2 cache: seed the mutant build dirs with the stage-2 Foundry build so the first build is incremental
    for src, dst in (("out-foundry-inv", "out-mut"), ("cache-foundry-inv", "cache-mut")):
        if (run.ws / src).exists(): shutil.copytree(run.ws / src, d / dst, symlinks=True)
    hn = d / "test/hunt-new"
    if hn.exists(): shutil.rmtree(hn)          # only the harness suite decides kill/survive
    return d

def _test(run, wd, tag, secs):
    pd = Path(wd) / f"inv-fail-{tag}"; shutil.rmtree(pd, ignore_errors=True)   # fresh: never replay another mutant's failures
    env = f"FOUNDRY_INVARIANT_FAILURE_PERSIST_DIR={pd} FOUNDRY_INVARIANT_TIMEOUT={secs} FOUNDRY_INVARIANT_RUNS=100000 FOUNDRY_INVARIANT_DEPTH=60 FOUNDRY_INVARIANT_FAIL_ON_REVERT=false FOUNDRY_OUT=out-mut FOUNDRY_CACHE_PATH=cache-mut"
    rc, dt, _ = run.sh(f"{env} timeout 600 forge test --match-contract '^CryticToFoundry$'", f"newstage-untested_money-{tag}", cwd=wd, shell=True, timeout=660)
    txt = (run.dir / f"logs/newstage-untested_money-{tag}.log").read_text(errors="replace").split("\n$ ")[-1]
    if re.search(r"Compiler run failed|Error \(\d+\)", txt): return "invalid", set(), dt
    fails = set(re.findall(r"\[FAIL[^\]]*\]\s+(invariant_\w+)", txt))
    ok = bool(re.search(r"\[(PASS|FAIL)", txt))
    return ("ran" if ok else "error"), fails, dt

def run(run, ctx=None, seconds=600, workers=2):
    t0 = time.time()
    res = {"stage": "untested_money", "leads": [], "mutants": []}
    cands = candidates(run); res["candidates"] = len(cands)
    if not cands: res["skipped"] = "no money-function lines to mutate"; return save(run, "untested_money", res)
    copies = [_mk_copy(run, i) for i in range(workers)]
    secs = 25
    # v1.2 baseline: properties already broken by the stage-2 fuzzers are the baseline (cached, no extra run).
    # Only if stage 2 left no summary do we run a capped baseline (5 s fuzz). Planning is dynamic (deadline-driven),
    # so a slow baseline can no longer shrink the mutant plan to 1.
    from ..common import read_json
    s2 = read_json(run.dir / "stage2/summary.json", {}) or {}
    base = set()
    for r in s2.get("runs", []):
        for b in r.get("breaks", []) or []:
            nm = b.get("property") or b.get("name") or b.get("test") if isinstance(b, dict) else str(b)
            if nm: base.add(nm if str(nm).startswith("invariant_") else "invariant_" + str(nm))
    if s2.get("runs"):
        res["baseline"] = {"status": "cached-from-stage2", "failing": sorted(base), "seconds": 0}
        # warm the two copies' builds in parallel (incremental thanks to the seeded out-mut)
        with cf.ThreadPoolExecutor(workers) as ex:
            bl = list(ex.map(lambda i: _test(run, copies[i], f"warm{i}", 1), range(workers)))
        res["warm_build_seconds"] = [b[2] for b in bl]
        if all(b[0] != "ran" for b in bl): res["error"] = "harness suite did not run in mutant copies"; return save(run, "untested_money", res)
    else:
        st, base, dt = _test(run, copies[0], "baseline", 5)
        res["baseline"] = {"status": st, "failing": sorted(base), "seconds": dt}
        if st != "ran": res["error"] = "baseline suite did not run"; return save(run, "untested_money", res)
    per = 60   # initial estimate; drain() stops at the deadline using the measured per-mutant time
    res["planned"] = n = len(cands)
    def one(args):
        i, c = args; wd = copies[i % workers]
        f = wd / c["file"]; orig = f.read_text(); lines = orig.split("\n")
        lines[c["line"] - 1] = c["new_line"]; f.write_text("\n".join(lines))
        try: st, fails, dt = _test(run, wd, f"m{i:03d}", secs)
        finally: f.write_text(orig)
        new = sorted(fails - base)
        verdict = "invalid" if st == "invalid" else ("killed" if new else ("survived" if st == "ran" else "error"))
        return dict({k: v for k, v in c.items() if k != "new_line"}, verdict=verdict, killed_by=new, seconds=dt)
    deadline = t0 + seconds
    with cf.ThreadPoolExecutor(workers) as ex:
        futs = []
        # worker-affine queues so two mutants never share a workspace at once
        queues = [[(i, c) for i, c in enumerate(cands[:n]) if i % workers == w] for w in range(workers)]
        def drain(q):
            out = []; est = per
            for a in q:
                if time.time() + est > deadline: break
                r = one(a); out.append(r)
                est = max(10, 0.5 * est + 0.5 * (r.get("seconds") or est))
            return out
        for q in queues: futs.append(ex.submit(drain, q))
        for fu in futs: res["mutants"] += fu.result()
    by = {}
    for m in res["mutants"]:
        k = (m["contract"], m["function"]); b = by.setdefault(k, {"tested": 0, "survived": 0, "killed": 0, "invalid": 0, "survivors": []})
        if m["verdict"] in ("killed", "survived"): b["tested"] += 1
        b[m["verdict"]] = b.get(m["verdict"], 0) + 1
        if m["verdict"] == "survived": b["survivors"].append(f"L{m['line']} {m['op']}: {m['orig']}  =>  {m['mut']}")
    res["by_function"] = {f"{k[0]}.{k[1]}": v for k, v in by.items()}
    for (c, f), b in sorted(by.items(), key=lambda kv: -kv[1]["survived"]):
        if b["survived"]:
            res["leads"].append(lead("untested_money", f"{c}.{f}: {b['survived']}/{b['tested']} money-line mutants survive the property suite", 10 * b["survived"] / max(1, b["tested"]) + b["survived"],
                                     contract=c, function=f, evidence=b["survivors"][:5]))
    res["seconds"] = round(time.time() - t0, 1)
    for d in copies: shutil.rmtree(d, ignore_errors=True)
    return save(run, "untested_money", res)
