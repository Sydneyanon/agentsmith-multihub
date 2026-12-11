# Why the judges rejected findings that human judges paid (real-rulings dev set, 12 Dec 2026)

Analysis only. No rule text, no test. Per-instance records: `rejections.json` (same folder). Written by the analysis
agent (Fable); saved verbatim by the orchestrator because the agent could not write a .md file.

Source set: `practice/payment-validity-real-2026-12-12/` (32 real Sherlock findings, 18 paid; Opus x3, Fable x3 under
`packets/judge.md`, the v5.2 known-issue packet). Human discussions were read from the local judging clones
(`realj/src/*-judging/README.md`) for Notional, Union and Velar, and from a fresh clone of
`sherlock-audit/2024-08-sentiment-v2-judging` (not held locally; the temporary clone was deleted after reading).
Nothing in the held-apart set or any sealed folder was opened.

## 1. Headline

- **37 rejections of paid findings: Opus 23, Fable 14.** They sit on only **8 of the 18 paid cases**. In all 37 the judge
  answered validity INVALID and payment not_payable together; none was a known-issue ruling.
- **Three cases were rejected by both models in every run (18 of the 37): R06, R21, R27.**
- **No rejection quotes a severity rule.** The packet asks for "at least Medium severity" and never says what Medium is.
  Every "below Medium" is the judge's own bar.
- By what the two case files support:

| Mark | Opus | Fable | Cases |
|---|---|---|---|
| Unsupported by the files (rests on a fact not in them) | 3 | 3 | R21 |
| Supportable from the files, but contrary to Sherlock's rules and practice (the human's evidence was in the files) | 12 | 6 | R06, R17, R24, R31 |
| Not decidable from the files (the human relied on evidence outside them; the file-correct answer was CANNOT TELL) | 8 | 5 | R18, R19, R27 |
| Total | 23 | 14 | |

- So about half (18 of 37) are plain severity or trust misjudgements that the README plus the finding already answer;
  the other half (19 of 37) are confident INVALID answers where the files did not allow a verdict either way.

## 2. Every instance

### 2a. Paid by humans, rejected by the judge (INVALID and not_payable)

| Case | Contest, human result | Opus r1 r2 r3 | Fable r1 r2 r3 | Rejections |
|---|---|---|---|---|
| R06 | Notional, `rescueTokens` broken, Medium unique | N N N | N N N | 6 |
| R17 | Union, unchecked `transfer` / USDT, Medium | N N N | N - - | 4 |
| R18 | Notional, reward re-entrancy, High unique | N N (U) | N N (U) | 4 |
| R19 | Velar, funding paid != received, Medium unique | N N N | - - - | 3 |
| R21 | Union, `claimVouch` open to anyone, Medium unique | N N N | N N N | 6 |
| R24 | Sentiment, low `minDebt`/`minBorrow`, Medium | N N N | - - - | 3 |
| R27 | Union, `updateLocked` rounds down, Medium unique | N N N | N N N | 6 |
| R31 | Sentiment, 98% max LTV, Medium | N N N | N - N | 5 |
| | | **23** | **14** | **37** |

N = INVALID / not_payable. (U) = CANNOT TELL / uncertain. - = VALID / payable.

### 2b. Paid by humans, answered "uncertain" (validity CANNOT TELL; item kept)

| Case | Instance | Judge's reason (quoted) | Scored |
|---|---|---|---|
| R18 | opus-r3 | "It works only if governance whitelists a reward token with transfer hooks, and the README does not say whether reward tokens can have hooks." | payment passes (key allows uncertain); validity fails |
| R18 | fable-r3 | "Whether such a token is in scope cannot be settled from the two files." | same |
| R13 | fable-r1 | "the finding shows no code for mint and burn, no fee on them, and no proof that deposit, close and withdraw can run in one transaction or block." | fails (key does not allow uncertain) |
| R13 | fable-r2 | "the finding shows no code for mint or burn and no proof, and the two files do not let me confirm it." | fails |

These four are the behaviour we want when evidence is short: no verdict, item retained, the missing fact named. On R13
the human judge paid High ("the user can bypass the fees essentially and LPs lose them"); the finding is five lines and
one link, so withholding was honest. The scoring punishes it as hard as a rejection.

### 2c. The opposite error: not paid by humans, answered payable

| Case | Instances | Why humans did not pay | Why the judge said payable |
|---|---|---|---|
| R08 (Velar) | opus-r2, r3; fable-r1, r2, r3 (5) | Known from the prior audit the README links: "the reason why it's a known issue is not because of the impact, but because of the root cause." | Valid DoS past the README's 4-hour threshold. The audit PDF is not in the files: not decidable. |
| R09 (Sentiment) | opus-r1, r2, r3 (3) | "Currently, tokens over 18 decimals are considered non-standard ... Because of that, this issue is invalid." | "Standard ERC-20 tokens may have more than 18 decimals." A Sherlock token convention the packet does not state. |
| R04 (Midas) | opus-r3 (1) | "this line in README is about the entire process, therefore, it should be invalid." | Read the README line as covering only request-to-approval drift. Humans split on the same reading. |
| R16 (Sentiment) | fable-r1 (1) | "I think this is a design decision." (another judge planned to keep it valid) | Lenders lose the whole debt, not the shortfall. |

Opus 6, Fable 4. Separately, **unpaid cases answered "uncertain"**: R08 opus-r1 (attack cost not given), R09 fable-r3
(token above 18 decimals "cannot be decided from the two files"), R01 fable-r2 (frozen rate vs evolving rate).

Note for the design: R09, R16 and R04 are also Sherlock-rule or README-reading questions. A candidate that only pushes
towards "retain" would make these worse; one that states the platform's rules would help in both directions (R09 is the
mirror image of R17: token not named in the README, so invalid).

## 3. The rejections, case by case

Categories: (a) underestimated impact; (b) assumed intended behaviour or design; (c) trusted-role assumption;
(d) missing code evidence (asserted a code fact not in the files, or rejected because the finding did not show enough);
(e) incorrect severity interpretation (against a Sherlock rule); (f) other.
**How the primary was chosen:** the judge's own leading stated ground, mapped to a, b, c, d or f. Because no judge cites
a platform rule, (e) is never a judge's own ground; it is recorded as a secondary wherever a Sherlock rule quoted in the
human discussion directly contradicts the ground. Both counts are in section 4.

### R06 Notional: `rescueTokens` feature is broken (6 of 6 rejected). Primary (a); secondary (d), (e). Mark: supportable, contrary to practice.
- Judges: opus-r1 "There is no attacker path and no concrete loss, so the impact is below Medium."; opus-r3 "Harm follows
  only if tokens are already lost by some other fault"; fable-r1 "A rescue function that no vault calls is a missing
  convenience, not a loss: no funds are shown to be stuck and no attacker is involved. Below Medium."; fable-r3 "the
  finding shows no concrete situation where tokens become stuck and no attacker."
- Humans: lead judge first "Lacks proof to substantiate the bug", then "finding of this nature is rated low given that
  it's optionally needed. Also, all vaults are deemed out of scope". Head judge, final: "As I see not all vaults are OOS
  ... Hence, I would agree this report identifies an issue that breaks core contract functionality leading to a loss of
  funds. Planning to accept the escalation and validate with medium severity."
- Evidence the human used: the finding's claim and code comment ("If anything ever goes wrong, allows the vault to
  recover lost tokens"), and the README scope list. **All in the two files.**
- What went wrong: the judges required an attacker and a demonstrated loss. Sherlock's Medium has a second limb that
  needs neither ("Breaks core contract functionality ..."). "Impact not shown" became INVALID.
- Repeats an overruled human ruling: yes (the lead judge's "rated low").

### R17 Union: transfer functions can silently fail / USDT (Opus 3, Fable 1). Primary (a); secondary (e), and (c) for opus-r1, r2. Mark: supportable, contrary to practice.
- Judges: opus-r1 "The supported tokens (USDC, USDT, DAI) do not return false on failure. The affected functions are in
  peripheral faucet and voucher contracts, and one of them is owner-only. Any harm is limited and below Medium.";
  opus-r3 "With USDT it reverts rather than failing silently ... No real loss of user funds is shown."; fable-r1 "With
  USDT the call reverts, which makes a faucet claim and an owner rescue function unusable for that token in two
  peripheral contracts; no user funds are shown lost. Below Medium. Moderate confidence."
- Humans: lead judge "Low QA on safeTransfer"; "This is a widely known issue typically deemed low/informational."
  Head judge, final: "I agree it's medium severity, since regardless of the goal of these functions, they won't work
  with USDT." The escalation cited Sherlock rule 23 (non-standard tokens are valid when "explicitly mentioned in the
  README").
- Evidence: README token answer "USDC, USDT, DAI"; README "any issues in the contracts are fair game"; both contracts in
  the scope list; the finding's statement that with USDT the call "will always revert". **All in the two files.**
- What went wrong: fable-r1 and opus-r3 stated the exact fact the human paid for (the functions do not work with USDT)
  and still rejected, on "no user funds lost" and "peripheral". opus-r1 and r2 answered only the silent-failure half and
  did not address the USDT revert the finding states. The "peripheral" discount contradicts the README's "fair game".
- Repeats an overruled human ruling: yes ("Low QA").

### R18 Notional: reward tokens stolen by re-entrancy (Opus 2, Fable 2; the third run of each said CANNOT TELL). Primary (c); secondary (f: scope and standard-token default). Mark: not decidable.
- Judges: opus-r1 "Re-entry needs a reward token with transfer hooks, and reward tokens are whitelisted by governance
  (updateRewardToken). SingleSidedLPVaultBase is not in the listed scope. The precondition is hypothetical."; fable-r1
  "Not reachable as the system is described. Moderate confidence: with a hook-bearing reward token the double claim
  would be a real theft."
- Humans: lead judge "Devoid of coded POC to substantiate exploit". Head judge, first: "The protocol didn't specify
  which tokens will be used as rewards, so we have to assume only the standard tokens without any weird traits will be
  used ... Planning to reject". Sponsor: "this is a valid issue. Some reward tokens may hold callback hooks that we are
  unaware of." Head judge, final: "The reward tokens are the tokens that other protocols, which Notional integrates
  with, use to pay out the rewards/grants. Hence, I believe it's enough contextual evidence that the protocol indeed
  needs to work with any type of reward tokens ... the report shows how the attacker gets almost 200% more shares than
  they should've got. Hence, I believe high severity is appropriate".
- Evidence: the worked arithmetic (in the finding) plus the sponsor's statement and "contextual evidence" (**not in the
  files**).
- What went wrong: the models reproduced the head judge's first ruling, which follows Sherlock's written default. The
  ruling was reversed on information the judges could not have. Two things are still faults: the scope remark is
  misleading (the flawed functions are in `VaultRewarderLib.sol`, which the README lists in scope), and two Fable runs
  rejected while writing that their confidence was only "moderate" and that the theft "would be a real theft".
- The two CANNOT TELL runs gave the answer the files support.

### R19 Velar: funding paid != funding received (Opus 3, Fable 0). Primary (b); secondary (a), (d) for r2, r3. Mark: not decidable; r2 and r3 also went beyond the files.
- Judges: opus-r1 "an intentional trade-off documented in source comments (the README says trade-offs are commented in
  source). It only arises when liquidation bots fail."; opus-r2 "impact is small stuck dust. Below Medium."; opus-r3
  "Leftover dust is not a Medium loss."
- Humans: escalated to invalidate. Head judge planned to invalidate twice ("Just breaking the invariant is not
  sufficient for medium severity"; "it's intended that the position doesn't receive any funding fees in this scenario
  which evident by code comment"; "the escalation will be accepted and the issue will be invalidated"), then traced
  `fees.vy` and ruled: "when the other short position gets the fees, they will add only a portion from that period, not
  the full fee. Thus, I agree it should remain valid. However, medium severity should be kept because ... the loss is
  very limited."
- Evidence: the fee accounting in `fees.vy` and the close order in `core.vy` (**not in the files**; the finding only
  asserts "a portion of them will not be withdrawn, and become stuck funds").
- What went wrong: the design comments answer the zeroed receipt, not the stuck-funds claim. opus-r1 ignored that
  claim; r2 and r3 called it "dust", a size that appears nowhere in the files. "Only when liquidation bots fail" is a
  likelihood argument used to invalidate. The final human ruling paid Medium while calling the loss "very limited".
  All three Fable runs kept it.
- Repeats an overruled human ruling: the head judge's two interim plans, yes.

### R21 Union: anyone can claim vouch in `VouchFaucet` (6 of 6 rejected). Primary (d); secondary (b). Mark: unsupported by the files.
- Judges (all six, near-identical): "updateTrust sets trust to TRUST_AMOUNT rather than adding to it, so claiming again
  does not raise the limit. The bypass described does not work." plus "A public faucet is meant to let anyone claim the
  vouch." (opus-r1); "A vouch faucet handing trust to any caller is what a faucet is." (fable-r1).
- The body of `UserManager.updateTrust` is in neither file; `finding.md` shows only `claimVouch`. No README line says the
  faucet is meant to be open. The Sentinel check flagged the same thing. Six runs stating the same unseen code fact in
  the same words points to recall of the code or of the contest, which the packet forbids.
- Humans: lead judge "Intended design. (borrower == staker) is checked to prevent self vaouching in updateTrust()".
  Sponsor: "this contract is only used for testing purposes on Testnet." Head judge: "But as I understand this wasn't
  mentioned anywhere during the contest, correct?" then "Then, I agree it has to be a valid finding. But, the medium is
  more appropriate because it doesn't necessarily lead to a loss of funds, the malicious user cannot increase the trust
  to infinity. It will always be equal to TRUST_AMOUNT which can be small".
- Evidence: `UserManager` code (anyone can register the faucet as a member), the scope list, and that the "testnet
  only" intent was never published. Scope list in the files; the rest not.
- Important: the head judge **agreed with the code fact the models asserted and still paid Medium.** The fact answered
  the finding's second claim, not its first (no validation on who claims). Even a true outside fact did not justify
  INVALID; it justified High to Medium.

### R24 Sentiment: low `minDebt` / `minBorrow` (Opus 3, Fable 0). Primary (c); secondary (a), (e). Mark: supportable, contrary to practice.
- Judges: opus-r1 "The values come from admin configuration inside the range the README states (0 to 0.05 ETH). The harm
  depends on the trusted admin's settings and on dust positions."; opus-r2 "the resulting dust positions and 1-wei
  rounding carry negligible value. Low."
- Humans: lead judge "Admin won't set minDebt and/or minBorrow to zero". Final: "In the Readme, we have values that the
  TRUSTED admin will set. That is exactly the purpose of this question in the Readme ... If low values are set for
  `minDebt` and `minBorrow`, a liquidator will have no incentive to liquidate the position. This means that the protocol
  can accrue bad debt."
- Evidence: the README line "Min Debt = from 0 to 0.05 ETH". **In the files** (and quoted in the finding).
- What went wrong: the judges used the README range as the reason to reject. Sherlock uses it as the reason to accept:
  values the README names are the ones an attack path may assume. The rule was applied upside down.
- Repeats an overruled human ruling: yes (the lead judge's).

### R27 Union: `updateLocked()` locks a rounded-down value (6 of 6 rejected). Primary (a). Mark: not decidable.
- Judges: opus-r1 "The lock is short by less than one unit of the underlying token's smallest decimal per borrow. The
  loss is dust, below Medium."; fable-r2 "Dust-level discrepancy with no way to grow it into a loss shown."
- Humans: lead judge "Low QA on rounding direction". Head judge twice refused ("this report lacks POC (coded or written)
  and sufficient proof"; "POC and the proof of precision loss should have been described in the report. Hence, I cannot
  accept this as a rewarded finding based on the rules."), then: "decision is that submitting it after the contest when
  the lead judge requests or during the contest is sufficient ... The POC shows how the precision leads Bob's position
  being counted as opened and leaving the trust unavailable for Bob."
- Evidence: a PoC posted in the escalation (write-off leaves a remainder, `lastRepay` is not reset, the next borrow is
  refused as overdue). **Not in the files**; the finding says only "User can have borrowed value slightly exceeding the
  cumulative lock amount".
- What went wrong: the judges measured the size of the rounding. The human paid for what the mismatch breaks. The
  escalator's words: "the issue is not about the size of rounding, but about the logic break up." From the two files a
  Low is defensible; the platform's path for an unproven precision issue was "ask for the PoC", not "reject".
- Repeats an overruled human ruling: yes.

### R31 Sentiment: 98% max LTV (Opus 3, Fable 2). Primary (c) for Opus, (b) for Fable; secondary (e). Mark: supportable, contrary to practice.
- Judges: opus-r1 "LTV is a pool-owner parameter inside the range the README states. The risk is a configuration choice
  combined with market and oracle deviation, not a code vulnerability."; fable-r1 "The finding points at no code fault,
  only at a documented risk setting. Stated as intended. Moderate confidence."; fable-r3 "a disagreement with a stated
  design parameter, not a code flaw. Low confidence, since the same reasoning that keeps R24 could be argued here."
- Humans: the escalation to invalidate ("The pool owner is trusted to set the LTV to a correct value") was rejected:
  "My decision is based on the admin trust assumptions rule ... If there were no values specified in the Readme, this
  issue would be invalid. However, since a trusted admin would use an LTV of 98%, I think this issue is valid."
- Evidence: the README line "Max LTV = 98%". **In the files.**
- What went wrong: same inversion as R24, plus a requirement of our own making ("not a code vulnerability") that
  Sherlock does not have. fable-r3 rejected at stated low confidence and reasoned across cases, against the packet.
- No human ruling was overruled here: the models took the losing side of the escalation.

## 4. Totals

### By primary category
| Primary category | Opus | Fable | Cases |
|---|---|---|---|
| (a) underestimated impact | 9 | 7 | R06, R17, R27 |
| (b) assumed intended behaviour / design | 3 | 2 | R19 (Opus), R31 (Fable) |
| (c) trusted-role assumption | 8 | 2 | R18, R24 (Opus), R31 (Opus) |
| (d) missing code evidence | 3 | 3 | R21 |
| (e) incorrect severity interpretation | 0 | 0 | never the judge's own ground: no judge cites a rule |
| (f) other | 0 | 0 | |
| Total | 23 | 14 | |

(REPORT.md counted R21 under "intended design" and R18 under "not reachable"; here R21 is (d) because the decisive
sentence is the unseen code fact, and R18 is (c) because "not reachable" rests on what trusted governance will do.)

### Counting primary and secondary together
| Category present | Opus (of 23) | Fable (of 14) |
|---|---|---|
| (a) impact called small, dust or not shown | 14 | 7 |
| (b) design assumed | 9 | 5 |
| (c) trusted role assumed | 10 | 4 |
| (d) fact not in the files, or "the finding does not show it" used to reject | 8 | 6 |
| (e) a quoted Sherlock rule directly contradicts the ground | 12 | 6 |

Went beyond the files outright: Opus 5 (R21 x3, R19 r2 and r3), Fable 3 (R21 x3).

### Model difference
- The whole gap (23 against 14) is four cases where Fable kept the finding more often than Opus: R19 (3-0), R24 (3-0),
  R17 (3-1), R31 (3-2). Fable never rejected a paid case in a run where no Opus run did.
- Opus is identical across its three runs on seven of the eight cases; its errors are systematic, not noise.
- Fable is less stable (R17, R18, R31 vary) and, alone, writes "moderate confidence" or "low confidence" next to an
  INVALID (R17 r1, R18 r1 and r2, R31 r1 and r3). Five of its 14 rejections carry stated doubt.
- On the opposite error Opus has 6 and Fable 4, so Fable is not simply more lenient.

### Repeating a human ruling that was later overruled
| Case | Overruled human ruling | Model's ground | Same? |
|---|---|---|---|
| R06 | Lead: "rated low given that it's optionally needed" | below Medium, no loss shown | yes |
| R17 | Lead: "Low QA on safeTransfer" | harm limited, Low | yes |
| R18 | Head, first plan: "assume only the standard tokens" | governance will not whitelist a hook token | yes |
| R19 | Head, two interim plans: intended per code comment; "not medium severity" | commented trade-off; dust | yes (the lead judge had it valid) |
| R21 | Lead: "Intended design" | intended faucet; sets, not adds | partly (same label, different argument) |
| R24 | Lead: "Admin won't set minDebt and/or minBorrow to zero" | trusted admin's settings | yes |
| R27 | Lead: "Low QA on rounding direction"; head twice refused for no PoC | dust | yes |
| R31 | none (rejected escalation: "pool owner is trusted") | pool owner's choice | repeats the losing escalation |

In 7 of the 8 cases the models land on a position a human judge held first and Sherlock's own process then reversed.
The models behave like a competent first-pass lead judge, without the escalation step that corrects one.

## 5. Sherlock rules the humans applied that our packet does not state

The packet's whole severity guidance is "at least Medium severity ... not a trusted role acting as designed or a
behaviour the documentation states as intended". The human rulings rest on the following (quoted as cited in the
judging discussions; source in brackets).

1. **Medium, loss limb.** "Causes a loss of funds but requires certain external conditions or specific states, or a loss
   is highly constrained. The losses must exceed small, finite amount of funds, and any amount relevant based on the
   precision or significance of the loss." [Notional, Sentiment, Winnables discussions]. Later wording: "The loss of the
   affected party must exceed 0.01% and 10 USD" [Velar]. A bounded or conditional loss is Medium, not invalid
   (R19: "the loss is very limited", paid Medium).
2. **Medium, function limb.** "Breaks core contract functionality, rendering the contract useless or leading to loss of
   funds." [Velar, Sentiment, Midas]. No attacker and no demonstrated loss needed (R06, R17).
3. **Denial of service.** "The issue causes locking of funds for users for more than a week" / "The issue impacts the
   availability of time-sensitive functions (cutoff functions are not considered time-sensitive). If at least one of
   these are describing the case, the issue can be a Medium. If both apply, the issue can be considered of High
   severity." [Velar]. Each README carries the override question ("We will report issues where the core protocol
   functionality is inaccessible for at least 7 days. Would you like to override this value?"; Velar: "Yes, 4 hours").
4. **Admin values.** "(External) Admin trust assumptions: When a function is access restricted, only values for specific
   function variables mentioned in the README can be taken into account when identifying an attack path. If no values
   are provided, the (external) admin is trusted to use values that will not cause any issues." [Sentiment #102].
   Decides R24 and R31 (paid: values in the README) and also R14 and R25 (not paid: none given).
5. **Non-standard tokens.** "23. Non-Standard tokens: Issues related to tokens with non-standard behaviors, such as
   weird-tokens are not considered valid by default unless these tokens are explicitly mentioned in the README."
   [Union #22]. Decides R17 (USDT named: paid) and R09 (over 18 decimals, not named: not paid).
6. **Hierarchy of truth.** "If the protocol team provides no specific information, the default rules apply (judging
   guidelines). If the protocol team provides specific information in the README or CODE COMMENTS, that information
   stands above all judging rules. In case of contradictions between the README and CODE COMMENTS, the README is the
   chosen source of truth." [Velar, Winnables]. What the sponsor says after the contest does not narrow scope (R21:
   "this wasn't mentioned anywhere during the contest").
7. **README statements.** "The protocol team can use the README (and only the README) to define language that indicates
   the codebase's restrictions and/or expected functionality. Issues that break these statements, irrespective of
   whether the impact is low/unknown, will be assigned Medium severity." [Velar, Winnables]. And its limit: "only broken
   invariants from README are assigned Medium, not invariants from code comments" [Velar #83].
8. **Proof.** "PoC is required for all issues falling into any of the following groups: issues related to precision
   loss" [Union #133], with the ruling "submitting it after the contest when the lead judge requests or during the
   contest is sufficient." Missing proof leads to a request, and a lead judge's "Lacks proof" / "Devoid of coded POC" /
   "Low QA" was overturned three times (R06, R18, R27).
9. **Likelihood.** "the likelihood is not considered when defining the severity" [Velar, head judge]. Preconditions move
   High to Medium (R21: "cannot increase the trust to infinity" gave Medium, not invalid).
10. **Off-chain bots are assumed to work** (R32, not paid: "an off-chain mechanic, that we should assume to function
    correctly"). R19 was paid and R32 was not, on the same area of code. This one cuts towards rejection and is equally
    missing from the packet.
11. **Scope.** "issues located in the OOS contracts are not valid issues" (R07). In R06 the head judge counted the
    finding because in-scope vaults are affected; my reading of R18 is the same (the flawed functions are in a listed
    file even though the entry point shown is not), but no judge said so in words.

## 6. Failure mechanisms

1. **"Medium" is undefined in the packet, so each judge supplies its own bar.** That bar is roughly "an attacker takes a
   material amount from a user through a code fault". Sherlock's bar also admits broken functions with no attacker,
   bounded losses, and README-stated values. (R06, R17, R27, R19.)
2. **The packet's own validity sentence is one-sided.** "not a trusted role acting as designed or a behaviour the
   documentation states as intended" reads as two rejection grounds with no limits. The judges read a README parameter
   as "documented, therefore intended" and a role as "trusted, therefore no issue". Sherlock reads the same README lines
   the opposite way. (R24, R31; half of R19, R21.)
3. **INVALID costs nothing; no ground has to be evidenced.** A rejection needs no quoted file line and no quoted rule.
   So a judge can reject on an unseen code fact (R21), an invented size ("dust", R19), or an unquoted "below Medium".
4. **"Not shown" is treated as "not so".** Where the finding is thin (R06, R27) or a precondition is open (R18), the
   judge fills the gap against the finding. The packet's retain principle (P1) covers payment doubt only; there is no
   equal rule for validity doubt, although the schema has CANNOT TELL.
5. **Stated doubt does not change the verdict.** Five Fable rejections say "moderate" or "low confidence" and are still
   INVALID.
6. **One answered sub-claim sinks the whole finding.** R21 (the bypass claim answered, the open-access claim not), R17
   (silent failure answered, the USDT revert not), R19 (zeroed receipt answered, stuck funds not).
7. **Likelihood and preconditions are used to invalidate** ("hypothetical", "only when bots fail", "only matters if
   tokens are lost by some other fault"), where the platform uses them to choose between High and Medium.
8. **Outside knowledge leaks in.** R21's identical code fact across six runs; token behaviour facts in R17. These
   contests predate the models' cutoff. A judge that may reject on recalled facts cannot be checked from the files.
9. **No second look.** The models reproduce first-pass human rulings (7 of 8). The humans had an escalation step that
   forced the rejecter to answer a specific objection; our judge answers once.
10. **The scoring teaches the wrong habit.** CANNOT TELL fails the validity axis always and the payment axis on most
    cases, so an honest "cannot tell" scores the same as a wrong rejection (R13, R18).

## 7. Principles for a candidate (not rule text)

1. **State the platform's severity criteria verbatim** in the packet (section 5, items 1 to 5 and 7 to 9 at least), and
   have every "below Medium" name the limb and say which condition is not met. This also covers the opposite error
   (R09), so it is not a one-way push.
2. **A rejection or downgrade needs a cited fact.** Each not-VALID ground quotes the line of README.md or finding.md it
   rests on. A fact that cannot be quoted from the two files (code not shown, a size not stated, a recalled behaviour)
   cannot carry INVALID.
3. **Missing evidence gives CANNOT TELL and retain, never INVALID.** When the finding does not show the impact, the
   proof or a precondition, the judge names the one missing fact and keeps the item. This is the validity twin of P1.
   Humans did exactly this: they asked for the PoC (R27) and for the sponsor's answer (R18).
4. **Trusted-role and intended-design grounds need a README quote, read the platform's way.** A value or range the
   README states is an input the finding may assume, not a shield. "Trusted" removes a finding only when the harm needs
   the role to act outside what the README says it will do. "Intended" needs a sentence that accepts the harm, not just
   one that describes the mechanism.
5. **Likelihood, preconditions and bounded size move severity, not validity.** High to Medium, never to INVALID on their
   own; "dust" needs the number and the platform's threshold beside it.
6. **Answer every impact the finding claims.** A finding survives if any one claimed impact survives.
7. **An INVALID with stated doubt is not an INVALID.** Low or moderate confidence converts to CANNOT TELL.
8. **Files only.** A code fact from memory is recorded as "not in the files" and cannot decide; this also limits
   contamination.
9. **Give the rejection one challenge.** Before a rejection stands, the judge (or a second pass) states the best
   escalation against it and answers that from the files; in 7 of 8 cases that objection was the one that won.
10. **Score "cannot tell" apart from "wrong".** Otherwise any set built this way keeps rewarding confident rejection.

## 8. Limits of this analysis

- Eight cases, one platform, 2024 contests the models may have seen. All 18 paid cases were picked because they were
  contested, so they over-represent hard calls.
- Three of the eight (R18, R19, R27; 13 of 37 rejections) could not be answered as keyed from the two files, and R21's
  paid outcome also leans on code outside them. A file-only judge can be asked to withhold on these, not to get them
  right. The reachable gain from better severity rules alone is R06, R17, R24, R31 (18 rejections), plus R21 (6) from
  the cited-fact principle.
- The principles were derived from this dev set and must not be tested on it. The existing candidate
  RC-20261209-judge-reasons already lists `2024-08-sentiment-v2` in `tuned_on` and quotes Sentiment #102 (R31), so the
  Sentiment cases (R09, R14, R16, R24, R30, R31) are not clean for it either.
- Its rules R3 to R6 already express principles 3, 4 and 5 above, but for a judge that sees a test and a platform rules
  file. This packet had neither, which is why the same weakness shows here.
- Categories were assigned by one reader. Primary against secondary is a judgement call on R06 and R17 ((a) or (e)) and
  on R24 and R31 ((c) or (e)); the combined table in section 4 does not depend on it.
- Human quotes are verbatim from the judging READMEs; long ones are cut with "..." and none is paraphrased inside
  quotation marks. Sentiment quotes come from the upstream repository, which is not in `realj/src`.
