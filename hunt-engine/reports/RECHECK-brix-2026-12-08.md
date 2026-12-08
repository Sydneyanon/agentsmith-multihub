# Brix RECHECK (NOT BLIND — recall/regression only) — 2026-12-08, Sydney (UTC+11)

**Label: NOT BLIND.** The C4 report for 2025-11-brix-money was read at 15:45 after blind run #2. This recheck was
built *after* knowing M-01/M-02/M-03. It measures whether the new generic machinery (LZ mock, xchain detectors,
cross-chain harness) can see those bug shapes. It does not count as a blind score and must never be added to
the blind scorecard.

- Run: `runs/recheck-brix-20261208-161331` (16:13:31 -> 16:57:07, 45-min budget, `--harness ai --harness-dir
  examples/brix-recheck-harness --new-stages all`), log `/tmp/he-brix-recheck.log`
- Target: `targets/2025-11-brix-money-hunt` (pin 79e36ae)
- Harness: `examples/brix-recheck-harness`. It is the blind harness plus the real OFT adapters, OFTs, composer and
  UnstakeMessenger deployed on the generic LayerZero mock, with x_* and lz_* wrappers, `property_restricted_parity` and
  `property_lz_no_natural_revert`.

## Per bug

| bug | caught? | by | notes |
|---|---|---|---|
| **M-01** restricted user stakes via composer | **yes (fuzz). Static: yes after a post-run fix, missed in-run** | Foundry invariant short + long, Echidna short + long, Medusa short: `property_restricted_parity` | Foundry and Echidna shrank it to 3 calls: `admin_stakeRestrict(i, soft, on)` -> `x_composerDepositAndSend`. Medusa found the cross-chain compose path (`x_spokeStake` -> deliveries). Static: the in-run stage 1 scanned scope files only, and `VaultComposerSync._deposit` (out of scope, inherited by in-scope `wiTryVaultComposer`) was skipped. The scanner now follows inheritance. A post-hoc rescan with the same scope gives XC-PARITY-UNUSED-ID + XC-PARITY-PROXY-SELF on `_deposit`. Caveat: the parity property was written knowing M-01. It is generic (README "soft-restricted can't stake" on every path), but not blind. |
| **M-02** minAmountLD == amountLD dust revert | **static yes; fuzz NO (masked)** | xchain `XC-MINAMOUNT-EQ` on `_handleUnstake` and `_fastRedeem` (in-run stage 1) | Every fuzzer broke `property_lz_no_natural_revert`, but on NOISE. Foundry and Echidna: 2 calls, `x_spokeUnstake` with no cooldown -> hub reverts `NoAssetsToUnstake` (0xcebc9779, verified by replay). Medusa: admin `setTransferState` then bridge back. Once a property is broken the fuzzers stop testing it, so the dust revert (shown in the smoke test, SlippageExceeded 0x71c4efed) was masked. |
| **M-03** return hardcoded to msg.sender | **static yes; fuzz n/a** | xchain `XC-RETURN-TO-SENDER` on `UnstakeMessenger.unstake` (in-run) | No fuzz property models per-chain address differences (AA or multisig). |

The strict miss_autopsy (P5) agrees: M-02 and M-03 are cheapest = static. M-01 got "none" because the autopsy
reads `stage2/summary.json`, which was not written: stage 2 crashed, see below. Its fuzz signal is therefore taken
from the raw logs above.

## Per tool (this run)

| tool | ran? | result on M-01/02/03 |
|---|---|---|
| xchain detectors (new) | yes, 0.02 s, 3 leads | M-02 yes, M-03 yes, M-01 missed in-run (inheritance fix later gives 5/5) |
| Slither / Aderyn / Wake | yes | nothing on the 3 bugs |
| Foundry invariant short/long | yes | M-01 yes; lz property broken by noise |
| Echidna short/long | yes | M-01 yes; lz property broken by noise |
| Medusa short | yes | M-01 yes (compose path); lz property broken by admin noise |
| Medusa long, ItyFuzz | **no**: stage 2 crashed at 16:34:55 | - |
| Halmos | yes (prebuild 132 s, 84.5 s solving) | 25 checks pass, 2 all-revert, 0 counterexamples (single-call checks can't reach "restrict then deposit") |
| forge symbolic | ran | all 27 "Stuck" (tool failure, same as blind #2) |
| Echidna verify / Certora / forge mutate | ran / ran / timeout | nothing |
| fork_diff | 4 leads | none on the bugs (Ethena-diff lines in staking) |
| time_adversary | 7 leads | all on the noisy lz property |
| order_swap | 0 leads | - |
| untested_money | 13 leads, 386 s (cap 0.4 of 810 s = 324 s, ran over by 1 mutant) | none on the bugs |
| shadow_ledger | 0 leads, 773 s | - |

Other breaks were the same noise as blind #2: `property_share_price_monotonic` (admin setVestingPeriod) and
`property_whitelist_mode_respected`.

## Engine problems found in this run (fixed for next runs, not re-run)
1. **Stage-2 crash (race):** Medusa and Echidna threads both call `prepare_crytic_artifacts`. One moved a partial
   build-info file while the other was copying it, which raised FileNotFoundError and killed stage 2. As a result,
   no `stage2/summary.json`, no repros, and no Medusa long or ItyFuzz. Fix: copy/remove is now tolerant
   (`engine/stage2_fuzz.py`).
2. **One global property is consumed by the first cause:** fixed the admin-noise half in the mixin
   (`_lzAdminFrozen()` hook + `property_lz_no_clean_revert`). User-error reverts (`NoAssetsToUnstake`) still mask the
   dust revert. Next step: harness wrappers should only send messages that are expected to succeed (e.g.
   `x_spokeUnstake` only with a matured cooldown), or the hub should keep per-revert-selector counters with one property
   per expected-success flow.
3. **Scope-only static scan misses inherited out-of-scope bases:** fixed (inheritance scan).

## Ramses false-positive check (new detectors)
- `engine/xchain_detectors.py` on `targets/2024-10-ramses-exchange`: **0 leads**, both whole-repo and with the
  Ramses 10-file scope plus the inheritance scan.
- Extra probes, all 0 leads: Ethena 2023-10, Uniswap v3-core/periphery, LayerZero-v2 EVM libs, OpenZeppelin 4.x +
  upgradeable.
- On Brix, all 5 leads sit at the 3 known bug sites (two of them on M-01's `_deposit`).

## Mock bridge status
`templates/harness/lz/HuntLzMock.sol` + `HuntLzHarness.sol` work. Smoke tests in `/tmp/brix-rc/test/smoke/LzSmoke.t.sol`
pass 5/5:
- bridge round trip with dust removal
- spoke stake via compose
- M-01 shape
- M-02 shape (SlippageExceeded natural revert)
- admin-freeze revert counted only by the raw property, not the clean one

The generic generator also wires the mock: endpoint ctor params, loopback peers, mixins. Verified on Brix
(compiles and deploys the OFTs; the composer needs a real vault, which is an AI-harness job).
