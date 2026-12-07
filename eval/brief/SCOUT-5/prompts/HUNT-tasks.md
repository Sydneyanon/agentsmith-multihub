=== MAP
## Your task: map the promises, the money and the fork (first member of the team)
1. Read `LESSONS.md`, `KNOWN/`, the project's README files and docs, `scope.txt` and every in-scope file.
2. Write `notes/PROMISES.md`: the protocol's promises as numbered invariants (P1, P2, …), covering at least solvency, withdrawals
   and redemptions, fee and reward totals, and access control. For each give:
   - the statement, precise enough to code as an assertion;
   - where it is stated or implied (quote docs, NatSpec or code, with the path and line);
   - the functions that can change it;
   - how to check it in a test.
3. Write `notes/MONEY.md`: every function that moves value or changes accounting, ranked by how much money it controls and how
   complex its logic is. Put liquidations, oracles and prices, interest, fee and reward maths, share accounting and upgrades
   first. One line each, saying why.
4. Write `notes/FORK.md`. If `upstream/` exists, match each in-scope file to its original and list every function that is new or
   changed, with what changed. Unchanged forked code is lower priority. Otherwise write "no upstream copy".
5. Write a **deployment base** for the team: `test/scout4/ScoutBase.sol`, holding an abstract contract `ScoutBase is Test` whose
   `setUp()` deploys and initializes the in-scope system through its own constructors and initializers, with plausible parameters,
   mock ERC20 tokens and named actors. Prove it works with a smoke test (`test/scout4/ScoutBase.t.sol`) and `./run-forge.sh`. The
   other members build on it, so keep it clean and commented.

Your final message:
```
MAP: DONE | PARTIAL
FILES: <the notes and test files you wrote>
SUMMARY: <one paragraph: what the protocol does, its riskiest money paths, and whether ScoutBase passes>
```
=== FUZZ
## Your task: break the promises with tools (fuzzing member)
Read `notes/PROMISES.md`, `notes/MONEY.md`, `notes/FORK.md` and `test/scout4/ScoutBase.sol`, then:
1. **Foundry invariant campaign.** Write a handler (`test/scout4/Handler.sol`) that drives the system with long random
   sequences of realistic actions from several actors: deposits, withdrawals, swaps, mints, burns, claims, time warps and
   price moves the actors themselves cause, with inputs bounded to sane ranges. Write `invariant_*` tests for as many promises
   as you can (`test/scout4/Invariants.t.sol`), with depth ≥ 100. Run it.
2. **Echidna or Medusa.** Run at least one campaign on the same promises: a harness contract with `echidna_*` / `property_*`
   functions that deploys the system in its constructor, with sequence length ≥ 100.
3. **Halmos.** Write `check_*` functions for the top money functions in `MONEY.md`, e.g. "no input sequence lets X withdraw
   more than deposited" or "fee maths never exceeds the bound". Run them.
4. **Investigate every break.** Reduce it to a minimal call sequence. Decide whether it is a real bug or an artefact of the
   harness (an impossible state, a privileged call, a mocked price no attacker can move). Fix the harness and re-run if it is an
   artefact.
5. Keep a log in `notes/FUZZ-LOG.md`: each run, the tool, the properties, the result, and what you concluded.

{candidates}
=== REVIEW-A
## Your task: deep review of the money maths (reviewer A)
Focus: interest, fee and reward accrual and distribution, share and liquidity accounting, rounding direction, and what happens
across many users and many time periods. Read `notes/` and `test/scout4/ScoutBase.sol` first. Work from `notes/MONEY.md` down.
Check `notes/FORK.md`: new or changed code first.

For each hypothesis, **check it with a tool run**: a forge test with concrete numbers, an invariant, a fuzz test or a Halmos check.
Write each check in `test/scout4/`. Try to **chain your Low findings** into a larger one (for example a rounding loss you can
repeat, or a stale value another function trusts). Log what you checked in `notes/REVIEW-A.md`.

{candidates}
=== REVIEW-B
## Your task: deep review of prices, liquidations and upgrades (reviewer B)
Focus: oracle and price reads (spot vs time-weighted, staleness, manipulation within one transaction), swaps and slippage,
liquidity bounds and ticks, liquidations or forced closes if any, and upgrade or initializer paths. Read `notes/` and
`test/scout4/ScoutBase.sol` first. Check `notes/FORK.md`: new or changed code first.

For each hypothesis, **check it with a tool run**: a forge test with concrete numbers, an invariant, a fuzz test or a Halmos check.
Write each check in `test/scout4/`. Try to **chain your Low findings** into a larger one. Log what you checked in `notes/REVIEW-B.md`.

{candidates}
=== REVIEW-C
## Your task: multi-step and cross-contract attacks (reviewer C)
Focus: sequences of calls across contracts by one or more actors. Look for state left stale on one path, ordering and
front-running between users, callbacks and reentrancy into other contracts, access checks that one path forgets, and
interactions between new code and forked code. Read `notes/` and `test/scout4/ScoutBase.sol` first. Check `notes/FORK.md`: new
or changed code first.

For each hypothesis, **check it with a tool run**: a forge test of the full sequence, an invariant over random sequences, or a fuzz
campaign. Write each check in `test/scout4/`. Try to **chain your Low findings** into a larger one. Log what you checked in
`notes/REVIEW-C.md`.

{candidates}
=== TRIAGE
## Your task: merge, chain, filter and rank (last member of the team)
`hunts/` holds each member's final answer (`<member>/ANSWER.md`) and their notes, tests and tool logs.
1. Merge all candidates and remove duplicates (same root cause = one candidate, keep the best evidence).
2. **Chain:** combine Low or Medium candidates whose effects add up to a larger impact, and say how.
3. **Known-issue filter (required).** Drop every candidate with the same root cause as something in `KNOWN/` (the bot or 4naly3er
   report, the README's known issues, the preliminary known-issues list), or as a crowded pattern in `LESSONS.md` §5, unless the
   candidate is a specific larger consequence that those sources do not describe. Also drop anything that needs a privileged
   actor to misbehave. Log **every** drop with its reason.
4. Check the evidence. You may re-run members' tests (15 runs). Mark each candidate's evidence as reproduced, not reproduced,
   or none.
5. Rank the survivors **evidence first**, then by likely payout: severity, and how unlikely other auditors are to find it.

Your final message, with nothing before it:
```
## DROPPED
- <candidate> | <member> | <reason, citing the KNOWN file or LESSONS item>
...
## RANKED
```json
{"anomalies": [
 {"file": "<path relative to project/, an in-scope file>", "contract": "<name>", "function": "<function>", "lines": [<first>, <last>],
  "what": "<one line: the full attack or failure sequence and its impact>", "severity": "High|Medium",
  "found_by": "forge-invariant|forge-test|echidna|medusa|halmos|manual-review", "evidence": "<member, test file and run log path, or none>",
  "chain": "<the candidates combined, or none>"}
]}
```
```
At most 10 entries, High and Medium only, best first.
=== CANDIDATES
Your final message, with nothing before it:
```
## CHECKED
<short list: each hypothesis, the tool run that checked it (test file and log path), and the outcome>
## CANDIDATES
```json
{"anomalies": [
 {"file": "<path relative to project/, an in-scope file>", "contract": "<name>", "function": "<function>", "lines": [<first>, <last>],
  "what": "<one line: the attack or failure sequence and its impact>", "severity": "High|Medium|Low",
  "found_by": "forge-invariant|forge-test|echidna|medusa|halmos|manual-review", "evidence": "<test file and run log path, or none>",
  "chain": "<Low findings combined, or none>"}
]}
```
```
List every candidate you believe is real, including Lows, best first. An empty list is a valid answer.
