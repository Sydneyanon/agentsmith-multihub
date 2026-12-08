# Reviewer A (value flows): candidates, recorded 8 Dec 2026 before the reveal (from the reviewer's hand-back)

- **A-01, Medium (possibly High): GuardCM ignores ETH values and refund/value arguments of bridge calls.** GuardCM
  `_verifySchedule` decodes `values` and never reads them; ProcessBridgedDataArbitrum checks only `to`/`data` (ignores L2
  call value, submission cost, both refund addresses); ProcessBridgedDataWormhole ignores receiverValue, refundChain,
  refundAddress; VerifyBridgedData skips each packed `value`. The CM can route Timelock ETH to itself through a
  whitelisted bridge call. Tests: `test_A01_cmSpendsTimelockEthOnArbitrumTicketWithOwnRefundAddresses`,
  `test_A01b_cmSpendsTimelockEthAsWormholeReceiverValueWithOwnRefund`. Limit: mocks don't model the final L2 refund.
- **A-02, Medium: WormholeRelayerTimelock (6-arg sendPayloadToEvm) vs ProcessBridgedDataWormhole (5/7-arg only).** As a
  registered mediator every CM schedule through the WRT reverts (WrongSelector), and a mediator cannot be unregistered;
  if whitelisted as a plain L1 call instead, the L2 payload is unchecked and the refund goes to the CM. Tests:
  `test_A02_cmCannotScheduleAnyWhitelistedWormholeCallViaWRT`, `test_A02b_whitelistingWRTGivesCmFullL2ControlAndTimelockEth`.
- **A-03, Low: WRT.transferTokens reverts on no-return (USDT-style) tokens; no sweep.** Test:
  `test_A03_wrtCannotBridgeNoReturnTokenAndTokensStay`.

Reviewer's own caveats: A-01 may be judged "CM trusted" or be in earlier Olas reports; A-02 could be judged config.
Checked sound: payload parsing offsets (V12 claim), WRT fee handling, messenger replay/value checks, Burner.
