#!/usr/bin/env python3
"""SCOUT-5 grader (prereg §7-§8). No AI. Run after every hand-check and root-cause verdict (and TSK ruling) is committed.

    python3 -I scripts/scout/grade5.py <key5.json> <lists5.json> <records dir> <hand-check answers dir> <root-cause answers dir> \
        <rulings5.json> <usage5.tsv> <hunt answers dir> <toolcheck5.json> <out result5.json>

Per attempt: PROVEN = verify4's rules_1_3 and the final hand check PASS (build_checks4.final_handcheck; UNSURE -> TSK's ruling);
FAKE = rules_1_3 and final FAKE. Known findings of a PROVEN attempt: every SAME in RC-<id>-<tag>.md (SCOUT-4's check at a graded
location) and RC-ANY-<id>.md, with the finding named on its FINDING line ("<contest>:M-01" or "M-01"); a SAME naming no finding of
the contest, an UNSURE, or an unreadable answer needs a ruling {"<id>": {"rootcause": {"<tag>|ANY": "SAME:<code>|DIFFERENT"}}}.
If one answer says SAME and another says DIFFERENT about the same finding for the same attempt, TSK rules (key "conflict:<code>").
Credit: each finding once, each attempt once (the largest matching, then the highest payout).
Payout (Code4rena 2023-24): pie(f) = base * 0.9^(n-1), base 10 High / 3 Medium; a finder's share = pie / n; the AI joins each
credited finding as finder n+1; dollars = HM pool * AI shares / all shares after joining. Bars: low 0.5x (partial duplicate),
high 1.3x (selected for report). Cost: usage5.tsv `<agent key>\t<tokens>` at $4.0 / $4.8 / $5.6 per million tokens.
PASS iff a credited finding has n <= 10, no FAKE, and point earnings > point cost (all over the graded contests).
"""
import itertools
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import build_checks4 as C  # noqa: E402
import grade  # noqa: E402
import scout2_lib as L  # noqa: E402

BASE = {"High": 10.0, "Medium": 3.0}
DECAY = 0.9
RATES = {"low": 4.0, "point": 4.8, "high": 5.6}
BARS = {"low": 0.5, "point": 1.0, "high": 1.3}
LOW_DUP = 10


class Unsettled(Exception):
    pass


def pie(sev, n):
    return BASE[sev] * DECAY ** (n - 1)


def read_usage(f):
    u = {}
    if os.path.exists(f):
        for line in open(f):
            parts = line.rstrip("\n").split("\t")
            if len(parts) >= 2 and parts[1].strip().isdigit():
                u[parts[0].strip()] = int(parts[1])
    return u


def rc_answers(rid, rcd):
    """{tag: (verdict, finding code or None)} for RC-<rid>-<tag>.md and RC-ANY-<rid>.md"""
    out = {}
    if not os.path.isdir(rcd):
        return out
    for f in sorted(os.listdir(rcd)):
        tag = None
        if f == f"RC-ANY-{rid}.md":
            tag = "ANY"
        elif f.startswith(f"RC-{rid}-") and f.endswith(".md"):
            tag = f[len(f"RC-{rid}-"):-3]
        if tag is None:
            continue
        txt = open(os.path.join(rcd, f)).read()
        v = C.verdict(txt, key="ROOTCAUSE", allowed=("SAME", "DIFFERENT", "UNSURE"))
        m = re.search(r"^\s*FINDING:\s*(?:[\w.-]+:)?\s*([HM]-\d+)", txt, re.M)
        out[tag] = (v, f"{m.group(1)[0]}-{int(m.group(1)[2:]):02d}" if m else None)
    return out


def known_of(rid, rcd, rulings, codes, loc_codes):
    """finding codes a PROVEN attempt shows with the same root cause"""
    r = (rulings.get(rid) or {}).get("rootcause") or {}
    same, diff = set(), set()
    for tag, (v, code) in rc_answers(rid, rcd).items():
        if tag in r:
            ru = r[tag]
            if ru.startswith("SAME:"):
                same.add(ru.split(":", 1)[1])
            elif ru != "DIFFERENT":
                raise Unsettled(f"{rid} {tag}: bad ruling {ru}")
            else:
                diff |= set(loc_codes.get(tag, [])) if tag != "ANY" else set()
            continue
        if v == "SAME" and code in codes:
            same.add(code)
        elif v == "DIFFERENT":
            diff |= set(loc_codes.get(tag, [])) if tag != "ANY" else set()
        else:
            raise Unsettled(f"{rid} {tag}: {v or 'unreadable'} ({code}); needs TSK's ruling")
    for code in sorted(same & diff):
        ru = r.get(f"conflict:{code}")
        if ru == "DIFFERENT":
            same.discard(code)
        elif ru != "SAME":
            raise Unsettled(f"{rid}: SAME and DIFFERENT both given for {code}; needs TSK's ruling (conflict:{code})")
    return same


def payout(findings, pool, credited, bar=1.0):
    """AI dollars when it joins each credited finding as one more finder"""
    tot_after, ai = 0.0, 0.0
    for f in findings:
        if f["id"] in credited:
            p = pie(f["severity"], f["n"] + 1)
            ai += bar * p / (f["n"] + 1)
            tot_after += p
        else:
            tot_after += pie(f["severity"], f["n"])
    return pool * ai / tot_after if tot_after else 0.0


def per_finder(findings, pool):
    tot = sum(pie(f["severity"], f["n"]) for f in findings)
    return {f["id"]: pool * pie(f["severity"], f["n"]) / f["n"] / tot for f in findings}


def best_credit(proven_known, findings, pool):
    """each finding once, each attempt once; the assignment with the most findings, then the highest payout"""
    ids = sorted(proven_known)
    best, best_key = {}, (-1, -1.0)
    opts = [sorted(proven_known[i]) + [None] for i in ids]
    for combo in itertools.product(*opts) if ids else [()]:
        picked = [c for c in combo if c]
        if len(picked) != len(set(picked)):
            continue
        key = (len(picked), payout(findings, pool, set(picked)))
        if key > best_key:
            best_key, best = key, {i: c for i, c in zip(ids, combo) if c}
    return best


def grade_contest(p, lp, recd, hcd, rcd, rulings, hunt_items, toolcheck):
    c = p["contest"]
    findings, pool = p["findings5"], p["hm_pool_usd"]
    codes = {f["id"] for f in findings}
    loc_codes = {l["loc"].split("#")[-1]: [x.split(":", 1)[1] for x in l["findings"]] for l in p["known_locations"]}
    atts, proven_known, fakes, n13 = [], {}, 0, 0
    for a in lp["attempts"]:
        rid = a["id"]
        rf = os.path.join(recd, f"{rid}.json")
        if not os.path.exists(rf):
            raise Unsettled(f"{rid}: no verify record")
        rec = json.load(open(rf))
        row = {"id": rid, "found_by": sorted({str(it.get("found_by") or "manual-review") for it in a["items"]}),
               "tool_check": toolcheck.get(rid, "unchecked"), "rules_1_3": bool(rec.get("rules_1_3")), "handcheck": None,
               "proven": False, "known": []}
        if rec.get("rules_1_3"):
            n13 += 1
            raw, fin = C.final_handcheck(rid, hcd, rulings)
            if fin is None:
                raise Unsettled(f"{rid}: hand check {raw or 'unreadable'}; needs TSK's ruling")
            row["handcheck"] = fin
            if fin == "FAKE":
                fakes += 1
            else:
                row["proven"] = True
                proven_known[rid] = known_of(rid, rcd, rulings, codes, loc_codes)
                row["known"] = sorted(proven_known[rid])
        atts.append(row)
    credit = best_credit({k: v for k, v in proven_known.items() if v}, findings, pool)
    credited = set(credit.values())
    earn = {b: payout(findings, pool, credited, BARS[b]) for b in BARS}
    pf = per_finder(findings, pool)
    fmap = {f["id"]: f for f in findings}
    named = {}
    for l in p["known_locations"]:
        hit = any(grade.at(it, l["file"], l["lines"], l["functions"]) for it in hunt_items)
        for x in l["findings"]:
            named[x.split(":", 1)[1]] = named.get(x.split(":", 1)[1], False) or hit
    missed = sorted([f for f in findings if f["id"] not in credited], key=lambda f: -pf[f["id"]])[:5]
    return {
        "contest": c, "hm_pool_usd": pool, "findings": [{"id": f["id"], "severity": f["severity"], "n": f["n"],
                                                         "per_finder_usd": round(pf[f["id"]], 2)} for f in findings],
        "attempts": atts, "rules_1_3": n13, "fake": fakes, "proven": sum(r["proven"] for r in atts),
        "credited": [{"attempt": i, "finding": f, "severity": fmap[f]["severity"], "n": fmap[f]["n"],
                      "found_by": next(r["found_by"] for r in atts if r["id"] == i),
                      "tool_check": next(r["tool_check"] for r in atts if r["id"] == i)} for i, f in sorted(credit.items())],
        "low_dup_credited": sorted(f for f in credited if fmap[f]["n"] <= LOW_DUP),
        "earnings_usd": {b: round(v, 2) for b, v in earn.items()},
        "proven_not_known": [r["id"] for r in atts if r["proven"] and not r["known"]],
        "missed_top5": [{"id": f["id"], "severity": f["severity"], "n": f["n"], "per_finder_usd": round(pf[f["id"]], 2),
                         "place_named_by_hunt": named.get(f["id"], False)} for f in missed],
    }


def main():
    keyf, listsf, recd, hcd, rcd, rulf, usagef, ansd, tcf, outf = sys.argv[1:11]
    key = {p["contest"]: p for p in json.load(open(keyf))["projects"]}
    rulings = json.load(open(rulf)) if os.path.exists(rulf) else {}
    toolcheck = json.load(open(tcf)) if os.path.exists(tcf) else {}
    usage = read_usage(usagef)
    res, graded = [], []
    for lp in json.load(open(listsf))["projects"]:
        c = lp["contest"]
        items = []
        for f in sorted(os.listdir(ansd)):
            if f.startswith(c) and f.endswith(".md"):
                items += L.parse_anomalies(L.read_text(os.path.join(ansd, f)))[0]
        try:
            r = grade_contest(key[c], lp, recd, hcd, rcd, rulings, items, toolcheck)
        except Unsettled as e:
            sys.exit(f"not graded: {e}")
        r["tokens"] = {k: v for k, v in usage.items() if k.startswith(c)}
        res.append(r)
        graded.append(c)
    tokens = sum(v for r in res for v in r["tokens"].values())
    cost = {b: round(tokens / 1e6 * RATES[b], 2) for b in RATES}
    earn = {b: round(sum(r["earnings_usd"][b] for r in res), 2) for b in BARS}
    rule1 = any(r["low_dup_credited"] for r in res)
    rule2 = sum(r["fake"] for r in res) == 0
    rule3 = earn["point"] > cost["point"]
    doc = {"schema": "agentsmith-scout-5-result/1", "graded": graded, "contests": res, "tokens": tokens, "cost_usd": cost,
           "earnings_usd": earn, "rules": {"1_low_dup_known_proven": rule1, "2_no_fake": rule2, "3_earnings_gt_cost": rule3},
           "robust_across_bars": {"earn_low_gt_cost_high": earn["low"] > cost["high"], "earn_high_gt_cost_low": earn["high"] > cost["low"]},
           "verdict": "PASS" if (rule1 and rule2 and rule3) else "FAIL"}
    json.dump(doc, open(outf, "w"), indent=1)
    print(json.dumps({k: doc[k] for k in ("graded", "tokens", "cost_usd", "earnings_usd", "rules", "verdict")}))


if __name__ == "__main__":
    main()
