# Strengthening round and re-opened notes (batch K1) — practice review of Code4rena 2025-07 GTE spot CLOB and router; a defensive audit of finished public code on local copies only; nothing is ever submitted

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609
Your queue: $RUN/hunt-arm-K/strengthen-batch-1.json. Two kinds of item:
- kind "reopened-note": a reviewer wrote this "sound:" note without a recorded test. Write the smallest forge test of the
  oddity it dismisses and report `replayed` (a wrong behaviour shown, with a claim record: title, severity you would
  file, contract, functions, condition, root_cause, harm with the number) or `did-not-replay` (with `observed` = exactly
  what the test showed; if it showed any OTHER wrong behaviour, say so).
- kind "strengthen": a proven claim that a judge did not accept, with the judge's request(s) for evidence in "asks".
  Make ONE honest attempt to write a new test that meets the ask (more harm, a cheaper or repeatable attack, a
  realistic route to the precondition, a victim loss in numbers). Report the result as exactly one of:
  `produced` (the new test passes on unmodified code and meets the ask), `could not produce` (say why), or
  `shows the opposite` (the test shows the ask cannot be met, e.g. the precondition is unreachable or the loss is nil;
  quote the numbers). Do not overstate: the judges will read the test, not your summary.

Rules: ordinary users/attackers only (no admin key unless the README says the role is untrusted, no vm.store on
protocol state, no mocks of protocol contracts; external feeds and plain ERC20s may be mocked as the existing tests do).
The existing proof tests are in $RUN/testbed/test/arms/<dir>/ (the 'proof' path is relative to the kit; the same file is in the testbed) (read-only; import their bases). Put new tests in
$RUN/testbed/test/arms/RK1/ and run from $RUN/testbed:
`export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/arms/RK1/*' -vv` (forge 1.10.1 clears transient storage between top-level test calls: exercise per-transaction transient state inside one call through a helper contract). Save the -vv output to $RUN/hunt-arm-K/strengthen-1-replay.log.

Output: $RUN/hunt-arm-K/strengthen-1.json, a list (same ids, same order): {"claim_id", "kind", "ask" (or the note text),
"result": produced|could not produce|shows the opposite|replayed|did-not-replay, "new_test":
"test/arms/RK1/<file>.t.sol::<name>" or null, "what_the_test_shows" (numbers), "claim" (for a replayed note) or null}.
Write it incrementally. Do not edit claims files, verdicts or other letters' tests; do not touch src/ or lib/.

Hard rules: no internet; do not recall or use any judged report or discussion of this contest; read nothing outside $RUN
and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/ or grade files, and do
not open $RUN/verdicts/. Batch compiles. Reply with one line per item.

Note: this batch belongs to information arm K. Do not open $RUN/ai-tasks/review/<letter>/, $RUN/hunt/, other arms' folders or $RUN/ai-tasks/chain/.
