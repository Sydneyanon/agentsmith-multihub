"""Live-run learning stays private (11 Dec 2026; TSK, 10 Dec 2026: on live nights, lessons and rule proposals from a
live run go to the hub only). The live allow-list of the guard, the whole-word match for short names, the private
learning store and its way to the hub, and the coarse money in the outcome ledger. All data is synthetic.
  python3 -m unittest discover -s hunt-engine/tests"""
import json, shutil, sys, tempfile, unittest
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
ROOT = HE.parent
sys.path.insert(0, str(HE / "tools")); sys.path.insert(0, str(HE / "tests"))
import apcommon as C
import live_guard as G
import live_learning as LL
import live_seal as LS
import run_record as RR
import hub_outcomes as O
import hub_submissions as S
import hub_pull as HP
import hub_lessons as HLS
import test_live_seal as T

TODAY, RUN_ID, LIVE_MODE, PRACTICE_MODE = T.TODAY, T.RUN_ID, T.LIVE_MODE, T.PRACTICE_MODE
git = T.git
# a lesson about the synthetic live bug of test_live_seal.py, in other words: not one term of the run is in it
PARAPHRASE = ("Lesson: when a savings pool pays out before it lowers the saver's balance, a callback in the paid token "
              "can ask for the payout again. Check every payout path for the order of the two steps.\n")
# every place a practice night's learn step, fold or housekeeping writes free text (and two outside the engine)
FREE_TEXT_PATHS = ["hunt-library/inbox/lessons/2026-12-11-sample.jsonl", "hunt-library/lessons.jsonl", "hunt-library/hacks/notes.jsonl",
                   "hunt-library/inbox/x-hacks.jsonl", "hunt-library/auto/fold-log.jsonl", "hunt-library/proposals/2026-12-11-sample.jsonl",
                   "hunt-library/findings-v2/findings.jsonl", "hunt-library/checklist.md",
                   "hunt-engine/rule-proposals/RC-20261211-sample/PROPOSAL.json", "hunt-engine/rule-proposals/RC-20261211-sample/prompt-v5.md",
                   "hunt-engine/rule-proposals/QUEUE.json", "hunt-engine/autopilot/weakness-ledger.json", "hunt-engine/autopilot/lessons-2026-12-11.md",
                   "hunt-engine/autopilot/selections/2026-12-11.json", "hunt-engine/practice/grades/09-sample.json", "hunt-engine/practice/trend.jsonl",
                   "hunt-engine/bounties/reports/2026-12-11-notes.md", "hunt-engine/bounties/also-known-as.json", "hunt-engine/bounties/ranked.json",
                   "hunt-engine/PROGRESS.md", "hunt-engine/AUTOPILOT.md", "hunt-engine/prompts/01b-review.md", "hunt-engine/tools/notes.py",
                   "hunt-engine/judge-exam/notes-2026-12-11.md", "hunt-engine/runs-index/README.md", "docs/notes-2026-12-11.md", "NOTES.md"]


class Base(unittest.TestCase):
    mode = LIVE_MODE

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root, self.he = T.make_repo(self.tmp.name, self.mode)
        if self.mode is LIVE_MODE: self.run = T.make_live_run(self.he)
        # an ordinary night: step 0 pulled the hub's lessons, so the term file is fresh (here: no lessons yet)
        C.write_json(self.he / "autopilot/private-outcomes/live-terms.json", {"pulled_at": TODAY + "T21:30:00Z", "names": [], "terms": []})

    def tearDown(self): self.tmp.cleanup()

    def chk(self, **k): return G.check(he=self.he, today=TODAY, **k)

    def stage(self, rel, text, force=False):
        p = self.root / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
        git(self.root, "add", *(["-f"] if force else []), rel)

    def unstage(self, rel): git(self.root, "rm", "-q", "--cached", rel)


class LiveNightCannotCommitFreeText(Base):
    def test_a_paraphrased_lesson_is_refused_wherever_it_is_staged(self):
        self.assertEqual(self.chk()[0], 0)
        for rel in FREE_TEXT_PATHS:
            self.stage(rel, PARAPHRASE)
            code, line = self.chk(run=self.run)
            self.assertEqual(code, 2, rel); self.assertIn("allow-list", line, rel); self.assertNotIn(rel, line); T.no_secrets(self, line)
            self.unstage(rel)
        self.assertEqual(self.chk(run=self.run)[0], 0)

    def test_the_paraphrase_carries_no_term_so_only_the_allow_list_stops_it(self):
        ts = G.terms(self.he, [])
        self.assertTrue(ts.any()); self.assertFalse(G.has_term(PARAPHRASE, ts))

    def test_a_committed_paraphrase_is_refused_at_push(self):
        self.stage("hunt-library/lessons.jsonl", PARAPHRASE)
        git(self.root, "commit", "-q", "--no-verify", "-m", "synthetic: fold lessons")
        code, line = self.chk(push=True); self.assertEqual(code, 2); self.assertIn("allow-list", line); self.assertIn("commit to push", line)

    def test_a_changed_or_deleted_file_outside_the_list_is_refused_too(self):
        (self.he / "README.md").write_text("synthetic\n" + PARAPHRASE); git(self.root, "add", "hunt-engine/README.md")
        self.assertEqual(self.chk()[0], 2)
        git(self.root, "reset", "-q", "--hard"); git(self.root, "rm", "-q", "hunt-engine/README.md")
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("allow-list", line)

    def test_a_grade_beside_an_old_practice_seal_waits_for_a_practice_night(self):
        seal = "hunt-engine/holdout-runs/2026-11-sample/v1/SEAL.json"
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE)); shutil.rmtree(self.he / "live-runs")
        self.stage(seal, "{}\n"); git(self.root, "commit", "-q", "-m", "synthetic old seal"); git(self.root, "update-ref", "refs/remotes/origin/base", "HEAD")
        self.stage("hunt-engine/holdout-runs/2026-11-sample/v1/GRADE.json", json.dumps({"note": PARAPHRASE}))
        self.assertEqual(self.chk()[0], 0)                       # practice: as before
        (self.he / "MODE.json").write_text(json.dumps(LIVE_MODE))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("allow-list", line)

    def test_what_a_live_night_does_commit_still_passes(self):
        full = T.live_record(); full["rules_version"] = "v4"; red = RR.redact(full)
        row = {"run_id": RUN_ID, "contest": RR.REDACTED, "platform": RR.REDACTED, "mode": "live", "kind": "live", "grade_state": red["grade_state"],
               "sealed": red["dates"]["sealed"], "graded": None, "grade_due": None, "judged_hm": None, "matched_judged": None, "highs_found": None,
               "payout_c_plus_p": None, "payout_all": None, "rules_version": "v4", "counts_on_scorecard": False, "record": f"records/{RUN_ID}.json"}
        old_row = dict(row, run_id="2026-12-09-sample", contest="2026-04-sample", platform="Code4rena", mode="practice", kind="past", record="records/2026-12-09-sample.json")
        card = {"rule": "r", "updated_at": "2026-12-10T01:00:00Z", "runs_counted": 0, "counted": [], "not_counted": [{"run_id": "2026-12-09-sample", "why": "kind past"}]}
        index = {"schema": "hunt-runs-index/1", "updated_at": "2026-12-10T01:00:00Z", "count": 1, "runs": [old_row]}
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE)); shutil.move(self.he / "live-runs", Path(self.tmp.name) / "aside")
        self.stage("hunt-engine/runs-index/index.json", json.dumps(index)); self.stage("hunt-engine/autopilot/scorecard.json", json.dumps(card))
        git(self.root, "commit", "-q", "-m", "synthetic practice history"); git(self.root, "update-ref", "refs/remotes/origin/base", "HEAD")
        (self.he / "MODE.json").write_text(json.dumps(LIVE_MODE)); shutil.move(Path(self.tmp.name) / "aside", self.he / "live-runs")
        why = RR.scorecard_rule({"mode": "live", "kind": "live"})[1]
        good = {"hunt-engine/live-seals/%s.json" % RUN_ID: json.dumps(LS.public_record(RUN_ID, "2026-12-11T22:41:07Z", "ab" * 32)),
                "hunt-engine/runs-index/records/%s.json" % RUN_ID: json.dumps(red),
                "hunt-engine/runs-index/index.json": json.dumps(dict(index, updated_at="2026-12-11T23:00:00Z", count=2, runs=[old_row, row])),
                "hunt-engine/autopilot/scorecard.json": json.dumps(dict(card, updated_at="2026-12-11T23:00:00Z", not_counted=card["not_counted"] + [{"run_id": RUN_ID, "why": why}])),
                "hunt-engine/autopilot/outcome-ledger.json": T.ledger_text("rounding"),
                "hunt-engine/bounties/reports/daily/2026-12-11.md": G.daily_text("2026-12-11", [("pull", "done"), ("seal", "done"), ("learn", "done")], (1, 0, 1), 1, 5, 5, (2, 1)),
                "hunt-engine/bounties/selected.json": json.dumps(HP.to_selected([{"project": "Sample", "key": "sample"}], "2026-12-11T21:30:00Z")),
                "hunt-engine/bounties/hub-bounty-list.json": json.dumps(HP.to_bounty_list({"items": [{"project": "Sample", "key": "sample"}]}, "2026-12-11T21:30:00Z", {"programmes": []}))}
        for rel, text in good.items(): self.stage(rel, text)
        self.assertEqual(self.chk(run=self.run), (0, "live guard: clean (mode live)"))
        git(self.root, "commit", "-q", "--no-verify", "-m", "Nightly (live): records")
        self.assertEqual(self.chk(push=True, run=self.run)[0], 0)
        # each allow-listed file is refused the moment it leaves its fixed shape
        bad = {"hunt-engine/runs-index/index.json": [dict(index, count=2, runs=[old_row, dict(row, contest="a savings pool")]),
                                                      dict(index, count=1, runs=[dict(old_row, contest="pays out before it lowers the balance")]),
                                                      dict(index, count=2, runs=[old_row, dict(row, rules_version="v4: pays out before lowering")]),
                                                      dict(index, count=2, runs=[old_row, dict(row, sealed="payout order")]),
                                                      dict(index, count=1, runs=[old_row], note=PARAPHRASE), dict(index, updated_at=PARAPHRASE)],
               "hunt-engine/autopilot/scorecard.json": [dict(card, rule=PARAPHRASE), dict(card, not_counted=[{"run_id": RUN_ID, "why": PARAPHRASE}]),
                                                         dict(card, not_counted=[{"run_id": "2026-12-11-sample", "why": why}]), dict(card, lesson=PARAPHRASE)],
               "hunt-engine/autopilot/outcome-ledger.json": [dict(json.loads(T.ledger_text()), note=PARAPHRASE), dict(json.loads(T.ledger_text()), _rule=PARAPHRASE),
                                                              dict(json.loads(T.ledger_text()), paid_usd=2512.5), dict(json.loads(T.ledger_text()), rejection_reasons={PARAPHRASE: 1}),
                                                              dict(json.loads(T.ledger_text()), by_bug_class={"Pays out before lowering the balance": {k: 0 for k in O.OUTCOMES}})],
               "hunt-engine/bounties/selected.json": [{"items": [{"project": "Sample"}]}, dict(HP.to_selected([{}], "2026-12-11T21:30:00Z"), lesson=PARAPHRASE),
                                                       HP.to_selected([{"note": {"lesson": PARAPHRASE}}], "2026-12-11T21:30:00Z"), HP.to_selected([{}], "tonight")],
               "hunt-engine/bounties/hub-bounty-list.json": [dict(HP.to_bounty_list({"items": [{}]}, "2026-12-11T21:30:00Z"), count=7),
                                                              dict(HP.to_bounty_list({"items": [{}]}, "2026-12-11T21:30:00Z"), source=PARAPHRASE)]}
        for rel, versions in bad.items():
            for v in versions:
                self.stage(rel, json.dumps(v)); code, line = self.chk()
                self.assertEqual(code, 2, (rel, v)); self.assertNotIn("allow-list", line); T.no_secrets(self, line)
            self.stage(rel, good[rel]); self.assertEqual(self.chk()[0], 0, rel)

    def test_a_practice_run_record_is_refused_on_a_live_night(self):
        rec = json.loads((HE / "runs-index/records/2026-12-09-c4-2026-04-k2.json").read_text()); rec["notes"] = PARAPHRASE
        self.stage("hunt-engine/runs-index/records/2026-12-11-sample.json", json.dumps(rec))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("record", line)


class FailsClosed(Base):
    def test_no_readable_mode_refuses_a_lesson(self):
        self.stage("hunt-library/lessons.jsonl", PARAPHRASE)
        for text in (None, "{broken", json.dumps({"mode": "learning"}), json.dumps(["live"])):
            if text is None: (self.he / "MODE.json").unlink()
            else: (self.he / "MODE.json").write_text(text)
            self.assertEqual(self.chk()[0], 2, text)
        (self.he / "MODE.json").write_text(json.dumps({"mode": "live"}))   # live without TSK's word is still a live night for the guard
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("allow-list", line)

    def test_rules_file_missing_or_broken_refuses_the_redacted_record(self):
        full = T.live_record(); full["rules_version"] = "v4"; rel = f"hunt-engine/runs-index/records/{RUN_ID}.json"
        self.stage(rel, json.dumps(RR.redact(full))); self.assertEqual(self.chk()[0], 0)
        (self.he / "RULES-CURRENT.json").write_text("{broken"); self.assertEqual(self.chk()[0], 2)
        (self.he / "RULES-CURRENT.json").unlink(); self.assertEqual(self.chk()[0], 2)

    def test_scorecard_and_index_without_a_committed_base(self):
        self.stage("hunt-engine/autopilot/scorecard.json", json.dumps({"rule": PARAPHRASE, "updated_at": "2026-12-11T23:00:00Z", "not_counted": []}))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("scorecard", line)
        self.unstage("hunt-engine/autopilot/scorecard.json")
        self.stage("hunt-engine/runs-index/index.json", json.dumps({"schema": "hunt-runs-index/1", "updated_at": "2026-12-11T23:00:00Z", "count": 1,
                                                                    "runs": [{"run_id": "2026-12-11-sample", "contest": PARAPHRASE}]}))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("runs index", line)
        for text in ("{broken", "[]", ""):
            self.stage("hunt-engine/runs-index/index.json", text); self.assertEqual(self.chk()[0], 2)
            self.stage("hunt-engine/autopilot/outcome-ledger.json", text); self.assertEqual(self.chk()[0], 2)
            self.unstage("hunt-engine/autopilot/outcome-ledger.json")

    def test_content_check_never_passes_an_unlisted_path(self):
        self.assertEqual(G.content_class("hunt-library/lessons.jsonl", PARAPHRASE, True), G.OUTSIDE)
        self.assertIsNone(G.content_class("hunt-library/lessons.jsonl", PARAPHRASE, False))


class PracticeNightUnchanged(Base):
    mode = PRACTICE_MODE

    def test_every_learning_path_may_be_committed_and_pushed(self):
        # 12 Dec 2026: a lesson line, a rule proposal and a queue entry must say where they come from (hard rule 12)
        lesson = json.dumps({"id": "L-sample-1", "origin": "practice", "what_went_wrong": PARAPHRASE}) + "\n"
        gated = {"hunt-library/inbox/lessons/2026-12-11-sample.jsonl": lesson, "hunt-library/lessons.jsonl": lesson,
                 "hunt-engine/rule-proposals/RC-20261211-sample/PROPOSAL.json": json.dumps({"id": "RC-20261211-sample", "origin": "practice", "weakness": PARAPHRASE}),
                 "hunt-engine/rule-proposals/QUEUE.json": json.dumps({"queue": [{"id": "RC-20261211-sample", "origin": "practice"}]})}
        for rel in FREE_TEXT_PATHS: self.stage(rel, gated.get(rel, PARAPHRASE))
        self.assertEqual(self.chk(), (0, "live guard: clean (mode practice)"))
        git(self.root, "commit", "-q", "-m", "Nightly: lessons folded"); self.assertEqual(self.chk(push=True)[0], 0)

    def test_practice_records_ledger_and_summary_are_not_shape_checked(self):
        rec = json.loads((HE / "runs-index/records/2026-12-09-c4-2026-04-k2.json").read_text())
        self.stage("hunt-engine/runs-index/records/2026-12-11-sample.json", json.dumps(rec))
        self.stage("hunt-engine/bounties/reports/daily/2026-12-11.md", "# Nightly hunt, 11 Dec 2026\n\n- Mode: practice.\n- CERTAIN: 0.\n")
        self.stage("hunt-engine/runs-index/index.json", json.dumps({"runs": [{"contest": "2026-04-sample"}]}))
        self.stage("hunt-engine/bounties/selected.json", json.dumps({"items": []}))
        self.assertEqual(self.chk()[0], 0)

    def test_private_learning_is_refused_in_practice_mode_too(self):
        self.stage(f"hunt-engine/autopilot/private-live/lessons/{RUN_ID}.json", "{}\n", force=True)
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("private live record", line)


class ShortNames(unittest.TestCase):
    """a programme or slug under five characters is matched as a whole word, never skipped"""
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root, self.he = T.make_repo(self.tmp.name, PRACTICE_MODE)   # a later practice night: free text may be committed
        run = self.he / "live-runs" / RUN_ID; (run / "hunt").mkdir(parents=True)
        (run / "RUN-MODE.json").write_text(json.dumps({"mode": "live", "run_id": RUN_ID, "started_on": "2026-11-01", "slug": "orb", "programme": "Orb"}))
        (run / "hunt/claims-a.json").write_text(json.dumps({"claims": [{"id": "C-01", "title": "Dust", "proof_test": "t1"}]}))
        (self.he / "bounties/packages/qx7/C-01").mkdir(parents=True)

    def tearDown(self): self.tmp.cleanup()

    def staged(self, text):
        # free text is staged in the progress file: a line of lessons.jsonl must now be a lesson with an origin (hard rule 12)
        p = self.root / "hunt-engine/PROGRESS.md"; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
        git(self.root, "add", "hunt-engine/PROGRESS.md")
        return G.check(he=self.he, today=TODAY)

    def test_whole_word_any_case(self):
        for text in ("a lesson from Orb\n", "ORB pays out early\n", "see the orb.\n", "(orb)\n", "orb\n", "the orb-vault\n", "test_orb_drain\n",
                     '{"contest": "orb"}\n', "second line\nthird line mentions Orb here\n", "the Qx7 package\n"):
            code, line = self.staged(text)
            self.assertEqual(code, 2, text); self.assertIn("term of a live run", line); self.assertNotIn("orb", line.lower())

    def test_not_inside_another_word(self):
        for text in ("absorbing the loss\n", "an orbit of calls\n", "ORBITAL\n", "forbid it\n", "orb2 and 7orb\n", "qx70\n"):
            self.assertEqual(self.staged(text)[0], 0, text)

    def test_short_claim_titles_and_test_names_are_still_skipped(self):
        self.assertEqual(self.staged("Dust is left in the pool; t1 is a counter\n")[0], 0)
        ts = G.terms(self.he, []); self.assertEqual(ts.short, {"orb", "qx7"}); self.assertEqual(set(ts), set())

    def test_commit_message_and_live_mode(self):
        self.assertEqual(G.check_msg("Nightly: notes on Orb", he=self.he, today=TODAY)[0], 2)
        self.assertEqual(G.check_msg("Nightly: absorb the fold", he=self.he, today=TODAY)[0], 0)
        (self.he / "MODE.json").write_text(json.dumps(LIVE_MODE))
        p = self.root / "hunt-engine/autopilot/outcome-ledger.json"; p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(T.ledger_text("orb")); git(self.root, "add", "hunt-engine/autopilot/outcome-ledger.json")
        code, line = G.check(he=self.he, today=TODAY); self.assertEqual(code, 2); self.assertIn("term of a live run", line)
        p.write_text(T.ledger_text("absorb")); git(self.root, "add", "hunt-engine/autopilot/outcome-ledger.json")
        self.assertEqual(G.check(he=self.he, today=TODAY)[0], 0)

    def test_a_name_of_only_punctuation_is_not_a_term(self):
        self.assertFalse(G.has_term("a - b", G.Terms((), ())))
        rm = self.he / "live-runs" / RUN_ID / "RUN-MODE.json"
        rm.write_text(json.dumps({"mode": "live", "run_id": RUN_ID, "started_on": "2026-11-01", "slug": "--", "programme": " "}))
        self.assertEqual(G.terms(self.he, []).short, {"qx7"})


class DailyHeldLine(unittest.TestCase):
    def test_counts_only(self):
        text = G.daily_text("2026-12-11", [("learn", "done")], (0, 0, 0), None, None, None, (3, 1))
        self.assertIn("- Held privately (hub only): 3 lessons, 1 rule proposals.\n", text); self.assertTrue(G.daily_ok(text))
        self.assertTrue(G.daily_ok(G.daily_text("2026-12-11", [("learn", "done")])))
        self.assertFalse(G.daily_ok(text.replace("3 lessons", "3 lessons about payout order")))
        self.assertFalse(G.daily_ok(text + "- Held privately (hub only): 3 lessons, 1 rule proposals.\n"))
        with self.assertRaises(ValueError): G.daily_text("2026-12-11", [("learn", "done")], held=("three", 1))


# ---------- the private store and its way to the hub ----------
LESSON = "SAMPLE lesson: the pool pays out before it lowers the balance.\nCheck the order on every payout path."
PROPOSAL = "SAMPLE rule proposal: the first-pass prompt should ask for the order of payout and bookkeeping."


class PrivateStore(unittest.TestCase):
    def setUp(self): self.tmp = tempfile.TemporaryDirectory(); self.d = Path(self.tmp.name); self.store = self.d / "lessons"
    def tearDown(self): self.tmp.cleanup()

    def test_home_is_git_ignored_and_always_refused(self):
        self.assertEqual(LL.STORE, C.AP / "private-live" / "lessons")
        self.assertEqual(git(ROOT, "check-ignore", "-q", f"hunt-engine/autopilot/private-live/lessons/{RUN_ID}.json").returncode, 0)
        self.assertTrue(any(rx.search(f"hunt-engine/autopilot/private-live/lessons/{RUN_ID}.json") for _, rx in G.ALWAYS))
        self.assertEqual(git(ROOT, "ls-files", "hunt-engine/autopilot/private-live").stdout.strip(), "")

    def test_add_count_and_refusals(self):
        code, line = LL.add(RUN_ID, "lesson", LESSON, store=self.store, now="2026-12-11T23:00:00Z")
        self.assertEqual(code, 0); self.assertNotIn("SAMPLE", line); self.assertNotIn("pool", line)
        self.assertEqual(LL.add(RUN_ID, "rule-proposal", PROPOSAL, "sample-reed.c-02", self.store, "2026-12-12T23:00:00Z")[0], 0)
        self.assertEqual(LL.add(RUN_ID, "lesson", LESSON, store=self.store)[0], 0)                      # the same item twice is kept once
        self.assertEqual(LL.count(RUN_ID, store=self.store), (1, 1)); self.assertEqual(LL.count(store=self.store), (1, 1))
        self.assertEqual(LL.count(since="2026-12-12", store=self.store), (0, 1))
        self.assertEqual(json.loads((self.store / f"{RUN_ID}.json").read_text())["schema"], LL.SCHEMA)
        for args in (("2026-12-11-sample-run", "lesson", LESSON), (RUN_ID, "note", LESSON), (RUN_ID, "lesson", "  "), (RUN_ID, "lesson", "x" * (LL.MAX_ITEM + 1)),
                     (RUN_ID, "lesson", LESSON, "Bad Key")):
            self.assertEqual(LL.add(*args, store=self.store)[0], 2, args[:2])
        self.assertEqual(LL.count(store=self.d / "nowhere"), (0, 0))

    def test_block_round_trip_and_room(self):
        LL.add(RUN_ID, "lesson", LESSON, store=self.store); LL.add(RUN_ID, "rule-proposal", PROPOSAL, store=self.store)
        its = LL.items(RUN_ID, self.store); b = LL.block(RUN_ID, its)
        self.assertTrue(b.startswith(LL.HEAD + f"\nrun_id: {RUN_ID}\nitems: 2\n")); self.assertTrue(b.endswith(LL.TAIL))
        got = LL.parse("    [PASS] proof\n\n" + b + "\ntrailing\n")
        self.assertEqual([(i["kind"], i["text"]) for i in got[RUN_ID]], [("lesson", LESSON), ("rule-proposal", PROPOSAL)])
        small = LL.block(RUN_ID, its, room=len(b) - 10)
        self.assertIn("items: 1\nleft_out: 1", small); self.assertEqual([i["kind"] for i in LL.parse(small)[RUN_ID]], ["rule-proposal"])
        self.assertIsNone(LL.block(RUN_ID, its, room=50)); self.assertIsNone(LL.block(RUN_ID, [])); self.assertIsNone(LL.block("2026-12-11-sample", its))
        self.assertEqual(LL.parse(LL.HEAD + f"\nrun_id: {RUN_ID}\nitems: 1\n{{broken\n" + LL.TAIL), {RUN_ID: []})
        self.assertEqual(LL.strip("proof\n\n" + b + "\n"), "proof")


class ToTheHub(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.d = Path(self.tmp.name); self.store = self.d / "lessons"
        self.old = (S.LP.check, S.SEALS, O.hubhttp.call); S.LP.check = lambda pkg: []; S.SEALS = self.d / "_seals"
        C.write_json(S.SEALS / RUN_ID / "SEAL-PRIVATE.json", {"run_id": RUN_ID, "sealed_at_utc": "2026-12-11T22:41:07Z", "canon": LS.CANON,
                                                            "fingerprint_hmac_sha256": "cd" * 32, "secret_hex": "ab" * 32, "public_record": "x", "files": []})
        self.pkg = self.d / "packages" / T.SLUG / "C-07"; self.pkg.mkdir(parents=True)
        C.write_json(self.pkg / "SEND.json", {"mode": "live", "sent": False}); C.write_json(self.pkg / "claim.json", {"id": "C-07", "title": T.TITLE})
        (self.pkg / "REPORT.md").write_text("report\n"); (self.pkg / "PROOF.md").write_text("    [PASS] proof line\n")

    def tearDown(self): S.LP.check, S.SEALS, O.hubhttp.call = self.old; self.tmp.cleanup()

    def build(self, run=RUN_ID): return S.build(self.pkg, {"run": run, "learning_dir": self.store}, mode_code=10, selected={"items": []})

    def test_learning_travels_in_the_proof_text_after_the_seal(self):
        body, why = self.build(); self.assertIsNone(why); self.assertNotIn(LL.HEAD, body["proof_text"])   # nothing learned yet: as before
        LL.add(RUN_ID, "lesson", LESSON, store=self.store); LL.add(RUN_ID, "rule-proposal", PROPOSAL, store=self.store)
        body, why = self.build(); self.assertIsNone(why); proof = body["proof_text"]
        self.assertLess(proof.index(S.SEAL_HEAD), proof.index(LL.HEAD)); self.assertTrue(proof.endswith(LL.TAIL + "\n"))
        self.assertEqual([i["text"] for i in LL.parse(proof)[RUN_ID]], [LESSON, PROPOSAL])
        self.assertEqual(set(body), {"mode", "package_key", "programme", "platform", "bounty_program_id", "run_key", "title", "summary",
                                     "bug_class", "amount_at_risk_usd", "report_text", "proof_text"})        # the hub API is unchanged
        self.assertNotIn("SAMPLE", json.dumps(S.shown(body)))                                               # --dry never shows it
        for k, v in body.items():
            if k not in ("proof_text", "report_text"): self.assertNotIn("SAMPLE", json.dumps(v))
        self.assertNotIn(LL.HEAD, self.build(run="2026-12-11-other")[0]["proof_text"])                      # not a sealed live run: no block
        (self.pkg / "PROOF.md").write_text("p" * (S.MAX_TEXT - 700) + "\n")                                 # no room: the package still goes
        body, why = self.build(); self.assertIsNone(why); self.assertLessEqual(len(body["proof_text"]), S.MAX_TEXT)

    def test_ack_sends_the_learning_again_with_the_lesson(self):
        LL.add(RUN_ID, "lesson", LESSON, store=self.store)
        proof = self.build()[0]["proof_text"]
        priv = self.d / "private-outcomes"; key = "sample-reed.c-02"
        outcome = {"package_key": key, "outcome": "rejected", "platform": "SampleBounty", "bug_class": "ordering", "title": "t", "summary": "s",
                   "reason": "known issue", "paid_usd": None, "report_text": "report", "proof_text": proof}
        O.write_records([outcome], priv)
        rec = json.loads((priv / f"{key}.json").read_text()); rec["lesson"] = "SAMPLE night lesson: read the known issues first."; C.write_json(priv / f"{key}.json", rec)
        shutil.rmtree(self.store)                                              # a new container: the private folder is gone
        LL.add(RUN_ID, "rule-proposal", PROPOSAL, key, store=self.store)         # written tonight, from this outcome
        sent = []
        def call(method, path, body=None): sent.append((method, path, body)); return True, {"acknowledged": [key], "already": []}
        O.hubhttp.call = call
        self.assertEqual(O.ack(priv, self.store), (1, 0, None))
        (method, path, body), = sent
        self.assertEqual((method, path), ("POST", "/v1/council/participant/outcomes/ack"))
        self.assertEqual(set(body), {"items"}); self.assertEqual(set(body["items"][0]), {"package_key", "lesson_text"})   # the hub API is unchanged
        text = body["items"][0]["lesson_text"]
        self.assertTrue(text.startswith("SAMPLE night lesson: read the known issues first.\n\n" + HLS.terms_block(None, "t") + "\n\n" + LL.HEAD)); self.assertLessEqual(len(text), O.MAX_LESSON)
        self.assertEqual([(i["kind"], i["text"]) for i in LL.parse(text)[RUN_ID]], [("lesson", LESSON), ("rule-proposal", PROPOSAL)])
        self.assertNotIn("secret_hex", text)                                   # the seal block is not part of the lesson
        # the next night: hub_lessons.py brings the lesson back and `restore` rebuilds the private file
        shutil.rmtree(self.store); C.write_json(priv / "lessons.json", {"items": [{"package_key": key, "lesson_text": text}]})
        self.assertEqual(LL.restore(priv / "lessons.json", self.store), (1, 2)); self.assertEqual(LL.count(RUN_ID, store=self.store), (1, 1))

    def test_ack_without_learning_is_unchanged_and_a_long_lesson_comes_first(self):
        priv = self.d / "private-outcomes"
        base = {"outcome": "rejected", "platform": "p", "bug_class": "b", "title": "t", "summary": "s", "reason": "r", "paid_usd": None, "report_text": "r"}
        LL.add(RUN_ID, "lesson", LESSON, store=self.store)
        block = LL.block(RUN_ID, LL.items(RUN_ID, self.store))
        O.write_records([dict(base, package_key="sample-a.c-01", proof_text="plain proof"), dict(base, package_key="sample-b.c-01", proof_text="proof\n\n" + block)], priv)
        for k, lesson in (("sample-a.c-01", "SAMPLE plain"), ("sample-b.c-01", "L" * (O.MAX_LESSON - 20))):
            r = json.loads((priv / f"{k}.json").read_text()); r["lesson"] = lesson; C.write_json(priv / f"{k}.json", r)
        sent = []
        O.hubhttp.call = lambda m, p, b=None: (sent.append(b), (True, {"acknowledged": [i["package_key"] for i in b["items"]]}))[1]
        self.assertEqual(O.ack(priv, self.d / "nowhere")[:2], (2, 0))
        got = {i["package_key"]: i["lesson_text"] for i in sent[0]["items"]}
        self.assertEqual(got["sample-a.c-01"], "SAMPLE plain\n\n" + HLS.terms_block(None, "t"));   # 12 Dec: the title, for the guard's term list self.assertEqual(got["sample-b.c-01"], "L" * (O.MAX_LESSON - 20))


class LedgerMoney(unittest.TestCase):
    """the committed ledger cannot tie a payment's amount to the night it was recorded"""
    def setUp(self): self.tmp = tempfile.TemporaryDirectory(); self.priv = Path(self.tmp.name) / "p"; self.led = Path(self.tmp.name) / "ledger.json"
    def tearDown(self): self.tmp.cleanup()

    def night(self, paid, today):
        rows = [{"package_key": f"sample-{i}.c-01", "outcome": "paid", "bug_class": "rounding", "paid_usd": v, "lesson_text": "x"} for i, v in enumerate(paid)]
        C.write_json(self.priv / "lessons.json", {"items": rows})
        self.assertTrue(O.write_ledger(self.priv, self.led, today)); return json.loads(self.led.read_text())

    def test_rounded_down_and_moved_once_a_month(self):
        self.assertEqual(O.ledger([{"package_key": "a.b-1", "outcome": "paid", "paid_usd": 12499.99}], "2026-12-11")["paid_usd"], 12000)
        a = self.night([2500], "2026-12-11"); self.assertEqual((a["paid_usd"], a["paid_usd_as_of_month"], a["by_outcome"]["paid"]), (2000, "2026-12", 1))
        b = self.night([2500, 48000], "2026-12-20")       # a payment recorded later the same month: the count moves, the money does not
        self.assertEqual((b["paid_usd"], b["by_outcome"]["paid"], b["updated_on"]), (2000, 2, "2026-12-20"))
        c = self.night([2500, 48000], "2027-01-02"); self.assertEqual((c["paid_usd"], c["paid_usd_as_of_month"]), (50000, "2027-01"))
        for led in (a, b, c):
            self.assertTrue(G.ledger_ok(json.dumps(led))); self.assertNotIn("48000", json.dumps(led)); self.assertNotIn("2500", json.dumps(led))

    def test_the_committed_ledger_is_in_the_guarded_shape(self):
        self.assertTrue(G.ledger_ok((C.AP / "outcome-ledger.json").read_text()))


class GuardMatchesTheToolsThatWrite(unittest.TestCase):
    """the shapes the guard demands are the ones run_record.py really writes for a live run"""
    def test_index_and_scorecard_after_a_live_record(self):
        tmp = tempfile.TemporaryDirectory(); d = Path(tmp.name); old = (C.RUNS_INDEX, C.AP)
        try:
            C.RUNS_INDEX, C.AP = d / "runs-index", d / "autopilot"
            shutil.copytree(HE / "runs-index/records", C.RUNS_INDEX / "records")
            RR.index(); index0 = (C.RUNS_INDEX / "index.json").read_text(); card0 = (C.AP / "scorecard.json").read_text()
            full = T.live_record(); full["rules_version"] = C.rules()["rules_version"]; p = d / "record.json"; p.write_text(json.dumps(full))
            self.assertEqual(RR.add(p, records=C.RUNS_INDEX / "records", private=d / "private"), [])
            index1 = (C.RUNS_INDEX / "index.json").read_text(); card1 = (C.AP / "scorecard.json").read_text()
            self.assertIn(RUN_ID, index1); T.no_secrets(self, index1); T.no_secrets(self, card1)
            self.assertTrue(G.index_ok(index1, index0, HE)); self.assertTrue(G.scorecard_ok(card1, card0))
            self.assertTrue(G.record_ok((C.RUNS_INDEX / "records" / f"{RUN_ID}.json").read_text(), HE))
            self.assertFalse(G.index_ok(index1, "", HE)); self.assertFalse(G.scorecard_ok(card1, ""))
        finally:
            C.RUNS_INDEX, C.AP = old; tmp.cleanup()


if __name__ == "__main__":
    unittest.main()
