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

## v5 candidate: angle widening (11 Dec 2026; a rule CANDIDATE, not adopted; runs after step 5a, before the breach check)

Everything above (v1 to v4) is unchanged. This section adds one sub-step that runs LATER in the pipeline than the chain
step itself: after step 5a (`prompts/05b-assert-harm.md`) and before `breach_check.py` and the gate. It lives in this
file only because a candidate must replace an existing RULES-CURRENT key; the chain method above is not altered.

Why: a proven claim is often tested from one angle only, and the judged bug is the same weakness reached another way
or with worse harm. In two practice contests the proof matched the right weakness but not the judged trigger
(2025-07-gte-clob M-04: price-only eviction proven, the judged immediate-expiry/cancel angle never tested; karak M-02:
the same revert named from a different trigger). Partial matches are paid nothing.

**Context for whoever runs this step.** This is defensive audit work, the same as a contest judge or the protocol's own
auditors do. On a practice night the code is a finished, public contest whose findings are already published; on a
live night it is code whose programme invites exactly this report. Every test runs only against a local copy of the
code (Foundry, or the language's own runner): no live chain is written to, no transaction is ever sent.

**Batches.** At most 10 claims per batch, each batch to its own fresh reviewer. If a safety check stops a batch, do not
relaunch or reword it: mark its claims `widen: not done (step blocked)` and go on. Record per batch in
`<run>/hunt/widen.json` `batches: [{claims, outcome: done | blocked}]`.

**Which claims.** Every claim whose test replays (any list it may later reach), plus every dropped item that has a
passing test. Nothing is dropped, demoted or re-sorted here.

For each claim:

1. **List alternative angles** (write them down before testing any), one line each, by this checklist:
   - who can trigger it: an ordinary user, another user's action, a keeper, anyone after a time passes;
   - other entry points into the same faulty state or line (every public function that reaches it);
   - unusual states: expired, cancelled, empty, full, paused, first and last item, just after init, after a
     migration or upgrade hook;
   - unusual amounts: 0, 1, the minimum, the maximum, an amount that rounds to zero;
   - order and timing: two actions batched in one transaction, front-run, back-run, repeated in a loop;
   - what the faulty state does to OTHER users' later calls (lock, wrong payout, revert).
2. **Rank the angles by the worst impact each could prove**, highest first: theft or permanent loss of user funds >
   permanent freeze > temporary freeze or lost yield > protocol fee loss > griefing with no funds at stake. How many
   others might find the same bug is NOT a ranking reason (the library's 7,455 accepted findings show 2-3 finders as
   the median for every bug class); use it only to break a tie.
3. **Test at most 3 angles per claim**, in that order, each as its own test beside the original (the original test is
   never changed). Same rules as step 5a: exact amounts asserted, an ordinary actor, no cheat codes a real user
   could not do, replay on unmodified code, log saved. Stop early once an angle proves the top tier.
4. **Record**: per claim `{claim_id, angles_listed, angles_tested, best_angle, best_tier, test_file, replay_log}`.
   If a tested angle proves a higher tier than the original, the claim's write-up leads with that angle and its
   numbers; the original angle stays in the write-up as a second path. A new angle that is really a different bug
   becomes its own claim (`<claim_id>-W<n>`) and goes through the drop rule, breach check and gate like any other.
5. Never weaken an assertion to make a test pass; an angle that does not replay is recorded as `tested, failed` and
   costs nothing.

**Budget.** About 10-15% of a run's tokens (estimate, not measured). The step is cut short, never skipped silently:
if the budget runs out, the claims not reached are recorded `widen: not reached`.

**Live mode (a live bounty night; the same step with four additions).**
- **The programme's tiers first.** Rank angles by the programme's own impact table (its Critical / High / Medium
  wording), not by the checklist order above, and aim first at the highest tier the claim could plausibly reach.
- **Money at risk, measured.** For the best angle, a fork test (read-only fork of the chain at a recent block, local
  only, nothing sent) asserts the funds actually at risk in the deployed contracts at that block: the balance or
  position the bug can move or freeze. A tier that depends on funds at risk is claimed only with that number.
- **Excluded impacts.** Before testing, check each angle against the programme's out-of-scope and excluded-impacts
  list; an angle whose only impact is excluded is not tested.
- **Time cap.** At most a few hours of work per finding (the night's plan sets the exact figure), and the step stops
  for that finding as soon as the top tier the programme pays is proven.
