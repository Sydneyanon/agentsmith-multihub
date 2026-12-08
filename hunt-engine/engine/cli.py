import argparse, json, sys, time, datetime, re, subprocess
from pathlib import Path
from .common import ENGINE_ROOT, Run, resources, read_json, write_json, tool_env, which
from . import stage0_setup, stage1_static, stage2_fuzz, stage3_prove, stage4_report, ai_tasks
from . import new_stages as NS

def versions():
    cmds = {"forge": "forge --version", "medusa": "medusa --version", "echidna": "echidna --version", "ityfuzz": "ityfuzz --version",
            "halmos": "halmos --version", "slither": "slither --version", "aderyn": "aderyn --version", "wake": "wake --version",
            "crytic-compile": "crytic-compile --version", "solc-select": "solc-select versions", "z3": "z3 --version",
            "certora": f"ls {ENGINE_ROOT}/opt/certora-out/emv.jar"}
    out = {}
    for k, c in cmds.items():
        try:
            r = subprocess.run(c, shell=True, capture_output=True, text=True, env=tool_env(), timeout=60)
            txt = (r.stdout or r.stderr).strip().splitlines()
            out[k] = (txt[0][:120] if txt else "") if r.returncode == 0 else f"MISSING/ERR rc={r.returncode}"
        except Exception as ex:
            out[k] = f"ERR {ex}"
    return out

def stage(run, name, fn, *a):
    run.log(f"==== {name} ====")
    t0 = time.time()
    try:
        r = fn(*a)
        run.state["stages"][name] = {"status": "ok", "seconds": round(time.time() - t0, 1)}
    except Exception as ex:
        import traceback
        (run.dir / "logs" / f"{name}-exception.log").write_text(traceback.format_exc())
        run.state["stages"][name] = {"status": f"error: {ex}", "seconds": round(time.time() - t0, 1)}
        run.note(f"{name} crashed: {ex} (logs/{name}-exception.log)")
        r = None
    run.save()
    return r

def execute(run, target, from_stage=0):
    res = resources(); run.cfg["resources"] = res; run.state["cfg"]["resources"] = res
    budget = run.cfg["budget_minutes"] * 60
    run.deadline = time.time() + budget
    run.cfg.setdefault("t_static", max(300, int(budget * 0.08)))
    run.log(f"resources {res}; budget {run.cfg['budget_minutes']} min")
    if "versions" not in run.state: run.state["versions"] = versions(); run.save()
    info = read_json(run.dir / "stage0/setup.json") if from_stage > 0 else None
    if from_stage <= 0 or not info:
        info = stage(run, "stage0", stage0_setup.run_stage0, run, Path(target))
        if not info or not info.get("build_ok"):
            run.note("Stage 0 build failed; static tools that need compilation will likely fail too (see logs/stage0-forge-build.log)")
    if from_stage <= 1 or not (run.dir / "stage1/model.json").exists():
        r1 = stage(run, "stage1", stage1_static.run_stage1, run, info)
    s1 = read_json(run.dir / "stage1/summary.json", {})
    model = read_json(run.dir / "stage1/model.json", {"contracts": [], "money_functions": []})
    leads = read_json(run.dir / "stage1/static-leads.json", [])
    promises = read_json(run.dir / "stage1/promises-selected.json", {"selected": []})
    known = read_json(run.dir / "stage1/known-issues.json", {"bot_findings": [], "files": []})
    ai_tasks.emit(run, s1.get("protocol_types"), promises.get("checklist"))
    enabled = NS.parse_enabled(run.cfg.get("new_stages"), run.cfg.get("disable_stage"), run.cfg.get("enable_tools"))
    run.state["new_stages_enabled"] = enabled
    # equal total budget in A/B: the new stages get a reserved slice; old stages run against an earlier deadline
    reserve = int(budget * float(run.cfg.get("new_stage_share", 0.3))) if enabled else 0
    old_deadline = run.deadline - reserve
    if enabled: run.log(f"new stages enabled: {enabled}; reserved {reserve}s of the budget for them")
    left = lambda: max(120, old_deadline - time.time())
    if from_stage <= 2:
        hres = stage(run, "stage2-harness", stage2_fuzz.prepare_harness, run, model, promises, info) or {}
        s2 = stage(run, "stage2", stage2_fuzz.run_stage2, run, hres, int(left() * 0.62)) or {}
    else:
        s2 = read_json(run.dir / "stage2/summary.json", {}); hres = s2.get("harness", read_json(run.dir / "stage2/harness.json", {}))
    if from_stage <= 3:
        s3 = stage(run, "stage3", stage3_prove.run_stage3, run, hres, model, info, int(left() * 0.85)) or {}
    else:
        s3 = read_json(run.dir / "stage3/summary.json", {})
    if enabled:
        ns = stage(run, "new-stages", NS.run_all, run, enabled, int(max(120, run.deadline - time.time() - 90)))
        run.state["new_stages"] = ns; run.save()
    R = stage(run, "stage4", stage4_report.run_stage4, run, info, s1, model, leads, promises, known, s2, s3)
    run.state["finished"] = datetime.datetime.now().astimezone().isoformat(timespec="seconds"); run.save()
    run.log(f"DONE. report: {run.dir}/report.md")

def main():
    ap = argparse.ArgumentParser(prog="hunt", description="hunt-engine v1 - staged smart-contract bug-hunting funnel (offline, free tools only)")
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("run", help="run the full funnel on a local target repo")
    r.add_argument("target"); r.add_argument("--protocol-type", default=None, help="comma list e.g. amm,rewards (auto-detected if omitted)")
    r.add_argument("--budget-minutes", type=int, default=120); r.add_argument("--name", default=None)
    r.add_argument("--harness", choices=["auto", "generic", "ai"], default="auto", help="auto = use AI harness if present in --harness-dir, else generic")
    r.add_argument("--harness-dir", default=None, help="dir with AI-written Setup.sol/Properties.sol/TargetFunctions.sol")
    r.add_argument("--library", default="/home/box/hunt-library", help="promises library dir (promises.json, checklist.md)")
    rs = sub.add_parser("resume", help="re-run from a stage (e.g. after the AI filled ai-tasks/harness)")
    rs.add_argument("run_dir"); rs.add_argument("--from-stage", type=int, default=2); rs.add_argument("--budget-minutes", type=int, default=None)
    rs.add_argument("--harness", choices=["auto", "generic", "ai"], default=None); rs.add_argument("--harness-dir", default=None)
    for sp in (r, rs):
        sp.add_argument("--new-stages", default=None, help="all | none | comma list of: " + ",".join(NS.STAGES))
        sp.add_argument("--disable-stage", action="append", default=None, help="disable one new stage (repeatable), for A/B")
        sp.add_argument("--enable-tool", action="append", default=None,
                        help="turn on a tool that is off by default (repeatable): ityfuzz, order_swap, forge-symbolic, or all")
        sp.add_argument("--new-stage-share", type=float, default=None, help="fraction of the budget reserved for new stages (default 0.3)")
    one = sub.add_parser("stage", help="run ONE new detection stage alone on an existing run dir")
    one.add_argument("name", choices=NS.STAGES); one.add_argument("run_dir"); one.add_argument("--seconds", type=int, default=300)
    au = sub.add_parser("autopsy", help="miss_autopsy: which cheap signal would have flagged a missed finding")
    au.add_argument("run_dir"); au.add_argument("finding_json", help="file with {id,title,contract,functions,summary,tags} or a list of them")
    sub.add_parser("doctor", help="print tool versions and box resources")
    a = ap.parse_args()
    if a.cmd == "doctor":
        print(json.dumps({"resources": resources(), "versions": versions()}, indent=2)); return
    if a.cmd in ("stage", "autopsy"):
        rd = Path(a.run_dir).resolve(); st = read_json(rd / "run.json")
        if a.cmd == "autopsy":
            fs = read_json(Path(a.finding_json)); fs = fs if isinstance(fs, list) else [fs]
            for f in fs:
                r = NS.miss_autopsy.run_autopsy(rd, f); print(f"{f['id']}: cheapest signal = {r['cheapest']}  ->  {r['md']}")
            return
        run = Run(rd, st["cfg"]); run.cfg.setdefault("resources", resources())
        if a.name == "fork_diff": r = NS.fork_diff.run(run)
        else: r = NS.MODS[a.name].run(run, None, a.seconds)
        print(json.dumps({k: v for k, v in r.items() if k in ("stage", "leads", "skipped", "error", "tools", "seconds")}, indent=1, default=str)[:6000]); return
    if a.cmd == "run":
        tgt = Path(a.target).resolve()
        if not tgt.exists(): sys.exit(f"target not found: {tgt}")
        name = a.name or re.sub(r"[^\w.-]", "_", tgt.name)
        rd = ENGINE_ROOT / "runs" / f"{name}-{datetime.datetime.now().strftime('%Y%m%d-%H%M%S')}"
        cfg = {"target": str(tgt), "protocol_type": a.protocol_type, "budget_minutes": a.budget_minutes, "harness": a.harness,
               "harness_dir": a.harness_dir, "library": a.library, "new_stages": a.new_stages, "disable_stage": a.disable_stage, "enable_tools": a.enable_tool or [],
               "new_stage_share": a.new_stage_share if a.new_stage_share is not None else 0.3}
        run = Run(rd, cfg); run.save()
        print(f"run dir: {rd}")
        execute(run, tgt, 0)
    else:
        rd = Path(a.run_dir).resolve()
        st = read_json(rd / "run.json")
        cfg = st["cfg"]
        if a.budget_minutes: cfg["budget_minutes"] = a.budget_minutes
        if a.harness: cfg["harness"] = a.harness
        if a.harness_dir: cfg["harness_dir"] = a.harness_dir
        if a.new_stages is not None: cfg["new_stages"] = a.new_stages
        if a.disable_stage: cfg["disable_stage"] = a.disable_stage
        if a.enable_tool: cfg["enable_tools"] = a.enable_tool
        if a.new_stage_share is not None: cfg["new_stage_share"] = a.new_stage_share
        run = Run(rd, cfg)
        run.state.setdefault("resumes", []).append({"from_stage": a.from_stage, "at": datetime.datetime.now().astimezone().isoformat(timespec="seconds")})
        execute(run, cfg["target"], a.from_stage)

if __name__ == "__main__":
    main()
