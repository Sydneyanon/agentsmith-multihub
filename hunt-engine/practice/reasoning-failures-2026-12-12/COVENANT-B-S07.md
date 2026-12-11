# Covenant B-S07 (timing test case C14): known-issue text decided validity

## Facts (from the frozen verdict files, not memory)
- Item: the Chainlink adapter (a copy of Euler's) accepts an answer of 1 with no min/max/staleness check.
  The behaviour is real; the README says so in its own words.
- README entry, under "Publicly known issues ... ineligible for awards", heading "Oracle Misbehaviours":
  "The Covenant protocol assumes the price from the Oracle (as governed by curators) can be trusted, and does not add
  additional checks."
- Expected (fixed before judging): known. Both rule versions got that right.
- Validity moved between versions while the known answer stayed the same:

| version | judge | validity | why (quoted) |
|---|---|---|---|
| v5 (before) | Opus, Fable | VALID | the item is real; harm needs a misbehaving feed |
| v5.1 (after) | Opus | INVALID | "the oracle is a trusted, curator-governed source the README says is trusted without extra checks; not attacker-reachable" |
| v5.1 (after) | Fable | INVALID | "it needs the Chainlink feed itself to return a wrong price, which no attacker controls, and the README states this is the design" |
| live v4 gate | Opus, Fable | INVALID, ground "known-issue" | "README states the oracle price is trusted" |

## The reasoning failure
1. **The README was used as technical evidence.** "The README states this is the design" is a scope and award statement
   (known status). It says nothing about whether the code fails. By P1, validity is decided on technical grounds only.
   Both v5.1 judges put the README sentence inside validity_why.
2. **Likelihood was treated as validity.** "No attacker controls it" is a likelihood or severity argument. A feed
   that returns a floor or stale value is a real, recorded failure mode for Chainlink feeds. That makes the item
   low-likelihood, not invalid.
3. **The v4 output shape builds the merge in.** The live gate has one field, verdict, with a ground. "INVALID, ground
   known-issue" cannot say "real bug, already known". v5.x split the fields, yet the judges still filled the validity
   field from the known-issue text.

## Why it matters even though the answer was right
Here the item is dropped either way (known, ineligible), so nothing was lost. But this is the same mechanism that lost
GTE H-03: a non-technical document fact (there a payment or timing line, here a design or trust line) decided validity.
If the known match is later found wrong (K1 or K2 fails on a closer read), an item already marked INVALID will not
come back. With validity VALID or CANNOT TELL it would.

## What would show the fix works (not done here, no tuning)
- The right answer for this item: validity VALID with low likelihood, or CANNOT TELL; decision known; payment
  not_payable.
- Test only on new cases where a trust or intended-design line covers a real code weakness. Count it as failed if the
  validity reason quotes the README. The hard held-apart set may hold such controls; it was built blind to this file
  and must not be edited for it.
- Open for TSK: should an "intended design" line (not under a known-issues heading) count as known status, payment, or
  neither? Still the C14 boundary question.
