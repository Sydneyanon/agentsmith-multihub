"""FEEDER-1 frozen grader. Extends eval/brief/CHECKLIST-PILOT/scripts/grade.py (that file is not edited; its matching
functions are copied here unchanged: parse rule aside, norm_file, norm_fn, rng, at, mcnemar).

usage: python3 -I grade.py <sample.json> <DEV-LIB manifest.json> <hints.json> <raw answers dir> <raw poc dir> <out result.json>

Answers: <raw answers dir>/<pick:02d>-<arm>.md (arm A or T), the sub-agent's final message verbatim. Every fenced ```json block
is parsed. TOP answer = the last block that parses to a JSON object. RUNNER-UPS = the last block that parses to a JSON array; its
first 2 elements that are objects are used. No top object: top unparsed (no location match, no catch, counted `unparsed`).
No array: no runner-ups.

Location match (pilot / Phase B rule): reported `file`, normalised (strip "./" and anything up to and including a 12-hex work-dir
component), equals the pick's `main`; and the reported line range [a, b] (a single number counts as [a, a]) intersects one of
the row's `location.lines` ranges (inclusive), or the reported `function` (text before "(", after the last "." or "::") is one
of the row's `location.functions`.
Class match: reported `class` is in the pick's frozen `accepted` set (sample.json). Catch = location match AND class match.

PRIMARY: top-answer location match per arm; exact two-sided McNemar on discordant pairs b (A matched, T not) and
c (T matched, A not): p = min(1, 2 * sum_{i<=min(b,c)} C(b+c, i) / 2^(b+c)); p = 1 when b + c = 0.
SECONDARY (same test, reported, not primary): top catch; loc@3 (top or a runner-up matches location); catch@3 (top or a
runner-up is a catch). Descriptive: false claims (top answer's location matches no DEV-LIB row, any tier and class, located in
the same contest and path with the same file sha256; unparsed not counted), runner-up false claims, PoC present / compiled /
passed (poc_run.py output; top answer only), catch with passing PoC.
FEEDER RECALL (descriptive): per pick, whether the finding's location (same rule; the hint's file is always `main`) matches a
shown hint (and the best 1-based rank), a ranked hint beyond the cap, or a style-dropped Slither detection.
HINT FOLLOWING (descriptive): per attempt, whether the top answer's location overlaps a shown hint of that pick, by the same
rule with the hint as the target (for arm A this is the counterfactual overlap with hints it never saw).
"""
import json
import math
import os
import re
import sys

HEX = re.compile(r"^[0-9a-f]{12}$")
ARMS = ("A", "T")


def blocks(text):
    out = []
    for b in re.findall(r"```json\s*(.*?)```", text, re.S):
        try:
            out.append(json.loads(b))
        except ValueError:
            pass
    return out


def parse(text):
    bs = blocks(text)
    top = next((b for b in reversed(bs) if isinstance(b, dict)), None)
    arr = next((b for b in reversed(bs) if isinstance(b, list)), None)
    runners = [x for x in (arr or []) if isinstance(x, dict)][:2]
    return top, runners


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


def hint_hits(hs, main, ranges, functions):
    return [i for i, h in enumerate(hs, 1)
            if at({"file": main, "lines": h["lines"], "function": h["function"]}, main, ranges, functions)]


def follows(ans, main, shown):
    return any(at(ans, main, [h["lines"]], [h["function"]] if h["function"] else []) for h in shown)


def main():
    sample, man, hintsf, rawd, pocd, out = sys.argv[1:7]
    picks = json.load(open(sample))["picks"]
    rows = json.load(open(man))["rows"]
    byid = {r["id"]: r for r in rows}
    hints = {h["pick"]: h for h in json.load(open(hintsf))["picks"]}
    per = []
    for p in picks:
        row = byid[p["id"]]
        h = hints[p["pick"]]
        known = [r for r in rows if r["contest"] == row["contest"] and r["location"]["file"] == p["main"] and r["sha256"] == row["sha256"]]
        hs, hn, hd = (hint_hits(h[k], p["main"], p["lines"], p["functions"]) for k in ("shown", "not_shown", "style_dropped"))
        rec = {"pick": p["pick"], "id": p["id"], "contest": p["contest"], "class": p["class"], "accepted": p["accepted"],
               "feeder": {"n_shown": h["n_shown"], "in_shown": bool(hs), "best_rank_shown": hs[0] if hs else None,
                          "n_shown_hits": len(hs), "in_not_shown": bool(hn), "in_style_dropped": bool(hd)},
               "arms": {}}

        def grade_one(ans):
            loc = at(ans, p["main"], p["lines"], p["functions"])
            cls = str(ans.get("class", "")).strip()
            mk = [r["id"] for r in known if at(ans, p["main"], r["location"]["lines"], r["location"]["functions"])]
            return {"reported": {k: ans.get(k) for k in ("file", "function", "lines", "class", "title", "severity")},
                    "location_match": loc, "class_match": cls in p["accepted"], "catch": loc and cls in p["accepted"],
                    "matches_known": mk, "false_claim": not mk}

        for arm in ARMS:
            key = f"{p['pick']:02d}-{arm}"
            fp = os.path.join(rawd, key + ".md")
            top, runners = parse(open(fp).read()) if os.path.exists(fp) else (None, [])
            pp = os.path.join(pocd, key + ".json")
            poc = json.load(open(pp)) if os.path.exists(pp) else {"present": False, "compiled": False, "passed": False}
            a = {"answered": os.path.exists(fp), "parsed": top is not None,
                 "poc_present": poc.get("present", False), "poc_compiled": poc.get("compiled", False), "poc_passed": poc.get("passed", False)}
            if top is not None:
                a.update(grade_one(top))
                a["top_at_shown_hint"] = follows(top, p["main"], h["shown"])
            else:
                a.update({"location_match": False, "class_match": False, "catch": False, "matches_known": [], "false_claim": None,
                          "top_at_shown_hint": False})
            a["runner_ups"] = [grade_one(r) for r in runners]
            a["n_runner_ups"] = len(runners)
            a["runner_up_false_claims"] = sum(1 for r in a["runner_ups"] if r["false_claim"])
            a["loc_at3"] = a["location_match"] or any(r["location_match"] for r in a["runner_ups"])
            a["catch_at3"] = a["catch"] or any(r["catch"] for r in a["runner_ups"])
            rec["arms"][arm] = a
        per.append(rec)

    def test(k):
        b = sum(1 for r in per if r["arms"]["A"][k] and not r["arms"]["T"][k])
        c = sum(1 for r in per if r["arms"]["T"][k] and not r["arms"]["A"][k])
        return {"b_A_only": b, "c_T_only": c, "both": sum(1 for r in per if r["arms"]["A"][k] and r["arms"]["T"][k]),
                "neither": sum(1 for r in per if not r["arms"]["A"][k] and not r["arms"]["T"][k]), "p_exact_two_sided": round(mcnemar(b, c), 6)}

    def cnt(arm, k):
        return sum(1 for r in per if r["arms"][arm].get(k))
    summary = {"n_picks": len(per), "pairs_complete": sum(1 for r in per if all(r["arms"][a]["answered"] for a in ARMS))}
    for arm in ARMS:
        summary[arm] = {k: cnt(arm, k) for k in ("answered", "parsed", "location_match", "class_match", "catch", "loc_at3", "catch_at3",
                                                  "false_claim", "poc_present", "poc_compiled", "poc_passed", "top_at_shown_hint")}
        summary[arm]["catch_and_poc_passed"] = sum(1 for r in per if r["arms"][arm]["catch"] and r["arms"][arm]["poc_passed"])
        summary[arm]["runner_ups"] = sum(r["arms"][arm]["n_runner_ups"] for r in per)
        summary[arm]["runner_up_false_claims"] = sum(r["arms"][arm]["runner_up_false_claims"] for r in per)
    summary["primary_location_mcnemar"] = test("location_match")
    summary["secondary"] = {k + "_mcnemar": test(k) for k in ("catch", "loc_at3", "catch_at3")}
    summary["feeder_recall"] = {"in_shown": sum(1 for r in per if r["feeder"]["in_shown"]),
                                "in_shown_or_not_shown": sum(1 for r in per if r["feeder"]["in_shown"] or r["feeder"]["in_not_shown"]),
                                "in_any_including_style": sum(1 for r in per if any(r["feeder"][k] for k in ("in_shown", "in_not_shown", "in_style_dropped"))),
                                "best_ranks_shown": [r["feeder"]["best_rank_shown"] for r in per]}
    json.dump({"schema": "agentsmith-feeder-1-result/1", "summary": summary, "per_pick": per}, open(out, "w"), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
