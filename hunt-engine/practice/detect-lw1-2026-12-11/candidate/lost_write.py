#!/usr/bin/env python3
"""lost_write.py - deterministic static check for Solidity "lost writes" (LW-1).

Usage:
    python3 lost_write.py <project-dir-or-file> [--out leads.json] [--scope DIR ...]
                          [--solc PATH] [--no-init-only]

<project-dir-or-file> is a Foundry or Hardhat project directory or a single .sol file.
Leads are printed to stdout as a JSON list (or written to --out), sorted, byte-identical
across runs. Each lead:
    {"id","kind":"a|b","contract","function","file","line","field","evidence","confidence"}

Kind a (lost memory write): a struct or array held in memory that is linked to storage
(copied from storage, received from a getter/library returning a storage copy, or already
written to storage) has a field/element assigned, and on some path no later write-back of
the copy (or of that field) reaches storage before the copy dies, while the same field is
read from storage somewhere in scope. Followed across internal and library calls through
per-function summaries (memory parameters are references).

Kind b (reader without writer): a struct field or state variable read by logic in scope
(outside constructors/initialisers) that nothing writes. Fields / variables written only in
constructors or initialisers are reported separately with confidence "low" and evidence
starting "init-only:" (drop them with --no-init-only). Constants and immutables excluded.

Scope: by default the project's source dir (foundry.toml `src`, else contracts/ or src/),
minus test/, tests/, script/, scripts/, mock(s)/, lib/, node_modules/. Writers are searched in
all compiled non-test code (libraries included), so out-of-scope writers suppress leads.

Requires Slither (slither-analyzer) importable; if run with another interpreter the script
re-executes itself with the interpreter of the `slither` executable found on PATH.
"""
import hashlib
import json
import os
import re
import shutil
import subprocess
import sys


def _ensure_slither():
    try:
        import slither  # noqa: F401
        return
    except ImportError:
        pass
    exe = shutil.which("slither") or os.path.expanduser("~/.local/bin/slither")
    if os.path.exists(exe) and not os.environ.get("LW1_REEXEC"):
        with open(exe, "r", errors="replace") as fh:
            first = fh.readline().strip()
        if first.startswith("#!"):
            interp = first[2:].strip().split()[0]
            if os.path.exists(interp):
                os.environ["LW1_REEXEC"] = "1"
                os.execv(interp, [interp, os.path.abspath(__file__)] + sys.argv[1:])
    sys.stderr.write("[lost_write] slither-analyzer not importable\n")
    sys.exit(2)


_ensure_slither()

import logging  # noqa: E402

logging.disable(logging.CRITICAL)

from slither import Slither  # noqa: E402
from slither.core.declarations import Function, Structure  # noqa: E402
from slither.core.solidity_types import ArrayType, UserDefinedType  # noqa: E402
from slither.core.variables.local_variable import LocalVariable  # noqa: E402
from slither.core.variables.state_variable import StateVariable  # noqa: E402
from slither.core.cfg.node import NodeType  # noqa: E402
from slither.slithir.operations import (  # noqa: E402
    Assignment, Binary, Delete, EventCall, HighLevelCall, Index, InternalCall,
    Length, LibraryCall, Member, NewStructure, Return, SolidityCall, Unary, Unpack,
    TypeConversion,
)
from slither.slithir.variables import (  # noqa: E402
    Constant, ReferenceVariable, TemporaryVariable, TupleVariable,
)

EXCLUDE_DIR_PARTS = {"test", "tests", "script", "scripts", "mock", "mocks", "lib",
                     "node_modules", "forge-std", "testing"}
TEST_DIR_PARTS = {"test", "tests", "script", "scripts", "forge-std", "testing"}
REVERT_CALLS = ("revert(", "revert()")
MAX_ROUNDS = 12


# ----------------------------------------------------------------------------- helpers

def is_struct_type(t):
    return isinstance(t, UserDefinedType) and isinstance(t.type, Structure)


def is_tracked_type(t):
    return is_struct_type(t) or isinstance(t, ArrayType)


def struct_of(t):
    return t.type if is_struct_type(t) else None


def node_line(node):
    try:
        return int(node.source_mapping.lines[0])
    except Exception:  # pragma: no cover
        return 0


def src_file(obj, root):
    try:
        fn = obj.source_mapping.filename.absolute
    except Exception:
        return ""
    roots = root if isinstance(root, tuple) else (root,)
    rel = fn
    for r in roots:
        try:
            cand = os.path.relpath(fn, r)
        except ValueError:
            continue
        if not cand.startswith(".."):
            rel = cand
            break
    return rel.replace(os.sep, "/")


def func_label(f):
    c = getattr(f, "contract_declarer", None)
    cname = c.name if c is not None else ""
    return cname, f.name


def is_initializer(f):
    if f.is_constructor or f.name in ("constructor", "slitherConstructorVariables",
                                      "slitherConstructorConstantVariables"):
        return True
    mods = {m.name for m in getattr(f, "modifiers", [])}
    if mods & {"initializer", "reinitializer", "onlyInitializing"}:
        return True
    n = f.name
    if n.startswith("initialize") and f.visibility in ("public", "external"):
        return True
    if n.startswith("__") and (n.endswith("_init") or n.endswith("_init_unchained")):
        return True
    return False


def is_revert_ir(ir):
    if isinstance(ir, SolidityCall):
        name = ir.function.name
        return name.startswith("revert")
    return False


# ----------------------------------------------------------------------------- analysis

class FuncInfo:
    """Static, flow-insensitive facts about one function, computed once."""

    def __init__(self, f, an):
        self.f = f
        self.an = an
        self.refinfo = {}          # ref -> (base, kind, field, owner_key)
        self.value_read_refs = set()
        self.tmp_storage = set()   # temporaries holding storage pointers
        self.params = [p for p in f.parameters]
        self.ret_vars = [r for r in f.returns]
        self.alias_parent = {}
        nodes = sorted(f.nodes, key=lambda n: n.node_id)
        self.nodes = nodes
        for n in nodes:
            for ir in n.irs:
                if isinstance(ir, Member):
                    owner = struct_of(getattr(ir.variable_left, "type", None))
                    fname = str(ir.variable_right)
                    key = (owner.canonical_name + "." + fname) if owner is not None else None
                    self.refinfo[ir.lvalue] = (ir.variable_left, "member", fname, key)
                elif isinstance(ir, Index):
                    self.refinfo[ir.lvalue] = (ir.variable_left, "index", "[]", None)
                elif isinstance(ir, Length):
                    self.refinfo[ir.lvalue] = (ir.value, "length", "length", None)
                if isinstance(ir, (InternalCall, LibraryCall)) and isinstance(ir.function, Function):
                    rets = ir.function.returns
                    if len(rets) == 1 and rets[0].is_storage and isinstance(ir.lvalue, TemporaryVariable):
                        self.tmp_storage.add(ir.lvalue)
        for n in nodes:
            for ir in n.irs:
                if isinstance(ir, (Member, Index)):
                    reads = [v for v in ir.read if v is not ir.variable_left]
                elif isinstance(ir, (Length, Delete)):
                    reads = []
                else:
                    reads = list(ir.read)
                for v in reads:
                    if isinstance(v, ReferenceVariable):
                        self.value_read_refs.add(v)
        # alias classes over memory vars (flow-insensitive union-find)
        for n in nodes:
            for ir in n.irs:
                if isinstance(ir, Assignment) and self.is_mem_var(ir.lvalue) and self.is_mem_var(ir.rvalue):
                    self.union(ir.lvalue, ir.rvalue)

    # alias classes
    def find(self, v):
        while v in self.alias_parent:
            v = self.alias_parent[v]
        return v

    def union(self, a, b):
        ra, rb = self.find(a), self.find(b)
        if ra is not rb:
            # deterministic: parameters/earlier names win
            ka, kb = self.vkey(ra), self.vkey(rb)
            if ka <= kb:
                self.alias_parent[rb] = ra
            else:
                self.alias_parent[ra] = rb

    def vkey(self, v):
        if v in self.params:
            return (0, self.params.index(v), v.name)
        if v in self.ret_vars:
            return (1, self.ret_vars.index(v), v.name)
        return (2, 0, str(v.name))

    def key(self, v):
        r = self.find(v)
        return self.vkey(r)

    def is_mem_var(self, v):
        if isinstance(v, LocalVariable) and not isinstance(v, (ReferenceVariable,)):
            return is_tracked_type(v.type) and not v.is_storage and v.location != "calldata"
        if isinstance(v, (TemporaryVariable,)) and not isinstance(v, ReferenceVariable):
            return is_tracked_type(v.type) and v not in self.tmp_storage
        return False

    def chain(self, v):
        """Return (root, [(kind, field, owner_key, base), ...] from root outward)."""
        path = []
        seen = 0
        while isinstance(v, ReferenceVariable) and v in self.refinfo and seen < 64:
            base, kind, fname, key = self.refinfo[v]
            path.append((kind, fname, key, base))
            v = base
            seen += 1
        path.reverse()
        return v, path

    def is_storage_root(self, v):
        if isinstance(v, StateVariable):
            return not (v.is_constant or v.is_immutable)
        if isinstance(v, LocalVariable):
            return bool(v.is_storage)
        if isinstance(v, TemporaryVariable):
            return v in self.tmp_storage
        return False

    def storage_rooted(self, v):
        root, _ = self.chain(v)
        return self.is_storage_root(root)

    def storage_key(self, v):
        """A readkey describing the storage location v refers to (for array copies)."""
        root, path = self.chain(v)
        if path:
            kind, fname, key, base = path[-1]
            if kind == "member" and key:
                return key
            if kind == "index":
                return "IDX(" + (self.storage_key(base) or "?") + ")"
        if isinstance(root, StateVariable):
            return root.canonical_name
        return None


def path_str(path):
    out = []
    for kind, fname, _k, _b in path:
        out.append("[]" if kind == "index" else fname)
    return ".".join(out).replace(".[]", "[]")


class Analyzer:
    def __init__(self, sl, root, scope_dirs):
        self.sl = sl
        self.root = root
        self.scope_dirs = scope_dirs
        self.funcs = []
        seen = set()
        for cu in sl.compilation_units:
            for c in sorted(cu.contracts, key=lambda c: (src_file(c, root), c.name)):
                for f in c.functions_and_modifiers_declared:
                    if id(f) in seen:
                        continue
                    seen.add(id(f))
                    self.funcs.append(f)
            for f in cu.functions_top_level:
                if id(f) not in seen:
                    seen.add(id(f))
                    self.funcs.append(f)
        self.funcs = [f for f in self.funcs if f.is_implemented]
        self.funcs.sort(key=lambda f: (src_file(f, root), node_line(f) if hasattr(f, "source_mapping") else 0,
                                       f.canonical_name))
        self.info = {}
        for f in self.funcs:
            self.info[f] = FuncInfo(f, self)
        self.param_summary = {}   # f -> {idx: summary}
        self.returned_params = {}  # f -> indices of memory params the function returns
        self.ret_summary = {}     # f -> {idx: frozenset(facts)}
        self.callers = {}
        for f in self.funcs:
            for n in f.nodes:
                for ir in n.irs:
                    if isinstance(ir, (InternalCall, LibraryCall)) and isinstance(ir.function, Function):
                        self.callers.setdefault(ir.function, set()).add(f)
        self.init_ctx = self._init_context()
        self.a_candidates = {}
        self.storage_reads = {}   # readkey -> sorted list of sites
        self.lost_sites = set()

    # -- scope
    def in_scope_file(self, rel):
        if not rel or rel.startswith(".."):
            return False
        parts = rel.split("/")
        if any(p.lower() in EXCLUDE_DIR_PARTS for p in parts[:-1]):
            return False
        if parts[-1].endswith(".t.sol") or parts[-1].endswith(".s.sol"):
            return False
        if not self.scope_dirs:
            return True
        return any(rel == d or rel.startswith(d.rstrip("/") + "/") for d in self.scope_dirs)

    def is_test_file(self, rel):
        parts = rel.split("/")
        return any(p.lower() in TEST_DIR_PARTS for p in parts[:-1]) or parts[-1].endswith((".t.sol", ".s.sol"))

    def fscope(self, f):
        return self.in_scope_file(src_file(f, self.root))

    def _init_context(self):
        ctx = {f for f in self.funcs if is_initializer(f)}
        changed = True
        while changed:
            changed = False
            for f in self.funcs:
                if f in ctx or f.visibility in ("public", "external"):
                    continue
                cs = self.callers.get(f)
                if cs and all(c in ctx for c in cs):
                    ctx.add(f)
                    changed = True
        return ctx

    # ------------------------------------------------------------------ kind (a)
    def site(self, f, node):
        c, fn = func_label(f)
        return (src_file(node, self.root), node_line(node), c, fn)

    def run_a(self):
        self._compute_written_keys()
        prev = None
        for _ in range(MAX_ROUNDS):
            for f in self.funcs:
                self.analyze(f, final=False)
            snap = (repr(sorted((k.canonical_name, repr(sorted(v.items()))) for k, v in self.param_summary.items())),
                    repr(sorted((k.canonical_name, repr(sorted(v.items()))) for k, v in self.ret_summary.items())))
            if snap == prev:
                break
            prev = snap
        self.storage_reads = {}
        self.a_candidates = {}
        for f in self.funcs:
            self.analyze(f, final=True)

    def analyze(self, f, final):
        fi = self.info[f]
        init = set()
        for i, p in enumerate(fi.params):
            if fi.is_mem_var(p):
                init.add(("P", fi.key(p)))
        init = frozenset(init)
        IN, OUT = {}, {}
        preds = {n: [] for n in fi.nodes}
        for n in fi.nodes:
            for s in n.sons:
                if s in preds:
                    preds[s].append(n)
        entry = f.entry_point
        work = list(fi.nodes)
        order = {n: i for i, n in enumerate(fi.nodes)}
        iters = 0
        while work and iters < 20000:
            iters += 1
            work.sort(key=lambda n: order[n])
            n = work.pop(0)
            st = set(init) if n is entry else set()
            for p in preds[n]:
                st |= OUT.get(p, frozenset())
            st = frozenset(st)
            IN[n] = st
            out = self.transfer(f, fi, n, st, final=False)
            if OUT.get(n) != out:
                OUT[n] = out
                for s in n.sons:
                    if s in preds and s not in work:
                        work.append(s)
        if final:
            for n in fi.nodes:
                self.transfer(f, fi, n, IN.get(n, frozenset()), final=True)
        exits = [n for n in fi.nodes if not n.sons and not any(is_revert_ir(ir) for ir in n.irs)]
        exit_state = set()
        for n in exits:
            exit_state |= OUT.get(n, frozenset())
        returned = set()
        for r in fi.ret_vars:
            if fi.is_mem_var(r):
                returned.add(fi.key(r))
        for n in fi.nodes:
            for ir in n.irs:
                if isinstance(ir, Return):
                    for v in ir.values:
                        if fi.is_mem_var(v):
                            returned.add(fi.key(v))
        self.returned_params[f] = frozenset(i for i, p in enumerate(fi.params)
                                            if fi.is_mem_var(p) and fi.key(p) in returned)
        # parameter summaries
        psum = {}
        for i, p in enumerate(fi.params):
            if not fi.is_mem_var(p):
                continue
            k = fi.key(p)
            facts = sorted(x for x in exit_state if x[1] == k)
            kills = not any(x[0] == "P" for x in facts)
            dirty = tuple(sorted((x[0],) + x[2:] for x in facts if x[0] in ("D", "C")))
            links = tuple(sorted(x[2] for x in facts if x[0] == "L"))
            reads = self.param_reads(fi, p)
            psum[i] = (kills, links, dirty, reads)
        self.param_summary[f] = psum
        # return summaries
        rsum = {}
        for n in fi.nodes:
            for ir in n.irs:
                if isinstance(ir, Return):
                    st = OUT.get(n, frozenset())
                    for idx, v in enumerate(ir.values):
                        facts = set(rsum.get(idx, ()))
                        if fi.is_mem_var(v):
                            k = fi.key(v)
                            for x in st:
                                if x[1] == k and x[0] in ("L", "D"):
                                    facts.add((x[0],) + x[2:])
                        elif isinstance(v, (ReferenceVariable, StateVariable, LocalVariable, TemporaryVariable)) \
                                and is_tracked_type(getattr(v, "type", None)) and fi.storage_rooted(v):
                            facts.add(("L", "loaded from storage via %s()" % f.name, fi.storage_key(v) or ""))
                        rsum[idx] = tuple(sorted(facts))
        if not any(isinstance(ir, Return) for n in fi.nodes for ir in n.irs):
            for idx, r in enumerate(fi.ret_vars):
                if fi.is_mem_var(r):
                    k = fi.key(r)
                    rsum[idx] = tuple(sorted((x[0],) + x[2:] for x in exit_state if x[1] == k and x[0] in ("L", "D")))
        self.ret_summary[f] = rsum
        if final:
            entry_like = f.visibility in ("public", "external") or not self.callers.get(f)
            param_keys = {fi.key(p) for p in fi.params if fi.is_mem_var(p)}
            for x in sorted(exit_state):
                if x[0] != "D":
                    continue
                k = x[1]
                if k in returned:
                    continue
                if k in param_keys and not entry_like:
                    continue
                _, _, pth, site, used, link, rkey = x
                end = func_label(f)
                if f.view or f.pure:
                    # a copy that dies in a view/pure function cannot have been meant for storage
                    continue
                cand = self.a_candidates.setdefault((site, pth, rkey), {"used": set(), "link": set(), "end": set()})
                cand["used"].add(used)
                cand["link"].add(link)
                cand["end"].add("%s.%s" % end)

    def param_reads(self, fi, p):
        k = fi.key(p)
        reads = set()
        for n in fi.nodes:
            for ir in n.irs:
                if isinstance(ir, Member):
                    root, path = fi.chain(ir.lvalue)
                    if fi.is_mem_var(root) and fi.key(root) == k and ir.lvalue in fi.value_read_refs:
                        reads.add(path_str(path))
                elif isinstance(ir, (EventCall, HighLevelCall, SolidityCall)) and not isinstance(ir, LibraryCall):
                    args = getattr(ir, "arguments", None) or []
                    if any(fi.is_mem_var(a) and fi.key(a) == k for a in args):
                        reads.add("*")
                elif isinstance(ir, (InternalCall, LibraryCall)) and isinstance(ir.function, Function):
                    for i, a in enumerate(ir.arguments):
                        if fi.is_mem_var(a) and fi.key(a) == k:
                            s = self.param_summary.get(ir.function, {}).get(i)
                            if s is None:
                                if ir.function not in self.info:
                                    reads.add("*")
                            else:
                                reads |= set(s[3])
        return tuple(sorted(reads))

    @staticmethod
    def _mark_used(st, k, pth):
        out = set()
        for x in st:
            if x[0] in ("D", "C") and x[1] == k and not x[4]:
                fp = x[2]
                if pth == "*" or fp == pth or fp.startswith(pth + ".") or fp.startswith(pth + "[") \
                        or pth.startswith(fp + ".") or pth.startswith(fp + "["):
                    x = x[:4] + (True,) + x[5:]
            out.add(x)
        return out

    @staticmethod
    def _kill(st, k, kinds, pth=None):
        res = set()
        for x in st:
            if x[1] == k and x[0] in kinds:
                if pth is None:
                    continue
                fp = x[2] if x[0] in ("D", "C") else None
                if fp is not None and (fp == pth or fp.startswith(pth + ".") or fp.startswith(pth + "[")):
                    continue
            res.add(x)
        return res

    def _record_read(self, rkey, f, node):
        if rkey is None:
            return
        self.storage_reads.setdefault(rkey, set()).add(self.site(f, node))

    def transfer(self, f, fi, node, st, final):
        st = set(st)
        if any(is_revert_ir(ir) for ir in node.irs):
            return frozenset()
        for ir in node.irs:
            # ---- reads of memory fields (mark used) and storage field reads
            if isinstance(ir, (Member, Index)):
                root, path = fi.chain(ir.lvalue)
                is_val_read = ir.lvalue in fi.value_read_refs
                if fi.is_mem_var(root):
                    k = fi.key(root)
                    if is_val_read:
                        ps = path_str(path)
                        # a field of a copy loaded from storage counts as a storage read only while
                        # it still holds the loaded value (no pending local write to it)
                        if final and any(x[0] == "L" and x[1] == k and x[2].startswith("loaded") for x in st) \
                                and not any(x[0] in ("D", "C") and x[1] == k and (x[2] == ps or ps.startswith(x[2] + ".")
                                                                                 or x[2].startswith(ps + "."))
                                            for x in st):
                            self._record_read(self.readkey(fi, root, path, st), f, node)
                        st = self._mark_used(st, k, ps)
                elif fi.is_storage_root(root) and final and is_val_read:
                    self._record_read(self.readkey(fi, root, path, st), f, node)
                continue
            if isinstance(ir, Assignment):
                self._assign(f, fi, node, ir.lvalue, ir.rvalue, st)
                st = self._st
                continue
            if isinstance(ir, (Binary, Unary)) and isinstance(ir.lvalue, ReferenceVariable):
                self._field_write(f, fi, node, ir.lvalue, None, st)
                st = self._st
                continue
            if isinstance(ir, Delete):
                v = ir.variable if hasattr(ir, "variable") else None
                if isinstance(v, ReferenceVariable) and fi.storage_rooted(v):
                    st = self._kill_keys(st, self._written_keys(fi, v, True))
                elif isinstance(v, ReferenceVariable):
                    self._field_write(f, fi, node, v, None, st)
                    st = self._st
                elif fi.is_mem_var(v):
                    k = fi.key(v)
                    links = sorted((x[2], x[3]) for x in st if x[0] == "L" and x[1] == k)
                    stt = struct_of(v.type)
                    st = self._kill(st, k, ("D", "C"))
                    if links and stt is not None:
                        # `delete copy` clears only the memory copy, never the storage it came from
                        st.add(("D", k, "(delete)", self.site(f, node), False, links[0][0], stt.canonical_name + "."))
                continue
            if isinstance(ir, (InternalCall, LibraryCall)) and isinstance(ir.function, Function) \
                    and ir.function in self.info:
                g = ir.function
                st = self._kill_keys(st, self.wkeys.get(g, ()))
                psum = self.param_summary.get(g, {})
                for i, a in enumerate(ir.arguments):
                    if final and i in psum and not fi.is_mem_var(a) and not isinstance(a, Constant) \
                            and is_struct_type(getattr(a, "type", None)) and fi.storage_rooted(a):
                        # the callee reads fields of a copy of storage: those are storage reads
                        sname = struct_of(a.type).canonical_name
                        for r in psum[i][3]:
                            self._record_read(sname + "." + ("" if r == "*" else r.split(".")[0].split("[")[0]),
                                              f, node)
                    if final and i in psum and not fi.is_mem_var(a) and not isinstance(a, Constant) \
                            and is_tracked_type(getattr(a, "type", None)) and fi.storage_rooted(a) \
                            and i not in self.returned_params.get(g, ()) and not (f.view or f.pure):
                        # storage passed to a memory parameter: the callee works on a temporary copy
                        file, line, _c, _fn = self.site(f, node)
                        for d in psum[i][2]:
                            kind, pth, site, used, link, rkey = d
                            rk = rkey or ""
                            if not rk:
                                continue
                            cand = self.a_candidates.setdefault((site, pth, rk), {"used": set(), "link": set(),
                                                                                  "end": set()})
                            cand["used"].add(used)
                            cand["link"].add("copied from storage into memory parameter `%s` of %s() by call at %s:%d"
                                             % (g.parameters[i].name, g.name, file, line))
                            cand["end"].add("%s.%s" % func_label(f))
                    if not fi.is_mem_var(a):
                        continue
                    k = fi.key(a)
                    s = psum.get(i)
                    if s is None:
                        continue
                    kills, links, dirty, reads = s
                    for r in reads:
                        st = self._mark_used(st, k, r)
                    if kills and (links or any(x[0] == "L" for x in st if x[1] == k)):
                        # callee stored the whole copy on every path
                        st = self._kill(st, k, ("D", "C", "P"))
                    # link state BEFORE the call: a callee's own store and its conditional field
                    # writes may lie on different paths, so callee links must not promote them
                    linked = any(x[0] == "L" and x[1] == k for x in st)
                    prior = sorted((x[2], x[3]) for x in st if x[0] == "L" and x[1] == k)
                    for ln in links:
                        st.add(("L", k, ln, ""))
                    is_param = k[0] == 0
                    for d in dirty:
                        kind, pth, site, used, link, rkey = d
                        if kind == "D":
                            st.add(("D", k, pth, site, used, link, rkey))
                        else:
                            if linked:
                                ln, lk = prior[0]
                                st.add(("D", k, pth, site, used, ln, rkey or lk))
                            if is_param:
                                st.add(("C", k, pth, site, used, link, rkey))
                lv = ir.lvalue
                if lv is not None:
                    rs = self.ret_summary.get(g, {})
                    if fi.is_mem_var(lv):
                        self._apply_ret(fi, lv, rs.get(0, ()), st)
                        st = self._st
                    elif isinstance(lv, TupleVariable):
                        self._tuples = getattr(self, "_tuples", {})
                        self._tuples[(id(fi), lv.name)] = rs
                continue
            if isinstance(ir, Unpack):
                rs = getattr(self, "_tuples", {}).get((id(fi), ir.tuple.name), {})
                if fi.is_mem_var(ir.lvalue):
                    self._apply_ret(fi, ir.lvalue, rs.get(ir.index, ()), st)
                    st = self._st
                continue
            if isinstance(ir, (EventCall, HighLevelCall, SolidityCall, InternalCall, LibraryCall)):
                for a in (getattr(ir, "arguments", None) or []):
                    if fi.is_mem_var(a):
                        st = self._mark_used(st, fi.key(a), "*")
                lv = getattr(ir, "lvalue", None)
                if lv is not None and fi.is_mem_var(lv):
                    st = self._kill(st, fi.key(lv), ("D", "C", "L"))
                continue
            if isinstance(ir, Return):
                for v in ir.values:
                    if fi.is_mem_var(v):
                        st = self._mark_used(st, fi.key(v), "*")
                continue
            if isinstance(ir, TypeConversion):
                continue
            lv = getattr(ir, "lvalue", None)
            if lv is not None and fi.is_mem_var(lv):
                st = self._kill(st, fi.key(lv), ("D", "C", "L"))
        return frozenset(st)

    def readkey(self, fi, root, path, st):
        if path:
            kind, fname, key, base = path[-1]
            if kind == "member":
                return key
            if kind == "index":
                if len(path) >= 2 and path[-2][0] == "member":
                    return "IDX(" + (path[-2][2] or "?") + ")"
                if len(path) == 1:
                    if isinstance(root, StateVariable):
                        return "IDX(" + root.canonical_name + ")"
                    if fi.is_mem_var(root):
                        k = fi.key(root)
                        ks = sorted(x[3] for x in st if x[0] == "L" and x[1] == k and x[3])
                        if ks:
                            return "IDX(" + ks[0] + ")"
                    return None
        return None

    def _apply_ret(self, fi, v, facts, st):
        k = fi.key(v)
        st = self._kill(st, k, ("D", "C", "L", "P"))
        for x in facts:
            if x[0] == "L":
                st.add(("L", k) + tuple(x[1:]))
            elif x[0] == "D":
                st.add(("D", k) + tuple(x[1:]))
        self._st = st

    def _assign(self, f, fi, node, lv, rv, st):
        if fi.is_mem_var(lv) and not isinstance(lv, ReferenceVariable):
            k = fi.key(lv)
            if fi.is_mem_var(rv):
                kr = fi.key(rv)
                if kr == k:
                    self._st = st
                    return
                facts = [x for x in st if x[1] == kr]
                st = self._kill(st, k, ("D", "C", "L"))
                for x in facts:
                    st.add((x[0], k) + x[2:])
                self._st = st
                return
            st = self._kill(st, k, ("D", "C", "L"))
            if not isinstance(rv, Constant) and fi.storage_rooted(rv) and is_tracked_type(getattr(rv, "type", None)):
                file, line, _c, _f = self.site(f, node)
                st.add(("L", k, "loaded from storage (%s:%d)" % (file, line), fi.storage_key(rv) or ""))
            self._st = st
            return
        if isinstance(lv, ReferenceVariable) or (isinstance(lv, StateVariable) and fi.is_storage_root(lv)):
            # field / element store, or a whole state variable assigned (`stateStruct = copy`)
            self._field_write(f, fi, node, lv, rv, st)
            return
        self._st = st

    def _field_write(self, f, fi, node, lv, rv, st):
        root, path = fi.chain(lv)
        if fi.is_mem_var(root):
            k = fi.key(root)
            pth = path_str(path)
            # overwrite supersedes earlier pending writes to the same field
            st = self._kill(st, k, ("D", "C"), pth)
            site = self.site(f, node)
            rkey = self.readkey(fi, root, path, st)
            links = sorted((x[2], x[3]) for x in st if x[0] == "L" and x[1] == k)
            if links:
                st.add(("D", k, pth, site, False, links[0][0], rkey or ""))
            if k[0] == 0:
                st.add(("C", k, pth, site, False, "", rkey or ""))
            self._st = st
            return
        if fi.is_storage_root(root):
            # a direct storage write of the same field (whatever the source) is a write-back
            st = self._kill_keys(st, self._written_keys(fi, lv))
        if fi.is_storage_root(root) and rv is not None:
            if fi.is_mem_var(rv):
                kr = fi.key(rv)
                st = self._kill(st, kr, ("D", "C", "P"))
                file, line, _c, _f = self.site(f, node)
                st.add(("L", kr, "stored to storage (%s:%d)" % (file, line), fi.storage_key(lv) or ""))
            elif isinstance(rv, ReferenceVariable):
                r2, p2 = fi.chain(rv)
                if fi.is_mem_var(r2):
                    st = self._kill(st, fi.key(r2), ("D", "C"), path_str(p2))
        self._st = st

    @staticmethod
    def _kill_keys(st, keys):
        if not keys:
            return st
        out = set()
        for x in st:
            if x[0] in ("D", "C") and x[6] and (x[6] in keys or any(x[6].startswith(k) for k in keys if k.endswith("."))):
                continue
            out.add(x)
        return out

    def _written_keys(self, fi, lv, delete=False):
        """Storage field keys written by a store through ref lv (or deleted, for delete)."""
        keys = set()
        root, path = fi.chain(lv)
        if path and path[-1][0] == "member" and path[-1][2]:
            keys.add(path[-1][2])
        elif path and path[-1][0] == "index":
            k = self.readkey(fi, root, path, ())
            if k:
                keys.add(k)
        t = getattr(lv, "type", None)
        stt = struct_of(t)
        if stt is not None:
            # a whole-struct store or delete covers all fields of the struct
            keys.add(stt.canonical_name + ".")
        return keys

    def _compute_written_keys(self):
        direct = {}
        for f in self.funcs:
            fi = self.info[f]
            ks = set()
            for n in fi.nodes:
                for ir in n.irs:
                    lv = ir.variable if isinstance(ir, Delete) else getattr(ir, "lvalue", None)
                    if isinstance(lv, (ReferenceVariable, StateVariable)) and isinstance(ir, (Assignment, Binary, Unary, Delete)):
                        root, _ = fi.chain(lv)
                        if fi.is_storage_root(root):
                            ks |= self._written_keys(fi, lv, isinstance(ir, Delete))
            direct[f] = ks
        total = {f: set(v) for f, v in direct.items()}
        changed = True
        rounds = 0
        while changed and rounds < 50:
            changed = False
            rounds += 1
            for f in self.funcs:
                for n in f.nodes:
                    for ir in n.irs:
                        if isinstance(ir, (InternalCall, LibraryCall)) and ir.function in total:
                            add = total[ir.function] - total[f]
                            if add:
                                total[f] |= add
                                changed = True
        self.wkeys = {f: frozenset(v) for f, v in total.items()}

    def a_leads(self):
        leads = []
        for (site, pth, rkey), c in sorted(self.a_candidates.items()):
            file, line, cname, fname = site
            if not self.in_scope_file(file):
                continue
            if rkey and rkey.endswith("."):
                reads = set()
                for rk2, sites in self.storage_reads.items():
                    if rk2.startswith(rkey):
                        reads |= sites
            else:
                reads = set(self.storage_reads.get(rkey, ())) if rkey else set()
                if rkey and "." in rkey and not rkey.startswith("IDX("):
                    # whole-copy reads (copy of storage passed to an event/external call) cover every field
                    reads |= self.storage_reads.get(rkey.rsplit(".", 1)[0] + ".", set())
            if not reads:
                continue
            self.lost_sites.add((site, pth))
            other = [r for r in sorted(reads) if (r[2], r[3]) != (cname, fname)]
            conf = "high" if (c["used"] == {False} and other) else "medium"
            rd = sorted(reads)[0] if not other else other[0]
            link = sorted(c["link"])[0]
            ends = sorted(c["end"])
            ev = "memory value %s; .%s assigned here, not written back to storage before end of %s; %s read from storage at %s:%d (%s)%s" % (
                link, pth, ends[0] + ("" if len(ends) == 1 else " (+%d)" % (len(ends) - 1)), rkey, rd[0], rd[1],
                rd[3], "" if c["used"] == {False} else "; modified value is used locally")
            leads.append(dict(kind="a", contract=cname, function=fname, file=file, line=line, field=pth,
                              evidence=ev, confidence=conf))
        return leads

    # ------------------------------------------------------------------ kind (b)
    def run_b(self, include_init=True):
        field_reads = {}      # key -> set(sites) (non-init logic, in scope)
        field_writes = {}     # key -> set(funcs)
        struct_fields = {}    # canonical struct -> [fields]
        sstore_funcs = set()
        for cu in self.sl.compilation_units:
            for s in list(cu.structures_top_level) + [s for c in cu.contracts for s in c.structures_declared]:
                struct_fields[s.canonical_name] = [e.name for e in s.elems_ordered]
                self._structs = getattr(self, "_structs", {})
                self._structs[s.canonical_name] = s

        def all_fields(stype, acc, depth=0):
            if depth > 8 or stype is None:
                return
            for e in stype.elems_ordered:
                acc.add(stype.canonical_name + "." + e.name)
                t = e.type
                while isinstance(t, ArrayType):
                    t = t.type
                if is_struct_type(t):
                    all_fields(t.type, acc, depth + 1)

        sv_reads, sv_writes, sv_alias = {}, {}, set()
        for f in self.funcs:
            fi = self.info[f]
            rel = src_file(f, self.root)
            test = self.is_test_file(rel)
            origins = {}
            for n in fi.nodes:
                for ir in n.irs:
                    if isinstance(ir, Assignment) and fi.is_mem_var(ir.lvalue):
                        rv = ir.rvalue
                        k = fi.key(ir.lvalue)
                        if isinstance(rv, TemporaryVariable) and rv in self._tmp_origin(fi):
                            origins.setdefault(k, set()).add(self._tmp_origin(fi)[rv])
                        elif fi.is_mem_var(rv) and fi.key(rv) in [fi.key(p) for p in fi.params]:
                            origins.setdefault(k, set()).add("ext")
                        elif not fi.storage_rooted(rv) and not fi.is_mem_var(rv):
                            origins.setdefault(k, set()).add("ext")
            for p in fi.params:
                if fi.is_mem_var(p) or (is_tracked_type(p.type) and p.location == "calldata"):
                    origins.setdefault(fi.key(p), set()).add("ext")
            for n in fi.nodes:
                if n.type == NodeType.ASSEMBLY or any(isinstance(ir, SolidityCall) and ir.function.name.startswith("sstore")
                                                       for ir in n.irs):
                    asm = str(getattr(n, "inline_asm", "") or "")
                    if "sstore" in asm or any(isinstance(ir, SolidityCall) and ir.function.name.startswith("sstore")
                                              for ir in n.irs):
                        sstore_funcs.add(f)
                for ir in n.irs:
                    lv = getattr(ir, "lvalue", None)
                    if isinstance(ir, (Member, Index, Length)):
                        if ir.lvalue in fi.value_read_refs and not test:
                            root, path = fi.chain(ir.lvalue)
                            stor = fi.is_storage_root(root)
                            if stor and f not in self.init_ctx and self.fscope(f):
                                for kind, fname, key, _b in path:
                                    if kind == "member" and key:
                                        field_reads.setdefault(key, set()).add(self.site(f, n))
                        continue
                    if test:
                        continue
                    # a composite storage location bound to a storage pointer, passed to a call or
                    # returned as a storage reference may be written through that alias
                    bound = []
                    if isinstance(ir, Assignment) and isinstance(ir.lvalue, LocalVariable) and ir.lvalue.is_storage:
                        bound.append(ir.rvalue)
                    elif isinstance(ir, (InternalCall, LibraryCall, HighLevelCall, SolidityCall)):
                        bound.extend(getattr(ir, "arguments", None) or [])
                    elif isinstance(ir, Return):
                        bound.extend(ir.values)
                    for a in bound:
                        if isinstance(a, ReferenceVariable):
                            root, path = fi.chain(a)
                            if fi.is_storage_root(root):
                                for kind, fname, key, _b in path:
                                    if kind == "member" and key:
                                        field_writes.setdefault(key, set()).add(f)
                    if isinstance(ir, NewStructure):
                        s = ir.structure
                        for e, a in zip(s.elems_ordered, ir.arguments):
                            if isinstance(a, Constant) and str(a.value) in ("0", "False", "false", "", "0x"):
                                continue
                            field_writes.setdefault(s.canonical_name + "." + e.name, set()).add(f)
                    if isinstance(lv, ReferenceVariable) and not isinstance(ir, Delete):
                        root, path = fi.chain(lv)
                        if fi.is_storage_root(root) or (fi.is_mem_var(root)):
                            for kind, fname, key, _b in path:
                                if kind == "member" and key:
                                    if fi.is_mem_var(root):
                                        site = self.site(f, n)
                                        if (site, path_str(path)) in self.lost_sites:
                                            continue
                                    field_writes.setdefault(key, set()).add(f)
                        if fi.is_storage_root(root) and isinstance(ir, Assignment):
                            rv = ir.rvalue
                            st = struct_of(getattr(rv, "type", None))
                            if st is not None:
                                opaque = True
                                if fi.is_mem_var(rv):
                                    o = origins.get(fi.key(rv), set())
                                    opaque = "ext" in o
                                elif fi.storage_rooted(rv):
                                    opaque = False
                                if opaque:
                                    acc = set()
                                    all_fields(st, acc)
                                    for key in acc:
                                        field_writes.setdefault(key, set()).add(f)
                    # struct-typed state var assigned whole from opaque value
            # state variables
            for v in f.state_variables_read:
                if isinstance(v, StateVariable) and not test and f not in self.init_ctx and self.fscope(f):
                    sv_reads.setdefault(v, set()).add(f)
            if not test:
                for v in f.state_variables_written:
                    sv_writes.setdefault(v, set()).add(f)
                for n in fi.nodes:
                    for ir in n.irs:
                        if isinstance(ir, Assignment) and isinstance(ir.lvalue, LocalVariable) and ir.lvalue.is_storage:
                            root, _ = fi.chain(ir.rvalue)
                            if isinstance(root, StateVariable):
                                sv_alias.add(root)
                        if isinstance(ir, (InternalCall, LibraryCall, HighLevelCall)):
                            for a in (ir.arguments or []):
                                root, _ = fi.chain(a)
                                if isinstance(root, StateVariable):
                                    sv_alias.add(root)
        self._sstore_any_scope = any(self.fscope(f) for f in sstore_funcs)
        leads = []
        # struct fields
        for key in sorted(field_reads):
            sites = sorted(field_reads[key])
            writers = field_writes.get(key, set())
            sname, fname = key.rsplit(".", 1)
            if sname not in struct_fields or fname not in struct_fields[sname]:
                continue
            noninit = [w for w in writers if w not in self.init_ctx]
            if noninit:
                continue
            s0 = sites[0]
            if writers:
                if not include_init:
                    continue
                conf = "low"
                ev = "init-only: struct field %s read from storage at %d site(s) (first %s:%d) but written only in constructor/initialiser (%s)" % (
                    key, len(sites), s0[0], s0[1], ", ".join(sorted("%s.%s" % func_label(w) for w in writers))[:200])
            else:
                conf = "medium" if self._sstore_any_scope else "high"
                ev = "struct field %s read from storage at %d site(s) (first %s:%d) but never written (no field store, no non-default constructor value, no whole-struct store from external data)%s" % (
                    key, len(sites), s0[0], s0[1], "; assembly sstore present in scope" if self._sstore_any_scope else "")
            leads.append(dict(kind="b", contract=s0[2], function=s0[3], file=s0[0], line=s0[1], field=key,
                              evidence=ev, confidence=conf))
        # state variables
        for v in sorted(sv_reads, key=lambda v: v.canonical_name):
            if v.is_constant or v.is_immutable:
                continue
            rel = src_file(v, self.root)
            if not self.in_scope_file(rel):
                continue
            writers = sv_writes.get(v, set())
            noninit = [w for w in writers if w not in self.init_ctx]
            if noninit:
                continue
            has_init_value = v.expression is not None
            if v in sv_alias and not writers:
                continue
            readers = sorted(sv_reads[v], key=lambda f: (src_file(f, self.root), node_line(f), f.canonical_name))
            r0 = readers[0]
            if writers or has_init_value:
                if not include_init:
                    continue
                conf = "low"
                ev = "init-only: state variable %s read by %d function(s) (first %s) but set only %s" % (
                    v.canonical_name, len(readers), "%s.%s" % func_label(r0),
                    "at declaration" if not writers else "in constructor/initialiser (%s)" % ", ".join(
                        sorted("%s.%s" % func_label(w) for w in writers))[:200])
            else:
                conf = "high" if not (is_tracked_type(v.type) or self._sstore_any_scope) else "medium"
                ev = "state variable %s read by %d function(s) (first %s) but never written in any non-test code" % (
                    v.canonical_name, len(readers), "%s.%s" % func_label(r0))
            c = v.contract.name if getattr(v, "contract", None) is not None else ""
            leads.append(dict(kind="b", contract=c, function="", file=rel, line=node_line(v), field=v.canonical_name,
                              evidence=ev, confidence=conf))
        return leads

    def _tmp_origin(self, fi):
        cache = getattr(fi, "_tmp_origin", None)
        if cache is not None:
            return cache
        cache = {}
        for n in fi.nodes:
            for ir in n.irs:
                lv = getattr(ir, "lvalue", None)
                if not isinstance(lv, TemporaryVariable):
                    continue
                if isinstance(ir, NewStructure):
                    cache[lv] = "new"
                elif isinstance(ir, (InternalCall, LibraryCall)) and ir.function in self.info:
                    cache[lv] = "internal"
                elif isinstance(ir, (HighLevelCall, SolidityCall)):
                    cache[lv] = "ext"
        fi._tmp_origin = cache
        return cache


# ----------------------------------------------------------------------------- driver

def pick_solc(path):
    """Pick an installed solc-select binary satisfying the file's pragma (best effort)."""
    try:
        src = open(path, errors="replace").read()
    except OSError:
        return None
    m = re.search(r"pragma\s+solidity\s+([^;]+);", src)
    base = os.path.expanduser("~/.solc-select/artifacts")
    if not os.path.isdir(base):
        return None
    vers = []
    for d in os.listdir(base):
        mm = re.match(r"solc-(\d+)\.(\d+)\.(\d+)$", d)
        if mm and os.path.exists(os.path.join(base, d, d)):
            vers.append(tuple(int(x) for x in mm.groups()))
    vers.sort(reverse=True)
    if not m:
        return None
    cons = m.group(1).strip()

    def ok(v):
        for part in re.findall(r"(\^|~|>=|<=|>|<|=)?\s*(\d+)\.(\d+)(?:\.(\d+))?", cons):
            op, a, b, c = part
            w = (int(a), int(b), int(c or 0))
            if op == "^":
                if not (v >= w and v[:2] == w[:2] if w[0] == 0 else v >= w and v[0] == w[0]):
                    return False
            elif op == "~":
                if not (v >= w and v[:2] == w[:2]):
                    return False
            elif op == ">=":
                if v < w:
                    return False
            elif op == ">":
                if v <= w:
                    return False
            elif op == "<=":
                if v > w:
                    return False
            elif op == "<":
                if v >= w:
                    return False
            else:
                if v != w:
                    return False
        return True

    for v in vers:
        if ok(v):
            n = "solc-%d.%d.%d" % v
            return os.path.join(base, n, n)
    return None


def default_scope(root):
    cfg = os.path.join(root, "foundry.toml")
    if os.path.exists(cfg):
        m = re.search(r"^\s*src\s*=\s*['\"]([^'\"]+)['\"]", open(cfg).read(), re.M)
        if m:
            return [m.group(1).strip("./") or "."]
    for d in ("contracts", "src"):
        if os.path.isdir(os.path.join(root, d)):
            return [d]
    return []


def load(target, solc=None):
    env_path = os.path.expanduser("~/.foundry/bin")
    if env_path not in os.environ.get("PATH", ""):
        os.environ["PATH"] = env_path + os.pathsep + os.environ.get("PATH", "")
    kwargs = dict(disable_solc_warnings=True)
    if os.path.isfile(target):
        s = solc or pick_solc(target)
        if s:
            kwargs["solc"] = s
        root = os.path.dirname(os.path.abspath(target))
        return Slither(os.path.abspath(target), **kwargs), root, [os.path.basename(target)]
    root = os.path.abspath(target)
    # Everything is compiled with forge (Slither's foundry platform). A Hardhat (or plain)
    # directory without foundry.toml is compiled through a temporary shim directory that
    # symlinks the project's top-level entries and adds a minimal foundry.toml (src = contracts/
    # or src/, libs = node_modules/lib, optimizer on), so no Node toolchain is needed and the
    # project itself is not modified. Foundry projects are compiled in place (forge's own out/).
    kwargs["compile_force_framework"] = "foundry"
    if not os.path.exists(os.path.join(root, "foundry.toml")):
        import tempfile
        src = (default_scope(root) or ["contracts"])[0]
        libs = [d for d in ("node_modules", "lib") if os.path.isdir(os.path.join(root, d))]
        tmp = tempfile.mkdtemp(prefix="lw1-")
        _TMPDIRS.append(tmp)
        for e in sorted(os.listdir(root)):
            if e in ("out", "cache", "artifacts", "crytic-export", ".git", "foundry.toml"):
                continue
            os.symlink(os.path.join(root, e), os.path.join(tmp, e))
        with open(os.path.join(tmp, "foundry.toml"), "w") as fh:
            fh.write("[profile.default]\nsrc = %s\nout = 'out'\ncache_path = 'cache'\noptimizer = true\nlibs = %s\n"
                     % (json.dumps(src), json.dumps(libs)))
        return _slither_or_explain(tmp, kwargs), (tmp, os.path.realpath(root)), None
    return _slither_or_explain(root, kwargs), root, None


def _slither_or_explain(path, kwargs):
    try:
        return Slither(path, **kwargs)
    except Exception as e:  # compilation failed: show forge's own error, then stop
        sys.stderr.write("[lost_write] compilation failed: %s\n" % str(e).strip().splitlines()[-1][:300])
        try:
            r = subprocess.run(["forge", "build", "--root", path], capture_output=True, text=True, timeout=600)
            sys.stderr.write("\n".join((r.stdout + r.stderr).strip().splitlines()[-15:]) + "\n")
        except Exception:
            pass
        _cleanup()
        sys.exit(3)


_TMPDIRS = []


def _cleanup():
    for t in _TMPDIRS:
        shutil.rmtree(t, ignore_errors=True)


def main(argv=None):
    import argparse
    ap = argparse.ArgumentParser(description="Lost-write (LW-1) static leads for Solidity")
    ap.add_argument("target", help="Foundry/Hardhat project directory or a single .sol file")
    ap.add_argument("--out", help="write JSON leads to this file instead of stdout")
    ap.add_argument("--scope", action="append", help="in-scope directory relative to the project (repeatable)")
    ap.add_argument("--solc", help="solc binary for single-file mode")
    ap.add_argument("--no-init-only", action="store_true", help="omit init-only (low) kind-b leads")
    a = ap.parse_args(argv)
    try:
        return _main(a)
    finally:
        _cleanup()


def _main(a):
    sl, root, file_scope = load(a.target, a.solc)
    scope = a.scope or file_scope or default_scope(root[0] if isinstance(root, tuple) else root)
    an = Analyzer(sl, root, [s.strip("/") for s in scope])
    files = sorted({src_file(f, root) for f in an.funcs if an.fscope(f)})
    nlines = 0
    for fn in files:
        try:
            with open(os.path.join(root[0] if isinstance(root, tuple) else root, fn), errors="replace") as fh:
                nlines += sum(1 for _ in fh)
        except OSError:
            pass
    sys.stderr.write("[lost_write] scope %s: %d files with code, %d lines; %d functions analysed (%d in scope)\n"
                     % (",".join(scope), len(files), nlines, len(an.funcs), sum(1 for f in an.funcs if an.fscope(f))))
    an.run_a()
    leads = an.a_leads()
    leads += an.run_b(include_init=not a.no_init_only)
    uniq = {}
    for l in leads:
        k = (l["kind"], l["file"], l["line"], l["field"], l["contract"], l["function"])
        if k not in uniq:
            uniq[k] = l
    leads = [uniq[k] for k in sorted(uniq, key=lambda k: (k[0], k[1], k[2], k[3], k[4], k[5]))]
    out = []
    for l in leads:
        h = hashlib.sha1(("%s|%s|%s|%s|%s|%s" % (l["kind"], l["file"], l["line"], l["field"], l["contract"],
                                                   l["function"])).encode()).hexdigest()[:10]
        out.append({"id": "LW1-%s-%s" % (l["kind"], h), "kind": l["kind"], "contract": l["contract"],
                    "function": l["function"], "file": l["file"], "line": l["line"], "field": l["field"],
                    "evidence": l["evidence"], "confidence": l["confidence"]})
    text = json.dumps(out, indent=1, sort_keys=False) + "\n"
    if a.out:
        with open(a.out, "w") as fh:
            fh.write(text)
        sys.stderr.write("[lost_write] %d leads -> %s\n" % (len(out), a.out))
    else:
        sys.stdout.write(text)
    return 0


if __name__ == "__main__":
    sys.exit(main())
