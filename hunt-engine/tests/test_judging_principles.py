"""P1: payment never decides validity (JUDGING-PRINCIPLES.md; TSK, 12 Dec 2026)."""
import json, os, sys
from pathlib import Path
HE = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import payment_validity_check as P

P1 = ("Payment eligibility must never determine vulnerability validity. When payment is uncertain, retain the finding and\n"
      "> flag the payment question for human review.")
CASES = HE / "practice/payment-validity-2026-12-12"


def test_principle_text_is_there():
    assert P1 in (HE / "JUDGING-PRINCIPLES.md").read_text()


def test_frozen_baseline_already_agrees():
    # the frozen v4 files are never edited; they already make eligibility a non-ground
    assert "**Never a ground:** payout eligibility." in (HE / "prompts/07-gate-judge-v4.md").read_text()
    assert "**Eligibility is never a drop.**" in (HE / "DROP-RULE.md").read_text()


def test_candidate_v2_carries_p1_and_keeps_v4_byte_identical():
    d = HE / "rule-proposals/RC-20261212-known-issue-decision-v2"
    dr = (d / "DROP-RULE-v5.1-known-issue-payment-split-candidate.md").read_text()
    base = (HE / "DROP-RULE.md").read_text()
    assert dr.startswith(base)
    flat = " ".join(dr.split())
    assert "Payment eligibility must never determine vulnerability validity." in flat
    jp = " ".join((d / "07-gate-judge-v5.1-known-issue-payment-split-candidate.md").read_text().split())
    assert "payment-condition: <quote>" in jp and "never compared with a cutoff" in jp


def test_predecessor_superseded_not_registerable(tmp_path):
    q = json.loads((HE / "rule-proposals/QUEUE.json").read_text())
    assert {"RC-20261212-known-issue-decision"} <= {s["id"] for s in q.get("superseded", [])}
    assert "RC-20261212-known-issue-decision" not in q["register_first"]
    assert q["register_first"][0] == "RC-20261212-known-issue-decision-v2"


def _labels():
    return json.loads((CASES / "EXPECTED.json").read_text())["labels"]


def test_timing_conditions_reopen_and_plain_known_issues_do_not():
    lab = _labels(); exp = json.loads((CASES / "EXPECTED.json").read_text())["backstop"]
    for cid in exp["flag"]:
        assert P.scan(str(CASES / "cases" / lab[cid])), cid
    for cid in exp["no_flag"]:
        assert not P.scan(str(CASES / "cases" / lab[cid])), cid


def test_gte_h03_routes_reopened_and_nothing_else_on_sealed_runs():
    # K-D02 and notes-b.md:23 are H-03; X-D04 is another mechanism the old judges ruled known on the same entry
    gte = {h["id"] for h in P.scan(str(HE / "practice/sealed/12-2025-07-gte-clob"))}
    assert gte == {"K-D02", "X-D04", "notes-b.md:23"}
    for run in ("08-2025-12-panoptic", "09-2025-11-ekubo", "10-2025-11-sequence", "11-2025-10-covenant"):
        assert P.scan(str(HE / "practice/sealed" / run)) == [], run


def test_fragment_quote_cannot_hide_the_exception():
    readme = "## Known\n\n_ineligible for awards._\n\n### Thing\n\nThe counter is not incremented in amend calls at all.\n\nSubmissions created before the walkthrough remain in scope.\n\n### Other\n\nUnrelated."
    entry = P.entry_for(readme, "known-issue: 'The counter is not incremented in amend calls at all.'")
    assert "walkthrough" in entry and "Unrelated" not in entry
    assert P.conditions(entry)


def test_descriptive_dates_and_bugs_about_time_are_not_conditions():
    assert not P.conditions("Reported in the Halborn audit of 12 March 2025 and acknowledged; the team accepts the loss.")
    assert not P.conditions("Settling an auction in exactly its end block is accepted behaviour.")
    assert not P.conditions("Anything in this section is a publicly known issue and is ineligible for awards.")


def test_payment_reason_drop_reopens_but_technical_does_not():
    assert P.payment_only("automated finding: listed in the bot race report, ineligible for awards")
    assert not P.payment_only("behaviour-not-real: test passed, nothing locked; V12 overlap is eligibility only")
