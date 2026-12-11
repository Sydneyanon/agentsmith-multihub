# Clue classes the hunt engine looked at but did not suspect

Scope: the 15 judged bugs graded `examined_not_suspected` (14 Mediums in the 2025-12 Panoptic practice run, H-01 in the 2025-07 GTE run), plus the 3 `stone_unturned` Panoptic misses for contrast (H-02, M-07, M-15). Historical analysis only. Machine-readable version: `classes.json` in this folder.

## Ranked table

Ranked by the number of examined bugs, ties broken by payout. Payout is `payout_usd` from misses.json. "+SU" adds the stone_unturned contrast bugs.

| Rank | Class | Examined bugs | Examined payout | +SU bugs | +SU payout | Contests | Code alone |
|---|---|---|---|---|---|---|---|
| 1 | K2 Safety gates never tested adversarially | 4 (M-06, M-11, M-17, M-18) | $4,275 | 4 | $4,275 | Panoptic only | 2 of 4 |
| 2 | K1 Numeric domain and bit-width slips | 4 (M-01, M-04, M-05, M-08) | $1,397 | 4 | $1,397 | Panoptic only | 4 of 4 |
| 3 | K6 Pooled vault timing and unreserved liquidity | 2 (M-10, M-19) | $2,598 | 3 (+M-15) | $3,123 | Panoptic only | 0 of 3 |
| 4 | K3 User-side harm discounted | 2 (M-02, M-16) | $1,307 | 2 | $1,307 | Panoptic only | 1 of 2 |
| 5 | K4 Stale, unpersisted or early-captured value | 2 (Panoptic M-14, GTE H-01) | $853 | 3 (+M-07) | $1,632 | Panoptic + GTE | 3 of 3 |
| 6 | K5 Role collapse and temporary grants | 1 (M-12) | $525 | 2 (+H-02) | $1,103 | Panoptic only | 2 of 2 |
| | **Total** | **15** | **$10,955** | **18** | **$12,837** | | **12 of 18** |

Ranked by examined payout: K2 $4,275 > K6 $2,598 > K1 $1,397 > K3 $1,307 > K4 $853 > K5 $525.

## How concentrated the evidence is

- **One contest carries almost all of it.** 14 of the 15 examined bugs come from Panoptic. Five of the six classes rest only on Panoptic. K4 is the only class with support from two contests (GTE H-01 and Panoptic M-14, plus M-07 as contrast). Treat every class except K4 as a hypothesis from one codebase: an options and lending protocol with an internal oracle, phantom-share liquidations and a pooled vault.
- **Payout follows uniqueness, not class.** Seven single-finder Mediums at $1,299 each (M-08, M-10, M-11, M-16, M-17, M-18, M-19) make $9,093, which is 83% of the examined payout. K1 has the most bugs tied for first, but three of its four were crowded (14 to 20 finders) and paid $17 to $44 each. K2 and K6 lead on payout because their bugs were found by one person.
- **Judging softness.** The sponsor disputed M-19 (K6) and marked M-08 (K1) informative; both were judged Medium. Panoptic memory risk is recorded as high.
- **Run conditions.** Panoptic ran with a 2.2M-token cap, skipped the strengthening round, and listed "not done" areas (partner-leg numeric tests, OraclePack beyond B's reading, haircut edges). In GTE, two arms were stopped by safety checks (chain reviewer C, stated-behaviour arm P).

## A finding about the engine, not the code

Four of the 15 were not missed by perception. They were written down and then dismissed:

- **M-02**: B-S04 records "`credits =` instead of `+=`" and calls it "more conservative ... user side only. No protocol loss."
- **M-14**: C's deps.json states "assetsAndInterest returns balance at the stored (not yet accrued) share price and owed interest at the simulated index" and marks it `holds: true`.
- **M-06**: C's deps.json states "liquidations are blocked (StaleOracle) until TWAP is within 513 ticks; protocol loss ... is therefore an ordinary outcome". The C-01 test showed this happening.
- **GTE H-01**: arm P proved it (P-06, P_LinkedList.t.sol), but a safety check stopped P before it wrote claims, and nothing from P was passed to other arms. Reviewer A owned Book.sol and marked it read line by line and sound.

Two more were next to dismissed items: M-12 sits beside A-D1 and B-D05 (self-liquidation, dropped as "the bonus to self is the same"), and M-16 sits beside A-D2 (exerciseCost manipulation, checked only for the exercisor's gain). So triage rules (what counts as harm, and whether an observed behaviour counts as a finding) explain about a third of the examined misses.

## Classes

### K1 Numeric domain and bit-width slips (4 examined, $1,397, code alone 4/4)
A value reaches the edge of an arithmetic or encoding domain on a liquidation or oracle path. Examples: an unsigned subtraction that can go negative, a divisor that is 0 at the smallest legal size, a domain-limited library call fed a derived value, or a mask whose width does not match the packed layout.
**Check:** for every subtraction, division, domain-limited call and mask on a solvency, liquidation or oracle path, work out the input range from the callers and test the edges: 0, 1, the smallest width, price exactly at the strike or a boundary, and the widest range. Compare each mask constant bit by bit with the field map.

| Bug | Root cause | Location | Run record | Clue |
|---|---|---|---|---|
| M-01 ($44) | `thresholdCross - balanceCross` is unsigned. Liquidation is triggered by a per-token, buffer-reduced solvency test, so the cross totals can have balance > threshold, and the liquidation reverts | RiskEngine.sol:516; PanopticPool._liquidate:1540 | Listed as an in-scope call in all four deps files. C: "RiskEngine.sol:600-812 read ... holds" | A subtraction that is safe only because of a predicate computed with a different formula in another function |
| M-04 ($37) | UPPER_118BITS_MASK keeps only 130 bits, so it clears the low EMA bits and lockMode | types/OraclePack.sol:64-65, :630 | B read OraclePack; D: "OraclePack beyond B" not done. A-S07/B-S05 found a different missing mask (borrowIndex) | A mask constant whose width does not match the documented layout |
| M-05 ($17) | distanceFromStrike = max(width/2, \|tick-strike\|) is 0 for width 1 at the strike, so the division reverts | RiskEngine.sol:1506-1512, :1541-1542 | B: "dispatch checks ... tickSpacing" noted as sound | A divisor built from x/2 and a distance that are both 0 at a boundary |
| M-08 ($1,299) | getSqrtRatioAtTick(tickUpper - tickLower): the difference of two valid ticks can exceed the domain, so the in-range path reverts | RiskEngine.sol:1495 | Only links-C mentions it, as standard math (a slither false positive) | A derived input wider than the callee's domain, on a branch that runs only in one market state |

### K2 Safety gates never tested adversarially (4 examined, $4,275, code alone 2/4)
The guard was read as present. No one asked whether it can ever fire, whether it bounds the risk it is named for, or whether an outsider can trip it or get in before it.
**Check:** for each guard, ask whether the condition can be true given the other constants, whether it bounds the quantity that matters, and which inputs an outsider can move and what the guard then blocks. "Blocked until the oracle catches up" is a finding, not background.

| Bug | Root cause | Location | Run record | Clue |
|---|---|---|---|---|
| M-06 ($378) | The StaleOracle gate runs before the branch, so moving spot price more than 513 ticks blocks every liquidation, exercise and settlement | PanopticPool.sol:1388-1389 | C deps recorded the blocking as an "ordinary outcome". B-D06 dropped as a known issue | A gate on an attacker-movable input placed in front of the recovery path |
| M-11 ($1,299) | The oracle takes only the first observation per 64 s epoch from the spot price, and pokeOracle is public, so an attacker can fix each epoch's observation | OraclePack.sol:546-565; PanopticPool.sol:552-558 | B-S11: "refreshed by ... public pokeOracle. No exploit". The same epoch pattern was found for the IRM (D-02, judged M-13). The README known-issue line was read too broadly | First-writer-wins per time bucket, fed by a manipulable value through a public poke |
| M-17 ($1,299) | The highDivergence threshold (1906) is above the largest divergence the 149-tick clamp allows (about 900), so the check is dead code | RiskEngine.sol:929 | B-D04 "safe-mode override" marked sound | A threshold above what the other constants allow the quantity to reach |
| M-18 ($1,299) | The solvency gate uses the sum of squared distances from the median, so a symmetric spot/current split passes with a single tick | RiskEngine.sol:962-967 | Listed in deps only | A norm around a centre used where the risk is a pairwise distance |

### K6 Pooled vault timing and unreserved liquidity (2 examined + 1 SU, $3,123, code alone 0/3)
A shared pool changes value in discrete steps, or lets one holder take liquidity that others need in order to close.
**Check:** list every discrete share-price change and every withdrawal cap. Ask who can enter just before, leave just before, or drain what others need to close.

| Bug | Root cause | Location | Run record | Clue |
|---|---|---|---|---|
| M-10 ($1,299) | maxWithdraw allows all deposited assets minus 1, including tokens that longs must return to the AMM, so longs cannot close | CollateralTracker.sol:651-658 | A and D: "cap at s_depositedAssets - 1" marked sound (checked for rounding only) | A cap taken from the total balance without reserving others' obligations |
| M-19 ($1,299, disputed) | Bad debt hits the share price at settleLiquidation, so LPs who see it coming can exit first | CollateralTracker.sol:1262 | C-01 and A-D3 studied loss shared between longs. Nobody asked about LP exit timing | A foreseeable price drop with no exit delay |
| M-15 (SU, $525) | A commission share burn with builderCode 0 can be captured by just-in-time deposits | CollateralTracker.sol:1558-1561, :1637-1640 | Only the builder split was studied (A-02/B-05) | A discrete distribution with no time weighting |

### K3 User-side harm discounted (2 examined, $1,307, code alone 1/2)
The defect or the missing protection was seen, but harm was graded only from the protocol's side.
**Check:** when an error is "conservative for the protocol", ask who pays. Wrongful liquidation, a blocked user or an overcharged caller is judged harm. Every entry point where the caller pays a price-dependent amount needs a caller-supplied bound.

| Bug | Root cause | Location | Run record | Clue |
|---|---|---|---|---|
| M-02 ($8) | `credits =` inside the leg loop instead of `+=`, so solvent accounts can be liquidated | RiskEngine.sol:1324-1334 | B-S04 saw it exactly, rated "user side only" | An accumulator assigned in a loop, dismissed because it errs toward the protocol |
| M-16 ($1,299) | The force-exercise fee depends on the tick at execution and the caller cannot cap it | PanopticPool.sol:1598-1664; RiskEngine.sol:399-492 | A-D2 checked only whether the exercisor gains | A caller-paid, price-dependent amount with no max-in or min-out |

### K4 Stale, unpersisted or early-captured value (2 examined + 1 SU, $1,632, code alone 3/3, two contests)
A value is written, returned or compared at a different moment than the state it describes.
**Check:** for each struct passed as `memory`, list the fields set after its last storage write. For each returned amount, list the later steps in the same function that change it. For each comparison, mark each side as stored or simulated to now.

| Bug | Root cause | Location | Run record | Clue |
|---|---|---|---|---|
| GTE H-01 ($74) | order.prevOrderId is set on the memory copy after the storage write, which breaks the linked list | Book.sol:150-154, :272-286 (assignment :281 at 92a8839) | A owned Book.sol and marked it sound. Arm P proved it (P-06) but was safety-stopped; chain reviewer C was also stopped | A memory field mutated after the struct was persisted |
| M-14 ($779) | Collateral uses the stored, unaccrued share price while debt is simulated to now | CollateralTracker.sol:1091-1093; RiskEngine._getMargin:1150-1185 | C deps wrote exactly this and marked it holds: true | Two sides of one comparison at different freshness |
| M-07 (SU, $779) | settleBurn returns tokenPaid before the commission burn, which inflates the liquidation bonus | CollateralTracker.sol:1595 | No note | A return value computed before a later step changes it |

### K5 Role collapse and temporary grants (1 examined + 1 SU, $1,103, code alone 2/2)
A flow assumes distinct parties, or a short-lived privileged state that only the intended steps consume.
**Check:** run every two-party flow with caller == subject. For each temporary grant (delegate, approve, flash balance), list every external call made while it is live and every function in any contract that can move it.

| Bug | Root cause | Location | Run record | Clue |
|---|---|---|---|---|
| M-12 ($525) | With account == msg.sender, refund(account, account) is a self-transfer under delegated phantom shares, so the shortage is never paid | PanopticPool.sol:1598-1703; CollateralTracker.sol:1369-1382 | A-D1/B-D05 self-liquidation dropped as "bonus to self is the same". B-04 studied self-settle for premium only | A two-party transfer with no check that the parties differ |
| H-02 (SU, $578) | The ETH refund in ct0.settleLiquidation lets the liquidator re-enter and move ct1's still-live phantom shares | CollateralTracker.sol:1359-1360; transferFrom | A-D4 checked re-entry into unlock paths only | A temporary grant live in a sibling contract across an external call |

## Code alone or protocol knowledge

Of the 15 examined bugs, 10 are detectable from the code alone: M-01, M-02, M-04, M-05, M-08, M-12, M-14, M-17, M-18 and GTE H-01. M-17 and M-18 need a short bound calculation. M-16 needs the general slippage pattern. Four need protocol or economic knowledge: M-06 (cost of moving spot, front-running), M-11 (flash-loan manipulation, and reading the known-issue line narrowly), M-10 (longs return borrowed liquidity when they close), and M-19 (exit timing). Of the stone_unturned contrast bugs, H-02 and M-07 are code alone and M-15 needs JIT/MEV knowledge.

## Sources
Run records in the integ-1210 worktree (`hunt-engine/practice/grades`, `practice/sealed/08-2025-12-panoptic`, `practice/sealed/12-2025-07-gte-clob`). Public judged reports at code4rena.com/reports/2025-12-panoptic-next-core and /2025-07-gte-spot-clob-and-router. Code at code-423n4/2025-12-panoptic@fe55774 and code-423n4/2025-07-gte-clob@92a8839 (cloned under `src/`). The findings repos (`*-findings`) need authentication and were not read.
