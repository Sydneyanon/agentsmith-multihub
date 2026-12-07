# TRIAGE notes

Runs used: 2 of 15.
- Run 1 (project/.scout5/run-1-forge.log): compile failure. Members' tests had been copied one folder deeper
  (test/scout4/<MEMBER>/), so their `../../contracts/` imports broke. Fixed every subfolder file to `../../../contracts/`
  (imports only, no test logic changed).
- Run 2 (project/.scout5/run-2-forge.log): 9 suites, 29/29 pass. Reproduced:
  - Idle week: REVIEW_A/IdlePeriod (control 857e18; idle 1857e18 paid from P0's 1000e18; P0+2 owes 1000e18, gauge holds 142.9e18;
    lone LP 0), REVIEW_B/IdleWeek + IdleWeek2, REVIEW_C/SkippedPeriod + ClaimOrder, FUZZ/PeriodSkip.
  - Cleared tick overflow: REVIEW_A/ClearedTickOverflow (210.95e18 in both controls, 0 in the bug case),
    FUZZ/BurnedPosition (direct and NFP; claiming before the price leaves avoids the loss).
  - Flash fee: REVIEW_A/ScoutBase test_flashProtocolFeeMeasured: fee 5e14, protocol took 6.25e12 (1.25%) vs 4e14 at 80%.

Known-issue check: KNOWN/README.md lists only FOT tokens and UniV3 publicly known issues. 4naly3er has nothing on
newPeriod / Tick.clear / positionPeriodSecondsInRange beyond gas/NC lines. 4naly3er L-2 cites flash lines 713/718 for
division by zero only (guarded), not the percentage-vs-1/x mis-scaling.
