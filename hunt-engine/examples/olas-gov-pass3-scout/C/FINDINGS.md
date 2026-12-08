# Reviewer C (governance): candidates, recorded 8 Dec 2026 before the reveal (from the reviewer's hand-back)

- **C-01, Medium: anyone can cancel the GuardCM check proposal, permanently blocking the CM's pause.** GuardCM.pause
  needs state == Defeated; inherited Bravo `cancel` lets anyone cancel once the proposer's veOLAS decays below threshold
  (and a Defeated proposal can be canceled); or a 5000-veOLAS holder front-runs by proposing the configured id and
  canceling it. Tests: `test_C01_anyoneCancelsDefeatedCheckProposal_blocksCMPause`, `test_C01c_frontRunProposeAndCancelCheckProposal`.
- **C-01b, Low/Medium: anyone can cancel a Succeeded/Queued DAO proposal after the proposer's power decays.**
  `test_C01b_anyoneCancelsQueuedDaoProposal_afterProposerPowerDecays`. Likely judged inherited OZ behaviour.
- **C-02, Medium (judge-dependent): while paused the CM removes the guard (Safe self-call setGuard(0)), so the DAO's
  unpause restores nothing.** `test_C02_pausedCMRemovesGuard_unpauseIneffective`.
- **C-03, Low/Medium: operations scheduled while paused / while whitelisted stay executable after unpause /
  de-whitelisting** (guard never checks execute). `test_C03_*`, `test_C03b_*`.
- **C-04, Low/Medium: a Defeated check proposal stays Defeated forever; CM can re-pause any time after an unpause.**
  `test_C04_checkProposalDefeatedForever_CMRepausesAfterUnpause`.
- **C-05, Medium: guard ignores call value and bridge refund addresses (same as A-01 / B3).** `test_C05_*`, `test_C05b_*`.
- **C-06, Low: WRT 6-arg selector rejected by the Wormhole verifier; 5-arg min length 324 (same as A-02 / B1 / B2);
  IncorrectDataLength error args swapped.** `test_C06_wormholeRelayerTimelockSelectorRejected`.

Checked sound / known: GovernorTimelockControl vs OZ 4.8.3, governorDelay < minDelay deadlock (in-scope CAUTION comment:
known/admin), CM front-running queue with an identical operation (OZ WARNING; execute still works), decode parity,
Safe transaction shapes, enum order.
