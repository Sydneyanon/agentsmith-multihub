# Reviewer B (bridges): candidates, recorded 8 Dec 2026 before the reveal (from the reviewer's hand-back)

- **B1, Medium (possibly QA): GuardCM's Wormhole verifier does not know WormholeRelayerTimelock.sendPayloadToEvm
  (6 args).** Every CM schedule via WRT reverts (WrongSelector); the raw-relayer route the guard accepts is rejected on
  L2 (source governor is the WRT). CM loses every authorised Wormhole-chain action. `test_B1_guardRefusesWormholeRelayerTimelock`.
- **B2, Low: Wormhole 5-arg selector checked against the 7-arg minimum length (324 vs 260).** A 292-byte valid message is
  refused. `test_B2_wormholeFiveArgLengthTooStrict`.
- **B3, Medium candidate: schedule value and Arbitrum/Wormhole refund addresses unchecked.** CM attaches Timelock ETH to
  a whitelisted ticket refunding to itself. `test_B3_arbitrumRefundAddressesUnchecked`. Final L2 refund argued, not measured.
- **B4, Low: a registered bridge mediator can never be unregistered** (zero verifier rejected).
  `test_B4_bridgeMediatorCannotBeUnregistered`.
- Notes, untested: L2 `value` field unchecked; failed messages replayable later/out of order (generic); CM can
  pre-schedule an identical batch so `governor.queue` reverts (only when every call is CM-whitelisted).

Checked sound: packed-payload parsing on both sides, decode parity guard vs bridge for all five routes, L2 sender /
chain / replay checks, WRT access control and fee handling, delegatecall storage layout.
