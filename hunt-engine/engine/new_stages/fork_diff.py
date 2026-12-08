"""fork_diff: find the upstream a target forks, diff matched functions, rank changed lines that touch the money map."""
import re, json, difflib
from pathlib import Path
from .common import strip_comments, function_ranges, norm_line, lead, save, money_functions
from ..common import read_json

UP = Path("/home/box/hunt-library/upstreams")
MATH = re.compile(r"[\*/%]|<<|>>|(?<![=!<>])\+|(?<![-=])-(?![->=])")
IDENT = re.compile(r"\b[A-Za-z_]\w*\b")

def _idents(src): return set(IDENT.findall(strip_comments(src)))

def _stem(p: Path):
    n = p.stem
    return re.sub(r"^(Uniswap|Ramses|Pancake|Sushi|Algebra|Velodrome|Aerodrome|[A-Z][a-z]+)(?=V\d|[A-Z])", "", n).lower()

def _sources(root: Path, subdirs):
    out = []
    for sd in subdirs:
        out += [p for p in (root / sd).rglob("*.sol") if "/test/" not in str(p) and "/mocks/" not in str(p).lower()]
    return out

def _target_files(run):
    ws = run.ws
    scope = ws / "scope.txt"
    files = []
    if scope.exists():
        for l in scope.read_text().splitlines():
            l = l.strip().lstrip("./")
            if l.endswith(".sol") and (ws / l).exists(): files.append(ws / l)
    if not files:
        files = [p for p in (ws / "contracts").rglob("*.sol") if "/test" not in str(p)] if (ws / "contracts").exists() else \
                [p for p in (ws / "src").rglob("*.sol")]
    return files

def match_upstreams(run):
    reg = read_json(UP / "registry.json", {"upstreams": []})["upstreams"]
    ups = []
    for u in reg:
        d = UP / u["dir"]
        if d.exists():
            for p in _sources(d, u.get("src", ["."])): ups.append((u["name"], p, _idents(p.read_text(errors="replace"))))
    matches = []
    for t in _target_files(run):
        ti = _idents(t.read_text(errors="replace")); best = None
        for name, p, ui in ups:
            j = len(ti & ui) / max(1, len(ti | ui))
            sc = j + (0.35 if _stem(p) == _stem(t) else 0)
            if not best or sc > best[0]: best = (sc, name, p, j)
        if best and (best[3] >= 0.25 or (best[0] >= 0.55)):
            matches.append({"target": str(t.relative_to(run.ws)), "upstream": best[1], "upstream_file": str(best[2].relative_to(UP)),
                            "jaccard": round(best[3], 3), "score": round(best[0], 3)})
    return matches

def _fn_body_lines(src, rng):
    lines = strip_comments(src).split("\n")
    return [(i, norm_line(lines[i - 1])) for i in range(rng[0], rng[1] + 1) if norm_line(lines[i - 1]) not in ("", "{", "}")]

OPS = r"(\*|/|%|<<|>>|\+|-)"
COMMON = {"uint256", "int256", "uint128", "int128", "uint160", "return", "if", "require", "true", "false", "memory", "storage", "type", "max", "this", "msg", "sender"}

def op_ctx(line, x):
    """operators adjacent to identifier x (qualified names like cache.x count as x)"""
    c = set()
    for m in re.finditer(rf"{OPS}\s*\(?\s*(?:[A-Za-z_][\w\.]*\.)?{re.escape(x)}\b", line): c.add("pre" + m.group(1))
    for m in re.finditer(rf"\b{re.escape(x)}\b\s*\)?\s*{OPS}", line): c.add("post" + m.group(1))
    return frozenset(c)

def semantic_changes(old_lines, new_lines):
    """(identifier, old_ctx, new_ctx, old, new) where the arithmetic role of an identifier changed in the fork"""
    out = []
    for o in old_lines:
        for n in new_lines:
            for x in (set(IDENT.findall(o)) & set(IDENT.findall(n))) - COMMON:
                if len(x) < 4: continue
                a, b = op_ctx(o, x), op_ctx(n, x)
                if a and b and a != b: out.append((x, a, b, o, n))
    return out

def run(run, ctx=None):
    res = {"stage": "fork_diff", "matches": [], "leads": [], "functions": []}
    matches = match_upstreams(run); res["matches"] = matches
    money = {(m["contract"], m["function"]): m for m in money_functions(run)}
    money_by_file = {}
    for m in money.values(): money_by_file.setdefault(m["file"].lstrip("./"), []).append(m)
    sem = []
    for mt in matches:
        tsrc = (run.ws / mt["target"]).read_text(errors="replace"); usrc = (UP / mt["upstream_file"]).read_text(errors="replace")
        tr, ur = function_ranges(tsrc), function_ranges(usrc)
        for fn, rngs in tr.items():
            mf = [m for m in money_by_file.get(mt["target"], []) if m["function"] == fn]
            for rng in rngs:
                tl = _fn_body_lines(tsrc, rng)
                if fn in ur:
                    ul = _fn_body_lines(usrc, ur[fn][0])
                    sm = difflib.SequenceMatcher(None, [x[1] for x in ul], [x[1] for x in tl], autojunk=False)
                    changed = []
                    for op, a1, a2, b1, b2 in sm.get_opcodes():
                        if op in ("replace", "insert"): changed += tl[b1:b2]
                        if op == "replace":
                            for sc in semantic_changes([x[1] for x in ul[a1:a2]], [x[1] for x in tl[b1:b2]]):
                                sem.append({"file": mt["target"], "function": fn, "ident": sc[0], "upstream_ctx": sorted(sc[1]),
                                            "fork_ctx": sorted(sc[2]), "upstream_line": sc[3], "fork_line": sc[4]})
                    status = "modified" if changed else "identical"
                else:
                    changed = tl; status = "new (no upstream counterpart)"
                if not changed: continue
                math = [c for c in changed if MATH.search(c[1]) and not c[1].startswith(("require", "emit", "if (", "revert"))]
                is_m = bool(mf)
                w = (3 * len(math) + len(changed) * 0.2) * (3 if is_m else 1) * (0.6 if status.startswith("new") else 1)
                rec = {"file": mt["target"], "function": fn, "lines": list(rng), "status": status, "money": is_m,
                       "changed": len(changed), "changed_math": [f"L{i}: {t[:140]}" for i, t in math][:12], "weight": round(w, 2),
                       "upstream": mt["upstream_file"]}
                res["functions"].append(rec)
    res["functions"].sort(key=lambda r: -r["weight"])
    # partial-port check: the fork changed the arithmetic role of X in one place; other lines still use the upstream role
    res["semantic_changes"] = sem; seen = set()
    for sc in sem:
        src = strip_comments((run.ws / sc["file"]).read_text(errors="replace")).split("\n")
        rngs = function_ranges((run.ws / sc["file"]).read_text(errors="replace"))
        for i, l in enumerate(src, 1):
            if op_ctx(l, sc["ident"]) == frozenset(sc["upstream_ctx"]) and norm_line(l) != sc["fork_line"]:
                fn = next((f for f, rs in rngs.items() for r in rs if r[0] <= i <= r[1]), "?")
                key = (sc["file"], i)
                if key in seen or fn == sc["function"]: continue
                seen.add(key)
                is_m = (Path(sc["file"]).stem, fn) in money or any(m["function"] == fn and m["file"].lstrip("./") == sc["file"] for m in money.values())
                res["leads"].append(lead("fork_diff", f"partial port: `{sc['ident']}` changed role in {sc['function']} ({'/'.join(sc['upstream_ctx'])} -> {'/'.join(sc['fork_ctx'])}) but {fn} L{i} still uses the upstream role",
                                         200 if is_m else 60, file=sc["file"], function=fn, line=i, kind="partial_port",
                                         evidence=[f"upstream {sc['function']}: {sc['upstream_line']}", f"fork {sc['function']}: {sc['fork_line']}", f"fork {fn} L{i}: {norm_line(l)}"]))
    for r in res["functions"]:
        if r["money"] and r["changed_math"]:
            res["leads"].append(lead("fork_diff", f"{Path(r['file']).stem}.{r['function']}: {len(r['changed_math'])} changed math line(s) vs {r['upstream']} ({r['status']})",
                                     r["weight"], file=r["file"], function=r["function"], line=r["lines"][0], evidence=r["changed_math"][:6]))
    res["leads"].sort(key=lambda l: -l["score"]); res["leads"] = res["leads"][:15]
    return save(run, "fork_diff", res)
