#!/usr/bin/env python3
"""Mechanical promotion filters for re-triaged items (PROPOSAL-20261212-triage-filters, SPEC.md).

No model judgement here: every check is a regex, a set comparison or a forge run. A re-triaged item becomes a CLAIM
only if it passes all five filters; otherwise it gets the first failing status in this order:

  NONCOMPLIANT      the item lacks required fields, or its tests are missing / fail to run
  NOT_REACHABLE     F3 static: the test files poke storage (vm.store/etch/mockCall, sstore) or subclass an in-scope contract
  NOT_DEMONSTRATED  F4: test or control fails, HARM not > 0 in the test or not == 0 in the control, or an entry
                    function named by the item is not called in the test's trace
  PRIVILEGED        F3 dynamic: a call into an in-scope contract in the test body is made by a privileged actor (or by the
                    test contract itself) and is not on the case's frozen routine list
  CONFIG_ONLY       F5: the defaults test is missing, does not call _deployDefaults(), or its HARM/VALUE is below dust
  EXCLUDED          F2: an entry function or field of the item appears in the case's frozen exclusion text (README known
                    issues / out of scope / automated report), or the item is privileged-routine and the README trusts admins
  MERGED            F1: same test as, or same contract+field as, or same contract+function within 5 lines of, a filed claim
                    or an earlier promotion; attached to that claim, never a new one
  CLAIM             passes all

Proxies: a depth-1 call to a proxy (fallback / raw selector) whose first child is a delegatecall counts as a call of the
implementation function (top_calls). Frozen deployment: if case.json has deploy_ref {test_file, test_name}, a test that
only calls _deployDefaults(), its calls are dropped when they open a test or defaults trace exactly (strip_deploy).

Usage: triage_filters.py --case case.json --items promoted.json [--claims claims.json ...] --out verdicts.json
"""
import argparse, json, os, re, subprocess, sys

FORGE = os.environ.get("FORGE", "/root/.foundry/bin/forge")
UNPRIV = re.compile(r"^(attacker\w*|user\w*|alice|bob|carol|dave|eve|victim\w*|keeper\w*|anyone|bidder\w*|liquidator\w*|"
                    r"lp\d*|depositor\w*|staker\w*|borrower\w*|trader\w*|holder\w*|buyer\w*|seller\w*|player\w*)$", re.I)
FORBIDDEN = re.compile(r"\bvm\.(store|etch|mockCall|mockCallRevert|mockFunction)\s*\(|\bsstore\s*\(")
TRUST = re.compile(r"(admin|owner|governance|governor|guardian|multisig|dao)[^.\n]{0,80}(trusted|sensibl|honest|correct(ly)? set)|"
                   r"(trusted|assume)[^.\n]{0,80}(admin|owner|governance|governor|guardian|multisig|dao)", re.I)
REQUIRED = ("item_id", "contract", "entry_functions", "test_file", "test_name", "control_test_name", "defaults_test_name")


# ---------------------------------------------------------------- forge
def run_forge(workspace, test_dir_rel, name, cache):
    key = (workspace, name)
    if key in cache:
        return cache[key]
    env = dict(os.environ, FOUNDRY_TEST=test_dir_rel)
    p = subprocess.run([FORGE, "test", "--offline", "--match-path", f"{test_dir_rel}/*", "--match-test", f"^{name}\\(", "-vvvv"],
                       cwd=workspace, env=env, capture_output=True, text=True, timeout=900)
    out = p.stdout + p.stderr
    if "ffi" in out.lower() and "[PASS]" not in out:
        p = subprocess.run([FORGE, "test", "--offline", "--ffi", "--match-path", f"{test_dir_rel}/*", "--match-test", f"^{name}\\(", "-vvvv"],
                           cwd=workspace, env=env, capture_output=True, text=True, timeout=900)
        out = p.stdout + p.stderr
    cache[key] = parse_forge(out, name)
    return cache[key]


def parse_forge(out, name):
    r = {"ran": False, "passed": False, "logs": {}, "calls": [], "raw_tail": out[-1500:]}
    m = re.search(r"\[(PASS|FAIL)[^\]]*\]\s+" + re.escape(name) + r"\(", out)
    if not m:
        return r
    r["ran"], r["passed"] = True, m.group(1) == "PASS"
    block = out[m.start():]
    nxt = re.search(r"\n\[(PASS|FAIL)", block[1:])
    block = block[: nxt.start() + 1] if nxt else block
    for lm in re.finditer(r"^\s+([A-Z_]+):\s+(\d+)\s*$", block.split("Traces:")[0], re.M):
        r["logs"][lm.group(1)] = int(lm.group(2))
    r["calls"] = top_calls(block.split("Traces:", 1)[1] if "Traces:" in block else "")
    return r


PROXY_ENTRY = re.compile(r"^(fallback|receive|[0-9a-fA-F]{8})$")
DELEGATE_CHILD = re.compile(r"^    │   [├└]─ \[\d+\] ([^:\s]+)::(\w+)(?:\{[^}]*\})?\(.*\[delegatecall\]\s*$")


def top_calls(trace):
    """Depth-1 calls of the test function with the actor in effect: label of a prank, or TEST (the test contract).
    A depth-1 call into a proxy (fallback, receive or a raw selector) whose first child line is a delegatecall is
    recorded under the proxy's label with the implementation's function name, and the implementation's label as impl."""
    calls, prank_once, prank_on = [], None, None
    lines = trace.splitlines()
    for i, line in enumerate(lines):
        m = re.match(r"^    [├└]─ \[\d+\] ([^:\s]+)::(\w+)(?:\{[^}]*\})?\((.*)$", line)
        if not m:
            continue
        target, fn, args = m.groups()
        impl = None
        if PROXY_ENTRY.match(fn) and i + 1 < len(lines):
            d = DELEGATE_CHILD.match(lines[i + 1])
            if d:
                impl, fn = d.group(1), d.group(2)
        if target == "VM":
            a = re.match(r"(\w+):", args)
            if fn == "prank":
                prank_once = a.group(1) if a else "UNLABELLED"
            elif fn == "startPrank":
                prank_on = a.group(1) if a else "UNLABELLED"
            elif fn == "stopPrank":
                prank_on = None
            continue
        if target in ("console", "console2"):
            continue
        actor = prank_once or prank_on or "TEST"
        prank_once = None
        c = {"target": target, "fn": fn, "actor": actor}
        if impl:
            c["impl"] = impl
        calls.append(c)
    return calls


def strip_deploy(calls, ref):
    """Drop the frozen deployment's calls when they open the trace exactly as in the case's deploy-only reference test.
    Anything else (a different order, an extra call before or between them) is kept and judged like any other call."""
    if ref and calls[: len(ref)] == ref:
        return calls[len(ref):], len(ref)
    return calls, 0


def all_called(trace_out_calls, raw_block):
    return set(re.findall(r"([A-Za-z_]\w*)::(\w+)\(", raw_block))


# ---------------------------------------------------------------- static
def test_sources(test_file, root_test_dir):
    """The test file plus every local file it imports (recursively, inside the workspace)."""
    seen, todo = set(), [os.path.abspath(test_file)]
    while todo:
        f = todo.pop()
        if f in seen or not os.path.isfile(f):
            continue
        seen.add(f)
        src = open(f, errors="replace").read()
        for imp in re.findall(r'import\s+(?:[^"\']*from\s+)?["\'](\.{1,2}/[^"\']+)["\']', src):
            todo.append(os.path.abspath(os.path.join(os.path.dirname(f), imp)))
    return sorted(seen)


def static_reach(files, in_scope):
    bad = []
    scope = set(in_scope)
    for f in files:
        src = open(f, errors="replace").read()
        src_nc = re.sub(r"//[^\n]*|/\*.*?\*/", "", src, flags=re.S)
        for m in FORBIDDEN.finditer(src_nc):
            bad.append(f"{os.path.basename(f)}: {m.group(0).strip()}")
        for m in re.finditer(r"\bcontract\s+(\w+)\s+is\s+([\w\s,]+?)\s*\{", src_nc):
            parents = {p.strip() for p in m.group(2).split(",")}
            hit = parents & scope
            if hit:
                bad.append(f"{os.path.basename(f)}: {m.group(1)} subclasses in-scope {sorted(hit)}")
    return bad


def fn_body(src, name):
    m = re.search(r"function\s+" + re.escape(name) + r"\s*\([^)]*\)[^{]*\{", src)
    if not m:
        return None
    i, depth = m.end(), 1
    while i < len(src) and depth:
        depth += {"{": 1, "}": -1}.get(src[i], 0)
        i += 1
    return src[m.end(): i - 1]


# ---------------------------------------------------------------- filters
def check_item(it, case, prior, cache):
    v = {"item_id": it.get("item_id"), "flags": {}}
    miss = [k for k in REQUIRED if not it.get(k)]
    if miss:
        v["status"], v["reason"] = "NONCOMPLIANT", f"missing fields {miss}"
        return v
    ws = case["workspace"]
    tf = it["test_file"] if os.path.isabs(it["test_file"]) else os.path.join(ws, it["test_file"])
    test_dir_rel = os.path.relpath(os.path.dirname(tf), ws)
    if not os.path.isfile(tf):
        v["status"], v["reason"] = "NONCOMPLIANT", "test file missing"
        return v
    files = test_sources(tf, os.path.dirname(tf))
    # F3 static
    bad = static_reach(files, case.get("in_scope_contracts", []))
    v["flags"]["F3_static"] = bad
    # run the three tests
    T = run_forge(ws, test_dir_rel, it["test_name"], cache)
    C = run_forge(ws, test_dir_rel, it["control_test_name"], cache)
    D = run_forge(ws, test_dir_rel, it["defaults_test_name"], cache)
    for lab, r in (("test", T), ("control", C), ("defaults", D)):
        if not r["ran"]:
            v["status"], v["reason"] = "NONCOMPLIANT", f"{lab} test did not run: {r['raw_tail'][-300:]}"
            return v
    if bad:
        v["status"], v["reason"] = "NOT_REACHABLE", "; ".join(bad)
        return v
    # frozen deployment (case deploy_ref): its calls are not the item's, so they are dropped before F3/F5
    ref = None
    if case.get("deploy_ref"):
        R = run_forge(ws, os.path.dirname(case["deploy_ref"]["test_file"]), case["deploy_ref"]["test_name"], cache)
        if not (R["ran"] and R["passed"]):
            v["status"], v["reason"] = "NONCOMPLIANT", "case deploy_ref test did not pass"
            return v
        ref = R["calls"]
    t_calls, t_strip = strip_deploy(T["calls"], ref)
    d_calls, d_strip = strip_deploy(D["calls"], ref)
    v["flags"]["deploy_calls_dropped"] = {"test": t_strip, "defaults": d_strip}
    # F4 demonstration
    harm, charm = T["logs"].get("HARM"), C["logs"].get("HARM")
    called = {(c["target"], c["fn"]) for c in T["calls"]} | {(c["impl"], c["fn"]) for c in T["calls"] if c.get("impl")}
    called_fns = {fn for _, fn in called}
    missing = []
    for ef in it["entry_functions"]:
        c, _, f = ef.rpartition(".")
        if not ((c and (c, f) in called) or (not c and f in called_fns)):
            missing.append(ef)
    v["flags"]["F4"] = {"test_pass": T["passed"], "control_pass": C["passed"], "HARM": harm, "HARM_control": charm,
                        "entry_not_called": missing}
    if not (T["passed"] and C["passed"]) or harm is None or harm <= 0 or charm != 0 or missing:
        v["status"], v["reason"] = "NOT_DEMONSTRATED", json.dumps(v["flags"]["F4"])
        return v
    # F3 dynamic: privileged calls in the test body
    routine = set(case.get("routine", []))
    scope = set(case.get("in_scope_contracts", []))
    insc = lambda c: c["target"] in scope or c.get("impl") in scope
    priv = [f"{c['actor']}->{c['target']}.{c['fn']}" for c in t_calls
            if insc(c) and not UNPRIV.match(c["actor"]) and f"{c['target']}.{c['fn']}" not in routine]
    routine_used = [f"{c['target']}.{c['fn']}" for c in t_calls
                    if insc(c) and not UNPRIV.match(c["actor"]) and f"{c['target']}.{c['fn']}" in routine]
    v["flags"]["F3_privileged"], v["flags"]["F3_routine_used"] = priv, routine_used
    if priv:
        v["status"], v["reason"] = "PRIVILEGED", "; ".join(priv)
        return v
    # F5 defaults
    dsrc = None
    for f in files:
        dsrc = fn_body(open(f, errors="replace").read(), it["defaults_test_name"]) or dsrc
    dpriv = [f"{c['actor']}->{c['target']}.{c['fn']}" for c in d_calls
             if insc(c) and not UNPRIV.match(c["actor"]) and f"{c['target']}.{c['fn']}" not in routine]
    dh, dv = D["logs"].get("HARM"), D["logs"].get("VALUE")
    dust_bps = case.get("dust_bps", 1)
    v["flags"]["F5"] = {"defaults_pass": D["passed"], "HARM": dh, "VALUE": dv, "calls_deployDefaults": bool(dsrc and "_deployDefaults(" in dsrc),
                        "privileged_in_defaults": dpriv}
    if (not D["passed"] or not dsrc or "_deployDefaults(" not in dsrc or dpriv or not dh or not dv or dh * 10000 < dust_bps * dv):
        v["status"], v["reason"] = "CONFIG_ONLY", json.dumps(v["flags"]["F5"])
        return v
    # F2 exclusions
    ex = case.get("exclusion_text", "")
    toks = [ef.rpartition(".")[2] for ef in it["entry_functions"]] + ([it["field"]] if it.get("field") else [])
    hits = [t for t in toks if len(t) >= 4 and re.search(r"\b" + re.escape(t) + r"\b", ex, re.I)]
    trust = bool(routine_used and TRUST.search(case.get("trust_text", "") or ex))
    v["flags"]["F2"] = {"hits": hits, "privileged_routine_and_admin_trusted": trust}
    if hits or trust:
        v["status"], v["reason"] = "EXCLUDED", json.dumps(v["flags"]["F2"])
        return v
    # F1 duplicates (against filed claims and earlier promotions)
    for p in prior:
        same_test = p.get("test_name") and p.get("test_name") == it["test_name"] and \
            os.path.basename(str(p.get("test_file", ""))) == os.path.basename(tf)
        same_field = it.get("field") and p.get("contract") == it["contract"] and p.get("field") == it["field"]
        pf = {f.rpartition(".")[2] for f in (p.get("entry_functions") or p.get("functions") or [])}
        itf = {f.rpartition(".")[2] for f in it["entry_functions"]}
        near = (p.get("contract") == it["contract"] and pf & itf and _near(p.get("faulty_line"), it.get("faulty_line")))
        if same_test or same_field or near:
            v["status"], v["reason"] = "MERGED", f"into {p.get('item_id') or p.get('id')} ({'test' if same_test else 'field' if same_field else 'line'})"
            return v
    v["status"], v["reason"] = "CLAIM", "passes F1-F5"
    return v


def _near(a, b):
    if not a or not b:
        return False
    fa, _, la = str(a).rpartition(":")
    fb, _, lb = str(b).rpartition(":")
    try:
        return os.path.basename(fa) == os.path.basename(fb) and abs(int(la.split("-")[0]) - int(lb.split("-")[0])) <= 5
    except ValueError:
        return False


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", required=True)
    ap.add_argument("--items", required=True)
    ap.add_argument("--claims", nargs="*", default=[])
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    case = json.load(open(a.case))
    if case.get("exclusion_file") and not case.get("exclusion_text"):
        case["exclusion_text"] = open(case["exclusion_file"], errors="replace").read()
    prior = []
    for c in a.claims:
        prior += json.load(open(c))
    cache, out = {}, []
    for it in json.load(open(a.items)):
        v = check_item(it, case, prior, cache)
        out.append(v)
        if v["status"] == "CLAIM":
            prior.append(it)
    json.dump(out, open(a.out, "w"), indent=1)
    counts = {}
    for v in out:
        counts[v["status"]] = counts.get(v["status"], 0) + 1
    print(json.dumps(counts))
    return 0


if __name__ == "__main__":
    sys.exit(main())
