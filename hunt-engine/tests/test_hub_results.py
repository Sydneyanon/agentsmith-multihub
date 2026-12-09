"""hub_results.py: the body for the hub's Results tab; live claims never leave; a failed post never stops a night."""
import json, os, sys, unittest, pathlib, tempfile
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "tools"))
import hub_results as H

REC = json.loads((pathlib.Path(__file__).resolve().parents[1] / "runs-index/records/2026-12-09-c4-2026-04-k2.json").read_text())
CL = [{"id": "A-01", "title": "x\ny", "list": "LEADS", "proof_replays": True, "matched": "H-12", "payout_usd": 10}, {"id": "Z", "title": "t", "list": "NOPE"}]


class T(unittest.TestCase):
    def test_graded_practice(self):
        b, note = H.body_from(REC, CL, 7, queue=[])
        self.assertIsNone(note)
        self.assertEqual((b["mode"], b["kind"], b["unseen"], b["judged_total"], b["caught_total"], b["harm_stated"]), ("practice", "past", False, 60, 10, 7))
        self.assertEqual(b["lists"]["LEADS"], {"count": 19, "matched": 10, "payout_usd": 5730})
        self.assertEqual(len(b["claims"]), 1); self.assertEqual(b["claims"][0]["title"], "x y")
        self.assertNotIn("rule_queue", b)

    def test_sealed_not_graded_hides_matches(self):
        r = json.loads(json.dumps(REC)); r.update(kind="shadow", grade_state="sealed-grade-due", counts_on_scorecard=False)
        r["dates"].update(graded=None, grade_due="2027-02-14")
        r["candidate_info"] = [{"candidate_id": "RC-20261209-repeat-rounds", "lists": {"CERTAIN": {"count": 1, "matched": 1}}, "tokens": 5}]
        r["dates"]["sealed"] = "2026-12-09"
        b, _ = H.body_from(r, CL, queue=[])
        self.assertEqual(b["sealed_at"], "2026-12-09T00:00:00Z")
        self.assertTrue(b["unseen"]); self.assertIsNone(b["graded_at"]); self.assertIsNone(b["caught_total"])
        self.assertIsNone(b["lists"]["LEADS"]["matched"]); self.assertIsNone(b["claims"][0]["matched"]); self.assertIsNone(b["claims"][0]["payout_usd"])
        self.assertEqual(b["arms"][0]["label"], "Repeat rounds"); self.assertTrue(b["arms"][0]["info_only"]); self.assertIsNone(b["arms"][0]["lists"]["CERTAIN"]["matched"])

    def test_breakdown_and_coverage(self):
        r = json.loads(json.dumps(REC)); z = {"bugs": 0, "highs": 0, "payout_usd": 0}
        r["miss_breakdown"] = {"by_stage": {**{s: dict(z) for s in __import__("miss_breakdown").STAGES}, "proven_judged_out": {"bugs": 10, "highs": 5, "payout_usd": 5730}}}
        r["coverage"] = {"stones": 80, "turned": 80, "unturned_value": 0}
        b, _ = H.body_from(r, None, queue=[])
        self.assertEqual(b["miss_breakdown"], [{"stage": "proven_judged_out", "label": "proven, then judged out", "bugs": 10, "highs": 5, "payout_usd": 5730}])
        self.assertEqual(b["coverage"]["stones"], 80)

    def test_live_claims_never_sent(self):
        r = json.loads(json.dumps(REC)); r.update(mode="live", kind="live")
        b, note = H.body_from(r, CL, queue=[])
        self.assertNotIn("claims", b); self.assertIn("unsubmitted", note)

    def test_queue_and_soft_failure(self):
        q = H.rule_queue()
        self.assertEqual(q[0]["status"], "testing")
        by = {x["id"]: x["status"] for x in q}
        self.assertEqual(by.get("RC-20261209-no-hints"), "needs_owner"); self.assertEqual(by.get("RC-20261209-code-history"), "waiting")
        old = {k: os.environ.pop(k, None) for k in ("HUB_URL", "COUNCIL_API_URL", "COUNCIL_TOKEN")}
        try:
            self.assertEqual(H.main(["/nonexistent.json"]), 0)
            f = tempfile.NamedTemporaryFile("w", suffix=".json", delete=False); json.dump(REC, f); f.close()
            self.assertEqual(H.main([f.name]), 0)
        finally:
            for k, v in old.items():
                if v is not None: os.environ[k] = v


if __name__ == "__main__":
    unittest.main()
