"""SCOUT-3 shared pieces: the function pool (the "flag every function" list), the fixed checker ordering of the SWEEP list, the
RANDOM baseline draws and the answer-key title rule.

Matching and places are SCOUT-1's (scripts/scout/grade.py, frozen, imported); union, parsers and checker tags are SCOUT-2's
(scripts/scout/scout2_lib.py, frozen, imported). Nothing here reads a scout answer except order_sweep, which only reorders one.
"""
import os
import random
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grade  # noqa: E402
import scout2_lib as L  # noqa: E402

TAG_RANK = {"confirm": 0, "no-signal": 1, "kill": 2}
DECL = re.compile(r"\b(?:(function)\s+([A-Za-z_]\w*)|(modifier)\s+([A-Za-z_]\w*)|(constructor|fallback|receive)\s*\()")
CONTRACT = re.compile(r"\b(abstract\s+contract|contract|library|interface)\s+([A-Za-z_]\w*)")


def strip_comments(src):
    """comments and string literals blanked to spaces, newlines kept (line numbers unchanged)"""
    out, i, n = [], 0, len(src)
    while i < n:
        two = src[i:i + 2]
        if two == "//":
            j = src.find("\n", i)
            j = n if j < 0 else j
            out.append(" " * (j - i)); i = j
        elif two == "/*":
            j = src.find("*/", i + 2)
            j = n if j < 0 else j + 2
            out.append(re.sub(r"[^\n]", " ", src[i:j])); i = j
        elif src[i] in "\"'":
            q, j = src[i], i + 1
            while j < n and src[j] != q and src[j] != "\n":
                j += 2 if src[j] == "\\" else 1
            j = min(j + 1, n)
            out.append(" " * (j - i)); i = j
        else:
            out.append(src[i]); i += 1
    return "".join(out)


def _block_end(s, k):
    """index after the body that starts at or after k: the matching '}' of the first '{', or the ';' if one comes first"""
    m = re.compile(r"[{;]").search(s, k)
    if not m:
        return len(s)
    if m.group() == ";":
        return m.end()
    depth, i = 0, m.start()
    while i < len(s):
        if s[i] == "{":
            depth += 1
        elif s[i] == "}":
            depth -= 1
            if depth == 0:
                return i + 1
        i += 1
    return len(s)


def declarations(src):
    """[{contract, function, kind, lines: [a, b]}] for every function, modifier, constructor, fallback and receive declared in a
    Solidity source, in file order; plus the contracts [{contract, kind, lines}]. A regex on the comment-free text (posthoc-pilot
    §1's approach, with body spans)."""
    s = strip_comments(src)
    line = lambda k: s.count("\n", 0, k) + 1
    cons = []
    for m in CONTRACT.finditer(s):
        cons.append({"contract": m.group(2), "kind": m.group(1).split()[-1], "abstract": m.group(1).startswith("abstract"),
                     "start": m.start(), "end": _block_end(s, m.end())})
    for c in cons:
        c["lines"] = [line(c["start"]), line(c["end"] - 1)]
    fns = []
    for m in DECL.finditer(s):
        kind = m.group(1) or m.group(3) or m.group(5)
        name = m.group(2) or m.group(4) or m.group(5)
        end = _block_end(s, m.end())
        owner = next((c["contract"] for c in reversed(cons) if c["start"] < m.start() < c["end"]), "")
        fns.append({"contract": owner, "function": name, "kind": kind, "lines": [line(m.start()), line(end - 1)]})
    return fns, [{k: c[k] for k in ("contract", "kind", "abstract", "lines")} for c in cons]


def function_pool(projd, scope):
    """the "flag every function" pool: one place per (in-scope file, declared name), SCOUT-1's place rule (overloads are one
    place; their first declaration's lines are kept). Order: scope order, then file order. Items carry the sweep answer fields."""
    pool, seen = [], set()
    for f in scope:
        fp = os.path.join(projd, f)
        if not os.path.exists(fp):
            continue
        fns, _ = declarations(open(fp, encoding="utf-8", errors="replace").read())
        for d in fns:
            k = (grade.norm_file(f), d["function"])
            if k in seen:
                continue
            seen.add(k)
            pool.append({"file": f, "contract": d["contract"], "function": d["function"], "lines": d["lines"], "kind": d["kind"]})
    return pool


def contracts_in_scope(projd, scope):
    out = []
    for f in scope:
        fp = os.path.join(projd, f)
        if os.path.exists(fp):
            for c in declarations(open(fp, encoding="utf-8", errors="replace").read())[1]:
                out.append(dict(c, file=f))
    return out


# ---- SWEEP ordering (fixed, no AI)
def order_sweep(items, signals):
    """SWEEP list -> ordered places. 1. build_union on the one list (SCOUT-2's place rule; every item stays a member);
    2. each place's tag = scout2_lib.entry_tag (confirm if any member is confirm, else kill if any member is kill, else no-signal);
       signals None (no checker output) = every place no-signal;
    3. stable sort by tag: confirm, no-signal, kill; within a tag, the sweep's own order (first appearance).
    Returns (ordered entries, tags by id). Nothing is removed."""
    entries = L.build_union({"SWEEP": items}, ("SWEEP",))
    tags = {e["id"]: (L.entry_tag(e, signals) if signals is not None else "no-signal") for e in entries}
    return sorted(entries, key=lambda e: TAG_RANK[tags[e["id"]]]), tags


def raw_order(items):
    """the secondary: the same places in the sweep's own order (no checker sort)"""
    return L.build_union({"SWEEP": items}, ("SWEEP",))


def as_entries(items, prefix):
    """a plain list of items (RANDOM, ENGINES) as one-member entries, so every arm is graded by the same entry rule"""
    return [{"id": f"{prefix}{i + 1:03d}", "place": grade.place(it), "members": [{"arm": prefix, "index": i, "item": it}]}
            for i, it in enumerate(items)]


# ---- RANDOM baseline
def random_list(pool, n, rng):
    """n places drawn uniformly without replacement from the pool (all of it, shuffled, when the pool is smaller than n)"""
    return rng.sample(pool, min(n, len(pool)))


def project_seed(seed, contest, n, draw):
    """a stable per-(project, N, draw) seed: independent of dict order and of which other projects ran"""
    return f"{seed}:{contest}:{n}:{draw}"


def draw(pool, n, seed, contest, d):
    return random_list(pool, n, random.Random(project_seed(seed, contest, n, d)))


# ---- answer-key title rule (sample3)
IDENT = re.compile(r"[A-Za-z_][A-Za-z0-9_]*")


def title_idents(title):
    """identifiers named in a finding title: every backticked token, and every bare token that looks like code (has an inner
    capital, an underscore or a digit after a letter, or ends in '()'), split on '.', '::' and "'s"."""
    toks = []
    for b in re.findall(r"`([^`]+)`", title):
        toks += IDENT.findall(re.sub(r"'s\b", "", b))
    for w in re.findall(r"[A-Za-z_][A-Za-z0-9_.:]*(?:\(\))?", re.sub(r"`[^`]*`", " ", title)):
        w2 = w.rstrip("()")
        if w.endswith("()") or re.search(r"[a-z][A-Z]|_|[A-Z][a-z]+[A-Z]", w2):
            toks += IDENT.findall(w2)
    seen, out = set(), []
    for t in toks:
        if t not in seen:
            seen.add(t)
            out.append(t)
    return out
