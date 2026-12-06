"""Synthetic checks of the SCOUT-1 grader: merge rule, matching, false suspects, McNemar, missing vs unparsed answers.

    python3 -I -m pytest -q scripts/scout/test_grade.py      (or: python3 -I scripts/scout/test_grade.py)
"""
import json
import os
import subprocess
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import grade  # noqa: E402


def s(file, fn, a, b):
    return {"file": file, "contract": "C", "function": fn, "lines": [a, b], "class": "other", "reason": "r"}


def test_merge_votes_then_best_rank_then_scout_order():
    s1 = [s("A.sol", "f", 1, 2), s("A.sol", "g", 5, 6), s("B.sol", "h", 1, 1)]
    s2 = [s("A.sol", "g", 5, 9), s("A.sol", "f", 1, 2)]
    s3 = [s("C.sol", "k", 1, 1), s("A.sol", "g(uint256)", 5, 5), s("B.sol", "", 10, 20)]
    m = grade.merge({"S1": s1, "S2": s2, "S3": s3})
    names = [(x["file"], grade.norm_fn(x["function"]) or tuple(x["lines"])) for x in m]
    # g: 3 votes; f: 2 votes (best rank 1); then 1-vote places by best rank: C.k (S3 r1) before B.h (S1 r3) and B lines (S3 r3)
    assert names[0] == ("A.sol", "g") and names[1] == ("A.sol", "f")
    assert names[2] == ("C.sol", "k")
    assert names[3] == ("B.sol", (10, 20))  # rank 3 from S3 beats rank 3 from S1 on scout order
    assert names[4] == ("B.sol", "h")
    assert m[0]["merge_votes"] == 3 and m[0]["merge_from"] == ["S1", "S2", "S3"]
    assert m[0]["lines"] == [5, 9]  # represented by its best rank (rank 1, S2)


def test_merge_dedups_within_one_list_and_caps_at_5():
    s1 = [s("A.sol", "f", 1, 2), s("A.sol", "f", 7, 8)] + [s("Z.sol", f"z{i}", i, i) for i in range(6)]
    m = grade.merge({"S1": s1, "S2": [], "S3": []})
    assert len(m) == 5 and m[0]["function"] == "f" and m[0]["merge_votes"] == 1


def test_at_rule_is_hunter2s():
    assert grade.at({"file": "./x/A.sol", "lines": [10, 12], "function": "q"}, "x/A.sol", [[12, 20]], ["z"])
    assert grade.at({"file": "x/A.sol", "lines": [1, 2], "function": "C.z(uint)"}, "x/A.sol", [[12, 20]], ["z"])
    assert not grade.at({"file": "y/A.sol", "lines": [12, 12], "function": "z"}, "x/A.sol", [[12, 20]], ["z"])


def test_end_to_end():
    sample = {"projects": [
        {"contest": "c1", "role": "sample", "identifier_only": [], "excluded_findings": [{"id": "x", "file": "A.sol", "lines": [[90, 95]], "functions": []}],
         "known_locations": [{"loc": "c1#L01", "file": "A.sol", "lines": [[10, 20]], "functions": ["f"], "max_severity": "High"},
                             {"loc": "c1#L02", "file": "B.sol", "lines": [[5, 6]], "functions": ["g"], "max_severity": "Medium"}]},
        {"contest": "c2", "role": "sample", "identifier_only": [], "excluded_findings": [],
         "known_locations": [{"loc": "c2#L01", "file": "D.sol", "lines": [[1, 3]], "functions": ["d"], "max_severity": "Medium"}]},
        {"contest": "c3", "role": "out", "identifier_only": [], "excluded_findings": [], "known_locations": []}]}
    with tempfile.TemporaryDirectory() as d:
        json.dump(sample, open(os.path.join(d, "sample.json"), "w"))
        ad = os.path.join(d, "ans")
        os.mkdir(ad)
        json.dump({"suspects": [s("Q.sol", "q", 1, 1), s("A.sol", "f", 1, 1)]}, open(os.path.join(ad, "c1-E.json"), "w"))
        md = lambda sus: "text\n```json\n" + json.dumps({"suspects": sus}) + "\n```\n"  # noqa: E731
        open(os.path.join(ad, "c1-S1.md"), "w").write(md([s("B.sol", "g", 5, 5), s("A.sol", "zz", 91, 91)]))
        open(os.path.join(ad, "c1-S2.md"), "w").write("no json here")
        open(os.path.join(ad, "c1-S3.md"), "w").write(md([s("A.sol", "f", 12, 12)]))
        # c2: E answered, S3 missing -> M not answered, c2 locations left out of E-vs-M
        json.dump({"suspects": []}, open(os.path.join(ad, "c2-E.json"), "w"))
        open(os.path.join(ad, "c2-S1.md"), "w").write(md([s("D.sol", "d", 1, 1)]))
        open(os.path.join(ad, "c2-S2.md"), "w").write(md([]))
        out = os.path.join(d, "result.json")
        subprocess.run([sys.executable, "-I", os.path.join(HERE, "grade.py"), os.path.join(d, "sample.json"), ad, out], check=True,
                       capture_output=True)
        r = json.load(open(out))
    p = r["primary"]
    assert (p["n"], p["x_hits"], p["y_hits"], p["b_x_only"], p["c_y_only"]) == (2, 1, 2, 0, 1)
    assert p["verdict"] == "FAIL" and p["p"] == 1.0
    assert r["complete"] is False
    c1 = r["projects"][0]
    assert c1["arms"]["E"]["false_suspects"] == 1          # Q.sol
    assert c1["arms"]["S1"]["false_suspects"] == 0         # A.sol L91 is an excluded real bug, not false
    assert c1["arms"]["S2"]["answered"] and c1["arms"]["S2"]["n_suspects"] == 0
    assert [x["merge_votes"] for x in c1["arms"]["M"]["suspects"]] == [1, 1, 1]
    assert len(r["projects"]) == 2


def test_mcnemar_exact():
    assert grade.mcnemar(0, 6) == 0.03125
    assert abs(grade.mcnemar(1, 8) - 0.0390625) < 1e-12


if __name__ == "__main__":
    for k, f in list(globals().items()):
        if k.startswith("test_"):
            f()
    print("ok")
