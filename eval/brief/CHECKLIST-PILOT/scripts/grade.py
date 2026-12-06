"""CHECKLIST-PILOT frozen grader.

usage: python3 -I grade.py <sample.json> <DEV-LIB manifest.json> <classmap.json> <raw answers dir> <raw poc dir> <out result.json>

Answers: <raw answers dir>/<pick:02d>-<arm>.md, the sub-agent's final message verbatim. The LAST fenced ```json block is parsed.
Missing file or unparseable block: no catch, counted as `unparsed`.

Location match (Phase B rule, prereg section 3): reported `file`, normalised (strip leading "./" and anything up to and including
a 12-hex work-dir component), equals the row's `main`; and the reported line range [a, b] (a single number counts as [a, a])
intersects one of the row's `location.lines` ranges (inclusive), or the reported `function` (text before "(", after the last
"." or "::") is one of the row's `location.functions`.
Catch = location match AND reported `class` is in the row's frozen accepted set (classmap.json via sample.json `accepted`).

False claim (descriptive): the reported location matches, by the same rule, no DEV-LIB row (any tier, any class) whose located
file is the same contest and path AND has the same file sha256 as the sampled row (same bytes, so line numbers agree). Rows with
neither lines nor functions cannot match. Unparsed answers are counted separately, not as false claims.

PoC: from <raw poc dir>/<key>.json (poc_run.py): present, compiled, passed. Descriptive only.

Paired test: exact two-sided McNemar on discordant pairs b (A caught, B not) and c (B caught, A not):
p = min(1, 2 * sum_{i<=min(b,c)} C(b+c, i) / 2^(b+c)); p = 1 when b + c = 0.
"""
import json
import math
import os
import re
import sys

HEX = re.compile(r"^[0-9a-f]{12}$")


def parse(text):
    blocks = re.findall(r"```json\s*(.*?)```", text, re.S)
    if not blocks:
        return None
    try:
        j = json.loads(blocks[-1])
    except ValueError:
        return None
    return j if isinstance(j, dict) else None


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


def main():
    sample, man, cmp_, rawd, pocd, out = sys.argv[1:7]
    picks = json.load(open(sample))["picks"]
    rows = json.load(open(man))["rows"]
    byid = {r["id"]: r for r in rows}
    per = []
    for p in picks:
        row = byid[p["id"]]
        known = [r for r in rows if r["contest"] == row["contest"] and r["location"]["file"] == p["main"] and r["sha256"] == row["sha256"]]
        rec = {"pick": p["pick"], "id": p["id"], "contest": p["contest"], "class": p["class"], "accepted": p["accepted"], "arms": {}}
        for arm in ("A", "B"):
            key = f"{p['pick']:02d}-{arm}"
            fp = os.path.join(rawd, key + ".md")
            ans = parse(open(fp).read()) if os.path.exists(fp) else None
            pp = os.path.join(pocd, key + ".json")
            poc = json.load(open(pp)) if os.path.exists(pp) else {"present": False, "compiled": False, "passed": False}
            a = {"answered": os.path.exists(fp), "parsed": ans is not None,
                 "poc_present": poc.get("present", False), "poc_compiled": poc.get("compiled", False), "poc_passed": poc.get("passed", False)}
            if ans is not None:
                loc = at(ans, p["main"], p["lines"], p["functions"])
                cls = str(ans.get("class", "")).strip()
                matched_known = [r["id"] for r in known if at(ans, p["main"], r["location"]["lines"], r["location"]["functions"])]
                a.update({"reported": {k: ans.get(k) for k in ("file", "function", "lines", "class", "title", "severity")},
                          "location_match": loc, "class_match": cls in p["accepted"], "catch": loc and cls in p["accepted"],
                          "matches_known": matched_known, "false_claim": not matched_known})
            else:
                a.update({"location_match": False, "class_match": False, "catch": False, "matches_known": [], "false_claim": None})
            rec["arms"][arm] = a
        per.append(rec)

    def cnt(arm, k):
        return sum(1 for r in per if r["arms"][arm].get(k))
    b = sum(1 for r in per if r["arms"]["A"]["catch"] and not r["arms"]["B"]["catch"])
    c = sum(1 for r in per if r["arms"]["B"]["catch"] and not r["arms"]["A"]["catch"])
    pairs_complete = sum(1 for r in per if r["arms"]["A"]["answered"] and r["arms"]["B"]["answered"])
    summary = {"n_picks": len(per), "pairs_complete": pairs_complete}
    for arm in ("A", "B"):
        summary[arm] = {k: cnt(arm, k) for k in ("answered", "parsed", "catch", "location_match", "class_match", "false_claim",
                                                  "poc_present", "poc_compiled", "poc_passed")}
        summary[arm]["catch_and_poc_passed"] = sum(1 for r in per if r["arms"][arm]["catch"] and r["arms"][arm]["poc_passed"])
    summary["mcnemar"] = {"b_A_only": b, "c_B_only": c, "both": sum(1 for r in per if r["arms"]["A"]["catch"] and r["arms"]["B"]["catch"]),
                          "neither": sum(1 for r in per if not r["arms"]["A"]["catch"] and not r["arms"]["B"]["catch"]),
                          "p_exact_two_sided": round(mcnemar(b, c), 6)}
    json.dump({"schema": "agentsmith-checklist-pilot-result/1", "summary": summary, "per_pick": per}, open(out, "w"), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
