# Megapot BLIND #3: pre-reveal notes (2026-12-08 08:17 UTC); every tool stopped, sealed report still unread
Run: /home/box/hunt-engine/runs/blind-megapot-20261208-074107 (45 min, new stages all, engine v1.2 + LZ v1.3 + partial stage-2 summaries + code-size env; harness by Grok, unchanged).
Only the count line was read: 11 unique (3 H / 8 M per PROGRESS.md).

## What the engine produced
- Stage 2: Foundry, Medusa and Echidna (short + long) each broke the same two properties; ItyFuzz 0 (231 s).
  No crash: the race fix held again.
- Repros: 16/16 reproduce (8 per property).
- Stage 3: forge-symbolic timeout with 0 passed; Halmos timeout with 0; echidna-verify 1 verified; forge-mutate partial (3 killed / 14 survived).
- New stages: fork_diff 0; order_swap 0 (not applicable); shadow_ledger 0 (no shadow model).
  time_adversary 4 (all drawing_liveness = the same artefact). untested_money 6 (buyTickets x2, runJackpot,
  emergencyRefundTickets, scaledEntropyCallback, claimWinnings: money lines not covered by the properties).
- Static: Slither 47, Aderyn 118, Wake failed (no JSON), money map 13 functions; 159 unique in-scope leads.

## My triage BEFORE the reveal
1. property_drawing_liveness (1 call: keeper_runJackpot(1)). HARNESS ARTEFACT. runJackpot refunds msg.value - fee to
   msg.sender; the caller is the harness contract, which has no receive(), so it reverts "Refund transfer failed".
   Only a real issue if the documented keeper can be a contract without receive(); I count it as noise.
2. property_refund_le_paid (bridge_buy with a referrer -> claim -> emergency mode -> admin_setReferralFee(0) -> emergencyRefundTickets).
   PLAUSIBLY REAL: the refund paid the full 1e6 ticket price while the referral share was already credited to the
   referrer at purchase. It looks like the refund uses the CURRENT referralFee, not the fee at purchase, so it over-refunds
   and leaves the pool short. It needs an admin fee change in between, so severity is uncertain (an admin-config trigger,
   not an attacker). I have not checked whether a refund over-pays with no fee change.
Prediction: at most 1 of the 11 H/M is matched by fuzzing (break 2, if the contest has a refund/referral finding).
I expect untested_money's runJackpot / claimWinnings / buyTickets leads to sit near real findings without proving them.
