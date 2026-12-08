"""Run under slither's python. Extract contract/function model + money map (data-dependency of value transfers).
Usage: python slither_extract.py <workspace> <scope.json> <out.json>
Implements the 'map money paths before hunting' method (Wake Arena-style) deterministically."""
import sys, json, re
from slither import Slither
from slither.analyses.data_dependency.data_dependency import is_dependent, get_dependencies
from slither.slithir.operations import HighLevelCall, LowLevelCall, Transfer, Send, InternalCall, LibraryCall
from slither.core.declarations import SolidityVariableComposed

ws, scope_p, out_p = sys.argv[1], sys.argv[2], sys.argv[3]
scope = set(json.load(open(scope_p)))
import os
_fw = {"compile_force_framework": "foundry"} if os.path.exists(os.path.join(ws, "foundry.toml")) else {}   # v1.7: a stray hardhat config must not win over foundry.toml
sl = Slither(ws, ignore_compile=True, **_fw)

TOKEN_OUT = {"transfer", "safeTransfer", "send", "sendValue", "safeTransferETH", "transferETH"}
TOKEN_IN = {"transferFrom", "safeTransferFrom"}
MINTBURN = {"mint", "burn", "_mint", "_burn", "burnFrom"}

def rel(sm):
    try: return sm.filename.relative
    except Exception: return str(sm)

def short(v):
    try: return f"{v.contract.name}.{v.name}" if hasattr(v, "contract") and v.contract else str(v)
    except Exception: return str(v)

def elem_type(t):
    s = str(t)
    return s if re.fullmatch(r"(u?int\d*|address|bool|bytes\d+|bytes|string)", s) else None

def ext_calls(fn):
    out = set()
    try:
        for x in fn.all_high_level_calls():
            if isinstance(x, tuple):
                c0, f0 = x[0], x[1]
                out.add(f"{getattr(c0,'name',c0)}.{getattr(f0,'name',getattr(f0,'function_name',f0))}")
            else:
                out.add(f"{getattr(x,'destination','?')}.{getattr(x,'function_name','?')}")
    except Exception as ex:
        out.add("err:" + str(ex)[:60])
    return sorted(out)[:40]

contracts, money = [], []
for c in sl.contracts:
    f = rel(c.source_mapping)
    in_scope = f.lstrip("./") in scope
    if not in_scope: continue
    ctor = c.constructor
    cinfo = {"name": c.name, "file": f, "kind": c.contract_kind if hasattr(c, "contract_kind") else ("interface" if c.is_interface else "library" if c.is_library else "contract"),
             "abstract": bool(getattr(c, "is_abstract", False)), "interface": c.is_interface, "library": c.is_library,
             "ctor_params": [[p.name, str(p.type)] for p in ctor.parameters] if ctor else [],
             "inherits": [b.name for b in c.inheritance], "functions": [], "state_vars": [v.name for v in c.state_variables_declared]}
    for fn in c.functions_entry_points if not c.is_library else c.functions:
        if fn.is_constructor or fn.contract_declarer.is_interface: continue
        try:
            vis, view = fn.visibility, (fn.view or fn.pure)
            params = [[p.name, str(p.type)] for p in fn.parameters]
            flows = []
            for node in fn.all_nodes() if hasattr(fn, "all_nodes") else fn.nodes:
                for ir in node.irs:
                    kind = None; amount = None; callee = None
                    if isinstance(ir, (Transfer, Send)):
                        kind = "eth_out"; amount = ir.call_value
                    elif isinstance(ir, LowLevelCall) and ir.call_value is not None:
                        kind = "eth_out"; amount = ir.call_value
                    elif isinstance(ir, LowLevelCall) and str(getattr(ir.destination, "name", ir.destination)) not in ("this",) \
                            and not str(ir.destination).startswith("0x"):
                        # v1.3: raw call to a variable target with no value can still move custodied assets
                        # (Megapot H-01: _bridgeDetails.to.call(_bridgeDetails.data) was invisible to the map)
                        kind = "raw_call"; amount = ir.destination; callee = str(ir.function_name)
                    elif isinstance(ir, (HighLevelCall, LibraryCall)):
                        n = str(ir.function_name)
                        callee = n
                        if n in TOKEN_OUT: kind = "token_out"; amount = ir.arguments[-1] if ir.arguments else None
                        elif n in TOKEN_IN: kind = "token_in"; amount = ir.arguments[-1] if ir.arguments else None
                        elif n in MINTBURN: kind = "mint_burn"; amount = ir.arguments[-1] if ir.arguments else None
                    elif isinstance(ir, InternalCall) and str(getattr(ir.function, "name", "")) in MINTBURN | {"_safeTransfer", "_transfer"}:
                        kind = "internal_" + str(ir.function.name); amount = ir.arguments[-1] if ir.arguments else None
                    if kind:
                        deps = []
                        if amount is not None:
                            try:
                                # v1.3: the amount's data flow lives in the function that holds the node (often an
                                # internal helper), not the entry point: evaluate in node.function's context too.
                                # (Before: context=fn only -> empty column on 93/96 Brix rows.)
                                for ctx in {fn, node.function}:
                                    for sv in c.state_variables:
                                        if is_dependent(amount, sv, ctx): deps.append(sv.name)
                                    for p in list(fn.parameters) + list(getattr(node.function, "parameters", [])):
                                        try:
                                            if is_dependent(amount, p, ctx): deps.append("param:" + p.name)
                                        except Exception: pass
                            except Exception: pass
                        flows.append({"kind": kind, "callee": callee, "line": node.source_mapping.lines[0] if node.source_mapping.lines else None,
                                      "fn_node_in": node.function.name, "amount_depends_on": sorted(set(deps))})
            sender_checked = any("msg.sender" in str(n.expression or "") and ("require" in str(n.expression or "") or n.is_conditional()) for n in fn.nodes) or bool(fn.modifiers)
            fi = {"name": fn.name, "signature": fn.solidity_signature, "visibility": vis, "view": bool(view), "payable": fn.payable,
                  "params": params, "elementary_params": all(elem_type(p[1]) for p in params),
                  "modifiers": [m.name for m in fn.modifiers], "access_controlled": sender_checked,
                  "writes": sorted({v.name for v in fn.all_state_variables_written()}),
                  "reads": sorted({v.name for v in fn.all_state_variables_read()})[:60],
                  "calls_external": ext_calls(fn),
                  "calls_internal": sorted({getattr(x, "name", str(x)) for x in fn.all_internal_calls()})[:60],
                  "money_flows": flows,
                  "line": fn.source_mapping.lines[0] if fn.source_mapping.lines else None, "file": rel(fn.source_mapping)}
            cinfo["functions"].append(fi)
            if flows and vis in ("public", "external") and not view:
                money.append({"contract": c.name, "function": fn.name, "signature": fn.solidity_signature, "file": fi["file"], "line": fi["line"],
                              "access_controlled": sender_checked, "flows": flows, "state_written": fi["writes"],
                              "amount_state_deps": sorted({d for fl in flows for d in fl["amount_depends_on"] if not d.startswith("param:")}),
                              # v1.3: internal functions holding the value moves (e.g. Megapot _bridgeFunds), and whether
                              # the entry point is inherited from an out-of-scope library (OZ etc.) -> folded in the map
                              "via_internal": sorted({fl["fn_node_in"] for fl in flows} - {fn.name}),
                              "declared_in": fn.contract_declarer.name,
                              "inherited_lib": rel(fn.contract_declarer.source_mapping).lstrip("./") not in scope})
        except Exception as ex:
            cinfo["functions"].append({"name": fn.name, "error": str(ex)[:200]})
    contracts.append(cinfo)

# state variables that feed money amounts, and which public functions write them (cross-function money paths)
feeders = {}
for m in money:
    for sv in m["amount_state_deps"]:
        feeders.setdefault(f"{m['contract']}.{sv}", set())
for c in contracts:
    for fn in c["functions"]:
        for w in fn.get("writes", []):
            k = f"{c['name']}.{w}"
            if k in feeders and fn.get("visibility") in ("public", "external") and not fn.get("view"):
                feeders[k].add(fn["name"])
json.dump({"contracts": contracts, "money_functions": money,
           "money_state_writers": {k: sorted(v) for k, v in feeders.items()}}, open(out_p, "w"), indent=1)
print(f"contracts={len(contracts)} money_functions={len(money)} money_state_vars={len(feeders)}")
