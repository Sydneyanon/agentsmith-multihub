"""HUNTER-2 frozen grader. Fork of eval/brief/FEEDER-1/scripts/grade.py (41ef08a); the matching functions (norm_file, norm_fn,
rng, at, mcnemar, hint_hits, follows) are copied unchanged. Changes: arms A and H; the top-answer parser skips the tip-verdict
object; PoC is read from poc_grade.py; new: tip verdicts, unlisted suspects, runner use.

usage: python3 -I grade.py <sample.json> <DEV-LIB manifest.json> <hints.json> <raw answers dir> <raw poc dir> <out result.json>
                           <out unlisted-suspects.json>

Answers: <raw answers dir>/<pick:02d>-<arm>.md, the sub-agent's final message verbatim. Every fenced ```json block is parsed.
TIP VERDICTS = the last block that is an object with a "tip_verdicts" key. TOP answer = the last block that is an object WITHOUT
a "tip_verdicts" key. RUNNER-UPS = the last block that parses to a JSON array; its first 2 elements that are objects. No top
object: unparsed (no location match, no catch). (Arm A answers carry no verdict object, so for A this is FEEDER-1's parser.)

Location match (pilot / Phase B / FEEDER-1 rule): reported `file`, normalised (strip "./" and anything up to and including a
12-hex work-dir component), equals the pick's `main`; and the reported line range [a, b] (a single number counts as [a, a])
intersects one of the row's `location.lines` ranges (inclusive), or the reported `function` (text before "(", after the last
"." or "::") is one of the row's `location.functions`. Class match: reported `class` in the pick's frozen `accepted` set.
Catch = location match AND class match.

PRIMARY: top-answer location match per arm; exact two-sided McNemar on discordant pairs b (A matched, H not) and c (H matched,
A not). PASS iff p < 0.05 and c > b. Only complete pairs (both answers present) are graded; the result says how many.
SECONDARY (same test, reported): catch; PoC passed (our run of test/Exploit.t.sol alone, poc_grade.py); catch with PoC passed;
loc@3; catch@3.
TIP VERDICTS (arm H, descriptive): per shown tip, `true_tip` = the tip's place matches the pick's finding by the location rule
(the tip's file is always `main`), `known_tip` = it matches any known row of that file; the agent's verdict (confirmed /
rejected / missing / invalid), and for confirmed ones whether OUR run of the named test passed. Summary: true tips confirmed,
true tips confirmed with our passing run, true tips rejected; non-true tips rejected, non-true tips confirmed; verdicts missing.
Per attempt, `verdicts_complete` = one valid verdict for every shown tip.
UNLISTED SUSPECTS (descriptive only, not judged here): every top answer and runner-up, both arms, whose location matches NO
known row (DEV-LIB rows of the same contest and path with the same file sha256, any tier, any class). Listed in a stable order
(pick, arm A before H, rank top, r1, r2) with id "<pick:02d>-<arm>-<rank>", the reported fields, the top answer's PoC result,
and the ids of other suspects of the same pick at an overlapping place (same rule, each as the other's target), for later review.
FEEDER RECALL and HINT FOLLOWING: as FEEDER-1, with the cap-3 shown list.
RUNNER USE (descriptive): agent runner calls per attempt (poc_grade.py's <key>-runs.json); arm A must show 0.
"""
import json
import math
import os
import re
import sys

HEX = re.compile(r"^[0-9a-f]{12}$")
ARMS = ("A", "H")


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
    top = next((b for b in reversed(bs) if isinstance(b, dict) and "tip_verdicts" not in b), None)
    arr = next((b for b in reversed(bs) if isinstance(b, list)), None)
    runners = [x for x in (arr or []) if isinstance(x, dict)][:2]
    vb = next((b for b in reversed(bs) if isinstance(b, dict) and "tip_verdicts" in b), None)
    verdicts = vb["tip_verdicts"] if vb and isinstance(vb.get("tip_verdicts"), list) else None
    return top, runners, verdicts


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


def same_place(x, y, main):
    """x and y (reported answers) overlap by the location rule, either way round"""
    def tgt(a):
        r = rng(a.get("lines"))
        return [list(r)] if r else [], [norm_fn(a.get("function"))] if norm_fn(a.get("function")) else []
    return at(x, main, *tgt(y)) or at(y, main, *tgt(x))


def norm_verdict(v):
    if not isinstance(v, dict):
        return "invalid"
    s = str(v.get("verdict", "")).strip().lower()
    return s if s in ("confirmed", "rejected") else "invalid"


def main():
    sample, man, hintsf, rawd, pocd, out, outs = sys.argv[1:8]
    picks = json.load(open(sample))["picks"]
    rows = json.load(open(man))["rows"]
    byid = {r["id"]: r for r in rows}
    hints = {h["pick"]: h for h in json.load(open(hintsf))["picks"]}
    per, suspects = [], []
    for p in picks:
        row = byid[p["id"]]
        h = hints[p["pick"]]
        known = [r for r in rows if r["contest"] == row["contest"] and r["location"]["file"] == p["main"] and r["sha256"] == row["sha256"]]
        hs, hn, hd = (hint_hits(h[k], p["main"], p["lines"], p["functions"]) for k in ("shown", "not_shown", "style_dropped"))
        rec = {"pick": p["pick"], "id": p["id"], "contest": p["contest"], "class": p["class"], "accepted": p["accepted"],
               "n_known_rows_in_file": len(known),
               "feeder": {"n_shown": h["n_shown"], "in_shown": bool(hs), "best_rank_shown": hs[0] if hs else None,
                          "n_shown_hits": len(hs), "in_not_shown": bool(hn), "in_style_dropped": bool(hd)},
               "arms": {}}

        def grade_one(ans):
            loc = at(ans, p["main"], p["lines"], p["functions"])
            cls = str(ans.get("class", "")).strip()
            mk = [r["id"] for r in known if at(ans, p["main"], r["location"]["lines"], r["location"]["functions"])]
            return {"reported": {k: ans.get(k) for k in ("file", "contract", "function", "lines", "class", "title", "severity")},
                    "location_match": loc, "class_match": cls in p["accepted"], "catch": loc and cls in p["accepted"],
                    "matches_known": mk, "false_claim": not mk}

        pick_sus = []
        for arm in ARMS:
            key = f"{p['pick']:02d}-{arm}"
            fp = os.path.join(rawd, key + ".md")
            top, runners, verdicts = parse(open(fp).read()) if os.path.exists(fp) else (None, [], None)
            pp = os.path.join(pocd, key + ".json")
            poc = json.load(open(pp)) if os.path.exists(pp) else {"present": False, "compiled": False, "passed": False}
            rp = os.path.join(pocd, key + "-runs.json")
            a = {"answered": os.path.exists(fp), "parsed": top is not None,
                 "poc_present": poc.get("present", False), "poc_compiled": poc.get("compiled", False), "poc_passed": poc.get("passed", False),
                 "agent_runner_calls": json.load(open(rp))["agent_runner_calls"] if os.path.exists(rp) else None}
            if top is not None:
                a.update(grade_one(top))
                a["top_at_shown_hint"] = follows(top, p["main"], h["shown"])
            else:
                a.update({"location_match": False, "class_match": False, "catch": False, "matches_known": [], "false_claim": None,
                          "top_at_shown_hint": False})
            a["catch_and_poc_passed"] = a["catch"] and a["poc_passed"]
            a["runner_ups"] = [grade_one(r) for r in runners]
            a["n_runner_ups"] = len(runners)
            a["runner_up_false_claims"] = sum(1 for r in a["runner_ups"] if r["false_claim"])
            a["loc_at3"] = a["location_match"] or any(r["location_match"] for r in a["runner_ups"])
            a["catch_at3"] = a["catch"] or any(r["catch"] for r in a["runner_ups"])
            if arm == "H":
                vs = verdicts if verdicts is not None else []
                tips = []
                for i, t in enumerate(h["shown"], 1):
                    tans = {"file": p["main"], "lines": t["lines"], "function": t["function"]}
                    v = next((x for x in vs if isinstance(x, dict) and x.get("tip") == i), vs[i - 1] if i <= len(vs) else None)
                    nv = "missing" if v is None else norm_verdict(v)
                    tp = os.path.join(pocd, f"{key}-tip{i}.json")
                    run = json.load(open(tp)) if os.path.exists(tp) else None
                    tips.append({"tip": i, "true_tip": at(tans, p["main"], p["lines"], p["functions"]),
                                 "known_tip": any(at(tans, p["main"], r["location"]["lines"], r["location"]["functions"]) for r in known),
                                 "verdict": nv, "test": v.get("test") if isinstance(v, dict) else None,
                                 "reason": v.get("reason") if isinstance(v, dict) else None,
                                 "our_run_passed": bool(run and run.get("passed")) if nv == "confirmed" else None})
                a["verdict_block_present"] = verdicts is not None
                a["tips"] = tips
                a["verdicts_complete"] = all(t["verdict"] in ("confirmed", "rejected") for t in tips)
            if top is not None:
                pick_sus += [(arm, "top", top, a)] if not a["matches_known"] else []
            pick_sus += [(arm, f"r{j}", r, None) for j, (r, g) in enumerate(zip(runners, a["runner_ups"]), 1) if not g["matches_known"]]
            rec["arms"][arm] = a
        items = []
        for arm, rank, ans, a in pick_sus:
            items.append({"suspect_id": f"{p['pick']:02d}-{arm}-{rank}", "pick": p["pick"], "contest": p["contest"], "main": p["main"],
                          "file_sha256": row["sha256"], "arm": arm, "rank": rank,
                          "reported": {k: ans.get(k) for k in ("file", "contract", "function", "lines", "class", "title", "severity")},
                          "poc_passed": a["poc_passed"] if a else None, "_ans": ans})
        for x in items:
            x["same_place_as"] = [y["suspect_id"] for y in items if y is not x and same_place(x["_ans"], y["_ans"], p["main"])]
        for x in items:
            del x["_ans"]
        suspects += items
        rec["unlisted_suspects"] = [x["suspect_id"] for x in items]
        per.append(rec)

    complete = [r for r in per if all(r["arms"][a]["answered"] for a in ARMS)]

    def test(k):
        b = sum(1 for r in complete if r["arms"]["A"][k] and not r["arms"]["H"][k])
        c = sum(1 for r in complete if r["arms"]["H"][k] and not r["arms"]["A"][k])
        return {"b_A_only": b, "c_H_only": c, "both": sum(1 for r in complete if r["arms"]["A"][k] and r["arms"]["H"][k]),
                "neither": sum(1 for r in complete if not r["arms"]["A"][k] and not r["arms"]["H"][k]), "p_exact_two_sided": round(mcnemar(b, c), 6)}

    def cnt(arm, k):
        return sum(1 for r in complete if r["arms"][arm].get(k))
    summary = {"n_picks": len(per), "pairs_complete": len(complete), "graded_picks": [r["pick"] for r in complete]}
    for arm in ARMS:
        summary[arm] = {k: cnt(arm, k) for k in ("answered", "parsed", "location_match", "class_match", "catch", "loc_at3", "catch_at3",
                                                  "false_claim", "poc_present", "poc_compiled", "poc_passed", "catch_and_poc_passed",
                                                  "top_at_shown_hint")}
        summary[arm]["runner_ups"] = sum(r["arms"][arm]["n_runner_ups"] for r in complete)
        summary[arm]["runner_up_false_claims"] = sum(r["arms"][arm]["runner_up_false_claims"] for r in complete)
        summary[arm]["agent_runner_calls"] = [r["arms"][arm]["agent_runner_calls"] for r in complete]
    pt = test("location_match")
    summary["primary_location_mcnemar"] = pt
    summary["verdict"] = "PASS" if pt["p_exact_two_sided"] < 0.05 and pt["c_H_only"] > pt["b_A_only"] else "FAIL"
    summary["secondary"] = {k + "_mcnemar": test(k) for k in ("catch", "poc_passed", "catch_and_poc_passed", "loc_at3", "catch_at3")}
    tips = [t for r in complete for t in r["arms"]["H"].get("tips", [])]
    summary["tip_verdicts"] = {
        "tips_shown": len(tips), "true_tips": sum(t["true_tip"] for t in tips),
        "true_confirmed": sum(1 for t in tips if t["true_tip"] and t["verdict"] == "confirmed"),
        "true_confirmed_our_run_passed": sum(1 for t in tips if t["true_tip"] and t["verdict"] == "confirmed" and t["our_run_passed"]),
        "true_rejected": sum(1 for t in tips if t["true_tip"] and t["verdict"] == "rejected"),
        "other_rejected": sum(1 for t in tips if not t["true_tip"] and t["verdict"] == "rejected"),
        "other_confirmed": sum(1 for t in tips if not t["true_tip"] and t["verdict"] == "confirmed"),
        "other_confirmed_our_run_passed": sum(1 for t in tips if not t["true_tip"] and t["verdict"] == "confirmed" and t["our_run_passed"]),
        "missing_or_invalid": sum(1 for t in tips if t["verdict"] in ("missing", "invalid")),
        "attempts_verdicts_complete": sum(1 for r in complete if r["arms"]["H"].get("verdicts_complete")),
        "attempts_with_tips": sum(1 for r in complete if r["arms"]["H"].get("tips"))}
    summary["feeder_recall"] = {"in_shown": sum(1 for r in complete if r["feeder"]["in_shown"]),
                                "picks_with_tips": sum(1 for r in complete if r["feeder"]["n_shown"]),
                                "in_shown_or_not_shown": sum(1 for r in complete if r["feeder"]["in_shown"] or r["feeder"]["in_not_shown"]),
                                "in_any_including_style": sum(1 for r in complete if any(r["feeder"][k] for k in ("in_shown", "in_not_shown", "in_style_dropped"))),
                                "best_ranks_shown": [r["feeder"]["best_rank_shown"] for r in complete]}
    cs = {r["pick"] for r in complete}
    summary["unlisted_suspects"] = {"total": sum(1 for s in suspects if s["pick"] in cs),
                                    "by_arm": {a: sum(1 for s in suspects if s["pick"] in cs and s["arm"] == a) for a in ARMS},
                                    "top_answers": sum(1 for s in suspects if s["pick"] in cs and s["rank"] == "top")}
    json.dump({"schema": "agentsmith-hunter-2-result/1", "summary": summary, "per_pick": per}, open(out, "w"), indent=1)
    json.dump({"schema": "agentsmith-hunter-2-unlisted-suspects/1",
               "note": "not judged: reports at places that match no known DEV-LIB row of that file; for later review only",
               "suspects": [s for s in suspects if s["pick"] in cs]}, open(outs, "w"), indent=1)
    print(json.dumps(summary, indent=1))


if __name__ == "__main__":
    main()
