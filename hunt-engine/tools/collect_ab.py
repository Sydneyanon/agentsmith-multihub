#!/usr/bin/env python3
"""Build the A/B table from two run dirs (a=old only, b=old+new). Usage: collect_ab.py <runA> <runB> > table.md
M-01 / M-02 attribution is mechanical: a tool/stage 'found' M-01 if it has a break/lead on a period/time/seconds/reward-credit property
or on _advancePeriod/positionPeriodSecondsInRange/getPeriodReward; M-02 if on the fee-split property / flash protocol-fee line.
Every claim is backed by the logs in the run folders; reproduction status comes from stage4/repro-results.json."""
import json, re, sys
from pathlib import Path
M01 = re.compile(r"period_rewards_le_funded|time_credit_le_elapsed|claims_le_funding|seconds_le_period|owed_le_funded|claimed_le_funded|advancePeriod|PeriodSecondsInRange|getPeriodReward|skip", re.I)
M02 = re.compile(r"fee_split|flash.*(fee|protocol)|feeProtocol|collectProtocol|protocolTookMoreThanFee", re.I)
def J(p, d=None):
    try: return json.loads(Path(p).read_text())
    except Exception: return d
def tag(txt):
    t = []
    if M01.search(txt): t.append("M-01")
    if M02.search(txt): t.append("M-02")
    return t
def arm(rd):
    rd = Path(rd); out = {"run": rd.name, "tools": [], "stages": []}
    s2, s3 = J(rd / "stage2/summary.json", {}), J(rd / "stage3/summary.json", {})
    for r in (s2.get("runs") or []) + (s3.get("runs") or []):
        props = sorted({b.get("property") or b.get("test") or "?" for b in r.get("breaks", []) or []})
        fz = r.get("fuzz_seconds")
        if fz is None and r.get("tool") == "medusa":
            lg = rd / f"logs/stage2-medusa-{r.get('phase')}.log"
            m = re.findall(r"elapsed:\s*(?:(\d+)h)?(?:(\d+)m)?(\d+)s", lg.read_text(errors="replace")) if lg.exists() else []
            if m: fz = int(m[-1][0] or 0) * 3600 + int(m[-1][1] or 0) * 60 + int(m[-1][2])
        if fz is None and r.get("tool") == "foundry-invariant": fz = r.get("seconds")
        if fz is None and r.get("tool") == "echidna":
            lg = rd / f"logs/stage2-echidna-{r.get('phase')}.log"
            fz = None
            if lg.exists():
                ts = re.findall(r"\[(\d{4}-\d\d-\d\d \d\d:\d\d:\d\d)\.\d+\] \[status\] tests: \d+/\d+, fuzzing: (\d+)/", lg.read_text(errors="replace"))
                if ts: fz = f"~{len(ts)*3}s status lines; {ts[-1][1]} tx"
        if fz is None and r.get("tool") == "halmos": fz = r.get("symbolic_seconds")
        ok = bool(r.get("breaks")) or (isinstance(r.get("rc"), int) and r.get("rc") in (0, 1, 7)) or r.get("rc") == "timeout"
        if r.get("tool") in ("halmos",): ok = ok and not r.get("setup_failed") and (r.get("passed", 0) or r.get("breaks"))
        out["tools"].append({"tool": r.get("tool"), "phase": r.get("phase"), "ran": ok, "seconds": r.get("seconds"), "fuzz_seconds": fz,
                             "breaks": props, "found": sorted({x for p in props for x in tag(p)}), "extra": r.get("library_workaround") or r.get("note") or ""})
    ns = J(rd / "run.json", {}).get("new_stages") or {}
    for name in ("fork_diff", "time_adversary", "order_swap", "shadow_ledger", "untested_money"):
        r = J(rd / f"new-stages/{name}/result.json")
        if r is None: continue
        leads = r.get("leads", [])
        found = sorted({x for l in leads for x in tag(json.dumps(l))})
        out["stages"].append({"stage": name, "ran": not (r.get("skipped") or r.get("error")) and (r.get("ran_ok", True) is not False), "seconds": r.get("seconds") or (ns.get(name) or {}).get("seconds"),
                              "leads": len(leads), "found": found, "tools": r.get("tools"), "titles": [l["title"][:140] for l in leads[:6]]})
    rr = J(rd / "stage4/repro-results.json", [])
    out["repro"] = rr if isinstance(rr, list) else rr
    res = J(rd / "results.json", {})
    f = res.get("findings", [])
    out["findings"] = [{"rank": x["rank"], "kind": x["kind"], "status": x["status"], "title": x["title"][:120], "found_by": x["found_by"], "tags": tag(x["title"] + json.dumps(x.get("evidence", []))[:400])} for x in f[:25]]
    out["n_inv_breaks"] = sum(1 for x in f if x["kind"] == "invariant-break")
    out["n_proven"] = sum(1 for x in f if x["kind"] == "invariant-break" and x["status"] == "PROVEN")
    out["stage_seconds"] = res.get("stage_seconds")
    return out
if __name__ == "__main__":
    A, B = arm(sys.argv[1]), arm(sys.argv[2])
    print(json.dumps({"a": A, "b": B}, indent=1, default=str))
