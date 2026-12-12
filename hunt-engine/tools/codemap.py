#!/usr/bin/env python3
"""Code map for focused reading (diagnosis after rescue pilot R1, 12 Dec 2026; candidate, not adopted).

Reviewers ran out of context reading whole 65-103 KB contracts before investigating anything. This writes a compact,
deterministic map of the in-scope code so a reviewer can see the whole system first, then pull exact functions by
line range with `sed -n 'A,Bp' FILE` (no tool beyond the shell is needed inside the sandbox).

Nothing is truncated or summarised in words: the map is an index (every in-scope function, modifier and state
variable with its exact line range) plus the cross references a reviewer needs for cross-function and cross-contract
reasoning:
  - per function: visibility, modifiers, payable, line range, state read / written (followed through internal calls,
    marked * when only indirect), internal calls, external calls (resolved to Contract.function where Slither can),
    low-level calls, events, ETH transfers;
  - per state variable: every function that writes it and every function that reads it;
  - per function: its callers (internal and cross-contract).
The source is never modified; line ranges point into the unmodified files.

  codemap.py PROJECT --scope scope.json|DIR... --out DIR     (writes DIR/MAP.md, DIR/XREF.md, DIR/codemap.json)
Run with Slither's python (it re-executes itself under it if needed). PROJECT must be compiled (forge out/ present).
"""
import argparse, json, os, re, shutil, sys


def _ensure_slither():
    try:
        import slither  # noqa: F401
        return
    except ImportError:
        pass
    exe = shutil.which("slither") or os.path.expanduser("~/.local/bin/slither")
    if os.path.exists(exe) and not os.environ.get("CODEMAP_REEXEC"):
        first = open(exe).readline().strip()
        if first.startswith("#!"):
            interp = first[2:].split()[0]
            os.environ["CODEMAP_REEXEC"] = "1"
            os.execv(interp, [interp, os.path.abspath(__file__)] + sys.argv[1:])
    sys.exit("[codemap] slither-analyzer not importable")


_ensure_slither()
import logging  # noqa: E402
logging.disable(logging.CRITICAL)
from slither import Slither  # noqa: E402
from slither.slithir.operations import HighLevelCall, LowLevelCall, Transfer, Send, EventCall, Member, Index, InternalCall  # noqa: E402
from slither.slithir.variables import ReferenceVariable  # noqa: E402
from slither.core.variables.local_variable import LocalVariable  # noqa: E402
from slither.core.solidity_types import UserDefinedType  # noqa: E402
from slither.core.declarations import Function as SlitherFunction  # noqa: E402


def rel(path, root):
    try:
        r = os.path.relpath(path, root)
    except ValueError:
        return path
    return path if r.startswith("..") else r


def lines(obj):
    try:
        ls = obj.source_mapping.lines
        return (min(ls), max(ls)) if ls else (0, 0)
    except Exception:
        return (0, 0)


def fname(obj, root):
    try:
        return rel(obj.source_mapping.filename.absolute, root)
    except Exception:
        return ""


def sig(f):
    ps = ", ".join(f"{p.type} {p.name}".strip() for p in f.parameters)
    rs = ", ".join(str(r.type) for r in f.returns)
    return f"{f.name}({ps})" + (f" returns ({rs})" if rs else "")


def scope_files(arg, root):
    out = set()
    for a in arg:
        if a.endswith(".json") and os.path.isfile(a):
            d = json.load(open(a))
            items = d if isinstance(d, list) else d.get("files") or d.get("scope") or []
            for x in items:
                out.add((x.get("file") or x.get("path")) if isinstance(x, dict) else x)
        else:
            out.add(a.rstrip("/"))
    return {os.path.normpath(x) for x in out if x}


def in_scope(path, scope):
    p = os.path.normpath(path)
    return any(p == s or p.startswith(s + "/") for s in scope)


KV_CALL = re.compile(r"\.(get|set|add|sub|delete|increment|decrement)(Uint|Int|Address|Bool|Bytes32|Bytes|String)\w*$")


def storage_keys(f, internal, ext):
    """Key-value ("eternal") storage: string literals a function passes into storage keys, e.g.
    keccak256(abi.encodePacked("minipool.item", i, ".status")). Listed only when the function calls a
    get*/set*/add*/sub*/delete* storage accessor, so the map links functions that touch the same key. Heuristic:
    the read/write direction per key is not resolved."""
    if not any(KV_CALL.search(c) for c in list(internal) + list(ext)):
        return []
    from slither.slithir.variables import Constant
    from slither.slithir.operations import SolidityCall
    out = set()
    for n in f.nodes:
        e = str(n.expression or "")
        if "keccak256" not in e and "encodePacked" not in e and "encode(" not in e:
            continue
        for ir in n.irs:
            if isinstance(ir, SolidityCall) and str(ir.function.name).startswith(("require", "revert", "assert")):
                continue
            if isinstance(ir, Member):
                continue  # Enum.Member / s.field names are not key strings
            for v in getattr(ir, "read", []) or []:
                if isinstance(v, Constant) and str(v.type) == "string" and 1 < len(str(v.value)) <= 80:
                    out.add(str(v.value))
    return sorted(out)


def storage_param_writes(f, keep):
    """State variables a function changes by passing them to a callee's `storage` parameter that the callee
    modifies (e.g. removeElement(uint256[] storage a, ...) called with a state array)."""
    out, fields = set(), set()
    decl = {n.variable_declaration: n for n in f.nodes if n.variable_declaration is not None}
    member_of = {}  # REF lvalue -> "Struct.field" for Member IRs, to name the field passed
    for n in f.nodes:
        for ir in n.irs:
            if isinstance(ir, Member) and ir.lvalue is not None:
                t = getattr(getattr(ir.variable_left, "type", None), "type", None)
                member_of[ir.lvalue] = f"{getattr(t, 'name', '?')}.{ir.variable_right}"
    for n in f.nodes:
        for ir in n.irs:
            if not isinstance(ir, InternalCall) or not hasattr(ir.function, "parameters"):
                continue
            g = ir.function
            touched = {v for m in g.nodes for v in m.local_variables_written}
            for prm, arg in zip(g.parameters, ir.arguments):
                if getattr(prm, "location", None) != "storage" or prm not in touched:
                    continue
                if arg in member_of:
                    fields.add(member_of[arg])
                base, seen = arg, 0
                while seen < 20:
                    seen += 1
                    if isinstance(base, ReferenceVariable):
                        base = base.points_to
                    elif isinstance(base, LocalVariable) and getattr(base, "location", None) == "storage" and base in decl:
                        out |= keep(decl[base].state_variables_read)  # local storage pointer: follow to its state
                        break
                    else:
                        break
                if hasattr(base, "contract") and not isinstance(base, LocalVariable):
                    out |= keep([base])
    return out, fields


def _root(v, depth=0):
    """Base variable a SlithIR reference points into (state variable, local, parameter)."""
    while isinstance(v, ReferenceVariable) and depth < 30:
        v, depth = v.points_to, depth + 1
    return v


def _is_storage(v):
    r = _root(v)
    if r is None:
        return False
    if isinstance(r, LocalVariable):
        return getattr(r, "location", None) == "storage"
    return hasattr(r, "contract") and not getattr(r, "is_constant", False)  # state variable


def _clean(name):
    return re.sub(r"_scope_\d+$", "", str(name))


def memcopy_edits(f, keep):
    """Local `T memory v = <storage struct/array read>` whose field or element is assigned afterwards: the edit is
    lost unless written back. Heuristic (a reviewer must read the function). Not raised for view/pure functions,
    for values returned by calls, for `new` arrays, for whole-variable reassignment or for return variables."""
    from slither.slithir.operations import Assignment, NewArray, NewStructure
    if getattr(f, "view", False) or getattr(f, "pure", False):
        return []
    rets = set(getattr(f, "returns", []) or [])
    out, cands = set(), {}
    for n in f.nodes:
        v = n.variable_declaration
        if v is None or getattr(v, "location", None) != "memory" or v in rets:
            continue
        if not ("[]" in str(v.type) or isinstance(v.type, UserDefinedType)):
            continue
        irs = list(n.irs)
        if any(isinstance(ir, (HighLevelCall, LowLevelCall, InternalCall, NewArray, NewStructure)) for ir in irs):
            continue
        direct = [ir for ir in irs if isinstance(ir, Assignment) and ir.lvalue is v and _is_storage(ir.rvalue)]
        if direct and n.state_variables_read:
            src = keep(n.state_variables_read)
            if src:
                cands[v] = (n, src)
    for v, (decl, src) in cands.items():
        for n in f.nodes:
            if n is decl:
                continue
            for ir in n.irs:
                lv = getattr(ir, "lvalue", None)
                if isinstance(lv, ReferenceVariable) and not isinstance(ir, (Member, Index)) and _root(lv) is v:
                    out |= {f"{_clean(v.name)}<-{x}" for x in src}
    return sorted(out)


def field_access(f):
    """(reads, writes) of struct fields in STORAGE, named Struct.field: through local storage pointers (ERC-7201
    `$.total += x`), directly on state (`m[k].f = x`, `s.f`), and whole-struct assignment (`m[k] = S(...)`, written
    as every field of S). Memory structs are not counted."""
    from slither.core.declarations import Structure
    rd, wr = set(), set()
    key_of = {}
    def struct_of(var):
        t = getattr(var, "type", None)
        st = getattr(t, "type", None) if isinstance(t, UserDefinedType) else None
        return st if isinstance(st, Structure) else None
    for n in f.nodes:
        for ir in n.irs:
            if isinstance(ir, Member):
                st = struct_of(ir.variable_left)
                if st is not None and _is_storage(ir.variable_left):
                    key = f"{st.name}.{ir.variable_right}"
                elif ir.variable_left in key_of:
                    key = key_of[ir.variable_left]
                else:
                    key = None
                if key:
                    key_of[ir.lvalue] = key
                    rd.add(key)
            elif isinstance(ir, Index) and ir.variable_left in key_of:
                key_of[ir.lvalue] = key_of[ir.variable_left]
            lv = getattr(ir, "lvalue", None)
            if isinstance(lv, ReferenceVariable) and not isinstance(ir, (Member, Index)):
                if lv in key_of:
                    wr.add(key_of[lv])
                else:
                    st = struct_of(lv)
                    if st is not None and _is_storage(lv):
                        wr |= {f"{st.name}.{x.name}" for x in st.elems_ordered}
    return rd, wr


def ext_target(ir):
    try:
        if getattr(ir, "function", None) is not None and hasattr(ir.function, "contract_declarer"):
            return f"{ir.function.contract_declarer.name}.{ir.function.name}"
    except Exception:
        pass
    try:
        dest = ir.destination
        t = getattr(dest, "type", None)
        tn = str(getattr(t, "type", t) or "?")
    except Exception:
        tn = "?"
    fn = getattr(ir.function, "name", None) or str(getattr(ir, "function_name", "?"))
    return f"{tn}.{fn}"


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("project")
    ap.add_argument("--scope", nargs="+", required=True)
    ap.add_argument("--out", required=True)
    ap.add_argument("--compile", action="store_true", help="compile with LW-1's loader (forge, Hardhat shim) instead of reusing out/")
    a = ap.parse_args()
    root = os.path.abspath(a.project)
    os.environ["PATH"] = os.path.expanduser("~/.foundry/bin") + os.pathsep + os.environ.get("PATH", "")
    if a.compile:
        sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "practice", "detect-lw1-2026-12-11", "candidate"))
        import lost_write as LW  # noqa: E402
        sl, r2, _ = LW.load(root)
        root = r2[0] if isinstance(r2, tuple) else r2
    else:
        sl = Slither(root, compile_force_framework="foundry", ignore_compile=True, disable_solc_warnings=True)
    scope = scope_files(a.scope, root)

    contracts, seen = [], set()
    for c in sl.contracts:
        f = fname(c, root)
        if in_scope(f, scope) and c.name + "@" + f not in seen and not c.is_interface:
            seen.add(c.name + "@" + f)
            contracts.append(c)
    contracts.sort(key=lambda c: (fname(c, root), lines(c)[0]))

    class FileScope:  # file-level free functions, shown as a pseudo-contract "<file stem> (free functions)"
        def __init__(self, path, fs):
            self.name = os.path.splitext(os.path.basename(path))[0] + "_free"
            self.functions_declared, self.modifiers_declared, self.state_variables_declared = fs, [], []
            self.inheritance, self.path = [], path
            self.source_mapping = fs[0].source_mapping
    tl = {}
    for cu in sl.compilation_units:
        for f in getattr(cu, "functions_top_level", []):
            p = fname(f, root)
            if in_scope(p, scope) and f.name not in {g.name for g in tl.get(p, [])}:
                tl.setdefault(p, []).append(f)
    for p, fs in sorted(tl.items()):
        contracts.append(FileScope(p, fs))

    def fs_name(x):  # pseudo-contract name of a file-level function, matching FileScope
        try:
            return os.path.splitext(os.path.basename(fname(x, root)))[0] + "_free"
        except Exception:
            return None

    funcs, svars, fobj = {}, {}, {}
    scope_names = {c.name for c in contracts}
    callers = {}
    # register every in-scope state variable before any function, so a contract whose file sorts before its
    # storage parent (Prime.sol < PrimeStorage.sol) still records its reads and writes
    for c in contracts:
        for v in c.state_variables_declared:
            svars[f"{c.name}.{v.name}"] = {"contract": c.name, "name": v.name, "type": str(v.type),
                                          "file": fname(v, root), "line": lines(v)[0],
                                          "constant": bool(v.is_constant), "immutable": bool(v.is_immutable), "writers": [], "readers": []}
    for c in contracts:
        for f in list(c.functions_declared) + list(c.modifiers_declared):
            if (not getattr(f, "is_implemented", True) and not f.nodes) or f.name.startswith("slitherConstructor"):
                continue
            key = f"{c.name}.{f.name}" + (f"#{lines(f)[0]}" if f"{c.name}.{f.name}" in funcs else "")
            direct_r = {f"{v.contract.name}.{v.name}" if getattr(v, 'contract', None) else v.name for v in f.state_variables_read}
            direct_w = {f"{v.contract.name}.{v.name}" if getattr(v, 'contract', None) else v.name for v in f.state_variables_written}
            keep = lambda vs: {f"{v.contract.name}.{v.name}" for v in vs
                               if getattr(v, "contract", None) is not None and v.contract.name in scope_names
                               and not v.is_constant}
            direct_r, direct_w = keep(f.state_variables_read), keep(f.state_variables_written)
            try:
                all_r = keep(f.all_state_variables_read())
                all_w = keep(f.all_state_variables_written())
            except Exception:
                all_r, all_w = direct_r, direct_w
            internal = set()
            for x in f.internal_calls:
                # Slither >= 0.11 yields InternalCall IR operations (callee in .function); older versions the callee
                x = getattr(x, "function", None) or x
                if not isinstance(x, SlitherFunction):
                    continue  # Solidity/Yul builtins (mload, keccak256, ...) are not calls into code
                nm = getattr(x, "name", None)
                if not nm or str(nm).startswith("slitherConstructor"):  # builtins already excluded above
                    continue
                cd = getattr(x, "contract_declarer", None)
                internal.add(f"{cd.name}.{nm}" if cd is not None else
                             (f"{fs_name(x)}.{nm}" if fs_name(x) else str(nm)))
            internal = sorted(internal)
            ext, low, ev, eth, selfc = set(), set(), set(), False, set()
            for n in f.nodes:
                for ir in n.irs:
                    if isinstance(ir, LowLevelCall):
                        mt = re.search(r"([\w.\[\]()]+?)\.(call|delegatecall|staticcall)\b", str(n.expression or ""))
                        dn = mt.group(1) if mt else str(getattr(ir.destination, "name", "?"))
                        low.add(f"{dn}.{ir.function_name}")
                        if ir.call_value is not None:
                            eth = True
                    elif isinstance(ir, HighLevelCall):
                        if str(getattr(ir, "destination", "")) == "this":
                            selfc.add(f"{c.name}.{getattr(ir.function, 'name', None) or ir.function_name}")
                        ext.add(ext_target(ir))
                        if getattr(ir, "call_value", None) is not None:
                            eth = True
                    elif isinstance(ir, (Transfer, Send)):
                        eth = True
                    elif isinstance(ir, EventCall):
                        ev.add(ir.name)
            keys = storage_keys(f, internal, ext)
            pw, pwf = storage_param_writes(f, keep)
            direct_w |= pw; all_w |= pw
            mc = memcopy_edits(f, keep)
            own_touched = {v for m in f.nodes for v in m.local_variables_written}
            spw = sorted(p.name for p in getattr(f, "parameters", []) if getattr(p, "location", None) == "storage" and p in own_touched)
            fr, fw = field_access(f)
            fw = set(fw) | pwf
            lo, hi = lines(f)
            fobj[key] = f
            funcs[key] = {"fields_read_direct": sorted(fr), "fields_written_direct": sorted(fw),"contract": c.name, "name": f.name, "sig": sig(f) if hasattr(f, "parameters") else f.name,
                          "kind": "modifier" if f in c.modifiers_declared else "function",
                          "visibility": getattr(f, "visibility", ""), "payable": bool(getattr(f, "payable", False)),
                          "view": bool(getattr(f, "view", False) or getattr(f, "pure", False)),
                          "modifiers": [m.name for m in getattr(f, "modifiers", [])],
                          "file": fname(f, root), "lines": [lo, hi],
                          "reads": sorted(all_r), "reads_direct": sorted(direct_r),
                          "writes": sorted(all_w), "writes_direct": sorted(direct_w),
                          "internal_calls": internal, "external_calls": sorted(ext), "low_level_calls": sorted(low),
                          "events": sorted(ev), "sends_eth": eth, "storage_keys": keys,
                          "self_calls": sorted(selfc), "memcopy_edits": mc, "storage_params_written": spw, "param_writes": sorted(pw | pwf)}
            for t in internal:
                callers.setdefault(t, set()).add(key)
            for t in ext:
                callers.setdefault(t, set()).add(key)

    # Propagation (fixpoint) along every in-scope call edge: internal calls, external self-calls (this.f()) and
    # virtual dispatch (a call to Base.f may run an in-scope override D.f where D inherits Base). A caller then
    # shows the state, struct fields, external calls and ETH sends its callees reach (marked *).
    byname = {}
    for k, f in funcs.items():
        byname.setdefault(f"{f['contract']}.{f['name']}", []).append(k)
    inh = {c.name: {x.name for x in getattr(c, "inheritance", [])} for c in contracts}
    overrides = {}  # "Base.f" -> keys of in-scope overrides in contracts that inherit Base
    for k, f in funcs.items():
        for base in inh.get(f["contract"], ()):
            overrides.setdefault(f"{base}.{f['name']}", []).append(k)
    for k, f in funcs.items():
        edges = set()
        for t in list(f["internal_calls"]) + list(f["self_calls"]):
            edges |= set(byname.get(t, []))
            for o in overrides.get(t, []):
                if o not in byname.get(t, []):
                    edges.add(o)
                    callers.setdefault(o, set()).add(k + " (virtual)")
        for t in f["self_calls"]:
            for o in byname.get(t, []):
                callers.setdefault(o, set()).add(k + " (this.)")
        f["_edges"] = edges - {k}
        f["writes"], f["reads"] = set(f["writes"]), set(f["reads"])
        f["fields_read"], f["fields_written"] = set(f["fields_read_direct"]), set(f["fields_written_direct"])
        f["ext_reach"], f["eth_reach"] = set(f["external_calls"]), f["sends_eth"]
    changed = True
    while changed:
        changed = False
        for k, f in funcs.items():
            for e in f["_edges"]:
                g = funcs[e]
                for a_ in ("writes", "reads", "fields_read", "fields_written", "ext_reach"):
                    new = g[a_] - f[a_]
                    if new:
                        f[a_] |= new; changed = True
                if g["eth_reach"] and not f["eth_reach"]:
                    f["eth_reach"] = True; changed = True
    for k, f in funcs.items():
        del f["_edges"]
        f["external_calls_indirect"] = sorted(f.pop("ext_reach") - set(f["external_calls"]))
        f["sends_eth_indirect"] = f.pop("eth_reach") and not f["sends_eth"]
        f["writes"], f["reads"] = sorted(f["writes"]), sorted(f["reads"])
        for v in f["writes"]:
            if v in svars:
                svars[v]["writers"].append(k + ("" if v in f["writes_direct"] else "*"))
        for v in f["reads"]:
            if v in svars:
                svars[v]["readers"].append(k + ("" if v in f["reads_direct"] else "*"))
    fields = {}
    for k, f in funcs.items():
        for x in f["fields_written"]:
            fields.setdefault(x, {"writers": [], "readers": []})["writers"].append(k + ("" if x in f["fields_written_direct"] else "*"))
        for x in f["fields_read"]:
            if x not in f["fields_written"] or x in f["fields_read_direct"]:
                fields.setdefault(x, {"writers": [], "readers": []})["readers"].append(k + ("" if x in f["fields_read_direct"] else "*"))
        f["fields_read"], f["fields_written"] = sorted(f["fields_read"]), sorted(f["fields_written"])
    # resolve interface-typed external targets (IFoo.bar) to in-scope implementations (Foo.bar) by name
    names = {}
    for k, f in funcs.items():
        names.setdefault(f["name"], set()).add(k)
    os.makedirs(a.out, exist_ok=True)
    out = {"project": root, "contracts": [], "functions": funcs, "state_variables": svars,
           "callers": {k: sorted(v) for k, v in callers.items()}}
    md = ["# Code map (generated; exact line ranges into the unmodified source)",
          "Read a function with: sed -n 'A,Bp' FILE  (A,B from its L A-B). * = reached through a call (internal, virtual override or this.).", ""]
    ov = ["# Code map overview (generated). Every in-scope contract and its state-changing entry points ($ = payable).",
          "Per-contract detail (every function, modifier, state variable, reads/writes, calls, events): contracts/<Name>.md.",
          "Who writes / reads a variable or field, and who calls a function: grep XREF.md.",
          "Read code by exact line range: sed -n 'A,Bp' FILE.", ""]
    for c in contracts:
        lo, hi = lines(c)
        inh = ", ".join(x.name for x in c.inheritance)
        out["contracts"].append({"name": c.name, "file": fname(c, root), "lines": [lo, hi], "inherits": inh})
        md.append(f"## {c.name}  ({fname(c, root)} L{lo}-{hi}){'  is ' + inh if inh else ''}")
        start = len(md) - 1
        _bo = [x.name for x in getattr(c, "inheritance", []) if x.name not in scope_names and not getattr(x, "is_interface", False)]
        if _bo:
            md.append("out-of-scope bases (state not listed): " + ", ".join(_bo))
        ov.append(f"## {c.name} ({fname(c, root)} L{lo}-{hi}) detail: contracts/{c.name}.md")
        entries = [f for f in funcs.values() if f["contract"] == c.name and f["kind"] == "function"
                   and f["visibility"] in ("public", "external") and not f["view"]]
        bases_out = [x.name for x in getattr(c, "inheritance", []) if x.name not in scope_names and not getattr(x, "is_interface", False)]
        own = {f["name"] for f in funcs.values() if f["contract"] == c.name}
        inherited = [f for b in getattr(c, "inheritance", []) for f in funcs.values() if f["contract"] == b.name
                     and f["kind"] == "function" and f["visibility"] in ("public", "external") and not f["view"]
                     and f["name"] not in own and f["name"] != "constructor"]
        if entries:
            ov.append("entry: " + ", ".join(f"{f['name']} L{f['lines'][0]}-{f['lines'][1]}" + ("$" if f["payable"] else "") for f in entries))
        if inherited:
            seen_n, inh_l = set(), []
            for f in inherited:  # most-derived first (Slither linearisation order)
                if f["name"] not in seen_n:
                    seen_n.add(f["name"]); inh_l.append(f"{f['contract']}.{f['name']} L{f['lines'][0]}-{f['lines'][1]}")
            ov.append("inherited entry: " + ", ".join(inh_l))
        if bases_out:
            ov.append("out-of-scope bases (their state and functions are NOT in this map): " + ", ".join(bases_out))
        nview = sum(1 for f in funcs.values() if f["contract"] == c.name and f["view"])
        ov.append(f"state vars: {sum(1 for v in svars.values() if v['contract']==c.name and not v['constant'])}; view functions: {nview}")
        sv = [v for k, v in svars.items() if v["contract"] == c.name]
        if sv:
            md.append("state: " + "; ".join(f"{v['name']}:{v['type']}{' (const)' if v['constant'] else (' (immutable)' if v.get('immutable') else '')} L{v['line']}" for v in sv))
        for k, f in funcs.items():
            if f["contract"] != c.name:
                continue
            flags = " ".join(x for x in [f["visibility"], "payable" if f["payable"] else "", "view" if f["view"] else "",
                                         ("mods:" + ",".join(f["modifiers"])) if f["modifiers"] else ""] if x)
            parts = [f"- {f['kind'][0]} {f['sig']} [{flags}] L{f['lines'][0]}-{f['lines'][1]}"]
            short = lambda v: v.split(".", 1)[1] if v.startswith(c.name + ".") else v
            if f["writes"]:
                parts.append("W:" + ",".join(short(w) + ("" if w in f["writes_direct"] else "*") for w in f["writes"]))
            if f["reads"] and not f["view"]:
                parts.append("R:" + ",".join(short(r) + ("" if r in f["reads_direct"] else "*") for r in f["reads"]))
            if f["fields_written"]:
                parts.append("Wf:" + ",".join(x + ("" if x in f["fields_written_direct"] else "*") for x in f["fields_written"]))
            if f["fields_read"] and not f["view"]:
                parts.append("Rf:" + ",".join(x + ("" if x in f["fields_read_direct"] else "*") for x in f["fields_read"]))
            if f["internal_calls"]:
                parts.append("calls:" + ",".join(f["internal_calls"]))
            if f["external_calls"]:
                parts.append("ext:" + ",".join(f["external_calls"]))
            if f.get("storage_keys"):
                parts.append("keys:" + ",".join(repr(k) for k in f["storage_keys"]))
            if f["low_level_calls"]:
                parts.append("lowlevel:" + ",".join(f["low_level_calls"]))
            if f.get("external_calls_indirect"):
                parts.append("ext*:" + ",".join(f["external_calls_indirect"]))
            if f.get("self_calls"):
                parts.append("this.:" + ",".join(f["self_calls"]))
            if f["sends_eth"]:
                parts.append("sends-ETH")
            elif f.get("sends_eth_indirect"):
                parts.append("sends-ETH*")
            if f.get("param_writes"):
                parts.append("W-via-storage-param:" + ",".join(f["param_writes"]))
            if f.get("storage_params_written"):
                parts.append("W-own-storage-param(caller's state):" + ",".join(f["storage_params_written"]))
            if f.get("memcopy_edits"):
                parts.append("MEMCOPY-EDIT(not stored unless written back):" + ",".join(f["memcopy_edits"]))
            if f["events"]:
                parts.append("emits:" + ",".join(f["events"]))
            md.append(" | ".join(parts))
        md.append("")
        os.makedirs(os.path.join(a.out, "contracts"), exist_ok=True)
        open(os.path.join(a.out, "contracts", c.name + ".md"), "w").write("\n".join(md[start:]) + "\n")
    xr = ["# Cross references (generated)", "", "## State variables: writers / readers (* = through a call: internal, virtual override or this.)"]
    for k, v in svars.items():
        if v["constant"]:
            continue
        xr.append(f"- {k} ({v['file']}:{v['line']})  W: {', '.join(v['writers']) or '-'}  R: {', '.join(v['readers']) or '-'}")
    xr += ["", "## Storage struct fields: writers / readers (pointer, direct and whole-struct writes; heuristic, may be incomplete)"]
    for k, v in sorted(fields.items()):
        xr.append(f"- {k}  W: {', '.join(v['writers']) or '-'}  R: {', '.join(v['readers']) or '-'}")
    out["struct_fields"] = fields
    kv = {}
    for k, f in funcs.items():
        for key in f.get("storage_keys", []):
            kv.setdefault(key, []).append(k)
    if kv:
        xr += ["", "## Key-value storage keys: functions that use each string key (direction not resolved)"]
        for key, fs in sorted(kv.items()):
            xr.append(f"- {key!r} <- {', '.join(fs)}")
    xr += ["", "## Callers (internal and external call sites in scope)"]
    for t, cs in sorted(out["callers"].items()):
        impl = sorted(names.get(t.split(".")[-1], []))
        xr.append(f"- {t} <- {', '.join(cs)}" + (f"   (in-scope implementations by name: {', '.join(impl)})" if impl and t not in funcs else ""))
    open(os.path.join(a.out, "MAP.md"), "w").write("\n".join(md) + "\n")
    open(os.path.join(a.out, "OVERVIEW.md"), "w").write("\n".join(ov) + "\n")
    open(os.path.join(a.out, "XREF.md"), "w").write("\n".join(xr) + "\n")
    json.dump(out, open(os.path.join(a.out, "codemap.json"), "w"), indent=1)
    print(json.dumps({"contracts": len(contracts), "functions": len(funcs), "state_variables": len(svars),
                      "map_bytes": os.path.getsize(os.path.join(a.out, "MAP.md")),
                      "overview_bytes": os.path.getsize(os.path.join(a.out, "OVERVIEW.md")),
                      "xref_bytes": os.path.getsize(os.path.join(a.out, "XREF.md"))}))


if __name__ == "__main__":
    main()
