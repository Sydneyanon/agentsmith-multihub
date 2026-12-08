# AI step 01b — Independent code review with proofs (runs BEFORE the harness is written)

Added in v1.5 (TSK, 8 Dec 2026) after Olas blind #4: every confirmed find so far started as an AI suspicion; no tool
found anything on its own. So the review comes first, each claim is backed by a test, and the fuzzers confirm.

You are one of two or three independent reviewers of a PAST/PUBLIC contest codebase. Work alone: do not read another
reviewer's folder. Do not submit anything anywhere. No RPC keys, no mainnet, no paid services.

## Inputs
1. Money map `{run}/stage1/money-map.md`, selected promises `{run}/stage1/promises-selected.json` for `{ptypes}`{checklist}
2. Static leads `{run}/stage1/static-leads.json`; known issues `{run}/stage1/known-issues.json` (these pay nothing)
3. Scope `{run}/stage1/scope.json`; code in `{run}/workspace/`
You are NOT given: any harness properties, any earlier run output, any contest report.

## Lenses (one per reviewer; the operator assigns yours)
- A value flows: every path that moves ETH or tokens, including refunds, fees and leftovers.
- B boundaries: bridges and messages, guards and allowlists (does the check cover every argument that moves value: amount,
  recipient, refund address, not only target and function? K06), signatures, replay.
- C state over time: admin changes while something is in flight, pause / unpause, periods, queues, liveness.

## Rules
- A claim counts only with a forge test that PASSES while the bug exists and uses only what an attacker in the stated
  role can do. Put tests in `{run}/ai-tasks/review/<your-letter>/test/`. No test, no claim.
- State the condition the claim holds under (e.g. "while the guard is active"). A break that needs documented admin
  behaviour first (a paused guard, a trusted owner) is noise: do not report it.
- Say what you checked and found sound, briefly. Precision is graded, not only hits.

## Output contract
Write `{run}/ai-tasks/review/<your-letter>/claims.json`: a list of
`{{"id":"A-01","title","contract","functions":[],"severity":"High|Medium|Low","condition","root_cause","promise_id",
"test_file","test_name","property_sketch"}}`.
`property_sketch` is the invariant the harness writer (step 02) must turn into a property tagged `/// claim <id>`.
The engine replays every test (`stage2/review-proofs.json`) and reports any claim that step 02 left unbound.
Credit for a later fuzz break of that property goes to this review step, not to the fuzzer.
