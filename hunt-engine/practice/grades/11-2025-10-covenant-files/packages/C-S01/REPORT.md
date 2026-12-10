<!-- box: Title -->

# Full exit through `_calcRedeem` leaves ETWAP stale, so `_checkRedeemCap` blocks later depositors' redeems for hours

<!-- box: Asset / component -->
**Asset / component:** `src/lex/latentswap/libraries/LatentSwapLogic.sol` (used by `LatentSwapLEX`): lines 389-395, 885-890, 1093-1097

<!-- box: Severity claimed -->
**Severity claimed:** Medium. Nothing is taken, but "the function of the protocol or its availability could be impacted": the next depositors' exits revert for hours.

<!-- box: Impact category -->
**Impact category:** Temporary freezing of funds

<!-- box: Summary -->
## Summary
When a market's only holder leaves through the full-redeem branch, `lastETWAPBaseSupply` keeps the old market size, since nothing resets it at zero supply. `_checkRedeemCap` measures the next depositors against that stale size, so all their redeems and swaps to base revert until the ETWAP decays: 13800 seconds in the test.

<!-- box: Vulnerability details -->
## Vulnerability details
A redeem of the whole supply skips the cap ([LatentSwapLogic.sol#L389-L395](https://github.com/code-423n4/2025-10-covenant/blob/main/src/lex/latentswap/libraries/LatentSwapLogic.sol#L389-L395)):

```solidity
if (aTokenAmountIn == marketState.supplyAmounts[LVRG] && zTokenAmountIn == marketState.supplyAmounts[DEBT]) {
    // @dev - when full redeem, no swap fee nor redeemCap checks, set to target price
    ...
    amountOut = marketState.baseTokenSupply;          // <- market emptied, ETWAP left as it was
```

The ETWAP only decays over time (30-minute minimum half-life) and is never reset for an empty market, although `initMarket` starts a new market at 0 (LatentSwapLEX.sol:272). Lines [885-890](https://github.com/code-423n4/2025-10-covenant/blob/main/src/lex/latentswap/libraries/LatentSwapLogic.sol#L885-L890):

```solidity
marketState.lexState.lastETWAPBaseSupply =
    marketState.lexState.lastETWAPBaseSupply.mulDiv(FixedPoint.RAY, vars.invUpdateFactor) +   // <- old size carried over
    marketState.baseTokenSupply.mulDiv(
        FixedPoint.RAY - (FixedPoint.RAY * FixedPoint.RAY) / vars.invUpdateFactor,
        FixedPoint.RAY
    );
```

The cap requires the supply left after a redeem to stay above three quarters of the ETWAP ([#L1093-L1097](https://github.com/code-423n4/2025-10-covenant/blob/main/src/lex/latentswap/libraries/LatentSwapLogic.sol#L1093-L1097)):

```solidity
if (
    (marketBaseTokenSupply > (1 << noCapLimit)) &&
    (marketBaseTokenSupply > redeemAmount) &&
    ((marketBaseTokenSupply - redeemAmount) <
        (eTWAPBaseTokenSupply - (eTWAPBaseTokenSupply >> MAX_REDEEM_FACTOR_CAP)))   // <- stale ETWAP
) revert LSErrors.E_LEX_RedeemCapExceeded();
```

For an 18-decimal base the default `noCapLimit` is 60 (lines 271-276), so the cap applies above 2^60 wei. Swaps to base go through `_calcRedeem` too (lines 625-632).

Steps in the test:
1. Eve deposits 1000 WETH and stays alone for 6 hours. The ETWAP reaches 999738962556145301183 wei.
2. Eve redeems her whole position in one call; the base supply becomes 0.
3. Twelve seconds later Alice and Bob deposit 10 WETH each. The ETWAP is still 995129845144593092491 wei.
4. The cap now needs 995129845144593092491 - 248782461286148273122 = 746347383858444819369 wei (about 746.35 WETH) to remain in a 20 WETH market. Alice's 10% redeem reverts with `E_LEX_RedeemCapExceeded`, as do both full-position redeems, a 1% redeem, and both synth-to-base swaps.
5. Updating every 10 minutes, the 10% redeem passes only after 13800 seconds (13800 / 3600 = 3 h 50 min).

<!-- box: Impact -->
## Impact
After a large holder's full exit, the next depositors cannot take any base out until the ETWAP decays: all 20 WETH of Alice and Bob is held for 13800 seconds. The block ends by itself; meanwhile they carry price risk.

The second test prices that: Alice holds only aTokens and sells a quarter. With no prior large holder she sells at once for 458709033010270098 wei. In the frozen market the sale reverts, WETH drops from 3000 to 2850 USD (2850 / 3000 = 0.95), and the sale passes after 15600 seconds for 347054794957972552 wei: 111654238052297546 wei less, 111654238052297546 / 458709033010270098 = 24.34%. Without the drop the same wait yields 458708855509040868 wei, so the shortfall is the drop she could not avoid.

Preconditions: a large holder exits in full and others deposit before the ETWAP decays; all three are ordinary accounts. The comment at line 390 makes the cap skip intentional; the fault is the stale size it leaves behind.

`MockChainlinkFeed` is a mock standing in for the Chainlink aggregator: like a live feed it returns its answer with a current `updatedAt`, which the real `ChainlinkOracle` adapter accepts when positive and fresh (`lib/euler-price-oracle/src/adapter/chainlink/ChainlinkOracle.sol:66-69`). `TestToken` is a plain OpenZeppelin ERC20; every protocol contract is real.

<!-- box: Proof of concept -->
## Proof of concept
Save as `test/poc/StaleEtwapFreeze.t.sol` in the contest repository and run:

```bash
forge test --match-path test/poc/StaleEtwapFreeze.t.sol -vv
```

```solidity
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/token/ERC20/IERC20.sol";
import {Covenant} from "src/Covenant.sol";
import {CovenantCurator} from "src/curators/CovenantCurator.sol";
import {ChainlinkOracle} from "src/curators/oracles/chainlink/ChainlinkOracle.sol";
import {LatentSwapLEX} from "src/lex/latentswap/LatentSwapLEX.sol";
import {LatentSwapLib} from "src/periphery/libraries/LatentSwapLib.sol";
import {FixedPoint} from "src/lex/latentswap/libraries/FixedPoint.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {MarketId, MarketParams, MintParams, RedeemParams, SwapParams, AssetType, SynthTokens} from "src/interfaces/ICovenant.sol";

contract TestToken is ERC20 {
    uint8 internal d;
    constructor(string memory n, uint8 d_) ERC20(n, n) { d = d_; }
    function decimals() public view override returns (uint8) { return d; }
    function mint(address to, uint256 v) external { _mint(to, v); }
}

/// MOCK: Chainlink aggregator only (the price feed). Curator and ChainlinkOracle adapter are the real in-scope contracts.
contract MockChainlinkFeed {
    int256 public answer; uint256 public updatedAt; uint8 public decimals = 8;
    function set(int256 a) external { answer = a; updatedAt = block.timestamp; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) { return (1, answer, updatedAt, updatedAt, 1); }
}

contract StaleEtwapFreezeTest is Test {
    Covenant public cov; CovenantCurator cur; ChainlinkOracle orc; LatentSwapLEX public lex; MockChainlinkFeed public feed;
    TestToken base; TestToken quote;
    MarketParams mp; MarketId mid; IERC20 public aTok; IERC20 public zTok;
    address public gov = address(0xA11CE);
    address public alice = address(0xA1); address public bob = address(0xB0B); address public eve = address(0xE5E);

    // 30 bps fee, 80% target LTV, width 1.2e18, 365-day duration, WETH (18 dec) / USDC (6 dec), 3000 USD
    function setUp() public {
        vm.warp(1_700_000_000);
        base = new TestToken("WETH", 18); quote = new TestToken("USDC", 6);
        feed = new MockChainlinkFeed(); feed.set(3000e8);
        cov = new Covenant(gov);
        cur = new CovenantCurator(gov);
        orc = new ChainlinkOracle(address(base), address(quote), address(feed), 72 hours);
        vm.prank(gov); cur.govSetConfig(address(base), address(quote), address(orc));
        (uint160 A, uint160 B) = LatentSwapLib.getMarketEdgePrices(8000, 1.2e18);
        uint160 limHigh = uint160(FixedPoint.Q96 + (uint256(B) - FixedPoint.Q96) / 2);
        uint160 limMax = uint160(FixedPoint.Q96 + ((uint256(B) - FixedPoint.Q96) * 3) / 4);
        lex = new LatentSwapLEX(gov, address(cov), B, A, limHigh, limMax, 0, 365 days, 30);
        vm.startPrank(gov); cov.setEnabledLEX(address(lex), true); cov.setEnabledCurator(address(cur), true); vm.stopPrank();
        mp = MarketParams({baseToken: address(base), quoteToken: address(quote), curator: address(cur), lex: address(lex)});
        mid = cov.createMarket(mp, "");
        SynthTokens memory st = lex.getSynthTokens(mid);
        aTok = IERC20(st.aToken); zTok = IERC20(st.zToken);
        address[3] memory us = [alice, bob, eve];
        for (uint256 i; i < 3; i++) {
            base.mint(us[i], 1e40);
            vm.prank(us[i]); base.approve(address(cov), type(uint256).max);
        }
    }

    /// A large holder leaves through the full-redeem branch (no redeem cap). The ETWAP keeps the old market size,
    /// and the next depositors cannot take out any part of their position until the ETWAP decays.
    function test_fullExitLeavesStaleEtwapAndFreezesNextDepositors() public {
        // eve is alone in the market with 1000 WETH for 6 hours
        (uint256 ea, uint256 ez) = _mint(eve, 1000e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        emit log_named_uint("ETWAP before eve exits", _etwap());
        // eve leaves in one call (full redeem branch, no cap)
        _redeem(eve, ea, ez);
        assertEq(_baseSupply(), 0);
        // two users join right after (next block)
        _tick(12);
        (uint256 aa, uint256 az) = _mint(alice, 10e18);
        (uint256 ba, uint256 bz) = _mint(bob, 10e18);
        emit log_named_uint("ETWAP after the new deposits", _etwap());
        // alice tries to take out 10% of her position: blocked by the cap
        (bool ok, bytes4 sel, ) = _tryRedeem(alice, aa / 10, az / 10);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_RedeemCapExceeded.selector);
        // every public way out for alice and bob fails right now
        assertEq(_baseSupply(), 20e18, "20 WETH of alice+bob in the market");
        {
            uint256 snapC = vm.snapshot();
            (bool okX, , ) = _tryRedeem(alice, aa, az);
            assertFalse(okX, "alice full-position redeem reverts");
            (okX, , ) = _tryRedeem(bob, ba, bz);
            assertFalse(okX, "bob full-position redeem reverts");
            (okX, , ) = _tryRedeem(alice, aa / 100, az / 100);
            assertFalse(okX, "even a 1% redeem reverts");
            (okX, ) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, aa / 100);
            assertFalse(okX, "aToken -> base swap reverts");
            (okX, ) = _trySwap(alice, AssetType.DEBT, AssetType.BASE, az / 100);
            assertFalse(okX, "zToken -> base swap reverts");
            vm.revertTo(snapC);
        }
        // how long alice must wait until a 10% redeem is accepted (market active: updates every 10 min)
        uint256 waited;
        while (!ok && waited < 2 days) {
            _tick(10 minutes); waited += 10 minutes; _update();
            (ok, , ) = _tryRedeem(alice, aa / 10, az / 10);
        }
        emit log_named_uint("seconds alice waited for a 10% redeem", waited);
        assertTrue(ok);
        assertGt(waited, 2 hours, "blocked for more than 2 hours");
        assertEq(waited, 13800, "20 WETH (all of alice's and bob's deposits) frozen for 3h50m");
    }

    /// Same frozen market; alice holds aTokens only and wants to sell a quarter of them at t0.
    /// Control (no prior large holder): she sells at t0 for X0. Frozen: the sale reverts, WETH drops 5% 30 minutes
    /// later, and the sale goes through only after the freeze decays, for X1. Same wait without the drop: X1'.
    function test_leveragedHolderFrozenThroughPriceDropSellsForLess() public {
        uint256 s0 = vm.snapshot();
        // ---- control: no prior large holder
        _tick(6 hours + 12);
        uint256 sell = _aliceLevered();
        (bool ok, uint256 x0) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        assertTrue(ok, "control: alice sells at t0");
        uint256 tControl = block.timestamp;
        vm.revertTo(s0);
        // ---- frozen market
        (uint256 ea, uint256 ez) = _mint(eve, 1000e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        _redeem(eve, ea, ez);
        _tick(12);
        assertEq(block.timestamp, tControl, "same t0 as the control");
        sell = _aliceLevered();
        (ok, ) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        assertFalse(ok, "frozen: alice cannot sell at t0");
        uint256 s1 = vm.snapshot();
        // path A: price drops 5% after 30 minutes, alice retries every 10 minutes
        uint256 waited; uint256 x1;
        while (!ok && waited < 2 days) {
            _tick(10 minutes); waited += 10 minutes;
            if (waited == 30 minutes) feed.set(2850e8);
            _update();
            (ok, x1) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        }
        assertTrue(ok);
        uint256 waitedDrop = waited;
        vm.revertTo(s1);
        // path B: same wait, no price drop
        ok = false; waited = 0; uint256 x1b;
        while (!ok && waited < 2 days) {
            _tick(10 minutes); waited += 10 minutes; _update();
            (ok, x1b) = _trySwap(alice, AssetType.LEVERAGE, AssetType.BASE, sell);
        }
        emit log_named_uint("aTokens alice sells (1/4 of hers)", sell);
        emit log_named_uint("X0: control, sold at t0 (wei WETH)", x0);
        emit log_named_uint("X1: frozen, sold after freeze, price -5% (wei WETH)", x1);
        emit log_named_uint("X1': frozen, sold after freeze, no price move (wei WETH)", x1b);
        emit log_named_uint("seconds frozen with the drop", waitedDrop);
        emit log_named_uint("seconds frozen without the drop", waited);
        emit log_named_uint("loss X0 - X1 (wei WETH)", x0 - x1);
        emit log_named_uint("loss in bps of X0", (x0 - x1) * 10_000 / x0);
        assertLt(x1, x0, "alice receives less because she could not leave before the drop");
        assertEq(waitedDrop, 15600, "frozen 4h20m");
        assertEq(x0 - x1, 111654238052297546, "alice gets 0.1117 WETH (24.3%) less for the same aTokens");
        assertLt(x0 > x1b ? x0 - x1b : x1b - x0, 1e12, "without the price move the wait itself costs ~nothing");
    }

    // ---------------- helpers ----------------
    function _aliceLevered() internal returns (uint256 sell) {
        (uint256 a0, uint256 z0) = _mint(alice, 10e18);
        vm.prank(alice); zTok.transfer(bob, z0);
        sell = a0 / 4;
    }
    function _mint(address who, uint256 amt) internal returns (uint256 a, uint256 z) {
        vm.prank(who);
        (a, z) = cov.mint(MintParams({marketId: mid, marketParams: mp, baseAmountIn: amt, to: who, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));
    }
    function _redeem(address who, uint256 a, uint256 z) internal returns (uint256 out) {
        vm.prank(who);
        out = cov.redeem(RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: who, minAmountOut: 0, data: "", msgValue: 0}));
    }
    function _tryRedeem(address who, uint256 a, uint256 z) internal returns (bool ok, bytes4 sel, uint256 out) {
        vm.prank(who);
        try cov.redeem(RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: who, minAmountOut: 0, data: "", msgValue: 0})) returns (uint256 o) {
            ok = true; out = o;
        } catch (bytes memory err) {
            if (err.length >= 4) sel = bytes4(err);
        }
    }
    function _trySwap(address who, AssetType i, AssetType o, uint256 amt) internal returns (bool ok, uint256 out) {
        vm.prank(who);
        try cov.swap(SwapParams({marketId: mid, marketParams: mp, assetIn: i, assetOut: o, to: who, amountSpecified: amt,
            amountLimit: 0, isExactIn: true, data: "", msgValue: 0})) returns (uint256 r) { ok = true; out = r; } catch {}
    }
    function _tick(uint256 dt) internal { vm.warp(block.timestamp + dt); feed.set(feed.answer()); }
    function _baseSupply() internal view returns (uint256) { return cov.getMarketState(mid).baseSupply; }
    function _update() internal { cov.updateState(mid, mp, "", 0); }
    function _etwap() internal view returns (uint256) { return lex.getLexState(mid).lastETWAPBaseSupply; }
}
```

Output (forge 1.10.1, solc 0.8.30):

```
[PASS] test_fullExitLeavesStaleEtwapAndFreezesNextDepositors() (gas: 10625505)
Logs:
  ETWAP before eve exits: 999738962556145301183
  ETWAP after the new deposits: 995129845144593092491
  seconds alice waited for a 10% redeem: 13800

[PASS] test_leveragedHolderFrozenThroughPriceDropSellsForLess() (gas: 19013503)
Logs:
  aTokens alice sells (1/4 of hers): 1365350170
  X0: control, sold at t0 (wei WETH): 458709033010270098
  X1: frozen, sold after freeze, price -5% (wei WETH): 347054794957972552
  X1': frozen, sold after freeze, no price move (wei WETH): 458708855509040868
  seconds frozen with the drop: 15600
  seconds frozen without the drop: 15600
  loss X0 - X1 (wei WETH): 111654238052297546
  loss in bps of X0: 2434

Suite result: ok. 2 passed; 0 failed; 0 skipped; finished in 33.92ms (39.38ms CPU time)
```

<!-- box: Recommended fix -->
## Recommended fix
Restart the ETWAP when the market is empty, as `initMarket` does. Tested: in the same scenario the ETWAP reads 0 after Alice's deposit, and her 10% redeem and aToken-to-base sale pass 12 seconds later. Side effect seen in that run: as in a new market, a second large deposit in the first deposit's block reverts with `E_LEX_MintCapExceeded`.

```diff
--- a/src/lex/latentswap/libraries/LatentSwapLogic.sol
+++ b/src/lex/latentswap/libraries/LatentSwapLogic.sol
@@ -890,6 +890,9 @@
                 );
         }
 
+        // An empty market keeps no size history: restart the ETWAP as initMarket does for a new market
+        if (marketState.baseTokenSupply == 0) marketState.lexState.lastETWAPBaseSupply = 0;
+
         //////////////////////////////////////////////////////////////////////////////////////
         // Calculate parameters for synth -> dex -> synth transforms (for BASE + DEBT only)
         // @dev - these scaled amounts seek to ensure liquidity < 2^152.
```

<!-- box: References -->
## References
- https://github.com/code-423n4/2025-10-covenant/blob/main/src/lex/latentswap/libraries/LatentSwapLogic.sol#L271-L276
- https://github.com/code-423n4/2025-10-covenant/blob/main/src/lex/latentswap/libraries/LatentSwapLogic.sol#L625-L632
- https://github.com/code-423n4/2025-10-covenant/blob/main/src/lex/latentswap/LatentSwapLEX.sol#L272
