# Olas governance blind #4: pre-reveal triage of the BASELINE run (written before the sealed report is opened)

Run: `runs/blind-olas-gov-20261208-082052` (stage 1 under the pre-Megapot engine; stage 2+ resumed at 08:56 after the
first process tree died at 08:28). Harness: `examples/olas-gov-blind-harness` (v1, frozen, written blind).
Sealed report: still unopened. Only the harness author's PRE-RUN-NOTES (H1, H2) were recorded before the run.

## Broken properties (7, all reproduce on replay)

| Property | Tools | Needs | My verdict |
|---|---|---|---|
| guard_liveness_wormhole_wrt | Foundry s/l, Medusa s/l, time_adversary | only `cm_scheduleBridged` (+ optional whitelist) | **Candidate real (H1, pre-registered by the AI step)**: GuardCM rejects a correctly whitelisted Wormhole call routed through WormholeRelayerTimelock, so the multisig cannot do an authorised action. Liveness / Low-Medium. |
| guard_liveness_wormhole_5arg | Foundry s/l, Medusa l, time_adversary | only `cm_scheduleBridged` | **Candidate real (H2, pre-registered)**: GuardCM rejects a valid 5-arg `sendPayloadToEvm` (payload-length minimum). Liveness / Low-Medium. |
| governor_delay_ge_min | Foundry, Medusa | `dao_pauseGuard` first | Noise: with GuardCM paused by the DAO the multisig is unrestricted by design and changes the Timelock delay. The property does not exempt the paused state (harness gap). |
| l2_auth_optimism, l2_auth_polygon | Foundry | `dao_pauseGuard` first | Noise: the unrestricted multisig re-points the L2 receiver's trusted source; a later stranger message is then accepted. A trusted admin action. |
| receiver_governor_unchanged | Foundry, Medusa | `dao_pauseGuard` first | Noise: same paused-guard admin path. |
| receiver_funds_only_governance | Foundry | `dao_pauseGuard` first | Noise: same paused-guard admin path. |

Other stages: ItyFuzz 0; forge symbolic timeout; Echidna 0 (short and long); fork_diff, order_swap, shadow_ledger 0;
time_adversary 7 (= the two liveness properties); untested_money 2 (WormholeRelayerTimelock.transferTokens /
sendPayloadToEvm, hot-function list only).

Harness fix for pass 3+: the five noise properties must hold only while GuardCM is active (same masking lesson as LZ
v1.3: one admin escape hatch hid everything else in those properties for the whole run).

## Prediction (before reveal)
- If GuardCM selector/length handling for Wormhole is a judged finding: 1-2 caught, both credited to the **AI step**
  (pre-registered H1/H2), fuzz only confirmed them.
- Otherwise 0. No High expected from this run.
