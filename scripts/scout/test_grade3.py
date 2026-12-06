"""SCOUT-3 grader tests (synthetic data only; no answer of any real project is read).  python3 -m pytest -q scripts/scout/test_grade3.py"""
import json
import os
import random
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import grade  # noqa: E402
import grade3 as G  # noqa: E402
import sample3 as S3  # noqa: E402
import scout3_lib as T  # noqa: E402

SRC = """// SPDX
pragma solidity ^0.8.0;
interface IV { function f(uint x) external; }
/* contract Fake { function ghost() {} } */
contract Vault is IV {
    modifier only() { _; }
    constructor() { }
    function f(uint x) external { if (x > 0) { x--; } }
    function g() internal pure returns (string memory) { return "function h() {"; }
    receive() external payable {}
}
"""


def test_declarations_spans_and_comments():
    fns, cons = T.declarations(SRC)
    names = [(d["contract"], d["function"], d["kind"]) for d in fns]
    assert names == [("IV", "f", "function"), ("Vault", "only", "modifier"), ("Vault", "constructor", "constructor"),
                     ("Vault", "f", "function"), ("Vault", "g", "function"), ("Vault", "receive", "receive")]
    assert fns[0]["lines"] == [3, 3] and fns[3]["lines"] == [8, 8]
    assert [c["contract"] for c in cons] == ["IV", "Vault"] and cons[1]["lines"] == [5, 11]


def test_pool_one_place_per_file_and_name(tmp_path):
    (tmp_path / "A.sol").write_text(SRC)
    pool = T.function_pool(str(tmp_path), ["A.sol", "missing.sol"])
    assert [x["function"] for x in pool] == ["f", "only", "constructor", "g", "receive"]


def test_title_idents_and_rule():
    assert T.title_idents("Incorrect call in `LybraRETHVault`'s `getAssetPrice`") == ["LybraRETHVault", "getAssetPrice"]
    assert T.title_idents("Wrong init code hash") == []
    assert T.title_idents("Reward sandwiching in VotiumStrategy and claimRewards()") == ["VotiumStrategy", "claimRewards"]
    fns = {"a/V1.sol": [{"function": "price"}], "a/V2.sol": [{"function": "price"}], "a/D.sol": [{"function": "claim"}]}
    cons = {"a/V1.sol": [{"contract": "V1", "kind": "contract", "lines": [1, 9]}], "a/V2.sol": [{"contract": "V2", "kind": "contract", "lines": [1, 9]}],
            "a/D.sol": [{"contract": "Dep", "kind": "contract", "lines": [3, 40]}]}
    r = S3.title_rule({"title": "Bad `price` in `V2`"}, fns, cons)
    assert (r["file"], r["functions"]) == ("a/V2.sol", ["price"])
    assert S3.title_rule({"title": "Bad `price`"}, fns, cons)["rule"] is None
    r = S3.title_rule({"title": "Gas in `Dep`", "functions_named": ["claim", "other"]}, fns, cons)
    assert (r["file"], r["functions"]) == ("a/D.sol", ["claim"])
    r = S3.title_rule({"title": "Gas in `Dep`", "functions_named": []}, fns, cons)
    assert (r["functions"], r["lines"]) == ([], [[3, 40]])


def it(fn, file="F.sol", lines=None, what="odd"):
    return {"file": file, "function": fn, "lines": lines or [1, 1], "what": what}


def test_order_sweep_confirm_first_kill_last_stable():
    items = [it("a"), it("b", what="price oracle"), it("c"), it("a"), it("d")]
    sig = [{"tool": "slither", "id": "x", "file": "F.sol", "function": "c", "lines": [500, 500], "effect": "confirm"},
           {"tool": "rules", "id": "R1", "class": "oracle-manipulation", "file": "F.sol", "function": "b", "effect": "kill"},
           {"tool": "rules", "id": "R2", "class": "reentrancy", "file": "F.sol", "function": "d", "effect": "kill"}]
    srt, tags = T.order_sweep(items, sig)
    assert [e["place"][2] for e in srt] == ["c", "a", "d", "b"]  # d's kill has no cue word in `what` -> no-signal
    assert len(srt[1]["members"]) == 2
    srt2, _ = T.order_sweep(items, None)
    assert [e["place"][2] for e in srt2] == ["a", "b", "c", "d"]


def test_random_cover_matches_draw():
    pool = [it(f"f{i}", lines=[i * 10, i * 10 + 5]) for i in range(40)]
    p = {"contest": "x", "known_locations": [{"file": "F.sol", "functions": [f"f{i}"], "lines": []} for i in (1, 7, 30)]}
    d = {"pool": pool}
    for k in range(20):
        for n in (10, 25, 50):
            want = sum(G.cov_vec(T.as_entries(T.draw(pool, n, G.RANDOM_SEED, "x", k), "R"), p["known_locations"], n))
            assert G.random_cover(d, p, n, k) == want
    mean = sum(G.random_cover(d, p, 10, k) for k in range(3000)) / 3000
    exp = sum(G.exact_random_expectation(pool, l, 10) for l in p["known_locations"])
    assert exp == pytest.approx(3 * 10 / 40) and mean == pytest.approx(exp, abs=0.05)


def test_pad_engines():
    pool = [it(f"f{i}") for i in range(10)]
    items, short = G.pad_engines([it("f1"), it(None, lines=[3, 4])], pool, 5, "x")
    assert short == 3 and len(items) == 5
    fns = [x["function"] for x in items if x["function"]]
    assert len(fns) == len(set(fns)) and fns.count("f1") == 1
    items, short = G.pad_engines([it(f"g{i}") for i in range(8)], pool, 5, "x")
    assert short == 0 and len(items) == 5


def test_holm2():
    a, b = {"p": 0.01, "direction_ok": True}, {"p": 0.04, "direction_ok": True}
    G.holm2(a, b)
    assert a["passes"] and b["passes"]
    a, b = {"p": 0.03, "direction_ok": True}, {"p": 0.04, "direction_ok": True}
    G.holm2(a, b)
    assert not a["passes"] and not b["passes"]
    a, b = {"p": 0.001, "direction_ok": False}, {"p": 0.01, "direction_ok": True}
    G.holm2(a, b)
    assert not a["passes"] and b["passes"]


def build(tmp_path, n_proj=6, answered=None, sweep_good=True):
    """n_proj synthetic projects, 3 per batch; each: 60 pool functions in F.sol, 6 locations at f0..f5"""
    ans, chk, eng = tmp_path / "ans", tmp_path / "chk", tmp_path / "eng"
    for d in (ans, chk, eng):
        d.mkdir()
    projects, pools = [], {}
    for i in range(n_proj):
        c = f"2099-01-p{i}"
        locs = [{"loc": f"{c}#L{j}", "file": "F.sol", "functions": [f"f{j}"], "lines": [], "max_severity": "High" if j == 0 else "Medium"}
                for j in range(6)]
        projects.append({"contest": c, "role": "sample", "scope_lines": 1000, "known_locations": locs, "identifier_only": [], "excluded_findings": []})
        pools[c] = {"pool": [it(f"f{j}", lines=[j * 10 + 1, j * 10 + 5]) for j in range(60)]}
        if answered is None or c in answered:
            sw = [it(f"f{j}", lines=[j * 10 + 1, j * 10 + 2]) for j in (range(6) if sweep_good else range(40, 46))] + [it("noise")]
            (ans / f"{c}-SWEEP.md").write_text("ok\n```json\n" + json.dumps({"anomalies": sw}) + "\n```\n")
        (eng / f"{c}-ENGINES.json").write_text(json.dumps({"places": [it(f"f{j}") for j in range(50, 53)]}))
        (chk / f"{c}-checkers.json").write_text(json.dumps({"signals": [], "slither": []}))
    names = [p["contest"] for p in projects]
    bund = {"batches": [[f"{c}-SWEEP" for c in names[k:k + 3]] for k in range(0, n_proj, 3)]}
    for name, obj in (("s.json", {"projects": projects}), ("b.json", bund), ("p.json", {"pools": pools})):
        (tmp_path / name).write_text(json.dumps(obj))
    return [str(tmp_path / x) for x in ("s.json", "b.json", "p.json")] + [str(ans), str(chk), str(eng), "-", str(tmp_path / "out.json")]


def run(monkeypatch, argv):
    monkeypatch.setattr(G, "R", 300)
    monkeypatch.setattr(sys, "argv", ["grade3.py"] + argv)
    G.main()
    return json.load(open(argv[-1]))


def test_end_to_end_pass(tmp_path, monkeypatch):
    out = run(monkeypatch, build(tmp_path))
    assert out["verdict"] == "PASS"
    pe = out["primary"]["T_ENG"]
    # engines' 3 places cover nothing; the padding (random pool draws) covers some, so c = 36 - padded coverage
    assert (pe["sweep"], pe["b_baseline_only"], pe["n"]) == (36, 0, 36) and pe["c_sweep_only"] == 36 - pe["baseline"]
    assert out["primary"]["T_RND"]["S_sweep"] == 36 and out["primary"]["T_RND"]["p"] < 0.025
    assert out["projects"][0]["engines_shortfall"]["25"] == 22
    assert out["projects"][0]["unmatched_places"] == 1


def test_end_to_end_fail_and_descriptive(tmp_path, monkeypatch):
    out = run(monkeypatch, build(tmp_path, sweep_good=False))
    assert out["verdict"] == "FAIL"
    t2 = tmp_path / "two"
    t2.mkdir()
    out = run(monkeypatch, build(t2, answered={"2099-01-p0", "2099-01-p1", "2099-01-p2", "2099-01-p3"}))
    assert out["verdict"] == "DESCRIPTIVE ONLY"
    assert out["graded"]["projects"] == ["2099-01-p0", "2099-01-p1", "2099-01-p2"] and out["graded"]["batches_complete"] == 1
