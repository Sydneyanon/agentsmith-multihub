"""Tests for lost_write.py: synthetic positives/negatives (tests/cases) and the GTE H-01 positive.

Each case file marks every expected lead on its line with `// LW:a`, `// LW:b` (high/medium)
or `// LW:b-low` (init-only). The leads produced must match the markers exactly: no missing
lead and no extra lead. Negative files (neg_*) carry no markers and must produce no leads.
Run: python3 -m pytest -q tests
"""
import json
import os
import re
import subprocess
import sys

import pytest

HERE = os.path.dirname(os.path.abspath(__file__))
TOOL = os.path.join(os.path.dirname(HERE), "lost_write.py")
CASES = os.path.join(HERE, "cases")
GTE = os.environ.get("LW1_GTE_DIR", os.path.join(os.path.dirname(HERE), "work", "gte"))
GTE_REPO = "https://github.com/code-423n4/2025-07-gte-clob"
GTE_COMMIT = "92a8839"


def run_tool(target, *extra):
    out = subprocess.run([sys.executable, TOOL, target, *extra], capture_output=True, text=True, timeout=600)
    assert out.returncode == 0, out.stderr[-3000:]
    return out.stdout


def expected(path):
    exp = set()
    for i, line in enumerate(open(path), 1):
        for m in re.finditer(r"//\s*LW:(a|b)(-low)?", line):
            exp.add((m.group(1), i, "low" if m.group(2) else "hi"))
    return exp


def got(leads):
    return {(l["kind"], l["line"], "low" if l["confidence"] == "low" else "hi") for l in leads}


CASE_FILES = sorted(f for f in os.listdir(CASES) if f.endswith(".sol"))
POS = [f for f in CASE_FILES if f.startswith("pos_")]
NEG = [f for f in CASE_FILES if f.startswith("neg_")]


def test_case_counts():
    assert len(POS) >= 12 and len(NEG) >= 12


@pytest.mark.parametrize("name", POS)
def test_positive(name):
    path = os.path.join(CASES, name)
    leads = json.loads(run_tool(path))
    exp = expected(path)
    assert exp, "positive case without markers"
    assert got(leads) == exp, json.dumps(leads, indent=1)


@pytest.mark.parametrize("name", NEG)
def test_negative(name):
    path = os.path.join(CASES, name)
    assert expected(path) == set()
    leads = json.loads(run_tool(path))
    assert leads == [], json.dumps(leads, indent=1)


def test_schema_and_determinism():
    path = os.path.join(CASES, "pos_a05_interproc_store_then_modify.sol")
    a, b = run_tool(path), run_tool(path)
    assert a == b
    leads = json.loads(a)
    keys = ["id", "kind", "contract", "function", "file", "line", "field", "evidence", "confidence"]
    for l in leads:
        assert list(l.keys()) == keys
        assert l["kind"] in ("a", "b") and l["confidence"] in ("high", "medium", "low")
    assert leads == sorted(leads, key=lambda l: (l["kind"], l["file"], l["line"], l["field"], l["contract"],
                                                 l["function"]))


def _gte_dir():
    if not os.path.isdir(os.path.join(GTE, "contracts")):
        subprocess.run(["git", "clone", "-q", GTE_REPO, GTE], check=True)
        subprocess.run(["git", "-C", GTE, "checkout", "-q", GTE_COMMIT], check=True)
        subprocess.run(["git", "-C", GTE, "submodule", "update", "--init", "--depth", "1"], check=True)
    return GTE


@pytest.mark.gte
def test_gte_prev_order_id(tmp_path):
    d = _gte_dir()
    outf = tmp_path / "gte.json"
    run_tool(d, "--out", str(outf))
    leads = json.loads(outf.read_text())
    hit = [l for l in leads if l["kind"] == "a" and l["file"] == "contracts/clob/types/Book.sol"
           and l["field"] == "prevOrderId" and l["function"] == "_updateLimitPostOrder"]
    assert len(hit) == 1 and hit[0]["line"] == 281 and hit[0]["confidence"] == "high", json.dumps(leads, indent=1)
    run_tool(d, "--out", str(tmp_path / "gte2.json"))
    assert (tmp_path / "gte2.json").read_text() == outf.read_text()
