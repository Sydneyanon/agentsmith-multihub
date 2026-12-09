# Rejected submissions library

Submissions claimed as High or Medium in past audit contests that did **not** end as High or Medium, with the judge's own words wherever a public git copy holds them. Built by `scripts/build_rejected.py` (fetch, then build). Study line: contests ended on or before 2025-12-31; hold-out, excluded, reserved and practice contests refused (list below).

- Rows: **7452** from **530** contests (raw rows before the per-contest cap and title de-duplication: 57759).
- Rows with the judge's words quoted: **151**; rows whose reason is not public: **7310**.
- Reason code basis: keyword pass 107, reviewer pass 35, unclassified 0, not public 7310.
- Bug class: keyword taxonomy (`scripts/bug_classes.py`) over title and claim, same as the accepted library. A sort order, not a verified label.
- **What this is not.** For most rows the judge's decision and reason live in GitHub issue labels and comments (both platforms) or on Sherlock's judging pages. Those were not reachable from this environment (the proxy refuses GitHub issue pages and the API for unattached repositories), so the outcome comes from the repo layout (Sherlock: invalid / low folders, or families missing from the report; Code4rena: High/Medium submissions whose issue is not linked from any High/Medium of the report), and the reason only from the escalation threads in Sherlock READMEs and the judge comments in Code4rena reports. Code4rena's 'not High/Medium' lumps invalid, unsatisfactory and downgraded-to-QA together.

## By platform

| Platform | Rows | Contests | Judge quoted |
|---|---|---|---|
| Sherlock | 2949 | 209 | 61 |
| Code4rena | 4503 | 321 | 90 |

## By language

| language | Sherlock | Code4rena | Total |
|---|---|---|---|
| Solidity  | 2694 | 4010 | 6704 |
| Rust  | 109 | 217 | 326 |
| Go  | 42 | 183 | 225 |
| Cairo  | 0 | 80 | 80 |
| Vyper  | 80 | 0 | 80 |
| unknown  | 22 | 0 | 22 |
| other  | 2 | 13 | 15 |

## By final outcome

| final outcome | Sherlock | Code4rena | Total |
|---|---|---|---|
| not High/Medium in final report (invalid, unsatisfactory or downgraded to QA)  | 0 | 4428 | 4428 |
| invalid  | 2317 | 0 | 2317 |
| low / informational  | 383 | 0 | 383 |
| invalid or low (family not in the final report)  | 249 | 0 | 249 |
| downgraded to QA / Low (judge comment)  | 0 | 75 | 75 |

## By reason code

| reason code | Sherlock | Code4rena | Total |
|---|---|---|---|
| outcome known, judge's reason not in any public git copy (`not-public`) | 2888 | 4422 | 7310 |
| real but too small: dust, gas, minor loss, QA-level (`low-severity`) | 1 | 59 | 60 |
| needs a trusted admin / owner / keeper to act wrongly (`admin-trusted`) | 30 | 4 | 34 |
| judge's words are public but give no reason (grouping, thanks, restating the bug) (`not-stated`) | 21 | 12 | 33 |
| the claim is wrong: the code does not behave that way (`wrong-does-not-reproduce`) | 7 | 3 | 10 |
| needs an unrealistic or very unlikely setup (`unrealistic-precondition`) | 0 | 2 | 2 |
| real but limited: loss bounded, conditional or needs specific state (Medium, not High) (`limited-impact`) | 0 | 1 | 1 |
| works as intended / a design choice the sponsor accepts (`intended-design`) | 1 | 0 | 1 |
| not shown well enough: no PoC, vague, incoherent (`insufficient-proof`) | 1 | 0 | 1 |

## By bug class

| Bug class | Sherlock | Code4rena | Total |
|---|---|---|---|
| Other / not matched | 389 | 1821 | 2210 |
| Reward accounting | 265 | 203 | 468 |
| Initialisation, upgrades, storage | 211 | 240 | 451 |
| Governance, voting, timelock | 183 | 190 | 373 |
| Denial of service, stuck funds, gas | 135 | 178 | 313 |
| Slippage, deadline, front-running | 131 | 177 | 308 |
| Fee calculation and collection | 165 | 124 | 289 |
| Missing or wrong access control | 108 | 168 | 276 |
| Oracle and price manipulation | 151 | 117 | 268 |
| Re-entrancy and callbacks | 82 | 174 | 256 |
| Pause, blacklist and restriction bypass | 122 | 105 | 227 |
| Overflow, underflow, unsafe casts | 96 | 131 | 227 |
| Unchecked or unsafe external calls | 95 | 129 | 224 |
| Time, periods, epochs, ordering | 105 | 91 | 196 |
| Non-standard token behaviour | 97 | 97 | 194 |
| AMM, ticks, liquidity positions | 101 | 73 | 174 |
| Liquidation and bad debt | 86 | 73 | 159 |
| Signatures, permits, replay | 56 | 81 | 137 |
| Decimals and unit mismatch | 76 | 57 | 133 |
| Rounding and precision loss | 65 | 56 | 121 |
| Bridges and cross-chain messages | 64 | 50 | 114 |
| Withdrawal queues and exits | 56 | 45 | 101 |
| Interest accrual and index updates | 43 | 33 | 76 |
| Internal accounting drift | 33 | 37 | 70 |
| Guard / validation covers only some arguments | 23 | 39 | 62 |
| Share inflation / first depositor | 11 | 14 | 25 |

## How a claim gets rejected on Sherlock (judge-quoted rows only, n = 40)

1. **needs a trusted admin / owner / keeper to act wrongly** (`admin-trusted`, 30 rows)
   - 2024-08-winnables-raffles #79 "Admins can influence the odds of raffles": judge: "The issue will be based on the conceptual mistake of the admin being able to affect the odds of a raffle, therefore, the duplicates are also the issues about this invariant broken: - #79 - #482 - #271 - #88 - #191 - #303 - #224 - #580 - #229"
   - 2024-08-winnables-raffles #88 "The admin can manipulate the raffle winner after randomword is generated.": judge: "The issue will be based on the conceptual mistake of the admin being able to affect the odds of a raffle, therefore, the duplicates are also the issues about this invariant broken: - #79 - #482 - #271 - #88 - #191 - #303 - #224 - #580 - #229"
2. **the claim is wrong: the code does not behave that way** (`wrong-does-not-reproduce`, 7 rows)
   - 2024-06-magicsea #591 "Incorrect looping in the `BribeRewarder.claim()` function": judge: "#591 - says `Claiming rewards for any period after _lastVotingPeriod + 2 will be impossible` and not after `_lastVotingPeriod + 2` as said in the escalation comment, so I assume it's correct, excuse me if wrong, please correct."
   - 2024-06-magicsea #543 "precision loss in getDebtPerShare leads to loss of rewards": judge: "https://github.com/sherlock-audit/2024-06-magicsea-judging/issues/543 is definitely not a duplicate and actually invalid because the amount has been already scaled using “Constants.ACC_PRECISION_BITS” in the mentioned code."
3. **works as intended / a design choice the sponsor accepts** (`intended-design`, 1 rows)
   - 2024-03-zivoe #531 "The first calling of `distributeYield()` function does not distribute yields correctly": judge: "The 30-days yield for the first distribution which is after 60 days is also intended according to sponsor, see for example #531 which is about the same."
4. **not shown well enough: no PoC, vague, incoherent** (`insufficient-proof`, 1 rows)
   - 2024-06-magicsea #110 "Users might not be able to claim bribe rewards": judge: "https://github.com/sherlock-audit/2024-06-magicsea-judging/issues/257 and https://github.com/sherlock-audit/2024-06-magicsea-judging/issues/216 are duplicates of https://github.com/sherlock-audit/2024-06-magicsea-judging/issues/52 https://github.com/sherlock-a"
5. **real but too small: dust, gas, minor loss, QA-level** (`low-severity`, 1 rows)
   - 2024-08-velar-artha #126 "borrowing_paid will be zero because of precision loss": judge: "The precision loss from Denom is relatively low based on the discussion under \#126."

## How a claim gets rejected on Code4rena (judge-quoted rows only, n = 69)

1. **real but too small: dust, gas, minor loss, QA-level** (`low-severity`, 59 rows)
   - 2024-03-revert-lend #98 "The logic behind `MIN_PRICE_DIFFERENCE` is heavily flawed as it allows for heavy arbitragi": judge: "3 downgraded Lows: [#98](https://github.com/code-423n4/2024-03-revert-lend-findings/issues/98), [#119](https://github.com/code-423n4/2024-03-revert-lend-findings/issues/119) and [#129](https://github.com/code-423n4/2024-03-revert-lend-findings/issues/129)."
   - 2024-03-revert-lend #119 "No grace period applied which would then allow positions to be liquidated after sequencer ": judge: "3 downgraded Lows: [#98](https://github.com/code-423n4/2024-03-revert-lend-findings/issues/98), [#119](https://github.com/code-423n4/2024-03-revert-lend-findings/issues/119) and [#129](https://github.com/code-423n4/2024-03-revert-lend-findings/issues/129)."
2. **needs a trusted admin / owner / keeper to act wrongly** (`admin-trusted`, 4 rows)
   - 2022-05-aura #18 "Fee-on-transfer tokens support must be forbidden or allowed with amount update": judge: "See my comment on issue [#18](https://github.com/code-423n4/2022-05-aura-findings/issues/18): "There are several cases in the code reported where the token in question comes from an external (non-admin, non-protocol) source."
   - 2022-02-tribe-turbo #9 "Bypass Boosting cap set by Admin": judge: "In judging, am also adding issue #9 ([[L-04] Bypass Boosting cap set by Admin](https://github.com/code-423n4/2022-02-tribe-turbo-findings/issues/9))."
3. **the claim is wrong: the code does not behave that way** (`wrong-does-not-reproduce`, 3 rows)
   - 2023-10-nextgen #2048 "Reentrancy in mint function leads to various problems": judge: "The absence of the CEI pattern in #2048 leads to an incorrect `getPrice` being utilized for multiple **valid** mints in a period, and no Warden identified that particular aspect that is vulnerable."
   - 2023-07-lens #138 "`transactionExecutor` is incorrectly set to relayer instead of signer in `setFollowModuleW": judge: "Also note among the downgraded findings that were considered in scoring:<br> - [#138](https://github.com/code-423n4/2023-07-lens-findings/issues/138): `transactionExecutor` is incorrectly set to relayer instead of signer in `setFollowModuleWithSig()` - [#139]("
4. **needs an unrealistic or very unlikely setup** (`unrealistic-precondition`, 2 rows)
   - 2024-06-size #19 "When the borrowAToken cap is reached, users may not always be able to repay their debt in ": judge: "decreased severity to Low and commented: After consideration, I believe QA is more appropriate given the unlikely scenario and the existing resolution for borrowers."
   - 2024-05-bakerfi #15 "Unhandled chainlink revert can lock price oracle access": judge: "decreased severity to Low/Non-Critical and commented: I would not consider this `medium` severity because the likelihood is extremely low. Downgrading to `QA`."
5. **real but limited: loss bounded, conditional or needs specific state (Medium, not High)** (`limited-impact`, 1 rows)
   - 2023-06-stader #236 "Exploitable Loophole in SDCollateral Contract Allows Operators to Dodge SD Slashing": judge: "decreased severity to QA and commented: Indeed there is already a TWAP to avoid sudden price drops which partially mitigates this. Downgrading to Low/QA."

## Separate set: High claims the judge cut to Medium (`downgraded-high-to-medium.jsonl`)

Not rejections (these were paid as Medium) and not counted above, but they carry the judge's words, which the rejected rows mostly lack. Rows: **607** (Sherlock 3, Code4rena 604) from 184 contests. Reason basis: keyword 277, reviewer 190, unclassified 0.

### Why a High became Medium on Sherlock (n = 1)

1. **real but limited: loss bounded, conditional or needs specific state (Medium, not High)** (`limited-impact`, 1 rows)
   - 2024-08-sentiment-v2 #541 "Attacker Can Manipulate Interest Distribution by Exploiting Asset Transfers and Fee Accrua": judge: "However, I think this issue is valid Medium(not High) because the malicious user will hurt the future profit of honest users but not profit anything from the attack."

### Why a High became Medium on Code4rena (n = 407)

1. **real but limited: loss bounded, conditional or needs specific state (Medium, not High)** (`limited-impact`, 127 rows)
   - 2023-10-party #418 "`PartyGovernanceNFT.sol#mint` - User can delegate another users funds to themselves and br": judge: "The warden described a potential grieving vector where an attacker (Alice) can temporarily steal the delegation from another user (Bob) who contributed for a user (User). The delegation power would be temporarily stolen at no cost until the User re-delegate."
   - 2024-03-coinbase #39 "Users can front run the signature of the paymaster operation leading to some problems": judge: "Because the front-run signature would DoS the second one, tokens would be spent only once (invalidating point #2 of the impact), so it looks more like a grieving attack on the MS reputation with no tokens at risk => medium seems more appropriate."
2. **real but too small: dust, gas, minor loss, QA-level** (`low-severity`, 80 rows)
   - 2022-02-anchor #37 "Staking tokens can be stolen": judge: "The amount would be miniscule due to the initial share amount scale being equal to the staked tokens scale (1e6), but indeed, the attack could be applied infinite times, though it's likely then that the gas costs incurred would exceed the profits gained."
   - 2024-11-nibiru #29 "Nonce can be manipulated by inserting a contract creation `EthereumTx` message first in an": judge: "According to C4's [severity categorization](https://docs.code4rena.com/awarding/judging-criteria/severity-categorization#estimating-risk), given that there's no direct impact on assets or liveness, I'm downgrading to Medium severity."
3. **needs an unrealistic or very unlikely setup** (`unrealistic-precondition`, 75 rows)
   - 2022-07-ens #119 "If `PARENT_CANNOT_CONTROL` is set on subdomain, it can be unwrapped then wrapped by its ow": judge: "Agree with the sponsor that this is a medium severity issue due to the external requirement that Bob unwraps and rewraps the domain. Additionally, this requires Alice to all of a sudden become a bad actor, making it highly unlikely that this would occur."
   - 2022-02-concur #120 "Transfer to treasury can register as succeeded when failing in `_calcRewardIntegral`": judge: "All in all this report is the classic "No safeApprove". But with an actual idea of a POC.<br> Ultimately the risk is contingent on the specific reward.token being a nonRevertingOnError. For that reason, I believe Medium Severity to be more appropriate."
4. **needs a trusted admin / owner / keeper to act wrongly** (`admin-trusted`, 57 rows)
   - 2022-06-canto #117 "accountant address can be set to zero by anyone leading to loss of funds/tokens": judge: "The warden has shown how, due to a misconfiguration, if the `accountant` is set to 0, users will be able to extra additional value (repay tokens for free). Because this is contingent on a misconfiguration, I believe Medium Severity to be more appropriate."
   - 2022-02-concur #28 "Deactivate function can be bypassed": judge: "The warden has identified a way for the client to trick the shelter into sending all tokens to the client, effectively rugging all other users. Because this is contingent on a malicious client, I believe Medium Severity to be more appropriate."
5. **the claim is wrong: the code does not behave that way** (`wrong-does-not-reproduce`, 27 rows)
   - 2023-07-axelar #316 "Gas fees are refunded to a wrong address when transferring tokens via `InterchainToken.int": judge: "Considering this medium severity as per: > "...In most cases it will have been called by the sender anyway" (sponsors statement above). Nevertheless, in the cases where an approved address transfers the tokens, the gas is incorrectly refunded."
   - 2022-09-party #361 "Previously nominated delegate can reset the delegation": judge: "Agree with downgrading to Medium risk. This scenario can result in redirecting voting power to the wrong account, but is a nuanced scenario that would be difficult to target as an attack."
6. **not shown well enough: no PoC, vague, incoherent** (`insufficient-proof`, 12 rows)
   - 2023-01-astaria #343 "Position not deleted after debt paid": judge: "The description of the impact of the finding is very brief for this issue and its duplicates. @androolloyd - the auction stack is in `ClearingHouse`, but the issue still stands as it is not deleted in `ClearingHouse` although it should be, right?"
   - 2022-09-y2k-finance #61 "Different Oracle issues can return outdated prices": judge: "Agree with the issue, but disagree with severity given. Checking for stale prices have historically been given a Medium severity rating; there isn't a compelling argument made IMO to increase it to High."
7. **the user hurts only themself (wrong input, careless action)** (`user-error`, 9 rows)
   - 2022-05-aura #108 "User will lose funds": judge: "This is a tough one, but I agree that medium severity makes more sense here since we're talking about a user acting on their own behalf in a very specific way. This does not open up an attack vector which would allow a malicious actor to lock a user's funds."
   - 2022-03-joyn #73 "`CoreCollection.setRoyaltyVault` doesn't check `royaltyVault.royaltyAsset` against `payabl": judge: "Downgraded to medium because, while a more automated and validated way of assigning a compatible royalty vault would prevent this issue, in the current framework you'd need to make a user error (albeit one that is not easy to spot), to lose funds."
8. **works as intended / a design choice the sponsor accepts** (`intended-design`, 9 rows)
   - 2022-06-yieldy #49 "Staking: rebase() does not rebase according to the status of the current epoch.": judge: "Changing to Medium. It makes sense that the rebase happens after rewards so that those who enter later don't affect the distribution of rewards before they joined."
   - 2022-07-juicebox #285 "More outstanding reserved tokens are distributed than anticipated leading to less redeemab": judge: "I find this issue to be a valid Medium issue as it introduced an unexpected behavior that can cause a leak of value in certain circumstances."
9. **no loss of funds or broken core function shown** (`no-impact-shown`, 7 rows)
   - 2023-10-zksync #91 "Deployment Nonce Does not Increment For a Reverted Child Contract": judge: "At this time, I am marking the finding as Medium for EVM non equivalence. Please do raise concerns if you can show a specific way to cause loss of funds or broken behaviour for contracts that are widely used."
   - 2023-09-maia #564 "No deposit cross-chain calls/communication can still originate from a removed branch bridg": judge: "There is no loss of funds or denial of service to users. However, part of the protocol (the emergency features) are rendered ineffective. Medium."
10. **already known: listed in the README, a prior audit or the bot report** (`known-issue`, 3 rows)
   - 2022-08-frax #200 "Decimals limitation limits the tokens that can be used": judge: "This hasn't been listed as a known issue so it can't be marked invalid but since deployments can't occur, it's a Medium severity."
   - 2024-03-pooltogether #235 "Funds locked due to missing transfer check": judge: "The impact is critical if `_asset.transfer()` fails silently and it will be mitigated from [this known issue](https://github.com/code-423n4/2024-03-pooltogether/blob/main/bot-report.md#m-02-erc-20-transfertransferfrom-return-values-should-be-checked). So accor"

## Caveats on the judge-quoted rows

- Many quotes are about grouping duplicates, and the judge's actual reason sits elsewhere in the thread; the keyword pass still codes them by the words present (e.g. 'admin' in a grouping sentence). Read the quote before relying on the code.
- Code4rena `low-severity` rows are mostly lines like '3 downgraded Lows: #98, #119, #129': they record the downgrade, not why.
- Too few judge-quoted rejected rows (see counts above) to rank 'ten most common ways' reliably; the High->Medium set below is larger and better worded.

## Sanity check of precedent.py (NOT a blind test)

`scripts/precedent_sanity.py`: 79 hand-graded practice claims (one-line texts), each run with its own contest excluded; pool = top 10 neighbours of both libraries on the claim's platform. Question: do unmatched (wrong) claims have more rejected neighbours than matched ones? AUC 0.5 = no separation.

| Group | Matched | Unmatched | Flagged 'more rejected' (matched / unmatched) | Mean rejected share of pool (matched / unmatched) | AUC |
|---|---|---|---|---|---|
| all | 39 | 40 | 0.231 / 0.175 | 0.303 / 0.315 | 0.531 |
| excluding judged-title texts | 19 | 40 | 0.368 / 0.175 | 0.4 / 0.315 | 0.388 |
| Solidity | 23 | 32 | 0.348 / 0.219 | 0.435 / 0.381 | 0.431 |
| Rust | 16 | 8 | 0.062 / 0.0 | 0.112 / 0.05 | 0.41 |
| 2025-07-cap only (same text source for both labels) | 10 | 26 | 0.2 / 0.192 | 0.39 / 0.381 | 0.487 |

Reading: no separation. The rejected-neighbour share does not tell matched from unmatched claims on these texts; on several cuts it points the wrong way. Matched texts are mostly the grader's description of the judged finding, which reads like a report, so the comparison is tilted; the 2025-07-cap cut (same text source for both labels) is the fairest, and it is flat.

## Contests skipped

- clone failed: 2023-01-blockswap-fv, 2024-10-usual-labs-v1, 2024-12-flex-perpetuals, 2024-12-lambowin, 2024-12-secondswap, 2025-01-initia-move, 2025-01-next-generation, 2025-02-recall, 2025-02-usual-labs, 2025-03-nudgexyz, 2025-04-bitvault, 2025-04-kinetiq, 2025-04-virtuals-protocol, 2025-04-zetachain-cross-chain, 2025-05-usual-eth0, 2025-08-morpheus, 2025-08-neutrl-protocol, 2025-08-pico, 2025-08-usg-tangent, 2025-08-yield-basis, 2025-09-ammplify, 2025-09-bmx-deli-swap, 2025-09-dango-dex, 2025-09-ethereum-fusaka-upgrade, 2025-09-monad, 2025-09-succinct, 2025-09-summer-fi-governance-v2, 2025-09-super-dca, 2025-10-centrifuge-protocol-v3-1-audit, 2025-10-hybra-finance, 2025-10-index-fun-order-book-contest, 2025-10-saffron-finance, 2025-10-sequence, 2025-11-brix-money, 2025-11-ekubo, 2025-11-garden, 2025-11-inverse-finance-junior-tranche, 2025-11-megapot, 2025-11-merkl, 2025-11-stnxm-by-easedefi, 2025-11-sukukfi, 2025-12-monolith-stablecoin-factory
- loaded, no rejected rows found in git: 2021-06-tracer, 2023-02-gmx, 2023-04-ajna, 2023-04-gmx, 2023-05-Index, 2023-05-ironbank, 2023-06-angle, 2023-06-dodo, 2024-11-teller-finance-update, 2024-12-mach-finance, 2024-12-numa-audit, 2025-01-perennial-v2-4-update, 2025-06-notional-exponent, 2025-06-symbiotic-relay, 2025-07-allbridge-core-yield, 2025-07-debank, 2025-07-malda, 2025-07-mellow-flexible-vaults, 2025-07-oku-trade-order-types
- no report.md or data/: 2022-07-canto, 2022-08-prepo, 2022-11-foundation
- refused: ended 2026-01-12, after the 2025-12-31 study line: 2025-11-aave-v4
- refused: ended 2026-01-17, after the 2025-12-31 study line: 2026-01-flying-tulip
- refused: ended 2026-01-23, after the 2025-12-31 study line: 2026-01-opencover-insured-vaults
- refused: ended 2026-02-18, after the 2025-12-31 study line: 2026-01-fluid-dex-v2
- refused: ended 2026-03-16, after the 2025-12-31 study line: 2026-03-current-finance
- refused: ended 2026-04-13, after the 2025-12-31 study line: 2026-04-macro
- refused: ended 2026-04-27, after the 2025-12-31 study line: 2026-04-xrp-ledger-april-2026
- refused: ended 2026-06-17, after the 2025-12-31 study line: 2026-04-dre-labs-audits
- refused: ended 2026-07-27, after the 2025-12-31 study line: 2026-07-metric
- refused: ended 2026-07-29, after the 2025-12-31 study line: 2026-07-tare
- refused: practice / blind run contest: 2024-07-basin, 2024-07-karak, 2024-07-munchables, 2024-08-wildcat, 2024-10-coded-estate, 2024-10-loopfi, 2024-11-mantra-dex, 2025-01-pump-science, 2025-07-cap
- refused: reserved name: 2022-05-alchemix, 2023-02-fair-funding, 2024-04-alchemix

