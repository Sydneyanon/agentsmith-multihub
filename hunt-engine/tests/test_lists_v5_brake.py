import importlib.util, unittest
from pathlib import Path
P = Path(__file__).resolve().parents[1] / "rule-proposals/RC-20261212-precision-brake/lists_v5_brake.py"
spec = importlib.util.spec_from_file_location("brake", P); B = importlib.util.module_from_spec(spec); spec.loader.exec_module(B)


def j(v="VALID", sev="Medium", border=False, amount="5 ETH", line="src/Pool.sol:10", shows="loss_of_funds"):
    return {"c1": {"verdict": "PASS", "amount": amount, "test_shows": shows}, "c2": {"verdict": "PASS"},
            "c5": {"verdict": v, "severity": sev, "severity_borderline": border, "code_line": line}}


class Brake(unittest.TestCase):
    S = ["src/Pool.sol"]
    def one(self, **c): return B.sort_one({"id": "x", "harm": "asserted", **c}, self.S)
    def test_certain(self): self.assertEqual(self.one(opus=j(), fable=j()), ("CERTAIN", None))
    def test_one_valid_goes_to_review_not_away(self):
        self.assertEqual(self.one(opus=j(), fable=j("INVALID")), ("REVIEW", "second_valid"))
    def test_no_valid_is_lead(self): self.assertEqual(self.one(opus=j("INVALID"), fable=j("CANNOT TELL"))[0], "LEADS")
    def test_range_without_exact_amount_is_enough(self):
        self.assertEqual(B.sort_one({"id": "x", "harm": "not_shown", "opus": j(amount="1-3% of pool"), "fable": j(amount="up to 2 ETH")}, self.S)[0], "CERTAIN")
    def test_no_impact_goes_to_review(self):
        self.assertEqual(B.sort_one({"id": "x", "harm": "not_shown", "opus": j(amount="none"), "fable": j(amount="")}, self.S), ("REVIEW", "impact"))
    def test_scope_disagreement(self): self.assertEqual(self.one(opus=j(), fable=j(line="lib/Other.sol:3")), ("REVIEW", "scope"))
    def test_severity_split_is_probable(self): self.assertEqual(self.one(opus=j(sev="High"), fable=j()), ("PROBABLE", "severity"))
    def test_eligibility_note_is_probable(self): self.assertEqual(self.one(opus=j(), fable=j(), eligibility_note="bot"), ("PROBABLE", "eligibility_note"))


if __name__ == "__main__": unittest.main()
