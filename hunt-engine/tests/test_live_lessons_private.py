"""What a real-bounty run teaches stays in the hub, on every night (AUTOPILOT.md hard rule 12; built 12 Dec 2026).
The origin of every lesson and proposal, the writers that refuse a live one in both modes, an outcome that comes back
on a practice night, the reviewers' private feed, the term file for a fresh container and the 12-word copy check.
All data is synthetic; no hub, no network.
  python3 -m unittest discover -s hunt-engine/tests"""
import contextlib, hashlib, io, json, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
ROOT = HE.parent
sys.path.insert(0, str(HE / "tools")); sys.path.insert(0, str(HE / "tests")); sys.path.insert(0, str(ROOT / "hunt-library/scripts"))
import apcommon as C
import provenance as PV
import live_guard as G
import live_learning as LL
import hub_lessons as HLS
import hub_outcomes as O
import hub_pull as HP
import rule_candidate as RCAND
import miss_breakdown as MB
import run_record as RR
import library_fold as LF
import hack_notes as HN
import test_live_seal as T
from test_hub_outcomes import FakeHub, patched

TODAY, LIVE_MODE, PRACTICE_MODE, git = T.TODAY, T.LIVE_MODE, T.PRACTICE_MODE, T.git
RUN_ID = "live-20261205-9f8e7d6c"
KEY = "saffronquay-vaults.c-04"                    # <bounty slug>.<claim id>
PROGRAMME = "Saffronquay Vaults"
TITLE = "Plumwick rebate is credited twice on a partial close"
# the private lesson of that package: more than 12 words, none of them a name
LESSON = ("When a position is closed in two parts the rebate counter is read before the first part settles and "
          "again after it so the second part is paid on the stale figure and the pool is short by one rebate.")
SECOND = "A fee snapshot taken before settlement must be taken again after every partial settlement of the same position."
PARAPHRASE = "Check that anything read before a partial settlement is read again afterwards."      # other words, no name
PUBLIC = {"id": "L-2026-04-k2-H-17", "origin": "practice", "kind": "lost-to-drop", "contest": "2026-04-k2", "platform": "Code4rena",
          "contest_end": "2026-05-27", "finding_id": "H-17", "severity": "High", "title": "No working liquidation path",
          "what_went_wrong": "seen and dropped as did-not-replay", "fact_lacked": "a revert can be the bug",
          "check": "did-not-replay needs observed", "source": "hunt-engine/practice/grades/rust-05-k2.json", "run_id": "2026-12-09-c4-2026-04-k2"}
OUTCOME = {"package_key": KEY, "programme": PROGRAMME, "platform": "SampleBounty", "bug_class": "accounting", "title": TITLE,
           "summary": "s", "outcome": "rejected", "reason": "known issue", "paid_usd": None, "report_text": "report", "proof_text": "proof"}


def quiet(fn, *a, **k):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf): r = fn(*a, **k)
    return r, buf.getvalue()


def hub_item(text=LESSON, key=KEY):
    return {"package_key": key, "platform": "SampleBounty", "bug_class": "accounting", "outcome": "rejected", "reason": "known issue",
            "paid_usd": None, "amount_at_risk_usd": 1000, "outcome_on": "2026-12-06", "lesson_text": text}


class Tree(unittest.TestCase):
    """a synthetic checkout: hunt-engine/ (mode file, private folders) beside hunt-library/"""
    mode = PRACTICE_MODE

    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root, self.he = T.make_repo(self.tmp.name, self.mode)
        self.priv, self.store = self.he / "autopilot/private-outcomes", self.he / "autopilot/private-live/lessons"
        lib = self.lib = self.root / "hunt-library"
        for sub in ("holdout", "findings-v2", "inbox/lessons", "hacks", "auto", "proposals"): (lib / sub).mkdir(parents=True)
        shutil.copy(ROOT / "hunt-library/holdout/HOLDOUT.json", lib / "holdout/HOLDOUT.json")
        (lib / "findings-v2/patterns.json").write_text(json.dumps({"patterns": {"K01": {"name": "admin setter mid period", "bug_class": "config"}}}))
        (lib / "inbox/x-hacks.jsonl").write_text("")
        (self.he / "practice/grades").mkdir(parents=True); (self.he / "practice/grades/rust-05-k2.json").write_text("{}\n")
        (self.he / "runs-index/records").mkdir(parents=True)
        (self.he / "runs-index/records/k2.json").write_text(json.dumps({"target": {"contest": "2026-04-k2"}, "grade_state": "graded"}))

    def tearDown(self): self.tmp.cleanup()

    def fresh_terms(self, items=()):
        HLS.write_terms(list(items), self.priv, TODAY + "T21:30:00Z")

    def hold(self, text=LESSON, kind="lesson"):
        return LL.add(RUN_ID, kind, text, KEY, store=self.store)

    def fold(self): return quiet(LF.main, ["--lib", str(self.lib), "--today", "2026-12-12", "--no-hacks"])

    def batch(self, *entries, name="2026-12-12-sample.jsonl"):
        p = self.lib / "inbox/lessons" / name; p.write_text("".join(json.dumps(e) + "\n" for e in entries)); return p

    def library(self):
        p = self.lib / "lessons.jsonl"; return p.read_bytes() if p.exists() else b""

    def tracked_text(self):
        """everything under the two public folders that is not git-ignored private data"""
        out = []
        for base in (self.lib, self.he):
            for f in base.rglob("*"):
                if f.is_file() and "/autopilot/private-" not in f.as_posix(): out.append(f.read_text(errors="replace"))
        return "\n".join(out)

    def chk(self, **k): return G.check(he=self.he, today=TODAY, **k)

    def stage(self, rel, text):
        p = self.root / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text); git(self.root, "add", rel)


# ---------- a. origin: set by the tool, refused by every gated writer, in both modes ----------
class OriginIsSetByTheTool(Tree):
    def test_what_the_live_tools_write_is_live_whatever_the_caller_says(self):
        with patched(FakeHub(lessons=[dict(hub_item(), origin="practice")])):      # the hub (or anyone) cannot relabel it
            ok, items = HLS.pull(self.priv, self.store)
        self.assertTrue(ok); self.assertEqual([i["origin"] for i in items], ["live"])
        js = json.loads((self.priv / "lessons.json").read_text()); self.assertEqual((js["origin"], js["items"][0]["origin"]), ("live", "live"))
        O.write_records([dict(OUTCOME, origin="practice")], self.priv)
        self.assertEqual(json.loads((self.priv / f"{KEY}.json").read_text())["origin"], "live")
        self.hold()
        d = json.loads((self.store / f"{RUN_ID}.json").read_text()); self.assertEqual((d["origin"], d["items"][0]["origin"]), ("live", "live"))
        self.assertTrue(all(i["origin"] == "live" for i in LL.items(RUN_ID, self.store)))
        block = LL.block(RUN_ID, LL.items(RUN_ID, self.store))
        self.assertTrue(all(i["origin"] == "live" for i in LL.parse(block)[RUN_ID]))        # back from the hub: live again
        self.assertEqual(HP.to_note({"primary_url": "https://example.invalid/x"})["origin"], "hack-note")

    def test_origin_problem(self):
        for o in PV.PUBLIC: self.assertIsNone(PV.origin_problem({"origin": o, "text": "x"}))
        self.assertIn("live", PV.origin_problem({"origin": "live"}))
        self.assertIn("no origin", PV.origin_problem({"text": "x"}))                          # fail closed
        self.assertIsNotNone(PV.origin_problem({"origin": "Practice"})); self.assertIsNotNone(PV.origin_problem("a string"))
        self.assertIn("live run", PV.origin_problem({"origin": "practice", "run_id": RUN_ID}))
        self.assertIn("live run", PV.origin_problem({"origin": "practice", "note": {"deep": [f"from {RUN_ID.upper()}"]}}))
        self.assertIn("private folder", PV.origin_problem({"origin": "practice", "source": "hunt-engine/autopilot/private-outcomes/x.json"}))
        self.assertIsNone(PV.origin_problem({"id": "RC-20261209-no-hints"}, grandfathered=True))
        self.assertIsNotNone(PV.origin_problem({"id": "RC-20261209-no-hints", "origin": "live"}, grandfathered=True))


class GatedWriters(Tree):
    """each writer of committed lesson or proposal text refuses a live item; run under MODE practice and MODE live"""
    def both_modes(self, fn):
        for mode in (PRACTICE_MODE, LIVE_MODE):
            (self.he / "MODE.json").write_text(json.dumps(mode))
            with self.subTest(mode=mode["mode"]): fn()

    def test_library_fold_lessons(self):
        self.hold(); self.fresh_terms()
        cases = {"says live": dict(PUBLIC, origin="live"), "no origin": {k: v for k, v in PUBLIC.items() if k != "origin"},
                 "a live item as held": dict(LL.items(RUN_ID, self.store)[0]),
                 "names the live run": dict(PUBLIC, run_id=RUN_ID), "private source": dict(PUBLIC, source="hunt-engine/autopilot/private-live/lessons/x.json"),
                 "copied text, public label": dict(PUBLIC, what_went_wrong=LESSON)}
        def run():
            for name, entry in cases.items():
                p = self.batch(dict(PUBLIC, id="L-ok", finding_id="M-99", title="fine"), entry)       # one bad line refuses the batch
                before = self.library()
                (code, out) = self.fold()
                self.assertEqual(code, 1, name); self.assertEqual(self.library(), before, name)
                self.assertFalse(p.exists(), name)                                                     # gone from the tracked tree
                self.assertEqual(list((self.lib / "inbox/lessons").rglob("*.jsonl")), [], name)        # not in folded/ or rejected/ either
                self.assertTrue(list((self.he / "autopilot/private-live/quarantine").glob("*.jsonl")), name)
                log = (self.lib / "auto/fold-log.jsonl").read_text().splitlines()[-1]
                self.assertIn("REFUSED: origin rule", log); self.assertNotIn("2026-12-12-sample", log)
                for secret in (LESSON[:40], RUN_ID, "L-ok"): self.assertNotIn(secret, log + out, name)
            self.assertNotIn(LESSON[:40], self.tracked_text())
        self.both_modes(run)

    def test_a_public_lesson_still_folds_and_keeps_its_origin(self):
        self.hold(); self.fresh_terms(); self.batch(PUBLIC)
        code, out = self.fold(); self.assertEqual(code, 0, out)
        row = json.loads(self.library().decode().splitlines()[0]); self.assertEqual(row["origin"], "practice")
        self.batch({"not": "json lines"}, name="x.jsonl"); (self.lib / "inbox/lessons/x.jsonl").write_text("plain words, no JSON\n")
        code, _ = self.fold(); self.assertEqual(code, 1)                                               # unreadable: no origin, so out it goes
        self.assertFalse((self.lib / "inbox/lessons/rejected/x.jsonl").exists())

    def test_library_fold_and_hack_notes_refuse_a_live_hack_note(self):
        self.hold(); self.fresh_terms()
        good = {"links": ["https://example.invalid/hack"], "date": "2026-11-20", "protocol": "Samplefi", "what_went_wrong": "an admin setter mid period", "origin": "hack-note"}
        bad = [dict(good, links=["https://example.invalid/a"], protocol="A", origin="live"),
               dict(good, links=["https://example.invalid/b"], protocol="B", origin="practice"),
               dict(good, links=["https://example.invalid/c"], protocol="C", what_went_wrong=LESSON),
               dict(good, links=["https://example.invalid/d"], protocol="D", vulnerable_ref=f"see {RUN_ID}")]
        def run():
            (self.lib / "inbox/x-hacks.jsonl").write_text("".join(json.dumps(n) + "\n" for n in [good] + bad))
            for p in ("hacks/notes.jsonl", "hacks/rejected.jsonl"): (self.lib / p).unlink(missing_ok=True)
            code, out = quiet(LF.main, ["--lib", str(self.lib), "--today", "2026-12-12"])
            notes = (self.lib / "hacks/notes.jsonl").read_text()
            self.assertEqual(len(notes.splitlines()), 1); self.assertIn("Samplefi", notes); self.assertNotIn(LESSON[:40], notes)
            rej = (self.lib / "hacks/rejected.jsonl").read_text()
            self.assertEqual(len(rej.splitlines()), 4); self.assertIn("origin rule", rej); self.assertNotIn(LESSON[:40], rej + out)
            # the folding tool on its own (hack_notes.py fold) refuses the same notes
            old = (HN.INBOX, HN.NOTES, HN.LIB)
            HN.INBOX, HN.NOTES, HN.LIB = self.lib / "inbox/x-hacks.jsonl", self.lib / "hacks/direct.jsonl", self.lib
            try: _, out = quiet(HN.fold)
            finally: HN.INBOX, HN.NOTES, HN.LIB = old
            self.assertEqual(json.loads(out.strip().splitlines()[-1])["refused"], 4)
            self.assertEqual(len((self.lib / "hacks/direct.jsonl").read_text().splitlines()), 1); (self.lib / "hacks/direct.jsonl").unlink()
            for f in self.lib.glob("proposals/*"): self.assertNotIn(LESSON[:40], f.read_text())
        self.both_modes(run)

    def proposal(self, **kw):
        d = self.he / "rule-proposals" / "RC-20261212-sample"; d.mkdir(parents=True, exist_ok=True)
        p = {"id": "RC-20261212-sample", "origin": "practice", "weakness": "judges drop real bugs", "from_run": "2026-12-09-c4-2026-04-k2",
             "tuned_on": ["2026-04-k2"], "replaces": {}, "condition": "as step 9"}
        p.update(kw); p = {k: v for k, v in p.items() if v is not None}
        (d / "PROPOSAL.json").write_text(json.dumps(p)); (d / "prompt-v5.md").write_text(kw.get("_file", "A new judge prompt.\n"))
        return d / "PROPOSAL.json"

    def test_rule_candidate_register_and_queue(self):
        self.hold(); self.hold(SECOND, "rule-proposal"); self.fresh_terms()
        qf = self.he / "rule-proposals/QUEUE.json"
        cases = {"says live": dict(origin="live"), "no origin": dict(origin=None), "from a live run": dict(from_run=RUN_ID),
                 "copied proposal text": dict(weakness=SECOND), "copied text in its prompt file": dict(_file=f"# v5\n{LESSON}\n")}
        def run():
            for name, kw in cases.items():
                path = self.proposal(**kw); p = json.loads(path.read_text())
                self.assertIsNotNone(RCAND.proposal_problem(p, path, self.he), name)                    # what `register` asks first
                code, line = RCAND.queue(path, qf, self.he, TODAY)
                self.assertEqual(code, 2, name); self.assertIn("REFUSED: origin rule", line); self.assertFalse(qf.exists(), name)
                self.assertNotIn(LESSON[:40], line); self.assertNotIn(SECOND[:40], line)
            for i in LL.items(RUN_ID, self.store):                                                      # the held items themselves
                self.assertIsNotNone(RCAND.proposal_problem(i, self.proposal(), self.he))
        self.both_modes(run)
        path = self.proposal()
        self.assertEqual(RCAND.queue(path, qf, self.he, TODAY)[0], 0)
        self.assertEqual(json.loads(qf.read_text())["queue"][0]["origin"], "practice")
        self.assertEqual(RCAND.queue(path, qf, self.he, TODAY)[0], 1)                                  # already queued

    def test_register_refuses_before_it_touches_the_rules_file(self):
        path = self.proposal(origin="live", replaces={})
        rules = self.he / "RULES-CURRENT.json"; before = rules.read_bytes()
        r = subprocess.run([sys.executable, "-c",
                            "import sys, json; sys.path.insert(0, sys.argv[1]); import apcommon as C, rule_candidate as R, pathlib;"
                            "C.RULES_FILE = pathlib.Path(sys.argv[2]); C.HE = pathlib.Path(sys.argv[2]).parent;"
                            "d = json.loads(C.RULES_FILE.read_text()); d.update(current={}, candidate=None); C.RULES_FILE.write_text(json.dumps(d));"
                            "sys.exit(R.main(['register', sys.argv[3]]))", str(HE / "tools"), str(rules), str(path)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 1)                               # `replaces` is empty: the older refusal still comes first
        p = json.loads(path.read_text()); p["replaces"] = {"x": {"path": "hunt-engine/README.md"}}; path.write_text(json.dumps(p))
        r = subprocess.run([sys.executable, "-c",
                            "import sys, json; sys.path.insert(0, sys.argv[1]); import apcommon as C, rule_candidate as R, pathlib;"
                            "C.RULES_FILE = pathlib.Path(sys.argv[2]); C.HE = pathlib.Path(sys.argv[2]).parent; C.ROOT = C.HE.parent;"
                            "d = json.loads(C.RULES_FILE.read_text()); d.update(current={'x': {}}, candidate=None); C.RULES_FILE.write_text(json.dumps(d));"
                            "sys.exit(R.main(['register', sys.argv[3]]))", str(HE / "tools"), str(rules), str(path)], capture_output=True, text=True)
        self.assertEqual(r.returncode, 2, r.stdout + r.stderr); self.assertIn("REFUSED: origin rule", r.stdout)
        self.assertIsNone(json.loads(rules.read_text())["candidate"]); self.assertNotEqual(before, b"")

    def test_miss_breakdown_and_run_record(self):
        self.hold(); self.fresh_terms()
        rec = json.loads((HE / "runs-index/records/2026-12-09-c4-2026-04-k2.json").read_text())
        rows = [{"judged_id": "H-01", "severity": "High", "payout_usd": 10, "lost_at": "stone_unturned", "why": "nobody read the function"}]
        def run():
            self.assertIsNone(MB.origin_refusal(rec, rows, self.he))
            self.assertIsNotNone(MB.origin_refusal(dict(rec, mode="live", kind="live", run_id=RUN_ID), rows, self.he))
            self.assertIsNotNone(MB.origin_refusal(RR.redact(dict(rec, run_id=RUN_ID)), rows, self.he))
            for bad in (dict(rows[0], origin="live"), dict(rows[0], why=LESSON), dict(rows[0], why=f"as in {RUN_ID}")):
                self.assertIsNotNone(MB.origin_refusal(rec, [bad], self.he))
            recs = self.he / "runs-index/records"
            for name, r in (("lessons", dict(rec, lessons=[LESSON])), ("notes", dict(rec, notes="x " + LESSON)), ("run id", dict(rec, sources=[RUN_ID])),
                            ("origin", dict(rec, origin="live"))):
                p = Path(self.tmp.name) / "rec.json"; p.write_text(json.dumps(r))
                probs = RR.add(p, recs, self.he / "autopilot/private-live/records", self.he)
                self.assertTrue(probs and "origin rule" in probs[0], name); self.assertNotIn(LESSON[:40], " ".join(probs))
                self.assertFalse((recs / f"{rec['run_id']}.json").exists(), name)
            p = Path(self.tmp.name) / "rec.json"; p.write_text(json.dumps(rec))
            self.assertEqual(RR.add(p, recs, self.he / "autopilot/private-live/records", self.he), [])
            (recs / f"{rec['run_id']}.json").unlink()
        self.both_modes(run)

    def test_miss_breakdown_add_refuses_on_the_command_line(self):
        rec = Path(self.tmp.name) / "r.json"; rec.write_text(json.dumps({"run_id": RUN_ID, "mode": "live", "kind": "live", "judged_hm": 0}))
        rows = Path(self.tmp.name) / "m.json"; rows.write_text("[]")
        code, out = quiet(MB.main, ["add", str(rec), str(rows)])
        self.assertEqual(code, 2); self.assertIn("REFUSED: origin rule", out); self.assertNotIn("miss_breakdown", rec.read_text())


# ---------- an outcome that comes back on a PRACTICE night ----------
class OutcomeOnAPracticeNight(Tree):
    def setUp(self):
        super().setUp()
        self.fresh_terms()                                       # step 0 ran; this package was still open, so the hub named nothing
        O.write_records([OUTCOME], self.priv)                    # step 1b: the outcome arrives; nothing of the live run is on this machine
        p = self.priv / f"{KEY}.json"; r = json.loads(p.read_text()); r["lesson"] = LESSON; C.write_json(p, r)
        self.record = r

    def test_it_cannot_reach_the_library(self):
        tries = {"the record's lesson, labelled practice": dict(PUBLIC, what_went_wrong=self.record["lesson"]),
                 "other words, naming the programme": dict(PUBLIC, what_went_wrong=f"{PARAPHRASE} Seen on {PROGRAMME}."),
                 "other words, naming the claim": dict(PUBLIC, fact_lacked=TITLE.lower()),
                 "other words, naming the package": dict(PUBLIC, check=f"see {KEY}"),
                 "the record itself": dict(self.record), "the outcome itself": dict(OUTCOME, origin="practice", id="L-x")}
        for name, entry in tries.items():
            self.batch(entry); before = self.library()
            code, out = self.fold()
            self.assertEqual(code, 1, name); self.assertEqual(self.library(), before, name)
            self.assertEqual(list((self.lib / "inbox/lessons").rglob("*.jsonl")), [], name)
        for secret in (LESSON[:40], PROGRAMME, TITLE, KEY): self.assertNotIn(secret, self.tracked_text())

    def test_it_cannot_reach_the_queue_or_the_slot(self):
        d = self.he / "rule-proposals/RC-20261212-from-outcome"; d.mkdir(parents=True)
        qf = self.he / "rule-proposals/QUEUE.json"
        base = {"id": "RC-20261212-from-outcome", "weakness": "w", "from_run": "none", "tuned_on": ["x"], "replaces": {}, "condition": "c"}
        for name, p in (("held privately first", dict(base, origin="live")), ("no origin", base),
                        ("public label, the lesson's words", dict(base, origin="practice", weakness=LESSON)),
                        ("public label, the programme", dict(base, origin="practice", weakness=f"what {PROGRAMME} told us")),
                        ("public label, the package", dict(base, origin="practice", from_run=KEY))):
            (d / "PROPOSAL.json").write_text(json.dumps(p))
            self.assertIsNotNone(RCAND.proposal_problem(p, d / "PROPOSAL.json", self.he), name)
            self.assertEqual(RCAND.queue(d / "PROPOSAL.json", qf, self.he, TODAY)[0], 2, name); self.assertFalse(qf.exists())

    def test_the_guard_refuses_it_staged_by_hand(self):
        self.assertEqual(self.chk()[0], 0)
        lesson_path = "hunt-library/inbox/lessons/2026-12-12-sample.jsonl"
        tries = [(lesson_path, json.dumps(dict(PUBLIC, origin="live")) + "\n", "public origin"),
                 (lesson_path, json.dumps({k: v for k, v in PUBLIC.items() if k != "origin"}) + "\n", "public origin"),
                 (lesson_path, PARAPHRASE + "\n", "public origin"),                                    # free text in the inbox: no origin
                 ("hunt-library/lessons.jsonl", json.dumps(dict(PUBLIC, run_id=RUN_ID)) + "\n", "public origin"),
                 (lesson_path, json.dumps(dict(PUBLIC, what_went_wrong=LESSON)) + "\n", "private live lesson"),
                 ("hunt-engine/rule-proposals/RC-20261212-x/PROPOSAL.json", json.dumps({"id": "RC-20261212-x", "weakness": PARAPHRASE}), "public origin"),
                 ("hunt-engine/rule-proposals/RC-20261212-x/prompt-v5.md", PARAPHRASE + "\n", "public origin"),   # a folder with no proposal file
                 ("hunt-engine/rule-proposals/QUEUE.json", json.dumps({"queue": [{"id": "RC-20261212-x", "origin": "live"}]}), "public origin"),
                 ("hunt-engine/rule-proposals/QUEUE.json", json.dumps({"queue": [{"id": "RC-20261212-x"}]}), "public origin"),
                 ("hunt-engine/autopilot/weakness-ledger.json", json.dumps({"note": f"{PARAPHRASE} ({PROGRAMME})"}), "term of a live run"),
                 ("hunt-engine/PROGRESS.md", f"Rejected: {TITLE}\n", "term of a live run"),
                 ("hunt-engine/bounties/reports/daily/2026-12-12.md", f"- Outcome for {KEY}.\n", "term of a live run"),
                 ("hunt-engine/bounties/reports/daily/2026-12-12.md", "- Lesson: " + LESSON + "\n", "private live lesson")]
        for rel, text, want in tries:
            self.stage(rel, text)
            code, line = self.chk(); self.assertEqual(code, 2, rel); self.assertIn(want, line, rel)
            for secret in (LESSON[:30], PROGRAMME, TITLE, KEY, "Saffronquay"): self.assertNotIn(secret.lower(), line.lower())
            git(self.root, "rm", "-q", "--cached", rel); (self.root / rel).unlink()
        self.stage(lesson_path, json.dumps(PUBLIC) + "\n"); self.assertEqual(self.chk()[0], 0)            # a public lesson passes

    def test_the_same_at_push_and_in_the_commit_message(self):
        self.stage("hunt-engine/PROGRESS.md", "notes: " + LESSON.upper().replace(" ", "  ") + "\n")
        git(self.root, "commit", "-q", "-m", "Nightly"); code, line = self.chk(push=True)
        self.assertEqual(code, 2); self.assertIn("in a commit to push repeats the text of a private live lesson", line)
        self.assertEqual(G.check_msg("Nightly: " + LESSON, he=self.he, today=TODAY)[0], 2)
        self.assertEqual(G.check_msg(f"Nightly: outcome of {PROGRAMME}", he=self.he, today=TODAY)[0], 2)
        self.assertEqual(G.check_msg("Nightly: lessons folded", he=self.he, today=TODAY)[0], 0)

    def test_the_ledger_and_the_count_line_are_all_that_is_public(self):
        C.write_json(self.priv / "lessons.json", {"items": []})
        self.assertTrue(O.write_ledger(self.priv, self.he / "autopilot/outcome-ledger.json", TODAY))
        git(self.root, "add", "hunt-engine/autopilot/outcome-ledger.json"); self.assertEqual(self.chk()[0], 0)
        text = (self.he / "autopilot/outcome-ledger.json").read_text()
        for secret in (PROGRAMME, TITLE, KEY, "saffronquay", LESSON[:30]): self.assertNotIn(secret.lower(), text.lower())
        self.assertTrue(G.daily_ok(G.daily_text(TODAY, [("learn", "done")], held=(1, 0))))                # the detail-free count line stays

    def test_ack_sends_the_names_so_the_next_container_knows_them(self):
        hub = FakeHub(feed=[OUTCOME])
        with patched(hub): self.assertEqual(O.ack(self.priv, self.store), (1, 0, None))
        sent = hub.stored[KEY]; self.assertTrue(sent.startswith(LESSON + "\n\n" + HLS.TERMS_HEAD))
        names, terms = HLS.terms_of([hub_item(sent)])
        self.assertIn(PROGRAMME.lower(), names); self.assertIn("saffronquay-vaults", names); self.assertIn("saffronquay vaults", names)
        self.assertIn(TITLE.lower(), terms); self.assertIn(KEY, terms)
        self.assertNotIn(PROGRAMME, HLS.render([hub_item(sent)]))                                         # readers get the lesson, not the names block


# ---------- b. the reviewers still read them; nothing of them is committed or sealed ----------
class ReviewersReadPrivately(Tree):
    def prepared(self):
        with patched(FakeHub(lessons=[hub_item()])): HLS.pull(self.priv, self.store)
        LL.add(RUN_ID, "lesson", SECOND, KEY, store=self.store)                                           # held here, not in the hub yet
        run = self.he / "runs" / "2026-12-12-c4-sample"; (run / "ai-tasks/review").mkdir(parents=True)
        (run / "ai-tasks/review/lessons.md").write_text("# Lessons from graded runs (1)\n- [2026-04-k2 H-17] public lesson\n")
        (run / "ai-tasks/review/a").mkdir(); (run / "ai-tasks/review/a/claims.json").write_text('{"claims": []}\n')
        (run / "run.json").write_text('{"rules_version": "v4"}\n')
        return run, HLS.prep(run, self.priv, self.store)

    def test_reviewers_get_every_live_lesson_from_the_private_path(self):
        for mode in (PRACTICE_MODE, LIVE_MODE):
            (self.he / "MODE.json").write_text(json.dumps(mode))
            run, (n, sha) = self.prepared()
            md = (self.priv / "lessons.md").read_text()
            self.assertIn(LESSON, md); self.assertIn(SECOND, md); self.assertIn("Origin: live", md); self.assertEqual(n, 2)
            self.assertEqual(sha, hashlib.sha256(md.encode()).hexdigest())
            ptr = json.loads((run / HLS.POINTER).read_text())
            self.assertEqual((ptr["origin"], ptr["count"], ptr["sha256"], ptr["read_from"]), ("live", 2, sha, HLS.READ_FROM))
            self.assertEqual(set(ptr), {"_rule", "origin", "read_from", "count", "sha256", "pulled_at"})
            self.assertEqual((self.he.parent / ptr["read_from"]).read_text(), md)                         # the path named is the file to open
            shutil.rmtree(run)

    def test_the_run_folder_holds_a_count_and_a_fingerprint_only(self):
        run, _ = self.prepared()
        text = "\n".join(f.read_text() for f in run.rglob("*") if f.is_file())
        for secret in (LESSON[:30], SECOND[:30], KEY, "saffronquay"): self.assertNotIn(secret.lower(), text.lower())
        self.assertIn("public lesson", text)
        self.assertEqual(G.Terms(), set()); self.assertFalse(PV.Copies(self.he).hit(text))

    def test_no_lessons_is_said_plainly(self):
        run = self.he / "runs" / "r"; run.mkdir(parents=True)
        self.assertEqual(HLS.prep(run, self.priv, self.store), (0, None))
        ptr = json.loads((run / HLS.POINTER).read_text()); self.assertEqual((ptr["count"], ptr["sha256"], ptr["read_from"]), (0, None, None))

    def test_the_sealed_and_committed_practice_files_hold_no_live_lesson_text(self):
        run, _ = self.prepared()
        tools = self.he / "tools"; tools.mkdir(exist_ok=True)
        for f in ("seal_predictions.py", "live_seal.py", "apcommon.py", "mode_check.py", "live_guard.py", "provenance.py"): shutil.copy(HE / "tools" / f, tools / f)
        r = subprocess.run([sys.executable, str(tools / "seal_predictions.py"), str(run), "2026-12-sample", "v1"], capture_output=True, text=True, cwd=self.root)
        self.assertEqual(r.returncode, 0, r.stdout + r.stderr)
        sealed = self.he / "holdout-runs/2026-12-sample/v1"
        self.assertTrue((sealed / HLS.POINTER).exists()); self.assertTrue((sealed / "ai-tasks/review/lessons.md").exists())
        text = "\n".join(f.read_text() for f in sealed.rglob("*") if f.is_file())
        for secret in (LESSON[:30], SECOND[:30], KEY, "saffronquay"): self.assertNotIn(secret.lower(), text.lower())
        git(self.root, "add", "-f", "hunt-engine/holdout-runs", "hunt-engine/runs/2026-12-12-c4-sample")   # the run folder and its sealed copy
        self.assertEqual(self.chk()[0], 0)
        # a reviewer who pastes a private lesson into a note of the run: the commit is refused
        (run / "ai-tasks/review/a/notes.md").write_text("Seen before:\n" + LESSON.replace(". ", ".\n") + "\n")
        git(self.root, "add", "-f", "hunt-engine/runs/2026-12-12-c4-sample")
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("private live lesson", line); self.assertNotIn(LESSON[:20], line)

    def test_the_prep_script_hands_them_over_last(self):
        sh = (HE / "tools/practice_prep.sh").read_text()
        self.assertIn('python3 "$HE/tools/hub_lessons.py" prep "$RUN"', sh)
        self.assertIn('library_fold.py" lessons --exclude "$EXC" > "$RUN/ai-tasks/review/lessons.md"', sh)   # the public lessons, as before
        self.assertNotIn("private-outcomes/lessons.md", sh)                                                 # nothing copies the private file

    def test_public_lessons_for_the_run_folder_never_include_a_live_row(self):
        (self.lib / "lessons.jsonl").write_text(json.dumps(PUBLIC) + "\n" + json.dumps(dict(PUBLIC, origin="live", title="MUST-NOT-APPEAR")) + "\n")
        _, out = quiet(LF.lessons_md, self.lib, "")
        self.assertIn("No working liquidation path", out); self.assertNotIn("MUST-NOT-APPEAR", out)


# ---------- c. a fresh container: the term file ----------
class FreshContainer(Tree):
    def pulled(self, text=None):
        text = text or (LESSON + "\n\n" + HLS.terms_block(PROGRAMME, TITLE))
        with patched(FakeHub(lessons=[hub_item(text)])): return HLS.pull(self.priv, self.store)

    def test_pull_writes_the_term_file_from_what_the_route_returns(self):
        self.pulled()
        d = json.loads((self.priv / PV.TERM_FILE).read_text())
        self.assertEqual(d["names"], sorted(["saffronquay-vaults", "saffronquay vaults"])); self.assertEqual(d["origin"], "live")
        self.assertEqual(d["terms"], sorted([KEY, TITLE.lower()])); self.assertEqual(d["lessons"], 1)
        self.assertEqual(git(self.root, "status", "--porcelain", "--", "hunt-engine/autopilot").stdout.strip(), "")   # git-ignored
        git(self.root, "add", "-f", "hunt-engine/autopilot/private-outcomes/live-terms.json")
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("private outcomes", line)
        # a lesson the worker wrote plainly (no terms block): its "Title:" line is read
        _, terms = HLS.terms_of([hub_item(O.plain_lesson(OUTCOME))]); self.assertIn(TITLE.lower(), terms)

    def test_a_machine_that_never_held_the_run_refuses_its_names(self):
        self.pulled(); shutil.rmtree(self.store, ignore_errors=True)
        self.assertEqual([p for p in (self.he / "live-runs", self.he / "bounties/packages") if p.exists()], [])
        self.assertEqual(self.chk(), (0, "live guard: clean (mode practice)"))
        for text in (f"a lesson from {PROGRAMME}\n", "SAFFRONQUAY-VAULTS pays late\n", "the saffronquay vaults report\n", f"see {KEY}\n", f"was: {TITLE}\n"):
            self.stage("hunt-engine/PROGRESS.md", text)
            code, line = self.chk(); self.assertEqual(code, 2, text); self.assertIn("term of a live run", line); self.assertNotIn("saffronquay", line.lower())
        self.stage("hunt-engine/PROGRESS.md", "the saffronquay-vaultsx fork and unsaffronquay vaults\n")     # names match as whole words
        self.assertEqual(self.chk()[0], 0)
        # tool-written public feeds name protocols by design: names pass there, a claim title or package key does not
        git(self.root, "rm", "-q", "--cached", "hunt-engine/PROGRESS.md")
        for rel in ("hunt-engine/bounties/hub-bounty-list.json", "hunt-engine/autopilot/selections/2026-12-12.json", "hunt-library/inbox/x-hacks.jsonl",
                    "hunt-library/findings-v2/findings.jsonl"):
            self.stage(rel, json.dumps({"protocol": PROGRAMME}) + "\n"); self.assertEqual(self.chk()[0], 0, rel)
        self.stage("hunt-library/inbox/x-hacks.jsonl", json.dumps({"what_went_wrong": TITLE}) + "\n"); self.assertEqual(self.chk()[0], 2)
        self.stage("hunt-library/inbox/x-hacks.jsonl", json.dumps({"what_went_wrong": LESSON}) + "\n")
        self.assertIn("private live lesson", self.chk()[1])

    def test_the_fold_reads_the_term_file_too(self):
        self.pulled(LESSON + "\n\n" + HLS.terms_block(PROGRAMME, TITLE)); shutil.rmtree(self.store, ignore_errors=True)
        (self.priv / "lessons.json").unlink(); (self.priv / "lessons.md").unlink()                           # only the term file is left
        self.batch(dict(PUBLIC, what_went_wrong=f"{PARAPHRASE} As {PROGRAMME} said."))
        self.assertEqual(self.fold()[0], 1); self.assertEqual(self.library(), b"")

    def test_hub_down_on_a_practice_night_does_not_stop_it_and_says_so(self):
        with patched(FakeHub(fail="/lessons")):
            (code, out) = quiet(HLS.main, [])
        self.assertEqual(code, 0); self.assertIn("live term list is not refreshed", out); self.assertFalse((self.priv / PV.TERM_FILE).exists())
        self.stage("hunt-engine/PROGRESS.md", "an ordinary practice note\n")
        code, line = self.chk(); self.assertEqual(code, 0)
        self.assertEqual(line, "live guard: clean (mode practice; live term list missing (no lessons pull has reached this machine): "
                               "names of live runs this machine never held are not checked)")
        self.assertIn("live term list missing", G.check_msg("Nightly", he=self.he, today=TODAY)[1])
        # an old file is still used, and called stale
        HLS.write_terms([hub_item(LESSON + "\n\n" + HLS.terms_block(PROGRAMME, TITLE))], self.priv, "2026-12-01T21:30:00Z")
        code, line = self.chk(); self.assertEqual(code, 0); self.assertIn("live term list stale (last pulled 2026-12-01)", line)
        self.stage("hunt-engine/PROGRESS.md", f"about {PROGRAMME}\n"); self.assertEqual(self.chk()[0], 2)
        (self.priv / PV.TERM_FILE).write_text("{not json"); git(self.root, "rm", "-q", "--cached", "hunt-engine/PROGRESS.md")
        code, line = self.chk(); self.assertEqual(code, 0); self.assertIn("live term list unreadable", line)
        # a failed pull leaves yesterday's file as it was
        HLS.write_terms([hub_item()], self.priv, "2026-12-10T21:30:00Z"); before = (self.priv / PV.TERM_FILE).read_bytes()
        with patched(FakeHub(fail="/lessons")): quiet(HLS.main, [])
        self.assertEqual((self.priv / PV.TERM_FILE).read_bytes(), before)
        self.assertEqual(self.chk(), (0, "live guard: clean (mode practice)"))                               # pulled yesterday: fresh enough

    def test_live_mode_reads_it_too(self):
        self.pulled(); (self.he / "MODE.json").write_text(json.dumps(LIVE_MODE))
        self.stage("hunt-engine/autopilot/outcome-ledger.json", T.ledger_text("saffronquay-vaults"))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("term of a live run", line)

    def test_pull_rebuilds_the_private_learning_for_the_copy_check(self):
        LL.add(RUN_ID, "lesson", SECOND, KEY, store=self.store)
        text = LESSON + "\n\n" + LL.block(RUN_ID, LL.items(RUN_ID, self.store)); shutil.rmtree(self.store)
        self.pulled(text)
        self.assertEqual(LL.count(RUN_ID, store=self.store), (1, 0))
        self.stage("hunt-engine/PROGRESS.md", SECOND + "\n"); self.assertIn("private live lesson", self.chk()[1])


# ---------- d. the 12-word copy check ----------
class CopyCheck(Tree):
    def setUp(self):
        super().setUp(); self.fresh_terms(); self.hold()
        self.w = LESSON.split()

    def test_twelve_words_in_a_row_and_no_fewer(self):
        c = PV.Copies(self.he)
        self.assertTrue(c.hit(" ".join(self.w[5:17]))); self.assertFalse(c.hit(" ".join(self.w[5:16])))
        self.assertTrue(c.hit("so we learned: " + " ".join(self.w[3:15]) + " and more"))
        self.assertTrue(c.hit("\n".join(self.w[5:17]).upper()))                               # one word a line, capitals
        self.assertTrue(c.hit("  \t".join(f"*{x}*," for x in self.w[5:17])))                   # markdown and punctuation at the edges
        self.assertFalse(c.hit(" ".join(self.w[5:11] + ["never"] + self.w[11:17])))            # a word between breaks the run
        self.assertFalse(c.hit(PARAPHRASE)); self.assertFalse(PV.Copies(self.root / "nowhere").hit(LESSON))

    def test_staged_pushed_and_never_printed(self):
        self.stage("docs/notes.md", "intro\n" + " ".join(self.w[0:6]) + "\n" + " ".join(self.w[6:14]) + "\n")   # wrapped over two lines
        code, line = self.chk(); self.assertEqual(code, 2)
        self.assertEqual(line, "REFUSED: live guard: an added line staged for commit repeats the text of a private live lesson")
        git(self.root, "commit", "-q", "-m", "notes"); code, line = self.chk(push=True)
        self.assertEqual(code, 2); self.assertTrue(all(w not in line for w in ("rebate", "stale", "settles")))
        git(self.root, "reset", "-q", "--hard", "HEAD~1")
        self.stage("docs/notes.md", " ".join(self.w[0:11]) + "\n"); self.assertEqual(self.chk()[0], 0)        # eleven words

    def test_every_private_home_is_read(self):
        shutil.rmtree(self.store)
        self.assertFalse(PV.Copies(self.he).hit(LESSON))
        O.write_records([OUTCOME], self.priv); p = self.priv / f"{KEY}.json"; r = json.loads(p.read_text()); r["lesson"] = LESSON; C.write_json(p, r)
        self.assertTrue(PV.Copies(self.he).hit(LESSON)); p.unlink()
        C.write_json(self.priv / "lessons.json", {"items": [hub_item("night lesson\n\n" + LL.block(RUN_ID, [{"kind": "lesson", "text": LESSON}]))]})
        self.assertTrue(PV.Copies(self.he).hit(LESSON))                                        # inside a learning block of a hub lesson

    def test_the_engines_own_fixed_sentences_are_not_private_text(self):
        O.write_records([OUTCOME], self.priv); p = self.priv / f"{KEY}.json"; r = json.loads(p.read_text())
        r["lesson"] = O.plain_lesson(dict(OUTCOME, outcome="duplicate")); C.write_json(p, r)
        c = PV.Copies(self.he)
        self.assertFalse(c.hit("Check next time: search the programme's known issues and past reports for this bug shape before writing it up."))
        self.assertFalse(c.hit(LL.HEAD)); self.assertFalse(c.hit((HE / "tools/hub_outcomes.py").read_text()))

    def test_the_real_tree_is_clean_and_names_the_rule(self):
        doc = " ".join((HE / "AUTOPILOT.md").read_text().split())
        for must in ("12. **What a real-bounty run teaches stays in the hub, on every night**", "The public library learns only from public contests and public hacks",
                     "live_guard.py install-hooks # every night, both modes", "hub_lessons.py prep <run>", "rule_candidate.py queue <PROPOSAL.json>",
                     "origin: practice | shadow | hack-note", "Held privately (hub only): L lessons, P rule proposals."):
            self.assertIn(must, doc)
        for line in (ROOT / "hunt-library/lessons.jsonl").read_text().splitlines():
            if line.strip(): self.assertNotEqual(json.loads(line).get("origin"), "live")
        for p in sorted((HE / "rule-proposals").glob("*/PROPOSAL.json")):
            self.assertIsNone(RCAND.proposal_problem(json.loads(p.read_text()), p), p.parent.name)       # the standing proposals still pass


if __name__ == "__main__":
    unittest.main()
