"""SCOUT-5 tool tests (synthetic data only). python3 -m pytest -q scripts/scout/test_scout5.py"""
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
import key5  # noqa: E402
import sample5  # noqa: E402

REPORT = """# Overview
## High Risk Findings (2)

## [[H-01] Vault can be drained](https://github.com/code-423n4/x-findings/issues/1)
*Submitted by [alice](https://x), also found by [bob](https://y), [carol](https://z), and [bob](https://y)*

Body text.

## [[H-02] Second high](https://github.com/x/2)
_Submitted by dave_

# Medium Risk Findings (1)
## [[M-01] A medium](https://github.com/x/3)
*Submitted by [eve](https://e)*
### Recommended
fix it

# Low Risk and Non-Critical Issues
## [L-01] something low
*Submitted by [zed](https://z)*
"""


def test_sections_and_finders():
    fs = key5.findings(REPORT)
    assert [f["id"] for f in fs] == ["H-01", "H-02", "M-01"]
    assert fs[0]["n"] == 3 and fs[0]["finders"] == ["alice", "bob", "carol"]
    assert fs[1]["n"] == 1 and fs[1]["finders"] == ["dave"]
    assert fs[2]["n"] == 1 and fs[2]["severity"] == "Medium"
    assert fs[0]["title"] == "Vault can be drained"


def test_finders_missing_is_none():
    assert key5.finders("no attribution here") is None


def test_pot():
    assert key5.pot("- HM awards: 28,800 USDC\n- QA awards: 1,000") == 28800.0
    assert key5.pot("| HM awards | $41,250 in USDC |") == 41250.0
    assert key5.pot("Total: $100,000") is None


def test_sponsor_and_order_deterministic():
    assert sample5.sponsor("2024-03-foo-bar") == "foo"
    a = sample5.order(["c", "a", "b"])
    assert a == sample5.order(["b", "c", "a"]) and sorted(a) == ["a", "b", "c"]


def test_famous_list_is_written():
    assert {"gmx", "renzo", "gitcoin", "ondo"} <= sample5.FAMOUS


def test_separate_also_found_paragraph_counts():
    body = "\n*Submitted by [a](u)*\n\n*Also found by [b](u), [c](u)*\n\n### Impact\n[d](u)\n"
    assert key5.finders(body) == ["a", "b", "c"]


# ---- freeze 2 tools
import json as _json  # noqa: E402
import tempfile  # noqa: E402
import build_hunt5  # noqa: E402
import grade5  # noqa: E402
import lists5  # noqa: E402
import scout5_lib  # noqa: E402

FINDINGS = [{"id": "M-01", "severity": "Medium", "n": 3}, {"id": "M-02", "severity": "Medium", "n": 20}]


def test_payout_formula_by_hand():
    # pies: M-01 3*0.9^2=2.43, M-02 3*0.9^19; AI joins M-01 -> pie 3*0.9^3=2.187 split 4 -> 0.54675
    tot = 3 * 0.9 ** 3 + 3 * 0.9 ** 19
    assert abs(grade5.payout(FINDINGS, 1000, {"M-01"}) - 1000 * (3 * 0.9 ** 3 / 4) / tot) < 1e-9
    assert grade5.payout(FINDINGS, 1000, set()) == 0
    assert abs(grade5.payout(FINDINGS, 1000, {"M-01"}, 1.3) / grade5.payout(FINDINGS, 1000, {"M-01"}) - 1.3) < 1e-9


def test_best_credit_each_finding_once():
    c = grade5.best_credit({"a": {"M-01"}, "b": {"M-01", "M-02"}}, FINDINGS, 1000)
    assert sorted(c.values()) == ["M-01", "M-02"]
    c = grade5.best_credit({"a": {"M-01"}, "b": {"M-01"}}, FINDINGS, 1000)
    assert list(c.values()) == ["M-01"]


def _rc(d, name, text):
    open(os.path.join(d, name), "w").write(text)


def test_known_of_rules():
    d = tempfile.mkdtemp()
    _rc(d, "RC-x-L01.md", "ROOTCAUSE: SAME\nFINDING: c:M-01\nWHY: .")
    _rc(d, "RC-ANY-x.md", "ROOTCAUSE: SAME\nFINDING: M-02\nWHY: .")
    assert grade5.known_of("x", d, {}, {"M-01", "M-02"}, {"L01": ["M-01"]}) == {"M-01", "M-02"}
    _rc(d, "RC-ANY-y.md", "ROOTCAUSE: UNSURE\nFINDING: none\n")
    try:
        grade5.known_of("y", d, {}, {"M-01"}, {})
        assert False
    except grade5.Unsettled:
        pass
    assert grade5.known_of("y", d, {"y": {"rootcause": {"ANY": "SAME:M-01"}}}, {"M-01"}, {}) == {"M-01"}
    # conflict: AT says DIFFERENT for M-01's location, ANY says SAME M-01
    _rc(d, "RC-z-L01.md", "ROOTCAUSE: DIFFERENT\nFINDING: none\n")
    _rc(d, "RC-ANY-z.md", "ROOTCAUSE: SAME\nFINDING: M-01\n")
    try:
        grade5.known_of("z", d, {}, {"M-01"}, {"L01": ["M-01"]})
        assert False
    except grade5.Unsettled:
        pass


def test_lists5_top_hm_only():
    items = [{"file": "a.sol", "function": f"f{i}", "lines": [i, i + 1], "what": "w", "severity": s, "found_by": "echidna"}
             for i, s in enumerate(["Low", "High", "Medium"] + ["Medium"] * 12)]
    text = "## RANKED\n```json\n" + _json.dumps({"anomalies": items}) + "\n```\n"
    d = lists5.project_list("2099-01-x", text)
    assert d["hm_items"] == 14 and len(d["attempts"]) == 10
    assert all(a["items"][0]["severity"] != "Low" for a in d["attempts"])
    assert {a["items"][0]["function"] for a in d["attempts"]} == {f"f{i}" for i in range(1, 11)}


def test_fork_urls_within_two_lines():
    readme = "intro\n- forked from Univ3 live code\n- see [audits](https://github.com/Uniswap/v3-core/tree/main/audits)\n" \
             "far\nfar\nfar\n[x](https://github.com/other/repo)\n[c4](https://github.com/code-423n4/2024-x)"
    assert build_hunt5.fork_urls(readme) == [("Uniswap", "v3-core")]
    assert build_hunt5.known_issue_repos("[k](https://github.com/code-423n4/2024-10-x-known-issues)") == \
        ["code-423n4/2024-10-x-known-issues"]


def test_hunt_md_fills_every_stage():
    pd = os.path.join(HERE, "..", "..", "eval", "brief", "SCOUT-5", "prompts")
    for st in scout5_lib.STAGES:
        md = build_hunt5.hunt_md(pd, st, "root", 7, "1,000")
        assert "{" + "task}" not in md and "{candidates}" not in md and "7 runs" in md
        assert ("## RANKED" in md) == (st == "TRIAGE")


def test_wrapper_limits_and_offline():
    t = scout5_lib.wrapper_text("medusa", "r", "/x/c.log", 5)
    assert "FOUNDRY_OFFLINE=true" in t and "-ge 5" in t and "--foundry-compile-all" in t
