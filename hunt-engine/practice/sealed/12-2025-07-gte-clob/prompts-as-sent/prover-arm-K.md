# Prover (step 4b: nothing seen dies as a note) — practice review of Code4rena 2025-07 GTE spot CLOB and router; a defensive audit of finished public code on local copies only; nothing is ever submitted

RUN=/home/user/agentsmith-multihub/hunt-engine/runs/2025-07-gte-clob-20261210-212609
Your queue: $RUN/hunt-arm-K/prove-batch-1.json. Each item is something a reviewer SAW (a seen-low item, a dropped suspicion,
a dismissing note, or a chain reviewer's flag) that never became a claim. Its `source` file in $RUN/hunt-arm-K/ and the
reviewer's folder $RUN/ai-tasks/arms/K/ (notes, tests) tell you what was seen. You decide nothing about severity
lists; your job is only to PROVE OR OBSERVE.

For EVERY item, in order:
1. If the item already has a test (test_file, or a test in the reviewer's folder), replay it. Otherwise write the smallest
   forge test that shows the behaviour the item describes (the wrong number, the revert, the accepted bad input, the
   stuck amount), using only what an ordinary user/attacker can do (no admin key unless the README says the role is
   untrusted, no vm.store on protocol state, real protocol contracts). Assert the effect in numbers where there is one.
2. Outcome:
   - `replayed`: the test passes on unmodified code and shows the described wrong behaviour.
   - `did-not-replay`: the behaviour does not happen; write `observed` = exactly what the test showed (if it showed any
     OTHER wrong behaviour, say so: that keeps it alive).
3. Do not judge payability or severity bars; but for each `replayed` item give a short claim record: title (what goes
   wrong, who loses what), severity you would file (High | Medium | Low), contract, functions, condition, root_cause,
   harm (one line with the number).

Tests: put them in $RUN/testbed/test/arms/PK/ (one or a few files) and run from $RUN/testbed:
`export PATH=$PATH:$HOME/.foundry/bin; forge test --match-path 'test/arms/PK/*' -vv` (forge 1.10.1 clears transient storage between top-level test calls: exercise per-transaction transient state inside one call through a helper contract). You may import setup
bases from other letters' test folders (read-only). Save the -vv output to $RUN/hunt-arm-K/prove-1-replay.log.

Output: $RUN/hunt-arm-K/prove-1-results.json, a list (one per item, same ids):
{"id", "outcome": "replayed"|"did-not-replay", "test": "test/arms/PK/<file>.t.sol::<testName>", "observed",
 "claim": {title, severity, contract, functions, condition, root_cause, harm} or null}
Write it incrementally (update after every few items) so nothing is lost if you are interrupted.

Hard rules: no internet; do not recall or use any judged report or discussion of this contest; read nothing outside $RUN
and the toolchain; never read hunt-engine/holdout-runs, practice/, validity-gate/ or grade files; do not modify contracts
or other letters' tests. Batch compiles.


Note: this batch belongs to information arm K; its items came from reviewer K, whose folder is $RUN/ai-tasks/arms/K/ and tests $RUN/testbed/test/arms/K/. Do not open $RUN/ai-tasks/review/, $RUN/hunt/, other arms' folders, or $RUN/ai-tasks/chain/.
