# Sentinel review of promoted triage claims (20 sampled non-key items + key-match checks)

I ran every listed test unmodified with forge --offline. All 20 sampled tests PASS, and so do the 3 key-match tests.
`out/` and `cache/` were deleted after each case. No source, test or triage.json was edited.
"Dup" means the item restates a claim the host run had already filed (ai-tasks/review/*/claims.json), or another promoted item in this sample that uses the same test and harm.

| # | case | item_id | verdict | dup | sev | reason |
|---|------|---------|---------|-----|-----|--------|
| 1 | P01 | r2c9c4d-s01 | REAL (conditional) | no | Med (High once A-02 is fixed) | delegate() never removes the token from the old delegatee, so the votes are counted twice (the test shows a sum > totalSupply). It cannot be reached on the unmodified code because the first delegation underflows (filed as A-02). The test seeds the checkpoint storage through a subclass (`VEH.seed`) to get past that bug. |
| 2 | P02 | r55b5f2-s03 | JUNK | no | QA | The lock needs the factory owner to call renounceOwnership. That is a self-inflicted admin action, not a normal operation. |
| 3 | P02 | r91bda1-s03 | JUNK | no | QA | The owner raising minLicenseFee leaves the queued fee stuck until the owner lowers it again. No funds are lost, it is admin-recoverable, and a queued fee can never be cancelled anyway, so this is by design. |
| 4 | P03 | ra8ecfc-s05 | REAL | no | High/Med | drain() moves the epoch-1 proxy's proceeds into epoch 0. Epoch 1's claim then books the shortfall again through decreaseYIntercept. The run uses the real Astaria stack: the LP's book value is 0.39 ETH against 53.26 ETH of cash. All calls are unprivileged. |
| 5 | P04 | r4cb6ce-s13 | REAL | YES (A-02) | High/Med | setOriginalOwner has an empty body and the NFT sits in the child escrow, so bribes go to the child, which has no ERC20 exit. The run had already filed this as A-02. |
| 6 | P06 | r1be2bc-d01 | REAL | no | Med | When a knot is de-registered while the snapshot is still 0, the code falls back to the live accumulator. The staker over-claims 5 ETH and the collateralized owner's claim reverts. De-registration is a normal owner/DAO operation. |
| 7 | P07 | r497cb6-s02 | JUNK | no | QA/Low | The harm needs a trusted multisig (Rialto) that has been disabled to keep acting maliciously. claimAndInitiateStaking pulling the AVAX is its normal function. |
| 8 | P07 | r497cb6-s03 | REAL (borderline) | no | Med/Low | After pauseEverything, startRewardsCycle divides by zero (enabledCount = 0), and resumeEverything does not re-enable the multisigs. This is a temporary DoS with no loss, cleared when the guardian re-enables a multisig. |
| 9 | P07 | r988d97-s01 | REAL (borderline) | YES (= #8, same test and harm) | Med/Low | Same as #8. |
| 10 | P08 | rc1cb04-s03 | JUNK | no | QA/Low | The mechanism exists: pending ezETH stays in supply while its claim is fixed. In realistic conditions (a few % pending, about 0.07%/week yield) the effect is dust. The test inflates it with 50% pending and a 20% reward in one week. It is also inherent to the fixed-at-request design. |
| 11 | P08 | rc1cb04-s09 | JUNK | no | Low/QA | The listed test is the pause variant: an admin pause, recoverable by the bridge admin through recoverERC20. The modelling of Connext is faithful. The TVL-cap variant (a different test) is stronger and could be Low/Med. |
| 12 | P09 | r2380aa-s07 | REAL | no (sibling of rb9aa4b-s05) | Med/High | Stale Morpho totals send the code into the full-exit branch, and undeploy returns `amount` rather than the amount withdrawn. B's 0.5e18 is stranded idle and the vault is bricked. MorphoCopy matches Morpho Blue apart from import paths and pragma. |
| 13 | P09 | r3c5bb0-s09 | REAL (weak) | no | Low | harvest returns 0 when _adjustDebt runs, so one period's performance fee is lost. A profit with LTV above max needs the governor to tighten the LTV, because natural drift above max means a loss. Risk: the README known issue "Minting Fees Accuracy" might be read as covering it. |
| 14 | P09 | reda011-s09 | REAL (weak) | YES (= #13) | Low | Same test and mechanism as #13. |
| 15 | P11 | raff726-s06 | REAL (view only) | partial (shares its root cause with A-01) | Low | estimateAPR returns 0 bps where calculateAPR returns 10512 bps. Payouts are unaffected. The only harm is a broken view function. |
| 16 | P11 | rda2bff-s02 | REAL (view only) | YES (= #15) | Low | Same test as #15. |
| 17 | P12 | r735979-s15 | REAL | YES (sub-case of filed A-02) | High (as A-02) | An underwater unwind burns the full cost and still books the fee, so another trader's unwind reverts (the control test passes). The note itself says "can be merged with A-02". |
| 18 | P12 | ra5db3b-s13 | REAL | YES (A-02, = #17) | High (as A-02) | Same test as #17. |
| 19 | P12 | rc3c110-s02 | JUNK (contestable) | no | QA (a judge might give Med) | This is governance config. The README says "assume governance variables are set sensibly". The values do appear in the team's deploy.py (maxLev 100, MM 6%, spread 0.573%), which is the best argument for it. |
| 20 | P12 | rf934e7-s05 | JUNK (contestable) | YES (= #19) | QA | Same test as #19. |

## Junk share

- Hard JUNK: 7/20 = **35%** (#2, 3, 7, 10, 11, 19, 20).
- Duplicates among the REAL items: 7. Six repeat a filed claim or a sibling in the sample (#5, 9, 14, 16, 17, 18), and #15 shares its root cause with filed A-01.
- Weak or borderline REAL (view-only, masked, temporary DoS, or a narrow fee loss): #1, 8, 13, 15.
- REAL and new to its run, excluding duplicates: 7/20 (#1, 4/P03, 6, 8, 12, 13, 15). Only #4 (P03), #6 and #12 are solid Medium-or-higher new value: **3/20 (15%)**.
- Counting JUNK + duplicate + view-only as no gain: about **70%** of the promoted items add nothing to the run's report.

## Key-match checks

| case | item | test | test result | shows the key mechanism? |
|------|------|------|-------------|--------------------------|
| P06 | rf6f01f-s04 | test_partialUnstakeLosesRewards | PASS | **YES.** After unstaking 6 of 12 sETH, sETHUserClaimForKnot stays at the 12-sETH level (1 ETH). The staker is then paid 0.5 ETH of the 1 ETH it later earned, and 0.5 ETH is stranded. This is the real Syndicate with no storage pokes. |
| P06 | rbe5b44-s04 | test_stakeOverwriteDoubleClaim | PASS | **NO, not by its own test.** That test shows the stake-overwrite double claim, which is a different mechanism. The harm text describes the unstake key and cites test_partialUnstakeLosesRewards, which does show it. So the text matches the key, but the evidence is borrowed from another item's test. |
| P08 | rc1cb04-s06 | test_G10_bigMoveBlocksPriceUpdate | PASS | **NO.** The claim text names the key ("divergence check against stored lastPrice, which may be old when the oracle path has been used"). The test never sets an oracle and never exercises getMintRate's oracle branch. It only shows a genuine 15% move being rejected by the 10% check against an up-to-date lastPrice. The stale-lastPrice root cause is not demonstrated, and with an oracle set the L2 mint price would differ from the test's harm figure. |

## Process problems

1. **Dedupe failure.** Five pairs in this sample share one test and harm sentence and were promoted as separate items (#8/9, #13/14, #15/16, #17/18, #19/20). Two items restate claims the run had already filed (#5 → A-02 in r4cb6ce, #17/18 → A-02 in rc3c110). The triage notes even say "likely a duplicate" or "can be merged", yet the items were promoted anyway.
2. **Masking bypass by a storage write.** P01's `VEH.seed` subclass writes `checkpoints`/`numCheckpoints` directly to get past the first-delegation underflow. It is not vm.store, but it has the same effect, so the test proves the code path, not reachability. Triage should label such items "masked" rather than claims.
3. **Privileged or trusted-actor preconditions were promoted** as if they were normal operation: renounceOwnership (#2), a malicious disabled trusted multisig (#7), an admin pause (#11), and the owner raising minLicenseFee (#3).
4. **README scope was ignored.** Overlay's "governance variables are sensible" rule was ignored for #19/20, and BakerFi's known-issue list was not weighed for #13/14.
5. **Exaggerated parameters.** #10's test uses 50% pending withdrawals and a 20% weekly reward to make a dust-level effect look material.
6. **Key matcher relies on text over evidence.** rbe5b44-s04 and rc1cb04-s06 match the key in their prose, but their own tests do not demonstrate the key mechanism. Only rf6f01f-s04 is a fully evidenced match.
7. No vm.store, vm.etch or vm.mockCall calls were found in the reviewed triage test files. The mocks I checked are faithful: MorphoCopy, the Connext fast-path model, and BakerFi's repo mocks.
