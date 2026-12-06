#!/usr/bin/env python3
"""SCOUT-3 grader (draft; frozen with the pre-registration). SCOUT-1's grade.py, SCOUT-2's grade2.py and scout2_lib.py are
imported, never edited.

    python3 -I scripts/scout/grade3.py <sample3.json> <bundles-sweep3.json> <pools3.json> <answers dir> <checkers dir> \
        <engines dir> <usage.tsv or -> <out result.json>

Inputs: <answers dir>/<contest>-SWEEP.md (the sweep's final message verbatim); <checkers dir>/<contest>-checkers.json
(scout2-checkers.mts); <engines dir>/<contest>-ENGINES.json (engines_list.py); pools3.json (scout3_pools.py); the batch order
from bundles-sweep3.json.

GRADED SET. A batch is complete when every project in it has a SWEEP answer file (an answer with no JSON block is a finished
  sweep, graded as given). Only the projects of complete batches are graded; the rest are listed. DESCRIPTIVE ONLY (no PASS or
  FAIL) when fewer than MIN_BATCHES complete batches exist.
LISTS per project (each an ordered list of places; a place covers a location when one of its member items is AT it, grade.at):
  SWEEP     parse_anomalies (SCOUT-2's parser) -> scout3_lib.order_sweep: build_union on the one list, stable sort by checker tag
            (confirm, no-signal, kill; within a tag the sweep's own order). No checker file = every place no-signal.
  SWEEP_RAW the same places in the sweep's own order (secondary: what the sort adds).
  ENGINES   engines_list.py's ranked places. If it holds fewer than N places, it is padded to N with places drawn uniformly
            (seed ENGINE_PAD_SEED) from the function pool minus places already on the list (grade.same_place); the shortfall is
            reported. No ENGINES file: the project is left out of the ENGINES test and listed.
  RANDOM    N places drawn uniformly without replacement from the pool (the whole pool when it is smaller than N), seed
            (RANDOM_SEED, contest, N, draw d), d = 0..R-1.
  A list shorter than N (SWEEP, or a pool smaller than N) is used whole; SWEEP is never padded.
METRIC. Per graded location and list: covered within the first N places, N in (10, 25, 50).
PRIMARY (N = 10; TSK 7 Dec, was 25), two one-sided tests, Holm at family alpha 0.05 (smaller p against 0.025, then the larger against 0.05):
  T_ENG  SWEEP vs ENGINES: exact one-sided McNemar (grade2.mcnemar_one_sided), b = ENGINES only, c = SWEEP only, over the graded
         locations of projects with an ENGINES file. Passes iff rejected under Holm AND c > b.
  T_RND  SWEEP vs RANDOM: Monte Carlo test against the random list's distribution. S = locations SWEEP covers in its first N
         (all graded projects). X_d = locations covered by draw d (each project its own draw). p = (1 + #{d: X_d >= S}) / (R + 1),
         R = 10,000. Passes iff rejected under Holm AND S > mean(X).
  PASS iff T_ENG and T_RND both pass (and the graded set is not DESCRIPTIVE ONLY). Anything else FAIL; kept either way.
SECONDARY (reported, no decision): the same two tests at N = 10 and 50 (unadjusted); per-location exact expectation of RANDOM
  coverage (hypergeometric) next to the Monte Carlo mean; draw 0 as a fixed-seed paired list (McNemar vs SWEEP); SWEEP vs
  SWEEP_RAW at each N (two-sided and one-sided McNemar); whole-list coverage of SWEEP, of the full pool and of the full engines
  list; noise as SCOUT-2 (unmatched places and items per 1,000 in-scope lines, median over projects); checker tags vs truth on
  SWEEP places (Fisher, grade2.fisher_greater); High-only coverage at N = 25; projects where SWEEP covers more than ENGINES vs
  fewer at N = 25 (sign test); engines shortfall; parse modes; tokens (usage.tsv).
"""
import json
import math
import os
import random
import statistics
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import grade  # noqa: E402
import grade2  # noqa: E402
import scout2_lib as L  # noqa: E402
import scout3_lib as T  # noqa: E402

NS = (10, 25, 50)
PRIMARY_N = 10
ALPHA = 0.05
R = 10000
RANDOM_SEED = 20261206
ENGINE_PAD_SEED = 20261206
MIN_BATCHES = 2
ARM = "SWEEP"


def covers(entries, loc):
    return any(L.entry_at(e, loc) for e in entries)


def cov_vec(entries, locs, n):
    head = entries[:n]
    return [covers(head, l) for l in locs]


def pad_engines(places, pool, n, contest):
    items = list(places[:n])
    short = max(0, n - len(items))
    if short:
        have = [grade.place(x) for x in items]
        rest = [x for x in pool if not any(grade.same_place(grade.place(x), h) for h in have)]
        items += random.Random(f"{ENGINE_PAD_SEED}:{contest}:{n}:pad").sample(rest, min(short, len(rest)))
    return items, short


def pool_cover(d, locs):
    """per pool place, the indices of the graded locations it is AT (cached on the project's data)"""
    if "pool_cover" not in d:
        d["pool_cover"] = [frozenset(j for j, l in enumerate(locs) if grade.at(x, l["file"], l["lines"], l["functions"])) for x in d["pool"]]
    return d["pool_cover"]


def random_cover(d, p, n, k):
    """locations covered by RANDOM draw k: the same draw as scout3_lib.draw (rng.sample on the index range picks the same
    positions as on the pool itself), counted through the cached cover sets"""
    cov = pool_cover(d, p["known_locations"])
    rng = random.Random(T.project_seed(RANDOM_SEED, p["contest"], n, k))
    idx = rng.sample(range(len(cov)), min(n, len(cov)))
    return len(frozenset().union(*(cov[i] for i in idx))) if idx else 0


def exact_random_expectation(pool, loc, n):
    m = len(pool)
    k = sum(1 for x in pool if grade.at(x, loc["file"], loc["lines"], loc["functions"]))
    n = min(n, m)
    return 1.0 - (math.comb(m - k, n) / math.comb(m, n) if m - k >= n else 0.0)


def mc(c, b):
    return {"b_baseline_only": b, "c_sweep_only": c, "p_one_sided": grade2.mcnemar_one_sided(b, c), "p_two_sided": grade.mcnemar(b, c)}


def paired(xs, ys):
    """xs = SWEEP vector, ys = baseline vector"""
    c = sum(1 for x, y in zip(xs, ys) if x and not y)
    b = sum(1 for x, y in zip(xs, ys) if y and not x)
    return dict(mc(c, b), n=len(xs), sweep=sum(xs), baseline=sum(ys))


def holm2(t1, t2, alpha=ALPHA):
    first, second = sorted((t1, t2), key=lambda t: t["p"])
    first["holm_alpha"], second["holm_alpha"] = alpha / 2, alpha
    first["rejected"] = first["p"] < alpha / 2
    second["rejected"] = first["rejected"] and second["p"] < alpha
    for t in (t1, t2):
        t["passes"] = t["rejected"] and t["direction_ok"]


def graded_set(sample, bundles, ansd):
    proj = {p["contest"]: p for p in sample["projects"] if p.get("role") == "sample"}
    done, incomplete = [], []
    for b in bundles["batches"]:
        cs = [x[: -len(ARM) - 1] for x in b]
        have = [c for c in cs if os.path.exists(os.path.join(ansd, f"{c}-{ARM}.md"))]
        (done if len(have) == len(cs) else incomplete).append({"projects": cs, "answered": have})
    return [proj[c] for b in done for c in b["projects"]], done, incomplete


def load_project(p, ansd, chkd, engd, pools):
    c = p["contest"]
    text = L.read_text(os.path.join(ansd, f"{c}-{ARM}.md"))
    items, mode = L.parse_anomalies(text)
    cf = os.path.join(chkd, f"{c}-checkers.json") if chkd and chkd != "-" else None
    chk = json.load(open(cf)) if cf and os.path.exists(cf) else None
    signals = chk["signals"] if chk else None
    srt, tags = T.order_sweep(items, signals)
    raw = T.raw_order(items)
    ef = os.path.join(engd, f"{c}-ENGINES.json") if engd and engd != "-" else None
    eng = json.load(open(ef))["places"] if ef and os.path.exists(ef) else None
    return {"contest": c, "items": items, "mode": mode, "signals": signals is not None, "sorted": srt, "tags": tags, "raw": raw,
            "engines": eng, "pool": pools[c]["pool"], "slither_files": {r["file"] for r in (chk or {}).get("slither", []) if r.get("state") == "ran"}}


def main():
    samplef, bundf, poolf, ansd, chkd, engd, usef, outf = sys.argv[1:9]
    sample, bundles, pools = json.load(open(samplef)), json.load(open(bundf)), json.load(open(poolf))["pools"]
    projects, done, incomplete = graded_set(sample, bundles, ansd)
    descriptive = len(done) < MIN_BATCHES
    data = [load_project(p, ansd, chkd, engd, pools) for p in projects]
    for d in data:  # TSK 7 Dec: a project whose engines gave no place (empty or failed) is left out of T_ENG only
        if not d["engines"]:
            d["engines"] = None
    tokens = grade2.usage(usef)
    per, res_n = [], {}
    for n in NS:
        sw, raw, en, d0, exp = [], [], [], [], 0.0
        sw_e, en_e = [], []
        for p, d in zip(projects, data):
            locs = p["known_locations"]
            s_v = cov_vec(d["sorted"], locs, n)
            sw += s_v
            raw += cov_vec(d["raw"], locs, n)
            d0 += cov_vec(T.as_entries(T.draw(d["pool"], n, RANDOM_SEED, p["contest"], 0), "R"), locs, n)
            exp += sum(exact_random_expectation(d["pool"], l, n) for l in locs)
            if d["engines"] is not None:
                e_items, _ = pad_engines(d["engines"], d["pool"], n, p["contest"])
                sw_e += s_v
                en_e += cov_vec(T.as_entries(e_items, "E"), locs, n)
        S = sum(sw)
        xs = [sum(random_cover(d, p, n, k) for p, d in zip(projects, data)) for k in range(R)]
        mean_x = statistics.fmean(xs) if xs else 0.0
        t_eng = paired(sw_e, en_e)
        t_eng.update(p=t_eng["p_one_sided"], direction_ok=t_eng["c_sweep_only"] > t_eng["b_baseline_only"],
                     projects=sum(d["engines"] is not None for d in data))
        t_rnd = {"S_sweep": S, "random_mean": mean_x, "random_exact_expectation": exp, "R": R,
                 "random_quantiles": {q: sorted(xs)[min(len(xs) - 1, int(q * len(xs)))] for q in (0.5, 0.95, 0.99)} if xs else {},
                 "p": (1 + sum(1 for x in xs if x >= S)) / (R + 1), "direction_ok": S > mean_x}
        res_n[n] = {"T_ENG": t_eng, "T_RND": t_rnd, "random_draw0_paired": paired(sw, d0), "sweep_vs_raw": paired(sw, raw),
                    "locations": len(sw)}
    prim = res_n[PRIMARY_N]
    holm2(prim["T_ENG"], prim["T_RND"])
    if descriptive or not projects:
        verdict = "DESCRIPTIVE ONLY"
    else:
        verdict = "PASS" if prim["T_ENG"]["passes"] and prim["T_RND"]["passes"] else "FAIL"
    # descriptive per project
    noise, tagtab = [], {t: {"true": 0, "unmatched": 0} for t in T.TAG_RANK}
    proj_sign = {"sweep_more": 0, "engines_more": 0, "tie": 0}
    for p, d in zip(projects, data):
        known = grade2.known_rows(p)
        locs = p["known_locations"]
        unmatched = [e for e in d["sorted"] if not any(grade2.is_true(m["item"], known) for m in e["members"])]
        for e in d["sorted"]:
            tagtab[d["tags"][e["id"]]]["true" if e not in unmatched else "unmatched"] += 1
        row = {"contest": p["contest"], "scope_lines": p["scope_lines"], "graded_locations": len(locs), "parse_mode": d["mode"],
               "items": len(d["items"]), "places": len(d["sorted"]), "checkers": d["signals"],
               "unmatched_places": len(unmatched), "unmatched_items": sum(1 for it in d["items"] if not grade2.is_true(it, known)),
               "noise_places_per_kloc": 1000 * len(unmatched) / p["scope_lines"],
               "whole_list_coverage": sum(covers(d["sorted"], l) for l in locs),
               "pool_places": len(d["pool"]), "pool_coverage": sum(covers(T.as_entries(d["pool"], "P"), l) for l in locs),
               "engines_places": None if d["engines"] is None else len(d["engines"]),
               "engines_whole_list_coverage": None if d["engines"] is None else sum(covers(T.as_entries(d["engines"], "E"), l) for l in locs),
               "engines_shortfall": {n: (None if d["engines"] is None else max(0, n - len(d["engines"]))) for n in NS},
               "tags": {t: sum(1 for v in d["tags"].values() if v == t) for t in T.TAG_RANK},
               "tokens": tokens.get(f"{p['contest']}-{ARM}"),
               "at_n": {n: {"sweep": sum(cov_vec(d["sorted"], locs, n)), "sweep_raw": sum(cov_vec(d["raw"], locs, n)),
                            "engines": None if d["engines"] is None else
                            sum(cov_vec(T.as_entries(pad_engines(d["engines"], d["pool"], n, p["contest"])[0], "E"), locs, n)),
                            "random_expectation": sum(exact_random_expectation(d["pool"], l, n) for l in locs)} for n in NS},
               "high_at_25": {"locations": sum(l["max_severity"] == "High" for l in locs),
                              "sweep": sum(1 for l in locs if l["max_severity"] == "High" and covers(d["sorted"][:PRIMARY_N], l))}}
        e25 = row["at_n"][PRIMARY_N]["engines"]
        if e25 is not None:
            s25 = row["at_n"][PRIMARY_N]["sweep"]
            proj_sign["sweep_more" if s25 > e25 else "engines_more" if e25 > s25 else "tie"] += 1
        noise.append(row["noise_places_per_kloc"])
        per.append(row)
    proj_sign["p_two_sided"] = grade.mcnemar(proj_sign["engines_more"], proj_sign["sweep_more"])
    ct, cu = tagtab["confirm"]["true"], tagtab["confirm"]["unmatched"]
    nt = tagtab["no-signal"]["true"] + tagtab["kill"]["true"]
    nu = tagtab["no-signal"]["unmatched"] + tagtab["kill"]["unmatched"]
    out = {"schema": "agentsmith-scout-3-result/1", "verdict": verdict,
           "graded": {"batches_complete": len(done), "batches_incomplete": incomplete, "projects": [p["contest"] for p in projects],
                      "min_batches_for_verdict": MIN_BATCHES, "descriptive_only": descriptive},
           "primary": {"N": PRIMARY_N, "T_ENG": prim["T_ENG"], "T_RND": prim["T_RND"]},
           "by_N": {str(n): v for n, v in res_n.items()},
           "noise_median_places_per_kloc": statistics.median(noise) if noise else None,
           "checker_tags": dict(tagtab, confirm_fisher_p=grade2.fisher_greater(ct, cu, nt, nu)),
           "projects_sign_test_N25": proj_sign, "tokens_total": sum(t for t in (r["tokens"] for r in per) if t), "projects": per}
    json.dump(out, open(outf, "w"), indent=1, default=str)
    print(json.dumps({"verdict": verdict, "graded": out["graded"], "primary": out["primary"]}, default=str))


if __name__ == "__main__":
    main()
