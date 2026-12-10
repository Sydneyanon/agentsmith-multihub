"""carry_forward.py (A1): every tested, sketched or breach-flagged item is carried to the prove step; a judge's breach
ruling re-opens a drop once; every drop is in the ledger; nothing is placed on a list. Synthetic data only."""
import json, shutil, sys, tempfile, unittest, pathlib, contextlib, io
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "tools"))
import carry_forward as CF

SEEN_A = [
    {"id": "A-S01", "title": "fee is zero on the settle path", "where": "Pool.settle", "why": "Parameter-dependent: fee constant is 0 today."},
    {"id": "A-S02", "title": "natspec says max(a-b,1), code takes max(1.2a,b)", "where": "Risk.req", "why": "Tested (AS02.t.sol test_req): 1.2e20 vs docs 1. Over-conservative, Low/QA."},
    {"id": "A-S03", "title": "fee oracle stale", "where": "Oracle.read", "reason_code": "known-issue",
     "evidence": "README known issues: \"the fee oracle may be stale for one block\""},
    {"id": "A-S04", "title": "V12 says rounding", "where": "Vault.mint", "reason_code": "known-issue", "evidence": "V12 report lists it"},
    {"id": "A-S05", "title": "credit assigned with = not +=", "where": "Risk.credits", "why": "conservative", "proof_sketch": "two width-0 longs; credit counted once"},
    {"id": "A-01", "title": "already a claim", "where": "x", "why": "Tested"},
]
DROPPED_B = [
    {"title": "self-dispatch extracts value", "where": "Pool.dispatchFrom", "reason": "Reasoned: bonus equals third-party bonus. Not tested."},
    {"title": "duplicate ids accepted", "where": "Math.noDup", "reason": "did-not-replay. observed: [1,2,1] and [1,3,3] are rejected"},
    {"title": "last closer pays shortfall", "where": "CT.close", "reason": "did-not-replay. observed: close reverted with Underflow for the last closer"},
    {"title": "safe mode index 0 only", "where": "Pool.solvency", "reason": "sound: utilization is a max over all positions, so index 0 covers all"},
]


class CarryForward(unittest.TestCase):
    def setUp(self):
        self.h = pathlib.Path(tempfile.mkdtemp())
        (self.h / "seen-a.json").write_text(json.dumps(SEEN_A))
        (self.h / "dropped-b.json").write_text(json.dumps(DROPPED_B))
        (self.h / "claims-a.json").write_text(json.dumps([{"id": "A-01", "title": "already a claim"}]))
        (self.h / "notes-b.md").write_text("# notes\n- B-S01: tested, dust\n- sound: guard covers every argument\n- admin config, not tested\n")
        (self.h / "flags-chain.json").write_text(json.dumps([{"id": "B-D04", "by": "chain C", "why": "argued away; utilization max not checked for safe mode"}]))

    def tearDown(self):
        shutil.rmtree(self.h)

    def run_(self, *a):
        with contextlib.redirect_stdout(io.StringIO()):
            return CF.main(list(a))

    def ledger(self):
        return {r["item"]: r for r in json.loads((self.h / "drop-ledger.json").read_text())["rows"]}

    def test_carry_rules(self):
        self.assertEqual(self.run_("carry", str(self.h)), 0)
        L = self.ledger()
        self.assertTrue(L["A-S01"]["carried"])                      # "needs a setting" with no test: carried for a test
        self.assertTrue(L["A-S02"]["carried"])                      # passing test filed as QA: carried as a claim to replay
        self.assertFalse(L["A-S03"]["carried"]); self.assertIn("known-issue", L["A-S03"]["allowed_drop"])
        self.assertTrue(L["A-S04"]["carried"])                      # a tool's list is not a known-issues source
        self.assertTrue(L["A-S05"]["carried"])                      # proof sketch written
        self.assertFalse(L["A-01"]["carried"])                      # already a claim: listed, not carried twice
        self.assertTrue(L["B-D01"]["carried"])                      # dropped by argument, no test
        self.assertFalse(L["B-D02"]["carried"])                     # did-not-replay, correct behaviour observed
        self.assertTrue(L["B-D03"]["carried"])                      # did-not-replay but a wrong behaviour observed
        self.assertTrue(L["B-D04"]["carried"]); self.assertIn("chain C", L["B-D04"]["carried_why"])   # flagged by the chain step
        notes = [k for k in L if k.startswith("N-")]
        self.assertEqual(len(notes), 1)                             # only the dismissing bullet, not the id'd or sound ones
        q = {x["id"]: x for x in json.loads((self.h / "to-prove.json").read_text())["items"]}
        self.assertNotIn("A-01", q)
        self.assertEqual(q["A-S02"]["needs"], "replay"); self.assertEqual(q["A-S01"]["needs"], "test")
        for r in L.values():                                         # every row says who dropped it and why
            self.assertTrue(r["dropped_by"]); self.assertIn("reopened_after_gate", r)

    def test_carried_items_become_claims_only_when_their_test_replays(self):
        self.run_("carry", str(self.h))
        self.assertEqual(self.run_("status", str(self.h)), 1)       # the gate may not start with carried items open
        self.assertEqual(self.run_("record", str(self.h), "A-S02", "replayed"), 1)                         # needs the test
        self.assertEqual(self.run_("record", str(self.h), "A-S02", "replayed", "--test", "AS02.t.sol::test_req"), 0)
        self.assertEqual(self.run_("record", str(self.h), "A-S01", "did-not-replay"), 1)                   # needs observed
        self.assertEqual(self.run_("record", str(self.h), "A-S01", "did-not-replay", "--observed", "fee stays 0 and burn pays nothing"), 0)
        cc = json.loads((self.h / "claims-carried.json").read_text())
        self.assertEqual([c["id"] for c in cc], ["A-S02"])          # only the replayed one is a claim
        self.assertEqual(cc[0]["tier"], "judge's call")
        self.assertNotIn("list", cc[0])                             # the tool never places a claim on a list
        q = {x["id"]: x for x in json.loads((self.h / "to-prove.json").read_text())["items"]}
        self.assertEqual(q["A-S01"]["outcome"], "lead-with-observation")
        self.assertEqual(self.ledger()["A-S02"]["outcome"], "replayed")

    def finish_prove(self):
        for x in json.loads((self.h / "to-prove.json").read_text())["items"]:
            self.run_("record", str(self.h), x["id"], "did-not-replay", "--observed", "none: correct behaviour")

    def test_after_gate_reopens_breach_once(self):
        self.run_("carry", str(self.h))
        lists = {"drop_rulings": {"B-D02": {"opus": "lead-breach", "fable": "drop-stands"}},
                 "note_rulings": {"A-S0..A-S03": {"opus": "no-oddity"}, "C-S01..C-S02": {"opus": "lead-breach", "fable": "lead-with-observation"},
                                  "A-S03": {"opus": "drop-stands", "fable": "drop-stands"}}, "reopened_drops": {}}
        (self.h / "lists.json").write_text(json.dumps(lists))
        self.assertEqual(self.run_("after-gate", str(self.h), str(self.h / "lists.json")), 2)   # refused: prove step not finished
        self.finish_prove()
        self.assertEqual(self.run_("after-gate", str(self.h), str(self.h / "lists.json")), 1)
        reo = {x["id"] for x in json.loads((self.h / "claims-reopened.json").read_text())["items"]}
        self.assertEqual(reo, {"B-D02", "C-S01", "C-S02"})          # one judge's breach is enough; ranges expanded
        self.assertNotIn("A-S03", reo)
        L = self.ledger(); self.assertTrue(L["B-D02"]["reopened_after_gate"])
        for i in reo:
            self.run_("record", str(self.h), i, "did-not-replay", "--observed", "none: correct behaviour")
        ro = json.loads((self.h / "claims-reopened.json").read_text())["items"]
        self.assertTrue(all(x.get("outcome") for x in ro))          # the re-opened entry gets the outcome, not only the carried one
        self.assertEqual(self.run_("after-gate", str(self.h), str(self.h / "lists.json")), 0)   # a second breach ruling does not loop
        self.assertIn("stays a lead", self.ledger()["B-D02"]["after_gate_note"])
        self.assertEqual(len(json.loads((self.h / "claims-reopened.json").read_text())["items"]), 3)

    def test_raw_verdict_files_and_gated_claims(self):
        self.run_("carry", str(self.h)); self.finish_prove()
        self.run_("record", str(self.h), "A-S02", "replayed", "--test", "AS02.t.sol::test_req")
        v = {"drops": [{"id": "B-D01", "v4_ruling": "lead-breach"}], "notes": [{"id": "A-S02", "v4_ruling": "lead-breach"}]}
        (self.h / "current-opus.json").write_text(json.dumps(v))
        self.run_("after-gate", str(self.h), str(self.h / "current-opus.json"))
        reo = {x["id"] for x in json.loads((self.h / "claims-reopened.json").read_text())["items"]}
        self.assertEqual(reo, {"B-D01"})                            # A-S02 is already a gated claim: not re-opened


if __name__ == "__main__":
    unittest.main()
