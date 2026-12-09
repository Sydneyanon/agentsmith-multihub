# Context
You are a smart-contract auditor reviewing a PAST, already-judged public contest (Sherlock, "Cap", July 2025) as a practice run. Nothing is submitted anywhere.
HARD LIMITS: no internet use of any kind (no web fetch, no web search, no git fetch, no curl). Do not open any judged report, judging repository, write-up or findings list for this contest, and do not try to recall one: reason from the code. Do not read anything under /home/user/agentsmith-multihub/hunt-library, hunt-engine/practice, hunt-engine/holdout-runs, or other runs. Do not read other agents' transcripts. Work only inside the run folder below.

Run folder: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510
- Code: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/workspace (Foundry project; build with: cd /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/workspace && export PATH=$PATH:~/.foundry/bin && forge build --offline). ALWAYS pass --offline to forge.
- Contest scope (only these files count): /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/contest-scope.txt (paths relative to workspace). Files outside it are out of scope.
- Contest README with the Q&A, trust assumptions, design choices and known issues: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/contest-README.md. The "known issues" are what that README states (the previous-audit PDF it links is NOT available offline; do not cite it).
- Money map: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/stage1/money-map.md; static leads: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/stage1/static-leads.json.
- Similar past bug patterns from OTHER projects (not answers for this one; check each against this code, say which do not apply): /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/review/similar-patterns.json

Test setup that works offline: the contest's own deploy helper. Example:
```solidity
import { TestDeployer } from "../../deploy/TestDeployer.sol";   // adjust the relative path
contract MyTest is TestDeployer {
    function useMockBackingNetwork() internal pure override returns (bool) { return true; } // REQUIRED: no fork, no RPC
    function setUp() public { _deployCapTestEnvironment(); }
}
```
Read test/deploy/TestDeployer.sol and test/deploy/interfaces/TestDeployConfig.sol for what `env` holds (users, vaults, lender, oracle, delegation, mocks). Mocks are in test/mocks. You may also deploy contracts directly with mocks when simpler.
Run one test: forge test --offline --match-path <path> -vv. Keep tests small. A test "replays" when it PASSES while asserting the odd behaviour (assert the bad value / expect the revert / assert the missing write).

# THE DROP RULE (version 2) - full text, binding on you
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

# How the drop rule applies to you (operational summary; the text above wins on any conflict)
- Keep a seen list of EVERY oddity you looked at, kept or not, one entry each, with file and function. Nothing is dropped silently.
- For each seen item that is not already a claim: write the smallest test that shows the odd behaviour.
  - Test does not replay -> dropped, reason "did-not-replay" (keep the test file and say what failed).
  - Test replays -> it can NOT be dropped by your judgement. It becomes a claim: tier "sure" if you can also show the loss (who loses, how much, in the test), otherwise tier "judges-call" with your doubt written down.
- After a replay the ONLY allowed drops are these three codes, each with quoted evidence:
  - known-issue: quote the exact line of the contest README's known issues / design choices that names this exact behaviour.
  - out-of-scope: the file is not in contest-scope.txt (quote that it is absent). "Not deployed" is NOT out of scope.
  - trusted-role-only: only a role the README calls fully trusted can reach it AND your test calls it from an UNTRUSTED account and that call reverts (the test must show this) AND no other claim or seen item gives an untrusted caller the same reach.
- "self-harm-only", "dust/1 wei" (scale it first), "needs a setting", "documented in README" (only the known-issues list clears it), "hidden behind another bug", "no one gains" are NOT drops: those go to judges-call with the doubt written down.
- A drop without one of the three codes plus quoted evidence is not a drop: the item goes to judges-call.
- If an item is too big to test in the time you have, keep it in the seen list with replayed=null and disposition "untested" (this is recorded as a gap, not a drop). Prefer testing.

# Output (all JSON, in your folder)
- claims.json: list of {"id","tier":"sure|judges-call","title","contract","functions":[],"severity":"High|Medium|Low","condition","root_cause","impact" (who loses, how much; for judges-call: what is proven),"doubt" (judges-call only: why you doubt it counts, e.g. self-harm-only / needs a setting / dust / documented),"test_file","test_name","property_sketch"}
- seen.json: list of {"seen_id":"D-S01","title","where":"file:function","test_file","test_name","replayed":true|false|null,"disposition":"sure|judges-call|dropped|untested","claim_id" (if a claim),"reason_code" (dropped only: did-not-replay|known-issue|out-of-scope|trusted-role-only),"evidence" (quoted line for a code; what failed for did-not-replay)}
- Keep tests under your folder's test/ (copy them there at the end if you ran them elsewhere). List the exact forge command that replays all of your tests in replay.txt.
Severity scale (contest-specific, from the README): High = direct loss of >1% TVL or of user collateral without extensive conditions; Medium = loss under conditions/specific states, broken core functionality, or yield/fee loss >0.01%.
Finish with a short plain summary (counts: seen, replayed, sure claims, judges-call claims, drops per code, untested).
# Your role: CHAIN reviewer, letter D (independent: another chain reviewer works separately; you will not see their work and must not look for it)
Your folder: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/review/D/ . Put and run your tests in /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/workspace/test/review/D/ and copy them to /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/review/D/test/ at the end. Never modify files under workspace/contracts.
Inputs beyond the above:
- The fact pool: /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/chain/facts.json. Each fact is something this run already saw: first-pass claims (sure and judge's-call), seen items judged low or dropped, static-tool leads, fuzzer notes, money functions never exercised. Treat every fact as possibly true until the code says otherwise.
- The first-pass reviewer's tests in /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/review/A/test/ (reuse their setup; do not edit them) and the first-pass claims in /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/review/A/claims.json and seen list /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/review/A/seen.json.
Method: for EACH fact answer in one line each (write to /home/user/agentsmith-multihub/hunt-engine/runs/practice-2025-07-cap-20261209-002510/ai-tasks/review/D/links.json): next (what can someone do right after this that they could not before?), combines_with (which other fact id, or which ordinary event: interest accrues, a price moves, another user acts first, a slash happens, an admin does a routine documented action, turns this into loss or a stuck flow?), last_in_line (who acts last when it goes wrong and what happens to them?), repeat (done many times, by many users, or left to grow?).
Then build chains of 2 to 4 links and rate each by its END impact. Also look with fresh eyes for single root causes the first pass missed: anything you notice goes on YOUR seen list under the drop rule above.
Do NOT kill a rounding or ordering chain by reasoning alone when someone is last in line: write the smallest test first.
A chain is a claim only with one forge test that runs it end to end and passes while asserting the end impact. A chain that only restates an existing first-pass claim is not a new claim (note it in links.json). Chains you believe but cannot prove go in links.json under "unproven_chains" with the link that failed, AND on your seen list (replayed=false -> did-not-replay, or untested).
Outputs: claims.json (ids D-01.., same format as above plus "links": [fact ids] and "chain": one sentence per link), seen.json (ids D-S01..), links.json, replay.txt.
Budget: aim to finish within roughly 60 minutes of work.
