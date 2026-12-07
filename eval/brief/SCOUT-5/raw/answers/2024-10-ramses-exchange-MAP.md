MAP: DONE
FILES: notes/PROMISES.md, notes/MONEY.md, notes/FORK.md, project/test/scout4/ScoutBase.sol, project/test/scout4/ScoutBase.t.sol (all under /tmp/claude-0/-home-user/d017b33b-1da9-5839-a680-c641201fb3bd/scratchpad/scout5-work/hunt/2024-10-ramses-exchange-MAP/)
SUMMARY: Ramses V3 is a ve33 DEX built on Uniswap V3 concentrated-liquidity pools. Pools are keyed by tick spacing, with a dynamic fee and a protocol share set as a percentage (default 80%) under OZ AccessManager. Each position has an extra `index` (the NFP uses its tokenId, so every NFT is its own pool position). GaugeV3 pays weekly emissions in proportion to each position's in-range liquidity × seconds, using new per-period accounting.

**Riskiest money paths:**
1. The novel reward maths: `Position.positionPeriodSecondsInRange` / `secondsDebtX96` / checkpoints, `Oracle.periodCumulativesInside` / `newPeriod`, and the period branch of `Tick.cross` / `clear`.
2. `GaugeV3.cachePeriodEarned`, which is public and permissionless with `caching=true` (anyone can freeze any position's seconds for a past period).
3. The claim loops (`lastClaimByToken`).
4. Pool swap/flash fee splitting.
5. The NFP and direct-mint interplay: anyone can `pool.mint` into `(nfp, anyTokenId)`, including ids not yet minted.

**Concrete evidence so far:** `RamsesV3Pool.flash` still computes `paid / feeProtocol` (the UniV3 1/x form) while `feeProtocol` is now a percentage. Measured in forge run 3: the protocol took 1.25% of a 5e14 flash fee (6.25e12) instead of 80% (4e14). Likely Medium. Caveat: 4naly3er L-2 already lists those two lines (713/718) as "division by zero", which is a different root cause, but a judge may still count the line as known, and many auditors will likely report it.

**Other changed-code oddities to check:**
- `initialize` writes the first oracle observation at time 0, not block.timestamp.
- `initialize` runs `_advancePeriod` before slot0 is written, so the first period's `startTick` is 0 whatever the real price.
- New pools start with `feeProtocol` 0 until someone syncs it.
- `_advancePeriod` is public and has no lock.

**Top invariant for the fuzzing members:** PROMISES P8. For every finished period, the sum of `positionPeriodSecondsInRange` over all positions must be at most `WEEK<<96`, and total claimed must be at most the period's funding. Also P10 (claim ordering against outside caching).

**ScoutBase passes: 6/6 smoke tests in forge run 3** (3 of 10 runs used). They cover setup, direct mint/swap/burn, NFP mint/decrease/collect and its auth check, a full gauge reward period (alice in range for 6/7 of the week got 857.14 of 1000 emissions), FeeCollector pushing fees to the distributor, and the flash fee measurement. Two things in the harness differ from a pure deploy, and both are documented in the file:
- **The pool is copied with `vm.etch` to the address the NFP expects.** The NFP hard-codes `POOL_INIT_CODE_HASH`, and our build's hash differs. After the copy, the pool is initialized through its normal `initialize`.
- **The fee is restored through the governor.** The copy loses the constructor-written fee (it lives in ERC-7201 storage), so setUp sets it back with governor → `factory.setFee`, the normal restricted path. Run 1 showed `fee()==0` without this.

Voter and fee distributor are minimal mocks. WETH is a local stand-in because the project's WETH9 is Solidity 0.4 and cannot be compiled here.
