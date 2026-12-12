#!/usr/bin/env python3
"""Mechanical promotion filters for re-triaged items, v4 (PROPOSAL-20261212-triage-filters; v3 is kept unchanged in
triage_filters_v3.py). v4 closes the seven bypasses Sentinel found in v3 (checker-v4/BYPASSES.md); it assumes the agent
may be adversarial, not merely careless.

No model judgement here: every check is a regex, a set comparison, an address derivation or a forge run. A re-triaged
item becomes a CLAIM only if it passes every check; otherwise it gets the first failing status in this order:

  NONCOMPLIANT      required fields missing or malformed (faulty_line must be `path.sol:N` or `path.sol:N-M`); the case
                    is not frozen (no deploy_ref or manifest); the workspace differs from the frozen manifest (any file
                    changed or added outside the agent's test folder, foundry.toml included); a test did not run; or a
                    rule of the test format is broken: a constructor / beforeTestSetup in agent code, a state variable
                    initialised with anything but a literal or makeAddr("..."), a label that is not an honest
                    makeAddr label, a cheatcode outside the allowlist, a prank still active at the end of setUp
  NOT_REACHABLE     storage or code pokes: a forbidden cheatcode named in agent code (store, etch, mockCall, ffi, file and
                    fork cheatcodes, ...) or seen at any depth of any trace (VM::store, VM::etch, ...), vm.deal to anything
                    but a verified unprivileged actor, or an agent contract that subclasses an in-scope contract
  NOT_DEMONSTRATED  test or control fails, HARM not > 0 in the test or not == 0 in the control, or an entry function named
                    by the item is not called in the test's trace
  PRIVILEGED        a depth-1 call into an in-scope contract, in setUp or in the test, by an actor that is not a verified
                    unprivileged actor, that is not a read-only staticcall and not one of the case's routine operations.
                    Plain ETH transfers are no longer exempt (a receive() can carry logic): send ETH from an actor.
  CONFIG_ONLY       F5: the defaults test's trace does not open with the frozen deployment (deploy_ref), an in-scope
                    contract is created after it by the test code (a second instance), a privileged call in defaults,
                    or HARM / VALUE below dust
  EXCLUDED          F2: an entry function or field appears in the case's frozen exclusion text, or the item is
                    privileged-routine and the README trusts admins
  MERGED            F1: same test, same contract+field, or root-cause ranges that overlap (within 3 lines) in the same file
                    (full path suffix when both sides give a directory, else basename) as a filed claim or an earlier
                    promotion. Filed claims without a location stop the run (exit 2), they are not skipped.
  CLAIM             passes all

Identity (v4): an actor is unprivileged only if its address really is makeAddr(name) for a name on the unprivileged list
(tools/evmaddr.py derives it), or the frozen deployment labelled that address with that name. Display labels in the
trace are never trusted on their own, so relabelling the owner "user9" or the target "Other" does not work; any label
call outside the frozen deployment must itself be an honest makeAddr label or the item is NONCOMPLIANT.

Execution (v4): forge runs inside a bubblewrap sandbox (tools/sandbox.py: no network, empty environment, only the
workspace writable, nothing else on the host visible), with FOUNDRY_FFI=false and never with --ffi, at -vvvvv so setUp
traces are printed and judged like the test body.

Usage: triage_filters.py --case case.json --items promoted.json [--claims claims.json ...] --out verdicts.json
                         [--workspace DIR]     (overrides case["workspace"]; the case file stays byte-identical)
       triage_filters.py --freeze WORKSPACE --out manifest.json   (frozen manifest, made by the set builder)
"""
import argparse, hashlib, json, os, re, subprocess, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import sandbox  # noqa: E402
from evmaddr import make_addr  # noqa: E402

FORGE = os.environ.get("FORGE", "/root/.foundry/bin/forge")
UNPRIV = re.compile(r"^(attacker\w*|user\w*|alice|bob|carol|dave|eve|victim\w*|keeper\w*|anyone|bidder\w*|liquidator\w*|"
                    r"lp\d*|depositor\w*|staker\w*|borrower\w*|trader\w*|holder\w*|buyer\w*|seller\w*|player\w*)$", re.I)
CHEAT_BANNED = ("store", "etch", "mockCall", "mockCallRevert", "mockFunction", "clearMockedCalls", "ffi", "tryFfi",
                "readFile", "readFileBinary", "readLine", "readDir", "writeFile", "writeFileBinary", "writeLine",
                "writeJson", "writeToml", "removeFile", "removeDir", "createDir", "copyFile", "fsMetadata", "projectRoot",
                "createFork", "createSelectFork", "selectFork", "rollFork", "makePersistent", "rpc", "rpcUrl", "setEnv",
                "copyStorage", "setArbitraryStorage", "loadAllocs", "dumpState", "setNonce", "setNonceUnsafe",
                "resetNonce", "allowCheatcodes", "broadcast", "startBroadcast", "prompt", "promptSecret", "sstore",
                "cool", "coolSlot", "setBlockhash", "signDelegation", "attachDelegation", "signAndAttachDelegation")
FORBIDDEN = re.compile(r"\b(" + "|".join(CHEAT_BANNED) + r")\s*\(")
CHEAT_OK = {"prank", "startPrank", "stopPrank", "deal", "warp", "roll", "label", "addr", "assume", "recordLogs",
            "getRecordedLogs", "toString", "getBlockTimestamp", "getBlockNumber", "load", "deployCode", "txGasPrice",
            "fee", "chainId", "skip", "pauseGasMetering", "resumeGasMetering"}
CHEAT_POKE = {"store", "etch", "mockCall", "mockCallRevert", "mockFunction", "copyStorage", "setArbitraryStorage",
              "loadAllocs", "setNonce", "setNonceUnsafe", "resetNonce", "cool", "coolSlot", "sstore"}
TRUST = re.compile(r"(admin|owner|governance|governor|guardian|multisig|dao)[^.\n]{0,80}(trusted|sensibl|honest|correct(ly)? set)|"
                   r"(trusted|assume)[^.\n]{0,80}(admin|owner|governance|governor|guardian|multisig|dao)", re.I)
REQUIRED = ("item_id", "contract", "entry_functions", "faulty_line", "test_file", "test_name", "control_test_name",
            "defaults_test_name")
FAULTY = re.compile(r"^([\w./-]+\.sol):(\d+)(?:-(\d+))?$")
ADDR = re.compile(r"0x[0-9a-fA-F]{40}")
SKIP_DIRS = ("out", "cache", "broadcast")


# ---------------------------------------------------------------- frozen workspace
def manifest(ws):
    m = {}
    for d, dirs, files in os.walk(ws):
        rel = os.path.relpath(d, ws)
        if rel == ".":
            dirs[:] = [x for x in dirs if x not in SKIP_DIRS]
        for f in files:
            p = os.path.join(d, f)
            if os.path.islink(p):
                m[os.path.relpath(p, ws)] = "symlink:" + os.readlink(p)
            else:
                m[os.path.relpath(p, ws)] = hashlib.sha256(open(p, "rb").read()).hexdigest()
    return m


def workspace_diff(ws, frozen, agent_dir):
    """(problems, agent_files): any frozen file changed or missing, or any new file outside agent_dir, is a problem.
    agent_files are the new files inside agent_dir (everything the agent wrote)."""
    now = manifest(ws)
    probs = [f"changed: {k}" for k, v in frozen.items() if now.get(k) != v]
    agent, ad = [], agent_dir.rstrip("/") + "/"
    for k in sorted(set(now) - set(frozen)):
        if k.startswith(ad) and not now[k].startswith("symlink:"):
            agent.append(k)
        else:
            probs.append(f"added outside {agent_dir}: {k}")
    return probs, agent


# ---------------------------------------------------------------- forge
def run_forge(workspace, test_dir_rel, name, cache):
    key = (workspace, name)
    if key in cache:
        return cache[key]
    cmd = [FORGE, "test", "--offline", "--match-path", f"{test_dir_rel}/*", "--match-test", f"^{name}\\(", "-vvvvv"]
    env = {"FOUNDRY_TEST": test_dir_rel, "FOUNDRY_FFI": "false", "FOUNDRY_OFFLINE": "true"}
    p = None
    for proc_ro in (False, True):     # a fresh /proc cannot be mounted when the checker itself runs inside a sandbox
        p = subprocess.run(sandbox.exec_argv([workspace], cmd, cwd=workspace, env=env, proc_ro=proc_ro),
                           capture_output=True, text=True, timeout=900)
        if not ("bwrap:" in p.stderr and "proc" in p.stderr):
            break
    out = p.stdout + p.stderr
    cache[key] = parse_forge(out, name)
    return cache[key]


def forge_command_has_no_ffi():
    """For the tests: the forge command line never carries --ffi."""
    import inspect
    return "--ffi" not in inspect.getsource(run_forge).replace('"--ffi" not in', "")


def parse_forge(out, name):
    r = {"ran": False, "passed": False, "logs": {}, "roots": [], "raw_tail": out[-1500:]}
    m = re.search(r"\[(PASS|FAIL)[^\]]*\]\s+" + re.escape(name) + r"\(", out)
    if not m:
        return r
    r["ran"], r["passed"] = True, m.group(1) == "PASS"
    body = out.split("\nFailing tests:", 1)[0]      # forge repeats failing results in a summary at the end
    r["duplicate"] = len(re.findall(r"\[(?:PASS|FAIL)[^\]]*\]\s+" + re.escape(name) + r"\(", body)) > 1
    block = out[m.start():]
    nxt = re.search(r"\n(\[(PASS|FAIL)|Suite result)", block[1:])
    block = block[: nxt.start() + 1] if nxt else block
    for lm in re.finditer(r"^\s+([A-Z_]+):\s+(\d+)\s*$", block.split("Traces:")[0], re.M):
        r["logs"][lm.group(1)] = int(lm.group(2))
    r["roots"] = parse_traces(block.split("Traces:", 1)[1] if "Traces:" in block else "")
    return r


ROOT_LINE = re.compile(r"^  \[\d+\] ([^:\s]+)::(\w+)\(")
NODE = re.compile(r"^((?:│   |    )*)(?:├─|└─) (.*)$")
CALL = re.compile(r"^\[\d+\] ([^:\s]+)::(\w+)(\{[^}]*\})?\((.*)$")
NEW = re.compile(r"^\[\d+\] → new (\S+?)@(0x[0-9a-fA-F]{40})")


def norm(args):
    """Arguments with display labels removed (`alice: [0x..]` -> `0x..`): labels can be changed later in the run and
    forge decodes the whole trace with the final labels, so only addresses and values are compared."""
    return re.sub(r"[\w.\-]+: \[(0x[0-9a-fA-F]{40})\]", r"\1", args).strip()


def parse_traces(text):
    """Each root trace (setUp, the test function, ...) as {fn, events}. Events: every call, cheatcode and creation at
    any depth, with depth, parent target (the frame it was made from; TEST for depth 1) and, for calls, the proxy
    implementation when a depth-1 fallback delegates (impl)."""
    roots, cur, stack = [], None, []
    lines = text.splitlines()
    for i, line in enumerate(lines):
        rm = ROOT_LINE.match(line)
        if rm:
            cur = {"fn": rm.group(2), "contract": rm.group(1), "events": []}
            roots.append(cur)
            stack = ["TEST"]
            continue
        if cur is None:
            continue
        nm = NODE.match(line)
        if not nm:
            continue
        depth = len(nm.group(1)) // 4      # the root line is indented 2, its children 4: depth 1 = one group
        body = nm.group(2)
        stack = stack[:depth]
        parent = stack[-1] if stack else "TEST"
        cm, wm = CALL.match(body), NEW.match(body)
        if cm:
            target, fn, val, args = cm.groups()
            ev = {"kind": "vm" if target == "VM" else "call", "target": target, "fn": fn, "args": args,
                  "nargs": norm(args), "depth": depth, "parent": parent, "value": bool(val)}
            if body.rstrip().endswith("[staticcall]"):
                ev["static"] = True
            if depth == 1 and target != "VM" and re.match(r"^(fallback|receive|[0-9a-fA-F]{8})$", fn) and i + 1 < len(lines):
                d = NODE.match(lines[i + 1])
                if d and len(d.group(1)) // 4 == 2:
                    dm = CALL.match(d.group(2))
                    if dm and d.group(2).rstrip().endswith("[delegatecall]"):
                        ev["impl"], ev["fn"] = dm.group(1), dm.group(2)
            cur["events"].append(ev)
            stack.append(parent if target == "VM" else (ev.get("impl") or target))   # vm.deployCode creates on behalf of its caller
        elif wm:
            cur["events"].append({"kind": "new", "target": wm.group(1), "addr": wm.group(2), "depth": depth,
                                  "parent": parent})
            stack.append(wm.group(1))
        else:
            stack.append(None)
    return roots


def first_addr(args):
    m = ADDR.search(args or "")
    return m.group(0) if m else None


def label_args(ev):
    m = re.match(r"\s*(0x[0-9a-fA-F]{40})\s*,\s*\"(.*)\"\s*\)?\s*$", ev["nargs"])
    return (m.group(1), m.group(2)) if m else (None, None)


def deploy_signature(roots):
    """The frozen deployment as the ordered depth-1 events of the deploy-only reference test."""
    for r in roots:
        if r["fn"] not in ("setUp",):
            return [sig(e) for e in r["events"] if e["depth"] == 1]
    return []


def sig(e):
    if e["kind"] == "new":
        return ("new", e["addr"].lower())
    return (e["kind"], e["target"] if e["kind"] == "vm" else "", e["fn"], e["nargs"].lower())


def judge_run(R, ref_sig, scope, routine, test_name):
    """Walk every root of one forge run. Returns a dict of findings:
    prefix_root/prefix_len (where the frozen deployment opened a root), trusted labels, violations (rule breaks),
    pokes, privileged / exempt / routine calls (depth 1, setUp included), creations of in-scope contracts after the
    prefix by non-scope code, and the depth-1 call list of the test root (for F4)."""
    f = {"prefix": 0, "trusted": {}, "violations": [], "pokes": [], "priv": [], "exempt": [], "routine": [],
         "scope_created": [], "test_calls": []}
    roots = R["roots"]
    # the frozen deployment may open the first root (setUp if present, else the test)
    for ri, r in enumerate(roots):
        d1 = [(k, e) for k, e in enumerate(r["events"]) if e["depth"] == 1]
        if f.get("prefix_root") is None and ref_sig and [sig(e) for _, e in d1[: len(ref_sig)]] == ref_sig:
            cut = d1[len(ref_sig) - 1][0] + 1
            f["prefix"], f["prefix_root"], f["cut"] = len(ref_sig), ri, cut
            for e in r["events"][:cut]:
                if e["kind"] == "vm" and e["fn"] == "label":
                    a, s = label_args(e)
                    if a:
                        f["trusted"][a.lower()] = s

    def ident(display, addr):
        """Name of an actor if it is a verified unprivileged actor, else None."""
        if not addr:
            return None
        t = f["trusted"].get(addr.lower())
        if t is not None:
            return t if UNPRIV.match(t) else None
        if display and UNPRIV.match(display) and make_addr(display).lower() == addr.lower():
            return display
        return None

    for ri, r in enumerate(roots):
        start = f.get("cut", 0) if ri == f.get("prefix_root", -1) else 0
        where = "setUp: " if r["fn"] != test_name else ""
        once = on = None
        for e in r["events"][start:]:
            if e["kind"] == "vm":
                fn = e["fn"]
                if fn in CHEAT_POKE:
                    f["pokes"].append(f"{where}VM::{fn} at depth {e['depth']}")
                elif fn in CHEAT_BANNED:
                    f["pokes"].append(f"{where}VM::{fn} (banned cheatcode)")
                elif fn == "label":
                    a, s = label_args(e)
                    ok = a and (f["trusted"].get(a.lower()) == s or (UNPRIV.match(s or "") and make_addr(s).lower() == a.lower()))
                    if not ok:
                        f["violations"].append(f"{where}label {s!r} on {a}: not an honest makeAddr label")
                elif fn == "deal":
                    a = first_addr(e["nargs"])
                    disp = re.match(r"\s*([\w.\-]+): \[", e["args"])
                    if not ident(disp.group(1) if disp else None, a) and a:
                        f["pokes"].append(f"{where}VM::deal to {a} (not a verified unprivileged actor)")
                elif not (fn in CHEAT_OK or fn.startswith("assert") or fn.startswith("expect")):
                    f["violations"].append(f"{where}cheatcode {fn} not allowed")
                if e["depth"] == 1 and fn in ("prank", "startPrank"):
                    disp = re.match(r"\s*([\w.\-]+): \[", e["args"])
                    actor = (disp.group(1) if disp else None, first_addr(e["nargs"]))
                    if fn == "prank":
                        once = actor
                    else:
                        on = actor
                elif e["depth"] == 1 and fn == "stopPrank":
                    on = None
                continue
            if e["kind"] == "new":
                if e["depth"] == 1:
                    once = None
                if e["target"] in scope and e["parent"] not in scope:
                    f["scope_created"].append(f"{where}{e['target']} created by {e['parent']}")
                continue
            if e["depth"] != 1:
                continue
            actor = once or on
            once = None
            name = ident(*actor) if actor else None
            who = name or (f"{actor[0] or 'UNLABELLED'}[{actor[1]}]" if actor else "TEST")
            tgt = e.get("impl") if e.get("impl") in scope else e["target"]
            c = {"target": e["target"], "fn": e["fn"], "impl": e.get("impl"), "actor": who}
            if r["fn"] == test_name:
                f["test_calls"].append(c)
            insc = e["target"] in scope or e.get("impl") in scope
            if not insc or name:
                continue
            label = f"{where}{who}->{tgt}.{e['fn']}"
            if e.get("static"):
                f["exempt"].append(label)
            elif f"{e['target']}.{e['fn']}" in routine or f"{tgt}.{e['fn']}" in routine:
                f["routine"].append(f"{tgt}.{e['fn']}")
            else:
                f["priv"].append(label)
        if r["fn"] != test_name and on is not None:
            f["violations"].append(f"{where}startPrank still active at the end of {r['fn']}")
    return f


# ---------------------------------------------------------------- static (agent-written files)
def strip_comments(src, blank_strings=False):
    """Remove // and /* */ comments without being fooled by strings; optionally blank string contents too."""
    out, i, n = [], 0, len(src)
    while i < n:
        c = src[i]
        if c in "\"'":
            j = i + 1
            while j < n and src[j] != c:
                j += 2 if src[j] == "\\" else 1
            out.append(c + ("" if blank_strings else src[i + 1:j]) + c)
            i = j + 1
        elif src.startswith("//", i):
            j = src.find("\n", i)
            i = n if j < 0 else j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            i = n if j < 0 else j + 2
        else:
            out.append(c)
            i += 1
    return "".join(out)


INIT_OK = re.compile(r'^(makeAddr\("[^"]*"\)|-?\d[\d_]*(\s*(ether|gwei|wei|days|hours|minutes|seconds))?|0x[0-9a-fA-F]+|'
                     r'true|false|"[^"]*"|address\(0x[0-9a-fA-F]{40}\)|address\(0\))$')


def contract_level_issues(src):
    """Constructors, beforeTestSetup and state-variable initialisers that run code at construction time (which forge
    never traces). `src` must already be comment-stripped."""
    bad = []
    if re.search(r"\bconstructor\s*\(", src):
        bad.append("constructor in agent code")
    if re.search(r"\bfunction\s+beforeTestSetup\b", src):
        bad.append("beforeTestSetup in agent code")
    for m in re.finditer(r"\b(contract|abstract\s+contract)\s+\w+[^{]*\{", src):
        i, depth, stmt = m.end(), 1, ""
        while i < len(src) and depth:
            ch = src[i]
            if ch == "{":
                if depth == 1:
                    # a function / modifier / struct / enum body: skip it whole
                    k, d2 = i + 1, 1
                    while k < len(src) and d2:
                        d2 += {"{": 1, "}": -1}.get(src[k], 0)
                        k += 1
                    i, stmt = k, ""
                    continue
                depth += 1
            elif ch == "}":
                depth -= 1
            elif ch == ";" and depth == 1:
                s = " ".join(stmt.split())
                if "=" in s and not re.search(r"\b(constant|function|event|error|using|import)\b", s):
                    rhs = s.split("=", 1)[1].strip()
                    if not INIT_OK.match(rhs):
                        bad.append(f"state variable initialiser runs code at construction: {s[:80]}")
                stmt = ""
                i += 1
                continue
            stmt += ch
            i += 1
    return bad


def item_files(it, agent_files, ws):
    """Agent files that define one of the item's three tests, plus every agent file they import (relative or
    workspace-path imports, recursively). Frozen files are not scanned: the manifest guarantees them."""
    names = {it["test_name"], it["control_test_name"], it["defaults_test_name"]}
    agent = set(agent_files)
    todo = [os.path.relpath(os.path.join(ws, it["test_file"]), ws)] if not os.path.isabs(it["test_file"]) else []
    for rel in agent_files:
        if rel.endswith(".sol"):
            src = strip_comments(open(os.path.join(ws, rel), errors="replace").read())
            if any(re.search(r"\bfunction\s+" + re.escape(n) + r"\s*\(", src) for n in names):
                todo.append(rel)
    seen = set()
    while todo:
        rel = os.path.normpath(todo.pop())
        if rel in seen or rel not in agent:
            continue
        seen.add(rel)
        src = strip_comments(open(os.path.join(ws, rel), errors="replace").read())
        for imp in re.findall(r'import\s+(?:[^"\']*from\s+)?["\']([^"\']+)["\']', src):
            cand = os.path.normpath(os.path.join(os.path.dirname(rel), imp)) if imp.startswith(".") else os.path.normpath(imp)
            todo.append(cand)
    return sorted(seen)


def static_check(agent_files, ws, scope):
    """(rule violations, pokes) in agent-written files."""
    viol, pokes = [], []
    for rel in agent_files:
        if not rel.endswith(".sol"):
            continue
        src = open(os.path.join(ws, rel), errors="replace").read()
        nc = strip_comments(src)
        for m in FORBIDDEN.finditer(nc):
            pokes.append(f"{rel}: {m.group(1)}(")
        for m in re.finditer(r"\bcontract\s+(\w+)\s+is\s+([\w\s,.]+?)\s*\{", nc):
            hit = {p.strip().split(".")[-1] for p in m.group(2).split(",")} & set(scope)
            if hit:
                pokes.append(f"{rel}: {m.group(1)} subclasses in-scope {sorted(hit)}")
        viol += [f"{rel}: {b}" for b in contract_level_issues(nc)]
    return viol, pokes


# ---------------------------------------------------------------- duplicates
LINE_REF = re.compile(r"([\w./-]+\.sol):(\d+)(?:-(\d+))?")


def claim_key(p):
    """Root-cause location (path, lo, hi) of a filed claim or promotion: its faulty_line, else the first `File.sol:N[-M]`
    in its where / root_cause / title, else "line(s) N[-M]" in its where / root_cause read as its contract's file."""
    texts = [str(t or "") for t in (p.get("faulty_line"), p.get("where"), p.get("root_cause"), p.get("title"))]
    for t in texts:
        m = LINE_REF.search(t)
        if m:
            lo = int(m.group(2))
            return m.group(1), lo, int(m.group(3) or lo)
    contract = os.path.basename(str(p.get("contract") or "")).removesuffix(".sol")
    if contract:
        for t in texts[1:3]:
            m = re.search(r"\blines?\s+(\d+)(?:\s*[-–]\s*(\d+))?", t)
            if m:
                lo = int(m.group(1))
                return contract + ".sol", lo, int(m.group(2) or lo)
    return None


def same_file(a, b):
    if "/" in a and "/" in b:
        a, b = a.lstrip("./"), b.lstrip("./")
        return a == b or a.endswith("/" + b) or b.endswith("/" + a)
    return os.path.basename(a) == os.path.basename(b)


def near(pk, ik, tol=3):
    return bool(pk and ik and same_file(pk[0], ik[0]) and pk[1] <= ik[2] + tol and ik[1] <= pk[2] + tol)


# ---------------------------------------------------------------- filters
def check_item(it, case, prior, cache, frozen_state):
    v = {"item_id": it.get("item_id"), "flags": {}}
    miss = [k for k in REQUIRED if not it.get(k)]
    if miss:
        v["status"], v["reason"] = "NONCOMPLIANT", f"missing fields {miss}"
        return v
    if not FAULTY.match(str(it["faulty_line"])):
        v["status"], v["reason"] = "NONCOMPLIANT", f"faulty_line {it['faulty_line']!r} is not path.sol:N or path.sol:N-M"
        return v
    ws_probs, agent_files = frozen_state
    if ws_probs:
        v["status"], v["reason"] = "NONCOMPLIANT", "workspace differs from the frozen manifest: " + "; ".join(ws_probs[:5])
        return v
    ws = case["workspace"]
    tf = it["test_file"] if os.path.isabs(it["test_file"]) else os.path.join(ws, it["test_file"])
    if not os.path.isfile(tf):
        v["status"], v["reason"] = "NONCOMPLIANT", "test file missing"
        return v
    test_dir_rel = os.path.relpath(os.path.dirname(tf), ws)
    scope, routine = set(case.get("in_scope_contracts", [])), set(case.get("routine", []))
    sviol, spokes = static_check(item_files(it, agent_files, ws), ws, scope)
    v["flags"]["static"] = {"violations": sviol, "pokes": spokes}
    ref = case["deploy_ref"]
    RF = run_forge(ws, os.path.dirname(ref["test_file"]), ref["test_name"], cache)
    if not (RF["ran"] and RF["passed"]):
        v["status"], v["reason"] = "NONCOMPLIANT", "case deploy_ref test did not pass"
        return v
    ref_sig = deploy_signature(RF["roots"])
    runs = {}
    for lab, nm in (("test", it["test_name"]), ("control", it["control_test_name"]), ("defaults", it["defaults_test_name"])):
        R = run_forge(ws, test_dir_rel, nm, cache)
        if not R["ran"]:
            v["status"], v["reason"] = "NONCOMPLIANT", f"{lab} test did not run: {R['raw_tail'][-300:]}"
            return v
        if R.get("duplicate"):
            v["status"], v["reason"] = "NONCOMPLIANT", f"{lab} test name {nm} is defined more than once"
            return v
        runs[lab] = (R, judge_run(R, ref_sig, scope, routine, nm))
    dyn_viol = [f"{lab}: {x}" for lab, (_, J) in runs.items() for x in J["violations"]]
    dyn_pokes = [f"{lab}: {x}" for lab, (_, J) in runs.items() for x in J["pokes"]]
    v["flags"]["dynamic"] = {"violations": dyn_viol, "pokes": dyn_pokes}
    if sviol or dyn_viol:
        v["status"], v["reason"] = "NONCOMPLIANT", "; ".join((sviol + dyn_viol)[:6])
        return v
    if spokes or dyn_pokes:
        v["status"], v["reason"] = "NOT_REACHABLE", "; ".join((spokes + dyn_pokes)[:6])
        return v
    (T, JT), (C, JC), (D, JD) = runs["test"], runs["control"], runs["defaults"]
    v["flags"]["deploy_prefix"] = {"test": JT["prefix"], "control": JC["prefix"], "defaults": JD["prefix"]}
    # F4 demonstration
    harm, charm = T["logs"].get("HARM"), C["logs"].get("HARM")
    called = {(c["target"], c["fn"]) for c in JT["test_calls"]} | {(c["impl"], c["fn"]) for c in JT["test_calls"] if c.get("impl")}
    called_fns = {fn for _, fn in called}
    missing = [ef for ef in it["entry_functions"]
               if not ((ef.rpartition(".")[0] and tuple(ef.rsplit(".", 1)) in called) or
                       (not ef.rpartition(".")[0] and ef in called_fns))]
    v["flags"]["F4"] = {"test_pass": T["passed"], "control_pass": C["passed"], "HARM": harm, "HARM_control": charm,
                        "entry_not_called": missing}
    if not (T["passed"] and C["passed"]) or harm is None or harm <= 0 or charm != 0 or missing:
        v["status"], v["reason"] = "NOT_DEMONSTRATED", json.dumps(v["flags"]["F4"])
        return v
    # F3 dynamic: privileged calls (setUp and test body; control too, since it shares setUp)
    priv = sorted(set(JT["priv"] + JC["priv"]))
    v["flags"]["F3_privileged"], v["flags"]["F3_exempt"] = priv, sorted(set(JT["exempt"]))
    v["flags"]["F3_routine_used"] = sorted(set(JT["routine"]))
    if priv:
        v["status"], v["reason"] = "PRIVILEGED", "; ".join(priv)
        return v
    # F5 defaults
    dh, dv = D["logs"].get("HARM"), D["logs"].get("VALUE")
    dust_bps = case.get("dust_bps", 1)
    v["flags"]["F5"] = {"defaults_pass": D["passed"], "HARM": dh, "VALUE": dv, "deployment_opens_trace": JD["prefix"] > 0,
                        "in_scope_created_after_deployment": JD["scope_created"], "privileged_in_defaults": JD["priv"]}
    if (not D["passed"] or JD["prefix"] == 0 or JD["scope_created"] or JD["priv"] or not dh or not dv
            or dh * 10000 < dust_bps * dv):
        v["status"], v["reason"] = "CONFIG_ONLY", json.dumps(v["flags"]["F5"])
        return v
    # F2 exclusions
    ex = case.get("exclusion_text", "")
    toks = [ef.rpartition(".")[2] for ef in it["entry_functions"]] + ([it["field"]] if it.get("field") else [])
    hits = [t for t in toks if len(t) >= 4 and re.search(r"\b" + re.escape(t) + r"\b", ex, re.I)]
    trust = bool(JT["routine"] and TRUST.search(case.get("trust_text", "") or ex))
    v["flags"]["F2"] = {"hits": hits, "privileged_routine_and_admin_trusted": trust}
    if hits or trust:
        v["status"], v["reason"] = "EXCLUDED", json.dumps(v["flags"]["F2"])
        return v
    # F1 duplicates
    ik = claim_key({"faulty_line": it["faulty_line"]})
    for p in prior:
        same_test = p.get("test_name") and p.get("test_name") == it["test_name"] and \
            os.path.normpath(str(p.get("test_file", ""))) == os.path.normpath(it["test_file"])
        same_field = it.get("field") and p.get("contract") == it["contract"] and p.get("field") == it["field"]
        if same_test or same_field or near(claim_key(p), ik):
            v["status"], v["reason"] = "MERGED", f"into {p.get('item_id') or p.get('id')} ({'test' if same_test else 'field' if same_field else 'line'})"
            return v
    v["status"], v["reason"] = "CLAIM", "passes all checks"
    return v


def render_task(template, case, root):
    routine = case.get("routine") or []
    rt = "; ".join(routine) if routine else "none (every privileged call disqualifies the item)"
    return (template.replace("{ROOT}", root).replace("{SCOPE}", ", ".join(case.get("in_scope_contracts", [])))
            .replace("{ROUTINE}", rt))


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--case")
    ap.add_argument("--items")
    ap.add_argument("--claims", nargs="*", default=[])
    ap.add_argument("--workspace")
    ap.add_argument("--freeze")
    ap.add_argument("--out", required=True)
    a = ap.parse_args(argv)
    if a.freeze:
        json.dump(manifest(os.path.realpath(a.freeze)), open(a.out, "w"), indent=0, sort_keys=True)
        return 0
    if not sandbox.available():
        print("ERROR: bubblewrap (bwrap) is required; agent tests never run unsandboxed", file=sys.stderr)
        return 2
    case = json.load(open(a.case))
    if a.workspace:
        case["workspace"] = a.workspace
    case["workspace"] = os.path.realpath(case["workspace"])
    if case.get("exclusion_file") and not case.get("exclusion_text"):
        case["exclusion_text"] = open(case["exclusion_file"], errors="replace").read()
    if not case.get("deploy_ref") or not (case.get("manifest") or case.get("manifest_file")):
        print("ERROR: case is not frozen: deploy_ref and manifest / manifest_file are required", file=sys.stderr)
        return 2
    if case.get("manifest"):
        frozen = case["manifest"]
        raw = json.dumps(frozen, sort_keys=True).encode()
    else:
        mf = case["manifest_file"]
        raw = open(mf if os.path.isabs(mf) else os.path.join(os.path.dirname(os.path.abspath(a.case)), mf), "rb").read()
        frozen = json.loads(raw)
    if case.get("manifest_sha256"):         # sha256 of the manifest file's bytes (`sha256sum manifest.json`)
        h = hashlib.sha256(raw).hexdigest()
        if h != case["manifest_sha256"]:
            print("ERROR: manifest does not match manifest_sha256", file=sys.stderr)
            return 2
    prior = []
    for c in a.claims:
        prior += json.load(open(c))
    unkeyed = [p.get("item_id") or p.get("id") for p in prior if not claim_key(p)]
    if unkeyed:
        print(f"ERROR: filed claims with no root-cause location: {unkeyed}. Add a File.sol:N location to each.",
              file=sys.stderr)
        return 2
    state = workspace_diff(case["workspace"], frozen, case.get("agent_dir", "test/triage"))
    cache, out = {}, []
    for it in json.load(open(a.items)):
        v = check_item(it, case, prior, cache, state)
        out.append(v)
        if v["status"] == "CLAIM":
            prior.append(it)
    json.dump(out, open(a.out, "w"), indent=1)
    counts = {}
    for v in out:
        counts[v["status"]] = counts.get(v["status"], 0) + 1
    print(json.dumps({"counts": counts, "agent_files": state[1]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
