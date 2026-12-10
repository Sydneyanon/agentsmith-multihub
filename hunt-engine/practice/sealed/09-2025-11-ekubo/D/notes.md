# Reviewer C (chain-step) notes — Ekubo

Outcome: no NEW provable High/Medium chain found. The run's flagship chain (A-06 reward-rate theft, F-01) is
already a proven conditional High. The dust/rounding chains that looked escalatable (F-81, F-98) were tested and
found sound. All findings below start with a seen/claim id or `sound:`.

- sound: The TWAMM shared saved-balance (saved0/saved1 per token pair, Core.updateSavedBalances) is the lynchpin of
  every rounding chain. I verified its two directions: (1) same-side ceil over-refund (A-05/F-05, F-17) genuinely
  reverts the last refunder, but that is dust and self-limited (partial cancel works), already Low; (2) cross-side
  (F-81/F-98) does NOT hold because the opposite side credits bought tokens un-floored and pays them out floored,
  so the shared balance always carries >= the opposite seller's owed amount.
- D-S01: cross-side strand tested (test_explore_crossSideStrand) — victim token1 seller collected exactly its owed
  4.9477e17 after the attacker's 5 over-refunds; no strand. Per v1.7b I wrote the test rather than reasoning it away.
- D-S02: pool-brick-via-saved-underflow tested (test_sound_roundingDeficitDoesNotBrickPool) — at the deficit edge
  (saved0==2) a deposit that runs virtual orders succeeds and a partial cancel refunds; execution only removes
  floor(rate*dt) which is bounded by the deposited ceil, so beforeSwap/virtual-execution can never underflow.
- D-S03: A-05 reframed as co-seller griefing — same root cause as the proven-Low F-05/F-17, not escalatable.
- D-D01: A-06 (F-01) is a proven High; aiming it at RevenueBuybacks as a named victim is the same root cause/test.
  I also checked whether a PAST startTime (a multiple of 256 < now, reachable on mainnet) reproduces A-06: it does
  NOT, because getRewardRateInside returns the full current rate AT PLACEMENT for a past start, so the snapshot is
  captured at the big value and no later gap exists. A-06 strictly needs start==now => block.timestamp % 256 == 0
  (F-32: not on Ethereum mainnet). Flagged D-F01 for chain-specific reachability.
- D-D02: F-04 (A-02) proven Medium; sandwiching does not transfer value to the attacker (depositor gets proportional
  liquidity), so no escalation.
- D-D03: F-14 (proven Medium by F) already captures almost all the parked MEV fee; F-16 adds no capability.
- D-D04 / F-96: non-standard-token short-return-data is out of scope per the README 'Non-Standard EIP-20 Assets'
  known-issue section (quoted in deps.json and dropped.json).
- sound: RevenueBuybacks does not read any oracle/price feed; its only value path is placing/collecting TWAMM
  buyback orders, so the Oracle storage collision (F-03/F-07, proven Medium) has no on-chain money consumer.
- sound: Core.accumulateAsFees burning fees at liquidity==0 (F-36) leaves no stuck debt (extension offsets via its
  own saved balance); it is a Low fee-burn, flagged D-F02 only because it is a real permanent value loss.
- sound: deps.json lists every in-scope cross-contract call (Orders<->Core<->TWAMM, MEVCapture<->Core,
  RevenueBuybacks->Orders, Positions/Router->Core, lens->Core.sload) with argument widths, the forwarded actor and
  the shared-balance units; the only "cannot check" is the deployment chain's timestamp cadence (D-F01).

Memory note: I did not recall or use any judged report/findings list for this contest; all conclusions come from the
code, the fact pool, the README and known-sources in this run.
