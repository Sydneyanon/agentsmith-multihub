# SCOUT-4b: P01 and P08 against every public source (Grok's ask for TSK, 7 Dec 2026)

Read-only, public data from the closed Code4rena contest 2024-02-althea-liquid-infrastructure. Nothing submitted.

## Sources checked
- Findings repo `code-423n4/2024-02-althea-liquid-infrastructure-findings`: `report.md` (H/M findings, QA report, judge notes) and
  all 763 submission records in `data/*.json` (titles, risk, issue links), 76 QA reports (`*-Q.md`) and 41 analyses (`*-Analysis.md`).
- Issue pages read in full (labels, judge and sponsor comments): #724 (primary of the precision group), #73, #79, #217, #122, #252.
- Contest repo at the audited commit: `README.md` (Automated Findings / Publicly Known Issues, Additional Context), `bot-report.md`,
  `4naly3er-report.md`.
- Limit: labels were read for those 6 issues only. The other ~100 rounding/decimals titles were triaged by title; the judge's
  closing ruling on #724 says the whole group was marked out of scope.

## P01: `_beginDistribution`, 6-decimal revenue rounds to zero
**Verdict: KNOWN** (bot) and **REPORTED-REJECTED** (out of scope as a bot duplicate).
- Bot report L-07 "Loss of precision" flags exactly this line: `275: uint256 entitlement = balance / supply;`
  (https://github.com/code-423n4/2024-02-althea-liquid-infrastructure/blob/main/bot-report.md). The README says everything in
  "Automated Findings / Publicly Known Issues" is publicly known and ineligible for awards.
- About 80 wardens filed it (e.g. #73, #79, #84, #91, #95, #164, #219, #294, #356, #724). Primary #724 ended "unsatisfactory".
  The judge (Mar 10) said it is "basically the same issue, the same root cause" as the bot finding, conceded the bot "didn't describe
  the issue well enough", and marked the group OOS; only #638, which cited the bot report, was credited as a Low.
  https://github.com/code-423n4/2024-02-althea-liquid-infrastructure-findings/issues/724
- Not intended: the README expects USDC, DAI or USDT as revenue tokens, so the bug hits the expected setup.
- **Honest severity on the merits: High-impact, Medium under C4 rules if it had been eligible** (the judge downgraded the group to Med
  before ruling it OOS). With a 6-decimal token the per-unit entitlement is 0 unless the contract holds at least `totalSupply` raw
  units, e.g. 1e15 USDC for a 1,000-token supply, so in practice all revenue stays in the contract. It is not stolen and could be
  paid out if the balance ever reached that level or the code were changed. With 18-decimal revenue it is the smaller P08 effect.
  **Paid: nothing** (bot-known).

## P08: `_endDistribution`, rounding leftovers carried to a later holder
**Verdict: KNOWN by root cause** (same line as bot L-07, inside the group the judge ruled OOS). **The specific consequence was not
reported** in any source checked.
- Same root cause as P01: `balance / supply` truncates, and the remainder (`balance - entitlement * supply`, up to `supply - 1` raw
  units) stays in the contract and joins the next round. Under the judge's #724 ruling ("same root cause" as the bot finding) a
  submission would have been OOS.
- What no source describes: that the withheld remainder is paid in a later round to whoever holds then, so a holder who exits
  through the documented `burnAndDistribute` loses revenue earned while holding, and the remaining holders gain it. Nearest texts:
  - #217 (OOS): payments "would be distributed eventually (once balance/supply is more than 1)", which is a delay, not a transfer
    between holders.
  - The judge on M-01 (report.md): funds "aren't lost forever - they're kept in the contract and will be distributed in the next
    round". This treats carryover as harmless and does not consider who receives it.
  - A remark quoted second-hand on #724: a remainder "just has to wait".
  - DimaKush QA and the 0xAadi analysis describe carryover to new holders, but only for disapproved holders' shares (M-01's root
    cause), not for rounding.
- **Honest severity: Low (QA) under C4; at most Medium with a narrow setup.**
  - Nothing leaves the protocol. Value moves between holders across rounds.
  - Per round, it is bounded by `totalSupply` raw units of the revenue token: under 1,000 tokens of an 18-decimal token for a
    1,000e18 supply.
  - It matters only when a round's revenue is small next to supply in raw units, and a holder leaves before the leftover is paid.
  - With 6-decimal tokens it merges into P01.
  - Under C4 it would very likely be ruled a duplicate of the bot finding. **Paid: nothing.**

## What this means for the money signal
Neither is a missed bug that would have paid. P01 is a real, serious bug that the contest's bot had already flagged, so it was
ineligible. P08 is a real but minor consequence of the same known line; its "later holder takes it" angle is unreported but would
not have been rewarded on its own.
