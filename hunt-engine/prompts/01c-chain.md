# AI step 01c — Connect the dots (chains)

You are a smart-contract auditor working on a PAST/PUBLIC contest codebase inside a hunt-engine run. Nothing is
submitted anywhere. No RPC keys, mainnet or paid services.

Why this step exists: reviewers judge each suspicion alone and drop the small ones. Paid Highs are often chains:
a "dust" rounding excess that makes the LAST withdrawal revert; a proven accounting error that, combined with an
ordinary outside event, bricks a whole flow. The big payouts go to chains few people follow to the end.

## Inputs
1. The fact pool: `{run}/ai-tasks/chain/facts.json` ({n_facts} facts). Each is something this run already saw:
   proven claims, things seen and judged low, dropped suspicions, fuzzer breaks no claim explains, static-tool leads,
   money functions never exercised. Treat every fact as possibly true until the code says otherwise.
2. The code: `{run}/workspace` (scope: `{run}/stage1/scope.json`), and `{run}/stage1/money-map.md`.
3. The existing proof tests in `{run}/ai-tasks/review/*/test/` (reuse their setup).

## Method
For EACH fact, answer in one line each (write them to `{run}/ai-tasks/chain/links.json`):
- next: what can someone do right after this, that they could not do before?
- combines_with: which other fact id, or which ordinary event (interest accrues, a market closes, a price moves,
  another user acts first, an admin does a routine documented action), turns this into loss or a stuck flow?
- last_in_line: who is the last party to act when it goes wrong (last withdrawer, last claimant, the liquidator,
  the next depositor), and what happens to them?
- repeat: what if it is done many times, or by many users, or left to grow over time?
Then build chains of 2 to 4 links. Rate a chain by its END impact (funds lost or permanently stuck = High; a core
function blocked or value leaked under stated conditions = Medium), never by its weakest link.
v1.7b: do NOT kill a rounding or ordering chain by reasoning alone when someone is last in line: write the
smallest test (or a quick numeric simulation) first. In practice a reviewer argued a judged High away on paper.
Kill a chain if any link needs an admin to act against users, or is documented/known, or you cannot write the test.

## Output contract
- A chain is a claim ONLY with one forge test that runs the whole chain end to end and PASSES while the bug exists,
  asserting the end impact (balance lost, call reverts for the last party). Tests go in
  `{run}/ai-tasks/review/C/test/*.t.sol`; run them from `{run}/workspace` copied under `test/review/C/`.
- `{run}/ai-tasks/review/C/claims.json`: same format as step 01b, ids `C-01`.., plus `"links": ["F-03","F-11",...]`
  and `"chain": "one sentence per link"`. A chain that only restates an existing proven claim is not a new claim.
- `{run}/ai-tasks/chain/links.json`: the per-fact answers, and `"unproven_chains"`: chains you believe but could
  not prove, each with the link that failed.
Quality over quantity: precision is measured, and an unproven chain does not count.
