"""Tests for the autopilot tools (AUTOPILOT.md, 9 Dec 2026). Offline: every network source is a fixture.
  python3 -m unittest discover -s hunt-engine/tests -v"""
import hashlib, json, os, shutil, sys, tempfile, unittest
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
ROOT = HE.parent
sys.path.insert(0, str(HE / "tools"))
sys.path.insert(0, str(ROOT / "hunt-library/scripts"))
import apcommon as C
import mode_check as MC
import bounty_guard as BG
import pick_target as PT
import run_record as RR
import due_grades as DG
import rules_current as RC
import library_fold as LF
import rule_candidate as RCAND


class ModeCheck(unittest.TestCase):
    def test_practice(self):
        self.assertEqual(MC.check({"mode": "practice"}, "2026-12-09")[0], 0)

    def test_repo_file_is_practice(self):
        self.assertEqual(MC.check(json.loads((HE / "MODE.json").read_text()), "2026-12-09")[0], 0)

    def test_live_without_word_refused(self):
        code, msg = MC.check({"mode": "live", "tsk_word": None}, "2026-12-09")
        self.assertEqual(code, 2); self.assertIn("REFUSED", msg)

    def test_live_word_without_date_refused(self):
        self.assertEqual(MC.check({"mode": "live", "tsk_word": {"quote": "go live"}}, "2026-12-09")[0], 2)

    def test_live_word_in_future_refused(self):
        self.assertEqual(MC.check({"mode": "live", "tsk_word": {"date": "2027-01-01", "quote": "go live"}}, "2026-12-09")[0], 2)

    def test_live_with_word(self):
        self.assertEqual(MC.check({"mode": "live", "set_on": "2026-12-10", "tsk_word": {"date": "2026-12-10", "quote": "go live"}}, "2026-12-11")[0], 10)

    def test_unknown_or_missing(self):
        self.assertEqual(MC.check({"mode": "turbo"}, "2026-12-09")[0], 2)
        self.assertEqual(MC.check(None, "2026-12-09")[0], 2)

    def test_changed_during_run_refused(self):
        self.assertEqual(MC.check({"mode": "practice"}, "2026-12-09", changed_during_run=True)[0], 2)


class BountyGuard(unittest.TestCase):
    BL = {"bounties": [{"project": "Intuition Systems", "key": "intuition-systems", "official_url": "https://immunefi.com/bug-bounty/intuition/"},
                       {"project": "Some Finance Protocol", "key": "some-finance", "official_url": ""}]}

    def test_planted_match_by_name(self):
        self.assertTrue(BG.matches("2026-03-intuition", "https://github.com/code-423n4/2026-03-intuition", self.BL))

    def test_no_match(self):
        self.assertFalse(BG.matches("2025-11-ekubo", "https://github.com/code-423n4/2025-11-ekubo", self.BL))

    def test_generic_words_do_not_match(self):
        self.assertFalse(BG.matches("Fluid DEX v2", "https://github.com/sherlock-audit/2026-01-fluid-finance-protocol", {"bounties": [{"project": "Finance Protocol"}]}))

    def test_match_by_repo(self):
        bl = {"bounties": [{"project": "X", "official_url": "https://github.com/acme/lendcore"}]}
        self.assertTrue(BG.matches("Acme lending", "https://github.com/acme/lendcore", bl))

    def test_cli_exit_codes(self):
        with tempfile.TemporaryDirectory() as d:
            p = Path(d) / "bl.json"; p.write_text(json.dumps(self.BL))
            self.assertEqual(BG.main(["--name", "2026-03-intuition", "--repo", "code-423n4/2026-03-intuition", "--list", str(p)]), 3)
            self.assertEqual(BG.main(["--name", "2025-11-ekubo", "--repo", "x/y", "--list", str(p)]), 0)
            self.assertEqual(BG.main(["--name", "a", "--list", str(Path(d) / "none.json")]), 4)


def fixture():
    feed = [
        {"slug": "2026-03-alpha", "title": "Alpha", "status": "Completed", "startTime": "2026-03-01T00:00:00Z", "endTime": "2026-03-10T00:00:00Z",
         "formattedAmount": "$20,000 in USDC", "repo": "https://github.com/code-423n4/2026-03-alpha", "codeAccess": "public", "auditType": "Audit", "league": "eth"},
        {"slug": "2025-01-beta", "title": "Beta", "status": "Completed", "startTime": "2025-01-01T00:00:00Z", "endTime": "2025-01-10T00:00:00Z",
         "formattedAmount": "$90,000 in USDC", "repo": "https://github.com/code-423n4/2025-01-beta", "codeAccess": "public", "auditType": "Audit", "league": "eth"},
        {"slug": "2026-02-gamma-mitigation", "title": "G", "status": "Completed", "startTime": "2026-02-01T00:00:00Z", "endTime": "2026-02-05T00:00:00Z",
         "formattedAmount": "$5,000", "repo": "https://github.com/code-423n4/2026-02-gamma-mitigation", "codeAccess": "top_secret", "auditType": "Mitigation review", "league": "eth"},
        {"slug": "2026-03-delta-long-name", "title": "Delta", "status": "Completed", "startTime": "2026-03-01T00:00:00Z", "endTime": "2026-03-20T00:00:00Z",
         "formattedAmount": "$30,000", "repo": "https://github.com/code-423n4/2026-03-delta", "codeAccess": "public", "auditType": "Audit", "league": "eth"},
        {"slug": "2026-12-open", "title": "Open", "status": "Active", "startTime": "2026-12-01T00:00:00Z", "endTime": "2026-12-15T00:00:00Z",
         "formattedAmount": "$50,000", "repo": "https://github.com/code-423n4/2026-12-open", "codeAccess": "public", "auditType": "Audit", "league": "eth"},
        {"slug": "2026-03-tare-like", "title": "Tare", "status": "Completed", "startTime": "2026-03-01T00:00:00Z", "endTime": "2026-03-11T00:00:00Z",
         "formattedAmount": "$99,000", "repo": "https://github.com/code-423n4/2026-03-tare", "codeAccess": "public", "auditType": "Audit", "league": "eth"},
    ]
    # five older finished audits so the Code4rena|Audit publish rate can be measured
    for i in range(5):
        feed.append({"slug": f"2025-0{i+1}-old{i}", "title": f"Old{i}", "status": "Completed", "startTime": f"2025-0{i+1}-01T00:00:00Z", "endTime": f"2025-0{i+1}-05T00:00:00Z",
                     "formattedAmount": "$1,000", "repo": f"https://github.com/code-423n4/2025-0{i+1}-old{i}", "codeAccess": "public", "auditType": "Audit", "league": "cosmos"})
    pub = {"2026-03-alpha": True, "2025-01-beta": True, "2026-03-delta": False, "2026-03-delta-long-name": True, "2026-12-open": False, "2026-03-tare": True}
    pub.update({f"2025-0{i+1}-old{i}": True for i in range(5)})
    return {"c4_feed": feed, "sherlock_list": [], "c4_public": pub, "c4_lines": {"https://github.com/code-423n4/2026-03-alpha": 9000}}


class PickTarget(unittest.TestCase):
    def setUp(self):
        self.src = PT.Fixture(fixture())

    def test_shadow_night_when_none_recent(self):
        r = PT.choose(self.src, "2026-12-09", {"bounties": []}, shadow_recent=False, banned_types={})
        self.assertEqual(r["night"], "shadow"); self.assertEqual(r["pick"]["contest"], "2026-12-open")
        self.assertEqual(r["pick"]["grade_due"], "2027-04-14"); self.assertEqual(r["pick"]["unscoreable_after"], "2027-06-13")

    def test_past_night_order_and_exclusions(self):
        r = PT.choose(self.src, "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={})
        self.assertEqual(r["night"], "past")
        names = [c["contest"] for c in r["past"]]
        self.assertNotIn("2026-03-tare", names)                 # hold-out name
        self.assertNotIn("2026-02-gamma-mitigation", names)     # mitigation review, private
        self.assertEqual(names[0], "2026-03-delta")             # most recent; report found under the feed slug
        self.assertEqual(r["pick"]["results_url"], "https://code4rena.com/reports/2026-03-delta-long-name")
        self.assertLess(names.index("2026-03-alpha"), names.index("2025-01-beta"))

    def test_contest_with_no_judged_high_or_medium_never_picked(self):
        f = fixture(); f["hm"] = {"2026-03-delta-long-name": {"high": 0, "medium": 0}}
        r = PT.choose(PT.Fixture(f), "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={}, unfiltered=False)
        self.assertNotIn("2026-03-delta", [c["contest"] for c in r["past"]])
        self.assertTrue(any("no judged High or Medium" in x for c in r["rejected"] for x in c["rejected"]))
        self.assertNotIn("judged_hm", json.dumps(PT.brief(r["pick"])))   # nothing about the counts reaches the selection

    def test_unreadable_counts_never_pass(self):
        f = fixture(); f["hm"] = {"2026-03-delta-long-name": None}
        r = PT.choose(PT.Fixture(f), "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={}, unfiltered=False)
        self.assertIn("could not read the judged High/Medium counts", [x for c in r["rejected"] if c["contest"] == "2026-03-delta" for x in c["rejected"]])

    def test_unfiltered_night_reads_no_counts(self):
        class NoCounts(PT.Fixture):
            def hm_counts(self, platform, key): raise AssertionError("counts read on an unfiltered night")
        f = fixture(); f["hm"] = {"2026-03-delta-long-name": {"high": 0, "medium": 0}}
        r = PT.choose(NoCounts(f), "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={}, unfiltered=True)
        self.assertEqual(r["pick"]["contest"], "2026-03-delta")      # a zero-H/M contest can come up: false alarms stay measurable
        share = sum(PT.unfiltered_night(PT.C.add_days("2027-01-01", i)) for i in range(365)) / 365
        self.assertTrue(0.12 < share < 0.28, share)

    def test_code4rena_contest_in_judging_is_an_unseen_candidate(self):
        f = fixture()
        f["c4_feed"].append({"slug": "2026-10-judging", "title": "J", "status": "Needs Judging", "startTime": "2026-10-01T00:00:00Z", "endTime": "2026-10-20T00:00:00Z",
                             "formattedAmount": "$40,000", "repo": "https://github.com/code-423n4/2026-10-judging", "codeAccess": "public", "auditType": "Audit", "league": "eth"})
        f["c4_public"]["2026-10-judging"] = False
        r = PT.choose(PT.Fixture(f), "2026-12-09", {"bounties": []}, shadow_recent=False, banned_types={}, unfiltered=False)
        self.assertIn("2026-10-judging", [c["contest"] for c in r["shadow"]])
        self.assertEqual(r["c4_feed"], "fixture")

    def test_private_code_repository_never_picked(self):
        f = fixture(); f["clonable"] = {"https://github.com/code-423n4/2026-03-delta": False}
        r = PT.choose(PT.Fixture(f), "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={})
        self.assertNotIn("2026-03-delta", [c["contest"] for c in r["past"]])
        self.assertIn("code repository not publicly clonable", [x for c in r["rejected"] if c["contest"] == "2026-03-delta" for x in c["rejected"]])

    def test_contest_outside_the_library_goes_first_at_equal_memory_risk(self):
        r = PT.choose(self.src, "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={}, library={"2026-03-delta"})
        names = [c["contest"] for c in r["past"]]
        self.assertEqual(names[0], "2026-03-alpha"); self.assertFalse(r["pick"].get("in_library"))
        self.assertNotIn("2026-03-delta", [x["contest"] for x in r["rejected"]])   # still eligible, only behind the others
        self.assertIn("ekubo", PT.library_contests())            # the real library is read (name cores)
        self.assertIn("malda", PT.library_contests())            # filed as 2025-08-malda, judging repo 2025-07-malda

    def test_bounty_match_is_skipped_and_the_next_target_is_picked(self):
        r = PT.choose(self.src, "2026-12-09", {"bounties": [{"project": "Delta"}]}, shadow_recent=True, banned_types={})
        self.assertIsNone(r["stop"]); self.assertEqual([s["contest"] for s in r["skipped_bounty_match"]], ["2026-03-delta"])
        self.assertNotEqual(r["pick"]["contest"], "2026-03-delta"); self.assertEqual(r["pick"]["bounty_check"], "no match")

    def test_hack_replay_needs_a_fresh_hack_with_code_and_hides_what_went_wrong(self):
        notes = [{"date": "2026-11-20", "protocol": "Fresh Vault", "code_kind": ["solidity"], "vulnerable_ref": "https://github.com/freshvault/core/blob/main/src/Vault.sol", "what_went_wrong": "SECRET"},
                 {"date": "2026-05-01", "protocol": "Old One", "code_kind": ["solidity"], "vulnerable_ref": "https://github.com/old/one"},
                 {"date": "2026-12-01", "protocol": "No Code", "code_kind": ["solidity"], "vulnerable_ref": ""},
                 {"date": "2026-12-02", "protocol": "Delta", "code_kind": ["solidity"], "vulnerable_ref": "https://github.com/delta/delta"}]
        r = PT.choose(self.src, "2026-12-09", {"bounties": [{"project": "Delta"}]}, shadow_recent=True, banned_types={}, hack_notes=notes)
        self.assertEqual(r["night"], "hack_replay")
        self.assertEqual((r["pick"]["contest"], r["pick"]["repo"], r["pick"]["hacks_before"]), ("hack-2026-11-20-fresh-vault", "https://github.com/freshvault/core", "2026-11-20"))
        self.assertNotIn("SECRET", json.dumps(r["pick"])); self.assertEqual(len(r["hack_replays_skipped"]), 3)
        self.assertEqual(PT.choose(self.src, "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={}, hack_notes=notes[1:3])["night"], "past")

    def test_banned_type_never_picked(self):
        r = PT.choose(self.src, "2026-12-09", {"bounties": []}, shadow_recent=False, banned_types={"Code4rena|Audit": "test"})
        self.assertIsNone(r["pick"]); self.assertEqual(r["stop"], "no eligible target")

    def test_unpublished_results_never_picked(self):
        f = fixture(); f["c4_public"] = {k: False for k in f["c4_public"]}
        r = PT.choose(PT.Fixture(f), "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={})
        self.assertIsNone(r["pick"])

    def unseen_fixture(self, with_open=False):
        """synthetic contests around the model cutoff (2026-06-30), today 2026-12-09"""
        f = fixture()
        if not with_open: f["c4_feed"] = [a for a in f["c4_feed"] if a["slug"] != "2026-12-open"]
        def c4(slug, start, end, pool, public):
            f["c4_feed"].append({"slug": slug, "title": slug, "status": "Completed", "startTime": start + "T00:00:00Z", "endTime": end + "T00:00:00Z",
                                 "formattedAmount": f"${pool:,}", "repo": f"https://github.com/code-423n4/{slug}", "codeAccess": "public", "auditType": "Audit", "league": "eth"})
            f["c4_public"][slug] = public
        c4("2026-10-unseen", "2026-10-01", "2026-10-20", 40000, False)       # after the cutoff, judging not out: unseen
        c4("2026-09-postpub", "2026-09-01", "2026-09-10", 30000, True)       # after the cutoff, results public
        c4("2026-07-stale", "2026-07-01", "2026-07-15", 90000, False)        # after the cutoff, but past the usual 120 days
        c4("2026-06-edge", "2026-06-01", "2026-06-30", 80000, True)          # ends ON the cutoff: earlier tier
        for slug in ("2026-10-ramses-exchange", "2026-10-althea-liquid-infrastructure", "2026-11-usx", "2026-11-tare"):
            c4(slug, "2026-10-01", "2026-11-01", 500000, False)              # excluded / reserved / hold-out: never offered
        return PT.Fixture(f)

    def test_unseen_after_cutoff_preferred_on_a_shadow_night(self):
        r = PT.choose(self.unseen_fixture(), "2026-12-09", {"bounties": []}, shadow_recent=False, banned_types={})
        self.assertEqual(r["night"], "shadow"); self.assertEqual(r["pick"]["contest"], "2026-10-unseen")
        self.assertEqual((r["pick"]["kind"], r["pick"]["grade_due"], r["pick"]["unscoreable_after"]), ("shadow", "2027-02-17", "2027-04-18"))
        names = [c["contest"] for c in r["shadow"]]
        self.assertNotIn("2026-07-stale", names)                            # judging overdue: not offered as unseen
        for bad in ("ramses", "althea", "usx", "tare"):
            self.assertFalse([n for n in names + [c["contest"] for c in r["past"]] if bad in n], bad)
        # a running contest is unseen too; both stay ahead of every past contest
        r = PT.choose(self.unseen_fixture(with_open=True), "2026-12-09", {"bounties": []}, shadow_recent=False, banned_types={})
        self.assertEqual(r["night"], "shadow"); self.assertEqual(set(c["contest"] for c in r["shadow"]), {"2026-12-open", "2026-10-unseen"})

    def test_after_cutoff_public_before_older_practice(self):
        r = PT.choose(self.unseen_fixture(), "2026-12-09", {"bounties": []}, shadow_recent=True, banned_types={})
        self.assertEqual(r["night"], "past"); names = [c["contest"] for c in r["past"]]
        self.assertEqual(r["pick"]["contest"], "2026-09-postpub")
        self.assertLess(names.index("2026-09-postpub"), names.index("2026-06-edge"))
        self.assertLess(names.index("2026-06-edge"), names.index("2026-03-delta"))   # earlier tier keeps today's order
        self.assertNotIn("2026-10-unseen", names)                                    # unseen is never a past pick

    def test_unseen_still_checked_against_the_bounty_list(self):
        r = PT.choose(self.unseen_fixture(), "2026-12-09", {"bounties": [{"project": "unseen"}]}, shadow_recent=False, banned_types={})
        self.assertEqual([s["contest"] for s in r["skipped_bounty_match"]], ["2026-10-unseen"])
        self.assertNotEqual((r["pick"] or {}).get("contest"), "2026-10-unseen")
        r = PT.choose(self.unseen_fixture(), "2026-12-09", {"bounties": []}, shadow_recent=False, banned_types={"Code4rena|Audit": "test"})
        self.assertIsNone(r["pick"])                                                 # banned type: never picked

    def test_memory_risk(self):
        self.assertEqual(PT.memory_risk("2026-07-20", "2026-07-29")[0], "low")
        self.assertEqual(PT.memory_risk("2026-04-17", "2026-05-27")[0], "medium")
        self.assertEqual(PT.memory_risk("2026-03-01", "2026-03-10")[0], "high")

    def test_spent_and_run_contests_blocked(self):
        blocked = PT.blocked_names()
        self.assertTrue(PT.blocked_by("2026-04-k2", "https://github.com/code-423n4/2026-04-k2", blocked))
        self.assertTrue(PT.blocked_by("2026-01-olas", "", blocked))
        self.assertTrue(PT.blocked_by("Tare", "", blocked))
        self.assertTrue(PT.blocked_by("2026-11-usx-protocol", "https://github.com/code-423n4/2026-11-usx-protocol", blocked))   # short reserved name
        self.assertIsNone(PT.blocked_by("2026-11-usxlike", "", blocked))   # but not inside a longer word
        self.assertTrue(PT.blocked_by("2025-11-ekubo", "https://github.com/code-423n4/2025-11-ekubo", blocked))   # run 10 Dec 2026
        # a made-up name, so the check does not break the day a real contest is run
        self.assertIsNone(PT.blocked_by("2099-01-never-run-example", "https://github.com/code-423n4/2099-01-never-run-example", blocked))

    def test_readme_lines(self):
        self.assertEqual(PT.readme_total_lines("| File | nSLOC |\n|---|---|\n| a.sol | 120 |\n| **Totals** | **7,670** |"), 7670)


def record(**kw):
    r = {"schema": RR.SCHEMA, "run_id": "t1", "target": {"platform": "Code4rena", "contest": "2026-12-open", "repo": "r", "slug": "2026-12-open", "type": "Audit"},
         "mode": "practice", "kind": "shadow", "memory_risk": "low",
         "dates": {"hunt_start": "2026-12-09", "sealed": "2026-12-09", "results_public": None, "graded": None, "grade_due": "2027-04-14", "unscoreable_after": "2027-06-13"},
         "lines": {"scope": 1000, "hunted": 1000}, "lists": {"scheme": "three lists", "CERTAIN": {"count": 1, "matched": 0}},
         "claims": 1, "judged_hm": None, "matched_judged": None, "highs": {"judged": None, "found": None},
         "payout_estimate_usd": {"certain_plus_probable": None, "all_lists": None, "hm_pool": 50000}, "grade_state": "sealed-grade-due",
         "counts_on_scorecard": False, "scorecard_reason": "", "lessons": [], "rules_version": "v4", "tokens": 1, "minutes": 1, "sources": []}
    r.update(kw); return r


class RunRecords(unittest.TestCase):
    def test_backfill_records_valid_and_not_counted(self):
        recs = RR.backfill()
        self.assertEqual(len(recs), 5)
        for r in recs:
            self.assertEqual(RR.problems(r), [], r["run_id"]); self.assertFalse(r["counts_on_scorecard"])
        k2 = [r for r in recs if r["target"]["contest"] == "2026-04-k2"][0]
        self.assertEqual((k2["lists"]["LEADS"]["count"], k2["lists"]["LEADS"]["matched"], k2["matched_judged"], k2["highs"]["found"]), (19, 10, 10, 5))

    def test_scorecard_rule(self):
        self.assertFalse(RR.scorecard_rule(record())[0])
        g = record(grade_state="graded", dates={**record()["dates"], "graded": "2027-03-01", "results_public": "2027-02-20"})
        self.assertTrue(RR.scorecard_rule(g)[0])
        self.assertFalse(RR.scorecard_rule({**g, "kind": "past"})[0])
        late = {**g, "dates": {**g["dates"], "sealed": "2027-02-21"}}
        self.assertFalse(RR.scorecard_rule(late)[0])

    def test_problems_catch_bad_record(self):
        self.assertEqual(RR.problems(record()), [])
        bad = record(grade_state="graded", counts_on_scorecard=True); del bad["tokens"]
        self.assertTrue(RR.problems(bad))
        self.assertTrue(RR.problems(record(counts_on_scorecard=True)))     # the flag must follow the rule


class DueGrades(unittest.TestCase):
    def test_actions(self):
        src = DG.Fixture({"c4_public": {"2026-12-open": True}})
        rows = DG.items([record()], {}, "2027-01-01", src)
        self.assertEqual(rows[0]["action"], "GRADE NOW")
        rows = DG.items([record()], {}, "2027-07-01", DG.Fixture({"c4_public": {"2026-12-open": False}}))
        self.assertEqual(rows[0]["action"], "UNSCOREABLE")
        rows = DG.items([record()], {}, "2027-01-01", DG.Fixture({"c4_public": {"2026-12-open": False}}))
        self.assertTrue(rows[0]["action"].startswith("WAIT"))
        # a probe that failed (None) never makes a run unscoreable, even past the grace date (audit 10 Dec 2026)
        rows = DG.items([record()], {}, "2027-07-01", DG.Fixture({"c4_public": {"2026-12-open": None}}))
        self.assertEqual(rows[0]["action"], "CANNOT CHECK")

    def test_holdout_cantina_cannot_check(self):
        rows = DG.items([], {"holdout": [{"id": "HO-2", "platform": "Cantina", "contest": "x"}]}, "2026-12-09", DG.Fixture({}))
        self.assertTrue(rows[0]["action"].startswith("CANNOT CHECK"))


class RulesCurrent(unittest.TestCase):
    def test_repo_pointer_ok(self):
        self.assertEqual(RC.check(C.rules())[0], [])

    def test_missing_file_and_two_candidates(self):
        r = json.loads(json.dumps(C.rules()))
        r["current"]["drop_rule"]["path"] = "hunt-engine/NOPE.md"; r["candidate"] = [{}, {}]
        p = RC.check(r)[0]
        self.assertTrue(any("NOPE" in x for x in p)); self.assertTrue(any("one at a time" in x for x in p))


class RuleCandidate(unittest.TestCase):
    CAND = {"id": "RC-1", "tuned_on": ["2026-04-k2"], "condition": "x"}

    def graded(self, cur, new, contest="2026-12-open", judged=5):
        g = record(grade_state="graded", judged_hm=judged, target={**record()["target"], "contest": contest},
                   dates={**record()["dates"], "graded": "2027-03-01", "results_public": "2027-02-20"})
        g["lists"] = {"scheme": "three lists", **cur}; g["candidate_arm"] = {"candidate_id": "RC-1", "lists": new}
        return g

    def test_adopt_only_if_more_payout_and_no_precision_loss(self):
        cur = {"CERTAIN": {"count": 2, "matched": 1, "payout_usd": 100}, "PROBABLE": {"count": 0, "matched": 0}}
        better = {"CERTAIN": {"count": 2, "matched": 1, "payout_usd": 100}, "PROBABLE": {"count": 2, "matched": 1, "payout_usd": 50}}
        self.assertEqual(RCAND.decide(self.CAND, self.graded(cur, better))[0], "adopt")
        sloppier = {"CERTAIN": {"count": 4, "matched": 1, "payout_usd": 300}}
        self.assertEqual(RCAND.decide(self.CAND, self.graded(cur, sloppier))[0], "fail")
        self.assertEqual(RCAND.decide(self.CAND, self.graded(cur, cur))[0], "fail")

    def test_not_a_test_on_tuning_contest_or_practice(self):
        cur = {"CERTAIN": {"count": 0, "matched": 0}}
        self.assertEqual(RCAND.decide(self.CAND, self.graded(cur, cur, contest="2026-04-k2"))[0], "not-a-test")
        self.assertEqual(RCAND.decide(self.CAND, {**self.graded(cur, cur), "kind": "past"})[0], "not-a-test")

    def test_no_contest_without_judged_bugs(self):
        cur = {"CERTAIN": {"count": 0, "matched": 0}}
        self.assertEqual(RCAND.decide(self.CAND, self.graded(cur, cur, judged=0))[0], "no-contest")


GOOD = {"id": "L-2026-04-k2-H-17", "kind": "lost-to-drop", "contest": "2026-04-k2", "platform": "Code4rena", "contest_end": "2026-05-27",
        "finding_id": "H-17", "severity": "High", "title": "No working liquidation path", "what_went_wrong": "seen and dropped as did-not-replay",
        "fact_lacked": "a revert can be the bug", "check": "did-not-replay needs observed", "source": "hunt-engine/practice/grades/rust-05-k2.json",
        "run_id": "2026-12-09-c4-2026-04-k2", "origin": "practice"}   # 12 Dec 2026: every lesson says where it comes from


class LibraryFold(unittest.TestCase):
    def setUp(self):
        self.d = Path(tempfile.mkdtemp())
        lib = self.d / "hunt-library"; lib.mkdir()
        for sub in ("holdout", "findings-v2"):
            (lib / sub).mkdir()
        shutil.copy(ROOT / "hunt-library/holdout/HOLDOUT.json", lib / "holdout/HOLDOUT.json")
        (lib / "findings-v2/patterns.json").write_text(json.dumps({"patterns": {"K01": {"name": "admin setter mid period", "bug_class": "config"}}}))
        for sub in ("inbox/lessons", "hacks", "auto", "proposals"):
            (lib / sub).mkdir(parents=True, exist_ok=True)
        (lib / "inbox/x-hacks.jsonl").write_text("")
        (self.d / "hunt-engine/practice/grades").mkdir(parents=True)
        shutil.copy(HE / "practice/grades/rust-05-k2.json", self.d / "hunt-engine/practice/grades/rust-05-k2.json")
        (self.d / "hunt-engine/runs-index/records").mkdir(parents=True)
        (self.d / "hunt-engine/runs-index/records/k2.json").write_text(json.dumps({"target": {"contest": "2026-04-k2"}, "grade_state": "graded"}))
        self.lib = lib

    def tearDown(self):
        shutil.rmtree(self.d)

    def run_fold(self):
        return LF.main(["--lib", str(self.lib), "--today", "2026-12-09"])

    def digest(self):
        p = self.lib / "lessons.jsonl"
        return hashlib.sha256(p.read_bytes()).hexdigest() if p.exists() else None

    def test_good_batch_folds(self):
        (self.lib / "inbox/lessons/a.jsonl").write_text(json.dumps(GOOD) + "\n")
        self.assertEqual(self.run_fold(), 0)
        self.assertEqual(len((self.lib / "lessons.jsonl").read_text().splitlines()), 1)
        self.assertTrue((self.lib / "inbox/lessons/folded/a.jsonl").exists())

    def test_bad_batch_leaves_library_untouched(self):
        (self.lib / "inbox/lessons/a.jsonl").write_text(json.dumps(GOOD) + "\n"); self.run_fold()
        before = self.digest()
        bad = [dict(GOOD, title="another"),                                                  # duplicate contest + finding
               dict(GOOD, id="L-tare", contest="Tare", finding_id="M-01", contest_end="2026-07-29", title="t"),   # hold-out, study line
               {"id": "L-x", "origin": "practice"}]                                                                 # schema
        (self.lib / "inbox/lessons/b.jsonl").write_text("".join(json.dumps(x) + "\n" for x in [dict(GOOD, id="L-ok", finding_id="M-99", title="fine")] + bad))
        self.assertEqual(self.run_fold(), 1)
        self.assertEqual(self.digest(), before)
        self.assertTrue((self.lib / "inbox/lessons/rejected/b.jsonl").exists())
        log = [json.loads(l) for l in (self.lib / "auto/fold-log.jsonl").read_text().splitlines()]
        errs = " ".join(log[-2]["errors"] if log[-1]["kind"] == "hack-notes" else log[-1]["errors"])
        for w in ("duplicate", "hold-out", "study line", "missing"):
            self.assertIn(w, errs)

    def lessons(self, n, same_check):
        out = []
        for i in range(n):
            out.append(dict(GOOD, id=f"L-k2-M-{i:02d}", finding_id=f"M-{i:02d}", title=f"bug {i}", what_went_wrong=f"missed path {i}",
                            fact_lacked=f"fact {i}", check="Add the function to the coverage ledger sweep." if i < same_check else f"check number {i}"))
        return out

    def test_batch_with_one_repeated_check_is_refused(self):
        batch = self.lessons(9, 4)                                                   # 4 of 9 share a check: more than a third
        batch[1]["check"] = "  add the FUNCTION to the coverage-ledger sweep "        # the same text once normalised
        (self.lib / "inbox/lessons/rep.jsonl").write_text("".join(json.dumps(x) + "\n" for x in batch))
        before = self.digest()
        self.assertEqual(self.run_fold(), 1)
        self.assertEqual(self.digest(), before)                                       # library untouched
        self.assertTrue((self.lib / "inbox/lessons/rejected/rep.jsonl").exists())
        row = [json.loads(l) for l in (self.lib / "auto/fold-log.jsonl").read_text().splitlines() if '"lessons"' in l][-1]
        self.assertIn("repeated check: 4 of 9", " ".join(row["errors"]))
        self.assertEqual(sorted(row["duplicates"][0]["ids"]), ["L-k2-M-00", "L-k2-M-01", "L-k2-M-02", "L-k2-M-03"])

    def test_batch_with_a_third_or_less_repeated_folds_and_reports(self):
        batch = self.lessons(9, 3)                                                   # exactly a third: allowed, reported
        (self.lib / "inbox/lessons/ok.jsonl").write_text("".join(json.dumps(x) + "\n" for x in batch))
        self.assertEqual(self.run_fold(), 0)
        self.assertEqual(len((self.lib / "lessons.jsonl").read_text().splitlines()), 9)
        row = [json.loads(l) for l in (self.lib / "auto/fold-log.jsonl").read_text().splitlines() if '"lessons"' in l][-1]
        self.assertEqual(row["result"], "folded"); self.assertEqual(len(row["duplicates"][0]["ids"]), 3)

    def test_hack_notes_validated(self):
        good = {"links": ["https://x.com/a/1"], "date": "2026-12-01", "protocol": "Acme", "what_went_wrong": "admin setter changed fee mid period"}
        bad = {"links": [], "date": "2027-01-01", "protocol": "", "what_went_wrong": ""}
        (self.lib / "inbox/x-hacks.jsonl").write_text(json.dumps(good) + "\n" + json.dumps(bad) + "\n")
        self.run_fold()
        self.assertEqual(len((self.lib / "hacks/notes.jsonl").read_text().splitlines()), 1)
        self.assertEqual(len((self.lib / "hacks/rejected.jsonl").read_text().splitlines()), 1)
        self.run_fold()                                    # the rejected note is not retried or folded later
        self.assertEqual(len((self.lib / "hacks/rejected.jsonl").read_text().splitlines()), 1)


if __name__ == "__main__":
    unittest.main()
