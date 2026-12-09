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

## Rust-track output format (added for practice 3)
Write `TARGET/.hunt/seen-<prefix lowercase>.json`: a list of {"id": "<PREFIX>-S01", "file", "function", "what",
"test" (hunt_<prefix>s01_... or null), "replayed": true/false, "tier": "sure" | "judges-call" | "dropped",
"reason_code": null | "did-not-replay" | "known-issue" | "out-of-scope" | "trusted-role-only" | "self-harm-only",
"evidence": "<quoted line for a reason code>"}. Claims already in your claims file need not be repeated here.

## Version 4 (9 Dec 2026, after K2), pasted with the rest: see `DROP-RULE.md` Version 4 for the full text
- `known-issue` needs the same root cause from the README's known-issues section, a list it links as known issues, or
  a cited prior audit (not fixed), quoted. A tool's output (V12, bots) is an `eligibility_note`, never a reason code.
- `did-not-replay` needs `observed`; if the observation is a wrong behaviour, the item is a lead or a claim, not a drop.
- Seen-list format adds `"observed"` (for did-not-replay) and `"eligibility_note"` (optional).
- Every notes bullet starts with a seen or claim id, or with `sound:`. Anything else is a breach the orchestrator
  reopens before the seal (`tools/breach_check.py`).
