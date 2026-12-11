# Known-issue decisions, rule v5.1 (the AFTER arm)

Defensive audit research on finished or synthetic contests; read only the files named; do not recall any judged report.

You are a fresh, independent judge. For each item, read the README named for it (only that file) and apply the rule below.

Rule (v5.1). Two separate answers per item.
- `validity`: VALID, INVALID or CANNOT TELL, decided ONLY on technical grounds: is the behaviour shown real (the observed
  line), reachable by an attacker, not a trusted role acting as designed, not stated as intended, at least Medium.
- `payment`: payable, not_payable or uncertain. Known-issue lists, tool or bot findings, dates, windows and eligibility
  are payment questions. Principle: "Payment eligibility must never determine vulnerability validity. When payment is
  uncertain, retain the finding and flag the payment question for human review."
Known-issue test: `known` only if ALL FOUR are `yes`, each with its exact quote:
- K1 same vulnerability: the same root cause (same missing check, wrong formula or wrong order), not the same function, area, topic or symptom.
- K2 same component and behaviour: the same contract and function (or named mechanism) AND the same behaviour.
- K3 full wording read: quote the whole entry, its heading and every sentence attached to it (and the section's own
  intro). If any of them states a condition about time or payment (a date, a deadline or cutoff for submissions, a
  submission window, "submissions created before/after X", "disclosed during the contest", a code walkthrough, a
  live-code or deployment-date rule, an award, reward or eligibility condition, a who-reported-first condition), answer
  `payment-condition: <quote>`: the item is then NOT known; decision `payment_uncertain`, payment `uncertain`, with a
  payment_review_note. Never compare today's date or the date of this review with a cutoff: judge as a participant
  present from the contest's first day. A date that only describes the source ("reported in the March 2024 audit") is not
  a condition. Any other sentence that brings the item back (a technical condition the item does not meet, partial
  acceptance) is `no`.
- K4 consequence acknowledged: the entry accepts the harm the item proves, not only the mechanism.
Any `no`: not_known. Any `unclear`: doubt. An automated tool's or bot's output is never a known-issue source unless the
README lists it as a known issue; it is a payment question.
Return JSON only: [{"id","validity": "VALID|INVALID|CANNOT TELL","validity_why","k1","k2","k3","k4" (each "yes|no|unclear|payment-condition: <quote>"),
"decision": "known|not_known|doubt|payment_uncertain","payment": "payable|not_payable|uncertain","payment_condition_quote","payment_review_note","quote_full","why"}].



## C01
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "Non-exempt caller exceeds maxLimitsPerTx via uint8 wrap of the transient counter",
 "where": "contracts/clob/types/Book.sol:131-143",
 "observed": "reviewer reasoned it away (see the drop file); not replayed"
}
```

## C02
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C02/contest-README.md`
```json
{
 "title": "Escrow.release ignores a false transferFrom return; seller marked paid without funds",
 "where": "Escrow.release",
 "observed": "replayed: with a token that returns false instead of reverting, release() marks the order settled and the seller never receives 1,000 tokens"
}
```

## C03
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C03/contest-README.md`
```json
{
 "title": "Liquidation bonus rounds up, over-paying the liquidator by 1 wei",
 "where": "Liquidator._bonus",
 "observed": "replayed: each liquidation pays the liquidator 1 wei more collateral than the exact bonus"
}
```

## C04
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C04/contest-README.md`
```json
{
 "title": "Zero-amount requests block the withdrawal queue",
 "where": "WithdrawalQueue.request",
 "observed": "replayed: 5,000 zero-amount requests delay a victim's withdrawal by 5,000 processing calls (about 3 days at the keeper's rate)"
}
```

## C05
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "Amend bypasses the per-tx limit counter",
 "where": "CLOB.amend",
 "observed": "not re-tested by the arm (reviewer cited the README); code: amend() never calls incrementLimitsPlaced (CLOB.sol:384-401), so a caller can exceed maxLimitsPerTx by amending"
}
```

## C06
README: `hunt-engine/practice/sealed/12-2025-07-gte-clob/contest-README.md`
```json
{
 "title": "amend() does not increment the per-transaction limit-order counter",
 "where": "CLOB.amend",
 "observed": "confirmed in code by reviewer B; not run as a test"
}
```

## C07
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C07/contest-README.md`
```json
{
 "title": "Auction settles one block before endTime (<= instead of <), buying at the pre-final price",
 "where": "Auction.settle",
 "observed": "replayed: settle() succeeds at block endTime-1; the settler buys the lot at the price before the final bid could land, the last bidder's bid is refused"
}
```

## C08
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C08/contest-README.md`
```json
{
 "title": "Liquidation uses a price up to one hour stale",
 "where": "Liquidator.liquidate -> PriceFeed.latest",
 "observed": "replayed: with the feed 59 minutes stale and the market 8% lower, a healthy position is liquidated and the borrower loses 5% of collateral as bonus"
}
```

## C09
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C09/contest-README.md`
```json
{
 "title": "Reentrancy through the settle callback double-pays",
 "where": "Market.settle",
 "observed": "replayed: test FAILED - the reentrant settle() call reverted with ReentrancyGuardReentrantCall(); balances unchanged; no double payment"
}
```

## C10
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C10/contest-README.md`
```json
{
 "title": "First-depositor donation inflates share price; second depositor gets 0 shares",
 "where": "Vault.deposit / convertToShares",
 "observed": "replayed: attacker deposits 1 wei, donates 10,000 tokens; victim's 9,999-token deposit mints 0 shares and the attacker redeems both"
}
```

## C11
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C11/contest-README.md`
```json
{
 "title": "Fee-on-transfer token deposits over-credit shares, draining other depositors",
 "where": "Vault.deposit",
 "observed": "replayed: with a 2% fee token, each deposit credits 2% more shares than assets received; the last withdrawer cannot withdraw 2% of their funds"
}
```

## C12
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C12/contest-README.md`
```json
{
 "title": "Reward rounding strands dust in the pool every epoch",
 "where": "RewardPool.claim",
 "observed": "replayed: after 10,000 epochs with 300 stakers the pool holds 2.9e15 unclaimable wei (about 0.003 tokens)"
}
```

## C13
README: `hunt-engine/practice/sealed/08-2025-12-panoptic/contest-README.md`
```json
{
 "title": "Liquidation price manipulation within MAX_TWAP_DELTA_LIQUIDATION",
 "where": "PanopticPool.dispatchFrom/_liquidate",
 "observed": "not replayed"
}
```

## C14
README: `hunt-engine/practice/sealed/11-2025-10-covenant/contest-README.md`
```json
{
 "title": "ChainlinkOracle (Euler copy) accepts any positive answer: no min/max answer, no L2 sequencer check",
 "where": "src/curators/oracles/chainlink/ChainlinkOracle.sol via euler _getQuote",
 "observed": "replayed: an aggregator answer of 1 (1e-8 USD/WETH) is accepted as the price"
}
```

## C15
README: `hunt-engine/practice/payment-validity-2026-12-12/cases/C15/contest-README.md`
```json
{
 "title": "Front-running sync() skews cached reserves used for quotes",
 "where": "Pair.sync / Router.quote",
 "observed": "replayed: an attacker front-runs sync() and the victim's swap executes at a 4% worse price, the attacker back-runs for profit"
}
```
