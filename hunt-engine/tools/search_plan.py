"""Search staffing: scale the first pass with code size and own every in-scope line (AUTOPILOT.md step 4; staffing and
orchestration only: no prompt, drop rule, gate or list rule changes).

  python3 hunt-engine/tools/search_plan.py plan <workspace dir> <scope.json> <run>/coverage/search-plan.json [--max-lines N] [--min-reviewers N]
  python3 hunt-engine/tools/search_plan.py brief <search-plan.json> <reviewer letter>
  python3 hunt-engine/tools/search_plan.py check <search-plan.json> <run>/ai-tasks/review [--write <reassign.json>]
  python3 hunt-engine/tools/search_plan.py seal-check <search-plan.json>
  python3 hunt-engine/tools/search_plan.py summary-check <search-plan.json> <daily summary.md>

Why (Panoptic practice, 9-10 Dec 2026): two first-pass reviewers each got all 6,356 in-scope lines with about 300k
tokens; 10 of the 22 judged bugs sat in RiskEngine math, which one reviewer listed as "Not done (budget)", and nothing
re-assigned it. Reviewer tokens did not grow with code size (Cap 2,700 lines 690k, K2 7,670 lines 1.09M, Panoptic 6,356
lines 1.09M).

THE NUMBER: at most MAX_LINES = 2,000 in-scope code lines (non-blank, non-comment) per first-pass reviewer.
Basis (the repo's own records): the only Solidity practice run that scored in the 43-100% band AND has its scope size
recorded is Cap (runs-index record 2026-12-09-sherlock-2025-07-cap: 2,700 lines, ONE first-pass Opus reviewer, 254k
tokens, 8 of 10 judged bugs). The runs that spread reviewers thinner scored 14-17%: K2 7,670 lines over three
reviewers (about 2,560 each, 10 of 60), Panoptic 6,356 lines over two (each read all of it, 3 of 22). Munchables, LoopFi
and Basin (43-100%) have no line count in the repo, so they do not set the number. 2,000 sits about 25% under Cap's
2,700 and under K2's 2,560 per reviewer; it is a staffing ceiling, not a measured optimum.

WHAT `plan` DOES (deterministic, from the run's own scope file and the code):
- counts code lines per in-scope file; splits the scope into subsystems (the file's folder), and puts math and library
  style code (a file with libraries only, a `type X is` value type, a libraries/math/types folder, or mostly `pure`
  functions) in its own `math` subsystem, which only math owners get;
- cuts a file longer than the ceiling into consecutive line ranges at function starts; packs areas into reviewers in
  subsystem order, never more than MAX_LINES each; every in-scope file is owned by at least one reviewer;
- names first-pass reviewers A, B, E, F, G, ... (C and D are the chain pair's folders in prompts/01c-chain.md; K, P and
  X are left to the queued search candidates' added reviewers) and
  rotates the lens (A, B, C of prompts/01b-review.md); math owners take lens A (value flows) on their math;
- at least `--min-reviewers` (default 2, as before) first-pass reviewers: on a small scope the second one reads the
  same areas with another lens, as today.
Each reviewer is given `brief` (its areas with line ranges) on top of the current prompt, and writes `areas.json` in
its folder: [{"area": "<id>", "status": "done" | "not-done", "why"}].

`check` reads every owner's areas.json (and notes*.md lines saying "Not done" that name an area's file or contract).
An area not reported done is re-assigned to a FRESH reviewer letter (never its first owner), packed under the same
ceiling, BEFORE the chain step; exit 1 while anything is not done. A reviewer may not end an owned area "Not done
(budget)": there is no token cap on reading (TSK, 9 Dec 2026: "Don't worry about token usage for now").
`seal-check` exits 1 if any in-scope file is unowned or any area is still not done, printing the one line the daily
summary must then START with; `summary-check` exits 1 unless the summary's first three lines carry it."""
import json, math, re, sys
from pathlib import Path
sys.path.insert(0, __import__("os").path.dirname(__file__))
from coverage_ledger import strip_comments

MAX_LINES = 2000
TOKENS_PER_REVIEWER = 300_000          # Panoptic A 320k, B 297k; Cap first pass 254k; Monetrix/K2 similar per reviewer
LETTERS = [c for c in "ABEFGHIJLMNOQRSTUVWYZ"]   # C and D are the chain pair's folders (prompts/01c-chain.md); K, P, X are the queued search candidates' ids
LENSES = ["A", "B", "C"]
MATH_DIRS = {"libraries", "library", "libs", "lib_", "math", "types", "utils", "helpers"}
MATH_NAME = re.compile(r"(math|fixedpoint|fixed|lib|library|tick|packing|bits|safecast|constants|decimal|wad|ray)", re.I)
FN_START = re.compile(r"^\s*(function\s|modifier\s|constructor\s*\(|(pub(\([a-z]+\))?\s+)?(async\s+)?fn\s)")


def code_lines(text):
    """per raw line: 1 if it holds code after comments are removed, else 0 (non-blank, non-comment: nSLOC-like)"""
    return [1 if l.strip() else 0 for l in strip_comments(text).split("\n")]


def is_math(rel, text):
    parts = [p.lower() for p in Path(rel).parts[:-1]]
    if any(p in MATH_DIRS for p in parts): return True
    t = strip_comments(text)
    if rel.endswith(".sol"):
        units = re.findall(r"^\s*(?:abstract\s+)?(contract|library|interface)\s+\w+", t, re.M)
        if re.search(r"^\s*type\s+\w+\s+is\s+\w+", t, re.M) and "contract" not in units: return True
        if units and all(u in ("library", "interface") for u in units) and "library" in units: return True
        fns = re.findall(r"\bfunction\s+\w+\s*\([^)]*\)([^{;]*)[{;]", t, re.S)
        if len(fns) >= 4 and sum(1 for m in fns if re.search(r"\bpure\b", m)) / len(fns) >= 0.6: return True
        return False
    if rel.endswith(".rs"):
        return bool(MATH_NAME.search(Path(rel).stem)) and not re.search(r"#\[(entry_point|contractimpl|program)\]", t)
    return False


def read_scope(scope_path):
    d = json.loads(Path(scope_path).read_text())
    if isinstance(d, dict):
        d = next((d[k] for k in ("files", "in_scope", "scope", "paths") if isinstance(d.get(k), list)), [])
    out = []
    for x in d:
        f = x if isinstance(x, str) else (x.get("file") or x.get("path") if isinstance(x, dict) else None)
        if f: out.append(f.strip().lstrip("./"))
    return out


def _cut(flags, target, cap, starts=None):
    out, start, acc = [], 1, 0
    for i, f in enumerate(flags, 1):
        acc += f
        nxt_fn = starts is not None and (i + 1) in starts
        if acc >= cap or (acc >= target and nxt_fn):
            out.append((start, i, acc)); start, acc = i + 1, 0
    if acc or start <= len(flags):
        if acc: out.append((start, len(flags), acc))
    return out


def plan(workspace, scope_path, out_path, max_lines=MAX_LINES, min_reviewers=2):
    ws = Path(workspace); scope = read_scope(scope_path)
    files, areas, missing = [], [], []
    for rel in scope:
        p = ws / rel
        if not p.is_file(): missing.append(rel); continue
        text = p.read_text(errors="replace"); flags = code_lines(text)
        kind = "math" if is_math(rel, text) else "general"
        sub = "math" if kind == "math" else (str(Path(rel).parent) or ".")
        files.append({"file": rel, "lines": sum(flags), "raw_lines": len(flags), "kind": kind, "subsystem": sub})
        starts = {i for i, l in enumerate(text.split("\n"), 1) if FN_START.match(l)}
        total = sum(flags)
        if total <= max_lines: rng = [(1, len(flags), total)]
        else:
            parts = math.ceil(total / max_lines); rng = _cut(flags, math.ceil(total / parts), max_lines, starts)
        for a, b, n in rng:
            areas.append({"id": f"S{len(areas) + 1:02d}", "file": rel, "from": a, "to": b, "lines": n, "kind": kind, "subsystem": sub,
                          "owners": [], "status": "assigned"})
    reviewers = []
    for kind in ("math", "general"):
        cur = None
        for a in sorted([a for a in areas if a["kind"] == kind], key=lambda a: (a["subsystem"], a["file"], a["from"])):
            if cur is None or cur["lines"] + a["lines"] > max_lines:
                cur = {"letter": LETTERS[len(reviewers)], "kind": kind, "lens": "A" if kind == "math" else None, "areas": [], "lines": 0, "round": 0}
                reviewers.append(cur)
            cur["areas"].append(a["id"]); cur["lines"] += a["lines"]; a["owners"].append(cur["letter"])
    gen = [r for r in reviewers if r["kind"] == "general"]
    for i, r in enumerate(gen): r["lens"] = LENSES[i % len(LENSES)]
    total = sum(a["lines"] for a in areas)
    while areas and len(reviewers) < min_reviewers and total <= max_lines:   # small scope: a second independent reader, another lens
        r = {"letter": LETTERS[len(reviewers)], "kind": "overlap", "lens": LENSES[len(reviewers) % len(LENSES)],
             "areas": [a["id"] for a in areas], "lines": total, "round": 0}
        for a in areas: a["owners"].append(r["letter"])
        reviewers.append(r)
    doc = {"what": "first-pass staffing (search_plan.py); every area must end 'done' before the chain step",
           "max_lines": max_lines, "scope_file": str(scope_path), "scope_missing": missing,
           "lines_total": sum(f["lines"] for f in files), "files": files, "areas": areas, "reviewers": reviewers,
           "estimate": {"first_pass_reviewers": len(reviewers), "tokens_per_reviewer": TOKENS_PER_REVIEWER,
                        "first_pass_tokens": len(reviewers) * TOKENS_PER_REVIEWER}, "reassign_rounds": []}
    Path(out_path).parent.mkdir(parents=True, exist_ok=True); Path(out_path).write_text(json.dumps(doc, indent=1) + "\n")
    print(f"[plan] {doc['lines_total']} code lines in {len(files)} files -> {len(areas)} areas, {len(reviewers)} first-pass reviewers "
          f"({sum(1 for r in reviewers if r['kind'] == 'math')} math), at most {max_lines} lines each; about {doc['estimate']['first_pass_tokens'] // 1000}k tokens"
          + (f"; SCOPE FILES NOT FOUND: {', '.join(missing)}" if missing else ""))
    return 1 if missing or not areas else 0


def brief(doc, letter):
    r = next((r for r in doc["reviewers"] if r["letter"] == letter), None)
    if not r: return None
    by = {a["id"]: a for a in doc["areas"]}
    lines = [f"## Your areas (reviewer {letter}, lens {r['lens']}; {r['lines']} code lines)",
             "You OWN these areas. Read every line of each; examine every function in them, internal and private ones too.",
             "Write `areas.json` in your folder: [{\"area\": \"<id>\", \"status\": \"done\" | \"not-done\", \"why\"}]. There is no token",
             "cap on reading: an owned area is never left \"Not done (budget)\". An area you could not finish is re-assigned.",
             "Read outside your areas whenever a call leads there, but your areas come first."]
    if r["kind"] == "math":
        lines.append("These areas are math or library code: for every function, try the extreme inputs (zero, one, max, min, "
                     "boundary ticks/indices, values that do not fit a packed field) and the rounding direction.")
    for i in r["areas"]:
        a = by[i]; lines.append(f"- {i}: {a['file']} lines {a['from']}-{a['to']} ({a['lines']} code lines, subsystem {a['subsystem']})")
    return "\n".join(lines)


def _reports(review_dir, doc):
    """{area id: (status, why, by)} from every owner's areas.json and 'Not done' lines in notes"""
    out, rd = {}, Path(review_dir)
    by = {a["id"]: a for a in doc["areas"]}
    for r in doc["reviewers"]:
        f = rd / r["letter"] / "areas.json"
        if f.exists():
            for x in json.loads(f.read_text()):
                if x.get("area") in by and x.get("area") in r["areas"]:
                    st = "done" if str(x.get("status")).lower() == "done" else "not-done"
                    if out.get(x["area"], ("", "", ""))[0] != "done": out[x["area"]] = (st, str(x.get("why") or ""), r["letter"])
        for n in sorted((rd / r["letter"]).glob("notes*.md")) if (rd / r["letter"]).exists() else []:
            for line in n.read_text(errors="replace").splitlines():
                if not re.search(r"not done", line, re.I): continue
                for aid in r["areas"]:
                    a = by[aid]; names = {Path(a["file"]).name, Path(a["file"]).stem}
                    if any(re.search(rf"\b{re.escape(nm)}\b", line) for nm in names) and out.get(aid, ("",))[0] != "done":
                        out[aid] = ("not-done", line.strip()[:200], r["letter"])
    return out


def check(plan_path, review_dir, write=None):
    doc = json.loads(Path(plan_path).read_text()); rep = _reports(review_dir, doc)
    max_lines = doc["max_lines"]; todo = []
    for a in doc["areas"]:
        st = rep.get(a["id"], ("unreported", "", ""))[0]
        if st == "done" or a["status"] == "done": a["status"] = "done"; continue
        a["status"] = "not-done" if st == "not-done" else "unreported"; todo.append(a)
    new = []
    if todo:
        used = {r["letter"] for r in doc["reviewers"]}
        cur = None
        for a in todo:
            if cur is None or cur["lines"] + a["lines"] > max_lines:
                letter = next(l for l in LETTERS if l not in used); used.add(letter)
                cur = {"letter": letter, "kind": "reassigned", "lens": "A" if a["kind"] == "math" else "B", "areas": [], "lines": 0,
                       "round": len(doc["reassign_rounds"]) + 1}
                new.append(cur)
            cur["areas"].append(a["id"]); cur["lines"] += a["lines"]; a["owners"].append(cur["letter"]); a["status"] = "reassigned"
        doc["reviewers"] += new
        doc["reassign_rounds"].append({"round": len(doc["reassign_rounds"]) + 1, "areas": [a["id"] for a in todo], "to": [r["letter"] for r in new]})
    Path(plan_path).write_text(json.dumps(doc, indent=1) + "\n")
    if write: Path(write).write_text(json.dumps([{"letter": r["letter"], "areas": r["areas"], "brief": brief(doc, r["letter"])} for r in new], indent=1) + "\n")
    done = sum(1 for a in doc["areas"] if a["status"] == "done")
    print(f"[plan] {done} of {len(doc['areas'])} areas done" + (f"; re-assigned {len(todo)} area(s) to fresh reviewer(s) {', '.join(r['letter'] for r in new)}: run them before the chain step" if todo else ""))
    return 1 if todo else 0


def uncovered(doc):
    owned = {a["file"] for a in doc["areas"] if a["owners"]}
    unowned = [f["file"] for f in doc["files"] if f["file"] not in owned] + list(doc.get("scope_missing") or [])
    notdone = [a for a in doc["areas"] if a["status"] != "done"]
    return unowned, notdone


def cover_line(doc):
    unowned, notdone = uncovered(doc)
    if not unowned and not notdone: return None
    parts = [f"{f} (no owner)" for f in unowned] + [f"{a['file']} lines {a['from']}-{a['to']} ({a['status']})" for a in notdone]
    return "NOT COVERED: " + "; ".join(parts)


def main(argv):
    if len(argv) < 2: print(__doc__); return 2
    opt = lambda k, d=None: argv[argv.index(k) + 1] if k in argv else d
    cmd = argv[0]
    if cmd == "plan" and len(argv) >= 4:
        return plan(argv[1], argv[2], argv[3], int(opt("--max-lines", MAX_LINES)), int(opt("--min-reviewers", 2)))
    doc = json.loads(Path(argv[1]).read_text())
    if cmd == "brief" and len(argv) >= 3:
        b = brief(doc, argv[2]); print(b or f"no reviewer {argv[2]}"); return 0 if b else 1
    if cmd == "check" and len(argv) >= 3: return check(argv[1], argv[2], opt("--write"))
    if cmd == "seal-check":
        line = cover_line(doc)
        if line: print(line); print("The run may be sealed only if the daily summary STARTS with the line above (summary-check)."); return 1
        print("[plan] every in-scope file owned and every area done"); return 0
    if cmd == "summary-check" and len(argv) >= 3:
        line = cover_line(doc)
        if not line: return 0
        head = [l for l in Path(argv[2]).read_text().splitlines() if l.strip()][:3]
        if any("NOT COVERED:" in l for l in head) and all(Path(f).name in " ".join(head) for f in {a["file"] for a in uncovered(doc)[1]} | set(uncovered(doc)[0])):
            return 0
        print("REFUSED: the summary's first three lines must carry: " + line); return 1
    print(__doc__); return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
