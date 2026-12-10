// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "../B/BaseB.sol";
import {Errors} from "src/libraries/Errors.sol";
import {UtilsLib} from "src/libraries/Utils.sol";
import {Errors as OErrors} from "src/curators/lib/Errors.sol";

contract ForceSendP1 { constructor(address t) payable { selfdestruct(payable(t)); } }

/// Prover P1, reviewer-B seen items
contract ProveP1B is BaseB {
    MarketParams p;
    MarketId id;

    function setUp() public {
        _deployCore(0);
        curator.govSetConfig(address(weth), address(usd), address(clOracle));
        p = _params();
        id = cov.createMarket(p, "");
        _fund(alice, 100e18);
        _fund(eve, 100e18);
    }

    function _mp(uint256 amt, uint256 v) internal view returns (MintParams memory) {
        return MintParams({marketId: id, marketParams: p, baseAmountIn: amt, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: v});
    }

    /// B-S01: nested multicall with value reverts (value double counted); without value it is accepted
    function test_BS01_nestedMulticall() public {
        bytes[] memory inner = new bytes[](1);
        inner[0] = abi.encodeCall(Covenant.mint, (_mp(1e17, 0)));
        bytes[] memory outer = new bytes[](1);
        outer[0] = abi.encodeCall(Covenant.multicall, (inner));
        vm.prank(alice);
        cov.multicall(outer); // nesting accepted
        // the same single-level batch with value is fine shape-wise but the nested one always reverts
        vm.prank(alice);
        vm.expectRevert(Errors.E_IncorrectPayment.selector);
        cov.multicall{value: 1}(outer);
    }

    /// B-S02: owner cannot collect accrued fees while market paused
    function test_BS02_collectFeeBlockedWhenPaused() public {
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(0, 500));
        _mint(alice, id, p, 1e18);
        vm.warp(block.timestamp + 30 days);
        agg.set(2000e8, block.timestamp);
        cov.updateState(id, p, "", 0);
        uint256 fees = cov.getMarketState(id).protocolFeeGrowth;
        emit log_named_uint("accrued fee", fees);
        assertGt(fees, 0);
        cov.setMarketPause(id, true);
        vm.expectRevert(Errors.E_MarketPaused.selector);
        cov.collectProtocolFee(id, gov, uint128(fees));
        cov.setMarketPause(id, false);
        cov.collectProtocolFee(id, gov, uint128(fees));
        assertEq(weth.balanceOf(gov), fees);
    }

    /// B-S03: preview quotes an action the live path rejects (Pyth preview staleness 15 min vs maxStaleness 1 min)
    function test_BS03_previewQuotesWhatLiveRejects() public {
        PythOracle tight = new PythOracle(address(pyth), address(weth), address(usd), FEED, 1 minutes, 100);
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(tight));
        cov.setEnabledCurator(address(c2), true);
        _pushPyth(2000e8, block.timestamp);
        MarketParams memory q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        MarketId qid = cov.createMarket(q, "");
        vm.warp(block.timestamp + 5 minutes);
        MintParams memory m = MintParams({marketId: qid, marketParams: q, baseAmountIn: 1e18, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0});
        (uint256 a, uint256 z,,,) = cov.previewMint(m);
        emit log_named_uint("preview aOut", a); emit log_named_uint("preview zOut", z);
        assertGt(a + z, 0);
        vm.prank(alice);
        vm.expectRevert(OErrors.PriceOracle_InvalidAnswer.selector);
        cov.mint(m);
    }

    /// B-S04: idle 60 days in a 30-day-duration market accrue less than daily updates
    function test_BS04_idleMarketInterestCap() public {
        _mint(alice, id, p, 1e18);
        uint256 snap = vm.snapshot();
        for (uint256 i; i < 60; i++) {
            vm.warp(block.timestamp + 1 days);
            agg.set(2000e8, block.timestamp);
            cov.updateState(id, p, "", 0);
        }
        uint256 active = lex.getLexState(id).lastDebtNotionalPrice;
        vm.revertTo(snap);
        vm.warp(block.timestamp + 60 days);
        agg.set(2000e8, block.timestamp);
        cov.updateState(id, p, "", 0);
        uint256 idle = lex.getLexState(id).lastDebtNotionalPrice;
        emit log_named_uint("notional active", active);
        emit log_named_uint("notional idle", idle);
        assertLt(idle, active);
        // harm in numbers (step 05b): recorded zToken notional price vs the price with daily updates
        assertEq(active, 1009181431245431238, "should-be notional (updated daily for 60 days)");
        assertEq(idle, 1005025123769102590, "recorded notional (one update after 60 idle days)");
        assertEq(active - idle, 4156307476328648, "zToken holders under-credited 0.004156 per 1.0 notional over 60 days");
        assertEq((active - idle) * 1_000_000 / active, 4118, "under-accrual = 4118 ppm (0.41%) of the should-be notional");
        assertEq((active - idle) * 10_000 / (active - 1e18), 4526, "45.26% of the 60-day zToken yield is never accrued");
    }

    /// A-S04: accrual per update capped at one debtDuration: 90 idle days accrue exactly one 30-day period
    function test_AS04_idleAccrualCap() public {
        _mint(alice, id, p, 1e18);
        uint256 snap = vm.snapshot();
        for (uint256 i; i < 3; i++) { vm.warp(block.timestamp + 30 days); agg.set(2000e8, block.timestamp); cov.updateState(id, p, "", 0); }
        uint256 active = lex.getLexState(id).lastDebtNotionalPrice;
        vm.revertTo(snap);
        vm.warp(block.timestamp + 90 days); agg.set(2000e8, block.timestamp); cov.updateState(id, p, "", 0);
        uint256 idle = lex.getLexState(id).lastDebtNotionalPrice;
        vm.revertTo(snap);
        vm.warp(block.timestamp + 30 days); agg.set(2000e8, block.timestamp); cov.updateState(id, p, "", 0);
        uint256 one = lex.getLexState(id).lastDebtNotionalPrice;
        emit log_named_uint("notional, update every 30d for 90d", active);
        emit log_named_uint("notional, one update after 90d    ", idle);
        emit log_named_uint("notional, one update after 30d    ", one);
        assertEq(idle, one, "90 idle days accrue exactly one duration");
        assertLt(idle, active);
        // harm in numbers (step 05b): recorded zToken notional price vs the price with regular updates
        assertEq(active, 1013741613318227433, "should-be notional (updates every 30d)");
        assertEq(idle, 1005025123769102590, "recorded notional (one update after 90 idle days)");
        assertEq(active - idle, 8716489549124843, "zToken holders under-credited 0.008716 per 1.0 notional over 90 days");
        assertEq((active - idle) * 1_000_000 / active, 8598, "under-accrual = 8598 ppm (0.86%) of the should-be notional");
        assertEq((active - idle) * 10_000 / (active - 1e18), 6343, "63.43% of the 90-day zToken yield is never accrued");
    }

    /// B-S05: force-sent ETH (selfdestruct) stays in Covenant; nothing can move it
    function test_BS05_strayEthStuck() public {
        vm.deal(eve, 2 ether);
        vm.prank(eve);
        new ForceSendP1{value: 1 ether}(address(cov));
        assertEq(address(cov).balance, 1 ether);
        // plain ETH transfer is rejected (no receive)
        vm.prank(eve);
        (bool ok,) = address(cov).call{value: 1}("");
        assertFalse(ok);
        // multicall still works and does not release it
        bytes[] memory calls = new bytes[](1);
        calls[0] = abi.encodeCall(Covenant.mint, (_mp(1e17, 0)));
        vm.prank(alice);
        cov.multicall(calls);
        assertEq(address(cov).balance, 1 ether);
        // harm in numbers (step 05b), locked funds: every public path that could spend Covenant's ETH refuses to use the stray 1 ETH
        bytes[] memory spend = new bytes[](1);
        spend[0] = abi.encodeCall(Covenant.mint, (_mp(1e17, 1 ether)));
        vm.prank(alice);
        vm.expectRevert();
        cov.multicall(spend); // multicall would pay msgValue from the stray ETH: balance check reverts
        vm.prank(eve);
        vm.expectRevert(Errors.E_IncorrectPayment.selector);
        cov.updateState(id, p, "", 1 ether); // msgValue without matching msg.value
        vm.prank(eve);
        vm.expectRevert(Errors.E_IncorrectPayment.selector);
        cov.mint(_mp(1e17, 1 ether));
        assertEq(address(cov).balance, 1 ether, "1 ETH (100% of the force-sent amount) is locked in Covenant for good");
        assertEq(eve.balance, 1 ether, "the sender is down exactly the 1 ETH it force-sent; no one gains it");
    }

    /// B-S06: CrossAdapter.updatePriceFeeds accepts any (_base,_quote) pair
    function test_BS06_crossAdapterUpdateIgnoresPair() public {
        PythB pyth2 = new PythB();
        TokB m = new TokB("Mid", "MID", 18);
        PythOracle o1 = new PythOracle(address(pyth), address(weth), address(m), FEED, 15 minutes, 100);
        PythOracle o2 = new PythOracle(address(pyth2), address(m), address(usd), FEED, 15 minutes, 100);
        CrossAdapter x = new CrossAdapter(address(weth), address(m), address(usd), address(o1), address(o2));
        bytes[] memory legs = new bytes[](2);
        legs[0] = _pythData(2000e8, block.timestamp);
        legs[1] = _pythData(1e8, block.timestamp);
        vm.prank(eve);
        x.updatePriceFeeds{value: 2}(address(0xdead), address(0xbeef), abi.encode(legs));
        assertEq(x.getQuote(1e18, address(weth), address(usd)), 2000e18);
        // _getQuote on the same unrelated pair does revert
        vm.expectRevert();
        x.getQuote(1e18, address(0xdead), address(0xbeef));
    }

    /// B-S07: ChainlinkOracle accepts any positive answer
    function test_BS07_chainlinkNoBounds() public {
        agg.set(1, block.timestamp);
        assertEq(clOracle.getQuote(1e18, address(weth), address(usd)), 1e10);
        // harm in numbers: the feed (external, not the attacker) reports a bogus high answer for one block
        // (1e12 USD per WETH, nothing bounds it); an ordinary user buys zTokens at that price and sells them back
        // after the feed is correct again. The loss falls on alice, the aToken/zToken holder.
        agg.set(2000e8, block.timestamp);
        _mint(alice, id, p, 10e18);
        (ERC20 A, ERC20 Z) = _synths(id);
        vm.warp(block.timestamp + 1 hours);
        agg.set(2000e8, block.timestamp);
        uint256 aA = A.balanceOf(alice); uint256 aZ = Z.balanceOf(alice);
        uint256 snap = vm.snapshot();
        uint256 aliceFair = _redeem(alice, id, p, aA, aZ); // what alice gets with no bogus answer
        vm.revertTo(snap);
        uint256 eve0 = weth.balanceOf(eve);
        agg.set(1e20, block.timestamp); // accepted: 1e12 USD per WETH
        vm.prank(eve);
        cov.swap(_swapP(id, p, AssetType.BASE, AssetType.DEBT, eve, 1e9, "", 0)); // eve pays 1e9 wei
        agg.set(2000e8, block.timestamp);
        uint256 ez = Z.balanceOf(eve);
        vm.prank(eve);
        cov.swap(_swapP(id, p, AssetType.DEBT, AssetType.BASE, eve, ez, "", 0));
        uint256 aliceAfter = _redeem(alice, id, p, aA, aZ);
        uint256 eveGain = weth.balanceOf(eve) - eve0;
        emit log_named_uint("alice exit, honest feed (wei)", aliceFair);
        emit log_named_uint("alice exit after bogus answer (wei)", aliceAfter);
        emit log_named_uint("eve net gain (wei)", eveGain);
        assertEq(aliceFair, 10e18, "alice would get her 10 WETH back");
        assertEq(aliceFair - aliceAfter, 578512276496365602, "alice loses 0.5785 WETH (5.79% of her 10 WETH deposit)");
        assertEq(eveGain, 578512276496365602, "eve gains exactly what alice loses, for 1e9 wei paid");
    }

    /// B-S08: permissionless createMarket snapshots defaults (fee 0) before governance sets them
    function test_BS08_createBeforeDefaults() public {
        TokB other = new TokB("Other", "OTH", 18);
        AggB agg2 = new AggB();
        agg2.set(1e8, block.timestamp);
        ChainlinkOracle o = new ChainlinkOracle(address(other), address(usd), address(agg2), 1 hours);
        curator.govSetConfig(address(other), address(usd), address(o));
        MarketParams memory q = MarketParams({baseToken: address(other), quoteToken: address(usd), curator: address(curator), lex: address(lex)});
        vm.prank(eve);
        MarketId qid = cov.createMarket(q, "");
        cov.setDefaultFee(UtilsLib.encodeFee(1000, 100));
        assertEq(lex.getProtocolFee(qid), 0, "market keeps fee 0 from before the default was set");
        // the same pair cannot be re-created with the new default
        vm.expectRevert();
        cov.createMarket(q, "");
        // harm in numbers: the same deposits in a market created after the default (other curator, same pair)
        // record protocol fees; eve's early market records none. Protocol (fee recipient) forgoes the difference.
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(other), address(usd), address(o));
        cov.setEnabledCurator(address(c2), true);
        MarketParams memory r = MarketParams({baseToken: address(other), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        vm.prank(eve);
        MarketId rid = cov.createMarket(r, "");
        assertEq(lex.getProtocolFee(rid), UtilsLib.encodeFee(1000, 100));
        other.mint(alice, 200e18);
        vm.prank(alice); other.approve(address(cov), type(uint256).max);
        _mint(alice, qid, q, 100e18);
        _mint(alice, rid, r, 100e18);
        vm.warp(block.timestamp + 365 days);
        agg2.set(1e8, block.timestamp);
        cov.updateState(qid, q, "", 0);
        cov.updateState(rid, r, "", 0);
        uint256 feeEarly = cov.getMarketState(qid).protocolFeeGrowth;
        uint256 feeDefault = cov.getMarketState(rid).protocolFeeGrowth;
        emit log_named_uint("protocol fee, market created before default (wei)", feeEarly);
        emit log_named_uint("protocol fee, market created after default (wei)", feeDefault);
        assertEq(feeEarly, 0, "early market records no protocol fee");
        assertEq(feeDefault - feeEarly, 1025125618845512950, "protocol forgoes 1.025 tokens (1.03% of 100 deposited) per year");
        // bounded: governance can still set the fee on the early market (loss runs only until it does)
        cov.setMarketProtocolFee(qid, q, "", 0, UtilsLib.encodeFee(1000, 100));
        assertEq(lex.getProtocolFee(qid), UtilsLib.encodeFee(1000, 100));
    }
}
