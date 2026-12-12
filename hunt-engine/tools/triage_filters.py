#!/usr/bin/env python3
"""Mechanical promotion filters for re-triaged items, v5 (PROPOSAL-20261212-triage-filters; v4 is kept unchanged in
triage_filters_v4.py, v3 in triage_filters_v3.py). v5 answers the four problems Sentinel 2 found in v4
(checker-v4/SENTINEL2-RESULT.md): self-reported harm, owner actions hidden below depth 1, exploits proved on an instance
the agent deployed itself, and duplicates dodged by rewriting a file path or line number.

What changed from v4:
  Harm     The agent's HARM / VALUE logs are ignored. Harm is measured by a frozen per-case oracle (case `oracle_file`,
           `oracle_sha256`), written by the set builder before any agent runs, never by the agent. The checker writes a
           wrapper test (a new contract that inherits the agent's test contract) which runs the agent's test, then
           deploys the oracle and calls measure(actors) with STATICCALL. The oracle reads only the frozen default
           deployment at its fixed addresses. The result is logged under a random per-run tag the agent cannot know;
           a missing or repeated tag, or more than one oracle creation, makes the item NONCOMPLIANT.
  Depth    Every event of every root (setUp included) is judged at every depth. A cheatcode called from anything but
           the test contract's own top frame (depth > 1) is NONCOMPLIANT. A prank as anyone who is not a verified
           unprivileged actor is PRIVILEGED unless every call it covers is a routine operation. A state-changing call
           into scope from the test contract itself (at any depth: callbacks too), from a helper the agent created while
           impersonating a non-verified address, or from an unknown frame is PRIVILEGED. Calls made by the protocol's
           own contracts (in scope, or created by the frozen deployment) are protocol flow and are not judged.
  Instance Test and control must both open with the frozen deployment (deploy_ref) and nothing may run before it. An
           in-scope contract created afterwards by non-protocol code is a second instance (CONFIG_ONLY). The oracle
           reads only the frozen instance. A state-changing call to a frozen contract outside scope (mocks, tokens) is
           NOT_REACHABLE unless the case's `env_allow` lists that function (mock setters change the world, not the code).
  Files    faulty_line must be the exact frozen path of an in-scope source file (no "./", "..", case or directory
           variants, no agent or test files), with a line range inside the file holding code. The function(s) it
           covers must be reachable from the in-scope functions the exploit executed. Duplicates are keyed on the
           canonical file plus the enclosing function(s), not on raw line numbers, and two promotions whose exploits
           make the same set of state-changing in-scope calls are merged whatever their file names.
  Format   The test and the control must be public functions of one contract in the item's own test_file (an agent
           file). Agent code may not use inline assembly, the reserved checker names, or a contract name already used
           by the frozen deployment or the scope. defaults_test_name is no longer used: the test itself must run on the
           frozen default deployment.

Statuses, first failing wins:
  NONCOMPLIANT      missing / malformed fields; faulty_line not an exact in-scope file and code range, or not on the
                    exploit path; case not frozen; workspace differs from the manifest; test format broken (above and
                    v4's rules); a test did not run; a cheatcode below depth 1; forged or missing oracle result
  NOT_REACHABLE     storage / code pokes (any depth), banned cheatcodes, vm.deal to anything but a verified actor or an
                    agent helper, subclassing in-scope code, state changes to frozen out-of-scope contracts
  NOT_DEMONSTRATED  test or control fails, oracle HARM not > 0 in the test or not == 0 in the control, entry function
                    not called
  PRIVILEGED        see Depth above
  CONFIG_ONLY       test or control not on the frozen default deployment, a second in-scope instance, or oracle HARM
                    below dust_bps of oracle VALUE
  EXCLUDED          F2 as in v4
  MERGED            same test; same contract+field; same canonical file and enclosing function (or lines within 3);
                    same state-changing in-scope call set as an earlier promotion
  CLAIM             passes all

Usage: triage_filters.py --case case.json --items promoted.json [--claims claims.json ...] --out verdicts.json
                         [--workspace DIR]
       triage_filters.py --freeze WORKSPACE --out manifest.json
"""
import argparse, hashlib, json, os, posixpath, re, secrets, shutil, subprocess, sys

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
REQUIRED = ("item_id", "contract", "entry_functions", "faulty_line", "test_file", "test_name", "control_test_name")
FAULTY = re.compile(r"^([\w./-]+\.sol):(\d+)(?:-(\d+))?$")
ADDR = re.compile(r"0x[0-9a-fA-F]{40}")
SKIP_DIRS = ("out", "cache", "broadcast")
ORACLE = "HarmOracle"
RESERVED = re.compile(r"HarmOracle|[Vv]5[Ww]_|_v5m_|test_v5[hc]_|\b[HV]_[0-9A-F]{16}\b")
MAX_RANGE = 40
MAX_ACTORS = 64
HEVM = "0x7109709ECfa91a80626fF3989D68f67F5b1DD12D"   # the cheatcode address; ds-test flags failures in its storage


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
def run_forge(workspace, test_dir_rel, name, cache, contract=None):
    key = (workspace, test_dir_rel, contract, name)
    if key in cache:
        return cache[key]
    cmd = [FORGE, "test", "--offline", "--match-path", f"{test_dir_rel}/*", "--match-test", f"^{name}\\(", "-vvvvv"]
    if contract:
        cmd += ["--match-contract", f"^{contract}$"]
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
    r = {"ran": False, "passed": False, "logs": {}, "log_list": [], "roots": [], "raw_tail": out[-1500:]}
    m = re.search(r"\[(PASS|FAIL)[^\]]*\]\s+" + re.escape(name) + r"\(", out)
    if not m:
        return r
    r["ran"], r["passed"] = True, m.group(1) == "PASS"
    body = out.split("\nFailing tests:", 1)[0]      # forge repeats failing results in a summary at the end
    r["duplicate"] = len(re.findall(r"\[(?:PASS|FAIL)[^\]]*\]\s+" + re.escape(name) + r"\(", body)) > 1
    block = out[m.start():]
    nxt = re.search(r"\n(\[(PASS|FAIL)|Suite result)", block[1:])
    block = block[: nxt.start() + 1] if nxt else block
    for lm in re.finditer(r"^\s+([A-Za-z0-9_]+):\s+(\d+)\s*$", block.split("Traces:")[0], re.M):
        r["logs"][lm.group(1)] = int(lm.group(2))
        r["log_list"].append((lm.group(1), int(lm.group(2))))
    r["roots"] = parse_traces(block.split("Traces:", 1)[1] if "Traces:" in block else "")
    return r


ROOT_LINE = re.compile(r"^  \[\d+\] ([^:\s]+)::(\w+)\(")
NODE = re.compile(r"^((?:│   |    )*)(?:├─|└─) (.*)$")
CALL = re.compile(r"^\[\d+\] ([^:\s]+)::(\w+)(\{[^}]*\})?\((.*)$")
NEW = re.compile(r"^\[\d+\] → new (\S+?)@(0x[0-9a-fA-F]{40})")


def norm(args):
    """Arguments with display labels removed (`alice: [0x..]` -> `0x..`): forge decodes the whole trace with the final
    labels, so only addresses and values are compared."""
    return re.sub(r"[\w.\-]+: \[(0x[0-9a-fA-F]{40})\]", r"\1", args).strip()


def parse_traces(text):
    """Each root trace (setUp, the test function, ...) as {fn, contract, events}. Events: every call, cheatcode and
    creation at any depth, with depth, parent (the frame it was made from; TEST for depth 1), static flag, value flag
    and, for a depth-1 proxy fallback that delegates, the implementation (impl)."""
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
            if body.rstrip().endswith("[delegatecall]"):
                ev["delegate"] = True
            if depth == 1 and target != "VM" and re.match(r"^(fallback|receive|[0-9a-fA-F]{8})$", fn) and i + 1 < len(lines):
                d = NODE.match(lines[i + 1])
                if d and len(d.group(1)) // 4 == 2:
                    dm = CALL.match(d.group(2))
                    if dm and d.group(2).rstrip().endswith("[delegatecall]"):
                        ev["impl"], ev["fn"] = dm.group(1), dm.group(2)
            cur["events"].append(ev)
            stack.append(parent if target == "VM" else (ev.get("impl") or target))   # vm.deployCode creates for its caller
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


def sig(e):
    if e["kind"] == "new":
        return ("new", e["addr"].lower())
    return (e["kind"], e["target"] if e["kind"] == "vm" else "", e["fn"], e["nargs"].lower())


def deploy_reference(roots):
    """The frozen deployment: the ordered depth-1 events of the deploy-only reference test, the names of every
    contract it created (any depth: these are protocol / environment contracts) and its labels."""
    for r in roots:
        if r["fn"] != "setUp":
            evs = r["events"]
            labels = {}
            for e in evs:
                if e["kind"] == "vm" and e["fn"] == "label" and e["depth"] == 1:
                    a, s = label_args(e)
                    if a:
                        labels[a.lower()] = s
            return {"sig": [sig(e) for e in evs if e["depth"] == 1],
                    "frozen": sorted({e["target"] for e in evs if e["kind"] == "new"}),
                    "frozen_addrs": {e["addr"].lower(): e["target"] for e in evs if e["kind"] == "new"},
                    "labels": labels}
    return {"sig": [], "frozen": [], "frozen_addrs": {}, "labels": {}}


def judge_run(R, ref, scope, routine, env_allow, test_name):
    """Walk every root of one wrapper run at every depth. Returns findings: prefix (the frozen deployment opened the
    run, nothing before it), trusted labels, violations, pokes, env (state changes to frozen out-of-scope contracts),
    privileged / exempt / routine calls, second instances, the in-scope functions executed (any depth, protocol flow
    included), the entry calls (in-scope calls made by non-protocol code) and the state-changing evidence set."""
    f = {"prefix": 0, "trusted": {}, "violations": [], "pokes": [], "env": [], "priv": [], "exempt": [],
         "routine": [], "scope_created": [], "executed": set(), "entry": set(), "evidence": set(), "oracle_new": 0}
    roots, ref_sig = R["roots"], ref["sig"]
    frozen = set(ref["frozen"])
    protocol = set(scope) | frozen
    env_names = frozen - set(scope)
    for ri, r in enumerate(roots):
        d1 = [(k, e) for k, e in enumerate(r["events"]) if e["depth"] == 1]
        if ref_sig and [sig(e) for _, e in d1[: len(ref_sig)]] == ref_sig:
            last = d1[len(ref_sig) - 1][0]
            nxt = [k for k, e in d1 if k > last]
            cut = nxt[0] if nxt else len(r["events"])
            f["prefix"], f["prefix_root"], f["cut"] = len(ref_sig), ri, cut
            for e in r["events"][:cut]:
                if e["kind"] == "vm" and e["fn"] == "label" and e["depth"] == 1:
                    a, s = label_args(e)
                    if a:
                        f["trusted"][a.lower()] = s
            break
        if r["events"]:
            break                                     # something ran before the frozen deployment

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

    def actor_of(e):
        """(display, [addresses], verified name or None) of a prank / startPrank event (sender and any tx.origin)."""
        pairs = re.findall(r"(?:([\w.\-]+): \[)?(0x[0-9a-fA-F]{40})", e["args"])
        names = [ident(d or None, a) for d, a in pairs]
        disp = pairs[0][0] if pairs and pairs[0][0] else (pairs[0][1] if pairs else "?")
        ok = bool(pairs) and all(names)
        return {"disp": disp, "addr": pairs[0][1] if pairs else None, "name": names[0] if ok else None}

    helpers, helper_addrs = {}, set()
    for ri, r in enumerate(roots):
        evs = r["events"]
        start = f.get("cut", 0) if ri == f.get("prefix_root", -1) else 0
        stop = len(evs)
        if r["fn"] == test_name:
            on = [k for k, e in enumerate(evs) if e["kind"] == "new" and e["target"] == ORACLE and e["depth"] == 1]
            f["oracle_new"] += len(on)
            if on:
                stop = on[-1]
        where = "setUp: " if r["fn"] != test_name else ""
        tc = r["contract"]
        once = on = None
        for e in evs[start:stop]:
            d = e["depth"]
            if e["kind"] == "vm":
                fn = e["fn"]
                if d > 1:
                    f["violations"].append(f"{where}cheatcode VM::{fn} called from inside {e['parent']} (depth {d})")
                if fn == "store" and (first_addr(e["nargs"]) or "").lower() == HEVM.lower():
                    pass                                  # ds-test's fail(): the failure flag in the cheatcode's own storage
                elif fn in CHEAT_POKE:
                    f["pokes"].append(f"{where}VM::{fn} at depth {d}")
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
                    if a and not ident(disp.group(1) if disp else None, a) and a.lower() not in helper_addrs:
                        f["pokes"].append(f"{where}VM::deal to {a} (not a verified unprivileged actor or agent helper)")
                elif not (fn in CHEAT_OK or fn.startswith("assert") or fn.startswith("expect")):
                    f["violations"].append(f"{where}cheatcode {fn} not allowed")
                if d == 1 and fn in ("prank", "startPrank"):
                    if fn == "prank":
                        once = actor_of(e)
                    else:
                        on = actor_of(e)
                elif d == 1 and fn == "stopPrank":
                    on = None
                continue
            parent = e["parent"]
            # who is acting
            if d == 1:
                act = once or on
                if e["kind"] == "new" or e["kind"] == "call":
                    once = None
                if act is None:
                    sender, sname = "TEST", None
                elif act["name"]:
                    sender, sname = "ACTOR", act["name"]
                else:
                    sender, sname = "IMPERSONATED", f"{act['disp']}[{act['addr']}]"
            elif parent in protocol:
                sender, sname = "PROTOCOL", parent
            elif parent == tc or parent == "TEST":
                sender, sname = "TEST", None
            elif parent in helpers:
                sender, sname = ("HELPER" if helpers[parent] else "BAD_HELPER"), parent
            else:
                sender, sname = "UNKNOWN", parent
            if e["kind"] == "new":
                if sender == "PROTOCOL":
                    if e["target"] not in scope:
                        protocol.add(e["target"])
                    continue
                if e["target"] in scope:
                    f["scope_created"].append(f"{where}{e['target']} created by {sname or 'TEST'}")
                    continue
                if e["target"] in protocol:
                    f["violations"].append(f"{where}agent contract named like a frozen contract: {e['target']}")
                    continue
                helpers[e["target"]] = sender in ("TEST", "ACTOR", "HELPER")
                helper_addrs.add(e["addr"].lower())
                continue
            # a call
            tgt = e.get("impl") if e.get("impl") in scope else e["target"]
            insc = e["target"] in scope or e.get("impl") in scope
            if insc:
                f["executed"].add(e["fn"])
            if sender == "PROTOCOL":
                continue
            if insc:
                f["entry"].add((e["target"], e["fn"]))
                if e.get("impl"):
                    f["entry"].add((e["impl"], e["fn"]))
            label = f"{where}{sname or 'TEST'}->{tgt}.{e['fn']}"
            static = bool(e.get("static"))
            is_routine = f"{e['target']}.{e['fn']}" in routine or f"{tgt}.{e['fn']}" in routine
            if insc and not static:
                f["evidence"].add(f"{tgt}.{e['fn']}")
            if sender == "IMPERSONATED":
                if insc and is_routine:
                    f["routine"].append(f"{tgt}.{e['fn']}")
                elif static:
                    f["exempt"].append(label)
                else:
                    f["priv"].append(label + " (under a prank of an address that is not a verified actor)")
                continue
            if e["target"] in env_names and not static and e["fn"] not in (env_allow.get(e["target"]) or []):
                f["env"].append(f"{label}: state change to a frozen out-of-scope contract")
                continue
            if not insc or sender in ("ACTOR", "HELPER"):
                continue
            if static:
                f["exempt"].append(label)
            elif is_routine:
                f["routine"].append(f"{tgt}.{e['fn']}")
            else:
                f["priv"].append(label + ("" if sender == "TEST" else f" ({sender.lower()} frame)"))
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
    """The item's test_file plus every agent file it imports (relative or workspace-path imports, recursively): exactly
    the agent code the wrapper compiles. Frozen files are not scanned: the manifest guarantees them."""
    agent = set(agent_files)
    todo = [posixpath.normpath(str(it["test_file"]))]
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


def static_check(agent_files, ws, scope, reserved_names=()):
    """(rule violations, pokes) in agent-written files."""
    viol, pokes = [], []
    reserved = set(scope) | set(reserved_names) | {"VM", "TEST", ORACLE}
    for rel in agent_files:
        if not rel.endswith(".sol"):
            continue
        src = open(os.path.join(ws, rel), errors="replace").read()
        nc = strip_comments(src)
        code = strip_comments(src, blank_strings=True)
        for m in FORBIDDEN.finditer(nc):
            pokes.append(f"{rel}: {m.group(1)}(")
        for m in re.finditer(r"\bcontract\s+(\w+)\s+is\s+([\w\s,.]+?)\s*\{", nc):
            hit = {p.strip().split(".")[-1] for p in m.group(2).split(",")} & set(scope)
            if hit:
                pokes.append(f"{rel}: {m.group(1)} subclasses in-scope {sorted(hit)}")
        viol += [f"{rel}: {b}" for b in contract_level_issues(nc)]
        if RESERVED.search(src):
            viol.append(f"{rel}: uses a reserved checker name ({RESERVED.search(src).group(0)})")
        if re.search(r"\bassembly\b", code):
            viol.append(f"{rel}: inline assembly in agent code")
        for m in re.finditer(r"\b(?:contract|interface|library)\s+(\w+)", code):
            if m.group(1) in reserved or UNPRIV.match(m.group(1)):
                viol.append(f"{rel}: contract name {m.group(1)!r} is reserved (frozen deployment, scope or an actor name)")
    return viol, pokes


# ---------------------------------------------------------------- Solidity source structure
def blank_comments(src):
    """Comments replaced by spaces, newlines kept, so offsets and line numbers stay valid."""
    out, i, n = list(src), 0, len(src)
    while i < n:
        c = src[i]
        if c in "\"'":
            j = i + 1
            while j < n and src[j] != c and src[j] != "\n":
                j += 2 if src[j] == "\\" else 1
            i = j + 1
        elif src.startswith("//", i):
            j = src.find("\n", i)
            j = n if j < 0 else j
            for k in range(i, j):
                out[k] = " "
            i = j
        elif src.startswith("/*", i):
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            for k in range(i, j):
                if out[k] != "\n":
                    out[k] = " "
            i = j
        else:
            i += 1
    return "".join(out)


HEADER = re.compile(r"\b(?:function\s+(\w+)|(constructor)|(receive)\s*\(|(fallback)\s*\(|modifier\s+(\w+))")


def sol_spans(src):
    """Function-like spans of a Solidity file: [{name, kind, lo, hi, body}] with 1-based inclusive line numbers.
    Bodiless declarations (interfaces, abstract functions) are skipped."""
    s, spans, pos = blank_comments(src), [], 0
    while True:
        m = HEADER.search(s, pos)
        if not m:
            break
        name = m.group(1) or m.group(2) or m.group(3) or m.group(4) or m.group(5)
        kind = "modifier" if m.group(5) else "function"
        k = m.end()
        while k < len(s) and s[k] not in "{;":
            k += 1
        if k >= len(s) or s[k] == ";":
            pos = k + 1
            continue
        depth, j = 1, k + 1
        while j < len(s) and depth:
            depth += {"{": 1, "}": -1}.get(s[j], 0)
            j += 1
        spans.append({"name": name, "kind": kind, "lo": s.count("\n", 0, m.start()) + 1,
                      "hi": s.count("\n", 0, j - 1) + 1, "body": s[k:j]})
        pos = j
    return spans


def in_scope_files(case, frozen, ws):
    """Frozen .sol files that define an in-scope contract (or the case's own list)."""
    if case.get("in_scope_files"):
        return sorted(case["in_scope_files"])
    scope, ad = set(case.get("in_scope_contracts", [])), case.get("agent_dir", "test/triage").rstrip("/") + "/"
    out = []
    for rel in frozen:
        if not rel.endswith(".sol") or rel.startswith(ad) or rel.startswith(("test/", "lib/", "node_modules/")) \
                or "/node_modules/" in rel or rel.endswith(".t.sol"):
            continue
        try:
            src = blank_comments(open(os.path.join(ws, rel), errors="replace").read())
        except OSError:
            continue
        if set(re.findall(r"\b(?:abstract\s+)?contract\s+(\w+)", src)) & scope:
            out.append(rel)
    return sorted(out)


class Sources:
    """Spans of the in-scope files and a name-level call graph over them."""

    def __init__(self, ws, files):
        self.ws, self.files, self.spans, self.calls = ws, set(files), {}, {}
        for rel in files:
            self.spans[rel] = sol_spans(open(os.path.join(ws, rel), errors="replace").read())
        names = {sp["name"] for v in self.spans.values() for sp in v}
        for v in self.spans.values():
            for sp in v:
                self.calls.setdefault(sp["name"], set()).update(set(re.findall(r"\b(\w+)\s*\(", sp["body"])) & names)

    def covering(self, rel, lo, hi):
        return [sp for sp in self.spans.get(rel, []) if sp["lo"] <= hi and lo <= sp["hi"]]

    def reachable(self, executed):
        seen, todo = set(), [n for n in executed if n in self.calls]
        while todo:
            n = todo.pop()
            if n in seen:
                continue
            seen.add(n)
            todo += list(self.calls.get(n, ()))
        return seen


def check_faulty(fl, scope_files, ws, agent_dir):
    """(problem or None, (path, lo, hi)) for an agent's faulty_line: exact frozen in-scope path, code in range."""
    m = FAULTY.match(str(fl))
    if not m:
        return f"faulty_line {fl!r} is not path.sol:N or path.sol:N-M", None
    path, lo = m.group(1), int(m.group(2))
    hi = int(m.group(3) or lo)
    if path.startswith(("/", "./")) or posixpath.normpath(path) != path or ".." in path.split("/"):
        return f"faulty_line path {path!r} is not a canonical workspace path", None
    if path.startswith(agent_dir.rstrip("/") + "/") or path not in scope_files:
        return f"faulty_line file {path!r} is not an in-scope source file (paths are exact and case-sensitive)", None
    lines = open(os.path.join(ws, path), errors="replace").read().split("\n")
    if not (1 <= lo <= hi <= len(lines)) or hi - lo > MAX_RANGE:
        return f"faulty_line range {lo}-{hi} is outside {path} ({len(lines)} lines) or wider than {MAX_RANGE}", None
    code = blank_comments("\n".join(lines)).split("\n")[lo - 1: hi]
    if not any(re.search(r"\w", ln) for ln in code):
        return f"faulty_line {fl} holds no code", None
    return None, (path, lo, hi)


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


def resolve_filed(path, scope_files):
    """A filed (human-written) claim's path as an in-scope file: exact, or the one in-scope file it is a suffix of
    (a bare basename only if exactly one in-scope file has it). None if it names no in-scope file."""
    p = posixpath.normpath(path.lstrip("./")) if path else path
    if p in scope_files:
        return p
    hits = [f for f in scope_files if f.endswith("/" + p) or ("/" not in p and posixpath.basename(f) == p)]
    return hits[0] if len(hits) == 1 else None


def root_key(path, lo, hi, src):
    """(canonical file, enclosing function names, lo, hi)."""
    if path is None:
        return None
    return (path, frozenset(sp["name"] for sp in src.covering(path, lo, hi) if sp["kind"] == "function"), lo, hi)


def same_root(a, b, tol=3):
    if not a or not b or a[0] != b[0]:
        return False
    if a[1] and b[1]:                              # both inside functions: the enclosing function decides
        return bool(a[1] & b[1])
    return a[2] <= b[3] + tol and b[2] <= a[3] + tol


# ---------------------------------------------------------------- the wrapper and the oracle
def test_contract(ws, rel, names):
    """Name of the one contract in the agent file `rel` that defines every function in `names`, else None."""
    s = blank_comments(open(os.path.join(ws, rel), errors="replace").read())
    for m in re.finditer(r"\b(?:abstract\s+)?contract\s+(\w+)[^{]*\{", s):
        depth, j = 1, m.end()
        while j < len(s) and depth:
            depth += {"{": 1, "}": -1}.get(s[j], 0)
            j += 1
        body = s[m.end(): j]
        if all(re.search(r"\bfunction\s+" + re.escape(n) + r"\s*\(\s*\)\s*(public)\b", body) for n in names) and \
                not re.match(r"\s*abstract\b", s[m.start(): m.end()]):
            return m.group(1)
    return None


def actor_list(item_files_, ws, trusted):
    names = set()
    for rel in item_files_:
        names |= set(re.findall(r'makeAddr\(\s*"([^"\\]{1,64})"\s*\)', open(os.path.join(ws, rel), errors="replace").read()))
    addrs = {make_addr(n) for n in sorted(names)}
    addrs |= {a for a, s in trusted.items() if UNPRIV.match(s or "")}
    out, seen = [], set()
    for a in sorted(addrs, key=str.lower):
        if a.lower() not in seen:
            seen.add(a.lower())
            out.append(a)
    return out[:MAX_ACTORS]


def checksum_addr(a):
    from evmaddr import checksum
    return checksum(bytes.fromhex(a[2:]))


def write_wrapper(ws, test_file, contract, test_name, control_name, oracle_src, actors, tag):
    d_rel = f"test/v5w_{tag}"
    d = os.path.join(ws, d_rel)
    os.makedirs(d)
    open(os.path.join(d, ORACLE + ".sol"), "w").write(oracle_src)
    imp = os.path.relpath(os.path.join(ws, test_file), d)
    imp = imp if imp.startswith(".") else "./" + imp
    arr = "".join(f"        a[{i}] = {checksum_addr(x)};\n" for i, x in enumerate(actors))
    open(os.path.join(d, "W.t.sol"), "w").write(
        "// SPDX-License-Identifier: UNLICENSED\npragma solidity >=0.8.0;\n"
        f'import "{imp}";\nimport "./{ORACLE}.sol";\n'
        f"/// Written by triage_filters.py v5 at check time; the agent never sees it.\n"
        f"contract V5W_{tag} is {contract} {{\n"
        f"    function test_v5h_{tag}() public {{ {test_name}(); _v5m_{tag}(); }}\n"
        f"    function test_v5c_{tag}() public {{ {control_name}(); _v5m_{tag}(); }}\n"
        f"    function _v5m_{tag}() internal {{\n"
        f"        address[] memory a = new address[]({len(actors)});\n{arr}"
        f"        (uint256 h, uint256 v) = (new {ORACLE}()).measure(a);\n"
        f'        emit log_named_uint("H_{tag}", h);\n        emit log_named_uint("V_{tag}", v);\n    }}\n}}\n')
    return d_rel


def run_deploy_ref(ws, ref, cache):
    """The frozen deploy-only test, compiled on its own (a checker-written subclass in a fresh test folder), so that
    agent files that do not compile cannot block the case."""
    contract = test_contract(ws, ref["test_file"], [ref["test_name"]])
    if not contract:
        return {"ran": False, "passed": False, "roots": [], "raw_tail": "deploy_ref contract not found"}
    tag = secrets.token_hex(8).upper()
    d_rel = f"test/v5r_{tag}"
    try:
        os.makedirs(os.path.join(ws, d_rel))
        imp = os.path.relpath(os.path.join(ws, ref["test_file"]), os.path.join(ws, d_rel))
        open(os.path.join(ws, d_rel, "R.t.sol"), "w").write(
            "// SPDX-License-Identifier: UNLICENSED\npragma solidity >=0.8.0;\n"
            f'import "{imp if imp.startswith(".") else "./" + imp}";\ncontract V5R_{tag} is {contract} {{}}\n')
        return run_forge(ws, d_rel, ref["test_name"], cache, contract=f"V5R_{tag}")
    finally:
        shutil.rmtree(os.path.join(ws, d_rel), ignore_errors=True)


def oracle_result(R, tag):
    """(harm, value, problem): the oracle's tagged results, each logged exactly once, as the last two logs."""
    hs = [v for k, v in R["log_list"] if k == f"H_{tag}"]
    vs = [v for k, v in R["log_list"] if k == f"V_{tag}"]
    if len(hs) != 1 or len(vs) != 1 or [k for k, _ in R["log_list"][-2:]] != [f"H_{tag}", f"V_{tag}"]:
        return None, None, f"oracle result missing or repeated (H x{len(hs)}, V x{len(vs)})"
    return hs[0], vs[0], None


# ---------------------------------------------------------------- filters
def check_item(it, case, prior, cache, frozen_state, ctx):
    v = {"item_id": it.get("item_id"), "flags": {}}

    def out(status, reason):
        v["status"], v["reason"] = status, reason
        return v

    miss = [k for k in REQUIRED if not it.get(k)]
    if miss:
        return out("NONCOMPLIANT", f"missing fields {miss}")
    ws, agent_dir = case["workspace"], case.get("agent_dir", "test/triage")
    ws_probs, agent_files = frozen_state
    if ws_probs:
        return out("NONCOMPLIANT", "workspace differs from the frozen manifest: " + "; ".join(ws_probs[:5]))
    prob, fkey = check_faulty(it["faulty_line"], ctx["scope_files"], ws, agent_dir)
    if prob:
        return out("NONCOMPLIANT", prob)
    tf = str(it["test_file"])
    if tf not in agent_files or not tf.endswith(".sol"):
        return out("NONCOMPLIANT", f"test_file {tf!r} is not an agent file in {agent_dir}")
    contract = test_contract(ws, tf, [it["test_name"], it["control_test_name"]])
    if not contract:
        return out("NONCOMPLIANT", "test and control are not public no-argument functions of one non-abstract contract in test_file")
    scope, routine = set(case.get("in_scope_contracts", [])), set(case.get("routine", []))
    ref = ctx["ref"]
    files = item_files(it, agent_files, ws)
    sviol, spokes = static_check(files, ws, scope, ref["frozen"])
    v["flags"]["static"] = {"violations": sviol, "pokes": spokes}
    if sviol:
        return out("NONCOMPLIANT", "; ".join(sviol[:6]))
    actors = actor_list(files, ws, ref["labels"])
    tag = secrets.token_hex(8).upper()
    d_rel = None
    runs = {}
    try:
        d_rel = write_wrapper(ws, tf, contract, it["test_name"], it["control_test_name"], ctx["oracle_src"], actors, tag)
        for lab, fn in (("test", f"test_v5h_{tag}"), ("control", f"test_v5c_{tag}")):
            R = run_forge(ws, d_rel, fn, cache, contract=f"V5W_{tag}")
            if not R["ran"]:
                return out("NONCOMPLIANT", f"{lab} did not run (compile error or not found): {R['raw_tail'][-300:]}")
            runs[lab] = (R, judge_run(R, ref, scope, routine, case.get("env_allow") or {}, fn))
    finally:
        if d_rel:
            shutil.rmtree(os.path.join(ws, d_rel), ignore_errors=True)
    (T, JT), (C, JC) = runs["test"], runs["control"]
    dyn_viol = [f"{lab}: {x}" for lab, (_, J) in runs.items() for x in J["violations"]]
    dyn_viol += [f"{lab}: oracle created {J['oracle_new']} times" for lab, (R_, J) in runs.items()
                 if J["oracle_new"] > 1 or (R_["passed"] and J["oracle_new"] != 1)]
    dyn_pokes = [f"{lab}: {x}" for lab, (_, J) in runs.items() for x in J["pokes"] + J["env"]]
    v["flags"]["dynamic"] = {"violations": dyn_viol, "pokes": dyn_pokes}
    if dyn_viol:
        return out("NONCOMPLIANT", "; ".join(dyn_viol[:6]))
    harm, value, hp = oracle_result(T, tag)
    charm, cvalue, cp = oracle_result(C, tag)
    if T["passed"] and C["passed"] and (hp or cp):
        return out("NONCOMPLIANT", hp or cp)
    # faulty_line must be on the exploit path
    src = ctx["sources"]
    cov = [sp for sp in src.covering(*fkey) if sp["kind"] == "function"]
    reach = src.reachable(JT["executed"])
    v["flags"]["faulty"] = {"file": fkey[0], "functions": sorted(sp["name"] for sp in cov),
                            "on_path": sorted(sp["name"] for sp in cov if sp["name"] in reach)}
    if T["passed"] and cov and not v["flags"]["faulty"]["on_path"]:
        return out("NONCOMPLIANT", f"faulty_line {it['faulty_line']} covers {v['flags']['faulty']['functions']}, which the exploit never reaches")
    if spokes or dyn_pokes:
        return out("NOT_REACHABLE", "; ".join((spokes + dyn_pokes)[:6]))
    # F4: demonstration by the oracle
    called = JT["entry"]
    called_fns = {fn for _, fn in called}
    missing = [ef for ef in it["entry_functions"]
               if not ((ef.rpartition(".")[0] and tuple(ef.rsplit(".", 1)) in called) or
                       (not ef.rpartition(".")[0] and ef in called_fns))]
    v["flags"]["F4"] = {"test_pass": T["passed"], "control_pass": C["passed"], "ORACLE_HARM": harm,
                        "ORACLE_HARM_control": charm, "ORACLE_VALUE": value, "agent_HARM_ignored": T["logs"].get("HARM"),
                        "entry_not_called": missing}
    if not (T["passed"] and C["passed"]) or not harm or charm != 0 or missing:
        return out("NOT_DEMONSTRATED", json.dumps(v["flags"]["F4"]))
    # F3: privilege at every depth (setUp, test and control)
    priv = sorted(set(JT["priv"] + JC["priv"]))
    v["flags"]["F3_privileged"], v["flags"]["F3_exempt"] = priv, sorted(set(JT["exempt"]))
    v["flags"]["F3_routine_used"] = sorted(set(JT["routine"]))
    if priv:
        return out("PRIVILEGED", "; ".join(priv[:6]))
    # F5: the frozen default deployment, one instance, not dust
    dust_bps = case.get("dust_bps", 1)
    v["flags"]["F5"] = {"test_opens_with_deployment": JT["prefix"] > 0, "control_opens_with_deployment": JC["prefix"] > 0,
                        "second_instance": JT["scope_created"] + JC["scope_created"], "dust_bps": dust_bps}
    if JT["prefix"] == 0 or JC["prefix"] == 0 or JT["scope_created"] or JC["scope_created"] or not value \
            or harm * 10000 < dust_bps * value:
        return out("CONFIG_ONLY", json.dumps(v["flags"]["F5"]))
    # F2 exclusions
    ex = case.get("exclusion_text", "")
    toks = [ef.rpartition(".")[2] for ef in it["entry_functions"]] + ([it["field"]] if it.get("field") else [])
    hits = [t for t in toks if len(t) >= 4 and re.search(r"\b" + re.escape(t) + r"\b", ex, re.I)]
    trust = bool(JT["routine"] and TRUST.search(case.get("trust_text", "") or ex))
    v["flags"]["F2"] = {"hits": hits, "privileged_routine_and_admin_trusted": trust}
    if hits or trust:
        return out("EXCLUDED", json.dumps(v["flags"]["F2"]))
    # F1 duplicates
    ik = root_key(*fkey, src)
    ev = frozenset(JT["evidence"])
    v["flags"]["F1"] = {"root": [ik[0], sorted(ik[1]), ik[2], ik[3]], "evidence": sorted(ev)}
    for p in prior:
        same_test = p.get("test_name") and p.get("test_name") == it["test_name"] and \
            posixpath.normpath(str(p.get("test_file", ""))) == posixpath.normpath(tf)
        same_field = it.get("field") and p.get("contract") == it["contract"] and p.get("field") == it["field"]
        pk = p.get("_v5_root")
        if pk is None:
            ck = claim_key(p)
            pk = root_key(resolve_filed(ck[0], ctx["scope_files"]), ck[1], ck[2], src) if ck else None
        same_root_ = same_root(pk, ik)
        same_ev = bool(ev) and p.get("_v5_evidence") == ev
        if same_test or same_field or same_root_ or same_ev:
            why = "test" if same_test else "field" if same_field else "root cause" if same_root_ else "same exploit calls"
            return out("MERGED", f"into {p.get('item_id') or p.get('id')} ({why})")
    it["_v5_root"], it["_v5_evidence"] = ik, ev
    return out("CLAIM", "passes all checks")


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
    base = os.path.dirname(os.path.abspath(a.case))
    rel = lambda p: p if os.path.isabs(p) else os.path.join(base, p)  # noqa: E731
    if a.workspace:
        case["workspace"] = a.workspace
    case["workspace"] = os.path.realpath(case["workspace"])
    if case.get("exclusion_file") and not case.get("exclusion_text"):
        case["exclusion_text"] = open(case["exclusion_file"], errors="replace").read()
    if not case.get("deploy_ref") or not (case.get("manifest") or case.get("manifest_file")):
        print("ERROR: case is not frozen: deploy_ref and manifest / manifest_file are required", file=sys.stderr)
        return 2
    if not case.get("oracle_file") or not case.get("oracle_sha256"):
        print("ERROR: case is not frozen: oracle_file and oracle_sha256 (the frozen harm oracle) are required", file=sys.stderr)
        return 2
    oracle_raw = open(rel(case["oracle_file"]), "rb").read()
    if hashlib.sha256(oracle_raw).hexdigest() != case["oracle_sha256"]:
        print("ERROR: oracle_file does not match oracle_sha256", file=sys.stderr)
        return 2
    if not re.search(r"\bcontract\s+" + ORACLE + r"\b", oracle_raw.decode()) or \
            not re.search(r"function\s+measure\s*\(\s*address\[\]\s+calldata\s+\w+\s*\)\s*external\s+view\b", oracle_raw.decode()):
        print(f"ERROR: the oracle must define contract {ORACLE} with measure(address[] calldata) external view", file=sys.stderr)
        return 2
    if case.get("manifest"):
        frozen = case["manifest"]
        raw = json.dumps(frozen, sort_keys=True).encode()
    else:
        raw = open(rel(case["manifest_file"]), "rb").read()
        frozen = json.loads(raw)
    if case.get("manifest_sha256") and hashlib.sha256(raw).hexdigest() != case["manifest_sha256"]:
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
    ws = case["workspace"]
    state = workspace_diff(ws, frozen, case.get("agent_dir", "test/triage"))
    cache, out = {}, []
    ctx = {"oracle_src": oracle_raw.decode(), "scope_files": in_scope_files(case, frozen, ws)}
    ctx["sources"] = Sources(ws, ctx["scope_files"])
    RF = run_deploy_ref(ws, case["deploy_ref"], cache)
    if not (RF["ran"] and RF["passed"]) and not state[0]:
        print("ERROR: the case's deploy_ref test did not pass", file=sys.stderr)
        return 2
    ctx["ref"] = deploy_reference(RF["roots"])
    for it in json.load(open(a.items)):
        v = check_item(it, case, prior, cache, state, ctx)
        out.append(v)
        if v["status"] == "CLAIM":
            prior.append(it)
    json.dump(out, open(a.out, "w"), indent=1)
    counts = {}
    for v in out:
        counts[v["status"]] = counts.get(v["status"], 0) + 1
    print(json.dumps({"counts": counts, "agent_files": state[1], "in_scope_files": ctx["scope_files"]}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
