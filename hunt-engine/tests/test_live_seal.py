"""The live seal, the live guard and the detail-free live records (10 Dec 2026). The practice seal is compared byte for
byte with the frozen copy of the 9 Dec tool (tests/data/seal_predictions_practice_v1.py). All data is synthetic.
  python3 -m unittest discover -s hunt-engine/tests"""
import contextlib, io, json, os, shutil, subprocess, sys, tempfile, unittest
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
ROOT = HE.parent
sys.path.insert(0, str(HE / "tools"))
import apcommon as C
import live_seal as LS
import live_guard as G
import run_record as RR
import hub_results as H
import hub_submissions as S

TODAY = "2026-12-11"
LIVE_MODE = {"mode": "live", "set_by": "TSK", "set_on": "2026-12-10", "tsk_word": {"date": "2026-12-10", "quote": "synthetic: go live"}}
PRACTICE_MODE = {"mode": "practice", "set_by": "TSK", "set_on": "2026-12-09", "tsk_word": None}
RUN_ID = "live-20261211-0a1b2c3d"
# synthetic secrets: none of these may reach a public record, a commit message, a daily summary or a redacted record
PROGRAMME = "Zephyrine Moonvault Protocol"
SLUG = "zephyrine-moonvault"
TITLE = "Quartzling reentrancy drains the moonvault treasury"
TEST_NAME = "test_quartzling_drains_treasury"
TEST_FILE = "QuartzlingDrain.t.sol"
SECRETS_TEXT = [PROGRAMME, SLUG, TITLE, TEST_NAME, TEST_FILE, "Zephyrine", "Moonvault", "Quartzling", "C-07"]


def quiet(fn, *a, **k):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf): r = fn(*a, **k)
    return r, buf.getvalue()


def git(root, *args):
    return subprocess.run(["git", "-C", str(root), *args], capture_output=True, text=True)


def make_repo(tmp, mode):
    root = Path(tmp) / "repo"; he = root / "hunt-engine"
    he.mkdir(parents=True)
    (he / "MODE.json").write_text(json.dumps(mode))
    shutil.copy(HE / ".gitignore", he / ".gitignore")
    (he / "README.md").write_text("synthetic\n")
    (he / "RULES-CURRENT.json").write_text(json.dumps({"rules_version": "v4", "history": [{"rules_version": "v3"}, {"rules_version": "v4"}]}))
    git(root, "init", "-q"); git(root, "config", "user.email", "t@example.invalid"); git(root, "config", "user.name", "t")
    git(root, "config", "commit.gpgsign", "false")
    git(root, "add", "-A"); git(root, "commit", "-q", "-m", "init")
    git(root, "update-ref", "refs/remotes/origin/base", "HEAD")   # as on a worker: everything before tonight is already pushed
    return root, he


def ledger_text(bug_class="other"):
    import hub_outcomes as O
    return json.dumps(O.ledger([{"package_key": "sample-a.c-01", "outcome": "rejected", "bug_class": bug_class, "reason": "known issue"}], TODAY))


def make_live_run(he, run_id=RUN_ID, mode="live", started=TODAY):
    run = he / "live-runs" / run_id
    (run / "hunt").mkdir(parents=True)
    (run / "RUN-MODE.json").write_text(json.dumps({"mode": mode, "run_id": run_id, "started_on": started, "slug": SLUG, "programme": PROGRAMME}))
    (run / "hunt/claims-a.json").write_text(json.dumps({"claims": [{"id": "C-07", "title": TITLE, "proof_test": TEST_NAME,
                                                                    "proof_file": "workspace/test/" + TEST_FILE}]}))
    (run / "hunt/lists.json").write_text(json.dumps({"CERTAIN": ["C-07"], "PROBABLE": [], "LEADS": []}))
    (run / "hunt/replay.log").write_text(f"[PASS] {TEST_NAME}() (gas: 1)\n")
    (run / "workspace/test").mkdir(parents=True)
    (run / "workspace/test" / TEST_FILE).write_text(f"contract T {{ function {TEST_NAME}() public {{}} }}\n")
    (run / "workspace/src").mkdir(parents=True)
    (run / "workspace/src/Big.sol").write_text("// cloned code: not sealed\n")
    (run / "run.json").write_text(json.dumps({"rules_version": "v4"}))
    return run


def no_secrets(tc, text):
    for s in SECRETS_TEXT: tc.assertNotIn(s.lower(), text.lower())


# ---------- practice seal: unchanged ----------
class PracticeSealGolden(unittest.TestCase):
    def setUp(self): self.tmp = tempfile.TemporaryDirectory()
    def tearDown(self): self.tmp.cleanup()

    def tree(self, name, script, extra=(), mode=PRACTICE_MODE):
        he = Path(self.tmp.name) / name / "hunt-engine"; (he / "tools").mkdir(parents=True)
        shutil.copy(script, he / "tools/seal_predictions.py")
        for f in extra: shutil.copy(HE / "tools" / f, he / "tools" / f)
        if mode is not None: (he / "MODE.json").write_text(json.dumps(mode))
        return he

    def fixture_run(self):
        run = Path(self.tmp.name) / "fixture-run"
        files = {"ai-tasks/out/hypotheses.json": '{"h": [1, 2]}\n', "ai-tasks/review/a/claims.json": '{"claims": []}\n',
                 "ai-tasks/review/a/out/skip.bin": "build output\n", "ai-tasks/review/cache/x": "cache\n",
                 "ai-tasks/review/similar-patterns.json": "{}\n", "ai-tasks/review/b/test/T.t.sol": "contract T {}\n",
                 "ai-tasks/harness/props.md": "# props\n", "stage2/summary.json": "{}\n", "stage4/repro-results.json": "[]\n",
                 "results.json": '{"r": 1}\n', "run.json": '{"rules_version": "v4"}\n', "report/r.md": "report\n", "report.md": "top\n",
                 "not-picked/secret.txt": "never copied\n"}
        for k, v in files.items(): (run / k).parent.mkdir(parents=True, exist_ok=True); (run / k).write_text(v)
        return run

    def run_seal(self, he, run, *extra):
        return subprocess.run([sys.executable, str(he / "tools/seal_predictions.py"), str(run), "2026-01-sample", "v1", "tokens=5", *extra],
                              capture_output=True, text=True, cwd=self.tmp.name)

    def test_practice_output_identical_to_the_9_dec_tool(self):
        run = self.fixture_run()
        old = self.tree("old", HE / "tests/data/seal_predictions_practice_v1.py", mode=None)
        new = self.tree("new", HE / "tools/seal_predictions.py", ("live_seal.py", "apcommon.py", "mode_check.py", "live_guard.py"))
        a, b = self.run_seal(old, run), self.run_seal(new, run)
        self.assertEqual((a.returncode, b.returncode), (0, 0), b.stdout + b.stderr)
        oa, ob = old / "holdout-runs/2026-01-sample/v1", new / "holdout-runs/2026-01-sample/v1"
        fa = sorted(p.relative_to(oa).as_posix() for p in oa.rglob("*") if p.is_file())
        fb = sorted(p.relative_to(ob).as_posix() for p in ob.rglob("*") if p.is_file())
        self.assertEqual(fa, fb)
        self.assertEqual(len(fa), 11)   # 10 sealed fixture files + SEAL.json: the comparison is not vacuous
        for f in fa:
            if f == "SEAL.json": continue
            self.assertEqual((oa / f).read_bytes(), (ob / f).read_bytes(), f)
        sa, sb = json.loads((oa / "SEAL.json").read_text()), json.loads((ob / "SEAL.json").read_text())
        sa.pop("sealed_at_utc"); sb.pop("sealed_at_utc")
        self.assertEqual(sa, sb)
        self.assertEqual(list(json.loads((oa / "SEAL.json").read_text())), list(json.loads((ob / "SEAL.json").read_text())))   # key order too
        self.assertEqual(a.stdout.replace(str(old), "<HE>"), b.stdout.replace(str(new), "<HE>"))
        self.assertNotIn("not-picked/secret.txt", fb)

    def test_practice_form_refuses_in_live_mode_or_without_mode(self):
        run = self.fixture_run()
        for name, mode in (("live", LIVE_MODE), ("missing", None), ("junk", {"mode": "turbo"})):
            he = self.tree(name, HE / "tools/seal_predictions.py", ("live_seal.py", "apcommon.py", "mode_check.py", "live_guard.py"), mode=mode)
            r = self.run_seal(he, run)
            self.assertEqual(r.returncode, 2, name); self.assertIn("REFUSED", r.stdout)
            self.assertFalse((he / "holdout-runs").exists(), name)

    def test_practice_form_refuses_a_live_run(self):
        run = self.fixture_run(); (run / "RUN-MODE.json").write_text(json.dumps({"mode": "live", "run_id": RUN_ID}))
        he = self.tree("p", HE / "tools/seal_predictions.py", ("live_seal.py", "apcommon.py", "mode_check.py", "live_guard.py"))
        r = self.run_seal(he, run)
        self.assertEqual(r.returncode, 2); self.assertFalse((he / "holdout-runs").exists())


# ---------- live seal ----------
class LiveSeal(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root, self.he = make_repo(self.tmp.name, LIVE_MODE)
        self.run = make_live_run(self.he)

    def tearDown(self): self.tmp.cleanup()

    def seal(self, **k):
        return LS.seal(self.run, he=self.he, today=TODAY, **k)

    def test_public_record_carries_only_the_fingerprint(self):
        code, line = self.seal(now="2026-12-11T22:41:07Z", secret=bytes(range(32)))
        self.assertEqual(code, 0, line)
        pubs = list((self.he / "live-seals").iterdir())
        self.assertEqual([p.name for p in pubs], [f"{RUN_ID}.json"])
        text = pubs[0].read_text(); rec = json.loads(text)
        self.assertEqual(sorted(rec), sorted(LS.PUBLIC_KEYS)); self.assertTrue(LS.public_record_ok(rec))
        self.assertEqual(rec["run_id"], RUN_ID); self.assertEqual(rec["sealed_at_utc"], "2026-12-11T22:41:07Z")
        no_secrets(self, text); no_secrets(self, line)
        self.assertNotIn(bytes(range(32)).hex(), text + line)
        self.assertNotIn("claims", text); self.assertNotIn("lists", text); self.assertNotIn(".sol", text)
        # the private part is where git cannot see it
        priv = self.he / "bounties/packages/_seals" / RUN_ID
        self.assertTrue((priv / "SEAL-PRIVATE.json").exists())
        for rel in (f"hunt-engine/bounties/packages/_seals/{RUN_ID}/SEAL-PRIVATE.json", f"hunt-engine/bounties/packages/_seals/{RUN_ID}/contents/hunt/claims-a.json"):
            self.assertEqual(git(self.root, "check-ignore", "-q", rel).returncode, 0, rel)
        self.assertNotEqual(git(self.root, "check-ignore", "-q", f"hunt-engine/live-seals/{RUN_ID}.json").returncode, 0)
        # sealed: claims, lists, logs, and the claim's test even though it sits in the clone; never the cloned code
        files = {f["path"] for f in json.loads((priv / "SEAL-PRIVATE.json").read_text())["files"]}
        self.assertTrue({"hunt/claims-a.json", "hunt/lists.json", "hunt/replay.log", "RUN-MODE.json", "run.json", f"_claim_tests/{TEST_FILE}"} <= files)
        self.assertFalse(any(p.startswith("workspace/") for p in files))

    def test_example_public_record(self):
        code, _ = self.seal(now="2026-12-11T22:41:07Z", secret=bytes(range(32)))
        rec = json.loads((self.he / "live-seals" / f"{RUN_ID}.json").read_text())
        self.assertEqual({k: rec[k] for k in ("schema", "run_id", "sealed_at_utc", "canon")},
                         {"schema": "live-seal-public/1", "run_id": RUN_ID, "sealed_at_utc": "2026-12-11T22:41:07Z", "canon": "live-seal-canon/1"})
        self.assertRegex(rec["fingerprint_hmac_sha256"], r"^[0-9a-f]{64}$")

    def test_commit_message_and_commit_carry_nothing(self):
        code, line = self.seal()
        self.assertEqual(code, 0)
        code, line = LS.commit(RUN_ID, he=self.he, run=self.run)
        self.assertEqual(code, 0, line)
        msg = git(self.root, "log", "-1", "--format=%B").stdout
        self.assertEqual(msg.strip(), LS.commit_message(RUN_ID)); no_secrets(self, msg)
        names = git(self.root, "show", "--name-only", "--format=", "HEAD").stdout.split()
        self.assertEqual(names, [f"hunt-engine/live-seals/{RUN_ID}.json"])
        no_secrets(self, git(self.root, "show", "HEAD").stdout)
        self.assertEqual(G.check(push=True, he=self.he, today=TODAY)[0], 0)

    def test_verify_right_secret_wrong_secret_changed_file(self):
        self.assertEqual(self.seal()[0], 0)
        pub = self.he / "live-seals" / f"{RUN_ID}.json"; priv = self.he / "bounties/packages/_seals" / RUN_ID
        contents = priv / "contents"; sp = priv / "SEAL-PRIVATE.json"
        self.assertEqual(LS.verify(pub, sp, contents)[0], 0)
        # main exits 0 and never prints the secret
        (code, out) = quiet(LS.main, ["verify-live", str(pub), str(sp), str(contents)])
        self.assertEqual(code, 0); self.assertIn("VERIFIED", out); self.assertNotIn(json.loads(sp.read_text())["secret_hex"], out)
        wrong = json.loads(sp.read_text()); wrong["secret_hex"] = os.urandom(32).hex()
        wp = Path(self.tmp.name) / "wrong.json"; wp.write_text(json.dumps(wrong))
        self.assertEqual(LS.verify(pub, wp, contents)[0], 1)
        (contents / "hunt/lists.json").write_text('{"CERTAIN": []}')
        self.assertEqual(LS.verify(pub, sp, contents)[0], 1)

    def test_verify_fails_on_added_or_removed_file_and_other_time(self):
        self.assertEqual(self.seal()[0], 0)
        pub = self.he / "live-seals" / f"{RUN_ID}.json"; priv = self.he / "bounties/packages/_seals" / RUN_ID
        c2 = Path(self.tmp.name) / "c2"; shutil.copytree(priv / "contents", c2)
        (c2 / "extra.txt").write_text("x"); self.assertEqual(LS.verify(pub, priv / "SEAL-PRIVATE.json", c2)[0], 1)
        (c2 / "extra.txt").unlink(); (c2 / "run.json").unlink(); self.assertEqual(LS.verify(pub, priv / "SEAL-PRIVATE.json", c2)[0], 1)
        p2 = json.loads(pub.read_text()); p2["sealed_at_utc"] = "2026-12-01T00:00:00Z"
        pp = Path(self.tmp.name) / "p2.json"; pp.write_text(json.dumps(p2))
        self.assertEqual(LS.verify(pp, priv / "SEAL-PRIVATE.json", priv / "contents")[0], 1)

    def test_fingerprint_needs_the_secret(self):
        self.assertEqual(self.seal()[0], 0)
        priv = self.he / "bounties/packages/_seals" / RUN_ID
        pub = json.loads((self.he / "live-seals" / f"{RUN_ID}.json").read_text())
        files = LS.manifest(priv / "contents")
        canon = LS.canonical(RUN_ID, pub["sealed_at_utc"], files)
        import hashlib
        self.assertNotEqual(hashlib.sha256(canon).hexdigest(), pub["fingerprint_hmac_sha256"])
        for _ in range(3):
            self.assertNotEqual(LS.fingerprint(os.urandom(32), RUN_ID, pub["sealed_at_utc"], files), pub["fingerprint_hmac_sha256"])
        self.assertNotEqual(LS.fingerprint(b"", RUN_ID, pub["sealed_at_utc"], files), pub["fingerprint_hmac_sha256"])

    def test_canonical_form_is_deterministic(self):
        files = [{"path": "b/x", "size": 1, "sha256": "1" * 64}, {"path": "a", "size": 2, "sha256": "2" * 64}]
        self.assertEqual(LS.canonical(RUN_ID, "2026-12-11T00:00:00Z", files),
                         f"live-seal-canon/1\nrun_id {RUN_ID}\nsealed_at_utc 2026-12-11T00:00:00Z\nfiles 2\n{'2' * 64} 2 a\n{'1' * 64} 1 b/x\n".encode())
        self.assertEqual(LS.canonical(RUN_ID, "t", files), LS.canonical(RUN_ID, "t", list(reversed(files))))

    def test_refusals(self):
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE))
        self.assertEqual(self.seal()[0], 2)
        (self.he / "MODE.json").write_text("{not json")
        self.assertEqual(self.seal()[0], 2)
        (self.he / "MODE.json").write_text(json.dumps(LIVE_MODE))
        rm = json.loads((self.run / "RUN-MODE.json").read_text())
        (self.run / "RUN-MODE.json").write_text(json.dumps(dict(rm, mode="practice"))); self.assertEqual(self.seal()[0], 2)
        (self.run / "RUN-MODE.json").write_text(json.dumps(dict(rm, run_id="2026-12-11-zephyrine"))); self.assertEqual(self.seal()[0], 2)
        (self.run / "RUN-MODE.json").unlink(); self.assertEqual(self.seal()[0], 2)
        self.assertFalse((self.he / "live-seals").exists()); self.assertFalse((self.he / "bounties/packages/_seals").exists())
        (self.run / "RUN-MODE.json").write_text(json.dumps(rm))
        self.assertEqual(self.seal()[0], 0); self.assertEqual(self.seal()[0], 2)   # never sealed twice


# ---------- guard ----------
class Guard(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root, self.he = make_repo(self.tmp.name, LIVE_MODE)
        self.run = make_live_run(self.he)

    def tearDown(self): self.tmp.cleanup()

    def chk(self, **k): return G.check(he=self.he, today=TODAY, **k)

    def stage(self, rel, text, force=False):
        p = self.root / rel; p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text)
        git(self.root, "add", *(["-f"] if force else []), rel)

    def test_clean_tree_passes(self):
        self.assertEqual(self.chk()[0], 0); self.assertEqual(self.chk(run=self.run)[0], 0)
        self.assertEqual(self.chk(push=True)[0], 0)
        # 11 Dec 2026: on a live night a free-text file is refused even when it carries no term (the live allow-list)
        self.stage("hunt-engine/autopilot/notes.md", "nothing from the run\n")
        code, line = self.chk(run=self.run); self.assertEqual(code, 2); self.assertIn("allow-list", line)

    def test_refuses_staged_live_files_naming_only_the_class(self):
        cases = [(f"hunt-engine/live-runs/{RUN_ID}/hunt/claims-a.json", True, "live run folder"),
                 (f"hunt-engine/bounties/packages/{SLUG}/C-07/REPORT.md", True, "package"),
                 (f"hunt-engine/bounties/packages/_seals/{RUN_ID}/SEAL-PRIVATE.json", True, "package"),
                 ("hunt-engine/autopilot/private-outcomes/x.json", True, "private outcomes"),
                 ("hunt-engine/autopilot/private-live/records/x.json", True, "private live record"),
                 ("hunt-engine/runs/2026-12-11-x/hunt/claims.json", True, "folder"),
                 ("hunt-engine/elsewhere/claims-b.json", False, "claims"),
                 ("hunt-engine/elsewhere/REPORT.md", False, "report"),
                 ("hunt-engine/elsewhere/Drain.t.sol", False, "tests"),
                 ("hunt-engine/holdout-runs/2026-12-sample/v1/hunt.json", False, "new practice seal folder")]
        for rel, force, cls in cases:
            self.stage(rel, "synthetic\n", force)
            code, line = self.chk(run=self.run)
            self.assertEqual(code, 2, rel); self.assertIn(cls, line); self.assertNotIn(rel, line); no_secrets(self, line)
            git(self.root, "rm", "-q", "--cached", rel)
        self.assertEqual(self.chk(run=self.run)[0], 0)

    def test_refuses_a_term_of_the_live_run_anywhere(self):
        # (11 Dec 2026: a free-text file is refused on a live night whatever it says, so the term is put in a file of the
        # live allow-list that is in its fixed shape: the outcome ledger, whose bug-class key is the one open word)
        led = "hunt-engine/autopilot/outcome-ledger.json"
        self.stage(led, ledger_text(SLUG))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("term of a live run", line); no_secrets(self, line)
        self.stage(led, ledger_text(TEST_NAME)); self.assertEqual(self.chk()[0], 2)
        self.stage(led, ledger_text("generic")); self.assertEqual(self.chk()[0], 0)
        # the hub's public bounty list is not scanned
        import hub_pull as HP
        self.stage("hunt-engine/bounties/selected.json", json.dumps(HP.to_selected([{"project": PROGRAMME}], "2026-12-11T21:30:00Z")))
        self.assertEqual(self.chk()[0], 0)

    def test_commit_message_with_a_term_is_refused(self):
        self.assertEqual(G.check_msg(f"notes on {SLUG}", he=self.he, today=TODAY)[0], 2)
        self.assertEqual(G.check_msg("Nightly: pull and fold", he=self.he, today=TODAY)[0], 0)

    def test_push_check_sees_committed_live_files(self):
        self.stage(f"hunt-engine/bounties/packages/{SLUG}/C-07/REPORT.md", "x\n", force=True)
        git(self.root, "commit", "-q", "--no-verify", "-m", "synthetic bad commit")
        code, line = self.chk(push=True); self.assertEqual(code, 2); self.assertIn("package", line)
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("tracked", line)

    def test_fails_closed_on_mode(self):
        (self.he / "MODE.json").unlink()
        self.assertEqual(self.chk()[0], 2)
        (self.he / "MODE.json").write_text("{broken")
        self.assertEqual(self.chk()[0], 2)
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("disagree", line)    # tonight's live run vs practice
        (self.he / "MODE.json").write_text(json.dumps(LIVE_MODE))
        rm = json.loads((self.run / "RUN-MODE.json").read_text())
        (self.run / "RUN-MODE.json").write_text(json.dumps(dict(rm, mode="practice")))
        self.assertEqual(self.chk(run=self.run)[0], 2)
        (self.run / "RUN-MODE.json").write_text("{broken"); self.assertEqual(self.chk(run=self.run)[0], 2)
        (self.run / "RUN-MODE.json").unlink(); self.assertEqual(self.chk(run=self.run)[0], 2)
        bare = Path(self.tmp.name) / "bare-run"; bare.mkdir(); self.assertEqual(self.chk(run=bare)[0], 2)

    def test_old_live_runs_do_not_block_a_later_practice_night(self):
        rm = json.loads((self.run / "RUN-MODE.json").read_text())
        (self.run / "RUN-MODE.json").write_text(json.dumps(dict(rm, started_on="2026-11-01")))
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE))
        self.assertEqual(self.chk()[0], 0)

    def test_an_old_live_runs_terms_are_still_refused_on_a_later_practice_night_and_on_a_long_live_hunt(self):
        rm = json.loads((self.run / "RUN-MODE.json").read_text())
        (self.run / "RUN-MODE.json").write_text(json.dumps(dict(rm, started_on="2026-11-01")))
        self.stage("hunt-engine/autopilot/outcome-ledger.json", ledger_text(SLUG))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("term of a live run", line)   # live, run older than two days
        git(self.root, "rm", "-q", "--cached", "hunt-engine/autopilot/outcome-ledger.json")
        self.stage("hunt-engine/autopilot/note.md", f"lesson from {PROGRAMME}\n")
        self.assertEqual(self.chk()[0], 2)                                                             # live: refused as free text
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("term of a live run", line)   # later practice night
        self.assertNotIn(PROGRAMME.lower(), line.lower())
        self.assertEqual(G.check_msg(f"notes on {PROGRAMME}", he=self.he, today=TODAY)[0], 2)

    def test_practice_mode_still_refuses_force_added_private_folders(self):
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE)); shutil.rmtree(self.he / "live-runs")
        self.stage("hunt-engine/runs/2026-12-11-practice/hunt/claims.json", "{}\n", force=True)
        self.assertEqual(self.chk()[0], 0)           # practice: unchanged, run folders may be committed
        self.stage("hunt-engine/bounties/packages/x/c/REPORT.md", "x\n", force=True)
        self.assertEqual(self.chk()[0], 2)

    def test_live_daily_summary_and_record_shapes(self):
        text = G.daily_text("2026-12-11", [("pull", "done"), ("seal", "done"), ("package", "done")], (1, 0, 1), 0, 1200000, 300)
        self.assertTrue(G.daily_ok(text)); no_secrets(self, text)
        self.stage("hunt-engine/bounties/reports/daily/2026-12-11.md", text); self.assertEqual(self.chk()[0], 0)
        self.stage("hunt-engine/bounties/reports/daily/2026-12-11.md", text + "- CERTAIN: 1 claim on the vault.\n")
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("daily summary", line)
        self.stage("hunt-engine/bounties/reports/daily/2026-12-11.md", text)
        full = live_record()
        self.stage(f"hunt-engine/runs-index/records/{RUN_ID}.json", json.dumps(full))
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("record", line)
        self.stage(f"hunt-engine/runs-index/records/{RUN_ID}.json", json.dumps(RR.redact(full)))   # redacted, but its rules version is free text
        code, line = self.chk(); self.assertEqual(code, 2); self.assertIn("record", line)
        full["rules_version"] = "v4"
        self.stage(f"hunt-engine/runs-index/records/{RUN_ID}.json", json.dumps(RR.redact(full))); self.assertEqual(self.chk()[0], 0)
        self.stage(f"hunt-engine/live-seals/{RUN_ID}.json", json.dumps({"run_id": RUN_ID, "programme": "x"}))
        self.assertEqual(self.chk()[0], 2)

    def test_daily_refuses_free_text(self):
        with self.assertRaises(ValueError): G.daily_text("2026-12-11", [("seal", "found the vault bug")])
        with self.assertRaises(ValueError): G.daily_text("2026-12-11", [(PROGRAMME, "done")])
        self.assertFalse(G.daily_ok("# Nightly hunt, 9 Dec 2026\n\n- Mode: practice.\n"))

    def test_start_makes_an_ignored_opaque_run(self):
        code, path = G.start(SLUG, PROGRAMME, he=self.he, today=TODAY)
        self.assertEqual(code, 0); rid = Path(path).name
        self.assertRegex(rid, LS.LIVE_ID_RE.pattern); no_secrets(self, rid)
        self.assertEqual(git(self.root, "check-ignore", "-q", f"hunt-engine/live-runs/{rid}/RUN-MODE.json").returncode, 0)
        (self.he / "MODE.json").write_text(json.dumps(PRACTICE_MODE))
        self.assertEqual(G.start(he=self.he, today=TODAY)[0], 2)

    def test_hooks_call_the_guard(self):
        code, _ = G.install_hooks(he=self.he); self.assertEqual(code, 0)
        self.stage("hunt-engine/autopilot/notes.md", f"{PROGRAMME}\n")
        env = dict(os.environ, AUTOPILOT_TODAY=TODAY)
        # the hook runs the copy of the guard in this repository's hunt-engine/tools
        shutil.copytree(HE / "tools", self.he / "tools", ignore=shutil.ignore_patterns("__pycache__"))
        r = subprocess.run(["git", "-C", str(self.root), "commit", "-q", "-m", "x"], capture_output=True, text=True, env=env)
        self.assertNotEqual(r.returncode, 0); self.assertIn("REFUSED", r.stdout + r.stderr); no_secrets(self, r.stdout + r.stderr)


def live_record():
    r = json.loads((HE / "runs-index/records/2026-12-09-c4-2026-04-k2.json").read_text())
    r.update(run_id=RUN_ID, mode="live", kind="live", counts_on_scorecard=False,
             scorecard_reason="live bounty: recorded by TSK's outcomes, not the blind scorecard", grade_state="sealed-grade-due")
    r["target"] = {"platform": "SampleBounty", "contest": PROGRAMME, "repo": f"https://example.invalid/{SLUG}", "language": "solidity"}
    r["dates"].update(grade_due="2027-01-10", sealed="2026-12-11T22:41:07Z")
    r["notes"] = TITLE; r["sources"] = [f"hunt-engine/live-runs/{RUN_ID}/hunt/{TEST_FILE}"]
    return r


# ---------- records and results ----------
class LiveRecords(unittest.TestCase):
    def setUp(self): self.tmp = tempfile.TemporaryDirectory(); self.d = Path(self.tmp.name)
    def tearDown(self): self.tmp.cleanup()

    def test_add_writes_redacted_publicly_and_full_privately(self):
        p = self.d / "record.json"; p.write_text(json.dumps(live_record()))
        self.assertEqual(RR.add(p, records=self.d / "records", private=self.d / "private"), [])
        pub = (self.d / "records" / f"{RUN_ID}.json").read_text(); no_secrets(self, pub)
        rec = json.loads(pub)
        self.assertTrue(RR.detail_free(rec)); self.assertEqual(RR.problems(rec), [])
        self.assertEqual((rec["mode"], rec["kind"], rec["lists"], rec["claims"]), ("live", "live", {"scheme": "live (private)"}, None))
        self.assertEqual(json.loads((self.d / "private" / f"{RUN_ID}.json").read_text())["target"]["contest"], PROGRAMME)

    def test_live_record_with_a_telling_id_is_refused(self):
        r = live_record(); r["run_id"] = "2026-12-11-zephyrine-moonvault"
        self.assertTrue(any("opaque" in x for x in RR.problems(r)))
        r = RR.redact(live_record()); r["notes"] = TITLE
        self.assertFalse(RR.detail_free(r)); self.assertTrue(RR.problems(r))

    def test_private_folder_is_ignored(self):
        for rel in (f"hunt-engine/autopilot/private-live/records/{RUN_ID}.json", f"hunt-engine/live-runs/{RUN_ID}/hunt/claims.json",
                    f"hunt-engine/runs/{RUN_ID}/x", f"hunt-engine/rust-track/runs/{RUN_ID}/x", f"hunt-engine/bounties/packages/_seals/{RUN_ID}/SEAL-PRIVATE.json"):
            self.assertEqual(subprocess.run(["git", "-C", str(ROOT), "check-ignore", "-q", rel]).returncode, 0, rel)
        self.assertEqual(RR.PRIVATE_LIVE, C.AP / "private-live" / "records")

    def test_results_row_still_posted_for_a_live_run(self):
        full = live_record(); (self.d / "private").mkdir(); (self.d / "private" / f"{RUN_ID}.json").write_text(json.dumps(full))
        red = RR.redact(full)
        self.assertEqual(H.full_record(red, self.d / "private"), full)
        self.assertEqual(H.full_record(red, self.d / "nowhere"), red)
        b, note = H.body_from(H.full_record(red, self.d / "private"), [{"id": "C-07", "title": TITLE, "list": "CERTAIN"}], queue=[])
        self.assertEqual((b["mode"], b["kind"], b["run_key"]), ("live", "live", RUN_ID)); self.assertNotIn("claims", b); self.assertIn("unsubmitted", note)
        # main posts it (mode live, kind live, no claims)
        import urllib.request
        sent = []
        class R:
            def __enter__(s): return s
            def __exit__(s, *a): return False
            def read(s): return b"{}"
        old = urllib.request.urlopen; urllib.request.urlopen = lambda req, timeout=0: (sent.append(json.loads(req.data)), R())[1]
        oldenv = {k: os.environ.get(k) for k in ("HUB_URL", "COUNCIL_TOKEN")}
        os.environ.update(HUB_URL="https://hub.example.invalid", COUNCIL_TOKEN="fake-test-token")
        try:
            p = self.d / "red.json"; p.write_text(json.dumps(red))
            code, out = quiet(H.main, [str(p)])
        finally:
            urllib.request.urlopen = old
            for k, v in oldenv.items():
                if v is None: os.environ.pop(k, None)
                else: os.environ[k] = v
        self.assertEqual(code, 0); self.assertIn("results sent", out); self.assertEqual(len(sent), 1)
        self.assertEqual((sent[0]["mode"], sent[0]["kind"]), ("live", "live")); self.assertNotIn("claims", sent[0])


class SubmissionSeal(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.d = Path(self.tmp.name)
        self.old = (S.LP.check, S.SEALS); S.LP.check = lambda pkg: []; S.SEALS = self.d / "_seals"

    def tearDown(self): S.LP.check, S.SEALS = self.old; self.tmp.cleanup()

    def test_seal_travels_in_the_proof_text_only(self):
        sec = "ab" * 32
        C.write_json(S.SEALS / RUN_ID / "SEAL-PRIVATE.json", {"run_id": RUN_ID, "sealed_at_utc": "2026-12-11T22:41:07Z", "canon": LS.CANON,
                                                            "fingerprint_hmac_sha256": "cd" * 32, "secret_hex": sec, "public_record": "x",
                                                            "files": [{"path": "hunt/claims-a.json", "size": 3, "sha256": "ef" * 32}]})
        pkg = self.d / "packages" / SLUG / "C-07"; pkg.mkdir(parents=True)
        C.write_json(pkg / "SEND.json", {"mode": "live", "sent": False}); C.write_json(pkg / "claim.json", {"id": "C-07", "title": TITLE})
        (pkg / "REPORT.md").write_text("report\n"); (pkg / "PROOF.md").write_text("    [PASS] proof line\n")
        body, why = S.build(pkg, {"run": RUN_ID}, mode_code=10, selected={"items": []})
        self.assertIsNone(why)
        self.assertTrue(body["proof_text"].startswith("    [PASS] proof line\n\n" + S.SEAL_HEAD))
        self.assertIn(f"secret_hex: {sec}", body["proof_text"]); self.assertIn("hunt/claims-a.json", body["proof_text"])
        self.assertNotIn(sec, json.dumps(S.shown(body)))
        self.assertEqual(set(body), {"mode", "package_key", "programme", "platform", "bounty_program_id", "run_key", "title", "summary",
                                     "bug_class", "amount_at_risk_usd", "report_text", "proof_text"})   # the hub API is unchanged
        body2, _ = S.build(pkg, {"run": "2026-12-11-other"}, mode_code=10, selected={"items": []})
        self.assertEqual(body2["proof_text"], "    [PASS] proof line\n")


class RepositoryHasNoLiveLeaks(unittest.TestCase):
    def test_nothing_live_is_tracked_and_public_seals_are_in_shape(self):
        out = subprocess.run(["git", "-C", str(ROOT), "ls-files", "hunt-engine/live-runs", "hunt-engine/autopilot/private-live",
                              "hunt-engine/bounties/packages"], capture_output=True, text=True).stdout
        self.assertEqual(out.strip(), "")
        for p in (HE / "live-seals").glob("*.json") if (HE / "live-seals").is_dir() else []:
            self.assertTrue(LS.public_record_ok(json.loads(p.read_text())), p.name)
        for p in (HE / "runs-index/records").glob("*.json"):
            r = json.loads(p.read_text())
            if r.get("mode") == "live" or r.get("kind") == "live": self.assertTrue(RR.detail_free(r), p.name)


if __name__ == "__main__":
    unittest.main()
