"""No stone left unturned (TSK, 9 Dec 2026): every way into the in-scope code is listed before the hunt and must end
the hunt either with a claim or with a written reason it is sound. What nobody looked at is named, not assumed safe.

  python3 hunt-engine/tools/coverage_ledger.py init <scope source dir> <run>/coverage/stones.json
  python3 hunt-engine/tools/coverage_ledger.py mark <run>/coverage/stones.json <marks.json> [<marks.json> ...]
  python3 hunt-engine/tools/coverage_ledger.py status <run>/coverage/stones.json [--write <unturned.json>]

A STONE is one externally callable function of in-scope code (Solidity external/public, constructor, receive, fallback;
Rust `pub fn`). `value: true` marks the ones that can change state (not view/pure): those must all be turned.
A MARK is written by a reviewer: {stone, verdict: "claim" | "sound" | "out", why, by, claim_id?}.
  claim: a claim with a test names this function (claim_id required).
  sound: read and found sound; `why` must say what was checked (at least 30 characters: "looks fine" is not a reason).
  out:   not reachable by anyone but a trusted role acting as documented, or dead code; `why` required.
`status` exits 1 while any value stone is unturned, and lists them: the hunt's sweep round works from that list.
This tool finds nothing and judges nothing. It only makes "we did not look" visible and countable."""
import json, re, sys, pathlib

SKIP_DIRS = {"test", "tests", "script", "scripts", "mock", "mocks", "lib", "node_modules", "interfaces", "interface", "out", "cache", ".hunt-removed", "target"}
FN = re.compile(r"\b(function\s+(\w+)|constructor|receive|fallback)\s*\(([^)]*)\)([^{;]*)([{;])", re.S)
CONTRACT = re.compile(r"^\s*(?:abstract\s+)?(contract|library|interface)\s+(\w+)", re.M)
RUST_FN = re.compile(r"^\s*pub\s+(?:async\s+)?fn\s+(\w+)\s*\(", re.M)
VERDICTS = ("claim", "sound", "out")
RANK = {"claim": 3, "sound": 2, "out": 1}


def strip_comments(s):
    s = re.sub(r"/\*.*?\*/", lambda m: "\n" * m.group(0).count("\n"), s, flags=re.S)
    return re.sub(r"//[^\n]*", "", s)


def stones_in(root):
    root = pathlib.Path(root); out = []
    for p in sorted(root.rglob("*")):
        rel = p.relative_to(root)
        if not p.is_file() or any(part.lower() in SKIP_DIRS for part in rel.parts[:-1]): continue
        name = p.name.lower()
        if name.endswith(".sol") and ".t." not in name and ".s." not in name:
            text = strip_comments(p.read_text(errors="replace"))
            marks = [(m.start(), m.group(1), m.group(2)) for m in CONTRACT.finditer(text)]
            for m in FN.finditer(text):
                owner = [c for c in marks if c[0] < m.start()]
                kind, cname = (owner[-1][1], owner[-1][2]) if owner else ("contract", p.stem)
                mods = m.group(4)
                fname = m.group(2) or m.group(1).split()[0]
                if kind == "interface" or m.group(5) == ";": continue
                special = fname in ("constructor", "receive", "fallback")
                if not special and not re.search(r"\b(external|public)\b", mods): continue
                line = text.count("\n", 0, m.start()) + 1
                out.append({"id": f"{rel.as_posix()}::{cname}.{fname}", "file": rel.as_posix(), "line": line,
                            "value": not re.search(r"\b(view|pure)\b", mods), "status": "unturned", "marks": []})
        elif name.endswith(".rs") and not name.endswith("_test.rs") and name != "test.rs":
            text = p.read_text(errors="replace")
            for m in RUST_FN.finditer(text):
                line = text.count("\n", 0, m.start()) + 1
                out.append({"id": f"{rel.as_posix()}::{m.group(1)}", "file": rel.as_posix(), "line": line, "value": True, "status": "unturned", "marks": []})
    seen, uniq = {}, []
    for s in out:                                   # overloads share a name: keep each, numbered
        n = seen.get(s["id"], 0); seen[s["id"]] = n + 1
        if n: s["id"] += f"#{n + 1}"
        uniq.append(s)
    return uniq


def apply_marks(stones, marks):
    """returns problems; a stone takes its strongest valid mark"""
    by = {s["id"]: s for s in stones}; probs = []
    for m in marks:
        sid, v, why = m.get("stone"), m.get("verdict"), " ".join(str(m.get("why") or "").split())
        if sid not in by: probs.append(f"unknown stone {sid!r}"); continue
        if v not in VERDICTS: probs.append(f"{sid}: verdict {v!r}"); continue
        if v == "claim" and not m.get("claim_id"): probs.append(f"{sid}: a claim mark needs claim_id"); continue
        if v != "claim" and len(why) < 30: probs.append(f"{sid}: '{v}' needs a reason of at least 30 characters"); continue
        s = by[sid]
        s["marks"].append({"verdict": v, "why": why[:300], "by": str(m.get("by") or "?")[:20], **({"claim_id": m["claim_id"]} if m.get("claim_id") else {})})
        if RANK[v] > RANK.get(s["status"], 0): s["status"] = v
    return probs


def summary(stones):
    val = [s for s in stones if s["value"]]
    un = [s for s in stones if s["status"] == "unturned"]
    return {"stones": len(stones), "value_stones": len(val), "turned": len(stones) - len(un),
            "unturned_value": [s["id"] for s in un if s["value"]], "unturned_view": [s["id"] for s in un if not s["value"]],
            "by_status": {k: sum(1 for s in stones if s["status"] == k) for k in ("claim", "sound", "out", "unturned")}}


def main(argv):
    if len(argv) < 2: print(__doc__); return 2
    cmd, path = argv[0], pathlib.Path(argv[-1] if argv[0] == "init" else argv[1])
    if cmd == "init":
        stones = stones_in(argv[1])
        path.parent.mkdir(parents=True, exist_ok=True); path.write_text(json.dumps({"stones": stones}, indent=1))
        s = summary(stones); print(f"[coverage] {s['stones']} stones ({s['value_stones']} can change state) -> {path}"); return 0
    doc = json.loads(path.read_text()); stones = doc["stones"]
    if cmd == "mark":
        probs = []
        for f in argv[2:]: probs += apply_marks(stones, json.loads(pathlib.Path(f).read_text()))
        path.write_text(json.dumps({"stones": stones}, indent=1))
        for p in probs: print("REFUSED mark:", p)
        s = summary(stones); print(f"[coverage] turned {s['turned']} of {s['stones']}; {len(s['unturned_value'])} state-changing stones unturned"); return 0
    if cmd == "status":
        s = summary(stones)
        if "--write" in argv: pathlib.Path(argv[argv.index("--write") + 1]).write_text(json.dumps(s, indent=1))
        print(json.dumps({k: v for k, v in s.items() if k != "unturned_view"}, indent=1))
        return 1 if s["unturned_value"] else 0
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
