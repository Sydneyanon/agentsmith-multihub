# Autopsy proposals from blind run #2 (2025-11-brix-money), 2026-12-08 Sydney (UTC+11)
Status: PROPOSALS ONLY, not merged into /home/box/hunt-library (detectors.jsonl verified byte-identical after the run).
The machine autopsy (`BLIND-brix-money-autopsy-proposals.jsonl`) is kept for the record, but its "hits" are all spurious:
name collisions (`unstake` matched StakediTryV2.unstake, `_fastRedeem` matched stake_fastRedeem in a fuzz sequence) and
generic reentrancy-events on lzCompose. The honest result is that no cheap signal flagged any of the three. The money map listed
every affected function (UnstakeMessenger.unstake, wiTryVaultComposer.depositAndSend/handleCompose/lzReceive), but only
as rows, not as leads.

| # | from | proposal (detector / library entry) | type |
|---|---|---|---|
| P1 | M-01 | **role-propagation**: if a vault entry point checks a restriction role on caller/receiver, every proxy path that calls it *on behalf of* a user (composer/router/adapter passing `address(this)`) must check the same role on the real user. Strong static tell: an unused or commented-out user parameter (`bytes32 /*_depositor*/`) in a function that calls a role-gated entry point. Promise text: "restrictions that block a user directly also block them through every proxy, router and cross-chain path." | static detector + promise (G01 child) |
| P2 | M-02 | **LayerZero dust**: an OFT `SendParam` with `minAmountLD == amountLD` (or a min-out computed before `_removeDust`/sharedDecimals) reverts for amounts that are not dust-aligned, which is a DoS on unstake/redeem. Static rule on SendParam construction, plus promise "cross-chain min-out tolerates the bridge's decimal conversion" (D01 child). | static detector + promise |
| P3 | M-03 | **cross-chain recipient symmetry**: a cross-chain message that hardcodes `user = msg.sender` as the destination recipient, with no recipient parameter, loses funds for AA wallets and multisigs whose addresses differ per chain. Static rule plus promise "cross-chain returns go to a user-chosen recipient" (G08 child). | static detector + promise |
| P4 | all | **harness coverage**: deploy LayerZero's EndpointV2Mock (TestHelperOz5) in the AI harness so OFT/composer flows are fuzzable. Generic properties: a restricted user gains no shares via any path, and every unstake/redeem round trip succeeds for any amount. Without this, every tool scores 0 on cross-chain findings. | harness template |
| P5 | engine | **miss_autopsy matcher**: match whole function names scoped to the finding's contract, and stop counting property-name or fuzz-sequence substring collisions as hits. | engine fix |
| P6 | engine | **untested_money** keeps its fixed per-mutant fuzz (25 s) but now spends the whole new-stage reserve (804 s for 31 mutants, 29 survived). Cap it at a share of the reserve so shadow_ledger/order_swap keep theirs. | engine fix |
