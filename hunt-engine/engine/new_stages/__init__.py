"""Six independent detection stages (hunt-engine v1.1). Each module exposes run(run, ctx, seconds) -> dict with 'leads'
and writes new-stages/<name>/result.json. miss_autopsy is post-hoc (./hunt autopsy). Enable/disable per stage for A/B."""
import time, concurrent.futures as cf
from . import fork_diff, time_adversary, order_swap, shadow_ledger, untested_money, miss_autopsy

STAGES = ["shadow_ledger", "order_swap", "fork_diff", "untested_money", "time_adversary"]   # + miss_autopsy (post-hoc)
MODS = {"fork_diff": fork_diff, "time_adversary": time_adversary, "order_swap": order_swap,
        "shadow_ledger": shadow_ledger, "untested_money": untested_money}

def parse_enabled(spec, disabled=None, enable_tools=None):
    """v1.5: `all` no longer includes stages that are off by default (order_swap); name them in the comma list or
    pass --enable-tool order_swap."""
    from ..common import OFF_BY_DEFAULT
    et = set(enable_tools or [])
    off = set() if "all" in et else {s for s in OFF_BY_DEFAULT if s in STAGES and s not in et}
    if not spec or spec == "none": en = []
    elif spec == "all": en = [s for s in STAGES if s not in off]
    else: en = [s.strip() for s in spec.split(",") if s.strip() in STAGES]
    return [s for s in en if s not in set(disabled or [])]

def _one(run, name, seconds):
    t0 = time.time()
    try:
        r = MODS[name].run(run, None, seconds) if name != "fork_diff" else MODS[name].run(run, None)
        st = "ok"
    except Exception as ex:
        import traceback
        (run.dir / "logs" / f"newstage-{name}-exception.log").write_text(traceback.format_exc())
        r = {"stage": name, "error": str(ex), "leads": []}; st = f"error: {ex}"
    run.log(f"new stage {name}: {st}, {len(r.get('leads', []))} leads, {round(time.time() - t0, 1)}s")
    return name, {"status": st, "seconds": round(time.time() - t0, 1), "leads": len(r.get("leads", []))}

def run_all(run, enabled, budget_s):
    """fork_diff first (static, seconds); untested_money in parallel (own workspace copies) with the sequential
    forge-based stages time_adversary -> order_swap -> shadow_ledger (they share the run workspace)."""
    out = {}
    if not enabled: return out
    if "fork_diff" in enabled: k, v = _one(run, "fork_diff", 0); out[k] = v
    seq = [s for s in ("time_adversary", "order_swap", "shadow_ledger") if s in enabled]
    share = {"time_adversary": 0.33, "order_swap": 0.22, "shadow_ledger": 0.45}
    tot = sum(share[s] for s in seq) or 1
    def chain():
        r = {}
        t_end = time.time() + budget_s
        for s in seq:
            left = max(90, t_end - time.time())
            k, v = _one(run, s, int(left * share[s] / sum(share[x] for x in seq[seq.index(s):])))
            r[k] = v
        return r
    with cf.ThreadPoolExecutor(2) as ex:
        fa = ex.submit(chain)
        # v1.2 P6: untested_money is capped at a share of the reserve (default 0.4, cfg "untested_money_share") so it
        # can't hold the whole reserve (Brix #2: 804 s = all of it, 2 kills); the drain loop is deadline-driven.
        cap = float(run.cfg.get("untested_money_share", 0.4))
        fb = ex.submit(_one, run, "untested_money", int(budget_s * min(0.95, cap))) if "untested_money" in enabled else None
        out.update(fa.result())
        if fb: k, v = fb.result(); out[k] = v
    return out
