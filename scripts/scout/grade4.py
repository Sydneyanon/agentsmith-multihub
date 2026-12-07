#!/usr/bin/env python3
"""SCOUT-4 grader (prereg §5-§7). No AI. Run only on TSK's word, after every hand-check and root-cause verdict is committed.

    python3 -I scripts/scout/grade4.py <sample4.json> <lists4.json> <pools4.json> <records dir> <hand-check answers dir>
        <root-cause answers dir> <rulings.json> <usage4.tsv> <out result4.json>

Per attempt (lists4.json):
  PROVEN        verify4's rules_1_3 and the hand check's final verdict PASS (HC-<id>.md `VERDICT:`; UNSURE or unreadable -> TSK's
                ruling in rulings.json {"<id>": {"handcheck": "PASS|FAKE"}}); a missing ruling stops the grader.
  false proven  rules_1_3 and final verdict FAKE. Rate = false proven / attempts that passed rules 1-3 (§7.3; a false "proven" is
                defined in §5 as a test that passes 1-3 and fails 4).
  known         per graded location the attempt is AT (scout2_lib.entry_at = grade.at, unchanged): RC-<id>-<loc tag>.md
                `ROOTCAUSE:` SAME counts; UNSURE or unreadable -> rulings {"<id>": {"rootcause": {"<tag>": "SAME|DIFFERENT"}}};
                a missing ruling stops the grader.
K_<arm> per project (errata E2, deciding) = known bugs counted one per proven attempt and one per location (one_per_attempt) over
the attempts whose place is in that arm's top 10; K_<arm>_locations (reported, not deciding) = graded locations with a known
proven attempt there (AI, ENG from lists4 "arms"; MERGE = an attempt whose place is the same place as one of the MERGE top 10, grade.same_place).
Tokens per known bug proven = (sweep + every attempt that has AI in its arms) / K_AI, over graded projects; usage4.tsv holds
`<key>\t<tokens>` lines, keys `<contest>-SWEEP` and attempt ids. A project is graded only when every attempt has a record and a
usage line (§8 stop rule: graded on the projects whose attempts are complete).
Continuity (secondary): known locations in the top 10 of PROVEN-FIRST, AI, ENG, MERGE, and RND (mean of draws 0..9,999 of
scout3_lib.draw, seed 20261208).
PILOT-PASS iff (§7): K_AI >= 2 in total and >= 1 on each graded project; K_AI >= K_ENG summed over projects with an ENG arm;
false-proven rate <= 0.20; tokens per known bug proven <= 1,500,000.
"""
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_checks4 as C  # noqa: E402
import grade  # noqa: E402
import grade3  # noqa: E402
import scout2_lib as L  # noqa: E402
import scout3_lib as T  # noqa: E402
import scout4_lib as S  # noqa: E402

R = 10000
MAX_FALSE = 0.20
MAX_TOKENS_PER_KNOWN = 1_500_000


class Unsettled(Exception):
    pass


def read_usage(f):
    u = {}
    for line in open(f):
        parts = line.strip().split("\t")
        if len(parts) == 2 and parts[1].isdigit():
            u[parts[0]] = int(parts[1])
    return u


def rc_final(rid, tag, rcd, rulings):
    f = os.path.join(rcd, f"RC-{rid}-{tag}.md")
    v = C.verdict(open(f).read(), "ROOTCAUSE", ("SAME", "DIFFERENT", "UNSURE")) if os.path.exists(f) else None
    if v in ("SAME", "DIFFERENT"):
        return v, v
    r = ((rulings.get(rid) or {}).get("rootcause") or {}).get(tag)
    return v, (r if r in ("SAME", "DIFFERENT") else None)


def one_per_attempt(known_lists):
    """errata E2: known bugs counted one per proven attempt and one per location (largest matching of attempts to the locations
    each proved with the same root cause), so one test cannot count as several known bugs"""
    owner = {}

    def take(i, seen):
        for j in known_lists[i]:
            if j not in seen:
                seen.add(j)
                if j not in owner or take(owner[j], seen):
                    owner[j] = i
                    return True
        return False
    return sum(1 for i in range(len(known_lists)) if take(i, set()))


def rnd_mean(p, pool, n=S.N, r=R):
    locs = p["known_locations"]
    cov = {id(x): frozenset(j for j, l in enumerate(locs) if grade.at(x, l["file"], l["lines"], l["functions"])) for x in pool}
    tot = 0
    for d in range(r):
        tot += len(frozenset().union(*(cov[id(x)] for x in T.draw(pool, n, S.SEED, p["contest"], d))))
    return tot / r


def grade_project(p, pl, pool, recs, hcd, rcd, rulings, usage, r=R):
    c = p["contest"]
    locs = p["known_locations"]
    merge_places = [e["place"] for e in pl["merge"][:S.N]]
    rows = []
    for a in pl["attempts"]:
        rec = recs[a["id"]]
        row = {"id": a["id"], "arms": list(a["arms"]), "tokens": usage[a["id"]], "compiled": bool(rec.get("compiled")),
               "passed": bool(rec.get("passed")), "lint": rec["lint"]["status"], "rules_1_3": bool(rec.get("rules_1_3")),
               "handcheck": None, "proven": False, "false_proven": False, "matched": {}, "known": []}
        if any(grade.same_place(a["grade_place"], q) for q in merge_places):
            row["arms"].append("MERGE")
        if row["rules_1_3"]:
            raw, fin = C.final_handcheck(a["id"], hcd, rulings)
            if fin is None:
                raise Unsettled(f"{a['id']}: hand check {raw or 'unreadable'} without a TSK ruling")
            row["handcheck"] = {"verdict": raw, "final": fin}
            row["proven"] = fin == "PASS"
            row["false_proven"] = fin == "FAKE"
        if row["proven"]:
            entry = {"members": [{"item": it} for it in a["items"]]}
            for j, loc in enumerate(locs):
                if L.entry_at(entry, loc):
                    tag = loc["loc"].split("#")[-1]
                    raw, fin = rc_final(a["id"], tag, rcd, rulings)
                    if fin is None:
                        raise Unsettled(f"{a['id']} {tag}: root cause {raw or 'unreadable'} without a TSK ruling")
                    row["matched"][tag] = {"verdict": raw, "final": fin}
                    if fin == "SAME":
                        row["known"].append(j)
        rows.append(row)

    def k(arm):
        return len({j for rw in rows if arm in rw["arms"] for j in rw["known"]})

    def k_strict(arm):
        return one_per_attempt([rw["known"] for rw in rows if arm in rw["arms"]])

    has_eng = pl["eng"] is not None
    proven_ids = [rw for rw in rows if rw["proven"]]
    ai = pl["ai"]
    pf = sorted(ai, key=lambda e: not any(grade.same_place(e["place"], next(a for a in pl["attempts"] if a["id"] == rw["id"])["grade_place"])
                                          for rw in proven_ids))
    cont = {"PROVEN_FIRST": sum(grade3.cov_vec(pf, locs, S.N)), "AI": sum(grade3.cov_vec(ai, locs, S.N)),
            "ENG": sum(grade3.cov_vec(pl["eng"], locs, S.N)) if has_eng else None,
            "MERGE": sum(grade3.cov_vec(pl["merge"], locs, S.N)), "RND_mean": rnd_mean(p, pool, S.N, r)}
    sweep = usage[f"{c}-SWEEP"]
    return {"contest": c, "locations": len(locs), "has_eng": has_eng, "K_AI": k_strict("AI"),
            "K_ENG": k_strict("ENG") if has_eng else None, "K_MERGE": k_strict("MERGE"),
            "K_AI_locations": k("AI"), "K_ENG_locations": k("ENG") if has_eng else None, "K_MERGE_locations": k("MERGE"), "tokens_sweep": sweep, "tokens_attempts": sum(rw["tokens"] for rw in rows),
            "tokens_ai": sweep + sum(rw["tokens"] for rw in rows if "AI" in rw["arms"]), "attempts": len(rows),
            "compiled": sum(rw["compiled"] for rw in rows), "passed": sum(rw["passed"] for rw in rows),
            "rules_1_3": sum(rw["rules_1_3"] for rw in rows), "proven": len(proven_ids),
            "false_proven": sum(rw["false_proven"] for rw in rows),
            "unmatched_proven": [rw["id"] for rw in rows if rw["proven"] and not rw["known"]],
            "matched_different": [rw["id"] for rw in rows if rw["matched"] and not rw["known"]],
            "continuity_top10": cont, "rows": rows}


def verdict(projs):
    kai = sum(p["K_AI"] for p in projs)
    e = [p for p in projs if p["has_eng"]]
    kai_e, keng = sum(p["K_AI"] for p in e), sum(p["K_ENG"] for p in e)
    r13 = sum(p["rules_1_3"] for p in projs)
    fp = sum(p["false_proven"] for p in projs)
    rate = fp / r13 if r13 else 0.0
    tok = sum(p["tokens_ai"] for p in projs)
    tpk = tok / kai if kai else None
    rules = {"1_K_AI": bool(projs) and kai >= 2 and all(p["K_AI"] >= 1 for p in projs),
             "2_AI_vs_ENG": kai_e >= keng,
             "3_false_proven": rate <= MAX_FALSE,
             "4_tokens": tpk is not None and tpk <= MAX_TOKENS_PER_KNOWN}
    return {"K_AI": kai, "K_AI_locations": sum(p["K_AI_locations"] for p in projs), "K_AI_on_eng_projects": kai_e, "K_ENG": keng, "K_MERGE": sum(p["K_MERGE"] for p in projs),
            "rules_1_3": r13, "false_proven": fp, "false_proven_rate": rate, "tokens_ai": tok, "tokens_per_known": tpk,
            "rules": rules, "verdict": "PILOT-PASS" if all(rules.values()) else "PILOT-FAIL"}


def grade_all(sample, lists, pools, recd, hcd, rcd, rulings, usage, r=R):
    keys = {p["contest"]: p for p in sample["projects"]}
    projs, skipped = [], []
    for pl in lists["projects"]:
        c = pl["contest"]
        recs = {}
        for a in pl["attempts"]:
            f = os.path.join(recd, f"{a['id']}.json")
            if os.path.exists(f):
                recs[a["id"]] = json.load(open(f))
        missing = [a["id"] for a in pl["attempts"] if a["id"] not in recs or a["id"] not in usage]
        if missing or f"{c}-SWEEP" not in usage:
            skipped.append({"contest": c, "missing": missing + ([] if f"{c}-SWEEP" in usage else [f"{c}-SWEEP"])})
            continue
        projs.append(grade_project(keys[c], pl, pools[c]["pool"], recs, hcd, rcd, rulings, usage, r))
    return {"schema": "agentsmith-scout-4-result/1", "N": S.N, "projects": projs, "not_graded": skipped, **verdict(projs)}


def main():
    a = sys.argv[1:10]
    sample, lists, pools = json.load(open(a[0])), json.load(open(a[1])), json.load(open(a[2]))["pools"]
    rulings = json.load(open(a[6])) if os.path.exists(a[6]) else {}
    try:
        res = grade_all(sample, lists, pools, a[3], a[4], a[5], rulings, read_usage(a[7]))
    except Unsettled as e:
        sys.exit(f"not graded: {e}")
    json.dump(res, open(a[8], "w"), indent=1)
    print(json.dumps({k: res[k] for k in ("verdict", "K_AI", "K_ENG", "K_MERGE", "false_proven_rate", "tokens_per_known", "rules")}))


if __name__ == "__main__":
    main()
