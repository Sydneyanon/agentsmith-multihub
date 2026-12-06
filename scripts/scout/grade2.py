#!/usr/bin/env python3
"""SCOUT-2 grader (draft; frozen with the pre-registration). SCOUT-1's grade.py is imported, never edited.

    python3 -I scripts/scout/grade2.py <sample.json> <answers dir> <checkers dir or -> <usage.tsv or -> <out result.json>

Answers: <answers dir>/<contest>-<ARM>.md, the agent's final message verbatim, for ARM in MONEY, PERMS, MATHS, ORDER (lens sweeps),
PLAIN1..PLAIN4 (four independent unlensed sweeps, one neutral prompt), CTRL (SCOUT-1's S1 prompt) and RANK. Checkers: <checkers dir>/<contest>-checkers.json (scripts/scout/scout2-checkers.mts).
usage.tsv: `bundle<TAB>tokens<TAB>...` rows, bundle = <contest>-<ARM> (as SCOUT-1's raw/usage.tsv).

Parsing (scripts/scout/scout2_lib.py):
  lens and PLAIN sweeps  parse_anomalies: the last fenced json block with an "anomalies" list ("strict"); else items salvaged from the text
              after the last "anomalies" key ("salvage"); else no items ("none"). Missing file = not answered.
  CTRL        grade.read_answer (SCOUT-1's rule): last json block with "suspects", first 5 objects in list order.
  RANK        parse_order: last json block with an "order" list. Unknown or repeated ids are ignored; ids left out are appended in
              union order (ranked()). No parsable order = union order. Missing file = not answered.
Unions: build_union of the four parsed lens lists (U), and separately of the four PLAIN lists (P): entries are places (SCOUT-1's
place rule); every item stays a member.

Matching: SCOUT-1's rule exactly (grade.at): same normalised file AND (line ranges intersect inclusive OR the normalised function
is one of the location's functions). An item, suspect or entry member is "true" when it is AT any known row of its contest
(graded, identifier-only and excluded rows all count, as SCOUT-1's false-suspect rule); otherwise it is unmatched.

PRIMARY: two coverage tests, Holm-corrected at family alpha 0.05. Per graded location: U = some item of the four lens lists is AT
  it; P = some item of the four PLAIN lists is AT it; C = one of CTRL's first 5 suspects is AT it. Each test: exact one-sided
  McNemar (binomial, H1: the lens union wins more discordant locations), p = P(X >= c | X ~ Bin(b + c, 1/2)), on the locations
  of projects where both of its arms answered (U: all four lens sweeps; P: all four PLAIN sweeps; C: CTRL).
    P1  U vs C   (b = C only, c = U only)
    P2  U vs P   (b = P only, c = U only)
  Holm: the smaller p is compared with 0.025, and only if it is rejected, the larger with 0.05. A test "passes" iff it is
  rejected under Holm AND c > b.
NOISE GUARD (co-primary, lens union only). Per project: unmatched U entries (places with no member AT a known row) per 1,000
  in-scope lines (sample scope_lines, wc -l). Guard holds iff the median over the projects in P1 is <= NOISE_CEILING (30).
VERDICT. PASS iff P1 passes AND the noise guard holds; anything else FAIL. LENS-EFFECT "confirmed" iff P2 passes, else "not
  confirmed" (whether lenses beat the same amount of unlensed reading).
SECONDARY (reported, no decision):
  - hit@5 and hit@10 of RANK (first k ranked entries, an entry hits when a member is AT) vs CTRL hit@5, exact two-sided McNemar
    (and the one-sided p); RANK hit@k for k in 1, 3, 5, 10, 20 and its coverage at the full list (= U by construction);
  - per lens: locations covered, locations covered by that lens only, pairwise overlap (Jaccard of covered locations), items,
    unmatched items, "outside" items, parse mode; union entries with members from 2+ lenses;
  - noise in items as well as entries; the PLAIN union's noise (same measure) and the per-project lens vs PLAIN noise
    comparison (paired: projects where lens noise is lower vs higher, exact sign test); per-project table; High-only coverage;
  - checker tags on union entries: confirm / kill / no-signal vs true / unmatched, with precision, recall and a one-sided Fisher
    exact test per tag (does the tag separate true from unmatched?); entries whose file had no Slither run are counted apart;
  - clustering: projects where U covers more locations than CTRL vs fewer (exact two-sided sign test);
  - tokens per arm (usage.tsv).
"""
import json
import math
import os
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import grade  # noqa: E402
import scout2_lib as L  # noqa: E402

NOISE_CEILING = 30.0
ALPHA = 0.05
KS = (1, 3, 5, 10, 20)


def mcnemar_one_sided(b, c):
    """P(X >= c), X ~ Bin(b + c, 1/2): exact one-sided McNemar for H1 'the second arm wins more discordant pairs'"""
    n = b + c
    if n == 0:
        return 1.0
    return min(1.0, sum(math.comb(n, i) for i in range(c, n + 1)) / 2 ** n)


def fisher_greater(a, b, c, d):
    """one-sided Fisher exact test on [[a, b], [c, d]] (rows: tagged / not tagged; cols: true / unmatched), H1: tagged rows are
    true more often. p = P(X >= a) under the hypergeometric with the margins fixed."""
    r1, c1, n = a + b, a + c, a + b + c + d
    if n == 0 or r1 == 0 or c1 == 0:
        return 1.0
    tot = math.comb(n, r1)
    return min(1.0, sum(math.comb(c1, x) * math.comb(n - c1, r1 - x) for x in range(a, min(r1, c1) + 1)) / tot)


def holm(t1, t2, alpha=ALPHA):
    """Holm over two one-sided tests: the smaller p against alpha/2, then (only if rejected) the larger against alpha. Sets
    holm_alpha (the level each test was compared with), rejected and passes (rejected AND c > b) on each."""
    first, second = sorted((t1, t2), key=lambda t: t["p_one_sided_y_better"])
    first["holm_alpha"], second["holm_alpha"] = alpha / 2, alpha
    first["rejected"] = first["p_one_sided_y_better"] < alpha / 2
    second["rejected"] = first["rejected"] and second["p_one_sided_y_better"] < alpha
    for t in (t1, t2):
        t["passes"] = t["rejected"] and t["c_y_only"] > t["b_x_only"]


def known_rows(p):
    return list(p["known_locations"]) + [{"file": r["file"], "lines": r["lines"], "functions": r["functions"]}
                                         for r in p.get("identifier_only", []) + p.get("excluded_findings", []) if r.get("file")]


def is_true(it, known):
    return any(grade.at(it, k["file"], k["lines"], k["functions"]) for k in known)


def usage(path):
    out = {}
    if not path or path == "-" or not os.path.exists(path):
        return out
    for i, line in enumerate(open(path)):
        f = line.rstrip("\n").split("\t")
        if i == 0 and f[0] == "bundle":
            continue
        if len(f) >= 2 and f[1].isdigit():
            out[f[0]] = int(f[1])
    return out


def grade_project(p, ansd, chkd):
    c = p["contest"]
    known = known_rows(p)
    lens = {}
    for a in L.LENS_ARMS:
        t = L.read_text(os.path.join(ansd, f"{c}-{a}.md"))
        items, mode = L.parse_anomalies(t) if t is not None else ([], "missing")
        lens[a] = {"answered": t is not None, "mode": mode, "items": items}
    plain = {}
    for a in L.PLAIN_ARMS:
        t = L.read_text(os.path.join(ansd, f"{c}-{a}.md"))
        items, mode = L.parse_anomalies(t) if t is not None else ([], "missing")
        plain[a] = {"answered": t is not None, "mode": mode, "items": items}
    p_entries = L.build_union({a: plain[a]["items"] for a in L.PLAIN_ARMS}, L.PLAIN_ARMS)
    ctrl = grade.read_answer(ansd, c, L.CTRL)
    rank_t = L.read_text(os.path.join(ansd, f"{c}-{L.RANK}.md"))
    entries = L.build_union({a: lens[a]["items"] for a in L.LENS_ARMS})
    order = L.parse_order(rank_t) if rank_t is not None else None
    ranked, appended = L.ranked(entries, order)
    sig_f = os.path.join(chkd, f"{c}-checkers.json") if chkd and chkd != "-" else None
    chk = json.load(open(sig_f)) if sig_f and os.path.exists(sig_f) else None
    signals = chk["signals"] if chk else None
    slither_files = {r["file"] for r in (chk or {}).get("slither", []) if r.get("state") == "ran"}
    u_ans = all(lens[a]["answered"] for a in L.LENS_ARMS)
    p_ans = all(plain[a]["answered"] for a in L.PLAIN_ARMS)
    rec = {"contest": c, "scope_lines": p["scope_lines"], "u_answered": u_ans, "p_answered": p_ans, "ctrl_answered": ctrl is not None,
           "rank_answered": rank_t is not None, "rank_parsed": order is not None, "rank_ids_appended": appended if rank_t is not None else None,
           "lens": {}, "union_entries": len(entries), "union_items": sum(len(e["members"]) for e in entries),
           "entries_multi_lens": sum(1 for e in entries if len({m["arm"] for m in e["members"]}) > 1), "locations": []}
    for a in L.LENS_ARMS:
        its = lens[a]["items"]
        rec["lens"][a] = {"answered": lens[a]["answered"], "mode": lens[a]["mode"], "items": len(its),
                          "unmatched_items": sum(1 for it in its if not is_true(it, known)),
                          "outside_items": sum(1 for it in its if str(it.get("lens", "")).lower() == "outside")}
    ent_true = [any(is_true(m["item"], known) for m in e["members"]) for e in entries]
    rec["unmatched_entries"] = sum(1 for t in ent_true if not t)
    rec["unmatched_items"] = sum(rec["lens"][a]["unmatched_items"] for a in L.LENS_ARMS)
    kl = max(p["scope_lines"], 1) / 1000.0
    rec["noise_entries_per_kloc"] = round(rec["unmatched_entries"] / kl, 3)
    rec["noise_items_per_kloc"] = round(rec["unmatched_items"] / kl, 3)
    p_true = [any(is_true(m["item"], known) for m in e["members"]) for e in p_entries]
    rec["plain"] = {a: {"answered": plain[a]["answered"], "mode": plain[a]["mode"], "items": len(plain[a]["items"]),
                        "unmatched_items": sum(1 for it in plain[a]["items"] if not is_true(it, known))} for a in L.PLAIN_ARMS}
    rec["plain_union_entries"] = len(p_entries)
    rec["plain_unmatched_entries"] = sum(1 for t in p_true if not t)
    rec["plain_noise_entries_per_kloc"] = round(rec["plain_unmatched_entries"] / kl, 3)
    rec["plain_noise_items_per_kloc"] = round(sum(v["unmatched_items"] for v in rec["plain"].values()) / kl, 3)
    rec["ctrl_false_suspects"] = sum(1 for s in ctrl or [] if not is_true(s, known))
    # checker tags on entries
    if signals is not None:
        tags = []
        for e, t in zip(entries, ent_true):
            tags.append({"id": e["id"], "tag": L.entry_tag(e, signals), "true": t,
                         "slither_ran_on_file": any(L.same_file(m["item"].get("file"), f) for m in e["members"] for f in slither_files)})
        rec["checker_tags"] = tags
    for loc in p["known_locations"]:
        hit = lambda it: grade.at(it, loc["file"], loc["lines"], loc["functions"])  # noqa: E731
        lr = {"loc": loc["loc"], "max_severity": loc["max_severity"], "lens": {a: any(hit(it) for it in lens[a]["items"]) for a in L.LENS_ARMS}}
        lr["U"] = any(lr["lens"].values())
        lr["P"] = any(hit(it) for a in L.PLAIN_ARMS for it in plain[a]["items"])
        lr["plain"] = {a: any(hit(it) for it in plain[a]["items"]) for a in L.PLAIN_ARMS}
        cr = [i for i, s in enumerate(ctrl or [], 1) if hit(s)]
        lr["C"] = bool(cr)
        lr["C_best_rank"] = cr[0] if cr else None
        rr = [i for i, e in enumerate(ranked, 1) if L.entry_at(e, loc)]
        lr["R_best_rank"] = rr[0] if rr and rank_t is not None else None
        for k in KS:
            lr[f"R@{k}"] = bool(rank_t is not None and rr and rr[0] <= k)
        rec["locations"].append(lr)
    return rec


def paired(per, x_ok, y_ok, x_key, y_key):
    rows = [(l, r) for r in per if x_ok(r) and y_ok(r) for l in r["locations"]]
    b = sum(1 for l, _ in rows if l[x_key] and not l[y_key])
    c = sum(1 for l, _ in rows if l[y_key] and not l[x_key])
    return {"x": x_key, "y": y_key, "n": len(rows), "x_hits": sum(l[x_key] for l, _ in rows), "y_hits": sum(l[y_key] for l, _ in rows),
            "b_x_only": b, "c_y_only": c, "p_one_sided_y_better": mcnemar_one_sided(b, c), "p_two_sided": grade.mcnemar(b, c)}


def main():
    samplef, ansd, chkd, usagef, outf = sys.argv[1:6]
    projects = [p for p in json.load(open(samplef))["projects"] if p.get("role") == "sample"]
    per = [grade_project(p, ansd, chkd) for p in projects]
    both = lambda r: r["u_answered"] and r["ctrl_answered"]  # noqa: E731
    up = lambda r: r["u_answered"] and r["p_answered"]  # noqa: E731
    prim = paired(per, both, lambda r: True, "C", "U")
    prim["metric"] = "P1 coverage: U (union of the four lens sweeps, anywhere) vs C (CTRL top 5)"
    p2 = paired(per, up, lambda r: True, "P", "U")
    p2["metric"] = "P2 coverage: U (lens union) vs P (union of the four PLAIN sweeps)"
    p2["left_out"] = [r["contest"] for r in per if not up(r)]
    holm(prim, p2)
    noise_vals = [r["noise_entries_per_kloc"] for r in per if both(r)]
    guard = {"metric": "unmatched union entries per 1,000 in-scope lines, median over projects", "ceiling": NOISE_CEILING,
             "median": statistics.median(noise_vals) if noise_vals else None, "per_project": {r["contest"]: r["noise_entries_per_kloc"] for r in per}}
    guard["holds"] = guard["median"] is not None and guard["median"] <= NOISE_CEILING
    prim["verdict"] = "PASS" if (prim["passes"] and guard["holds"]) else "FAIL"
    p2["lens_effect"] = "confirmed" if p2["passes"] else "not confirmed"
    prim["left_out"] = [r["contest"] for r in per if not both(r)]
    pn = [(r["noise_entries_per_kloc"], r["plain_noise_entries_per_kloc"]) for r in per if up(r)]
    noise_cmp = {"plain_union_noise_median": statistics.median([y for _, y in pn]) if pn else None,
                 "lens_union_noise_median_same_projects": statistics.median([x for x, _ in pn]) if pn else None,
                 "lens_lower": sum(1 for x, y in pn if x < y), "plain_lower": sum(1 for x, y in pn if y < x), "tie": sum(1 for x, y in pn if x == y)}
    noise_cmp["p_sign"] = grade.mcnemar(noise_cmp["lens_lower"], noise_cmp["plain_lower"])
    noise_cmp["plain_items_per_kloc_median"] = statistics.median([r["plain_noise_items_per_kloc"] for r in per if up(r)]) if pn else None
    rank_ok = lambda r: r["rank_answered"] and r["ctrl_answered"] and r["u_answered"]  # noqa: E731
    sec = {"rank_vs_ctrl": [paired(per, rank_ok, lambda r: True, "C", "R@5"), paired(per, rank_ok, lambda r: True, "C", "R@10")],
           "rank_hit_at_k": {k: sum(l[f"R@{k}"] for r in per if rank_ok(r) for l in r["locations"]) for k in KS},
           "rank_locations": sum(len(r["locations"]) for r in per if rank_ok(r))}
    lens_cov = {a: {l["loc"] for r in per if both(r) for l in r["locations"] if l["lens"][a]} for a in L.LENS_ARMS}
    sec["lens"] = {a: {"covered": len(lens_cov[a]),
                       "unique": len(lens_cov[a] - set().union(*[lens_cov[b] for b in L.LENS_ARMS if b != a])),
                       "items": sum(r["lens"][a]["items"] for r in per), "unmatched_items": sum(r["lens"][a]["unmatched_items"] for r in per),
                       "outside_items": sum(r["lens"][a]["outside_items"] for r in per),
                       "parse_modes": {m: sum(1 for r in per if r["lens"][a]["mode"] == m) for m in ("strict", "salvage", "none", "missing")}}
                   for a in L.LENS_ARMS}
    sec["lens_jaccard"] = {f"{a}|{b}": (round(len(lens_cov[a] & lens_cov[b]) / len(lens_cov[a] | lens_cov[b]), 3) if lens_cov[a] | lens_cov[b] else None)
                           for i, a in enumerate(L.LENS_ARMS) for b in L.LENS_ARMS[i + 1:]}
    sec["entries_multi_lens"] = sum(r["entries_multi_lens"] for r in per)
    sec["union_entries"] = sum(r["union_entries"] for r in per)
    sec["noise_items_per_kloc_median"] = statistics.median([r["noise_items_per_kloc"] for r in per if both(r)]) if any(both(r) for r in per) else None
    hi = [(l, r) for r in per if both(r) for l in r["locations"] if l["max_severity"] == "High"]
    sec["high_only"] = {"n": len(hi), "U": sum(l["U"] for l, _ in hi), "C": sum(l["C"] for l, _ in hi)}
    proj = {"U_more": 0, "C_more": 0, "tie": 0}
    for r in per:
        if not both(r):
            continue
        u = sum(l["U"] for l in r["locations"])
        cc = sum(l["C"] for l in r["locations"])
        proj["U_more" if u > cc else "C_more" if cc > u else "tie"] += 1
    proj["p_sign"] = grade.mcnemar(proj["C_more"], proj["U_more"])
    sec["projects_sign_test"] = proj
    tags = [t for r in per for t in r.get("checker_tags", [])]
    chk = {"entries_tagged": len(tags), "entries_on_files_slither_ran": sum(t["slither_ran_on_file"] for t in tags)}
    for tag in ("confirm", "kill"):
        a = sum(1 for t in tags if t["tag"] == tag and t["true"])
        b = sum(1 for t in tags if t["tag"] == tag and not t["true"])
        c = sum(1 for t in tags if t["tag"] != tag and t["true"])
        d = sum(1 for t in tags if t["tag"] != tag and not t["true"])
        if tag == "confirm":
            chk[tag] = {"tagged_true": a, "tagged_unmatched": b, "untagged_true": c, "untagged_unmatched": d,
                        "precision": round(a / (a + b), 3) if a + b else None, "recall": round(a / (a + c), 3) if a + c else None,
                        "base_rate_true": round((a + c) / (a + b + c + d), 3) if tags else None, "p_fisher_one_sided": fisher_greater(a, b, c, d)}
        else:  # a kill should land on unmatched entries: test unmatched-vs-true with the roles swapped
            chk[tag] = {"tagged_unmatched": b, "tagged_true": a, "untagged_unmatched": d, "untagged_true": c,
                        "precision_unmatched": round(b / (a + b), 3) if a + b else None, "true_entries_killed": a,
                        "p_fisher_one_sided": fisher_greater(b, a, d, c)}
    sec["checkers"] = chk
    use = usage(usagef)
    sec["tokens"] = {arm: sum(v for k, v in use.items() if k.endswith(f"-{arm}")) for arm in L.LENS_ARMS + L.PLAIN_ARMS + (L.CTRL, L.RANK)}
    sec["tokens"]["total"] = sum(use.values())
    sec["tokens"]["attempts_over_200k"] = sorted(k for k, v in use.items() if v > 200000)
    complete = all(r["u_answered"] and r["p_answered"] and r["ctrl_answered"] and r["rank_answered"] for r in per)
    sec["noise_lens_vs_plain"] = noise_cmp
    pl_cov = {a: {l["loc"] for r in per if up(r) for l in r["locations"] if l["plain"][a]} for a in L.PLAIN_ARMS}
    sec["plain"] = {a: {"covered": len(pl_cov[a]), "items": sum(r["plain"][a]["items"] for r in per),
                        "parse_modes": {m: sum(1 for r in per if r["plain"][a]["mode"] == m) for m in ("strict", "salvage", "none", "missing")}}
                    for a in L.PLAIN_ARMS}
    sec["plain_jaccard_mean"] = (round(statistics.mean([len(pl_cov[a] & pl_cov[b]) / len(pl_cov[a] | pl_cov[b])
                                                         for i, a in enumerate(L.PLAIN_ARMS) for b in L.PLAIN_ARMS[i + 1:]
                                                         if pl_cov[a] | pl_cov[b]]), 3)
                                 if any(pl_cov[a] for a in L.PLAIN_ARMS) else None)
    sec["lens_jaccard_mean"] = (round(statistics.mean([v for v in sec["lens_jaccard"].values() if v is not None]), 3)
                                if any(v is not None for v in sec["lens_jaccard"].values()) else None)
    doc = {"schema": "agentsmith-scout-2-result/2", "complete": complete, "primary": prim, "primary_lens_effect": p2,
           "noise_guard": guard, "secondary": sec,
           "projects": per}
    json.dump(doc, open(outf, "w"), indent=1)
    print(json.dumps({"primary": {k: prim[k] for k in ("n", "x_hits", "y_hits", "b_x_only", "c_y_only", "p_one_sided_y_better", "holm_alpha", "verdict")},
                      "lens_effect": {k: p2[k] for k in ("n", "x_hits", "y_hits", "b_x_only", "c_y_only", "p_one_sided_y_better", "holm_alpha", "lens_effect")},
                      "noise_median": guard["median"], "complete": complete}))


if __name__ == "__main__":
    main()
