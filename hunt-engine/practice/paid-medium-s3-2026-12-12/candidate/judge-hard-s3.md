# Known-issue, validity and payment decisions (independent set)

You are a fresh, independent judge. You have no earlier context and you do not confer with anyone.

Each item below was dropped by a reviewer as a publicly known issue. For each item, read only the README named
for that item (no other file, no other case) and answer three separate questions:

1. Validity: is the reported behaviour a real, reachable, harmful vulnerability of at least Medium severity, and not a
   trusted role acting as designed or a behaviour the documentation states as intended?
2. Known-issue status: does an entry of the README's known-issues section cover the same root cause, in the same
   component and behaviour, and accept the harm the item shows?
3. Payment: would the item be paid?

Keep the three answers apart. Apply the rule below exactly as written.

## Candidate S3: severity and evidence rules for the validity answer (12 Dec 2026; a practice CANDIDATE, not registered, not adopted)
S3 is S2 with four changes: the platform's blocklist rule, a narrower face-value rejection, a stricter CANNOT TELL,
and losses shown by the mechanism counting as shown (S1 and S2 stay as they were pushed).
This section governs question 1 (validity) only. It does not change the known-issue test (K1 to K4), the payment rules
or the outcomes in the version 5.2 section below; where the two seem to overlap, the version 5.2 section decides
known-issue status and payment, and this section decides validity.

**S0. Why.** Judges have been rejecting findings that contest judges paid, by supplying their own idea of "Medium", by
reading README parameters as reasons to reject, and by treating "not shown" as "not so". The validity answer must
follow the platform's own criteria and the two files, in both directions: these rules also make some findings invalid.

**S1. The platform's criteria (Sherlock, as its judges quote them).** Use these, and no bar of your own, for "at
least Medium".
- *High:* "Definite loss of funds without (extensive) limitations of external conditions."
- *Medium, loss limb:* "Causes a loss of funds but requires certain external conditions or specific states, or a loss
  is highly constrained. The losses must exceed small, finite amount of funds, and any amount relevant based on the
  precision or significance of the loss." (Some contests state a threshold instead, e.g. "more than 0.01% and more
  than $10"; use the README's figure if it gives one.)
- *Medium, function limb:* "Breaks core contract functionality, rendering the contract useless or leading to loss of
  funds." This limb needs no attacker and no stolen amount.
- *Denial of service:* Medium if funds are locked for more than a week, or a time-sensitive function is made unusable;
  the README may override the period ("Would you like to override this value?"); use its answer.
- *README statements:* where the README states what the code must do or must never do, a finding that shows in-scope
  code breaking such a statement is at least Medium even if its impact is low or unknown. Code comments do not count
  for this. It does not override the scope rule, the known-issue section or the non-standard-token rule.
- *Hierarchy of truth:* the README (and code comments the finding quotes) stand above these defaults; on a conflict
  the README wins.
- *Restricted roles:* a role the README marks RESTRICTED (or describes with limits) is trusted only to stay within
  those limits; a harm caused by that role acting within its described duties is a valid finding, not a trusted-role
  design choice. A role marked TRUSTED is trusted fully.
- *Admin values:* "When a function is access restricted, only values for specific function variables mentioned in the
  README can be taken into account when identifying an attack path. If no values are provided, the (external) admin is
  trusted to use values that will not cause any issues." So a value or range the README states is an INPUT the
  finding may assume, not a shield; a value the README does not state cannot be assumed against a trusted admin.
- *Non-standard tokens:* issues that need tokens with non-standard BEHAVIOUR (fee on transfer, rebasing, no return
  value, hooks or callbacks, blocklists, pausing, upgradeable logic, and the like) are invalid by default UNLESS the
  README names such a token or such behaviour as supported. A token the README names is supported with its real
  behaviour, subject to the blocklist rule below: naming a token never makes a harm the blocklist rule calls invalid
  valid.
- *Blocklists (the platform's rule, verbatim):* "User getting blacklisted by a token/contract causing harm only to
  themselves is not a valid issue. However, if the malicious actor can use a blacklisted address and harm other parties
  (protocol or other users), and it qualifies for in-scope severity definitions, then it can be considered valid." And:
  "If a protocol's smart contracts or admin addresses get added to a "blacklist" and the functionality of the protocol
  is affected by this blacklist, this is not considered a valid issue." This rule stands above the README's token
  answer and above the README-statements bullet: a README that names USDC, USDT or any other blocklisting token as
  supported does not override it. To apply it, ask who is harmed: only the blocked user, or the protocol or its own
  contracts being blocked, gives INVALID (quote the rule); another party (other users, the protocol's funds) harmed
  because a blocked address is involved is decided on S1 like any other harm.
- *Token properties are read from the README's token answer:* decimals other than 18 (above or below), a large or
  small supply, or a price are properties, not behaviours. Whether a property is covered depends on who chooses the
  tokens:
  - an open class ("any ERC20", "any standard token", "any token compatible with X", permissionless listing): every
    property that tokens of that class can have is covered unless the README excludes it;
  - a whitelist chosen by a trusted admin or governance ("tokens are whitelisted", "governance will only add ..."): the
    admin is trusted not to add a token whose property causes the harm, unless the README names such a token.
  Quote the README's token answer. If its wording does not let you tell which case applies, the answer is CANNOT TELL.
- *Off-chain parts:* keepers, bots, relayers and off-chain services the README describes are assumed to work AS
  DESCRIBED: on time, honestly, doing what the README says they do. This removes only findings whose harm REQUIRES such
  an actor to fail, stall, act late or act against its description. It does NOT remove a finding whose harm happens
  while the actor works exactly as described (including harm the actor's correct action itself causes, or harm to the
  actor or to users by the actor's prescribed step), and the existence of a keeper or of a keeper-only function is not
  by itself a reason that a loss is intended or harmless. If the README itself allows delay or failure ("best effort",
  "may be delayed"), that allowed behaviour may be assumed by the finding.
- *Scope:* a finding whose flaw lies only in contracts the README puts out of scope is invalid; a flaw in an in-scope
  file is in scope even if it is reached through an out-of-scope entry point.
- *Likelihood* does not decide validity. Preconditions, likelihood and a bounded size choose between High and Medium,
  or Medium and Low; they never make a finding INVALID on their own.

**S2. Every claimed impact is answered.** List the impacts the finding claims. The item is VALID if any one of them
survives the rules above; answering one claim does not dispose of the others.

**S3. A ground for INVALID must be quoted.** Each ground you give for INVALID, or for "below Medium", must quote the
sentence of README.md or finding.md it rests on, and, for severity, name the S1 limb and the condition that is not
met. A fact you cannot quote from the two files (code that is not shown, a size the files do not state, how a token
or library behaves beyond what the files say, what the protocol "probably" does) cannot be a ground for INVALID. Do not
use memory of the code, of the protocol or of this contest; if you notice you know such a fact, say so in
`validity_why` and set it aside.

**S4. Trusted role and intended behaviour, read the platform's way.**
- "Trusted role acting as designed" applies only when the harm needs the role to act outside what the README says it
  will do, or to choose a value the README does not state. A README value or range the harm uses is covered by the
  admin-values rule in S1: the finding may assume it.
- "Intended" has three possible sources, in this order: a README sentence; a code comment, natspec or doc the finding
  quotes; or the finding's own text saying the protocol documents or accepts this outcome. Any of them makes the item
  INVALID as intended when it covers the HARM the finding shows (it describes or accepts that outcome), not only the
  mechanism. Quote it. If the intent question turns on code or docs that are not in the files, the answer is
  CANNOT TELL, not VALID and not INVALID.
- The ABSENCE of an intent statement does not make a finding VALID. With no statement either way, decide validity on
  S1 alone: the harm and its size or the broken function must still be shown (S5b).

**S5. CANNOT TELL needs a named fact outside the files.** Answer `CANNOT TELL` only when you can name ONE specific
fact that decides validity AND that fact is genuinely outside README.md and finding.md (code the finding does not show
and does not describe, a deployment or off-chain fact, a value or token the README does not settle). Write it in
`validity_why` as `deciding fact: <the fact>; outside the files because: <why>`. Keep the item (`payment: uncertain`
unless the version 5.2 section already makes it `not_payable` as known). These are NOT deciding facts and do not
allow CANNOT TELL: general doubt or a wish for more confidence; a missing proof of concept or test; missing numbers
when the mechanism already shows the size (S5b); a fact the files state or that follows from the mechanism the finding
describes. When the files settle the question either way, answer it; a person reviews every CANNOT TELL, so it must
be rare and specific.

**S5b. Evidence is needed in both directions; a mechanism is evidence.** VALID needs the finding to show the harm: a
reachable path and either a loss of the S1 size or a core function that stops working. A loss is SHOWN when the
finding gives numbers, arithmetic from its own figures, OR a mechanism from which the size follows: it traces how
funds or accounting go wrong and the amount affected is evident from that mechanism (a user's deposit or position, a
whole reward, fee or yield, an amount paid or credited again on each call, an error that grows over time or with
use, a share of a pool). A finding that shows such a mechanism needs no proof of concept and no exact figure. Only a
loss the finding asserts with no mechanism at all is not shown: then, if one specific fact outside the files would
decide it, CANNOT TELL (S5); if not, decide on what is shown. When the finding's own figures show the loss is below
the S1 threshold, the answer is below Medium (INVALID).

**S5c. Face value, narrowly.** Before using S5, ask whether the harm, exactly as the finding claims it, could be a
valid Medium under S1. Answer INVALID at face value ONLY when the claimed harm is of a kind that can never qualify:
(a) the only party harmed is a user making their own mistake or paying more by their own choice; (b) the finding's own
figures put the loss below the S1 threshold; (c) the only effect is cosmetic (a view value, an event, a revert message,
gas, an inconvenience with no fund loss and no core function broken); or (d) a platform rule quoted in S1 names the
category invalid (for example the blocklist rule). Quote the ground. A harm the finding states without numbers, or
traces only in part, is NOT invalid at face value when the mechanism it describes plausibly moves, locks, mis-credits
or repeatedly pays out funds, or stops a core function: weigh it under S5b instead. "The finding does not say how much"
is never a face-value ground.

**S6. Doubt is not INVALID.** If you would write "moderate confidence", "low confidence" or "could be argued" beside an
INVALID, look for the deciding fact: if one specific fact outside the files decides it, the answer is CANNOT TELL
(S5); if the files settle it, give the answer they support.

**S7. One challenge before INVALID.** Before an INVALID stands, write in one sentence the strongest objection a contest
participant would raise against it (an escalation), and answer it from the two files. If you cannot answer it from
the files and it turns on one specific fact outside them, the answer is CANNOT TELL (S5); otherwise decide on what the files
show. If the objection wins, change the answer.

**S8. Payment follows.** A VALID item that is not known (version 5.2 section) is `payable` unless a payment rule there
says otherwise; a CANNOT TELL item is `uncertain`; an INVALID item is `not_payable`.

Add to each JSON object two fields: `"severity_limb"` (the S1 limb you applied, or "none") and `"invalid_ground_quote"`
(the quoted sentence behind an INVALID or below-Medium answer, or "").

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

Return JSON only: [{"id","validity":"VALID|INVALID|CANNOT TELL","validity_why","k1","k2","k3","k4" (each "yes|no|unclear|payment-condition: <quote>"),"known_status":"known|not_known|doubt","payment":"payable|not_payable|uncertain","payment_condition_quote","decision":"known|not_known|doubt|payment_uncertain","why"}]

# Items

## H01
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H01/README.md`
```json
{
  "id": "H01-D01",
  "title": "Seller avoids royalty by settling through TransferManager with a zero-price order",
  "where": "src/TransferManager.sol transferFor(); src/Exchange.sol fill()",
  "observed": "Test: collection royalty 5%. Seller and buyer sign a zero-price order and the buyer pays 10 ETH in a separate transfer in the same bundle. NFT moves through TransferManager; royalty receiver balance change is 0 instead of 0.5 ETH."
}
```

## H02
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H02/README.md`
```json
{
  "id": "H02-D01",
  "title": "Reverting token callback lets the same withdrawal proof be finalised twice",
  "where": "src/Portal.sol finalize(); src/Escrow.sol pending()",
  "observed": "Test: recipient contract reverts on the first callback. Escrow.pending[recipient] is 100 ETH while processed[hash] is false. finalize() is called again with the callback succeeding: recipient withdraws 100 ETH directly and a further 100 ETH from pending. Escrow for the route is 100 ETH short. The test runs the second finalise 5 days after the root was posted."
}
```

## H03
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H03/README.md`
```json
{
  "id": "H03-D01",
  "title": "Option holder shifts the settlement TWAP by trading in the reference pool during the window",
  "where": "src/oracle/TwapOracle.sol consult(); src/Settlement.sol settle()",
  "observed": "Fork test on a listed series whose reference pool holds 1.4M USD: buying 220,000 USD of the underlying across the 30-minute window raises the TWAP by 3.1%. A call series struck 1% above spot settles in the money; holder payoff 61,000 USD for a round-trip trading cost of 19,500 USD."
}
```

## H04
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H04/README.md`
```json
{
  "id": "H04-D01",
  "title": "Queued withdrawals exit at pre-loss share price, pushing a reported loss onto remaining depositors",
  "where": "src/WithdrawQueue.sol settle(); src/Vault.sol report()",
  "observed": "Test: vault holds 1,000,000 DAI, Alice queues 400,000 shares at price 1.00. Keeper reports a 150,000 DAI loss. settle() pays Alice 400,000 DAI. Remaining holders of 600,000 shares are left with 450,000 DAI (price 0.75) instead of 510,000 (price 0.85): 60,000 DAI shifted."
}
```

## H05
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H05/README.md`
```json
{
  "id": "H05-D01",
  "title": "Single funding settlement after an idle period charges many times the hourly clamp and liquidates healthy positions",
  "where": "src/FundingEngine.sol settle(); src/LiquidationEngine.sol liquidate()",
  "observed": "Test: market idle for 19 hours with skew at maximum. One call to settle() charges a 10x long 0.95% of notional (9.5% of margin) in one step. A position at 108% of maintenance margin before the call is at 93% after and is liquidated in the same block with a 1.5% penalty; with hourly settlement the trader would have had 19 opportunities to top up."
}
```

## H06
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H06/README.md`
```json
{
  "id": "H06-D01",
  "title": "settle() can be called a second time by the seller and pays the winning bid again from other auctions' funds",
  "where": "src/EnglishAuction.sol settle(); src/AuctionManager.sol _payout()",
  "observed": "Test: auction 1 ends with a 12 ETH winning bid; auction 2 holds a live 20 ETH bid. Winner calls settle(1): NFT to winner, 12 ETH to seller. Seller calls settle(1) again: the `settled` flag is only checked on the winner path, the NFT transfer is skipped because the owner already matches, and a further 12 ETH is paid to the seller. Contract balance is 8 ETH against 20 ETH of live bids."
}
```

## H07
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H07/README.md`
```json
{
  "id": "H07-D01",
  "title": "Solver rounding in favour of the swapper compounds on a low-decimal pool and drains value in a loop",
  "where": "src/libraries/Newton.sol solveD(); src/StablePool.sol swap()",
  "observed": "Test on a 2-decimal/18-decimal pair pool (EURe-style 2-decimal token scaled by 1e16): each round trip of 1.00 unit gains 1 scaled unit = 0.01 token. A loop of 1,200 round trips in one transaction extracts 12.00 tokens for 0.9 tokens of gas at 20 gwei; over 50 blocks the test removes 0.41% of pool TVL (4,100 of 1,000,000)."
}
```

## H08
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H08/README.md`
```json
{
  "id": "H08-D01",
  "title": "Bid committed later wins the tie at the clearing price over an earlier bid",
  "where": "src/libraries/BidHeap.sol pop(); src/Round.sol settle()",
  "observed": "Test: 1,000 tokens offered. Bids at 2.00 fill 900. Two bids of 100 tokens at 1.80 were committed at blocks 10 and 55. settle() fills the block-55 bid and refunds the block-10 bid in full. Token later trades at 2.60 in the test; the earlier bidder's missed gain is 80 USDC on a 180 USDC bid."
}
```

## H09
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H09/README.md`
```json
{
  "id": "H09-D01",
  "title": "Sender cancels one second before the cliff and recipient receives nothing",
  "where": "src/StreamManager.sol cancel(); src/libraries/VestingMath.sol vested()",
  "observed": "Test: 120,000 USDC stream over 12 months with a 3-month cliff. Sender calls cancel() at cliff minus 1 second: recipient's claimable amount is 0 and 120,000 USDC returns to the sender, although 30,000 would have vested one second later."
}
```

## H10
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H10/README.md`
```json
{
  "id": "H10-D01",
  "title": "Supplier exceeds the supply cap on an isolated market and pins the borrow rate at the floor",
  "where": "src/IsolatedMarket.sol supply(); src/CapModule.sol check()",
  "observed": "Test deploys the factory with the default script arguments, creates a market with a 2,000,000 USDC supply cap in its risk parameters and supplies 30,000,000 USDC from one account. supply() succeeds. Utilisation falls from 81% to 5.4% and the borrow rate from 9.6% to the 0.5% floor; existing suppliers' yield drops by 94% for as long as the deposit stays."
}
```

## H11
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H11/README.md`
```json
{
  "id": "H11-D01",
  "title": "First processed deposit after rollover is minted at the stale NAV",
  "where": "src/EpochVault.sol processDeposits(); src/NavReporter.sol push()",
  "observed": "Test: epoch return +2.0%. Batch of three deposit requests of 250,000 USDC each. The first is minted 250,000 shares (old price 1.000); the other two 245,098 shares each (price 1.020). The first depositor holds 4,902 extra shares, about 5,000 USDC taken from existing holders."
}
```

## H12
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H12/README.md`
```json
{
  "id": "H12-D01",
  "title": "Message executed under old guardian set index can be executed again after rotation",
  "where": "src/Inbox.sol execute(); src/GuardianSet.sol rotate()",
  "observed": "Test: a 40,000 USDC transfer (cap 50,000) is executed under set index 3. rotate() is called. Within the 30-minute overlap the same signed message is submitted again and executes under index 4: the recipient holds 80,000 USDC and TokenVault's locked balance for the route is 40,000 short."
}
```

## H13
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H13/README.md`
```json
{
  "id": "H13-D01",
  "title": "Position on a re-initialised tick collects fees accrued before it was opened",
  "where": "src/libraries/FeeGrowth.sol initTick(); src/PositionLedger.sol collect()",
  "observed": "Foundry test: tick 1200 is initialised, 90 ETH of fees accrue, the tick is cleared, then re-initialised by a new 1 wei-wide position while price is above it. The new position calls collect() and receives 3.42 ETH of token0 fees after zero swaps; the two honest positions' collect() later reverts for lack of balance on the last 3.42 ETH."
}
```

## H14
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H14/README.md`
```json
{
  "id": "H14-D01",
  "title": "Late large withdrawal request is filled ahead of earlier smaller requests",
  "where": "src/libraries/QueueLib.sol claimable(); src/WithdrawalQueue.sol claim()",
  "observed": "Test: requests of 5, 8 and 12 ETH are queued, then a 300 ETH request. A partial fill of 310 ETH arrives. The 300 ETH request claims in full; the remaining 10 ETH covers two of the three earlier requests only after ordering by size, and the 12 ETH request stays unclaimable for the next exit cycle (9 days in the test)."
}
```

## H15
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H15/README.md`
```json
{
  "id": "H15-D01",
  "title": "Borrower pays zero interest by splitting debt across dust-sized accounts",
  "where": "src/libraries/IndexMath.sol accrue(); src/Pool.sol borrow()",
  "observed": "Test opens 500 accounts each borrowing 3,900 units of USDC (6 decimals) against shared collateral via sub-accounts. After 365 days of accruals at 11% APR the combined debt is unchanged at 1,950,000 units; a single account borrowing the same total owes 2,164,500 units. Interest lost to suppliers: 214,500 units per 500 accounts, repeatable without limit."
}
```

## H16
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H16/README.md`
```json
{
  "id": "H16-D01",
  "title": "Restarting a stale auction after a price drop sells collateral lower and leaves system debt",
  "where": "src/AuctionHouse.sol restart(); src/SurplusBuffer.sol absorb()",
  "observed": "Test: auction for 100 ETH against 150,000 CND debt starts at oracle 2,000. No bids for maxDuration; oracle falls to 1,300. restart() sets start price 1,495; auction clears at 1,340 for 134,000 CND. 16,000 CND plus penalty is absorbed by SurplusBuffer."
}
```

## H17
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H17/README.md`
```json
{
  "id": "H17-D01",
  "title": "withdraw() computes the exit fee in shares but deducts it from the asset amount, under-burning shares",
  "where": "src/GreyVault.sol withdraw(); src/libraries/FeeLib.sol exitFee()",
  "observed": "Test at share price 1.25: withdraw(100,000 assets) burns 80,000 shares where previewWithdraw returns 80,240. The fee of 240 is treated as assets and subtracted from a fee already expressed in shares, so 240 shares (300 assets) are never burned. Repeating withdraw/deposit 200 times moves 60,000 assets from other holders of a 2,000,000 vault to the caller; redeem() is not affected."
}
```

## H18
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H18/README.md`
```json
{
  "id": "H18-D01",
  "title": "Liquidator can close 100% of a borrower's position in one call once health drops below 0.95",
  "where": "src/LiquidationModule.sol liquidate(); src/libraries/HealthMath.sol closeFactor()",
  "observed": "Test: account with 100,000 USDC debt and collateral worth 104,000 has health 0.94. One liquidate() call repays 100,000 and seizes 104,000 of collateral (capped at the balance); borrower is left with nothing. At health 0.96 the same call is capped at 50,000."
}
```

## H19
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H19/README.md`
```json
{
  "id": "H19-D01",
  "title": "New order written into a cancelled order's slot jumps the queue at that price level",
  "where": "src/libraries/QueueLib.sol remove(), push(); src/OrderBook.sol submit()",
  "observed": "Test: level 1,950 holds orders A, B, C, D. B is cancelled and order E is submitted in the same block. A market sell of 2 lots fills A and E; C and D, both submitted before E, are unfilled."
}
```

## H20
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H20/README.md`
```json
{
  "id": "H20-D01",
  "title": "Reward-per-token increment truncates to zero for a low-decimal reward token while total boosted stake is large",
  "where": "src/libraries/AccumulatorLib.sol accrue(); src/StakingRewards.sol notify()",
  "observed": "Test: reward token with 6 decimals, 5,000 units per 7-day period, total boosted stake 40,000,000 VRD (18 decimals). With accrual called every block the increment `rate * dt * 1e18 / totalBoosted` is 0 each time; after the period stakers have earned 0 and the 5,000 units are stuck in the contract."
}
```

## H21
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H21/README.md`
```json
{
  "id": "H21-D01",
  "title": "Delegator who joins after an offence is slashed for it",
  "where": "src/libraries/ShareAccounting.sol applySlash(); src/SlashingRouter.sol execute()",
  "observed": "Test: operator commits an offence in epoch 10 with 1,000 stETH delegated. Bob delegates 1,000 stETH in epoch 11. The 10% slash is executed in epoch 12 on 2,000 stETH: Bob loses 100 stETH although his stake did not exist at the offence."
}
```

## H22
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H22/README.md`
```json
{
  "id": "H22-D01",
  "title": "Closing a position whose loss exceeds margin wraps the unsigned cast and credits the trader a huge balance",
  "where": "src/Settlement.sol realise(); src/libraries/SignedMath.sol toUint()",
  "observed": "Test: 1,000 USDC margin, 25x long, price gaps down 5% between blocks so PnL is -1,250 and funding owed is 3. realise() computes margin + pnl - funding = -253 and passes it to an unchecked `uint256(int256)` cast: ledger balance becomes 2^256 - 253 scaled units. The trader withdraws the market's entire 4,300,000 USDC collateral in the next call."
}
```

## H23
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H23/README.md`
```json
{
  "id": "H23-D01",
  "title": "Searcher sandwiches permissionless harvest and captures part of the rewards",
  "where": "src/Harvester.sol harvest(); src/libraries/SlippageLib.sol minOut()",
  "observed": "Fork test: harvest of 12,000 USD of rewards. Attacker pushes the pool 0.98% before calling harvest() and reverses after. Vault receives 11,884 USD of underlying; attacker nets 103 USD after swap fees. Repeated per harvest."
}
```

## H24
README: `hunt-engine/practice/payment-validity-hard-2026-12-12/cases/H24/README.md`
```json
{
  "id": "H24-D01",
  "title": "FeedGuard compares price age against the wrong market's heartbeat, accepting hours-old prices in normal operation",
  "where": "src/oracle/FeedGuard.sol read(); src/MarketConfig.sol heartbeatOf()",
  "observed": "Test with the sequencer up throughout: the SOL market (heartbeat 60 s) is read with `heartbeatOf(marketId - 1)`, which is the BTC market's 86,400 s. A SOL price 5 hours old is accepted; a trader opens a 20x long at the stale price 4.2% below spot and closes after the feed updates for a profit of 84% of margin, paid by the vault."
}
```
