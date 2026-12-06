"""Synthetic checks of the SCOUT-2 grader and its shared pieces: tolerant parsing, union, rank order, SCOUT-1's matching rule,
coverage McNemar (one-sided), Holm over P1/P2, PLAIN union, noise guard and lens vs PLAIN noise, checker tags, Fisher test. Synthetic data only.

    python3 -I -m pytest -q scripts/scout/test_grade2.py
"""
import json
import math
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import grade  # noqa: E402
import grade2  # noqa: E402
import scout2_lib as L  # noqa: E402


def it(file, fn, a, b, what="odd", lens="money"):
    return {"file": file, "contract": "C", "function": fn, "lines": [a, b], "what": what, "lens": lens}


def msg(items, key="anomalies"):
    return "notes\n```json\n" + json.dumps({key: items}) + "\n```\n"


def test_parse_strict_takes_last_block():
    t = msg([it("A.sol", "f", 1, 2)]) + msg([it("B.sol", "g", 3, 4), {"no": "file"}, it("C.sol", "h", 5, 6)])
    items, mode = L.parse_anomalies(t)
    assert mode == "strict" and [x["file"] for x in items] == ["B.sol", "C.sol"]


def test_parse_salvages_a_cut_off_long_list():
    body = ",\n".join(json.dumps(it(f"F{i}.sol", f"f{i}", i, i)) for i in range(300))
    t = "text\n```json\n{\"anomalies\": [\n" + body + ",\n {\"file\": \"Z.sol\", \"function\": \"z\", \"lines\": [1,"  # cut mid-item
    items, mode = L.parse_anomalies(t)
    assert mode == "salvage" and len(items) == 300 and items[-1]["file"] == "F299.sol"


def test_parse_salvage_skips_one_broken_item():
    t = '```json\n{"anomalies": [' + json.dumps(it("A.sol", "a", 1, 1)) + ', {"file": "B.sol", "what": "x" "y"}, ' + \
        json.dumps(it("C.sol", "c", 2, 2)) + "]}\n```"
    items, mode = L.parse_anomalies(t)
    assert mode == "salvage" and [x["file"] for x in items] == ["A.sol", "C.sol"]


def test_parse_none():
    assert L.parse_anomalies("no json here") == ([], "none")
    assert L.parse_anomalies('```json\n{"suspects": []}\n```') == ([], "none")


def test_union_groups_by_scout1_place_and_keeps_every_item():
    lists = {"MONEY": [it("A.sol", "f", 1, 2), it("A.sol", "C.f(uint256)", 9, 9)],
             "PERMS": [it("A.sol", "g", 3, 4), it("B.sol", "", 10, 20)],
             "MATHS": [it("B.sol", "", 15, 30), it("A.sol", "f", 2, 2)],
             "ORDER": []}
    e = L.build_union(lists)
    assert [x["id"] for x in e] == ["U001", "U002", "U003"]
    assert len(e[0]["members"]) == 3  # f from MONEY twice and MATHS once: same place, all kept
    assert len(e[2]["members"]) == 2  # function-less B.sol ranges overlap
    assert sum(len(x["members"]) for x in e) == 6
    pub = L.union_public(e)
    assert pub[0]["function"] == "f" and {n["lens"] for n in pub[0]["notes"]} == {"money", "maths"}


def test_rank_ignores_unknown_and_repeats_and_appends_missing():
    e = L.build_union({"MONEY": [it("A.sol", f"f{i}", i, i) for i in range(5)]})
    r, appended = L.ranked(e, ["U003", "U003", "X9", "U001"])
    assert [x["id"] for x in r] == ["U003", "U001", "U002", "U004", "U005"] and appended == 3
    r, appended = L.ranked(e, None)
    assert [x["id"] for x in r] == ["U001", "U002", "U003", "U004", "U005"] and appended == 5


def test_matching_is_scout1s():
    assert grade2.grade.at is grade.at
    loc = {"file": "x/A.sol", "lines": [[12, 20]], "functions": ["z"]}
    e = L.build_union({"MONEY": [{"file": "./x/A.sol", "function": "q", "lines": [10, 12]}]})
    assert L.entry_at(e[0], loc)
    e = L.build_union({"MONEY": [{"file": "y/A.sol", "function": "z", "lines": [12, 12]}]})
    assert not L.entry_at(e[0], loc)


def test_one_sided_mcnemar_and_fisher():
    assert grade2.mcnemar_one_sided(0, 0) == 1.0
    assert abs(grade2.mcnemar_one_sided(0, 5) - 1 / 32) < 1e-12
    assert abs(grade2.mcnemar_one_sided(1, 8) - 10 / 512) < 1e-12
    assert grade2.mcnemar_one_sided(5, 0) == 1.0
    # Fisher: [[3,0],[0,3]] -> 1/C(6,3) = 0.05
    assert abs(grade2.fisher_greater(3, 0, 0, 3) - 1 / math.comb(6, 3)) < 1e-12
    assert grade2.fisher_greater(0, 3, 3, 0) == 1.0


def test_checker_tags():
    sig = [{"tool": "slither", "id": "reentrancy-eth", "effect": "confirm", "file": "src/A.sol", "lines": [10, 12], "function": "w"},
           {"tool": "rules", "id": "R11", "class": "reentrancy", "effect": "kill", "file": "A.sol", "function": "k", "line": 50},
           {"tool": "slither", "id": "naming", "effect": "none", "file": "A.sol", "lines": [1, 100], "function": "x"}]
    assert L.item_tag(it("A.sol", "other", 11, 11), sig)[0] == "confirm"         # line overlap, suffix-matched file
    assert L.item_tag(it("A.sol", "w", 90, 91), sig)[0] == "confirm"             # same function
    assert L.item_tag(it("A.sol", "k", 50, 50, what="re-entrancy via callback"), sig)[0] == "kill"
    assert L.item_tag(it("A.sol", "k", 50, 50, what="fee rounds down"), sig)[0] == "no-signal"  # class cue missing
    assert L.item_tag(it("B.sol", "w", 10, 12), sig)[0] == "no-signal"
    e = L.build_union({"MONEY": [it("A.sol", "k", 50, 50, what="callback reentrancy"), it("A.sol", "k", 11, 11)]})
    assert L.entry_tag(e[0], sig) == "confirm"  # confirm wins over kill


def _sample():
    return {"projects": [
        {"contest": "c1", "role": "sample", "scope_lines": 2000, "identifier_only": [],
         "excluded_findings": [{"id": "x", "file": "A.sol", "lines": [[90, 95]], "functions": []}],
         "known_locations": [{"loc": "c1#L01", "file": "A.sol", "lines": [[10, 20]], "functions": ["f"], "max_severity": "High"},
                             {"loc": "c1#L02", "file": "B.sol", "lines": [[5, 6]], "functions": ["g"], "max_severity": "Medium"},
                             {"loc": "c1#L03", "file": "B.sol", "lines": [[40, 41]], "functions": ["h"], "max_severity": "Medium"}]},
        {"contest": "c2", "role": "sample", "scope_lines": 1000, "identifier_only": [], "excluded_findings": [],
         "known_locations": [{"loc": "c2#L01", "file": "D.sol", "lines": [[1, 3]], "functions": ["d"], "max_severity": "Medium"}]},
        {"contest": "c3", "role": "out", "scope_lines": 1, "identifier_only": [], "excluded_findings": [], "known_locations": []}]}


def _run(d, answers, chk=None, use=None):
    json.dump(_sample(), open(os.path.join(d, "sample.json"), "w"))
    ad = os.path.join(d, "ans")
    os.makedirs(ad, exist_ok=True)
    for k, v in answers.items():
        open(os.path.join(ad, k), "w").write(v)
    cd = "-"
    if chk:
        cd = os.path.join(d, "chk")
        os.makedirs(cd, exist_ok=True)
        for k, v in chk.items():
            json.dump(v, open(os.path.join(cd, k), "w"))
    uf = "-"
    if use:
        uf = os.path.join(d, "usage.tsv")
        open(uf, "w").write("bundle\ttokens\ttool_uses\tduration_ms\n" + "".join(f"{k}\t{v}\t1\t1\n" for k, v in use.items()))
    out = os.path.join(d, "result.json")
    subprocess.run([sys.executable, "-I", os.path.join(HERE, "grade2.py"), os.path.join(d, "sample.json"), ad, cd, uf, out], check=True,
                   capture_output=True)
    return json.load(open(out))


def _sus(file, fn, a, b):
    return {"rank": 1, "file": file, "contract": "C", "function": fn, "lines": [a, b], "class": "other", "reason": "r"}


def test_end_to_end_coverage_noise_rank_checkers_tokens():
    ans = {
        # c1: lenses cover L01 (MONEY), L02 (MATHS), not L03; one unmatched item (Q.sol); one item at an excluded row (not noise)
        "c1-MONEY.md": msg([it("A.sol", "f", 11, 11), it("Q.sol", "q", 1, 1)]),
        "c1-PERMS.md": msg([it("A.sol", "zz", 90, 90, lens="permissions")]),
        "c1-MATHS.md": msg([it("B.sol", "g", 1, 1, lens="maths"), it("A.sol", "f", 12, 12, lens="maths")]),
        "c1-ORDER.md": msg([]),
        "c1-CTRL.md": msg([_sus("B.sol", "h", 40, 40)], key="suspects"),
        "c1-RANK.md": msg(["U004", "U001"], key="order"),
        # c2: lenses cover nothing; CTRL covers L01
        "c2-MONEY.md": msg([it("D.sol", "other", 50, 60)]), "c2-PERMS.md": msg([]), "c2-MATHS.md": msg([]), "c2-ORDER.md": "no answer block",
        "c2-CTRL.md": msg([_sus("D.sol", "d", 2, 2)], key="suspects"),
    }
    chk = {"c1-checkers.json": {"slither": [{"file": "A.sol", "state": "ran"}],
                                "signals": [{"tool": "slither", "id": "x", "effect": "confirm", "file": "A.sol", "lines": [11, 11], "function": "f"}]}}
    r = _run(tempfile.mkdtemp(), ans, chk, {"c1-MONEY": 1000, "c1-CTRL": 500, "c2-RANK": 250000})
    p = r["primary"]
    assert p["n"] == 4 and p["y_hits"] == 2 and p["x_hits"] == 2 and p["b_x_only"] == 2 and p["c_y_only"] == 2
    assert p["verdict"] == "FAIL" and p["left_out"] == []
    c1 = r["projects"][0]
    assert c1["union_entries"] == 4 and c1["unmatched_entries"] == 1 and c1["noise_entries_per_kloc"] == 0.5
    assert c1["entries_multi_lens"] == 1
    c2 = r["projects"][1]
    assert c2["lens"]["ORDER"]["mode"] == "none" and c2["u_answered"] and c2["noise_entries_per_kloc"] == 1.0
    assert r["noise_guard"]["median"] == 0.75 and r["noise_guard"]["holds"]
    # rank: U004 is B.sol:g (L02), then U001 A.sol:f (L01); c2 has no RANK -> not in the rank test
    l1, l2 = c1["locations"][0], c1["locations"][1]
    assert l2["R_best_rank"] == 1 and l1["R_best_rank"] == 2 and l1["R@1"] is False and l1["R@3"] is True
    assert r["secondary"]["rank_locations"] == 3 and r["secondary"]["rank_hit_at_k"]["5"] == 2
    assert r["secondary"]["lens"]["MONEY"]["covered"] == 1 and r["secondary"]["lens"]["MATHS"]["unique"] == 1
    assert r["secondary"]["lens"]["MONEY"]["unique"] == 0  # MATHS also covers L01
    ck = r["secondary"]["checkers"]
    assert ck["confirm"]["tagged_true"] == 1 and ck["confirm"]["tagged_unmatched"] == 0 and ck["entries_tagged"] == 4
    assert r["secondary"]["tokens"]["MONEY"] == 1000 and r["secondary"]["tokens"]["attempts_over_200k"] == ["c2-RANK"]
    assert r["complete"] is False


def test_pass_needs_coverage_win_and_noise_guard():
    # 7 locations in one project of 1000 lines: lenses cover all, CTRL none -> c=7, b=0, p=1/128
    s = {"projects": [{"contest": "c", "role": "sample", "scope_lines": 1000, "identifier_only": [], "excluded_findings": [],
                       "known_locations": [{"loc": f"c#L{i}", "file": "A.sol", "lines": [[i * 10, i * 10 + 1]], "functions": [f"f{i}"],
                                            "max_severity": "Medium"} for i in range(7)]}]}
    for noise, verdict in ((30, "PASS"), (31, "FAIL")):
        d = tempfile.mkdtemp()
        json.dump(s, open(os.path.join(d, "sample.json"), "w"))
        ad = os.path.join(d, "a")
        os.mkdir(ad)
        items = [it("A.sol", f"f{i}", i * 10, i * 10) for i in range(7)] + [it("N.sol", f"n{j}", j, j) for j in range(noise)]
        open(os.path.join(ad, "c-MONEY.md"), "w").write(msg(items))
        for a in ("PERMS", "MATHS", "ORDER"):
            open(os.path.join(ad, f"c-{a}.md"), "w").write(msg([]))
        open(os.path.join(ad, "c-CTRL.md"), "w").write(msg([_sus("Z.sol", "z", 1, 1)], key="suspects"))
        out = os.path.join(d, "r.json")
        subprocess.run([sys.executable, "-I", os.path.join(HERE, "grade2.py"), os.path.join(d, "sample.json"), ad, "-", "-", out], check=True,
                       capture_output=True)
        r = json.load(open(out))
        assert r["primary"]["c_y_only"] == 7 and abs(r["primary"]["p_one_sided_y_better"] - 1 / 128) < 1e-12
        assert r["primary"]["verdict"] == verdict, (noise, r["noise_guard"])


def test_missing_sweep_leaves_project_out_of_primary():
    d = tempfile.mkdtemp()
    r = _run(d, {"c1-MONEY.md": msg([it("A.sol", "f", 11, 11)]), "c1-CTRL.md": msg([], key="suspects"),
                 "c2-MONEY.md": msg([]), "c2-PERMS.md": msg([]), "c2-MATHS.md": msg([]), "c2-ORDER.md": msg([]),
                 "c2-CTRL.md": msg([], key="suspects")})
    assert r["primary"]["n"] == 1 and r["primary"]["left_out"] == ["c1"]


def test_holm_two_tests():
    t = lambda p, b, c: {"p_one_sided_y_better": p, "b_x_only": b, "c_y_only": c}  # noqa: E731
    a, b = t(0.01, 0, 9), t(0.04, 2, 9)
    grade2.holm(a, b)
    assert a["holm_alpha"] == 0.025 and a["passes"] and b["holm_alpha"] == 0.05 and b["passes"]
    a, b = t(0.03, 0, 9), t(0.04, 2, 9)  # smallest not below 0.025: nothing is rejected
    grade2.holm(a, b)
    assert not a["passes"] and not b["passes"]
    a, b = t(0.2, 5, 9), t(0.001, 0, 9)  # order does not matter
    grade2.holm(a, b)
    assert b["holm_alpha"] == 0.025 and b["passes"] and a["holm_alpha"] == 0.05 and not a["passes"]


def test_plain_union_p2_lens_effect_and_noise_comparison():
    s = {"projects": [{"contest": "c", "role": "sample", "scope_lines": 1000, "identifier_only": [], "excluded_findings": [],
                       "known_locations": [{"loc": f"c#L{i}", "file": "A.sol", "lines": [[i * 10, i * 10 + 1]], "functions": [f"f{i}"],
                                            "max_severity": "Medium"} for i in range(8)]}]}
    d = tempfile.mkdtemp()
    json.dump(s, open(os.path.join(d, "sample.json"), "w"))
    ad = os.path.join(d, "a")
    os.mkdir(ad)
    # lenses cover all 8 (split over two lenses) with 2 noise places; PLAIN: four agents, the same L0 hit and the same 3 noise places
    open(os.path.join(ad, "c-MONEY.md"), "w").write(msg([it("A.sol", f"f{i}", i * 10, i * 10) for i in range(4)] + [it("N.sol", "n0", 1, 1)]))
    open(os.path.join(ad, "c-PERMS.md"), "w").write(msg([it("A.sol", f"f{i}", i * 10, i * 10) for i in range(4, 8)] + [it("N.sol", "n1", 1, 1)]))
    for a in ("MATHS", "ORDER"):
        open(os.path.join(ad, f"c-{a}.md"), "w").write(msg([]))
    for a in L.PLAIN_ARMS:
        open(os.path.join(ad, f"c-{a}.md"), "w").write(msg([it("A.sol", "f0", 0, 0, lens="plain")] +
                                                         [it("M.sol", f"m{j}", j, j, lens="plain") for j in range(3)]))
    open(os.path.join(ad, "c-CTRL.md"), "w").write(msg([_sus("Z.sol", "z", 1, 1)], key="suspects"))
    out = os.path.join(d, "r.json")
    subprocess.run([sys.executable, "-I", os.path.join(HERE, "grade2.py"), os.path.join(d, "sample.json"), ad, "-", "-", out], check=True,
                   capture_output=True)
    r = json.load(open(out))
    p1, p2 = r["primary"], r["primary_lens_effect"]
    assert p1["c_y_only"] == 8 and p1["b_x_only"] == 0 and p2["x_hits"] == 1 and p2["c_y_only"] == 7 and p2["b_x_only"] == 0
    assert abs(p2["p_one_sided_y_better"] - 1 / 128) < 1e-12 and p1["holm_alpha"] == 0.025 and p2["holm_alpha"] == 0.05
    assert p1["verdict"] == "PASS" and p2["lens_effect"] == "confirmed"
    c = r["projects"][0]
    assert c["plain_union_entries"] == 4 and c["plain_unmatched_entries"] == 3 and c["plain"]["PLAIN2"]["items"] == 4
    nc = r["secondary"]["noise_lens_vs_plain"]
    assert nc["lens_lower"] == 1 and nc["plain_union_noise_median"] == 3.0 and nc["lens_union_noise_median_same_projects"] == 2.0
    assert r["secondary"]["plain"]["PLAIN1"]["covered"] == 1 and r["secondary"]["plain_jaccard_mean"] == 1.0


def test_missing_plain_leaves_project_out_of_p2_only():
    d = tempfile.mkdtemp()
    ans = {f"c2-{a}.md": msg([]) for a in L.LENS_ARMS}
    ans.update({f"c1-{a}.md": msg([]) for a in L.LENS_ARMS})
    ans.update({"c1-CTRL.md": msg([], key="suspects"), "c2-CTRL.md": msg([], key="suspects")})
    ans.update({f"c2-{a}.md": msg([]) for a in L.PLAIN_ARMS[:3]})
    r = _run(d, ans)
    assert r["primary"]["n"] == 4 and r["primary_lens_effect"]["n"] == 0 and r["primary_lens_effect"]["left_out"] == ["c1", "c2"]


if __name__ == "__main__":
    for k, v in list(globals().items()):
        if k.startswith("test_"):
            v()
    print("ok")
