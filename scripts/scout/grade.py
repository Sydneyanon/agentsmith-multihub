#!/usr/bin/env python3
"""SCOUT-1 grader (draft; frozen with the pre-registration).

    python3 -I scripts/scout/grade.py <sample.json> <answers dir> <out result.json>

Answers: <answers dir>/<contest>-<arm>.md for arms S1, S2, S3 (the scout's final message verbatim) and <contest>-E.json (written by
scripts/scout/engines_top5.py). In a scout message every fenced ```json block is parsed and the LAST block that is an object with a
"suspects" list is the answer; its first 5 objects, in list order, are ranks 1-5 (the "rank" field is not trusted). No such block:
unparsed (answered, no suspect, no hit). A missing answer file = not answered; arm M is answered only when all three scouts are, and
a location enters a test only when both arms of the test answered (the result says how many).

Matching (copied unchanged from HUNTER-2's grade.py, which copied FEEDER-1's: norm_file, norm_fn, rng, at, mcnemar): a suspect is
AT a known location when its normalised `file` equals the location's file AND (its line range [a, b] intersects one of the
location's line ranges, inclusive, OR its normalised `function` is one of the location's functions).

Arm M (the scout team) is derived here, never asked: the merge of S1, S2 and S3 (merge() below, stated in the pre-registration).

Per project and arm: hit@5 / hit@3 per graded location (any of the first 5 / 3 suspects AT it); false suspects = suspects among the
first 5 AT no known row of the contest (graded, identifier-only and excluded rows all count as known: a real bug is never false).
PRIMARY: hit@5, M vs E, exact two-sided McNemar over all graded locations of the sample projects; b = E hit and M miss, c = M hit
and E miss. PASS iff p < 0.05 and c > b. SECONDARY (reported, no decision): the same test for hit@3; S3 vs E; S1 vs S2, S2 vs S3,
S1 vs S3; false suspects per arm; projects where M > E vs M < E by location count (sign test, clustering check).
"""
import json
import math
import os
import re
import sys

HEX = re.compile(r"^[0-9a-f]{12}$")
SCOUTS = ("S1", "S2", "S3")
ARMS = ("E",) + SCOUTS + ("M",)
TOP = 5


def blocks(text):
    out = []
    for b in re.findall(r"```json\s*(.*?)```", text, re.S):
        try:
            out.append(json.loads(b))
        except ValueError:
            pass
    return out


def norm_file(f):
    parts = [x for x in str(f or "").replace("\\", "/").split("/") if x not in ("", ".")]
    for i in range(len(parts) - 1, -1, -1):
        if HEX.match(parts[i]):
            parts = parts[i + 1:]
            break
    return "/".join(parts)


def norm_fn(f):
    f = str(f or "").split("(")[0].strip()
    f = re.split(r"\.|::", f)[-1].strip()
    return f


def rng(lines):
    if isinstance(lines, (int, float)):
        return (int(lines), int(lines))
    if isinstance(lines, list) and lines and all(isinstance(x, (int, float)) for x in lines):
        return (int(min(lines[:2])), int(max(lines[:2])))
    return None


def at(ans, path, ranges, functions):
    if norm_file(ans.get("file")) != path:
        return False
    r = rng(ans.get("lines"))
    if r and any(r[0] <= hi and r[1] >= lo for lo, hi in ranges or []):
        return True
    return norm_fn(ans.get("function")) in set(functions or [])


def mcnemar(b, c):
    n = b + c
    if n == 0:
        return 1.0
    k = min(b, c)
    return min(1.0, 2 * sum(math.comb(n, i) for i in range(k + 1)) / 2 ** n)


def read_answer(d, contest, arm):
    """the first 5 suspect objects; [] when the answer has no parsable suspects block; None when there is no answer file"""
    if arm == "E":
        fp = os.path.join(d, f"{contest}-E.json")
        if not os.path.exists(fp):
            return None
        sus = json.load(open(fp)).get("suspects")
    else:
        fp = os.path.join(d, f"{contest}-{arm}.md")
        if not os.path.exists(fp):
            return None
        bs = [b for b in blocks(open(fp, encoding="utf-8", errors="replace").read())
              if isinstance(b, dict) and isinstance(b.get("suspects"), list)]
        if not bs:
            return []
        sus = bs[-1]["suspects"]
    return [s for s in sus if isinstance(s, dict)][:TOP]


def place(s):
    """a suspect's place: (file, function) when it names a function, else (file, line range)"""
    fn = norm_fn(s.get("function"))
    return (norm_file(s.get("file")), "fn", fn) if fn else (norm_file(s.get("file")), "lines", rng(s.get("lines")))


def same_place(p, q):
    if p[0] != q[0]:
        return False
    if p[1] == q[1] == "fn":
        return p[2] == q[2]
    if p[1] == q[1] == "lines" and p[2] and q[2]:
        return p[2][0] <= q[2][1] and p[2][1] >= q[2][0]
    return False


def merge(lists):
    """Arm M. lists = {"S1": [...], "S2": [...], "S3": [...]} (missing or unparsed = []).
    1. Places: a suspect's place is (file, function); a suspect with no function is (file, line range) and joins another
       function-less suspect of the same file whose range overlaps. Within one scout's list only its first suspect at a place counts.
    2. Votes = number of scouts with the place in their first 5. Best rank = the lowest rank any scout gave it.
    3. Order: votes descending, then best rank ascending, then rank sum ascending, then the scout that gave the best rank in the
       order S3, S2, S1 (more tools first), then that scout's list order.
    4. Each place is represented by the suspect of the scout that gave it its best rank (ties: S3, S2, S1). The first 5 places are
       M's answer."""
    groups = []
    for si, arm in enumerate(("S3", "S2", "S1")):
        seen = []
        for r, s in enumerate(lists.get(arm) or [], 1):
            p = place(s)
            if any(same_place(p, q) for q in seen):
                continue
            seen.append(p)
            g = next((g for g in groups if same_place(g["place"], p)), None)
            if g is None:
                groups.append({"place": p, "votes": {arm: r}, "rep": (r, si, s)})
            else:
                g["votes"][arm] = r
                if (r, si) < g["rep"][:2]:
                    g["rep"] = (r, si, s)
    groups.sort(key=lambda g: (-len(g["votes"]), g["rep"][0], sum(g["votes"].values()), g["rep"][1], g["rep"][0]))
    return [dict(g["rep"][2], merge_votes=len(g["votes"]), merge_from=sorted(g["votes"])) for g in groups[:TOP]]


def main():
    samplef, ansd, outf = sys.argv[1:4]
    sample = json.load(open(samplef))
    projects = [p for p in sample["projects"] if p.get("role") == "sample"]
    per, pairs = [], {}
    for p in projects:
        c = p["contest"]
        ans = {a: read_answer(ansd, c, a) for a in ARMS if a != "M"}
        ans["M"] = merge({a: ans[a] for a in SCOUTS}) if all(ans[a] is not None for a in SCOUTS) else None
        known = list(p["known_locations"]) + [{"file": r["file"], "lines": r["lines"], "functions": r["functions"]}
                                              for r in p.get("identifier_only", []) + p.get("excluded_findings", [])]
        rec = {"contest": c, "arms": {}, "locations": []}
        for a in ARMS:
            sus = ans[a]
            rec["arms"][a] = {"answered": sus is not None, "n_suspects": len(sus or []),
                              "false_suspects": sum(1 for s in sus or [] if not any(at(s, k["file"], k["lines"], k["functions"]) for k in known)),
                              "suspects": sus or []}
        for loc in p["known_locations"]:
            lr = {"loc": loc["loc"], "max_severity": loc["max_severity"], "arms": {}}
            for a in ARMS:
                ranks = [i for i, s in enumerate(ans[a] or [], 1) if at(s, loc["file"], loc["lines"], loc["functions"])]
                lr["arms"][a] = {"answered": ans[a] is not None, "best_rank": ranks[0] if ranks else None,
                                 "hit5": bool(ranks), "hit3": bool(ranks and ranks[0] <= 3)}
            rec["locations"].append(lr)
        per.append(rec)

    def test(x, y, k):
        rows = [l["arms"] for r in per for l in r["locations"] if l["arms"][x]["answered"] and l["arms"][y]["answered"]]
        b = sum(1 for a in rows if a[x][k] and not a[y][k])
        c = sum(1 for a in rows if a[y][k] and not a[x][k])
        return {"x": x, "y": y, "metric": k, "n": len(rows), "x_hits": sum(a[x][k] for a in rows), "y_hits": sum(a[y][k] for a in rows),
                "b_x_only": b, "c_y_only": c, "p": mcnemar(b, c)}

    prim = test("E", "M", "hit5")
    complete = all(r["arms"][a]["answered"] for r in per for a in ARMS if a != "M")
    prim["verdict"] = "PASS" if prim["p"] < 0.05 and prim["c_y_only"] > prim["b_x_only"] else "FAIL"
    sec = [test("E", "M", "hit3"), test("E", "S3", "hit5"), test("E", "S3", "hit3"),
           test("S1", "S2", "hit5"), test("S2", "S3", "hit5"), test("S1", "S3", "hit5")]
    proj = {"M_more": 0, "E_more": 0, "tie": 0}
    for r in per:
        m = sum(l["arms"]["M"]["hit5"] for l in r["locations"])
        e = sum(l["arms"]["E"]["hit5"] for l in r["locations"])
        proj["M_more" if m > e else "E_more" if e > m else "tie"] += 1
    proj["p_sign"] = mcnemar(proj["E_more"], proj["M_more"])
    fs = {a: sum(r["arms"][a]["false_suspects"] for r in per) for a in ARMS}
    json.dump({"schema": "agentsmith-scout-1-result/1", "complete": complete, "primary": prim, "secondary": sec,
               "projects_sign_test": proj, "false_suspects": fs, "projects": per}, open(outf, "w"), indent=1)
    print(json.dumps({"primary": prim, "complete": complete, "false_suspects": fs, "projects": proj}))


if __name__ == "__main__":
    main()
