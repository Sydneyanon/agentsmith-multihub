"""coverage_ledger.py and miss_breakdown.py: unturned stones are named; each judged bug is lost at exactly one step."""
import sys, json, tempfile, unittest, pathlib
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "tools"))
import coverage_ledger as CL
import miss_breakdown as MB

SOL = """// SPDX
interface IVault { function deposit(uint256 a) external; }
contract Vault {
    constructor(address a) {}
    /* function ghost() external {} */
    function deposit(uint256 a) external payable { _move(a); }
    function withdraw(
        uint256 a,
        address to
    ) public nonReentrant returns (uint256) { return a; }
    function preview(uint256 a) external view returns (uint256) { return a; }
    function _move(uint256 a) internal {}
    function withdraw(uint256 a) external {}
    receive() external payable {}
}
"""


class Coverage(unittest.TestCase):
    def setUp(self):
        self.d = pathlib.Path(tempfile.mkdtemp())
        (self.d / "src").mkdir(); (self.d / "src/Vault.sol").write_text(SOL)
        (self.d / "test").mkdir(); (self.d / "test/V.t.sol").write_text("contract T { function testX() external {} }")
        (self.d / "src/lib.rs").write_text("pub fn swap(e: Env) {}\nfn helper() {}\n")
        self.s = CL.stones_in(self.d)

    def test_stones(self):
        ids = [s["id"] for s in self.s]
        self.assertEqual(ids, ["src/Vault.sol::Vault.constructor", "src/Vault.sol::Vault.deposit", "src/Vault.sol::Vault.withdraw",
                               "src/Vault.sol::Vault.preview", "src/Vault.sol::Vault.withdraw#2", "src/Vault.sol::Vault.receive", "src/lib.rs::swap"])
        self.assertFalse(next(s for s in self.s if s["id"].endswith("preview"))["value"])

    def test_marks_and_status(self):
        probs = CL.apply_marks(self.s, [
            {"stone": "src/Vault.sol::Vault.deposit", "verdict": "claim", "claim_id": "A-01", "by": "A"},
            {"stone": "src/Vault.sol::Vault.withdraw", "verdict": "sound", "why": "looks fine", "by": "A"},
            {"stone": "src/Vault.sol::Vault.withdraw#2", "verdict": "sound", "why": "amount is capped by the caller's own balance before the transfer", "by": "B"},
            {"stone": "nope", "verdict": "sound", "why": "x" * 40},
            {"stone": "src/lib.rs::swap", "verdict": "claim"}])
        self.assertEqual(len(probs), 3)
        s = CL.summary(self.s)
        self.assertEqual(s["by_status"], {"claim": 1, "sound": 1, "out": 0, "unturned": 5})
        self.assertIn("src/Vault.sol::Vault.withdraw", s["unturned_value"]); self.assertEqual(s["unturned_view"], ["src/Vault.sol::Vault.preview"])


ROWS = [{"judged_id": "H-01", "severity": "High", "payout_usd": 900, "lost_at": "proven_judged_out", "claim_id": "A-01", "why": "ruled known issue",
         "decision": "ruled known", "decision_kind": "known_issue", "decided_by": "judge-opus", "reasoning": "related bullet", "would_have_kept": "same-root quote"},
        {"judged_id": "M-02", "severity": "Medium", "payout_usd": 100, "lost_at": "stone_unturned", "why": "nobody read sweep()"},
        {"judged_id": "M-03", "severity": "Medium", "payout_usd": 100, "lost_at": "caught", "claim_id": "B-02", "why": "PROBABLE"},
        {"claim_id": "C-09", "lost_at": "false_in_list", "why": "matched nothing"}]


class Misses(unittest.TestCase):
    def test_check(self):
        self.assertEqual(MB.check(ROWS, 3), [])
        self.assertTrue(MB.check(ROWS, 4))                                  # every judged bug needs a row
        self.assertTrue(MB.check(ROWS + [dict(ROWS[0])], None))              # listed twice
        self.assertTrue(MB.check([{"judged_id": "H", "severity": "High", "lost_at": "caught", "why": "x"}]))   # caught needs claim_id

    def test_ledger_and_steer(self):
        by = MB.fold(ROWS)
        rec = lambda unseen: {"run_id": "r", "grade_state": "graded", "counts_on_scorecard": unseen, "miss_breakdown": {"by_stage": by, "top_loss": "proven_judged_out"}}
        L = MB.build_ledger([rec(False)])
        self.assertEqual((L["top_loss"], L["unseen_top_loss"]), ("proven_judged_out", None)); self.assertIn("practice", L["top_loss_basis"])
        L = MB.build_ledger([rec(False), rec(True)])
        self.assertEqual(L["unseen"]["proven_judged_out"]["payout_usd"], 900); self.assertEqual(L["top_loss_basis"], "unseen runs")
        s = MB.steer(L, {"candidate": {"id": "RC-20261209-judge-reasons"}}, {"queue": []})
        self.assertEqual(s["aimed_at_it"], [{"id": "RC-20261209-judge-reasons", "state": "being tested"}]); self.assertTrue(s["next"].startswith("test first"))
        L["top_loss"] = "claimed_not_proven"
        self.assertTrue(MB.steer(L, {}, {"queue": []})["next"].startswith("propose"))

    def test_real_queue_targets(self):
        L = {"top_loss": "proven_judged_out", "top_loss_basis": "t"}
        s = MB.steer(L, MB.C.rules(), MB.C.load_json(MB.C.HE / "rule-proposals/QUEUE.json", {}))
        # TSK's register_first (12 Dec 2026) leads; the measured order follows for the rest
        q = MB.C.load_json(MB.C.HE / "rule-proposals/QUEUE.json", {}); pinned = q.get("register_first") or []
        self.assertEqual(s["register_order"][:len(pinned)], pinned)
        self.assertEqual([c for c in s["register_order"] if c not in pinned][:2], ["RC-20261210-certain-evidence", "RC-20261209-code-history"])
        self.assertIn("RC-20261209-objection-loop", [c for c in s["register_order"] if c not in pinned][:3])
        # TSK's information_first ids lead the comparison order; the rest keep the steered order
        first = q.get("information_first")
        self.assertEqual(s["information_order"][:len(first)], first)
        self.assertEqual(s["information_order"][len(first):], [c for c in s["register_order"] if c not in first])
        self.assertEqual(sorted(s["information_order"]), sorted(s["register_order"]))

    def test_information_first_ignores_unknown_and_changes_nothing_when_absent(self):
        L = {"top_loss": "proven_judged_out", "top_loss_basis": "t"}
        q = MB.C.load_json(MB.C.HE / "rule-proposals/QUEUE.json", {})
        q2 = dict(q); q2.pop("information_first", None)
        s = MB.steer(L, MB.C.rules(), q2)
        self.assertEqual(s["information_order"], s["register_order"])
        q3 = dict(q); q3["information_first"] = ["RC-nope"]
        self.assertEqual(MB.steer(L, MB.C.rules(), q3)["information_order"], s["register_order"])


if __name__ == "__main__":
    unittest.main()
