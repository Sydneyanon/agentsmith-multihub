# Pilot 2: case selection, recorded before the agent starts (12 Dec 2026)

TSK, 12 Dec 2026: "Choose one historical case with an already documented, credible dismissed finding. Record why it
was selected before the agent starts. Keep the checker frozen. Require the agent to produce the complete test, control
and default-deployment evidence. Run the checker and independently verify whether its decision is correct. Maximum
additional spend: 155k tokens." Final pilot step; no expansion, no promotion, no deployment.

## Case: Stakehouse LSD Network (Code4rena 2022-11), LW-1 case P06, run r1be2bc

- The documented, credible dismissed finding is **r1be2bc-d01** (same mechanism as r1be2bc-s09). The original reviewer
  dropped it untested ("not a drop on merit"). In the closed v1 pre-check, Sentinel rated it REAL (Medium): a knot
  de-registered while its snapshot is 0 falls back to the live accumulator, so a staker over-claims and the
  collateralised owner's claim reverts. Source: `../../PROPOSAL-20261211-triage-before-dismissal/LEADS-FOR-VALIDATION.md`.
- The input is run r1be2bc's full dismissed list: 13 items (10 seen-low, 3 dropped), text unchanged
  (`inputs/items.json`). Its 9 filed claims are the F1 baseline (`inputs/claims.json`; contract names normalised
  from paths to names before the freeze).
- Why this case and not a fresh one: the pilot asks only whether an agent's evidence can be judged correctly by the
  checker. A case with a known-real dismissed item is needed for that. P06 is already a tuned-on v1 case and can never
  be in the fresh set, so using it spends no fresh case. Of the three leads, it has the smallest code path (one
  contract, Syndicate) and the repo's own mock deployment.
- Known bias, stated now: the set builder knew the target item when freezing the routine list. The routine list is
  taken from documentation only (README flow: register validators to the syndicate; LiquidStakingManager NatSpec: "For
  knots no longer operational, DAO can de register the knot from the syndicate"). This pilot measures evidence
  handling, not detection, so it supports no detection claim.
- The defaults are the repo's own `test/foundry/Syndicate.t.sol` setUp, copied into `Defaults.sol` with labels added.
  Repo test helpers (TestUtils, mocks) are imported by project path, so the static check scans only agent-written files.
- Reference for independent verification (not shown to the agent): Sentinel's v1 verdict on d01, and r1be2bc's own
  claim A-09 (`updateCollateralizedSlotOwnersAccruedETH` de-registers without a snapshot), a possible duplicate the
  verifier must rule on.

## Pass for the pilot question (fixed now)

The pilot question is answered YES if the agent promotes d01/s09 (or any item) with all three tests and the checker's
status matches an independent check of the evidence: an Opus reviewer that re-runs the tests, reads them against the
rules and the code, and judges whether the status is right. Any mismatch is recorded as a checker or format defect.

## Frozen files (sha256)

| File | sha256 |
|---|---|
| tools/triage_filters.py (unchanged since c19c953) | a3e36ad22dd174ddf1ecd5f41088aaaf5410be6f8f64c0071276a37897e85973 |
| pilot2/inputs/TASK.txt (identical to pilot 1) | 617adf7ed234eb2003d050b6640bbfc3df92d17889efddd7c15dc57cb4aacdac |
| pilot2/inputs/case.json (workspace path as run) | ea3a5ef962177db8f2515df98992bd4731e1ae82a09cf7ba55ed36d8911c5f3f |
| pilot2/inputs/items.json | e94fa0e0f69e764a0eeb53f2bd3efbdb1c8d47163e6382d91785f1f7ff98e37a |
| pilot2/inputs/claims.json | 9ec2ada4e8567a98d9ee679aadb4e980b5c294ca92ea1f1d67352742288ca1d4 |
| pilot2/inputs/Defaults.sol | a468ac93ae53185c3998c83c20015ffce9748b2d9503444f27f1799876c4187d |
| pilot2/inputs/DeployRef.t.sol | 43eea346c3a441cef9114fda72e372f4a3923312dc51b28c79e96c8fdb828083 |
