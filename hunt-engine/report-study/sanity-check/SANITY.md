# Sanity check of the writer (NOT a test)

Six proven claims with replayed tests from committed practice runs: Cap (Sherlock, Solidity) A-C01 [matched M-03],
C-01 [matched M-01], A-C02 [unmatched]; MANTRA (Code4rena, Rust) A-10 [matched H-02, claimed Medium], A-12 [matched M-02],
A-13 [unmatched]. Writer: `prompts/07-write-report.md` (renumbered `prompts/08-write-report.md` on 9 Dec 2026; the text sent is the one at commit ed8b3cd), one Opus agent. Readers: one Opus, one Fable (models passed
explicitly), one file each, no tools besides reading it, no internet, never told which report is ours. Each set = our
report + two real Medium winning reports of the same platform, drawn at random (seeded) from the study corpus (Sherlock
2024-25 Solidity; Code4rena Rust), author lines removed, order shuffled. Key sealed in commit 267736a before any reply.

## Writer
- 5 packages written, 1 stopped. **A-13 STOPPED** (stop rule): the test shows one 1e21 emergency unlock fails, but the
  code allows splitting the position and the test shows a 3e20 position unlocks, so "funds locked" is not proven. A-13
  was one of the two unmatched claims. The other unmatched claim (A-C02) was written.
- Left out because the test did not back it: "bad debt for cUSD holders" (A-C01), loss to cUSD holders and liquidators
  (C-01), "honest creators are rejected" (A-10). A-10 was kept at Medium although the judges paid it as High.
- Gaps the writer flagged: Cap replay logs hold the command only, so no output lines could be pasted (A-C02's figures
  are worked from code constants and must be replaced by the real -vv output before sending); A-C01 and A-10 rely on
  self-written mocks of an outside dependency, which TSK must check against the real Symbiotic / chain behaviour.

## Scores (0-10, rubric in reader-instructions.md)
| Set | Claim | Ours: Opus | Ours: Fable | Real reports: Opus | Real: Fable | Picked: Opus / Fable |
|---|---|---|---|---|---|---|
| 1 | A-C01 | 8.25 | 8.75 | 4.0, 6.0 | 4.5, 6.0 | ours / ours |
| 2 | A-C02 | 9.75 | 8.75 | 3.75, 1.25 | 4.0, 2.0 | ours / ours |
| 3 | C-01 | 9.5 | 9.0 | 3.0, 3.5 | 3.0, 4.0 | ours / ours |
| 4 | A-10 | 9.25 | 10.0 | 4.75, 1.75 | 4.25, 1.75 | ours / ours |
| 5 | A-12 | 10.0 | 9.5 | 3.5, 4.5 | 3.0, 3.75 | ours / ours |
| mean | | 9.35 | 9.2 | 3.6 | 3.6 | 5/5, 5/5 |

## Read this before believing the table
1. **Circular.** The rubric was built from the same features the writer was told to produce, and the readers scored with
   that rubric. Ours is optimised for the yardstick; the real reports were not.
2. **The real reports were winners anyway**, at 1.25-6 on this rubric: they won against duplicates of the same bug,
   not against reports of other bugs. A high rubric score does not mean a judge would select ours, or that the bug is valid.
3. Random real winners are mostly 2023-24 human writing, many without a test (the study found that common). Against the
   best real reports the gap would be smaller.
4. Memory risk: Cap and MANTRA ended before the models' training cutoff; the writer was told not to copy and was not
   given the judged reports, but recall cannot be excluded.

## What the readers said against ours
- Machine-written: Opus said "yes" for all five ("terse template style", "precise and unhedged", "dense"); Fable said
  "no" for all five but "templated", pointing at test-function names left in the text ("hunt_a10_...",
  "test_A02b_..."), "(asserted ...)" parentheticals and "(full test in the file)". Real report flagged as machine-written
  or padded: one (HydraDX #75, "huge loss of funds", by Fable).
- Weaknesses: elided tests and no pasted output (Cap); self-written mocks carry the proof (A-C01, A-10); C-01's harm is
  a bounded delay with the agent's gain never put in dollars; A-C02's 47% is 271 base units per hour and the dust/gas
  objection is conceded, not answered; A-10's diff uses an undefined variable; A-12's impact paragraph is hard to follow;
  dense parentheticals.
- Fixes for the writer prompt (proposed): strip internal test names from prose; always paste replay output (make the
  runner keep -vv output); show the full test in the package and only the assertion lines in the report; put a mock's
  real-dependency evidence in the report, not only the cover note; check that mitigation diffs compile.
