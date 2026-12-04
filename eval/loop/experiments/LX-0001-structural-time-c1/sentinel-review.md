VERDICT: confirmed-with-limits

# Sentinel review: LX-0001 (structural-time/c1 on SolidiFI Timestamp-Dependency)

Reviewer: Sentinel (independent). Date 2026-12-04. No repository file edited. Scratch work in
/tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/sentinel/ (rerun.json, probe.mts).
Not opened: SolidiFI results/, any other tool output, eval/heldout*, benchmark-b, adjudications, blind, dev-pool, usx-vs, specialist-probe answer key.
No Slither/solc/forge run. No network call.

```json
{
  "experiment": "LX-0001",
  "verdict": "confirmed-with-limits",
  "checks": {
    "1a_hashes_match_prereg_json": "pass",
    "1b_frozen_files_unchanged_since_76be631": "pass",
    "1c_registration_commit_on_origin": "pass (local remote-tracking ref only; no fetch performed)",
    "2a_grader_rerun_byte_identical": "pass",
    "2b_independent_decision_recompute": "pass",
    "3a_buglog_interpretation": "pass, with 7 mislocated log rows in 5 files",
    "3b_removeInjected_rebuild": "pass-with-defects (1 broken original: pair 46; residue lines in 12, 17, 18, 26, 46)",
    "3c_parse_problems_hidden": "minor (only fixed_46; no effect on verdict)",
    "3d_degenerate_rule_passes": "FAIL as a discriminating test: a one-token regex passes all six checks",
    "4_miss_classification": "done: misses are exactly the two templates without == or %",
    "5_claim_supported": "only narrowly; see section 5"
  },
  "metrics_reported": {"evaluable_pairs": 50, "detected_pairs": 50, "fixed_false_alarm_pairs": 0, "location_precision": 1.0,
    "injected_instances": 1381, "instances_hit": 876, "null_net": 40, "candidate_net": 50, "baseline_detected_pairs": 0},
  "metrics_recomputed_independently": {"evaluable_pairs": 50, "detected_pairs": 50, "fixed_false_alarm_pairs": 0,
    "candidate_lines": 876, "candidate_lines_in_range": 876, "precision": 1.0},
  "instances_by_template": {
    "T4 play(): startTime + 5 days == block.timestamp (4 lines)": {"n": 227, "hit": 227},
    "T5 play(): uint _vtime = block.timestamp; ... == _vtime (5 lines)": {"n": 362, "hit": 362},
    "T9 bug_tmstmp() payable: if (now % 15 == 0) transfer balance (9 lines)": {"n": 287, "hit": 287},
    "T3 view bug_tmstmp(): return block.timestamp >= 1546300800 (3 lines)": {"n": 255, "hit": 0},
    "T1 state variable: uint256 bugv_tmstmpN = block.timestamp (1 line)": {"n": 250, "hit": 0, "note": "4 of these log rows point at the wrong line"}
  },
  "degenerate_rules_under_frozen_decide()": {
    "D2 line contains 'now %' (regex, no parse)": {"detected_pairs": 48, "fixed_alarms": 0, "precision": 1.0, "net": 48, "passes_all_six_vs_real_N1_net_40": true},
    "D1 line has (now|block.timestamp|_vtime) and (==|%)": {"detected_pairs": 50, "fixed_alarms": 0, "precision": 1.0, "net": 50, "passes": true},
    "D3 line contains 'tmstmp' (label leak)": {"detected_pairs": 50, "fixed_alarms": 5, "precision": 0.998, "net": 45, "passes": true}
  }
}
```

## 1. Integrity: pass

- sha256 of all five files in prereg.json matches the working tree (prereg.md 0765e507..., dev-run.json 291c9392...,
  structural-time-c1.ts cec022ee..., structural-time-c1.test.ts cea40b92..., grade-structural-time.ts f84d8944...).
- HEAD = 76be63185585...; `git log 76be631..HEAD` touches none of them; `git diff 76be631` is empty for each; each file's only commit is 76be631; `git status` clean.
  prereg.json itself equals the committed blob.
- `git branch -r --contains 76be631` -> `origin/claude/brain-loop-1796403043`. This is the local remote-tracking ref; I did not fetch
  (no network), so I cannot independently prove the push time came before grading. Commit time 17:04:16 UTC; the result file mtime is 17:04:24, i.e. after the commit.
- Gap (not a failure for this run): prereg.json does not hash the code the frozen files import (`analysis/solidity/parser.ts`, `specialists.ts`).
  They are pinned only by the commit. Future registrations should hash them too, or record the commit as the pin explicitly.
- Candidate unit tests: `vitest run structural-time-c1.test.ts` -> 7/7 pass.
- eval/exposure.json line 200 reserves the SolidiFI corpus at 72ab2fc. Benchmark checkout is at 72ab2fc and clean.

## 2. Grader re-run: pass

- `npx tsx eval/loop/grade-structural-time.ts /var/tmp/solidifi/bench` (rc 0) output is byte-identical (`cmp`) to LX-0001-result.json.
- Independent recompute (own loop calling the candidate directly, own pair/precision arithmetic): 50 evaluable, 50 detected, 0 fixed alarms,
  876/876 candidate lines in range (precision 1.0). Against prereg §6: n >= 30 yes; 50 >= 25 yes; 0 <= 5 yes; 1.0 >= 0.8 yes;
  50 > baseline 0 yes; net 50 > N1 net 40 (50 detected - 10 fixed alarms) yes. Verdict "pass" is the correct output of the frozen rule.

## 3. Grader soundness

**3a BugLog interpretation (1-based start line, length in lines): correct.** Spot-checked 23 rows by eye in buggy_1, 7, 23 and all 1381 rows
by template matching: 1377 start on the first line of a complete snippet and end on its last line. Defects in SolidiFI's own logs:
- 4 one-line state-variable rows (buggy_12 x2, 18, 26) carry the same loc as another snippet injected at the same point, so they point at
  `address winner_...;` (inside the other snippet) instead of the real `bugv_tmstmp` line a few lines lower. Logs overlap there.
- 2 rows (buggy_17 lines 211/217, buggy_46 line 21) are one line late where the snippet was appended on the same line as original code
  (`string _tokenName = "AZ FundChain";  address winner_tmstmp26;`, `}address winner_tmstmp31;`).
None of these turns a miss into a hit or vice versa for c1 (the `==`/`%` line still falls inside the logged range in each case).

**3b removeInjected: sensible except for one broken original.** Residue `tmstmp` lines left in the rebuilt originals: 12 (2 state vars),
17 (2 `address winner_` declarations), 18 and 26 (state vars), 46 (`}address winner_tmstmp31;` and `function play_tmstmp31(uint startTime) public {`).
Pair 46's "original" is broken Solidity: an unclosed function swallows the rest of the file; the parser reports 1 unclosed `{` and finds
1 function instead of the expected 6. Its fixed-side false-alarm check is therefore not meaningful. A raw-text regex over all 50 rebuilt
originals finds no `==`/`%` combined with `now`/`block.timestamp`, so this does not change the result. Residue lines are timestamp reads in
state-variable initialisers, which c1 does not flag by design. Pair 31's unbalanced parentheses exist in the buggy file too (comments/strings), so they are harmless.

**3c Parse failures / "problems":** the grader ignores `problems` and only marks a pair non-evaluable if no contract parses. Across 100 files
the only problem is fixed_46 (above). No buggy file has a parse problem; every function the injection added was parsed. Nothing is hidden that changes the verdict.

**3d Could a trivial rule pass? Yes. This is the main limit.**
- The 50 originals contain zero timestamp `==`/`%` expressions. So the "quiet on the original" check (fixed alarms <= 10%) and the
  precision check (>= 0.8) cannot tell a real rule from a regex. They are vacuous on this axis.
- Through the frozen `decide()`: the regex "line contains `now %`" (no parse) gets 48/50 pairs, 0 alarms, precision 1.0, net 48 > 40, so it passes
  all six checks. "Line has a timestamp token and `==` or `%`" scores identically to c1 (50/0/1.0). Even "line contains `tmstmp`" (the injected name, a label leak) passes.
- The N1 keyword null is beaten only because 10 originals contain ordinary deadline uses of `now`/`block.timestamp`, which N1 flags and c1 ignores by design.
  That shows the operator filter (`==`/`%` vs comparisons) behaves as specified. It does not show more than that.
- The one non-trivial structural element the benchmark exercises is local taint (T5: `uint _vtime = block.timestamp; ... == _vtime`, 362 instances, all hit).
  A pure `block.timestamp ==` regex would miss those.

## 4. The 1381 injected instances

SolidiFI uses five fixed snippet templates for this class, repeated across the 50 files:

| Template | Lines | Instances | c1 hit |
|---|---|---|---|
| T5 `play_tmstmp`: `_vtime = block.timestamp; if (startTime + 5 days == _vtime)` | 5 | 362 | 362 |
| T9 `bug_tmstmp` payable: `if (now % 15 == 0) transfer(balance)` | 9 | 287 | 287 |
| T4 `play_tmstmp`: `if (startTime + 5 days == block.timestamp)` | 4 | 227 | 227 |
| T3 `bug_tmstmp` view: `return block.timestamp >= 1546300800` | 3 | 255 | 0 |
| T1 contract state var `uint256 bugv_tmstmpN = block.timestamp` | 1 | 250 | 0 |

Hits = 876, exactly every instance of the three templates that use `==` or `%`. The 505 misses are exactly the two templates without those operators.
T3 is excluded twice by the rule's stated design (`view`, and `>=` deadline). T1 is a state-variable initialiser outside any function, where it is
arguably not exploitable at all. The misses are the specified limitation, not bugs in the rule. Instance recall is 63.4% (876/1381); the pass rule
is pair-level and does not use instance recall.

## 5. Does the pass support "structural engine gained a time-manipulation capability"?

What it shows (DEMONSTRATED on this material):
- The candidate is implemented as specified and is deterministic. It finds 100% of the injected `==`/`%`-with-timestamp snippets at their exact lines,
  including through a one-step local copy. It raises nothing else in 50 real contracts (one original unevaluable).
- It ignores ordinary deadline comparisons in the originals, where the keyword null does not.
- The registration, freeze and grading sequence is intact and reproducible byte for byte.

What it does not show:
- That it is better than a regex. The benchmark is three fixed templates. The originals contain no `==`/`%` timestamp code, so specificity is untested.
  A `now %` grep passes the same preregistered rule. The pass is real but has low discriminating power.
- Anything about real-world SWC-116. The development run found 1 of 5 real time-manipulation cases (the others are deadline-style). On the dev set it also fired on 2 other-class
  contracts (one is a bad-randomness case where it is arguably right). Contamination is declared in §5. The SWC-116 snippets look like what the rule targets.
- "Capability" in a general sense. The engine gains detection of exact-time and timestamp-modulo patterns in public, state-changing functions. It does not detect
  deadline manipulation, view-function use, or timestamps reaching a decision through more than one assignment or through a callee.

Sign-off: yes, as "evaluated on unseen data (SolidiFI injected snippets, declared contaminated), pass under the preregistered rule, awaiting human approval".
The claim must be worded narrowly: "detects injected `==`/`%` block-timestamp patterns; not validated on real-world code; the benchmark could not
separate it from a regex". It is not evidence for VALIDATED status in general.

Recommendations for the owner (no action taken):
1. In future preregistrations, include a degenerate-regex null next to N1. Also include a specificity set that contains benign `==`/`%` timestamp uses, such as `% 1 days` bucketing.
2. Hash the imported parser/analyzer files in prereg.json, or record the commit as the pin.
3. Make the grader report `problems` and treat a fixed version with unclosed braces as non-evaluable (pair 46). For this run it would give 49 pairs, with the same verdict.
