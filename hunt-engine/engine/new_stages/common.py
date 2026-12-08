"""Shared helpers for the six detection stages (each stage is independent: run(run, ctx) -> dict with 'leads')."""
import re, json, time
from pathlib import Path
from ..common import write_json, read_json

def strip_comments(src: str) -> str:
    src = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), src, flags=re.S)
    return re.sub(r"//[^\n]*", "", src)

def function_ranges(src: str):
    """{name: [(start_line, end_line), ...]} by brace matching (1-based lines, comments stripped)."""
    s = strip_comments(src); out = {}
    for m in re.finditer(r"\bfunction\s+(\w+)\s*\(", s):
        i = s.find("{", m.end()); semi = s.find(";", m.end())
        if i < 0 or (0 <= semi < i): continue
        d = 0; j = i
        while j < len(s):
            if s[j] == "{": d += 1
            elif s[j] == "}":
                d -= 1
                if d == 0: break
            j += 1
        out.setdefault(m.group(1), []).append((s.count("\n", 0, m.start()) + 1, s.count("\n", 0, j) + 1))
    return out

def norm_line(l: str) -> str:
    return re.sub(r"\s+", " ", l).strip()

def lead(stage, title, score, **kw):
    d = {"stage": stage, "title": title, "score": round(float(score), 3)}
    d.update(kw); return d

def save(run, name, res):
    d = run.dir / "new-stages" / name; d.mkdir(parents=True, exist_ok=True)
    write_json(d / "result.json", res); return res

def money_functions(run):
    m = read_json(run.dir / "stage1/model.json", {"money_functions": []})
    return m.get("money_functions", [])

def is_money(run, contract, fn):
    return any(x["contract"] == contract and x["function"] == fn for x in money_functions(run))

# ---------- Solidity generation helpers shared by time_adversary / order_swap / shadow_ledger ----------
SUPPORTED = re.compile(r"^(u?int\d*|bool|address|bytes32)$")

def wrapper_list(run, exclude=("hunt_warp",)):
    from .. import harness as H
    props, wr = H.parse_harness(run.ws)
    ok = []
    for w in wr:
        if w["name"] in exclude or w["name"].startswith("hunt_assert"): continue
        types = [a.strip().split()[0] for a in w["params"].split(",") if a.strip()] if w["params"] else []
        if all(SUPPORTED.match(t) for t in types): ok.append(dict(w, types=types))
    return props, ok

def _arg(t, j):
    h = f"uint256(keccak256(abi.encode(seed, {j})))"
    if t == "bool": return f"({h} % 2 == 1)"
    if t == "address": return f"address(uint160({h}))"
    if t == "bytes32": return f"bytes32({h})"
    if t.startswith("int"): return f"{t}(int256({h}))"
    return f"{t}({h})" if t != "uint256" and t != "uint" else h

def dispatcher_sol(wrappers):
    """_act(k, seed): call wrapper k%N with seed-derived args; reverts are swallowed (try/catch) so a sequence never aborts."""
    lines = [f"    uint256 internal constant N_ACTS = {len(wrappers)};",
             "    function _act(uint256 k, uint256 seed) internal returns (bool ok) {", "        k = k % N_ACTS;"]
    for i, w in enumerate(wrappers):
        args = ", ".join(_arg(t, j) for j, t in enumerate(w["types"]))
        lines.append(f"        {'if' if i == 0 else 'else if'} (k == {i}) {{ try this.{w['name']}({args}) {{ ok = true; }} catch {{}} }}")
    lines.append("    }")
    lines.append("    function _actName(uint256 k) internal pure returns (string memory) {")
    lines.append("        k = k % N_ACTS;")
    for i, w in enumerate(wrappers):
        lines.append(f"        if (k == {i}) return \"{w['name']}\";")
    lines.append("        return \"?\";\n    }")
    return "\n".join(lines)

def checkall_sol(props, tag="checkAll"):
    body = "\n".join(f'        assertTrue({p}(), string.concat("{p} @", where));' for p in props)
    return f"    function _{tag}(string memory where) internal {{\n{body}\n    }}"

def parse_forge_fails(txt):
    """[FAIL: <reason>; counterexample: ... args=[...]] testName(...) -> list"""
    out = []
    for m in re.finditer(r"\[FAIL(?::\s*(.*?))?\]\s*(test\w+)\(", txt):
        reason = (m.group(1) or "").strip()
        args = re.search(r"args=\[([^\]]*)\]", reason)
        out.append({"test": m.group(2), "reason": reason.split("; counterexample")[0][:400], "args": args.group(1) if args else None})
    seen, uniq = set(), []
    for f in out:
        k = (f["test"], f["reason"])
        if k not in seen: seen.add(k); uniq.append(f)
    return uniq

def forge_env_cmd(extra=""):
    return f"FOUNDRY_OUT=out-newstages FOUNDRY_CACHE_PATH=cache-newstages {extra}"

def tokens_and_users(run):
    from .. import harness as H
    src = "\n".join(p.read_text() for p in (run.ws / H.HDIR).glob("Setup*.sol"))
    toks = re.findall(r"\b(?:HuntMockToken|MockERC20|ERC20Mock|MockToken)\s+(?:internal\s+|public\s+|private\s+)?(\w+)\s*;", src)
    has_actors = bool(re.search(r"address\[\]\s+(?:internal\s+|public\s+)?actors\s*;", src))
    return toks, has_actors
