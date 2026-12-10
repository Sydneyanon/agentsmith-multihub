"""search_plan.py (A2): reviewers scale with code size, nobody gets more than the ceiling, every in-scope file is owned,
math gets its own owner, "Not done" areas are re-assigned to a fresh reviewer, and an uncovered run must say so first.
Synthetic code only."""
import json, shutil, sys, tempfile, unittest, pathlib, contextlib, io
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1] / "tools"))
import search_plan as SP


def sol_contract(name, n_fns, body_lines=8):
    out = [f"// SPDX-License-Identifier: MIT", f"contract {name} {{", "    uint256 x; // state"]
    for i in range(n_fns):
        out.append(f"    /// natspec for f{i}")
        out.append(f"    function f{i}(uint256 a) external returns (uint256) {{")
        out += [f"        x = x + a * {j};" for j in range(body_lines)]
        out.append("        return x;"); out.append("    }"); out.append("")
    out.append("}")
    return "\n".join(out) + "\n"


def sol_library(name, n_fns):
    out = [f"library {name} {{"]
    for i in range(n_fns):
        out += [f"    function g{i}(uint256 a, uint256 b) internal pure returns (uint256) {{", "        return (a * b) / 3;", "    }"]
    return "\n".join(out + ["}"]) + "\n"


class SearchPlan(unittest.TestCase):
    def setUp(self):
        self.d = pathlib.Path(tempfile.mkdtemp()); ws = self.d / "ws"
        (ws / "contracts/libraries").mkdir(parents=True); (ws / "contracts/types").mkdir()
        (ws / "contracts/Pool.sol").write_text(sol_contract("Pool", 330))          # about 3,600 code lines: must be cut
        (ws / "contracts/Tracker.sol").write_text(sol_contract("Tracker", 120))
        (ws / "contracts/Risk.sol").write_text(sol_library("RiskMath", 300))        # a pure library outside a lib folder
        (ws / "contracts/libraries/Math.sol").write_text(sol_library("Math", 50))
        (ws / "contracts/types/Packed.sol").write_text("type Packed is uint256;\nlibrary PackedLib {\n function a(Packed p) internal pure returns (uint256) { return Packed.unwrap(p) >> 8; }\n}\n")
        (ws / "contracts/Out.sol").write_text(sol_contract("Out", 5))              # not in scope
        self.scope = self.d / "scope.json"
        self.scope.write_text(json.dumps(["contracts/Pool.sol", "./contracts/Tracker.sol", "contracts/Risk.sol",
                                          "contracts/libraries/Math.sol", "contracts/types/Packed.sol"]))
        self.plan = self.d / "coverage/search-plan.json"; self.ws = ws

    def tearDown(self):
        shutil.rmtree(self.d)

    def q(self, *a):
        with contextlib.redirect_stdout(io.StringIO()) as o:
            rc = SP.main([str(x) for x in a])
        return rc, o.getvalue()

    def make(self, **kw):
        rc, _ = self.q("plan", self.ws, self.scope, self.plan, *sum(([f"--{k.replace('_', '-')}", str(v)] for k, v in kw.items()), []))
        self.assertEqual(rc, 0); return json.loads(self.plan.read_text())

    def test_ceiling_ownership_and_math(self):
        doc = self.make()
        self.assertEqual(doc["max_lines"], 2000)
        for r in doc["reviewers"]:
            self.assertLessEqual(r["lines"], 2000)
        owned = {a["file"] for a in doc["areas"] if a["owners"]}
        self.assertEqual(owned, set(SP.read_scope(self.scope)))                    # every in-scope file owned
        self.assertNotIn("contracts/Out.sol", owned)
        kinds = {f["file"]: f["kind"] for f in doc["files"]}
        for f in ("contracts/Risk.sol", "contracts/libraries/Math.sol", "contracts/types/Packed.sol"):
            self.assertEqual(kinds[f], "math")
        self.assertEqual(kinds["contracts/Pool.sol"], "general")
        by = {r["letter"]: r for r in doc["reviewers"]}
        for a in doc["areas"]:                                                      # math areas only with math owners
            self.assertTrue(all(by[o]["kind"] == ("math" if a["kind"] == "math" else "general") for o in a["owners"]))
        pool = [a for a in doc["areas"] if a["file"] == "contracts/Pool.sol"]
        self.assertGreaterEqual(len(pool), 2)                                       # a big file is cut into ranges
        self.assertEqual(pool[0]["from"], 1); self.assertEqual(sum(a["lines"] for a in pool), next(f["lines"] for f in doc["files"] if f["file"] == "contracts/Pool.sol"))
        letters = [r["letter"] for r in doc["reviewers"]]
        self.assertNotIn("C", letters); self.assertNotIn("D", letters)             # chain pair's folders
        self.assertEqual(len(doc["reviewers"]), doc["estimate"]["first_pass_reviewers"])

    def test_scales_with_size(self):
        small = self.make(max_lines=100000)
        self.assertEqual(len([r for r in small["reviewers"] if r["kind"] != "overlap"]), 2)   # one math + one general owner
        big = self.make(max_lines=1000)
        self.assertGreater(len(big["reviewers"]), len(self.make()["reviewers"]))
        for r in big["reviewers"]: self.assertLessEqual(r["lines"], 1000)

    def test_small_scope_keeps_two_readers(self):
        self.scope.write_text(json.dumps(["contracts/Tracker.sol"]))
        doc = self.make()
        self.assertEqual(len(doc["reviewers"]), 2)
        self.assertEqual(doc["reviewers"][1]["kind"], "overlap"); self.assertNotEqual(doc["reviewers"][0]["lens"], doc["reviewers"][1]["lens"])

    def test_not_done_is_reassigned_to_a_fresh_reviewer(self):
        doc = self.make(); rd = self.d / "review"
        math_r = next(r for r in doc["reviewers"] if r["kind"] == "math")
        for r in doc["reviewers"]:
            (rd / r["letter"]).mkdir(parents=True)
            if r is math_r: continue
            (rd / r["letter"] / "areas.json").write_text(json.dumps([{"area": a, "status": "done", "why": "read"} for a in r["areas"]]))
        first = math_r["areas"][0]; a0 = next(a for a in doc["areas"] if a["id"] == first)
        (rd / math_r["letter"] / "areas.json").write_text(json.dumps([{"area": a, "status": "done"} for a in math_r["areas"][1:]]))
        (rd / math_r["letter"] / "notes.md").write_text(f"- Not done (budget): {pathlib.Path(a0['file']).stem} numeric checks\n")
        self.assertIn("NOT COVERED", self.q("seal-check", self.plan)[1])
        rc, out = self.q("check", self.plan, rd, "--write", self.d / "reassign.json")
        self.assertEqual(rc, 1)
        new = json.loads((self.d / "reassign.json").read_text())
        self.assertEqual(new[0]["areas"], [first])
        self.assertNotIn(new[0]["letter"], {r["letter"] for r in doc["reviewers"]})   # fresh, never the first owner
        self.assertNotIn(new[0]["letter"], ("C", "D", "K", "P", "X"))
        self.assertIn(first, new[0]["brief"])
        self.assertEqual(self.q("seal-check", self.plan)[0], 1)
        summary = self.d / "summary.md"
        summary.write_text("Mode practice.\nPick: x\n")
        self.assertEqual(self.q("summary-check", self.plan, summary)[0], 1)
        summary.write_text(self.q("seal-check", self.plan)[1].splitlines()[0] + "\nMode practice.\n")
        self.assertEqual(self.q("summary-check", self.plan, summary)[0], 0)
        (rd / new[0]["letter"]).mkdir()
        (rd / new[0]["letter"] / "areas.json").write_text(json.dumps([{"area": first, "status": "done"}]))
        self.assertEqual(self.q("check", self.plan, rd)[0], 0)
        self.assertEqual(self.q("seal-check", self.plan)[0], 0)

    def test_missing_scope_file_fails(self):
        self.scope.write_text(json.dumps({"files": [{"file": "contracts/Pool.sol"}, {"file": "contracts/Gone.sol"}]}))
        rc, out = self.q("plan", self.ws, self.scope, self.plan)
        self.assertEqual(rc, 1); self.assertIn("Gone.sol", out)
        self.assertIn("Gone.sol (no owner)", self.q("seal-check", self.plan)[1])


if __name__ == "__main__":
    unittest.main()
