# Proposal: test before dismissal (triage), with a short "check these first" lead file

**Status: QUEUED PROPOSAL ONLY.** Not an RC, not registered, no prereg. The candidate slot stays with
RC-20261209-judge-reasons. Source: TSK, 11 Dec 2026, "Ok, so add this and also whatever other Checks we have queued
for the next run."

## Why

The LW-1 comparison (`hunt-engine/practice/detect-lw1-2026-12-11/results/REPORT.md`) failed, but Sentinel's review
showed where the loss on this bug class actually is: reviewers reached the key bug in 10 of 11 cases and then
dismissed it at triage as "masked", "unreachable", "admin-only", "view / off-chain only" or "nothing lost". Two cases
(P04, P06) were lost between arms purely on that decision. LW-1 leads were never read because they were appended to the
tail of a large lead file.

## The change (two parts, measured separately)

1. **Test before dismissal.** A seen-low or dropped item that names an unsaved, stale or never-written state field
   must get a forge test before its disposition is final. "Masked by another bug" and "only via a privileged path"
   become eligibility notes on the claim, never reasons to drop it. A stale stored field with any on-chain reader is
   not "off-chain only".
2. **Short lead file.** High-confidence detector leads (LW-1 and similar) go in a separate short file named in the
   task file ("check these first"), not appended to `static-leads.json`. Reading is verified from the guard logs
   before any lift is graded.

## Honest limits

- Motivated by the LW-1 set (P01–P12); those cases are tuned-on and can never be its test.
- It adds tests, so investigation cost rises; precision can fall if more weak items get filed as claims.
- Part 1 overlaps PROPOSAL-20261212-triage-rubric (pre-submission triage); they should be merged or ordered before an
  RC is written.

## Test design needed before it becomes an RC (Sentinel's lessons)

- A fresh, frozen set of unseen past-contest cases plus controls, where the current system does not already catch the
  bugs.
- At least 5 runs per arm and lens, lens balanced; a per-run paired metric.
- Same scoring as LW-1: additional independently verified bugs (blind matcher + replayed tests), false leads,
  investigation cost, reproducibility; pass needs at least 2 extra real bugs with cost inside the limit.
