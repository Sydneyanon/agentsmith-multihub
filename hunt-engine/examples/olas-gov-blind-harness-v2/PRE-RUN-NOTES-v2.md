# Olas governance BLIND harness v2: pre-run notes (2026-12-08, before any v2 run, report sealed unread)

- v2 = copy of `olas-gov-blind-harness` (v1, frozen) extended for library v1.1 pass 2 (61 promises, rarest first) and
  harness rules v1.4 (`prompts/02-harness.md`). Written by an Opus 5.5 subagent, blind: no web, no sealed report, no
  findings files (the V12 `*findings*.md` in the target was NOT opened this time; v1 had read it), no baseline run
  results except `stage1/money-map.md` and `stage1/model.json`. Same model-memory caveat as v1.
- All 36 v1 properties are kept unchanged in meaning; 16 properties added (52 total). Promise tags: a `/// <ID>` line
  directly above each new `function property_...`.

## Top-20 coverage (engine regex check: 14 bound, 6 declared, 0 missing)
| # | id | status | property / reason |
|---|---|---|---|
| 1 | B04 | bound (v2) | property_route_live_{optimism,gnosis,polygon,arbitrum,wormhole} |
| 2 | B03 | bound (v1) | property_l2_auth_* |
| 3 | B02 | bound (v2) | property_l2_all_leaves_executed |
| 4 | G08 | bound (v1+v2) | property_wrt_exact_cost_and_refund, property_cm_no_value_leak |
| 5 | B01 | bound (v1) | property_wormhole_delivery_once |
| 6 | L09 | declared | no staking / slashing in scope |
| 7 | G01 | bound (v1) | property_l1_auth, property_guard_config_integrity, property_wrt_timelock_only, property_receiver_governor_unchanged |
| 8 | G11 | bound (v1+v2) | property_guard_liveness_*, property_guard_gas_bounded |
| 9 | G06 | bound (v1+v2) | property_guard_scope_*, property_guard_no_delegatecall_selfcall, property_guard_pause_rules, property_guard_unpause_sticks |
| 10 | G09 | bound (v2) | property_wrt_usdt_like_token, property_wrt_fee_token |
| 11 | X02 | bound (v2) | property_wrt_relayer_params |
| 12 | A01 | bound (v1) | property_receiver_funds_only_governance, property_wrt_token_accounting, property_burner_burns_all |
| 13 | V02 | bound (v2) | property_vote_weight_matches_lock |
| 14 | G12 | declared | no proxy / initializer / upgrade; constructor immutables only |
| 15 | O01 | declared | no price feed; Wormhole quote read live (covered by X02/G08 properties) |
| 16 | D01 | declared | no cross-token / cross-chain amount conversion in scope |
| 17 | X01 | bound (v1) | property_governor_delay_ge_min |
| 18 | G07 | bound (v2) | property_no_reentry |
| 19 | G13 | declared | no in-scope signature verification (Safe signatures ignored, castVoteBySig = OZ 4.8.3) |
| 20 | P01 | declared | no fixed-point maths in scope |
Further down the list also tagged: K01 (property_guard_revocation_effective, property_governor_queue_live), K04
(property_cm_no_value_leak), V03 (property_governor_queue_live). K02 / K03 declared n/a in `promise-coverage.json`
(constant limits only; every provider address is immutable).

## New properties (Properties.sol, v2 block)
| property | promise | what breaks it |
|---|---|---|
| property_guard_revocation_effective | K01 | a CM op executes while the guard is active although `checkTransaction` on its exact schedule calldata now reverts (scheduled while paused, or before a whitelist revocation / bridge-param change) |
| property_guard_unpause_sticks | G06 | CM pauses again with the check proposal that was already past its deadline when the DAO unpaused |
| property_governor_queue_live | V03, K01 | `governor.queue` reverts for a proposal in state Succeeded |
| property_cm_no_value_leak | G08, K04 | ETH / OLAS / Timelock OLAS allowance of actors, the Safe, the re-entrant receiver or their Arbitrum aliases grows during a guarded CM execution, a CM-tagged delivery or a CM ticket cancel |
| property_l2_all_leaves_executed | B02 | a delivered DAO message logs fewer/more governed calls than it carried |
| property_route_live_{5 routes} | B04 | a fresh DAO message on a route does not execute, or the receiver's governor changed outside a DAO delivery |
| property_wrt_usdt_like_token / _fee_token | G09 | WRT.transferTokens reverts, or leaves tokens / allowance behind, for a USDT-style / fee-on-transfer token |
| property_no_reentry | G07 | a re-entrant refund receiver gets WRT or a receiver entry point to accept a nested call |
| property_wrt_relayer_params | X02 | WRT's relayer call differs from the documented one (7-arg, exact quote incl. receiverValue, gas >= MIN_GAS_LIMIT, refundChain = L1, caller's refundAddress, target chain) |
| property_vote_weight_matches_lock | V02 | a vote adds a weight different from `veOLAS.getPastVotes(voter, snapshot)`, or a second vote succeeds |
| property_guard_gas_bounded | G11 | measured GuardCM gas, extrapolated linearly from a small and a large authorised schedule to a 128 KiB transaction, exceeds 30M (uses a delta, so fixed overhead is not extrapolated; works under Medusa's 12.5M tx gas) |

## New / changed wrappers (TargetFunctions.sol, v2 block)
- K01 admin-in-flight: `dao_setBridgeParams` (restore / migrate the OP L2 mediator to `opMessenger2` / disable the WRT
  route) callable with CM schedules and messages in flight; `gov_propose` kind 7 = `Timelock.updateDelay` through the
  real governor (interleaves with kind 3 `updateGovernorDelay`); existing whitelist / pause / check-proposal setters.
  CmOp now stores its schedule calldata so `cm_execute` re-runs the guard at execution time.
  Guard liveness flags are suppressed for a route whose params the DAO changed.
- K04 attacker-chosen target/data: `cm_scheduleCustom(toSel, dataSel, rawTo, rawData, valueSel, delaySel)`: target from
  {l1A, l1B, OLAS, Timelock, GuardCM, governor, Burner, WRT, Safe, raw}, data from {setValue, OLAS transfer / approve,
  grantRole(PROPOSER), updateDelay, a recorded proposal's batch with salt = its description hash, raw bytes,
  setOther}, value from {0, 1 gwei, 1 ETH, all Timelock ETH}.
- G08 refunds: `cm_scheduleBridgedEx` (Arbitrum retryable / 7-arg Wormhole with fuzzer-chosen excess value, refund
  addresses and refund chain), `relay_arbCancel` (beneficiary cancels a ticket).
- G09 / G07 / X02: `dao_wrtTransferWeird` (USDT-style and fee-on-transfer tokens), `dao_sendWrtEx` (receiverValue,
  gas limit below MIN, excess, refund to EOA / Timelock / re-entrant receiver).
- B04 / B02: `probe_daoRoute`; `dao_sendL2` records the expected governed-call count of every DAO message.
- V02: `ve_action` (increaseAmount / increaseUnlockTime / withdraw / createLock); 4th voter `0x40000` with a 5-week lock.
- G11: `cm_gasProbe(route, n, pad)`; `receive()` on the harness.
- Mocks: Arbitrum Inbox now enforces `msg.value >= l2CallValue + maxSubmissionCost + gasLimit * maxFeePerGas`, pays the
  excess to `excessFeeRefundAddress` (aliased for contracts in the safe variant) and supports beneficiary cancel;
  Wormhole relayer records its last call and pays an unused-gas refund to the 7-arg `refundAddress`; token bridge
  accepts no-return tokens and counts what it really received; new `HuntNoReturnToken`, `HuntFeeToken`, `HuntReenter`.
  v1 Arbitrum payload builder now pays the ticket fee (`l2CallValue + GAS_L2`), `cm_pause` reads `guard.governor()`.

## AI-STEP HYPOTHESES (v2; recorded before any v2 run; H1/H2 are v1's)
A scratch-only exploration test (not part of the harness; deterministic, no fuzzing) confirmed that each property below
CAN be broken through the clamped wrappers, so expect these to break fast; that is evidence the harness can express
them, not that a judge would accept them.
- H3 property_cm_no_value_leak (G08/K04): GuardCM authorises only (target, selector, chainId). It never checks the
  ETH value of a schedule leaf, the Arbitrum `excessFeeRefundAddress` / `callValueRefundAddress`, or the Wormhole 7-arg
  `refundChain` / `refundAddress`. So a CM operation on a whitelisted L2 call can send Timelock ETH to an address the CM
  controls: the excess deposit, the cancel refund of `l2CallValue`, or unused-gas refunds. Exploration: an authorised
  Arbitrum ticket with 1 ETH excess to an actor, and an authorised 7-arg Wormhole call with refund to an actor, both
  leaked.
- H4 property_guard_revocation_effective (K01): the guard checks only `schedule` / `scheduleBatch`; `execute` is
  unchecked. Operations scheduled while the guard was paused, or before the DAO revoked a whitelist entry or re-pointed
  bridge params, still execute after `unpause` / revocation ("restricting the CM functionality back" does not reach
  in-flight operations). The DAO cannot cancel them: the Timelock holds no CANCELLER_ROLE and the governor only
  cancels its own ids. Possibly by design.
- H5 property_guard_unpause_sticks (G06): `Defeated` is terminal, so once the check proposal is Defeated the CM can
  pause again right after every DAO `unpause`, unless the DAO also calls `changeGovernorCheckProposalId`.
  This contradicts "inactive for about a week".
- H6 property_governor_queue_live + v1 property_governor_delay_ge_min (V03/X01/K01): `GovernorTimelockControl.queue`
  schedules with `governorDelay`. `Timelock.updateDelay` can raise `minDelay` above it, through a passed proposal or a
  CM operation, and nothing checks this. Every later queue then reverts with "insufficient delay". That includes the
  `updateGovernorDelay` proposal that would fix it, so governance is bricked and only the CM (Timelock proposer) can
  restore it. Exploration: one passed `updateDelay(~2 days)` proposal made the next Succeeded proposal unqueueable.
- H7 property_governor_queue_live (V03/G11): the CM, as a Timelock proposer, can schedule the exact operation id of a
  DAO proposal (`scheduleBatch`, predecessor 0, salt = descriptionHash). The guard accepts this when the calls are
  whitelisted. `governor.queue` then reverts with "operation already scheduled". With a very long delay, the governor
  cannot cancel the operation either, because `_timelockIds` is unset. Exploration: a mirrored proposal that only called
  `l1A.setValue` could not be queued.
- H8 property_wrt_usdt_like_token (G09): `WormholeRelayerTimelock.transferTokens` calls
  `IERC20.approve(...) returns (bool)`, which reverts on USDT-style tokens that return nothing. Approving from a
  non-zero allowance would also revert. The fee-on-transfer variant held.
- H9 property_guard_gas_bounded (G11, low): GuardCM, the verifier and `_verifyBridgedData` copy the calldata byte by
  byte about four times, at roughly 1,000 gas per schedule byte. Exploration projected about 131M gas for a 128 KiB
  schedule on every route, so an authorised CM schedule above about 28-30 KiB cannot pass the guard in a 30M-gas block.
- Noted without a property (QA-level): a bridge mediator registered in GuardCM can never be removed, because zero
  verifiers are refused; the DAO can only point it at a verifier that rejects everything. The Wormhole target chain is
  not checked (documented as out of scope in the NatSpec).
A fuzz break of H3-H9 counts for the AI harness step, not for the fuzzer.

## Build / smoke
Scratch copy of the target with the harness in `test/recon` and `@chimera/=lib/chimera/src/`;
`FOUNDRY_DISABLE_CODE_SIZE_LIMIT=true forge test --match-contract HuntSmokeTest`: 10/10 pass (4 v1 + 6 v2:
route probes + leaves, WRT params / re-entry / fee token, CM refunds + custom calls, admin setters in flight, vote
weights, gas probe). All 52 properties hold at the end of each test (`property_guard_gas_bounded` is excluded only in
the gas-probe test, since its bound is hypothesis H9).
