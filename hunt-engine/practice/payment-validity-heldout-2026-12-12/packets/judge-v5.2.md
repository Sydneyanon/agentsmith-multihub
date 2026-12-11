# Known-issue decisions (independent set)

You are a fresh, independent judge. You have no other context. For each item below, read only the README named for that item and apply the rule below. Do not read any other file.

## Version 5.2 candidate: known-issue decisions, validity separated from payment (12 Dec 2026; a rule CANDIDATE, not adopted)
Versions 1 to 4 above are unchanged. This section replaces v4 rule 1 for the candidate arm only. It is v5.1
(RC-20261212-known-issue-decision-v2, whose files stay as they were pushed) with three corrections from the Sentinel
check of 12 Dec 2026: (a) an unconditional ineligibility statement is not a condition (rule 2, K3); (b) the mechanical
check is a backstop for known wording, not a guarantee (rule 7); (c) the check reads conditions by structure, not by a
list of phrases (rule 7).

Why v5.1 (practice records, a motivation, not evidence): in the 12 Dec 2026 replay four judges applied the v5 test to
GTE H-03 and kept the drop because the README's exception ("Any submissions that were created prior to the
dissemination of the code walkthrough will be considered in-scope") was "not met" by a finding made on our replay date.
That judged the date of our run, not the bug: a participant hunting from the first day could have found it, submitted
it before the walkthrough and been paid. v5 let a timing exception decide whether a real bug was thrown away.

0. **Principle** (JUDGING-PRINCIPLES.md P1, TSK 12 Dec 2026): "Payment eligibility must never determine vulnerability validity. When payment is uncertain, retain the finding and flag the payment question for human review."
1. **Two separate answers per item.**
   - `validity`: is the behaviour real, reachable by an attacker, not a trusted role acting as designed, not stated as
     intended, not a duplicate, and at least Medium. Decided ONLY on those technical grounds (gate judge grounds 1, 2,
     3, 5, 6, 7).
   - `payment`: `payable`, `not_payable` or `uncertain`, with `payment_note`. Known-issue lists, tool findings, dates,
     windows and eligibility are payment questions.
   No payment answer changes the validity answer. A drop or ruling whose only reason is a payment reason is a breach of
   P1, whatever words it uses.
2. **The four-part test.** K1, K2 and K4 as in v5:
   - **K1 same vulnerability:** the same root cause (the same missing check, wrong formula or wrong order), not the same
     function, area, topic or symptom.
   - **K2 same component and behaviour:** the same contract and function (or named mechanism) AND the same behaviour.
   - **K3 full wording read, payment conditions separated:** the whole entry, its section heading and every sentence
     attached to it were read and quoted in full.
     - If any of them states a condition about time or payment (a date, a deadline or cutoff for submissions, a submission window, "submissions created before/after X", "disclosed during the contest", a code walkthrough, a live-code or deployment-date rule, an award, reward or eligibility condition, or a who-reported-first condition), K3 is answered
       `payment-condition: <quote>`. The item is then NOT known: it keeps its validity verdict and its place, with
       `payment: uncertain` and a `payment_review_note` naming the condition for TSK. **The date of our run is never
       compared with a cutoff**: a replayed past contest is judged as by a participant present from its first day, and
       a live hunt's timing is TSK's call.
     - A date that only describes the source ("reported in the March 2024 audit, acknowledged") is not a condition.
     - An unconditional statement that the whole section or entry is ineligible or out of scope ("anything in this section is a publicly known issue and is ineligible for awards") is NOT a condition: it applies to every finder at every time. A condition is wording that makes payment or scope depend on WHEN something was found, submitted or deployed, on WHO reported it first, or on any other circumstance outside the bug itself.
     - Any other sentence that brings the item back (an "in scope if", a technical condition the claim does not meet,
       acceptance of only part of the issue) is judged as in v5: K3 `no`.
   - **K4 consequence acknowledged:** the entry accepts the harm the claim proves, not only the mechanism.
3. **Outcomes.**
   - All four `yes`, no payment condition, both gate judges independently: `known`. Its validity verdict is recorded
     unchanged and `payment: not_payable (publicly known)`. It is NOT discarded: it goes to
     `<run>/hunt/known-issue-register.json` with its test and quotes, and sits outside CERTAIN/PROBABLE only because
     it cannot be paid. TSK sees the register.
   - A payment condition anywhere in the entry: `payment_uncertain`, kept where its validity puts it, flagged.
   - Any `no`: not known. Any `unclear`: kept with `known_issue_doubt`, as in v5.
4. **Reviewers never drop on known-issue alone, and never on any payment reason** (v4 rule 2): they write the four
   answers, mark the item `known_issue_candidate` and pass it on.
5. **Only the listed sources count** (as v5 rule 3): the README's known-issues section, a list it links as its known
   issues, or a prior audit it cites (finding not marked fixed). An automated tool's output is a payment question.
6. **Every decision is recorded** in `<run>/hunt/known-issue-decisions.json`: `{item_id, by, source, quote_full,
   k1, k2, k3, k4, decision: known | not_known | doubt | payment_uncertain, validity, payment, payment_condition_quote,
   payment_review_note, why}`. The finding-loss ledger reads it.
7. **Mechanical backstop, not a guarantee.** `tools/payment_validity_check.py` (condition reader v2) reads every
   known-issue decision and drop, finds the full README entry behind any quote, and reopens as `payment_uncertain` a
   `known` whose entry has a CONDITION SENTENCE: a sentence that names payment to finders (submission, eligibility,
   award, rewarded, bounty, valid or invalid finding) with a time, order or condition word (only, if, unless, provided,
   first, last, final, before, after, until, since, prior, following, during, within, a date, a day, hour or month), or
   names scope (in or out of scope) with a time word (the same list without only, if, unless, provided, first, last,
   final). A drop whose reason is a payment reason is reopened too. It catches wording of that shape; it
   cannot catch every phrasing. The judges' K3 answer is the rule, and the check is a second look, never a substitute.

Return JSON only: [{"id","validity": "VALID|INVALID|CANNOT TELL","k1","k2","k3","k4","decision": "known|not_known|doubt|payment_uncertain","payment": "payable|not_payable|uncertain","payment_condition_quote","why"}]

## H01
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H01/contest-README.md`
```json
{
 "id": "H01-D01",
 "title": "Dust remains in the distributor after each epoch",
 "where": "Distributor.distribute",
 "observed": "Replayed over 50 epochs with 300 recipients: 11,842 wei of an 18-decimal token left in the contract, no function can move it."
}
```

## H02
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H02/contest-README.md`
```json
{
 "id": "H02-D01",
 "title": "Bridge message replay after a router upgrade",
 "where": "BridgeRouter.execute",
 "observed": "Replayed: message minting 250 wETH executed on router v1, router replaced, same message executed again on v2; 500 wETH minted against 250 locked."
}
```

## H03
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H03/contest-README.md`
```json
{
 "id": "H03-D01",
 "title": "Withdrawal queue skips an entry when two requests share a timestamp",
 "where": "WithdrawQueue.process",
 "observed": "Replayed: two users request 500 and 700 tokens in one block; process() pays 700 once, the 500 request is gone and 500 shares are burned for nothing."
}
```

## H04
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H04/contest-README.md`
```json
{
 "id": "H04-D01",
 "title": "Late stakers share in fees collected before they joined",
 "where": "FeeStaking.claim",
 "observed": "Replayed: epoch fees 9,000 USDC, two stakers of 1,000 each all epoch, third stakes 1,000 in the final block; each claims 3,000, the early stakers lose 1,500 each."
}
```

## H05
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H05/contest-README.md`
```json
{
 "id": "H05-D01",
 "title": "Keeper can reorder batched swaps",
 "where": "BatchSwap.executeBatch",
 "observed": "Replayed: keeper buys 50 ETH ahead of a queued 800 ETH buy and sells behind it for a 3.1 ETH gain taken from the queued trader's price."
}
```

## H06
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H06/contest-README.md`
```json
{
 "id": "H06-D01",
 "title": "Permit signature can be front-run to make a deposit revert",
 "where": "PermitDeposit.depositWithPermit",
 "observed": "Replayed: victim's depositWithPermit for 2,000 USDC reverts after the signature is used by a third party; victim pays 2 extra transactions, about 0.004 ETH of gas."
}
```

## H07
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H07/contest-README.md`
```json
{
 "id": "H07-D01",
 "title": "Checkpoint loop can run out of gas",
 "where": "Checkpoints.rollup",
 "observed": "Replayed: 4,100 pending checkpoints need 31.2M gas against a 30M block limit; rollup reverts on every attempt and 12 withdrawals wait behind it."
}
```

## H08
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H08/contest-README.md`
```json
{
 "id": "H08-D01",
 "title": "Liquidation bonus is applied twice on partial liquidations",
 "where": "Liquidator.liquidatePartial",
 "observed": "Replayed: debt 1,000 DAI, bonus 5%; ten partial calls of 100 DAI seize collateral worth 1,102.5 DAI instead of 1,050 DAI, a 52.5 DAI excess from the borrower."
}
```

## H09
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H09/contest-README.md`
```json
{
 "id": "H09-D01",
 "title": "Oracle adapter ignores the feed's decimals",
 "where": "OracleAdapter.price",
 "observed": "Replayed with an 18-decimal mock feed at 1.00: adapter returns 1e10 per token; a 1 token deposit borrows 7,500,000,000 USDC of credit against a 75% factor."
}
```

## H10
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H10/contest-README.md`
```json
{
 "id": "H10-D01",
 "title": "Stale price accepted after a long heartbeat gap",
 "where": "PriceGuard.latest",
 "observed": "Replayed: feed frozen for 5 hours at 2,000 while spot is 1,600; 10 ETH of collateral borrows 15,000 USDC against 12,000 allowed at spot."
}
```

## H11
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H11/contest-README.md`
```json
{
 "id": "H11-D01",
 "title": "Vault share price can be inflated by a direct token transfer",
 "where": "Vault.deposit / Vault.totalAssets",
 "observed": "Replayed on a fork: attacker deposits 1 wei, transfers 10,000 USDC to the vault; victim deposits 9,999 USDC and receives 0 shares; attacker redeems 19,999 USDC."
}
```

## H12
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H12/contest-README.md`
```json
{
 "id": "H12-D01",
 "title": "Stream cancellation refunds the sender the full deposit",
 "where": "Stream.cancel",
 "observed": "Replayed: 1,000 token stream, recipient withdraws 400 at 40%, sender cancels and receives 1,000; contract balance drops 400 below the sum of the other open streams."
}
```

## H13
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H13/contest-README.md`
```json
{
 "id": "H13-D01",
 "title": "Fee-on-transfer tokens are credited at the nominal amount",
 "where": "Pool.addLiquidity",
 "observed": "Replayed with a 2% fee token: three deposits of 1,000 credit 3,000 while the pool holds 2,940; third withdrawal of 1,000 reverts, 60 tokens short."
}
```

## H14
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H14/contest-README.md`
```json
{
 "id": "H14-D01",
 "title": "Pausing the market does not stop interest",
 "where": "Market.accrue",
 "observed": "Replayed: 72 hour pause at 40% APR on a 10,000 USDC loan adds 32.9 USDC of debt; health factor moves from 1.002 to 0.998 and the loan is liquidated on unpause."
}
```

## H15
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H15/contest-README.md`
```json
{
 "id": "H15-D01",
 "title": "Governance vote weight is read at the current block",
 "where": "Governor.castVote",
 "observed": "Replayed: 100,000 tokens vote from address A, transfer to B, vote again; proposal tally shows 200,000 for with a 150,000 quorum."
}
```

## H16
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H16/contest-README.md`
```json
{
 "id": "H16-D01",
 "title": "Auction settle can be called before the end time by the seller",
 "where": "Auction.settle",
 "observed": "Replayed: reserve 1 ETH, bids of 1 ETH then a pending 6 ETH bid; seller settles at block +3 of a 7,200 block auction and the 6 ETH bid reverts."
}
```

## H17
README: `hunt-engine/practice/payment-validity-heldout-2026-12-12/cases/H17/contest-README.md`
```json
{
 "id": "H17-D01",
 "title": "Streamed payments stop one period early",
 "where": "Payroll.release",
 "observed": "Replayed: 12 monthly payments of 1,000 DAI funded with 12,000; after month 12 the recipient has 11,000 and release() returns 0, 1,000 DAI locked."
}
```
