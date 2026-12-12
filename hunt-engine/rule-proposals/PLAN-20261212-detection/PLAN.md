# Detection plan after TSK's 12 Dec 2026 redirection (draft, not yet pre-registered)

TSK: "Stop treating verification as the main project. Make the detection engines better." Effort split: detection 70%,
verification 30%. Milestone: **+2 or more additional independently verified Medium/High bugs on unseen historical
cases compared with the current system**, with no rise in unacceptable false positives, reproducible results, Sentinel
verification, and no production changes.

Verification status: hv2.1 was ACCEPTED (review 3) and is frozen. From now on only maintenance.

## What the evidence already says (so we do not rediscover it)

1. **Bugs are lost mainly at triage, not perception.** In LW-1, reviewers reached the key mechanism in 10 of 11 cases
   and then dismissed it as masked, admin-only, view-only or low impact (Sentinel, LW-1 REPORT).
2. **Rescue works, but is noisy.** The dismissal re-check recovered real missed bugs: 3 of 20 sampled promotions were
   solid new Medium+ findings. It also promoted 3.2 items per run, many of them junk (pre-check RESULT, NO-GO).
   Checker v5 and hv2.1 + judge now exist to filter exactly that junk.
3. **Tool leads were never read.** LW-1's leads were appended to a 160–680 KB file. Any new engine output needs a short
   list the reviewer must answer, item by item.
4. **Run-to-run noise is large.** Same-input runs flip about 18% of cells, so an arm-vs-arm design on about 11 cases
   cannot show +2. A paired design is needed.
5. **Prior exposure inflates scores on famous contests.** Contests that ended after the model's knowledge cutoff
   (June 2026) avoid it.

## Experiment D1: rescue stage on unseen contests (the first candidate, one at a time)

**Candidate.** After the current system's normal run, every dismissed or seen-low suspicion goes through a rescue
stage:
- an isolated agent writes a test for it;
- checker v5 (README scope, known issues, privilege), then hv2.1, then the judge;
- only VERIFIED items, plus HUMAN_REVIEW items that a human then accepts, count as found.

**Paired design.** The candidate arm is the same runs as the current arm, plus the rescue stage. Run-to-run noise
therefore cancels: an extra find is a key bug the current runs dismissed and the rescue recovered.

**Set.**
- 12–16 Code4rena or Sherlock contests that ended after June 2026 and have published reports with High/Medium findings;
- not on the hub, holdout or exclusion lists;
- vulnerable commit plus a fixed commit where one exists;
- built and frozen with a blind key before any run, using the existing pre-registration contract.

**Measures.**
- Extra key High/Medium bugs found and VERIFIED, then confirmed by Sentinel.
- False positives: rescued items that are not real bugs, by Sentinel on all of them. Each rescued test is also re-run
  on the fixed code.
- Cost.

**Pass rule.** At least 2 extra key High/Medium bugs, with Sentinel-confirmed junk at most the current system's own
claim-junk rate.

**Cost estimate.**

| Part | Tokens |
|---|---|
| Base runs (about 2 runs × 16 contests, at LW-1's per-run rate) | about 4.5M |
| Rescue stage | about 1.5M |
| Judges and Sentinel | about 0.5M |
| **Total** | **about 6–7M**, with a hard cap per stage |

**Needs TSK's yes before the spend.**

## In parallel, cheap (CPU only): CU-1 missing co-update leads

The seven bugs LW-1 missed (P06–P12) are mostly "updated on one path but not its sibling":
- unstake vs claim baseline;
- recordStakingError vs recordStakingEnd;
- undeploy vs deploy;
- the irrevocable vs revocable issue branch;
- transferMint vs mint;
- the transfer hook vs mint.

CU-1 (`practice/detect-cu1/co_update.py`, prototype) compares sibling and inverse functions and co-written variables. It
is developed on the LW-1 set (a dev set, already seen).

CU-1 enters a measured experiment only if both hold:
- tool-only recall on P06–P12 is at least 3 of 7;
- the key lead ranks in the top 10 per project.

If it does, it becomes the D2 candidate, delivered as a short must-answer list.

## Not doing

- Another verifier redesign.
- Unscoped giant reviews.
- Documents without a run behind them.
- Synthetic-only claims of improvement.
