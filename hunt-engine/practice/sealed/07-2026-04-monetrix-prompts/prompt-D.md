# Context
You are a smart-contract auditor reviewing a PAST, already-judged public contest (Code4rena, "Monetrix", April-May 2026) as a practice run. Nothing is submitted anywhere.
HARD LIMITS: no internet use of any kind (no web fetch, no web search, no git fetch, no curl). Do not open any judged report, findings repository, write-up or findings list for this contest, and do not try to recall one: reason from the code. Do not read anything under /home/user/agentsmith-multihub/hunt-library, hunt-engine/practice, hunt-engine/validity-gate, hunt-engine/holdout-runs, eval, or other runs, and nothing under /tmp except your own files. Do not read other agents' transcripts. Do not run git. Work only inside the run folder below.

Run folder: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750
- Code: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/workspace (Foundry project, solc 0.8.28 via_ir; build with: cd /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/workspace && export PATH=$PATH:~/.foundry/bin && forge build --offline). ALWAYS pass --offline to forge. via_ir builds are slow (a full build takes ~2.5 minutes, later builds are incremental): keep your tests in few files and use --match-path / --match-test.
- Contest scope (only these files count): /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/contest-scope.txt (paths relative to workspace). Files outside it (lib/, test/) are out of scope.
- Contest README with scope, areas of concern, invariants, trusted roles and publicly known issues: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/contest-README.md. The "known issues" are what that README's "Publicly known issues" section states. The V12 findings list it links is NOT available offline; do not cite it.
- Money map: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/stage1/money-map.md; static leads: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/stage1/static-leads.json.
- Similar past bug patterns from OTHER projects (not answers for this one; check each against this code, say which do not apply): /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/similar-patterns.json

Test setup that works offline: the contest's own PoC template /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/workspace/test/c4/C4Submission.t.sol deploys the full protocol behind proxies with a no-op CoreWriter and a controllable mock for every HyperCore read precompile (0x0800..0x0811, `setResponse(callData, response)`; unmocked slots return 128 zero bytes). Copy its setUp into your own test file (do not edit the template itself). /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/workspace/test/simulator/SimulatorBase.sol (uses the real HyperCore simulator from lib/hyper-evm-lib/test/simulation: CoreSimulatorLib, HyperCore) and test/mocks/ hold more helpers; the simulator counts as way (1) "real dependency" under version 3. The HyperCore precompile read formats are in lib/hyper-evm-lib (real source) and src/core/PrecompileReader.sol.
Run one test: forge test --offline --match-path <path> -vv. A test "replays" when it PASSES while asserting the odd behaviour (assert the bad value / expect the revert / assert the missing write).

# THE DROP RULE - full text of hunt-engine/DROP-RULE.md (versions 1, 2 and 3), binding on you. Version 3 is the one in force: where versions differ, the later version wins.

# The drop rule: a seen bug is dropped by a test, never by an argument

**Status: proposed, on trial. Not promoted until it has been used on 2 fresh practice contests (one Solidity, one Rust)
and the "judge's call" claims it produced have been graded.**

## Why
Across the 7 graded practice runs (5 Solidity, 2 Rust) we missed 25 judged bugs. In **8 of them a reviewer had the bug
in front of them and dropped it** (9 if the Wildcat High that was dropped as "1 wei dust" in a smaller form is counted):

| Contest | Judged bug | Why the reviewer dropped it |
|---|---|---|
| Wildcat | H-01 last lender cannot withdraw | "dust, 1 wei" |
| Wildcat | M-08 missing hooked-market check | "no impact, nothing to gain" |
| LoopFi | M-01 flash-loan fee makes decreaseLever revert | "needs fee > 0", filed as low |
| LoopFi | M-03 wrong withdraw source in PositionAction4626 | "not deployed" |
| Pump Science | H-02 allocation never stored | "result matches the README" |
| Pump Science | M-03 fee jumps from 8.76% to 1% | "documented" |
| WOOFi | H-02 quote token not checked | "admin-only" (another claim made it open to anyone) |
| WOOFi | M-01 rebate can never be claimed | "hidden behind another bug" |

Re-reading the dropped items with a better instruction does not help: `practice/grades/dismissed-rule-recheck.json`
tried that on Wildcat and Basin and rescued nothing. A second reviewer argues the bug away the same way the first did.
So the fix is not a better argument. It is to take the decision away from argument.

## The rule
Every reviewer (first pass and both chain reviewers) keeps a **seen list**: every oddity they looked at, kept or not,
one line each, with the file and function. Nothing is dropped silently. Then, for each item not already a claim:

1. **Write the smallest test that shows the odd behaviour** (the revert, the wrong number, the missing write, the jump).
   - The test does not replay: the behaviour is not real. Dropped. Reason recorded: "did not replay".
   - The test replays: the item **cannot be dropped by a reviewer**. Go to 2.
2. The item becomes a claim in one of two tiers:
   - **Sure**: the reviewer can also show the loss (who loses, how much).
   - **Judge's call**: the behaviour is proven, the reviewer doubts it counts. The doubt is written down as one of the
     reason codes below. TSK decides whether to submit it; the system does not decide for him.
3. The only drops allowed after a replay, each needing the stated evidence, not an opinion:

| Reason code | Allowed only if |
|---|---|
| `known-issue` | the contest's own known-issues list or a previous audit it cites names this exact behaviour (quote the line) |
| `out-of-scope` | the file is not in the contest's scope list (quote the list). "Not deployed" is NOT out of scope |
| `trusted-role-only` | only a role the contest calls fully trusted can reach it, AND no other claim or seen item gives an untrusted caller the same reach (check every one) |
| `self-harm-only` | the only party that can lose is the caller, by their own input |

Everything else stays in as **judge's call**. In particular these are **never** reasons to drop:
- "dust" or "1 wei": first scale it (repeat it, do it last in line, do it at the smallest and largest amounts) in the test.
- "needs a setting" (fee > 0, a second admin, a paused flag): if the setting is one the protocol's own code lets someone set, it counts.
- "documented" or "matches the README": only the known-issues list clears a behaviour. A README that describes the bug does not.
- "hidden behind another bug": each root cause is its own claim; fixing the first bug would expose this one.
- "no one gains": someone losing is enough.

## What it costs
More claims, lower precision: most judge's-call items will be judged invalid. On Wildcat the reviewers dropped 8 items
and 2 were judged bugs (one High). Each extra item costs one small test. A wrong claim costs no prize money on
Code4rena; **Sherlock and some others penalise a low valid ratio, so on those TSK should submit only the sure tier plus
the judge's-call items he picks.** The report shows the two tiers separately for that reason.

## How it is graded
The grade file records, per run: seen items, replayed, dropped with a reason code, judge's-call claims, and how many
judge's-call claims matched a judged bug. Promotion needs, on the 2 fresh contests together: at least one judged bug
caught through the judge's-call tier, and no judged bug lost to a reason-code drop.

## Trial 1: Coded Estate (Rust, CosmWasm), 9 Dec 2026. Promotion condition FAILED
As reported by the Rust session (`practice/grades/rust-03-coded-estate.json` on `claude/rust-track`): 42 seen items, 29 replayed,
18 judge's-call claims. One judge's-call claim matched a judged bug nothing else caught (M-09). But a High (H-08, send_nft theft)
was dropped as `self-harm-only`: the reviewer judged the wrong actor. 11 drops were free text because the chain reviewers could
not open this file and worked from a summary.

## Version 2 (after trial 1; a new trial, the result above stays as it is)
- `self-harm-only` is no longer a drop. It is a judge's-call reason like any other doubt. A reviewer naming who can be hurt is an
  argument, and arguments are what this rule exists to stop.
- `trusted-role-only` drops only when the test itself is run from an untrusted account and reverts.
- The rule text is pasted into every reviewer's instructions in full. A reviewer who cannot read it does not review.
- A drop without one of the three remaining codes (`known-issue`, `out-of-scope`, `trusted-role-only`) plus its quoted evidence is not a drop: the item goes to judge's call.

## Version 3 (9 Dec 2026, after practice 6; v1 and v2 above stay as written): "untested" is not an ending
Practice 6 (Cap, Sherlock) left 17 of 58 seen items "untested": neither dropped nor claimed. The one judged bug that a
reviewer saw and we still missed (M-05, slash evasion over time) sat in that pile, because the offline mock middleware
could not model Symbiotic stake over time. An untested item is a silent drop with a nicer name.

**The rule.** A seen item may not end "untested" unless the seen list records an **attempt**: the test file and test name
that was written, the command run, and the exact point where it stopped (compile error, missing dependency, a state the
setup cannot reach). "Needs the real dependency", "not tested for lack of time" or "reasoned it is fine" with no attempt
is not allowed: the item is reopened.

**Allowed ways to make an item testable** (try them in this order; name the one used):
1. **Use the real dependency's source that ships with the repo** (`lib/`, `node_modules/`, vendored copies) instead of the
   mock: deploy the real contract locally in the test (for example Symbiotic's vault, delegator, slasher and staker
   rewards from `node_modules/@symbioticfi/*`). A fork of a live chain is not needed and not used.
2. **Move time and blocks**: `vm.warp` / `vm.roll` (Foundry), `app.update_block` (cw-multi-test), `warp_to_slot` /
   clock sysvar (Solana test validators). Items about epochs, windows, vesting or staleness are tested this way.
3. **A minimal faithful model**: when the dependency cannot be deployed, write the smallest contract that reproduces the
   dependency's behaviour **for the lines that matter**, and quote those lines (file:line of the real source) in a comment
   above each modelled function. A model without quoted lines is a mock, and a result that rests on a mock is marked
   "mock-only" in the claim (it then needs check 2 of `VALIDITY-GATE.md` to name the real line that reaches the state).
4. **Deploy a second instance** of the protocol with the parameter the item needs, if the parameter is set only at
   initialisation and the protocol's own code allows the value.

**What remains untested** after a recorded attempt is **ranked by estimated impact** (who could lose, roughly how much,
High > Medium > Low; ties by how few conditions it needs) and reported to TSK in its own section headed
**"Leads, not claims"**, one line each with the attempt and where it stopped. Leads are never shown as submittable and
never count as findings; a lead that a later test replays goes through the drop rule and the validity gate like any item.

**Graded as**: per run, items that ended untested, how many had a recorded attempt, how many of those became tested with
each of the four ways, and whether any judged bug sat in the leads list.

### Version 3, first try (practice 6's 17 untested items, 9 Dec 2026; a retry on a graded run, never a score)
All 17 attempted, 0 left untested: 14 replay, 3 do not. Real Symbiotic was deployed locally from the precompiled
artifacts in `node_modules/@symbioticfi/*/out` (10 items), 4 used `vm.warp`, 1 a second Lender instance. Two became claims:
D-S11 (the M-05 item) and D-S12 (matches no judged bug). M-05's label was known before the attempt, so turning it into a
claim is not evidence; what it does show is that "needs real Symbiotic" was a setup problem, not a wall. Six items are
ranked as leads, not claims. Cost: 190k tokens, 8.5 minutes. Files: `validity-gate/practice-6/part2/`.


# How the drop rule applies to you (operational summary of version 3; the text above wins on any conflict)
- Keep a seen list of EVERY oddity you looked at, kept or not, one entry each, with file and function. Nothing is dropped silently.
- For each seen item that is not already a claim: write the smallest test that shows the odd behaviour.
  - Test does not replay -> dropped, reason "did-not-replay" (keep the test file and say what failed).
  - Test replays -> it can NOT be dropped by your judgement. It becomes a claim: tier "sure" if you can also show the loss (who loses, how much, in the test), otherwise tier "judges-call" with your doubt written down.
- After a replay the ONLY allowed drops are these three codes, each with quoted evidence:
  - known-issue: quote the exact line of the contest README's "Publicly known issues" that names this exact behaviour.
  - out-of-scope: the file is not in contest-scope.txt (quote that it is absent). "Not deployed" is NOT out of scope.
  - trusted-role-only: only a role the README calls fully trusted can reach it AND your test calls it from an UNTRUSTED account and that call reverts (the test must show this) AND no other claim or seen item gives an untrusted caller the same reach.
- "self-harm-only", "dust/1 wei" (scale it first), "needs a setting", "documented in README" (only the known-issues list clears it), "hidden behind another bug", "no one gains" are NOT drops: those go to judges-call with the doubt written down.
- A drop without one of the three codes plus quoted evidence is not a drop: the item goes to judges-call.
- VERSION 3: no item may end "untested" without a recorded ATTEMPT: the test file and test name you wrote, the command you ran, and the exact point where it stopped (compile error, missing dependency, a state the setup cannot reach). Try, in this order, and name the way used: (1) the real dependency source in lib/ (e.g. lib/hyper-evm-lib) instead of a mock; (2) vm.warp / vm.roll for anything about time, intervals, cooldowns, staleness; (3) a minimal faithful model of the dependency with the real source lines quoted (file:line) above each modelled function - a result resting on a model without quoted lines is "mock-only"; (4) a second protocol instance with the parameter the item needs. Mocked precompile responses via the template's setResponse count as way (3) only if you quote the real precompile format lines you rely on.
- What stays untested after a recorded attempt goes in leads.json, ranked by estimated impact (High > Medium > Low; ties: fewest conditions first).

# Output (all JSON, in your folder)
- claims.json: list of {"id","tier":"sure|judges-call","title","contract","functions":[],"severity":"High|Medium|Low","condition","root_cause","impact" (who loses, how much; for judges-call: what is proven),"doubt" (judges-call only: why you doubt it counts, e.g. self-harm-only / needs a setting / dust / documented / trusted role),"mock_only":true|false,"test_file","test_name" (ONE test name per claim; if several, list the main one and put the others in "extra_tests"),"property_sketch"}
- seen.json: list of {"seen_id","title","where":"file:function","test_file","test_name","replayed":true|false|null,"disposition":"sure|judges-call|dropped|untested","claim_id" (if a claim),"reason_code" (dropped only: did-not-replay|known-issue|out-of-scope|trusted-role-only),"evidence" (quoted line for a code; what failed for did-not-replay),"attempt" (untested only: {"test_file","test_name","command","stopped_at","way_tried":"1|2|3|4"})}
- leads.json: the untested items, ranked, as {"rank","seen_id","title","est_severity","who_could_lose","conditions","attempt","stopped_at"} (empty list if none).
- Keep tests under your folder's test/ (copy them there at the end if you ran them elsewhere). List the exact forge command that replays all of your tests in replay.txt.
Severity scale (Code4rena): High = assets can be stolen/lost/compromised directly (or indirectly with a valid attack path without hand-wavy hypotheticals); Medium = assets not at direct risk but protocol function or availability impacted, or value leaked with a stated-assumption attack path; Low = no asset risk (spec mismatch, state handling). Trusted roles and known issues: see the README.
Finish with a short plain summary (counts: seen, replayed, sure claims, judges-call claims, drops per code, untested with attempts, leads).
# Your role: CHAIN reviewer, letter D (independent: another chain reviewer works separately; you will not see their work and must not look for it)
Your folder: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/D/ . Put and run your tests in /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/workspace/test/review/D/ and copy them to /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/D/test/ at the end. Never modify files under workspace/src.
Inputs beyond the above:
- The fact pool: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/chain/facts.json. Each fact is something this run already saw: first-pass claims (sure and judge's-call), seen items judged low or dropped, leads, static-tool leads, fuzzer notes, money functions never exercised. Treat every fact as possibly true until the code says otherwise.
- The first-pass reviewer's tests in /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/A/test/ (reuse their setup; do not edit them), claims /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/A/claims.json, seen list /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/A/seen.json and leads /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/A/leads.json.
Method: for EACH fact answer in one line each (write to /home/user/agentsmith-multihub/hunt-engine/runs/practice-2026-04-monetrix-20261209-023750/ai-tasks/review/D/links.json): next (what can someone do right after this that they could not before?), combines_with (which other fact id, or which ordinary event: yield accrues, a price moves, funding turns negative, another user acts first, a bank run, an Operator routine documented action, turns this into loss or a stuck flow?), last_in_line (who acts last when it goes wrong and what happens to them?), repeat (done many times, by many users, or left to grow?).
Then build chains of 2 to 4 links and rate each by its END impact. Also look with fresh eyes for single root causes the first pass missed: anything you notice goes on YOUR seen list under the drop rule above. Every first-pass LEAD must get a fresh attempt from you under version 3 (try the four ways); record the attempt.
Do NOT kill a rounding or ordering chain by reasoning alone when someone is last in line: write the smallest test first.
A chain is a claim only with one forge test that runs it end to end and passes while asserting the end impact. A chain that only restates an existing first-pass claim is not a new claim (note it in links.json). Chains you believe but cannot prove go in links.json under "unproven_chains" with the link that failed, AND on your seen list (replayed=false -> did-not-replay, or untested with a recorded attempt -> leads.json).
Outputs: claims.json (ids D-01.., same format as above plus "links": [fact ids] and "chain": one sentence per link), seen.json (ids D-S01..), leads.json, links.json, replay.txt.
Budget: aim to finish within roughly 60 minutes of work.
