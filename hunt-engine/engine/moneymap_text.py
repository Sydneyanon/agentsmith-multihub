"""v1.7 fallback money map, used when Slither cannot analyse the project (Wildcat: 'dynamic functions to libraries').
Text only: every external/public function in a scope file whose body, or an internal function it calls in the same
file, moves value. Coarser than the Slither map (no data dependency), but never empty."""
import re
from pathlib import Path
OUT = r"\b(safeTransfer|transfer|safeTransferETH|sendValue|send|safeTransferAll)\s*\(|\.call\s*\{\s*value"
IN = r"\b(safeTransferFrom|transferFrom|safeTransferAllFrom)\s*\("
MINT = r"\b_?(mint|burn)\w*\s*\("
FN = re.compile(r"function\s+(\w+)\s*\(([^)]*)\)([^{;]*)\{")

def _body(t, start):
    d, i = 1, start
    while i < len(t) and d:
        d += (t[i] == "{") - (t[i] == "}"); i += 1
    return t[start:i]

def build(ws: Path, scope):
    model = {"contracts": [], "money_functions": [], "money_state_writers": {}, "basis": "text fallback (Slither failed)"}
    for rel in scope:
        p = ws / rel
        if not p.exists(): continue
        t = re.sub(r"//[^\n]*|/\*.*?\*/", lambda m: " " * len(m.group(0)) if "\n" not in m.group(0) else re.sub(r"[^\n]", " ", m.group(0)), p.read_text(errors="replace"), flags=re.S)
        cm = re.search(r"\b(contract|library|abstract contract)\s+(\w+)", t); cname = cm.group(2) if cm else p.stem
        model["contracts"].append({"name": cname, "file": rel, "kind": "contract", "abstract": False, "interface": False, "library": bool(cm and cm.group(1) == "library"), "ctor_params": [], "inherits": []})
        fns = {m.group(1): (m, _body(t, m.end())) for m in FN.finditer(t)}
        def kinds(body, depth=0, seen=()):
            k = [("token_out", OUT), ("token_in", IN), ("mint_burn", MINT)]
            got = {n for n, rx in k if re.search(rx, body)}; via = []
            if depth < 2:
                for callee in set(re.findall(r"\b(_\w+)\s*\(", body)):
                    if callee in fns and callee not in seen:
                        g, _ = kinds(fns[callee][1], depth + 1, seen + (callee,))
                        if g: got |= g; via.append(callee)
            return got, via
        for name, (m, body) in fns.items():
            head = m.group(3)
            if not re.search(r"\b(external|public)\b", head) or re.search(r"\b(view|pure)\b", head): continue
            got, via = kinds(body)
            if not got: continue
            guarded = bool(re.search(r"\b(only\w*|nonReentrant|auth\w*|requires\w*|when\w*)\b", head)) or "msg.sender" in body[:600]
            model["money_functions"].append({"contract": cname, "function": name, "signature": f"{name}({m.group(2).strip()})", "file": rel,
                "line": t.count("\n", 0, m.start()) + 1, "access_controlled": guarded, "flows": [{"kind": k, "callee": "", "line": 0, "fn_node_in": name, "amount_depends_on": []} for k in sorted(got)],
                "state_written": [], "amount_state_deps": [], "via_internal": sorted(via), "declared_in": cname, "inherited_lib": False})
    return model
