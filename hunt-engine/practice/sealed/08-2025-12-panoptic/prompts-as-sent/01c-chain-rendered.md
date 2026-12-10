# AI step 01c — Connect the dots (chains)

You are a smart-contract auditor working on a PAST/PUBLIC contest codebase inside a hunt-engine run. Nothing is
submitted anywhere. No RPC keys, mainnet or paid services.

Why this step exists: reviewers judge each suspicion alone and drop the small ones. Paid Highs are often chains:
a "dust" rounding excess that makes the LAST withdrawal revert; a proven accounting error that, combined with an
ordinary outside event, bricks a whole flow. The big payouts go to chains few people follow to the end.

## Inputs
1. The fact pool: `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/ai-tasks/chain/facts.json` (92 facts). Each is something this run already saw:
   proven claims, things seen and judged low, dropped suspicions, fuzzer breaks no claim explains, static-tool leads,
   money functions never exercised. Treat every fact as possibly true until the code says otherwise.
2. The code: `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/workspace` (scope: `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/stage1/scope.json`), and `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/stage1/money-map.md`.
3. The existing proof tests in `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/ai-tasks/review/*/test/` (reuse their setup).

## Method
For EACH fact, answer in one line each (write them to `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/ai-tasks/chain/links.json`):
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
  `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/ai-tasks/review/C/test/*.t.sol`; run them from `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/workspace` copied under `test/review/C/`.
- `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/ai-tasks/review/C/claims.json`: same format as step 01b, ids `C-01`.., plus `"links": ["F-03","F-11",...]`
  and `"chain": "one sentence per link"`. A chain that only restates an existing proven claim is not a new claim.
- `/home/user/agentsmith-multihub/hunt-engine/runs/2025-12-panoptic-20261209-232702/ai-tasks/chain/links.json`: the per-fact answers, and `"unproven_chains"`: chains you believe but could
  not prove, each with the link that failed.
Quality over quantity: precision is measured, and an unproven chain does not count.

## v3 (9 Dec 2026): outside dependencies (a required step, after Monetrix M-01)
Monetrix's only judged bug (M-01) was missed because the code assumed the 0x811 precompile returns supply only, while
Hyperliquid's docs say it also carries borrow fields. No reviewer checked what the outside system really returns.
Before you write claims, write `deps.json` in your folder:
1. List every external system the code calls or reads: precompiles, oracles, bridges, tokens, other protocols, system
   programs/modules (Solana programs, Cosmos modules), keepers. One entry each: `{"dependency","where"(file:line of
   each call or read)}`.
2. For each, write what the code **ASSUMES** it returns or does (units, decimals, fields, sign, staleness, revert or
   empty response, who can call it, fees, rebasing), as `"assumes"`.
3. Check each assumption against the dependency's real source or documentation: first `lib/`, `node_modules/`,
   vendored copies or docs in the repo; second the dependency docs the operator fetched into the run's `deps-docs/`
   folder before the run (reviewers have no internet). Write `"checked_against"` (file:line or doc and the quoted
   line) and `"holds": true|false|"cannot check"`.
4. An assumption that does not hold is a seen item (drop rule applies). An assumption that **cannot be checked** is
   itself a lead: put it on your seen list, say what fact is missing, and rank it like any other lead.

## v4 (9 Dec 2026, after K2): drops, notes and in-scope calls (`DROP-RULE.md` Version 4)
1. **Known issue = same root cause.** Drop an item as `known-issue` only when the README's known-issues section, a list
   the README links as known issues, or a prior audit it cites (not marked fixed) describes the same root cause; quote
   the sentence. Same function, area or symptom is not enough. In doubt, keep it.
2. **An automated tool's finding is not a drop.** "V12 / a bot already found it" or "ineligible for awards" goes in
   `eligibility_note` on the claim; the item is still tested and claimed. On K2 the judging paid several bugs that V12
   had listed.
3. **did-not-replay needs `observed`.** Write what the test actually showed. If it showed any wrong behaviour (an
   invalid input accepted, a path that cannot finish, an unexpected revert, a wrong number), it is not a drop: reframe
   it as a claim of that behaviour, or record it as a lead with the observation. On K2 two reviewers saw the judged
   High ("prepare accepts collateral == debt, execute always reverts") and dropped it because their exploit failed.
4. **Notes are not a drop.** Every notes bullet starts with a seen-list or claim id (`A-S07: ...`) or with `sound:`
   (a check that found the code sound, and why). Any oddity you dismiss ("V12 known", "checked by hand", "dust",
   "admin config") must be a seen item with a test attempt. The orchestrator runs `tools/breach_check.py` before the
   seal and sends breaches back.
5. **Outside dependencies include the other in-scope contracts.** In `deps.json` also list every call between two
   in-scope contracts, both directions (calls out of your code and calls into it): argument and return types and
   widths, units and scaling, the actor forwarded, error handling (swallowed errors), and cached configuration of the
   callee. Every `"holds": "cannot check"` becomes a lead automatically; still write the missing fact.
