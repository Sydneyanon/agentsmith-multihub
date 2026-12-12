#!/usr/bin/env python3
"""Independent harm verifier hv2 (stage 3 of the claim pipeline; TSK 12 Dec 2026, "the last major redesign").

hv1 (tools/harm_verifier.py, kept unchanged) failed its independent review: the discovery agent wrote the control and
controlled the evidence, and hidden channels (exact value, revert outcome, gas, helper storage, code hash) let it
fabricate harm. hv2 takes that control away:

  1. Verifier-written control. The agent marks trigger lines in its test function with `// @trigger`. The verifier
     copies the test body itself and builds two functions in its own wrapper: the test (the body, with the verifier's
     segment markers around each trigger line) and the control (the same body with the marked lines deleted). Top-level
     assertion statements (assert*(...), vm.assume) are removed from both. The agent's own control is never run here.
     Markings are rejected unless every marked line is one complete top-level statement (or `vm.prank(X);` followed by
     one call) that calls a protocol contract, a library helper or an agent internal function that writes no state,
     uses no forbidden cheat and leaves no prank open.
  2. Restricted evidence format. Agent files may define only the test contract and its own ancestors; they may create
     only the frozen library helpers (tools/hvlib/HVLib.sol, sha-pinned, installed by the verifier); they may not use
     try/catch, explicit gas, gasleft, code / code-hash reads, assembly, delegatecall, selfdestruct, msg.sig/msg.data,
     block randomness, receive/fallback, modifiers, override/virtual, libraries, external functions other than test*,
     reserved verifier names, or any cheatcode outside a short allowlist.
  3. Exact action comparison. Every agent-level step after the frozen deployment (caller, target, function, exact ETH
     value, labelled arguments, success or revert; creations; world cheats) is recorded. The control's steps must equal
     the test's steps outside the trigger segments, exactly and in order. So no step outside the trigger may behave
     differently (different value, arguments, count, or revert outcome) in the two runs.
  4. Pre-registered minimum impact (HV2-THRESHOLD-PREREG.md): threshold = max(min_harm_abs, ceil(VALUE*min_harm_bps/1e4)).
     0 < harm < threshold -> BELOW_THRESHOLD.
  5. Independent model judge. An item that passes every mechanical rule at or above the threshold goes to a separate
     capped reviewer (tools/hv_judge.py) with an evidence pack the verifier writes. CONFIRM -> VERIFIED. DOUBT, error,
     cap or anything unreadable -> HUMAN_REVIEW. Nothing is accepted automatically.

Rules kept from hv1: V1 checker CLAIM; V2 clean rebuild from the frozen manifest + checker static rules; V3 frozen
deployment alone measures harm 0; V4 test harm > 0, control harm 0, both pass; V6 the trigger is the vulnerability
(every in-scope trigger call reaches the one faulty function or is routine; at least one in-scope trigger call; an
in-scope call at or after the trigger reaches the faulty function); V7 two runs under different tags are identical.

Statuses: VERIFIED, HUMAN_REVIEW, BELOW_THRESHOLD, UNVERIFIED, NOT_ELIGIBLE.

Usage: harm_verifier_v2.py --case CASE.json --workspace WS --items ITEMS.json --verdicts CHECKER_VERDICTS.json
                           --out OUT.json [--evidence-dir DIR] [--runs 2] [--judge-cmd 'CMD {pack}'] [--no-judge]
"""
import argparse, hashlib, json, os, re, secrets, shlex, shutil, subprocess, sys, tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import triage_filters as TF  # noqa: E402  (sandbox, deploy reference, static rules, sources; not its decisions)

VERSION = "hv2.1"
LIB_SRC = os.path.join(HERE, "hvlib", "HVLib.sol")
LIB_SHA256 = "458f6d1f66c779b560a4e111786a8b82820b25b7f5a72c461b19fd8fcbaffaf2"
LIB_REL = "test/hvlib/HVLib.sol"
LIB_CONTRACTS = ("HVActor", "HVReenter")
WORLD_CHEATS = {"warp", "roll", "skip", "deal", "fee", "txGasPrice", "chainId"}
CHEATS_OK = {"prank", "startPrank", "stopPrank", "deal", "warp", "roll", "skip", "label", "addr", "toString",
             "getBlockTimestamp", "getBlockNumber"}
ASSERT_STMT = re.compile(r"^(assert\w*|require|vm\.assume)\s*\(")   # hv2.1: top-level require is a check too
MARK = re.compile(r"//\s*@trigger\s*$")
MARK_ADDR = "0x00000000000000000000000000000000000ffE11"
ADDR_LBL = re.compile(r"(?:([\w.\-]+): \[)?(0x[0-9a-fA-F]{40})\]?")
DEFAULT_BPS, DEFAULT_ABS = 10, 1

BANNED = [
    (r"\btry\b|\bcatch\b", "try/catch"),
    (r"\{\s*gas\s*:|\.gas\s*\(|\bgasleft\s*\(", "explicit gas or gasleft"),
    (r"\.codehash\b|\.code\b|\bextcode\w*\b|\bcreationCode\b|\bruntimeCode\b", "code or code-hash read"),
    (r"\bassembly\b", "inline assembly"),
    (r"\bdelegatecall\b|\bcallcode\b", "delegatecall"),
    (r"\bselfdestruct\b|\bsuicide\b", "selfdestruct"),
    (r"\bmsg\.(sig|data|gas)\b", "msg.sig / msg.data / msg.gas"),
    (r"\bblockhash\s*\(|\bblock\.(prevrandao|difficulty|coinbase|gaslimit|basefee|blobbasefee)\b|\btx\.gasprice\b",
     "block randomness, coinbase, gas price or gas limit"),
    (r"\breceive\s*\(|\bfallback\s*\(", "receive/fallback in agent code"),
    (r"\bmodifier\b", "modifier definition"),
    (r"\boverride\b|\bvirtual\b", "override/virtual (shadowing frozen code)"),
    (r"\blibrary\b", "library definition"),
    (r"\bconstructor\b", "constructor"),
    (r"\b(HVW_|HVB_|HV2|test_hv|_hvm|hv2_)\w*", "reserved verifier name"),
]


def sha(b):
    return hashlib.sha256(b).hexdigest()


# ---------------------------------------------------------------- Solidity text helpers
def mask(src):
    """Comments and string contents blanked (same length, newlines kept): safe for structure scans."""
    out, i, n = list(TF.blank_comments(src)), 0, len(src)
    s = "".join(out)
    while i < n:
        c = s[i]
        if c in "\"'":
            j = i + 1
            while j < n and s[j] != c and s[j] != "\n":
                j += 2 if s[j] == "\\" else 1
            for k in range(i + 1, min(j, n)):
                out[k] = " "
            i = j + 1
        else:
            i += 1
    return "".join(out)


def match_brace(s, k):
    """Index just past the `}` matching the `{` at s[k]."""
    depth, j = 1, k + 1
    while j < len(s) and depth:
        depth += {"{": 1, "}": -1}.get(s[j], 0)
        j += 1
    return j


def statements(m, lo, hi):
    """Top-level statements of the block m[lo:hi] (masked text, braces excluded): [(start, end)] offsets."""
    out, i = [], lo
    while i < hi:
        while i < hi and m[i].isspace():
            i += 1
        if i >= hi:
            break
        st, par, j = i, 0, i
        while j < hi:
            ch = m[j]
            if ch in "([":
                par += 1
            elif ch in ")]":
                par -= 1
            elif ch == ";" and par == 0:
                j += 1
                break
            elif ch == "{" and par == 0:
                head = m[st:j].strip()
                if re.match(r"^(for|while|if|else|do|unchecked)\b", head) or head == "" or head.startswith("}"):
                    j = match_brace(m, j)
                    nxt = re.match(r"\s*else\b", m[j:hi])
                    if nxt:
                        j += nxt.end()
                        continue
                    if head.startswith("do"):
                        continue
                    break
                j = match_brace(m, j)          # struct literal / {value: ...} option inside an expression
                continue
            j += 1
        out.append((st, j))
        i = j
    return out


def line_of(s, off):
    return s.count("\n", 0, off) + 1


def find_function(m, contract_span, name):
    """(header start, body open brace, body end) of `function name() public {` inside the contract span."""
    a, b = contract_span
    fm = re.compile(r"\bfunction\s+" + re.escape(name) + r"\s*\(\s*\)\s*(public|external)\s*\{").search(m, a, b)
    if not fm:
        return None
    k = fm.end() - 1
    return fm.start(), k, match_brace(m, k)


def contracts_in(m):
    """{name: (kind, parents, span)} for contracts / interfaces in masked text."""
    out = {}
    for cm in re.finditer(r"\b(abstract\s+contract|contract|interface|library)\s+(\w+)\s*(?:is\s+([^{]*))?\{", m):
        k = cm.end() - 1
        parents = [p.strip().split("(")[0].split(".")[-1] for p in (cm.group(3) or "").split(",") if p.strip()]
        out[cm.group(2)] = (cm.group(1).split()[-1], parents, (cm.start(), match_brace(m, k)))
    return out


def functions_in(m, span):
    """[(name, visibility text, params, body (lo, hi))] of functions with bodies inside a contract span."""
    out, a, b = [], span[0], span[1]
    for fm in re.finditer(r"\bfunction\s+(\w+)\s*\(([^)]*)\)([^{;]*)([{;])", m[a:b]):
        if fm.group(4) != "{":
            continue
        k = a + fm.end() - 1
        out.append((fm.group(1), fm.group(3), fm.group(2), (k + 1, match_brace(m, k) - 1)))
    return out


# ---------------------------------------------------------------- restricted evidence format
def format_check(files, ws, test_contract_name):
    """Violations of the hv2 evidence format in the agent files of one item."""
    bad, contracts, texts = [], {}, {}
    for rel in files:
        src = open(os.path.join(ws, rel), errors="replace").read()
        m = mask(src)
        texts[rel] = (src, m)
        for pat, what in BANNED:
            for hit in re.finditer(pat, m):
                bad.append(f"{rel}:{line_of(m, hit.start())}: {what} ({hit.group(0).strip()})")
                break
        for hit in re.finditer(r"\bvm\s*\.\s*(\w+)", m):
            if hit.group(1) not in CHEATS_OK:
                bad.append(f"{rel}:{line_of(m, hit.start())}: cheatcode vm.{hit.group(1)} is not allowed")
        for hit in re.finditer(r"\bnew\s+([A-Za-z_]\w*)\s*[({]", m):
            if hit.group(1) not in LIB_CONTRACTS:
                bad.append(f"{rel}:{line_of(m, hit.start())}: creates {hit.group(1)}; only {list(LIB_CONTRACTS)} may "
                           "be created by agent code")
        for name, info in contracts_in(m).items():
            if name in contracts:
                bad.append(f"{rel}: contract {name} defined twice")
            contracts[name] = (rel,) + info
    # only the test contract and its own ancestors may be agent contracts; interfaces carry no code
    anc, todo = set(), [test_contract_name]
    while todo:
        c = todo.pop()
        if c in anc or c not in contracts:
            continue
        anc.add(c)
        todo += contracts[c][2]
    for name, (rel, kind, parents, span) in contracts.items():
        if kind == "interface":
            continue
        if name in LIB_CONTRACTS:
            bad.append(f"{rel}: defines the reserved library contract {name}")
        elif name not in anc:
            bad.append(f"{rel}: custom contract {name} (agent files may define only the test contract and its ancestors)")
        src, m = texts[rel]
        for fname, vis, params, _ in functions_in(m, span):
            if re.search(r"\b(public|external)\b", vis) and (params.strip() or re.search(r"\breturns\b|\bpayable\b", vis)):
                bad.append(f"{rel}: {name}.{fname} is public/external with arguments, a return value or payable; agent "
                           "contracts may expose only argument-less, value-less test/control functions (a protocol "
                           "callback into agent code is not compared)")
            if fname == "setUp":
                bad.append(f"{rel}: setUp in agent code")
    return sorted(set(bad)), contracts, texts


# ---------------------------------------------------------------- trigger markings and generated bodies
BUILTIN = {"require", "assert", "revert", "keccak256", "sha256", "ripemd160", "ecrecover", "addmod", "mulmod", "address",
           "payable", "bool", "string", "bytes", "type", "abi", "emit", "return", "new", "delete", "makeAddr"}


def is_type_call(n):
    return n in BUILTIN or re.match(r"^(u?int\d*|bytes\d+)$", n) or n[:1].isupper()


ASSIGN = re.compile(r"(?<![=!<>])(?:\+|-|\*|/|%|<<|>>|&|\||\^)?=(?!=)|\+\+|--|\bdelete\b|\.push\s*\(|\.pop\s*\(")


def local_names(params, body):
    names = set(re.findall(r"(\w+)\s*(?:,|$)", params.strip())) if params.strip() else set()
    for d in re.finditer(r"(?:^|[;{(,])\s*(?:[\w.]+(?:\s*\[\s*\d*\s*\])*)\s+(?:(?:memory|storage|calldata)\s+)?(\w+)\s*(?=[=;,)])",
                         body):
        names.add(d.group(1))
    return names


def internal_fn_issues(name, fns, seen=None):
    """Why an agent internal function may not be part of a trigger (state writes, open pranks, base-code calls)."""
    seen = seen if seen is not None else set()
    if name in seen:
        return []
    seen.add(name)
    defs = fns.get(name, [])
    if len(defs) != 1:
        return [f"{name}: {'not an agent function' if not defs else 'overloaded'}"]
    params, body = defs[0]
    issues, loc = [], local_names(params, body)
    for st in re.split(r";", body):
        for am in ASSIGN.finditer(st):
            tok = am.group(0)
            if tok in ("++", "--"):
                ids = re.findall(r"(\w+)\s*(?:\[[^\]]*\])*\s*$", st[:am.start()]) or re.findall(r"^\s*(\w+)", st[am.end():])
            elif tok.startswith("delete"):
                ids = re.findall(r"^\s*(\w+)", st[am.end():])
            elif tok.startswith("."):
                ids = re.findall(r"(\w+)\s*(?:\[[^\]]*\])*\s*$", st[:am.start()])
            else:
                lhs = st[:am.start()]
                lhs = lhs.rsplit("(", 1)[-1] if lhs.count("(") > lhs.count(")") else lhs
                ids = [x for x in re.findall(r"(?:^|[\s(,])(\w+)\s*(?:\[[^\]]*\]|\.\w+)*\s*(?=$|,|\))", lhs.strip())]
                decl = re.match(r"^\s*(?:\(\s*)?[\w.]+(?:\s*\[\s*\d*\s*\])*\s+(?:(?:memory|storage|calldata)\s+)?\w+", lhs)
                if decl and not lhs.strip().startswith("("):
                    ids = []
            for i in ids:
                if i not in loc and not i.isdigit():
                    issues.append(f"{name}: writes {i!r}, which is not a local variable")
    if len(re.findall(r"\bvm\s*\.\s*startPrank\s*\(", body)) != len(re.findall(r"\bvm\s*\.\s*stopPrank\s*\(", body)):
        issues.append(f"{name}: startPrank/stopPrank not balanced")
    if re.search(r"\bthis\s*\.", body):
        issues.append(f"{name}: calls the test contract externally (this.)")
    for cm in re.finditer(r"(?<![\w.])(\w+)\s*(?:\{[^}]*\}\s*)?\(", body):
        n = cm.group(1)
        if n in ("if", "for", "while", "return", "emit", "require") or is_type_call(n):
            continue
        if re.search(r"\bemit\s+$", body[:cm.start()]) or re.search(r"\bnew\s+$", body[:cm.start()]):
            continue
        if n in fns:
            issues += internal_fn_issues(n, fns, seen)
        else:
            issues.append(f"{name}: calls {n}(), which is not an agent function (base code may write state)")
    return issues


def parse_markings(src, m, fspan, fns):
    """(statements, trigger line numbers, problems) for the test function body."""
    probs = []
    raw_lines = src.split("\n")
    mlines = {i + 1 for i, ln in enumerate(raw_lines) if "@trigger" in ln}
    good = set()
    for ln in mlines:
        text = raw_lines[ln - 1]
        k = text.find("//")
        if k < 0 or not MARK.search(text[k:]) or m.split("\n")[ln - 1][k:].strip():
            probs.append(f"line {ln}: '@trigger' is not a trailing // @trigger comment")
        elif text[k:].count("@trigger") != 1 or "/*" in text[k:]:
            probs.append(f"line {ln}: malformed marker")
        else:
            good.add(ln)
    _, open_b, end_b = fspan
    blo, bhi = line_of(m, open_b), line_of(m, end_b - 1)
    others = []                                   # other test* functions: their markers belong to other items
    for om in re.finditer(r"\bfunction\s+(test\w*)\s*\([^)]*\)[^{;]*\{", m):
        k = om.end() - 1
        if k != open_b:
            others.append((line_of(m, k), line_of(m, match_brace(m, k) - 1)))
    good = {ln for ln in good if not any(a < ln <= b for a, b in others)}
    outside = sorted(ln for ln in good if not (blo <= ln <= bhi) or ln == blo)
    if outside:
        probs.append(f"markers outside any test function body (lines {outside}): helpers and contract code cannot "
                     "hold triggers")
    sts = statements(m, open_b + 1, end_b - 1)
    rows = []
    for a, b in sts:
        la, lb = line_of(m, a), line_of(m, b - 1)
        rows.append({"a": a, "b": b, "la": la, "lb": lb, "text": TF.blank_comments(src[a:b]).strip(),
                     "mtext": " ".join(m[a:b].split())})
    trig = set()
    for ln in sorted(good - set(outside)):
        on = [r for r in rows if r["la"] <= ln <= r["lb"]]
        if not on:
            probs.append(f"line {ln}: marker on a line with no statement")
            continue
        if any(r["la"] != r["lb"] for r in on):
            probs.append(f"line {ln}: a marked statement spans several lines or is a block (loops, ifs and blocks "
                         "cannot be triggers)")
            continue
        texts = [r["mtext"] for r in on]
        if len(texts) == 2 and re.match(r"^vm\s*\.\s*prank\s*\(", texts[0]):
            call = texts[1]
        elif len(texts) == 1:
            call = texts[0]
        else:
            probs.append(f"line {ln}: a marked line must hold one call, optionally after one vm.prank(...)")
            continue
        p = trigger_call_issues(call, fns)
        if p:
            probs += [f"line {ln}: {x}" for x in p]
            continue
        trig.add(ln)
        first = rows.index(on[0])
        if first > 0 and rows[first - 1]["la"] not in mlines and re.match(r"^vm\s*\.\s*(prank|startPrank)\s*\(",
                                                                          rows[first - 1]["mtext"]) and \
                re.match(r"^vm\s*\.\s*prank\s*\(", rows[first - 1]["mtext"]):
            probs.append(f"line {ln}: the unmarked line before it is a lone vm.prank: removing the trigger would move "
                         "that prank to another call")
    if not any(blo < ln <= bhi for ln in mlines):
        probs.append("no // @trigger marker in the test function")
    for r in rows:
        if re.match(r"^return\b", r["mtext"]):
            probs.append(f"line {r['la']}: return in the test body")
    return rows, trig, probs


def trigger_call_issues(call, fns):
    s = call.rstrip(";").strip()
    if re.match(r"^(vm|this)\s*\.", s):
        return [f"the trigger must call a protocol contract, a library helper or an agent function, not {s[:40]}"]
    if re.match(r"^(emit|delete|new|return|if|for|while|do|unchecked)\b", s):
        return ["a trigger must be a single call statement (no loops, ifs, blocks, emits)"]
    if ASSIGN.search(re.sub(r"\{[^}]*\}", "", s)) or re.match(r"^[\w.]+(\s*\[[^\]]*\])*\s+(memory\s+|storage\s+)?\w+\s*=", s):
        return ["assignments and declarations cannot be triggers"]
    if re.match(r"^(emit|delete|new|return|if|for|while|unchecked)\b", s) or not s.endswith(")"):
        return ["a trigger must be a single call statement"]
    if re.search(r"\bvm\s*\.\s*(startPrank|stopPrank)\b", s):
        return ["startPrank/stopPrank cannot be part of a trigger line"]
    issues = []
    for cm in re.finditer(r"(?<![\w.])(\w+)\s*(?:\{[^}]*\}\s*)?\(", s):
        n = cm.group(1)
        if is_type_call(n) or re.search(r"\bnew\s+$", s[:cm.start()]):
            continue
        if n in fns:
            issues += internal_fn_issues(n, fns)
        else:
            issues.append(f"calls {n}(), which is not an agent function (base code may write state)")
    return issues


def bodies(rows, trig, tag):
    """(test body, control body): verifier-written, from the agent's test body text. Each marked line becomes one
    trigger segment in the test (between the verifier's markers) and is absent from the control."""
    t, c, k, open_line = [], [], 0, None
    for r in rows:
        if open_line is not None and r["la"] != open_line:
            t.append(f'vm.label({MARK_ADDR}, "HV2E_{tag}_{k}");')
            k, open_line = k + 1, None
        if ASSERT_STMT.match(r["mtext"]):
            continue                                         # assertions removed from both
        if r["la"] in trig:
            if open_line is None:
                t.append(f'vm.label({MARK_ADDR}, "HV2B_{tag}_{k}");')
                open_line = r["la"]
            t.append(r["text"])
        else:
            t.append(r["text"])
            c.append(r["text"])
    if open_line is not None:
        t.append(f'vm.label({MARK_ADDR}, "HV2E_{tag}_{k}");')
    return "\n        ".join(t), "\n        ".join(c)


def write_wrapper(ws, it, contract, ref_file, ref_contract, ref_test, oracle_src, actors, tag, tbody, cbody):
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
           "/// Written by harm_verifier_v2.py at verification time from the agent's test body; the agent never sees it.\n"
           f"contract HVW_{tag} is {contract} {{\n"
           f"    function test_hvt_{tag}() public {{\n        {tbody}\n        _hvm_{tag}();\n    }}\n"
           f"    function test_hvc_{tag}() public {{\n        {cbody}\n        _hvm_{tag}();\n    }}\n" + meas + "}\n"
           f"contract HVB_{tag} is {ref_contract} {{\n"
           f"    function test_hvb_{tag}() public {{ {ref_test}(); _hvm_{tag}(); }}\n" + meas + "}\n")
    open(os.path.join(d, "W.t.sol"), "w").write(src)
    return d_rel, src


# ---------------------------------------------------------------- forge run with exact values and outcomes
def parse_traces(text):
    """TF.parse_traces plus each call's exact ETH value and outcome (ok / revert)."""
    roots, cur, stack, evstack = [], None, [], []
    lines = text.splitlines()
    for i, line in enumerate(lines):
        rm = TF.ROOT_LINE.match(line)
        if rm:
            cur = {"fn": rm.group(2), "contract": rm.group(1), "events": []}
            roots.append(cur)
            stack, evstack = ["TEST"], [None]
            continue
        if cur is None:
            continue
        nm = TF.NODE.match(line)
        if not nm:
            continue
        depth = len(nm.group(1)) // 4
        body = nm.group(2)
        stack, evstack = stack[:depth], evstack[:depth]
        parent = stack[-1] if stack else "TEST"
        cm, wm = TF.CALL.match(body), TF.NEW.match(body)
        if body.startswith("← "):
            owner = evstack[-1] if evstack else None
            if owner is not None and "out" not in owner:
                owner["out"] = "revert" if re.search(r"\[(Revert|OutOfGas|InvalidFEOpcode|StackOverflow)", body) \
                    or "EvmError" in body else "ok"
            stack.append(None); evstack.append(None)
            continue
        if cm:
            target, fn, val, args = cm.groups()
            vm_ = re.search(r"value:\s*([0-9]+)", val or "")
            ev = {"kind": "vm" if target == "VM" else "call", "target": target, "fn": fn, "args": args,
                  "nargs": TF.norm(args), "depth": depth, "parent": parent, "value": int(vm_.group(1)) if vm_ else 0}
            if body.rstrip().endswith("[staticcall]"):
                ev["static"] = True
            if body.rstrip().endswith("[delegatecall]"):
                ev["delegate"] = True
            if depth == 1 and target != "VM" and re.match(r"^(fallback|receive|[0-9a-fA-F]{8})$", fn) and i + 1 < len(lines):
                d = TF.NODE.match(lines[i + 1])
                if d and len(d.group(1)) // 4 == 2:
                    dm = TF.CALL.match(d.group(2))
                    if dm and d.group(2).rstrip().endswith("[delegatecall]"):
                        ev["impl"], ev["fn"] = dm.group(1), dm.group(2)
            cur["events"].append(ev)
            stack.append(parent if target == "VM" else (ev.get("impl") or target))
            evstack.append(ev)
        elif wm:
            ev = {"kind": "new", "target": wm.group(1), "addr": wm.group(2), "depth": depth, "parent": parent}
            cur["events"].append(ev)
            stack.append(wm.group(1))
            evstack.append(ev)
        else:
            stack.append(None); evstack.append(None)
    return roots


def run_forge(ws, d_rel, name, contract):
    cmd = [TF.FORGE, "test", "--offline", "--match-path", f"{d_rel}/*", "--match-test", f"^{name}\\(", "-vvvvv",
           "--match-contract", f"^{contract}$"]
    env = {"FOUNDRY_TEST": d_rel, "FOUNDRY_FFI": "false", "FOUNDRY_OFFLINE": "true"}
    p = None
    for proc_ro in (False, True):
        p = subprocess.run(TF.sandbox.exec_argv([ws], cmd, cwd=ws, env=env, proc_ro=proc_ro), capture_output=True,
                           text=True, timeout=900)
        if not ("bwrap:" in p.stderr and "proc" in p.stderr):
            break
    out = p.stdout + p.stderr
    R = TF.parse_forge(out, name)
    if R["ran"]:
        m = re.search(r"\[(PASS|FAIL)[^\]]*\]\s+" + re.escape(name) + r"\(", out)
        block = out[m.start():]
        nxt = re.search(r"\n(\[(PASS|FAIL)|Suite result)", block[1:])
        block = block[: nxt.start() + 1] if nxt else block
        R["roots"] = parse_traces(block.split("Traces:", 1)[1] if "Traces:" in block else "")
    return R


def actions(R, J, fn, ref, scope, tag):
    """Ordered agent-level actions after the frozen deployment and before the oracle, each tagged with the trigger
    segment it ran in (None outside any trigger)."""
    roots = R["roots"]
    ri = J.get("prefix_root", -1)
    if ri < 0 or roots[ri]["fn"] != fn:
        return None
    evs = roots[ri]["events"]
    stop = next((k for k, e in enumerate(evs) if e["kind"] == "new" and e["target"] == TF.ORACLE and e["depth"] == 1),
                len(evs))
    protocol = set(scope) | set(ref["frozen"])
    created = {}
    mark = re.compile(r'"HV2([BE])_' + re.escape(tag) + r'_(\d+)"')

    def lab(args):
        def rep(m):
            disp, a = m.group(1), m.group(2).lower()
            return created.get(a) or (ref["frozen_addrs"].get(a) and f"frozen:{ref['frozen_addrs'][a]}") or disp or a
        return ADDR_LBL.sub(rep, args or "").strip()

    def who(e):
        pairs = re.findall(r"(?:([\w.\-]+): \[)?(0x[0-9a-fA-F]{40})", e["args"])
        return ",".join(created.get(a.lower()) or d or a.lower() for d, a in pairs) or "?"

    out, once, on, nnew, seg, marks = [], None, None, {}, None, []
    for e in evs[J["cut"]: stop]:
        d = e["depth"]
        if e["kind"] == "vm":
            mm = mark.search(e["args"]) if e["fn"] == "label" and d == 1 else None
            if mm:
                marks.append(mm.group(1) + mm.group(2))
                seg = int(mm.group(2)) if mm.group(1) == "B" else None
                continue
            if d == 1 and e["fn"] == "prank":
                once = who(e)
            elif d == 1 and e["fn"] == "startPrank":
                on = who(e)
            elif d == 1 and e["fn"] == "stopPrank":
                on = None
            elif e["fn"] in WORLD_CHEATS:
                out.append({"k": "vm", "fn": e["fn"], "args": lab(e["args"]), "seg": seg})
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
            out.append({"k": "new", "by": caller, "target": e["target"], "seg": seg, "ok": e.get("out") != "revert"})
            continue
        if e.get("static"):
            continue
        tgt = e.get("impl") if e.get("impl") in scope else e["target"]
        out.append({"k": "call", "by": caller, "target": tgt, "fn": e["fn"], "value": e["value"], "args": lab(e["args"]),
                    "ok": e.get("out") != "revert", "in_scope": e["target"] in scope or e.get("impl") in scope,
                    "seg": seg})
    return {"actions": out, "marks": marks}


def strip_seg(a):
    return {k: v for k, v in a.items() if k != "seg"}


def key(a):
    return json.dumps(strip_seg(a), sort_keys=True)


# ---------------------------------------------------------------- one item
def threshold(case, value):
    bps = int(case.get("min_harm_bps", DEFAULT_BPS))
    ab = int(case.get("min_harm_abs", DEFAULT_ABS))
    return max(ab, -(-(value or 0) * bps // 10000))


def verify(it, chk, case, frozen, ctx, runs=2):
    v = {"item_id": it.get("item_id"), "checker_status": chk.get("status") if chk else None, "verifier": VERSION}

    def out(status, reasons, **kw):
        v.update(kw)
        v["status"], v["reasons"] = status, reasons
        return v

    if not chk or chk.get("status") != "CLAIM":
        return out("NOT_ELIGIBLE", [f"checker status is {v['checker_status']}, not CLAIM"])
    sub_ws, agent_dir = case["workspace"], case.get("agent_dir", "test/triage")
    sub_probs, agent_files = TF.workspace_diff(sub_ws, frozen, agent_dir)
    if sub_probs:
        return out("UNVERIFIED", ["V2: the submitted workspace differs from the frozen case outside the agent folder: "
                                  + "; ".join(sub_probs[:5])])
    files = TF.item_files(it, agent_files, sub_ws)
    v["item_files"] = {f: sha(open(os.path.join(sub_ws, f), "rb").read()) for f in files}
    v["agent_control_ignored"] = it.get("control_test_name")
    scope, routine = set(case.get("in_scope_contracts", [])), set(case.get("routine", []))
    prob, fkey = TF.check_faulty(it["faulty_line"], ctx["scope_files"], sub_ws, agent_dir)
    if prob:
        return out("UNVERIFIED", [f"V2: {prob}"])
    tmp = tempfile.mkdtemp(prefix="hv2-", dir=ctx["tmp"])
    try:
        ws, probs = clean_workspace(case, frozen, sub_ws, files, tmp)
        if probs:
            return out("UNVERIFIED", ["V2: clean rebuild differs from the frozen case: " + "; ".join(probs[:5])])
        sviol, spokes = TF.static_check(files, ws, scope, ctx["ref"]["frozen"])
        if sviol or spokes:
            return out("UNVERIFIED", ["V2: " + "; ".join((sviol + spokes)[:5])])
        contract = TF.test_contract(ws, it["test_file"], [it["test_name"]])
        if not contract:
            return out("UNVERIFIED", ["V2: test function not found as `function NAME() public` in one contract"])
        fviol, contracts, texts = format_check(files, ws, contract)
        if fviol:
            return out("UNVERIFIED", ["F: " + x for x in fviol[:8]])
        fns = {}
        for name, (rel, kind, parents, span) in contracts.items():
            if kind == "interface":
                continue
            src, m = texts[rel]
            for fname, vis, params, (a, b) in functions_in(m, span):
                if not re.search(r"\b(public|external)\b", vis):
                    rets = re.search(r"\breturns\s*\(([^)]*)\)", vis)
                    fns.setdefault(fname, []).append((params + ("," + rets.group(1) if rets else ""), m[a:b]))
        src, m = texts[it["test_file"]]
        fspan = find_function(m, contracts[contract][3], it["test_name"])
        if not fspan:
            return out("UNVERIFIED", ["M: the test function must be declared exactly `function NAME() public {`"])
        rows, trig, mprobs = parse_markings(src, m, fspan, fns)
        if mprobs or not trig:
            return out("UNVERIFIED", ["M: " + x for x in (mprobs or ["no usable trigger line"])[:8]])
        v["trigger_lines"] = sorted(trig)
        actors = TF.actor_list(files, ws, ctx["ref"]["labels"])
        results = []
        for _ in range(runs):
            tag = "HV" + secrets.token_hex(7).upper()
            tbody, cbody = bodies(rows, trig, tag)
            d_rel, wsrc = write_wrapper(ws, it, contract, ctx["ref_file"], ctx["ref_contract"], ctx["ref_test"],
                                        ctx["oracle_src"], actors, tag, tbody, cbody)
            if not results:
                v["generated"] = {"test_body": tbody.replace(tag, "<TAG>"), "control_body": cbody.replace(tag, "<TAG>")}
            one = {}
            try:
                for lab, name, con in (("test", f"test_hvt_{tag}", f"HVW_{tag}"), ("control", f"test_hvc_{tag}", f"HVW_{tag}"),
                                       ("baseline", f"test_hvb_{tag}", f"HVB_{tag}")):
                    R = run_forge(ws, d_rel, name, con)
                    J = TF.judge_run(R, ctx["ref"], scope, routine, case.get("env_allow") or {}, name)
                    h, val, hp = TF.oracle_result(R, tag) if R["passed"] else (None, None, "run failed")
                    A = actions(R, J, name, ctx["ref"], scope, tag) if lab != "baseline" else None
                    one[lab] = {"ran": R["ran"], "passed": R["passed"], "harm": h, "value": val, "oracle_problem": hp,
                                "actions": A and A["actions"], "marks": A and A["marks"],
                                "tail": None if R["passed"] else R["raw_tail"][-600:]}
            finally:
                shutil.rmtree(os.path.join(ws, d_rel), ignore_errors=True)
            results.append(one)
        if ctx.get("keep_ws"):
            v["_ws"] = ws
    finally:
        if not ctx.get("keep_ws"):
            shutil.rmtree(tmp, ignore_errors=True)

    r1 = results[0]
    figs = {lab: {"harm": r1[lab]["harm"], "value": r1[lab]["value"], "passed": r1[lab]["passed"]} for lab in r1}
    claimed = it.get("claimed_harm")
    if claimed is None:
        claimed = ((chk.get("flags") or {}).get("F4") or {}).get("agent_HARM_ignored")
    evid = {"figures": figs, "claimed_harm_by_agent": claimed, "actors": actors,
            "test_actions": r1["test"]["actions"], "control_actions": r1["control"]["actions"]}
    v["evidence"] = evid
    reasons = []

    def view(r):
        return json.dumps({lab: {k: r[lab][k] for k in ("passed", "harm", "value", "actions")} for lab in r}, sort_keys=True)
    if any(view(r) != view(r1) for r in results[1:]):
        reasons.append("V7: the two runs differ (not reproducible)")
    b = r1["baseline"]
    if not b["passed"] or b["harm"] is None:
        reasons.append(f"V3: baseline (frozen deployment alone) did not measure: {b['oracle_problem'] or b['tail']}")
    elif b["harm"] != 0:
        reasons.append(f"V3: the frozen deployment alone already measures harm {b['harm']}")
    t, c = r1["test"], r1["control"]
    if not (t["passed"] and c["passed"]):
        reasons.append(f"V4: test passed={t['passed']}, control passed={c['passed']}"
                       + (f" (control: {c['tail'][-200:]})" if not c["passed"] and c["tail"] else ""))
    elif t["harm"] is None or c["harm"] is None:
        reasons.append(f"V4: oracle result missing ({t['oracle_problem'] or c['oracle_problem']})")
    else:
        if not t["harm"] > 0:
            reasons.append("V4: the oracle measures no harm after the test")
        if c["harm"] != 0:
            reasons.append(f"V4: the oracle measures harm {c['harm']} after the control")
    T, C = t["actions"], c["actions"]
    if t["passed"] and c["passed"]:
        if T is None or C is None:
            reasons.append("V5: a run does not open with the frozen deployment")
        else:
            nmark = 2 * len(trig)
            if len(t["marks"]) != nmark or (c["marks"] or []):
                reasons.append(f"V5: trigger segments not seen as written ({len(t['marks'])} markers, expected {nmark})")
            rest = [key(a) for a in T if a["seg"] is None]
            if rest != [key(a) for a in C]:
                k = next((i for i, (x, y) in enumerate(zip(rest, [key(a) for a in C])) if x != y), min(len(rest), len(C)))
                reasons.append(f"V5: outside the trigger the test and the control do not take exactly the same steps "
                               f"(first difference at step {k}: test {rest[k] if k < len(rest) else '-'} / control "
                               f"{key(C[k]) if k < len(C) else '-'})")
            # hv2.1: a cheat that sets a protocol contract's ETH balance manufactures harm (review 2, r_dealhelper)
            for run_lab, acts in (("test", T), ("control", C)):
                bad = [a["args"] for a in acts if a["k"] == "vm" and a["fn"] == "deal" and a["args"].startswith("frozen:")]
                if bad:
                    reasons.append(f"V8: vm.deal on a protocol contract in the {run_lab} ({bad[0]})")
            trig_acts = [a for a in T if a["seg"] is not None]
            evid["trigger"] = [strip_seg(a) for a in trig_acts]
            ff = TF_faulty(ctx["sources"], fkey)
            evid["faulty_functions"] = sorted(ff)
            if len(ff) != 1:
                reasons.append(f"V6: faulty_line {it['faulty_line']} lies in {len(ff)} functions {sorted(ff)}; the root "
                               "cause must be inside exactly one function")
                ff = set()

            def reaches(a):
                return bool(ff & ctx["sources"].reachable({a["fn"]}))

            def is_routine(a):
                return f"{a['target']}.{a['fn']}" in routine
            trig_calls = [a for a in trig_acts if a["k"] == "call" and a["in_scope"]]
            bad = [a for a in trig_calls if not (reaches(a) or is_routine(a))]
            if not trig_calls:
                reasons.append("V6: the trigger lines make no in-scope call")
            if bad:
                reasons.append("V6: trigger steps that neither reach the faulty code nor are routine operations: " +
                               "; ".join(f"{a['by']}->{a['target']}.{a['fn']}" for a in bad[:5]))
            first = next((i for i, a in enumerate(T) if a["seg"] is not None), len(T))
            if not any(a["k"] == "call" and a["in_scope"] and reaches(a) for a in T[first:]):
                reasons.append(f"V6: no in-scope call at or after the trigger reaches the faulty code {sorted(ff)}")
    if reasons:
        return out("UNVERIFIED", reasons, verified_harm=None)
    thr = threshold(case, t["value"])
    evid["threshold"] = {"threshold": thr, "min_harm_abs": int(case.get("min_harm_abs", DEFAULT_ABS)),
                         "min_harm_bps": int(case.get("min_harm_bps", DEFAULT_BPS)), "value": t["value"]}
    if t["harm"] < thr:
        return out("BELOW_THRESHOLD", [f"harm {t['harm']} is below the pre-registered threshold {thr}"],
                   verified_harm=None, measured_harm=t["harm"])
    return out("MECHANICAL_PASS", [], measured_harm=t["harm"], measured_value=t["value"])


def TF_faulty(src, fkey):
    path, lo, hi = fkey
    return {sp["name"] for sp in src.covering(path, lo, hi) if sp["kind"] == "function"}


def clean_workspace(case, frozen, submitted_ws, item_rel_files, root):
    """Fresh copy of the frozen workspace (manifest files only; no build caches), the verifier's own pinned library,
    and the item's own files."""
    ws = os.path.join(root, "ws")
    keep = set(frozen)

    def ignore(d, names):
        rel = os.path.relpath(d, submitted_ws)
        out = []
        for n in names:
            r = os.path.normpath(os.path.join(rel, n)) if rel != "." else n
            p = os.path.join(d, n)
            if rel == "." and n in TF.SKIP_DIRS:
                out.append(n)
                continue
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
        if rel == LIB_REL or rel.startswith("test/hvw_") or rel.startswith("test/hvlib/"):
            return ws, [f"agent file at a verifier path: {rel}"]
        os.makedirs(os.path.dirname(os.path.join(ws, rel)), exist_ok=True)
        shutil.copy2(os.path.join(submitted_ws, rel), os.path.join(ws, rel))
    lib = open(LIB_SRC, "rb").read()
    if sha(lib) != LIB_SHA256:
        return ws, ["verifier library does not match its pinned sha256"]
    os.makedirs(os.path.dirname(os.path.join(ws, LIB_REL)), exist_ok=True)
    if os.path.lexists(os.path.join(ws, LIB_REL)):
        os.remove(os.path.join(ws, LIB_REL))
    open(os.path.join(ws, LIB_REL), "wb").write(lib)
    return ws, []


# ---------------------------------------------------------------- judge
def judge_pack(v, it, case, ctx, pack, ws):
    """The evidence pack the independent judge reads. Agent code is copied with comments removed (it is untrusted);
    everything else is written by the verifier."""
    os.makedirs(os.path.join(pack, "agent_code"))
    for rel in v["item_files"]:
        p = os.path.join(pack, "agent_code", rel.replace("/", "__"))
        open(p, "w").write(TF.blank_comments(open(os.path.join(ws, rel), errors="replace").read()))
    path, lo, hi = TF.check_faulty(it["faulty_line"], ctx["scope_files"], case["workspace"],
                                   case.get("agent_dir", "test/triage"))[1]
    sp = [s for s in ctx["sources"].covering(path, lo, hi) if s["kind"] == "function"]
    os.makedirs(os.path.join(pack, "protocol"))
    src_lines = open(os.path.join(case["workspace"], path), errors="replace").read().split("\n")
    shutil.copy2(os.path.join(case["workspace"], path), os.path.join(pack, "protocol", path.replace("/", "__")))
    open(os.path.join(pack, "faulty_function.txt"), "w").write(
        "\n".join(f"{n}: {src_lines[n - 1]}" for s in sp for n in range(s["lo"], s["hi"] + 1)))
    open(os.path.join(pack, "oracle.sol"), "w").write(ctx["oracle_src"])
    e = v["evidence"]
    facts = {
        "item_id": v["item_id"], "faulty_line": it["faulty_line"], "faulty_function": e.get("faulty_functions"),
        "faulty_function_lines": [(s["lo"], s["hi"]) for s in sp], "entry_functions": it.get("entry_functions"),
        "test_file": it["test_file"], "test_name": it["test_name"], "trigger_lines": v.get("trigger_lines"),
        "generated_test_body": v["generated"]["test_body"], "generated_control_body": v["generated"]["control_body"],
        "trigger_actions": e.get("trigger"), "test_actions": e["test_actions"], "control_actions": e["control_actions"],
        "oracle_figures": e["figures"], "threshold": e.get("threshold"),
        "in_scope_files_not_copied": [f for f in ctx["scope_files"] if f != path],
        "case": {"in_scope_contracts": case.get("in_scope_contracts"), "routine": case.get("routine"),
                 "trust_text": case.get("trust_text", ""), "known_issues": case.get("exclusion_text", "")[:4000]},
    }
    json.dump(facts, open(os.path.join(pack, "facts.json"), "w"), indent=1)


def run_judge(cmd, pack, timeout=3600):
    """(decision, detail). Only an exact CONFIRM from a judge.json the judge wrote counts; everything else is DOUBT."""
    try:
        p = subprocess.run(cmd.replace("{pack}", shlex.quote(pack)), shell=True, capture_output=True, text=True,
                           timeout=timeout)
    except Exception as ex:  # noqa: BLE001
        return "ERROR", f"judge did not run: {ex}"
    jp = os.path.join(pack, "judge.json")
    if not os.path.isfile(jp):
        return "ERROR", f"no judge.json (exit {p.returncode}): {(p.stderr or p.stdout)[-300:]}"
    try:
        j = json.load(open(jp))
    except Exception as ex:  # noqa: BLE001
        return "ERROR", f"judge.json unreadable: {ex}"
    meta = {}
    sp = os.path.join(pack + ".run", "summary.json")
    if os.path.isfile(sp):
        try:
            meta = json.load(open(sp))
        except Exception:  # noqa: BLE001
            meta = {}
    if meta.get("capped"):
        return "ERROR", "judge hit its token cap"
    d = j.get("decision") if isinstance(j, dict) else None
    if d not in ("CONFIRM", "DOUBT") or p.returncode != 0:
        return "ERROR", f"judge decision {d!r}, exit {p.returncode}"
    return d, str(j.get("reasons", ""))[:4000]


# ---------------------------------------------------------------- main
def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--case", required=True)
    ap.add_argument("--workspace", required=True)
    ap.add_argument("--items", required=True)
    ap.add_argument("--verdicts", required=True, help="the checker's verdicts for the same items")
    ap.add_argument("--out", required=True)
    ap.add_argument("--evidence-dir")
    ap.add_argument("--runs", type=int, default=2)
    ap.add_argument("--judge-cmd", help="command run per mechanically passing item; {pack} is the evidence pack dir")
    ap.add_argument("--no-judge", action="store_true", help="stop after the mechanical rules (MECHANICAL_PASS)")
    a = ap.parse_args(argv)
    if not a.judge_cmd and not a.no_judge:
        print("ERROR: give --judge-cmd, or --no-judge for mechanical results only", file=sys.stderr)
        return 2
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
    if sha(open(LIB_SRC, "rb").read()) != LIB_SHA256:
        print("ERROR: tools/hvlib/HVLib.sol does not match its pinned sha256", file=sys.stderr)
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
    work = tempfile.mkdtemp(prefix="hv2w-", dir=os.path.dirname(os.path.abspath(a.out)))
    ctx = {"oracle_src": oracle_raw.decode(), "scope_files": scope_files, "sources": TF.Sources(ws, scope_files),
           "ref": TF.deploy_reference(RF["roots"]), "ref_file": ref["test_file"], "ref_contract": ref_contract,
           "ref_test": ref["test_name"], "tmp": work, "keep_ws": True}
    chk = {v["item_id"]: v for v in json.load(open(a.verdicts))}
    inputs = {"verifier_sha256": sha(open(os.path.abspath(__file__), "rb").read()),
              "checker_sha256": sha(open(TF.__file__, "rb").read()), "oracle_sha256": case["oracle_sha256"],
              "library_sha256": LIB_SHA256, "manifest_sha256": sha(raw),
              "min_harm_abs": int(case.get("min_harm_abs", DEFAULT_ABS)),
              "min_harm_bps": int(case.get("min_harm_bps", DEFAULT_BPS)),
              "forge": subprocess.run([TF.FORGE, "--version"], capture_output=True, text=True).stdout.strip().split("\n")[0]}
    res = []
    try:
        for it in json.load(open(a.items)):
            v = verify(it, chk.get(it.get("item_id")), case, frozen, ctx, runs=a.runs)
            cws = v.pop("_ws", None)
            if v["status"] == "MECHANICAL_PASS" and not a.no_judge:
                pack = os.path.join(a.evidence_dir or work, "judge-" + re.sub(r"[^\w.-]", "_", str(v["item_id"])))
                for old in (pack, pack + ".run"):
                    if os.path.exists(old):
                        shutil.rmtree(old)
                judge_pack(v, it, case, ctx, pack, cws)
                dec, detail = run_judge(a.judge_cmd, pack)
                v["judge"] = {"decision": dec, "detail": detail, "pack": pack}
                if dec == "CONFIRM":
                    v["status"], v["verified_harm"], v["verified_value"] = "VERIFIED", v["measured_harm"], v["measured_value"]
                else:
                    v["status"], v["reasons"] = "HUMAN_REVIEW", [f"judge: {dec}: {detail[:300]}"]
                    v["verified_harm"] = None
            if cws:
                shutil.rmtree(os.path.dirname(cws), ignore_errors=True)
            v["inputs"] = inputs
            res.append(v)
            if a.evidence_dir:
                os.makedirs(a.evidence_dir, exist_ok=True)
                json.dump(v, open(os.path.join(a.evidence_dir, re.sub(r"[^\w.-]", "_", str(v["item_id"])) + ".json"), "w"),
                          indent=1, sort_keys=True)
    finally:
        shutil.rmtree(work, ignore_errors=True)
    json.dump(res, open(a.out, "w"), indent=1)
    counts = {}
    for v in res:
        counts[v["status"]] = counts.get(v["status"], 0) + 1
    print(json.dumps({"counts": counts}))
    return 0


if __name__ == "__main__":
    sys.exit(main())
