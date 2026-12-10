"""hub_submissions.py, hub_outcomes.py, hub_lessons.py, hubhttp.py: live packages go to the hub only in live mode; outcomes
are kept only in the git-ignored private folder; the acknowledgement carries the lesson and goes only after the files
are written; the committed ledger holds no detail. All sample data is invented; the token is fake."""
import contextlib, io, json, os, sys, subprocess, tempfile, threading, unittest, pathlib
from http.server import BaseHTTPRequestHandler, HTTPServer
HE = pathlib.Path(__file__).resolve().parents[1]
sys.path.insert(0, str(HE / "tools"))
import apcommon as C
import hubhttp
import hub_submissions as S
import hub_outcomes as O
import hub_lessons as L
import hub_progress as P

FAKE_TOKEN = "cpt1_FAKE_TOKEN_FOR_TESTS_ONLY"
REPORT = "# Last withdrawer is short-paid\nSAMPLE-REPORT-SECRET withdraw() rounds down in SampleVault.sol:88\n"
PROOF = "    [PASS] test_sample_last_withdrawer() SAMPLE-PROOF-SECRET\n"
SAMPLE = [
    {"package_key": "sample-lantern.c-01", "programme": "SAMPLE Lantern Vault", "platform": "SampleBounty", "bug_class": "rounding",
     "title": "Last withdrawer is short-paid in SampleVault", "summary": "withdraw() rounds down for the last holder", "outcome": "paid",
     "reason": None, "paid_usd": 2500, "amount_at_risk_usd": 48000, "sent_on": "2026-11-09", "outcome_on": "2026-12-05",
     "created_at": "2026-11-07T10:00:00.000Z", "report_text": REPORT, "proof_text": PROOF},
    {"package_key": "sample-reed.c-02", "programme": "SAMPLE Reed AMM", "platform": "OtherBounty", "bug_class": "oracle",
     "title": "Price read from one block in ReedPool.getSpot", "summary": "getSpot() uses a single-block price", "outcome": "rejected",
     "reason": "Known issue listed in the SAMPLE Reed AMM docs: ReedPool.getSpot is documented", "paid_usd": None, "amount_at_risk_usd": 9000,
     "sent_on": "2026-11-20", "outcome_on": "2026-12-04", "created_at": "2026-11-19T10:00:00.000Z", "report_text": REPORT, "proof_text": PROOF},
    {"package_key": "sample-willow.c-03", "programme": "SAMPLE Willow DAO", "platform": "SampleBounty", "bug_class": "governance",
     "title": "Vote weight counted twice in WillowGovernor", "summary": "delegate() after vote adds weight", "outcome": "not_sending",
     "reason": "Governance contracts are out of scope", "paid_usd": None, "amount_at_risk_usd": None, "sent_on": None, "outcome_on": "2026-12-01",
     "created_at": "2026-11-28T10:00:00.000Z", "report_text": REPORT, "proof_text": PROOF},
]
SENSITIVE = ["SAMPLE", "Lantern", "Reed", "Willow", "sample-", "withdraw", "getSpot", "Governor", "SampleVault", "ReedPool", "docs",
             "SECRET", ".sol", "c-01", "short-paid", FAKE_TOKEN]


class FakeHub:
    """stands in for hubhttp.call; records every call"""
    def __init__(self, feed=None, lessons=None, fail=None):
        self.feed, self.lessons, self.fail, self.calls, self.stored = list(feed or []), list(lessons or []), fail, [], {}

    def __call__(self, method, path, body=None, timeout=30):
        self.calls.append((method, path, body))
        if self.fail and self.fail in path: return False, "HTTP 503 down: sample"
        if path.endswith("/outcomes"): return True, {"items": [o for o in self.feed if o["package_key"] not in self.stored]}
        if path.endswith("/lessons"): return True, {"items": self.lessons}
        if path.endswith("/outcomes/ack"):
            got, already = [], []
            for it in body["items"]:
                (already if it["package_key"] in self.stored else got).append(it["package_key"])
                self.stored.setdefault(it["package_key"], it["lesson_text"])
            return True, {"acknowledged": got, "already": already}
        if path.endswith("/submissions"): return True, {"package_key": body["package_key"], "created": True, "status": "ready", "posts": 1}
        return False, "HTTP 404 not_found: sample"


@contextlib.contextmanager
def patched(fake):
    old = hubhttp.call; hubhttp.call = fake
    try: yield fake
    finally: hubhttp.call = old


def quiet(fn, *a):
    buf = io.StringIO()
    with contextlib.redirect_stdout(buf): r = fn(*a)
    return r, buf.getvalue()


class Ignored(unittest.TestCase):
    def test_private_folders_are_git_ignored(self):
        for rel in ("hunt-engine/autopilot/private-outcomes/sample-lantern.c-01.json", "hunt-engine/autopilot/private-outcomes/lessons.md",
                    "hunt-engine/bounties/packages/sample-lantern/c-01/REPORT.md"):
            r = subprocess.run(["git", "-C", str(C.ROOT), "check-ignore", "-q", rel])
            self.assertEqual(r.returncode, 0, f"{rel} must be git-ignored")
        self.assertEqual(O.PRIVATE, C.AP / "private-outcomes"); self.assertEqual(L.PRIVATE, O.PRIVATE)

    def test_nothing_private_is_tracked(self):
        out = subprocess.run(["git", "-C", str(C.ROOT), "ls-files", "hunt-engine/autopilot/private-outcomes", "hunt-engine/bounties/packages",
                              "hunt-library/outcomes"], capture_output=True, text=True).stdout
        self.assertEqual(out.strip(), "")

    def test_committed_ledger_is_detail_free(self):
        led = json.loads((C.AP / "outcome-ledger.json").read_text())
        self.assertEqual(set(led), {"_rule", "schema", "updated_on", "closed", "by_outcome", "paid_usd", "paid_usd_as_of_month", "by_bug_class", "rejection_reasons", "not_sent_reasons"})
        words = {w for w, _ in O.REASONS} | {"other"}
        self.assertTrue(set(led["rejection_reasons"]) <= words and set(led["not_sent_reasons"]) <= words)


class Outcomes(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.priv = pathlib.Path(self.tmp.name) / "private-outcomes"
        self.led = pathlib.Path(self.tmp.name) / "outcome-ledger.json"

    def tearDown(self): self.tmp.cleanup()

    def test_pull_writes_full_detail_privately_and_ledger_without_it(self):
        with patched(FakeHub(SAMPLE, lessons=[])) as hub:
            self.assertTrue(L.pull(self.priv)[0])
            ok, (n, new) = O.pull(self.priv)
            self.assertTrue(O.write_ledger(self.priv, self.led))
        self.assertEqual((n, new), (3, 3))
        rec = json.loads((self.priv / "sample-reed.c-02.json").read_text())
        self.assertEqual(rec["outcome"]["report_text"], REPORT); self.assertIsNone(rec["acked_at"])
        self.assertFalse(any(c[0] == "POST" for c in hub.calls), "pull alone never acknowledges")
        led = json.loads(self.led.read_text()); text = json.dumps(led)
        self.assertEqual(led["by_outcome"], {"paid": 1, "duplicate": 0, "rejected": 1, "not_sending": 1})
        self.assertEqual(led["paid_usd"], 2000); self.assertEqual(led["by_bug_class"]["oracle"]["rejected"], 1)
        self.assertEqual(led["rejection_reasons"], {"known issue": 1}); self.assertEqual(led["not_sent_reasons"], {"out of scope": 1})
        for s in SENSITIVE: self.assertNotIn(s, text, f"ledger leaks {s!r}")

    def test_ack_sends_lesson_only_after_records_are_written_and_is_idempotent(self):
        hub = FakeHub(SAMPLE, lessons=[])
        order = []
        real_write = C.write_json
        def spy(p, obj): order.append(("write", pathlib.Path(p).name)); real_write(p, obj)
        def call(m, path, body=None, timeout=30): order.append((m, path.rsplit("/", 1)[-1])); return hub(m, path, body)
        C.write_json = spy
        try:
            with patched(call):
                O.pull(self.priv)
                (self.priv / "sample-reed.c-02.json").write_text(json.dumps({**json.loads((self.priv / "sample-reed.c-02.json").read_text()), "lesson": "Our own lesson: check the known-issue list first."}))
                sent, already, why = O.ack(self.priv)
                again = O.ack(self.priv)
        finally:
            C.write_json = real_write
        self.assertEqual((sent, already, why), (3, 0, None)); self.assertEqual(again, (0, 0, None))
        first_ack = order.index(("POST", "ack"))
        self.assertTrue(all(("write", f"{o['package_key']}.json") in order[:first_ack] for o in SAMPLE))
        self.assertTrue(hub.stored["sample-reed.c-02"].startswith("Our own lesson: check the known-issue list first.\n\n" + L.TERMS_HEAD))   # 12 Dec: then the terms block
        self.assertIn("Reason given: Governance contracts are out of scope", hub.stored["sample-willow.c-03"])
        self.assertIn("Paid $2,500.00", hub.stored["sample-lantern.c-01"])
        self.assertIn("Not sent by TSK", hub.stored["sample-willow.c-03"])
        for k in hub.stored: self.assertIsNotNone(json.loads((self.priv / f"{k}.json").read_text())["acked_at"])
        # the hub answers a repeat as already; a record that lost its mark is marked again, never doubled
        rec = json.loads((self.priv / "sample-lantern.c-01.json").read_text()); rec["acked_at"] = None
        (self.priv / "sample-lantern.c-01.json").write_text(json.dumps(rec))
        with patched(hub): self.assertEqual(O.ack(self.priv), (0, 1, None))

    def test_failed_ack_marks_nothing(self):
        with patched(FakeHub(SAMPLE, fail="/ack")):
            O.pull(self.priv); sent, already, why = O.ack(self.priv)
        self.assertEqual((sent, already), (0, 0)); self.assertIn("503", why)
        for o in SAMPLE: self.assertIsNone(json.loads((self.priv / f"{o['package_key']}.json").read_text())["acked_at"])

    def test_ledger_waits_without_lessons_and_counts_each_package_once(self):
        with patched(FakeHub(SAMPLE)): O.pull(self.priv)
        self.assertFalse(O.write_ledger(self.priv, self.led)); self.assertFalse(self.led.exists())
        lessons = [{k: o[k] for k in ("package_key", "platform", "bug_class", "outcome", "reason", "paid_usd", "amount_at_risk_usd", "outcome_on")} | {"lesson_text": "x"} for o in SAMPLE]
        with patched(FakeHub([], lessons=lessons)): L.pull(self.priv)
        self.assertTrue(O.write_ledger(self.priv, self.led))
        self.assertEqual(json.loads(self.led.read_text())["closed"], 3)

    def test_main_fails_soft_and_prints_no_detail(self):
        with tempfile.TemporaryDirectory() as d:
            old = (O.PRIVATE, L.PRIVATE, O.LEDGER)
            O.PRIVATE = L.PRIVATE = pathlib.Path(d) / "p"; O.LEDGER = pathlib.Path(d) / "led.json"
            try:
                with patched(FakeHub(SAMPLE, lessons=[])): code, out = quiet(O.main, [])
                with patched(FakeHub(fail="/outcomes")): code2, out2 = quiet(O.main, ["pull"])
            finally:
                O.PRIVATE, L.PRIVATE, O.LEDGER = old
        self.assertEqual((code, code2), (0, 0)); self.assertIn("acknowledged: 3", out); self.assertIn("not pulled", out2)
        for s in ["SECRET", "Lantern", "withdraw", FAKE_TOKEN]: self.assertNotIn(s, out + out2)

    def test_generic_reasons(self):
        for text, word in [("Out of scope for this programme", "out of scope"), ("This is intended behaviour", "intended behaviour"),
                           ("Only the owner can call it", "trusted role"), ("The PoC does not reproduce", "not shown well enough"),
                           ("Low impact", "impact too low"), ("Something else entirely", "other"), (None, "other")]:
            self.assertEqual(O.generic_reason(text), word)
        self.assertEqual(O.safe_class("Bad Class!"), "other")

    def test_bad_key_from_hub_is_refused(self):
        with self.assertRaises(ValueError): O.record_path("../escape", self.priv)


class Lessons(unittest.TestCase):
    def test_pull_writes_json_and_md_privately(self):
        items = [{"package_key": "sample-reed.c-02", "platform": "OtherBounty", "bug_class": "oracle", "outcome": "rejected", "reason": "Known issue",
                  "paid_usd": None, "amount_at_risk_usd": 9000, "outcome_on": "2026-12-04", "lesson_text": "SAMPLE lesson: read the known issues."}]
        with tempfile.TemporaryDirectory() as d, patched(FakeHub(lessons=items)):
            ok, got = L.pull(pathlib.Path(d))
            md = (pathlib.Path(d) / "lessons.md").read_text()
            js = json.loads((pathlib.Path(d) / "lessons.json").read_text())
        self.assertTrue(ok); self.assertEqual(js["items"], [dict(i, origin="live") for i in items]); self.assertIn("SAMPLE lesson", md); self.assertIn("never commit", md)

    def test_fails_soft(self):
        with patched(FakeHub(fail="/lessons")):
            code, out = quiet(L.main, [])
        self.assertEqual(code, 0); self.assertIn("lessons not pulled", out)


def package(root, slug="sample-lantern", cid="C-01", mode="live", sent=False, stop=False):
    p = pathlib.Path(root) / slug / cid; p.mkdir(parents=True)
    C.write_json(p / "SEND.json", {"mode": mode, "send": "TSK only, by hand", "sent": sent})
    C.write_json(p / "claim.json", {"id": cid, "title": "Last withdrawer is short-paid", "bug_class": "Rounding", "amount_at_risk_usd": 48000})
    (p / "PROOF.md").write_text(PROOF)
    if stop: (p / "STOP.md").write_text("stopped")
    else: (p / "REPORT.md").write_text(REPORT)
    return p


class Submissions(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(); self.old = S.LP.check; S.LP.check = lambda pkg: []
        self.sel = {"items": [{"project": "SAMPLE Lantern Vault", "key": "sample-lantern", "program_id": "00000000-0000-4000-8000-000000000001"}]}

    def tearDown(self): S.LP.check = self.old; self.tmp.cleanup()

    def test_live_body(self):
        body, why = S.build(package(self.tmp.name), {"platform": "SampleBounty"}, mode_code=10, selected=self.sel)
        self.assertIsNone(why)
        self.assertEqual({k: body[k] for k in ("mode", "package_key", "programme", "platform", "bounty_program_id", "bug_class", "amount_at_risk_usd")},
                         {"mode": "live", "package_key": "sample-lantern.c-01", "programme": "SAMPLE Lantern Vault", "platform": "SampleBounty",
                          "bounty_program_id": "00000000-0000-4000-8000-000000000001", "bug_class": "rounding", "amount_at_risk_usd": 48000.0})
        self.assertEqual((body["report_text"], body["proof_text"]), (REPORT, PROOF))
        self.assertNotIn("SECRET", json.dumps(S.shown(body)))
        self.assertIsNone(body["run_key"])  # no --run: posted without a run key

    def test_run_key(self):
        # the run folder name, normalised exactly as hub_progress.py and hub_results.py do, so the hub can link package and run
        body, _ = S.build(package(self.tmp.name), {"run": "2026-12-10.SAMPLE Lantern"}, mode_code=10, selected=self.sel)
        self.assertEqual(body["run_key"], "2026-12-10.sample-lantern")
        self.assertEqual(S.run_key_of("2026-12-10.SAMPLE Lantern"), P.body_from(["--run", "2026-12-10.SAMPLE Lantern", "--stage", "seal", "--message", "m"])["run_key"])
        for bad in (None, "", "ab", "--"): self.assertIsNone(S.run_key_of(bad))

    def test_refusals(self):
        for code in (0, 2):
            self.assertIn("REFUSED", S.build(package(self.tmp.name, cid=f"P{code}"), mode_code=code, selected=self.sel)[1])
        self.assertIn("REFUSED", S.build(package(self.tmp.name, cid="X1", mode="practice"), mode_code=10, selected=self.sel)[1])
        self.assertIn("REFUSED", S.build(package(self.tmp.name, cid="X2", sent=True), mode_code=10, selected=self.sel)[1])
        self.assertIn("REFUSED", S.build(package(self.tmp.name, cid="X3", stop=True), mode_code=10, selected=self.sel)[1])
        S.LP.check = lambda pkg: ["pre-send: something"]
        self.assertIn("check found 1", S.build(package(self.tmp.name, cid="X4"), mode_code=10, selected=self.sel)[1])

    def test_main_refuses_in_practice_and_posts_in_live_without_printing_the_report(self):
        p = package(self.tmp.name)
        old_mode = S.MC.check
        try:
            S.MC.check = lambda m, t: (0, "mode: practice")
            with patched(FakeHub()) as hub: code, out = quiet(S.main, [str(p)])
            self.assertEqual(code, 2); self.assertIn("REFUSED", out); self.assertEqual(hub.calls, [])
            S.MC.check = lambda m, t: (10, "mode: live")
            with patched(FakeHub()) as hub: code, out = quiet(S.main, [str(p), "--platform", "SampleBounty", "--run", "2026-12-10.sample-lantern"])
            self.assertEqual(code, 0); self.assertIn("package posted", out); self.assertEqual(hub.calls[0][2]["report_text"], REPORT)
            self.assertEqual(hub.calls[0][2]["run_key"], "2026-12-10.sample-lantern")
            with patched(lambda *a, **k: (False, "HTTP 409 package_not_ready: sample")): code, out2 = quiet(S.main, [str(p)])
            self.assertEqual(code, 0); self.assertIn("already recorded", out2)
            with patched(FakeHub()): code, out3 = quiet(S.main, [str(p), "--dry"])
        finally:
            S.MC.check = old_mode
        for o in (out, out2, out3): self.assertNotIn("SECRET", o); self.assertNotIn(FAKE_TOKEN, o)

    def test_keys_and_classes(self):
        self.assertEqual(S.package_key("Sample Lantern", "C-01"), "sample-lantern.c-01")
        self.assertIsNone(S.package_key("", "a"))
        self.assertEqual(S.bug_class_of({"type": "Access Control"}), "access-control"); self.assertEqual(S.bug_class_of({}), "other")


class Http(unittest.TestCase):
    def test_token_and_body_never_come_back_in_a_reason(self):
        class H(BaseHTTPRequestHandler):
            def do_POST(self):
                n = int(self.headers.get("content-length") or 0); raw = self.rfile.read(n)
                out = json.dumps({"error": "invalid_body", "message": "too long", "echo": raw.decode(), "auth": self.headers.get("authorization")}).encode()
                self.send_response(400); self.send_header("content-type", "application/json"); self.end_headers(); self.wfile.write(out)
            def log_message(self, *a): pass
        srv = HTTPServer(("127.0.0.1", 0), H); t = threading.Thread(target=srv.serve_forever, daemon=True); t.start()
        env = {k: os.environ.get(k) for k in ("HUB_URL", "COUNCIL_API_URL", "COUNCIL_TOKEN", "NO_PROXY", "no_proxy")}
        os.environ.update(HUB_URL=f"http://127.0.0.1:{srv.server_port}", COUNCIL_TOKEN=FAKE_TOKEN, NO_PROXY="127.0.0.1", no_proxy="127.0.0.1")
        try:
            ok, why = hubhttp.call("POST", "/v1/council/participant/submissions", {"report_text": REPORT})
        finally:
            srv.shutdown(); srv.server_close()
            for k, v in env.items():
                if v is None: os.environ.pop(k, None)
                else: os.environ[k] = v
        self.assertFalse(ok); self.assertEqual(why, "HTTP 400 invalid_body: too long")
        self.assertNotIn(FAKE_TOKEN, why); self.assertNotIn("SECRET", why)

    def test_unset(self):
        env = {k: os.environ.pop(k, None) for k in ("HUB_URL", "COUNCIL_API_URL", "COUNCIL_TOKEN")}
        try: self.assertEqual(hubhttp.call("GET", "/x"), (False, "HUB_URL/COUNCIL_API_URL or COUNCIL_TOKEN is not set"))
        finally:
            for k, v in env.items():
                if v is not None: os.environ[k] = v


if __name__ == "__main__":
    unittest.main()
