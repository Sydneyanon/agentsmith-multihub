"""Tests for the offline judge exam (hunt-engine/judge-exam): leak check, split by contest, scoring maths.
  python3 -m unittest discover -s hunt-engine/tests -v"""
import hashlib, json, math, re, sys, tempfile, unittest
from pathlib import Path

HE = Path(__file__).resolve().parents[1]
ROOT = HE.parent
JX = HE / "judge-exam"
sys.path.insert(0, str(JX))
import build_exam as B
import run_exam as R


def jl(p): return [json.loads(l) for l in Path(p).read_text().splitlines() if l.strip()]


def item(i, title="Withdraw sends shares to the caller instead of the receiver", body=None, **kw):
    body = body or "When a user withdraws on behalf of another account the vault sends the shares to msg.sender, so the receiver never gets them and the caller keeps them."
    return dict({"id": i, "platform": "Sherlock", "year": 2023, "title": title, "body": body}, **kw)


def keyrow(i, contest="2023-02-foo", outcome="valid", sev="Medium", **kw):
    return dict({"id": i, "contest": contest, "outcome": outcome, "severity_final": sev if outcome == "valid" else None,
                 "source_url": f"https://github.com/sherlock-audit/{contest}-judging/issues/1", "finding_id": "M-01",
                 "judge_quote": None, "split": "test", "stratum": "core-balanced", "reason_class": "x", "platform": "Sherlock", "year": 2023}, **kw)


class LeakCheck(unittest.TestCase):
    def test_clean_synthetic_set_passes(self):
        self.assertEqual(B.leak_check([item("A"), item("B", title="Fee is charged twice on partial fills")], [keyrow("A"), keyrow("B")]), [])

    def test_outcome_word_in_input_fails(self):
        for words in ("The lead judge marked this invalid", "Escalate: this should be valid", "duplicate of #12",
                      "Found by alice, bob", "Severity: High", "[H-02] something", "sponsor confirmed", "Low/Info"):
            with self.subTest(words=words):
                p = B.leak_check([item("A", body=item("A")["body"] + " " + words)], [keyrow("A")])
                self.assertTrue(p, words)

    def test_key_field_in_input_fails(self):
        e = item("A"); e["severity_final"] = "Medium"
        self.assertTrue(any("not allowed" in x or "key field" in x for x in B.leak_check([e], [keyrow("A")])))
        e = item("A"); e["outcome"] = "valid"
        self.assertTrue(B.leak_check([e], [keyrow("A")]))

    def test_contest_or_url_in_input_fails(self):
        p = B.leak_check([item("A", body=item("A")["body"] + " see 2023-02-foo repo")], [keyrow("A")])
        self.assertTrue(any("contest" in x for x in p))

    def test_finding_id_in_input_fails(self):
        self.assertTrue(B.leak_check([item("A", title="M-01 withdraw sends shares to the caller")], [keyrow("A")]))

    def test_judge_comment_outcome_words_fail(self):
        k = keyrow("A", judge_quote="Planning to reject the escalation; this stays a medium")
        e = item("A", body=item("A")["body"] + " The impact is medium for every user.")
        self.assertTrue(any("judge's comment" in x for x in B.leak_check([e], [k])))

    def test_ids_must_pair(self):
        self.assertTrue(B.leak_check([item("A")], [keyrow("B")]))

    def test_link_redaction_hides_repository(self):
        t = B.redact_links("see https://github.com/sherlock-audit/2023-02-foo/blob/main/src/Vault.sol#L10 here")
        self.assertNotIn("2023-02-foo", t); self.assertIn("<link Vault.sol#L10>", t)

    def test_frozen_exam_is_clean(self):
        exam, key = jl(JX / "exam.jsonl"), jl(JX / "key.jsonl")
        self.assertEqual(B.leak_check(exam, key), [])
        for e in exam: self.assertEqual(set(e), B.INPUT_KEYS)

    def test_prompt_files_carry_no_key(self):
        with tempfile.TemporaryDirectory() as d:
            class A: pass
            a = A(); a.judge_prompt = str(HE / "prompts/07-gate-judge-v4.md"); a.label = "t"; a.out = d; a.split = "test"
            a.sample = 12; a.seed = 3; a.skip_done = []; a.models = ["opus", "fable"]
            self.assertEqual(R.prepare(a), 0)
            key = {k["id"]: k for k in jl(JX / "key.jsonl")}
            files = sorted(Path(d, "prompts").glob("*.md"))
            self.assertEqual(len(files), 12)
            for f in files:
                t = f.read_text(); k = key[f.stem]
                self.assertNotIn(k["contest"], t); self.assertNotIn(k["source_url"] or "@@", t)
                self.assertNotIn('"severity_final"', t); self.assertNotIn('"outcome"', t)
            man = json.loads(Path(d, "manifest.json").read_text())
            self.assertEqual(sorted(man["items"]), sorted(f.stem for f in files))


class SplitByContest(unittest.TestCase):
    def test_forced_dev_and_deterministic(self):
        tuned = ["2023-01-ajna", "2024-08-phi"]
        cs = ["2023-01-ajna", "2023-04-ajna", "2024-08-phi", "2024-08-phil-protocol", "2022-11-foo", "2023-02-bar", "2025-07-cap", "2022-11-float-capital"]
        s1, f1 = B.assign_split(cs, tuned, seed=1); s2, f2 = B.assign_split(list(reversed(cs)), tuned, seed=1)
        self.assertEqual(s1, s2)
        for c in ("2023-01-ajna", "2023-04-ajna", "2024-08-phi", "2025-07-cap"): self.assertEqual(s1[c], "dev", c)
        self.assertNotIn("2024-08-phil-protocol", f1)          # short names match exactly, not as a prefix
        self.assertNotIn("2022-11-float-capital", f1)          # practice word 'cap' is a whole word
        # adding a contest never moves another one
        s3, _ = B.assign_split(cs + ["2023-09-new"], tuned, seed=1)
        self.assertEqual({c: s3[c] for c in cs}, s1)

    def test_frozen_key_split_is_by_contest(self):
        key = jl(JX / "key.jsonl"); sp = json.loads((JX / "split.json").read_text())
        by_c = {}
        for k in key: by_c.setdefault(k["contest"], set()).add(k["split"])
        self.assertTrue(all(len(v) == 1 for v in by_c.values()))
        self.assertEqual(sorted(sp["item_ids"]["test"]), sorted(k["id"] for k in key if k["split"] == "test"))
        self.assertEqual(sorted(sp["item_ids"]["dev"]), sorted(k["id"] for k in key if k["split"] == "dev"))
        self.assertTrue(set(sp["dev"]).isdisjoint(sp["test"]))

    def test_every_tuned_on_contest_is_dev(self):
        key = jl(JX / "key.jsonl"); tuned = B.tuned_on_names()
        self.assertIn("2023-01-ajna", tuned)
        # AMENDMENT-2026-12-12.json: items withdrawn from the test split after the freeze count as dev (frozen files unedited)
        gone = {w["id"] for f in sorted(JX.glob("AMENDMENT-*.json")) for w in json.loads(f.read_text()).get("withdrawn_from_test", [])}
        for k in key:
            if k["id"] in gone: continue
            if B.forced_dev_reason(k["contest"], tuned): self.assertEqual(k["split"], "dev", k["contest"])
            if k["split"] == "test":
                self.assertFalse(any(B.norm(t) == B.norm(k["contest"]) for t in tuned))

    def test_exclusions_hold(self):
        hold = json.loads((ROOT / "hunt-library/holdout/HOLDOUT.json").read_text())
        for h in hold["holdout"]:
            first = re.findall(r"[a-z0-9]+", h["contest"].lower())[0]
            self.assertTrue(any(first in w or w in first for w in B.HOLDOUT_WORDS), h["contest"])
        for k in jl(JX / "key.jsonl"):
            c = k["contest"].lower()
            self.assertLessEqual(k["end_date"], "2025-12-31")
            self.assertNotIn("usx", c); self.assertNotIn("althea", c); self.assertNotIn("ramses", c)
            self.assertIsNone(B.excluded_reason(c), c)


class Scoring(unittest.TestCase):
    def test_wilson_and_mcnemar(self):
        lo, hi = R.wilson(5, 20)
        self.assertAlmostEqual(lo, 0.1119, places=3); self.assertAlmostEqual(hi, 0.4687, places=3)
        self.assertEqual(R.wilson(0, 0), [None, None])
        self.assertAlmostEqual(R.binom_tail_ge(3, 4), 5 / 16)
        self.assertAlmostEqual(R.binom_tail_ge(0, 0), 1.0)
        self.assertAlmostEqual(R.binom_tail_ge(10, 10), 1 / 1024)

    def test_ruling_mapping(self):
        self.assertTrue(R.ruling({"c5": {"verdict": "VALID", "severity": "High"}})["accepted"])
        self.assertTrue(R.ruling({"c5": {"verdict": "valid", "severity": None}})["accepted"])
        self.assertFalse(R.ruling({"c5": {"verdict": "VALID", "severity": "Low"}})["accepted"])     # QA downgrade
        self.assertFalse(R.ruling({"c5": {"verdict": "CANNOT TELL", "severity": "Medium"}})["accepted"])
        self.assertFalse(R.ruling({"c5": {"verdict": "INVALID", "severity": "Medium", "ground": "known-issue"}})["accepted"])
        self.assertFalse(R.ruling(None)["accepted"])
        self.assertEqual(R.parse_answer('```json\n{"id": "A", "c5": {"verdict": "VALID"}}\n```')["id"], "A")
        self.assertEqual(R.parse_answer('Here: {"id": "A"} done')["id"], "A")
        self.assertIsNone(R.parse_answer("no json"))

    def test_metrics_tiny_set(self):
        key = {"a": {"outcome": "valid"}, "b": {"outcome": "valid"}, "c": {"outcome": "rejected"}, "d": {"outcome": "rejected"}}
        m = R.metrics({"a": True, "b": False, "c": True, "d": False}, key, list(key))
        self.assertEqual((m["false_reject"]["k"], m["false_reject"]["n"]), (1, 2))
        self.assertEqual((m["false_accept"]["k"], m["false_accept"]["n"]), (1, 2))
        self.assertEqual(m["agreement_valid_invalid"]["rate"], 0.5)

    def test_panel_one_valid_puts_forward(self):
        bm = {"opus": {"x": {"accepted": True, "verdict": "VALID"}}, "fable": {"x": {"accepted": False, "verdict": "INVALID"}}}
        p = R.panel(bm, "x"); self.assertTrue(p["accepted"]); self.assertFalse(p["both"])
        bm["fable"]["x"] = None; self.assertIsNone(R.panel(bm, "x"))

    def _key(self, nv, nr):
        key = {}
        for j in range(nv): key[f"v{j}"] = {"outcome": "valid", "contest": f"c{j % 7}"}
        for j in range(nr): key[f"r{j}"] = {"outcome": "rejected", "contest": f"c{j % 7}"}
        return key

    def test_decide_pass(self):
        key = self._key(100, 100); ids = sorted(key)
        cur = {i: (key[i]["outcome"] == "valid" and int(i[1:]) >= 40) or (key[i]["outcome"] == "rejected" and int(i[1:]) < 20) for i in ids}
        cand = {i: (key[i]["outcome"] == "valid" and int(i[1:]) >= 10) or (key[i]["outcome"] == "rejected" and int(i[1:]) < 20) for i in ids}
        res = R.decide(cur, cand, key, ids, {"opus": (cur, cand), "fable": (cur, cand)})
        self.assertEqual(res["false_reject"]["candidate_fixes"], 30); self.assertEqual(res["false_reject"]["candidate_breaks"], 0)
        self.assertAlmostEqual(res["false_reject"]["current"], 0.40); self.assertAlmostEqual(res["false_reject"]["candidate"], 0.10)
        self.assertEqual(res["outcome"], "PASS")

    def test_decide_fa_higher_is_not_pass(self):
        key = self._key(100, 100); ids = sorted(key)
        cur = {i: (key[i]["outcome"] == "valid" and int(i[1:]) >= 40) for i in ids}
        cand = {i: (key[i]["outcome"] == "valid" and int(i[1:]) >= 10) or (key[i]["outcome"] == "rejected" and int(i[1:]) < 5) for i in ids}
        res = R.decide(cur, cand, key, ids, {"opus": (cur, cand)})
        self.assertNotEqual(res["outcome"], "PASS")

    def test_decide_worse(self):
        key = self._key(100, 100); ids = sorted(key)
        cur = {i: key[i]["outcome"] == "valid" for i in ids}
        cand = {i: key[i]["outcome"] == "valid" and int(i[1:]) >= 30 for i in ids}
        self.assertEqual(R.decide(cur, cand, key, ids, {"opus": (cur, cand)})["outcome"], "WORSE")

    def test_decide_one_model_worse_blocks_pass(self):
        key = self._key(100, 100); ids = sorted(key)
        cur = {i: (key[i]["outcome"] == "valid" and int(i[1:]) >= 40) for i in ids}
        cand = {i: (key[i]["outcome"] == "valid" and int(i[1:]) >= 10) for i in ids}
        bad = {i: (key[i]["outcome"] == "valid" and int(i[1:]) >= 60) for i in ids}
        self.assertNotEqual(R.decide(cur, cand, key, ids, {"opus": (cur, cand), "fable": (cur, bad)})["outcome"], "PASS")


class Frozen(unittest.TestCase):
    def test_prereg_hashes_match(self):
        h = json.loads((JX / "PREREG-HASHES.json").read_text())
        for name, want in h["files"].items():
            with self.subTest(file=name):
                self.assertEqual(hashlib.sha256((JX / name).read_bytes()).hexdigest(), want)


if __name__ == "__main__":
    unittest.main()
