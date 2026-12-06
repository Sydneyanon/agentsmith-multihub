"""SCOUT-1 project map: the Slither half. Runs INSIDE the C4 sandbox with the tools image's own Python (Slither 0.11.3), started by
scripts/scout/build-map.mts through the verified runner; never run by hand.

    <image>/venv/bin/python3 -I __scout_facts.py __scout_config.json   (cwd = the read-only materialised closure; copied there under those names)

<config.json>: {"entry": source unit to compile (a generated file importing every in-scope file), "solc": path of the pinned solc,
"remappings": ["prefix=target", ...], "solc_args": "...", "scope": [in-scope source units]}.

The closure is copied to the sandbox workspace (crytic-compile writes beside its input), compiled once, and FACTS are printed as one
JSON document on stdout. Facts only: what the compiler and Slither's IR say the code does. No detector is run and nothing here is an
opinion about bugs. Every list is capped so the map stays small; a cap that cut something is recorded in the output ("truncated").
"""
import json
import os
import re
import shutil
import sys

CFG = json.load(open(sys.argv[1]))
WORK = "/agentsmith-work/p"
shutil.copytree(".", WORK, ignore=shutil.ignore_patterns("__scout_facts.py", "__scout_config.json"))
os.chdir(WORK)

from slither import Slither  # noqa: E402
from slither.core.cfg.node import NodeType  # noqa: E402
from slither.core.declarations import Contract, Function, SolidityVariableComposed  # noqa: E402
from slither.slithir.operations import (HighLevelCall, InternalCall, LibraryCall, LowLevelCall, NewContract, Send,  # noqa: E402
                                        SolidityCall, Transfer)

VALUE_NAMES = {"transfer", "transferFrom", "safeTransfer", "safeTransferFrom", "safeTransferETH", "sendValue", "mint", "burn",
               "burnFrom", "safeMint", "approve", "safeApprove", "safeIncreaseAllowance", "safeDecreaseAllowance", "increaseAllowance",
               "deposit", "withdraw", "redeem", "permit"}
INTERNAL_VALUE = {"_mint", "_burn", "_transfer", "_safeMint", "_safeTransfer", "_transferFrom", "_approve", "_spendAllowance",
                  "safeTransfer", "safeTransferFrom", "safeTransferETH", "_safeTransferETH", "sendValue", "_sendValue"}
PRICE_NAMES = {"latestRoundData", "latestAnswer", "getRoundData", "latestTimestamp", "getReserves", "slot0", "observe", "consult",
               "getPrice", "price", "getUnderlyingPrice", "getAmountsOut", "getAmountsIn", "getAmountOut", "getAmountIn", "quote",
               "pricePerShare", "getPricePerFullShare", "exchangeRate", "exchangeRateStored", "exchangeRateCurrent", "totalAssets",
               "convertToAssets", "convertToShares", "previewDeposit", "previewMint", "previewRedeem", "previewWithdraw",
               "get_virtual_price", "get_dy", "getRate", "peek", "read", "current", "twap", "getTwap", "getAssetPrice"}
# Slither's SSA pass can fail on valid code (an AssertionError in slithir/utils/ssa.py `last_name`). The facts below use the plain IR,
# not SSA, so a contract whose SSA conversion fails is kept: the failure is caught here and recorded in the output (`ssa_failed`).
SSA_FAILED = []


def _guard(name):
    orig = getattr(Contract, name)

    def wrapped(self, *a, **k):
        try:
            return orig(self, *a, **k)
        except Exception as e:  # recorded, never silent
            SSA_FAILED.append(f"{self.name}.{name}: {type(e).__name__}")
    setattr(Contract, name, wrapped)


for _n in ("convert_expression_to_slithir_ssa", "fix_phi", "update_read_write_using_ssa"):
    _guard(_n)
CAP = 12
ROLE_CONST = re.compile(r"\b[A-Z][A-Z0-9_]{2,}\b")
scope = set(CFG["scope"])
truncated = []


def short(x, n=90):
    s = re.sub(r"\s+", " ", str(x)).strip()
    return s if len(s) <= n else s[: n - 1] + "…"


def lines_of(obj):
    ls = list(getattr(obj.source_mapping, "lines", []) or [])
    return [min(ls), max(ls)] if ls else None


def file_of(obj):
    try:
        return obj.source_mapping.filename.relative
    except Exception:
        return None


def capped(lst, what):
    out = []
    for x in lst:
        if x not in out:
            out.append(x)
    if len(out) > CAP:
        truncated.append(what)
        out = out[:CAP] + [f"+{len(out) - CAP} more"]
    return out


def dest_name(ir):
    """the call target as written; a compiler temporary (`TMP_n`, e.g. `IERC20(x)`) is named by its type"""
    d = getattr(ir, "destination", None)
    n = getattr(d, "name", None) or short(d, 40)
    if re.fullmatch(r"(TMP|REF)_\d+", n or ""):
        t = getattr(getattr(d, "type", None), "type", None)
        n = f"{getattr(t, 'name', None) or short(getattr(d, 'type', '?'), 30)}(…)"
    return n


def clean(expr, n=90):
    """a condition or statement as source-like text: `require(bool,string)(a == b,msg)` -> `require(a == b)`"""
    s = short(expr, 400)
    s = re.sub(r"\b(require|assert)\(bool(?:,string)?\)\(", r"\1(", s)
    s = re.sub(r"\b(revert)\(string\)\(", r"\1(", s)
    s = re.sub(r",[^,()]*\)$", ")", s) if s.startswith("require(") and s.count(",") else s
    return short(s, n)


ID_CALL = re.compile(r"role|auth|owner|admin|allow|white|black|block|operator|manager|govern|guardian|keeper|minter|approved|trusted|"
                     r"isContract|valid|signer|member", re.I)


def is_identity_check(node):
    """a condition about WHO the caller is: msg.sender compared with something, or passed to a role/allow-list style call"""
    e = str(node.expression)
    if re.search(r"(msg\.sender|_msgSender\(\))\s*[!=]=|[!=]=\s*(msg\.sender|_msgSender\(\))", e):
        return True
    return any(ID_CALL.search(m.group(1)) for m in re.finditer(r"\.?([A-Za-z_]\w*)\([^()]*(\bmsg\.sender\b|_msgSender\(\))", e))


def reverts_after(node):
    """an `if` whose taken branch reverts (`if (x) revert E();`): a guard written without require"""
    for son in node.sons[:2]:
        for n in [son] + list(son.sons[:1]):
            if n.type == NodeType.THROW or any(isinstance(ir, SolidityCall) and ir.function.name.startswith("revert") for ir in n.irs):
                return True
    return False


def is_privileged(node):
    """an identity check against contract STATE (an address variable, a role or allow-list mapping, a role constant): a role"""
    e = str(node.expression)
    if re.search(r"(?<![\w.])!\s*\w", e) and not re.search(r"[!=]=", e):
        return False  # a deny-list (`require(!isBlocked(msg.sender))`) is not a role
    if re.search(r"\b(owner|admin|governance|guardian|manager|operator|keeper|controller|treasury|minter|pauser)\w*\(\)", e, re.I):
        return True
    sv = node.state_variables_read
    if any(ROLE_CONST.search(v.name) and v.is_constant for v in sv):
        return True
    for v in sv:
        t = str(v.type)
        if t in ("address", "address payable") or re.fullmatch(r"mapping\(address => bool\)", t) or "Role" in t:
            return True
    return False


def own_facts(f):
    """facts from one function's own nodes (not its callees)"""
    calls, moves, prices, internal, uses, loops, unchecked = [], [], [], [], set(), [], 0
    params = {p.name for p in f.parameters}
    for node in f.nodes:
        if getattr(getattr(node, "scope", None), "is_checked", True) is False:
            unchecked += 1
        if node.type == NodeType.IFLOOP:
            reads = {getattr(v, "name", "") for v in node.variables_read}
            expr = short(node.expression, 70) if node.expression is not None else "?"
            bound = sorted(reads & params)
            st = sorted({v.name for v in node.state_variables_read})
            loops.append(f"L{node.source_mapping.lines[0] if node.source_mapping.lines else '?'} `{clean(node.expression, 60) if node.expression is not None else '?'}`"
                         + (f" (bound reads param {', '.join(bound)})" if bound else "")
                         + (f" (reads storage {', '.join(st)})" if st else ""))
        for ir in node.irs:
            if isinstance(ir, LowLevelCall):
                kind = ir.function_name
                val = getattr(ir, "call_value", None)
                calls.append(f"{dest_name(ir)}.{kind}" + ("{value}" if val is not None else ""))
                if kind == "delegatecall":
                    uses.add("delegatecall")
                if val is not None:
                    moves.append("ETH: " + clean(node.expression))
            elif isinstance(ir, LibraryCall):
                fn = str(ir.function_name)
                lib = getattr(ir.destination, "name", str(ir.destination))
                args = ", ".join(short(a, 25) for a in ir.arguments)
                if fn in VALUE_NAMES:
                    moves.append(clean(node.expression))
                elif fn in PRICE_NAMES:
                    prices.append(f"{lib}.{fn}")
            elif isinstance(ir, HighLevelCall):
                fn = str(ir.function_name)
                tgt = dest_name(ir)
                tcontract = getattr(getattr(ir.destination, "type", None), "type", None)
                tname = getattr(tcontract, "name", None)
                label = f"{tgt}" + (f":{tname}" if tname and tname != tgt else "") + f".{fn}"
                calls.append(label + ("{value}" if getattr(ir, "call_value", None) is not None else ""))
                args = ", ".join(short(a, 25) for a in ir.arguments)
                if fn in VALUE_NAMES:
                    moves.append(clean(node.expression))
                if getattr(ir, "call_value", None) is not None:
                    moves.append("ETH: " + clean(node.expression))
                if fn in PRICE_NAMES or (fn == "balanceOf" and "this" in args) or fn == "totalSupply":
                    prices.append(f"{tgt}.{fn}" + (f"({args})" if fn == "balanceOf" else ""))
            elif isinstance(ir, (Transfer, Send)):
                moves.append("ETH: " + clean(node.expression))
            elif isinstance(ir, InternalCall):
                fn = getattr(ir.function, "name", None) or str(ir.function_name)
                internal.append(fn)
                if fn in INTERNAL_VALUE:
                    moves.append(clean(node.expression))
            elif isinstance(ir, SolidityCall):
                n = ir.function.name
                if n.startswith("ecrecover"):
                    uses.add("ecrecover")
                elif n.startswith("selfdestruct") or n.startswith("suicide"):
                    uses.add("selfdestruct")
                elif n.startswith("abi.encodePacked"):
                    uses.add("abi.encodePacked")
            elif isinstance(ir, NewContract):
                uses.add("create2" if getattr(ir, "call_salt", None) is not None else "new contract")
        for v in node.solidity_variables_read:
            if v.name in ("tx.origin", "block.timestamp", "block.number"):
                uses.add(v.name)
    if f.contains_assembly:
        uses.add("assembly")
    return {"calls": calls, "moves": moves, "prices": prices, "internal": internal, "uses": uses, "loops": loops, "unchecked": unchecked}


def guards(f, privileged_only=False):
    """identity conditions on the caller (require/if/assert reading msg.sender), in the function, its modifiers and its helpers"""
    out = []
    seen = set()

    def visit(g, depth):
        if id(g) in seen or depth > 4:
            return
        seen.add(id(g))
        for node in g.nodes:
            if node.expression is None:
                continue
            if not (node.contains_require_or_assert() or (node.type == NodeType.IF and reverts_after(node))):
                continue
            reads_sender = any(getattr(v, "name", "") == "msg.sender" for v in node.solidity_variables_read) or "_msgSender()" in str(node.expression)
            if reads_sender and is_identity_check(node):
                if privileged_only and not is_privileged(node):
                    continue
                where = "" if g is f else f" [{g.name}]"
                out.append(clean(node.expression, 80) + where)
        for c in list(getattr(g, "modifiers", [])) + [getattr(ir, "function", None) for n in g.nodes for ir in n.irs if isinstance(ir, InternalCall)]:
            if isinstance(c, Function):
                visit(c, depth + 1)

    visit(f, 0)
    return out


def var_fact(v):
    t = short(v.type, 50)
    flags = [x for x, on in (("constant", v.is_constant), ("immutable", getattr(v, "is_immutable", False))) if on]
    return f"{v.visibility} {t} {v.name}" + (f" ({', '.join(flags)})" if flags else "")


def caller_of(f, gs):
    if f.visibility not in ("public", "external") or f.is_constructor:
        return None
    mods = [m.name for m in f.modifiers]
    if not gs and not mods:
        return "anyone"
    return "; ".join([*(f"modifier {m}" for m in mods), *gs]) or "anyone"


def main():
    sl = Slither(CFG["entry"], solc=CFG["solc"], solc_remaps=CFG["remappings"] or None, solc_args=CFG["solc_args"] or None)
    contracts, roles = [], {}
    all_c = [c for c in sl.contracts if file_of(c) in scope]
    derived = {c.name: [d.name for d in all_c if c in d.inheritance] for c in all_c}
    for c in sorted(all_c, key=lambda c: (file_of(c), lines_of(c) or [0])):
        kind = "interface" if c.is_interface else "library" if c.is_library else ("abstract" if not c.is_fully_implemented else "contract")
        entry = {"name": c.name, "kind": kind, "file": file_of(c), "lines": lines_of(c),
                 "inherits": [x.name for x in c.inheritance], "inherited_by": derived.get(c.name, []),
                 "state": [var_fact(v) for v in c.state_variables_declared], "modifiers": [], "functions": [], "entry_points": []}
        for m in c.modifiers_declared:
            gs = guards(m)
            entry["modifiers"].append({"name": m.name, "lines": lines_of(m), "checks": capped(gs, f"{c.name}.{m.name} checks"),
                                       "writes": [v.name for v in m.state_variables_written]})
        if kind == "interface":
            entry["functions"] = [{"sig": f.full_name} for f in c.functions_declared]
            contracts.append(entry)
            continue
        for f in c.functions_declared:
            if f.is_shadowed or f.name.startswith("slitherConstructor"):
                continue
            of = own_facts(f)
            gs = guards(f) if f.visibility in ("public", "external") else []
            fe = {"sig": f.full_name, "lines": lines_of(f), "visibility": f.visibility,
                  "mutability": "payable" if f.payable else "view" if f.view else "pure" if f.pure else "",
                  "kind": "constructor" if f.is_constructor else "fallback" if f.is_fallback else "receive" if f.is_receive else "",
                  "modifiers": [m.name for m in f.modifiers], "caller": caller_of(f, capped(gs, f"{c.name}.{f.name} guards")),
                  "writes": capped(sorted({v.name for v in f.state_variables_written}), f"{c.name}.{f.name} writes"),
                  "calls": capped(of["calls"], f"{c.name}.{f.name} calls"), "moves": capped(of["moves"], f"{c.name}.{f.name} moves"),
                  "prices": capped(of["prices"], f"{c.name}.{f.name} prices"), "loops": capped(of["loops"], f"{c.name}.{f.name} loops"),
                  "unchecked": of["unchecked"], "uses": sorted(of["uses"]),
                  "internal": capped(sorted(set(of["internal"]) - {"require(bool)", "require(bool,string)"}), f"{c.name}.{f.name} internal")}
            if f.visibility in ("public", "external") and not f.view and not f.pure:
                # what the entry point reaches through internal helpers and modifiers (transitive, own contract's view of the code)
                reach_w, reach_c, reach_m, reach_u = set(), [], [], set()
                for g in f.all_internal_calls():
                    g = getattr(g, "function", g)
                    if isinstance(g, Function) and g is not f:
                        o = own_facts(g)
                        reach_c += o["calls"]
                        reach_m += o["moves"]
                        reach_w |= {v.name for v in g.state_variables_written}
                        reach_u |= o["uses"] | ({"assembly"} if g.contains_assembly else set())
                fe["reach_writes"] = capped(sorted(reach_w - set(fe["writes"])), f"{c.name}.{f.name} reach_writes")
                fe["reach_calls"] = capped([x for x in reach_c if x not in fe["calls"]], f"{c.name}.{f.name} reach_calls")
                fe["reach_moves"] = capped([x for x in reach_m if x not in fe["moves"]], f"{c.name}.{f.name} reach_moves")
                fe["reach_uses"] = sorted(reach_u - set(fe["uses"]) - {"block.number", "abi.encodePacked"})
                if fe["caller"] is not None:
                    # a role is keyed by the modifier that carries it (`modifier onlyOwner: owner() == _msgSender()`), else by the check
                    mod_checks = {}
                    for m in f.modifiers:
                        mc = guards(m, privileged_only=True)
                        if mc or (m.name.lower().startswith(("only", "auth")) and not re.search(r"valid|config|initiali|state|when|not", m.name, re.I)):
                            mod_checks[m.name] = mc
                    keys = [f"modifier {m}" + (f": {re.sub(r'[\s]*\[[^\]]*\]$', '', mc[0])}" if mc else "") for m, mc in mod_checks.items()]
                    inside = {re.sub(r"\s*\[[^\]]*\]$", "", g) for mc in mod_checks.values() for g in mc}
                    for g in guards(f, privileged_only=True):
                        k = re.sub(r"\s*\[[^\]]*\]$", "", g)
                        if k not in inside:
                            keys.append(k)
                    for key in keys:
                        roles.setdefault(key, {"functions": [], "writes": set()})
                        roles[key]["functions"].append(f"{c.name}.{f.name}")
                        roles[key]["writes"] |= set(fe["writes"]) | set(fe["reach_writes"])
            entry["functions"].append(fe)
        if kind == "contract" and not entry["inherited_by"]:
            entry["entry_points"] = sorted({f"{f.name}@{f.contract_declarer.name}" for f in c.functions_entry_points
                                            if f.contract_declarer is not c and not f.view and not f.pure
                                            and not f.is_constructor})
        contracts.append(entry)
    print(json.dumps({"schema": "agentsmith-scout-facts/1", "contracts": contracts,
                      "roles": [{"guard": k, "functions": sorted(set(v["functions"])), "writes": sorted(v["writes"])} for k, v in sorted(roles.items())],
                      "truncated": truncated, "ssa_failed": SSA_FAILED}))


main()
