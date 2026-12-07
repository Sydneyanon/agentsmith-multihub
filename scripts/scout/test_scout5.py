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
