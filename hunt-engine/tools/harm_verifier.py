#!/usr/bin/env python3
"""Independent harm verifier (stage 3 of the claim pipeline; TSK 12 Dec 2026).

Pipeline and responsibilities:
  1. Discovery agent   submits the item: vulnerability, reproduction test, control, faulty_line, claimed harm.
  2. Checker (v5)      triage_filters.py: technical and security requirements (privilege, deployment, files,
                       duplicates, format). Its CLAIM means only "eligible for harm verification".
  3. Harm verifier     this file. Only VERIFIED becomes a confirmed finding; anything else stays UNVERIFIED.

What the verifier trusts, and what it does not:
  - It never reads the discovery agent's numbers, logs, verdict figures or workspace state. From the agent it takes only
    the item's own .sol files (test_file and the agent files it imports), byte for byte, and the item's field names.
  - It rebuilds a clean workspace from the frozen case (every file must match the frozen manifest; no other agent file
    is copied in), writes its own wrapper under its own random tag, runs forge itself, and measures harm with the frozen
    per-case oracle (case `oracle_file`, `oracle_sha256`), written by someone who is not the discovery agent.
  - It runs everything twice, under two different tags, and requires identical results (reproducibility).

Rules (all must hold for VERIFIED):
  V1 eligible      the checker's status for the item is CLAIM.
  V2 clean build   the clean workspace matches the frozen manifest; the item files pass the checker's static rules.
  V3 baseline      the frozen deployment alone (deploy_ref, no agent code) measures harm == 0.
  V4 harm          oracle harm > 0 after the test, == 0 after the control; both pass.
  V5 control is an ablation of the test
                   Both runs are reduced to their ordered ACTIONS after the frozen deployment: every state-changing call
                   made by the test contract, a pranked address or an agent helper (target, function, value flag,
                   arguments; protocol-internal calls are left out), every agent contract creation, and every
                   world-changing cheatcode (warp, roll, skip, deal, fee, txGasPrice, chainId) with its arguments.
                   The control's actions must be an in-order subsequence of the test's: the control may only REMOVE
                   steps, never add, change or reorder them. The removed steps (the trigger) must be non-empty.
                   So a control that does nothing passes only if the test itself is nothing but its trigger.
  V6 trigger is the vulnerability
                   Every in-scope call in the trigger must reach the faulty code (name-level call graph over the
                   in-scope files) or be one of the case's routine operations; the trigger must hold at least one
                   in-scope call; and an in-scope call at or after the trigger's first step must reach the faulty code.
                   Setup steps (deposits, approvals, funding) cannot be the trigger. faulty_line must lie inside
                   exactly one function (a range over several functions, or a state variable alone, is not
                   verifiable here: it would let setup steps pass for the trigger).
  V7 reproducible  run 1 and run 2 give identical harm, value, baseline and action sequences.

The agent's claimed harm (item `claimed_harm`, else the HARM it logged) is reported next to the verified figure and
never used.

Usage: harm_verifier.py --case CASE.json --workspace WS --items PROMOTED.json --verdicts CHECKER_VERDICTS.json
                        --out HV_VERDICTS.json [--evidence-dir DIR] [--runs 2]
"""
import argparse, hashlib, json, os, posixpath, re, secrets, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import triage_filters as TF  # noqa: E402  (trace parsing, static rules, sources; not its decisions)

VERSION = "hv1"
WORLD_CHEATS = {"warp", "roll", "skip", "deal", "fee", "txGasPrice", "chainId"}
ADDR_LBL = re.compile(r"(?:([\w.\-]+): \[)?(0x[0-9a-fA-F]{40})\]?")


def sha(b):
    return hashlib.sha256(b).hexdigest()


# ---------------------------------------------------------------- clean workspace
def clean_workspace(case, frozen, submitted_ws, item_rel_files, root):
    """A fresh copy of the frozen workspace (manifest files only, plus build caches) with the item's own files."""
    ws = os.path.join(root, "ws")
    keep = set(frozen)

    def ignore(d, names):
        rel = os.path.relpath(d, submitted_ws)
        out = []
        for n in names:
            r = os.path.normpath(os.path.join(rel, n)) if rel != "." else n
            p = os.path.join(d, n)
            if rel == "." and n in TF.SKIP_DIRS:
                out.append(n)              # never reuse the submitted build: out/ and cache/ are outside the manifest
                continue                   # and forge would run stale or planted bytecode; compile from source
            if os.path.isdir(p) and not os.path.islink(p):
                if not any(k == r or k.startswith(r + "/") for k in keep):
                    out.append(n)
            elif r not in keep:
                out.append(n)
        return out

    shutil.copytree(submitted_ws, ws, symlinks=True, ignore=ignore)
    probs, extra = TF.workspace_diff(ws, frozen, case.get("agent_dir", "test/triage"))
    if probs or extra:
        return ws, probs + [f"unexpected file {x}" for x in extra]
    for rel in item_rel_files:
        os.makedirs(os.path.dirname(os.path.join(ws, rel)), exist_ok=True)
        shutil.copy2(os.path.join(submitted_ws, rel), os.path.join(ws, rel))
    return ws, []


def write_hv_wrapper(ws, it, contract, ref_file, ref_contract, ref_test, oracle_src, actors, tag):
    d_rel = f"test/hvw_{tag}"
    d = os.path.join(ws, d_rel)
    os.makedirs(d)
    open(os.path.join(d, TF.ORACLE + ".sol"), "w").write(oracle_src)

    def imp(rel):
        p = os.path.relpath(os.path.join(ws, rel), d)
        return p if p.startswith(".") else "./" + p

    arr = "".join(f"        a[{i}] = {TF.checksum_addr(x)};\n" for i, x in enumerate(actors))
    meas = (f"    function _hvm_{tag}() internal {{\n"
            f"        address[] memory a = new address[]({len(actors)});\n{arr}"
            f"        (uint256 h, uint256 v) = (new {TF.ORACLE}()).measure(a);\n"
            f'        emit log_named_uint("H_{tag}", h);\n        emit log_named_uint("V_{tag}", v);\n    }}\n')
    src = ("// SPDX-License-Identifier: UNLICENSED\npragma solidity >=0.8.0;\n"
           f'import "{imp(it["test_file"])}";\nimport "{imp(ref_file)}";\nimport "./{TF.ORACLE}.sol";\n'
           "/// Written by harm_verifier.py at verification time; the discovery agent never sees it.\n"
           f"contract HVW_{tag} is {contract} {{\n"
           f"    function test_hvt_{tag}() public {{ {it['test_name']}(); _hvm_{tag}(); }}\n"
           f"    function test_hvc_{tag}() public {{ {it['control_test_name']}(); _hvm_{tag}(); }}\n" + meas + "}\n"
           f"contract HVB_{tag} is {ref_contract} {{\n"
           f"    function test_hvb_{tag}() public {{ {ref_test}(); _hvm_{tag}(); }}\n" + meas + "}\n")
    open(os.path.join(d, "W.t.sol"), "w").write(src)
    return d_rel


# ---------------------------------------------------------------- actions
def actions(R, J, fn, ref, scope):
    """Ordered actions of root `fn` after the frozen deployment and before the oracle (see V5)."""
    roots = R["roots"]
    ri = J.get("prefix_root", -1)
    if ri < 0 or roots[ri]["fn"] != fn:
        return None
    evs = roots[ri]["events"]
    stop = next((k for k, e in enumerate(evs) if e["kind"] == "new" and e["target"] == TF.ORACLE and e["depth"] == 1),
                len(evs))
    protocol = set(scope) | set(ref["frozen"])
    created = {}                                   # address -> stable name of contracts created in this run

    def lab(args):
        def rep(m):
            disp, a = m.group(1), m.group(2).lower()
            return disp or created.get(a) or ref["frozen_addrs"].get(a) and f"frozen:{ref['frozen_addrs'][a]}" or a
        return ADDR_LBL.sub(rep, args or "").strip()

    def who(e):
        pairs = re.findall(r"(?:([\w.\-]+): \[)?(0x[0-9a-fA-F]{40})", e["args"])
        return ",".join(d or created.get(a.lower()) or a.lower() for d, a in pairs) or "?"

    out, once, on, nnew = [], None, None, {}
    for e in evs[J["cut"]: stop]:
        d = e["depth"]
        if e["kind"] == "vm":
            if d == 1 and e["fn"] == "prank":
                once = who(e)
            elif d == 1 and e["fn"] == "startPrank":
                on = who(e)
            elif d == 1 and e["fn"] == "stopPrank":
                on = None
            elif e["fn"] in WORLD_CHEATS:
                out.append({"k": "vm", "fn": e["fn"], "args": lab(e["args"])})
            continue
        parent = e["parent"]
        if d == 1:
            caller = once or on or "TEST"
            once = None
        elif parent in protocol:
            if e["kind"] == "new" and e["target"] not in scope:
                protocol.add(e["target"])
            continue
        else:
            caller = "TEST" if parent == "TEST" else f"agent:{parent}"
        if e["kind"] == "new":
            k = nnew[e["target"]] = nnew.get(e["target"], 0) + 1
            created[e["addr"].lower()] = f"new:{e['target']}#{k}"
            out.append({"k": "new", "by": caller, "target": e["target"]})
            continue
        if e.get("static"):
            continue
        tgt = e.get("impl") if e.get("impl") in scope else e["target"]
        out.append({"k": "call", "by": caller, "target": tgt, "fn": e["fn"], "value": e["value"],
                    "args": lab(e["args"]), "in_scope": e["target"] in scope or e.get("impl") in scope})
    return out


def key(a):
    return json.dumps(a, sort_keys=True)


def ablation(T, C):
    """(is_subsequence, removed indices of T) for the longest in-order match of C inside T."""
    tk, ck = [key(x) for x in T], [key(x) for x in C]
    n, m = len(tk), len(ck)
    L = [[0] * (m + 1) for _ in range(n + 1)]
    for i in range(n - 1, -1, -1):
        for j in range(m - 1, -1, -1):
            L[i][j] = L[i + 1][j + 1] + 1 if tk[i] == ck[j] else max(L[i + 1][j], L[i][j + 1])
    i = j = 0
    kept = set()
    while i < n and j < m:
        if tk[i] == ck[j]:
            kept.add(i); i += 1; j += 1
        elif L[i + 1][j] >= L[i][j + 1]:
            i += 1
        else:
            j += 1
    return L[0][0] == m, [k for k in range(n) if k not in kept]


def faulty_functions(src, path, lo, hi):
    """The one in-scope function the faulty range lies in. A range over several functions, or over none (a state
    variable alone), would let ordinary setup steps pass for the trigger, so it is not verifiable here."""
    return {sp["name"] for sp in src.covering(path, lo, hi) if sp["kind"] == "function"}


# ---------------------------------------------------------------- one item
def verify(it, chk, case, frozen, ctx, runs=2):
    v = {"item_id": it.get("item_id"), "checker_status": chk.get("status") if chk else None, "verifier": VERSION}

    def out(status, reasons, **kw):
        v.update(kw)
        v["status"], v["reasons"] = status, reasons
        return v

    if not chk or chk.get("status") != "CLAIM":
        return out("NOT_ELIGIBLE", [f"checker status is {v['checker_status']}, not CLAIM"])
    sub_ws, agent_dir = case["workspace"], case.get("agent_dir", "test/triage")
    _, agent_files = TF.workspace_diff(sub_ws, frozen, agent_dir)
    files = TF.item_files(it, agent_files, sub_ws)
    v["item_files"] = {f: sha(open(os.path.join(sub_ws, f), "rb").read()) for f in files}
    scope, routine = set(case.get("in_scope_contracts", [])), set(case.get("routine", []))
    prob, fkey = TF.check_faulty(it["faulty_line"], ctx["scope_files"], sub_ws, agent_dir)
    if prob:
        return out("UNVERIFIED", [f"V2: {prob}"])
    tmp = tempfile.mkdtemp(prefix="hv-", dir=ctx["tmp"])
    try:
        ws, probs = clean_workspace(case, frozen, sub_ws, files, tmp)
        if probs:
            return out("UNVERIFIED", ["V2: clean rebuild differs from the frozen case: " + "; ".join(probs[:5])])
        sviol, spokes = TF.static_check(files, ws, scope, ctx["ref"]["frozen"])
        if sviol or spokes:
            return out("UNVERIFIED", ["V2: " + "; ".join((sviol + spokes)[:5])])
        contract = TF.test_contract(ws, it["test_file"], [it["test_name"], it["control_test_name"]])
        if not contract:
            return out("UNVERIFIED", ["V2: test and control not found in one contract of test_file"])
        actors = TF.actor_list(files, ws, ctx["ref"]["labels"])
        results = []
        for _ in range(runs):
            tag = "HV" + secrets.token_hex(7).upper()
            d_rel = write_hv_wrapper(ws, it, contract, ctx["ref_file"], ctx["ref_contract"], ctx["ref_test"],
                                     ctx["oracle_src"], actors, tag)
            one = {}
            try:
                for lab, name, con in (("test", f"test_hvt_{tag}", f"HVW_{tag}"), ("control", f"test_hvc_{tag}", f"HVW_{tag}"),
                                       ("baseline", f"test_hvb_{tag}", f"HVB_{tag}")):
                    R = TF.run_forge(ws, d_rel, name, {}, contract=con)
                    J = TF.judge_run(R, ctx["ref"], scope, routine, case.get("env_allow") or {}, name)
                    h, val, hp = TF.oracle_result(R, tag) if R["passed"] else (None, None, "run failed")
                    one[lab] = {"ran": R["ran"], "passed": R["passed"], "harm": h, "value": val, "oracle_problem": hp,
                                "actions": actions(R, J, name, ctx["ref"], scope) if lab != "baseline" else None,
                                "executed": sorted(J["executed"]), "tail": None if R["passed"] else R["raw_tail"][-400:]}
            finally:
                shutil.rmtree(os.path.join(ws, d_rel), ignore_errors=True)
            results.append(one)
    finally:
        shutil.rmtree(tmp, ignore_errors=True)

    r1 = results[0]
    figs = {lab: {"harm": r1[lab]["harm"], "value": r1[lab]["value"], "passed": r1[lab]["passed"]} for lab in r1}
    claimed = it.get("claimed_harm")
    if claimed is None:
        claimed = ((chk.get("flags") or {}).get("F4") or {}).get("agent_HARM_ignored")
    evid = {"figures": figs, "claimed_harm_by_agent": claimed, "actors": actors,
            "test_actions": r1["test"]["actions"], "control_actions": r1["control"]["actions"]}
    reasons = []
    # V7 reproducibility
    def view(r):
        return json.dumps({lab: {k: r[lab][k] for k in ("passed", "harm", "value", "actions")} for lab in r}, sort_keys=True)
    if any(view(r) != view(r1) for r in results[1:]):
        reasons.append("V7: the two runs differ (not reproducible)")
    # V3 baseline
    b = r1["baseline"]
    if not b["passed"] or b["harm"] is None:
        reasons.append(f"V3: baseline (frozen deployment alone) did not measure: {b['oracle_problem'] or b['tail']}")
    elif b["harm"] != 0:
        reasons.append(f"V3: the frozen deployment alone already measures harm {b['harm']}")
    # V4 harm
    t, c = r1["test"], r1["control"]
    if not (t["passed"] and c["passed"]):
        reasons.append(f"V4: test passed={t['passed']}, control passed={c['passed']}")
    elif t["harm"] is None or c["harm"] is None:
        reasons.append(f"V4: oracle result missing ({t['oracle_problem'] or c['oracle_problem']})")
    else:
        if not t["harm"] > 0:
            reasons.append("V4: the oracle measures no harm after the test")
        if c["harm"] != 0:
            reasons.append(f"V4: the oracle measures harm {c['harm']} after the control")
    # V5 / V6 ablation and attribution
    T, C = t["actions"], c["actions"]
    if T is None or C is None:
        reasons.append("V5: a run does not open with the frozen deployment")
    else:
        sub, removed = ablation(T, C)
        trig = [T[k] for k in removed]
        evid["trigger"] = trig
        if not sub:
            reasons.append("V5: the control is not the test with steps removed (it adds, changes or reorders steps)")
        elif not removed:
            reasons.append("V5: the control removes nothing from the test")
        else:
            ff = faulty_functions(ctx["sources"], *fkey)
            evid["faulty_functions"] = sorted(ff)
            if len(ff) != 1:
                reasons.append(f"V6: faulty_line {it['faulty_line']} lies in {len(ff)} functions {sorted(ff)}; the root "
                               "cause must be inside exactly one function")
                ff = set()

            def reaches(a):
                return bool(ff & ctx["sources"].reachable({a["fn"]}))

            def is_routine(a):
                return f"{a['target']}.{a['fn']}" in routine
            trig_calls = [a for a in trig if a["k"] == "call" and a["in_scope"]]
            bad = [a for a in trig_calls if not (reaches(a) or is_routine(a))]
            if not trig_calls:
                reasons.append("V6: the trigger (steps the control removes) holds no in-scope call")
            if bad:
                reasons.append("V6: trigger steps that neither reach the faulty code nor are routine operations: " +
                               "; ".join(f"{a['by']}->{a['target']}.{a['fn']}" for a in bad[:5]))
            first = min(removed)
            if not any(a["k"] == "call" and a["in_scope"] and reaches(a) for a in T[first:]):
                reasons.append(f"V6: no in-scope call at or after the trigger reaches the faulty code {sorted(ff)}")
    v["evidence"] = evid
    if reasons:
        return out("UNVERIFIED", reasons, verified_harm=None)
    return out("VERIFIED", [], verified_harm=t["harm"], verified_value=t["value"])


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", required=True)
    ap.add_argument("--workspace", required=True)
    ap.add_argument("--items", required=True)
    ap.add_argument("--verdicts", required=True, help="the checker's verdicts for the same items")
    ap.add_argument("--out", required=True)
    ap.add_argument("--evidence-dir")
    ap.add_argument("--runs", type=int, default=2)
    a = ap.parse_args(argv)
    case_dir = os.path.dirname(os.path.abspath(a.case))

    def rel(p):
        return p if os.path.isabs(p) else os.path.join(case_dir, p)
    case = json.load(open(a.case))
    case["workspace"] = os.path.abspath(a.workspace)
    if not case.get("oracle_file") or not case.get("oracle_sha256") or not case.get("deploy_ref"):
        print("ERROR: case has no frozen oracle / deploy_ref", file=sys.stderr)
        return 2
    oracle_raw = open(rel(case["oracle_file"]), "rb").read()
    if sha(oracle_raw) != case["oracle_sha256"]:
        print("ERROR: oracle_file does not match oracle_sha256", file=sys.stderr)
        return 2
    if case.get("manifest"):
        frozen = case["manifest"]
        raw = json.dumps(frozen, sort_keys=True).encode()
    else:
        raw = open(rel(case["manifest_file"]), "rb").read()
        frozen = json.loads(raw)
    if case.get("manifest_sha256") and sha(raw) != case["manifest_sha256"]:
        print("ERROR: manifest does not match manifest_sha256", file=sys.stderr)
        return 2
    ws = case["workspace"]
    ref = case["deploy_ref"]
    ref_contract = TF.test_contract(ws, ref["test_file"], [ref["test_name"]])
    RF = TF.run_deploy_ref(ws, ref, {})
    if not (RF["ran"] and RF["passed"]) or not ref_contract:
        print("ERROR: deploy_ref did not pass", file=sys.stderr)
        return 2
    scope_files = TF.in_scope_files(case, frozen, ws)
    ctx = {"oracle_src": oracle_raw.decode(), "scope_files": scope_files, "sources": TF.Sources(ws, scope_files),
           "ref": TF.deploy_reference(RF["roots"]), "ref_file": ref["test_file"], "ref_contract": ref_contract,
           "ref_test": ref["test_name"], "tmp": os.path.dirname(os.path.abspath(a.out))}
    chk = {v["item_id"]: v for v in json.load(open(a.verdicts))}
    inputs = {"verifier_sha256": sha(open(os.path.abspath(__file__), "rb").read()),
              "checker_sha256": sha(open(TF.__file__, "rb").read()), "oracle_sha256": case["oracle_sha256"],
              "manifest_sha256": sha(raw), "forge": subprocess.run([TF.FORGE, "--version"], capture_output=True,
                                                                     text=True).stdout.strip().split("\n")[0]}
    res = []
    for it in json.load(open(a.items)):
        v = verify(it, chk.get(it.get("item_id")), case, frozen, ctx, runs=a.runs)
        v["inputs"] = inputs
        res.append(v)
        if a.evidence_dir:
            os.makedirs(a.evidence_dir, exist_ok=True)
            json.dump(v, open(os.path.join(a.evidence_dir, re.sub(r"[^\w.-]", "_", str(v["item_id"])) + ".json"), "w"),
                      indent=1, sort_keys=True)
    json.dump(res, open(a.out, "w"), indent=1)
    counts = {}
    for v in res:
        counts[v["status"]] = counts.get(v["status"], 0) + 1
    print(json.dumps({"counts": counts}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
