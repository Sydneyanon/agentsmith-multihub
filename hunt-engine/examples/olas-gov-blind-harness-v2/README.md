# Olas governance BLIND harness (2026-01-olas, autonolas-governance, pinned contest commit)

> v2 (2026-12-08): extended copy for library v1.1 pass 2 / harness rules v1.4. See PRE-RUN-NOTES-v2.md for the 16 added
> properties, new wrappers and mocks, top-20 promise coverage (promise-coverage.json) and the v2 hypotheses.

Written only from the in-scope code, its NatSpec, `docs/` (governace_bridge.pdf, guardCM_modular_approach.pdf,
Vulnerabilities_list_governance.pdf, configuration.json), `audits/`, CONTEST-README.md and the V12 known-issues list.
No findings, reports or web were used. Nothing targets the two V12 items (manual byte parsing in
`_processData` / `_verifyBridgedData`); the generic properties would still notice any effect on real executions.

Files: `Setup.sol`, `Properties.sol`, `TargetFunctions.sol`, `HuntBridgeMocks.sol` (offline bridge / Safe / target
mocks), `smoke/` (a CryticTester and the forge smoke test `HuntSmoke.t.sol`; copy them next to the harness to run).

## Deployed REAL (from the target repo)
- OLAS, veOLAS, wveOLAS (vote source; three actors lock 100k OLAS for 3 years), `Timelock` (OZ 4.8.3
  TimelockController; proposers/executors: GovernorOLAS and the community-multisig Safe; admin renounced),
  **GovernorOLAS** + in-scope **GovernorTimelockControl** (votingDelay 1 block, period 50 blocks, threshold 1e18,
  quorum 3 %, governorDelay = minDelay = 1 h).
- **GuardCM** (owner Timelock, multisig = mock Safe, governor = GovernorOLAS) with the governance check proposal set
  to a real proposal created at setup; **ProcessBridgedData{Optimism,Gnosis,Polygon,Arbitrum,Wormhole}** registered as
  L2 verifiers for six L1 mediators (OP CDM, Gnosis AMB, FxRoot, Arbitrum Inbox, Wormhole relayer, and
  WormholeRelayerTimelock), baseline whitelist: `l1A.setValue` and `Burner.burn` on L1, `l2A[b].setValue` on each L2.
- **OptimismMessenger**, **WormholeMessenger** (source governor = WormholeRelayerTimelock, as in the repo's
  proposal_09 script; source chain = wormhole 2), **WormholeRelayerTimelock** (timelock-only), in-repo L2 receivers
  **HomeMediator** (Gnosis) and **FxGovernorTunnel** (Polygon) (out of scope, used as real receivers), **Burner**.
- BridgeMessenger and VerifyData / VerifyBridgedData are exercised through the contracts that inherit them.

## Mocked (HuntBridgeMocks.sol), one EVM, chains identified by chain id (L1 = block.chainid, OP 10, Gnosis 100,
Polygon 137, Arbitrum 42161, Wormhole L2 42220 / wormhole id 14)
- `HuntOptimismCDM`: `sendMessage(address,bytes,uint32)` payable; `xDomainMessageSender()` reverts outside a relay
  (as OP); failed relays stay replayable, successful ones never relay twice.
- `HuntGnosisAMB`: `requireToPassMessage(address,bytes,uint256)`, `messageSender()` (0 outside execution); one attempt.
- `HuntFxPortal`: `sendMessageToChild(address,bytes)`, delivery calls `processMessageFromRoot(stateId, rootSender, data)`.
- `HuntArbitrumInbox`: `createRetryableTicket` / `unsafeCreateRetryableTicket` (8 args); delivery = call from the
  aliased L1 sender (`vm.prank`), failed tickets redeemable.
- `HuntWormholeRelayer`: `quoteEVMDeliveryPrice` (base cost + receiverValue), 5- and 7-arg `sendPayloadToEvm`
  (exact msg.value required); delivery `receiveWormholeMessages(payload, [], sourceAddress, sourceChain, deliveryHash)`,
  `redeliver` re-sends the same VAA hash, `sendFromForeignChain` models a message emitted on another wormhole chain.
  `HuntWormholeCoreTokenBridge`: `messageFee`, `transferTokens` (pulls the approved tokens).
- `HuntSafe`: Safe-like `execTransaction` → guard `checkTransaction` (11 args) → CALL / DELEGATECALL → revert on
  failure → `checkAfterExecution`; `setGuard` self-call only. Signers abstracted as the harness (CM).
- `HuntTarget`: protocol contract owned by the right executor per chain (Timelock on L1, receiver on L2, aliased
  Timelock on Arbitrum); every successful owner-only call is logged in `HuntCtx` with the origin stamp of the
  transaction that caused it (DAO, CM, CM_UNGUARDED, ATTACKER). Bridges stamp messages at L1 send time and restore the
  stamp at delivery. This log is the end-to-end ground truth for the auth and guard-scope properties.

## Wrappers
`dao_*` (as the Timelock: L2 messages on every route incl. WRT with refunds, WRT token bridging, whitelist toggles,
pause / unpause, check-proposal), `gov_*` (propose 7 proposal kinds incl. guard config, OP message, WRT message,
updateGovernorDelay; vote; queue; execute; cancel), `cm_*` (schedule L1 leaves and bridged payloads for six routes
with fuzzed leaves: authorised / unauthorised selector, other contract, arbitrary selector, receiver self-call
re-pointing the governor, other chain's contract, native value; receiver choice; scheduleBatch with an extra L1 leaf;
byte mutation of the inner bridge call or the whole schedule calldata; execute; raw: cancel, updateDelay, self-call,
delegatecall, bridge send bypassing the Timelock, malformed data; pause), `relay_*` (deliver any message of any
bridge, Wormhole redelivery), `atk_*` (direct receiver calls, non-governance L1 sends, foreign wormhole chain with the
WRT/Timelock address, WRT by strangers, GuardCM admin by strangers), `olas_sendToBurner`, `burner_burn`, `hunt_*`.

## Properties → promise
| property | promise |
|---|---|
| property_l2_auth_{optimism,gnosis,polygon,arbitrum,wormhole} | B03 README-XCHAIN-ONLY-L1-TIMELOCK |
| property_l1_auth, property_guard_config_integrity, property_wrt_timelock_only | G01 |
| property_receiver_governor_unchanged | G01 README-SOURCE-GOVERNOR-SELF-CALL-ONLY |
| property_wormhole_delivery_once | B01 |
| property_receiver_funds_only_governance, property_wrt_token_accounting | A01 |
| property_guard_scope_{l1,optimism,gnosis,polygon,arbitrum,wormhole} | G06 README-GUARDCM-WHITELIST |
| property_guard_no_delegatecall_selfcall | G06 README-GUARDCM-NO-DELEGATECALL-SELFCALL |
| property_guard_pause_rules | G06 README-GUARDCM-PAUSE |
| property_guard_liveness_{l1,optimism,gnosis,polygon,arbitrum,wormhole,wormhole_5arg,wormhole_wrt} | G11 README-GUARDCM-LIVENESS |
| property_wrt_exact_cost_and_refund | G08 |
| property_burner_burns_all | A01 README-BURNER-BURNS-ALL |
| property_governor_eta | T03 README-GOVERNOR-DELAY |
| property_governor_not_early | T03 |
| property_governor_exec_requires_success | V01 |
| property_governor_exec_once, property_governor_canceled_never_executes | V03 |
| property_governor_delay_ge_min | X01 README-GOVERNOR-DELAY |

Guard-scope uses "ever authorised by the DAO" keys (no false positive when the DAO revokes between schedule and
execution). Liveness is split per route so one broken route does not mask the others.

## Known signal from reading the code while building (not from findings; expect these to break fast)
- `property_guard_liveness_wormhole_wrt`: WormholeRelayerTimelock's `sendPayloadToEvm` has 6 args, the Wormhole
  verifier only accepts the 5-/7-arg relayer selectors, so a CM schedule through WRT is always refused; and since the
  L2 source governor is WRT, a CM schedule through the relayer directly is accepted by the guard but refused on L2.
- `property_guard_liveness_wormhole_5arg`: MIN_WORMHOLE_PAYLOAD_LENGTH (324) matches the 7-arg layout; short 5-arg
  messages are refused.

## NOT covered
- Real bridge security (guardian signatures, OP proofs, AMB validators, state sync) and real gas / fee economics.
- veOLAS / wveOLAS / VoteWeighting internals (out of scope; documented known issues there).
- Timelock role changes by the DAO, changing bridge params / verifiers after setup, other Safe modules.
- The CM is the Timelock canceller (OZ grants proposers CANCELLER_ROLE) and GuardCM only checks schedule /
  scheduleBatch: cancelling DAO operations is exercised (cm_raw) but not judged by a property.
- Code size: GovernorOLAS is 24,936 bytes; run Foundry with `FOUNDRY_DISABLE_CODE_SIZE_LIMIT=true` (the engine
  already disables the limit for Medusa / Echidna).

## Smoke test
`FOUNDRY_DISABLE_CODE_SIZE_LIMIT=true forge test --match-contract HuntSmokeTest`: legit DAO message executes on all
five bridges, spoofed / foreign / replayed ones do not, CM bridged schedules execute on OP / Gnosis / Polygon /
Arbitrum (Wormhole: accepted by the guard, refused on L2), governor propose→vote→queue→execute, WRT tokens, burner,
pause rules; all properties hold at the end of each test.
