// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "./BaseB.sol";
import {Errors} from "src/libraries/Errors.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {UtilsLib} from "src/libraries/Utils.sol";

/// Test attempts for every seen-low item (see seen-low.json).
contract SeenB is BaseB {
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

    /// B-S01: multicall is re-enterable through itself (no guard); a nested multicall double-counts
    /// msg.value (balanceBefore = balance - msg.value is evaluated twice) and also resets the global
    /// _isMulticall flag to false for the rest of the outer batch. Any nested batch with value reverts.
    function test_S01_nestedMulticallWithValueReverts() public {
        bytes[] memory inner = new bytes[](0);
        bytes[] memory outer = new bytes[](1);
        outer[0] = abi.encodeCall(Covenant.multicall, (inner));
        vm.prank(alice);
        cov.multicall(outer); // fine without value
        vm.prank(alice);
        vm.expectRevert(Errors.E_IncorrectPayment.selector);
        cov.multicall{value: 1}(outer);
    }

    /// B-S02: the owner cannot collect accrued protocol fees while the market is paused (lock modifier).
    function test_S02_collectFeeBlockedWhenPaused() public {
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(0, 500));
        _mint(alice, id, p, 1e18);
        vm.warp(block.timestamp + 30 days);
        agg.set(2000e8, block.timestamp);
        cov.updateState(id, p, "", 0);
        assertGt(cov.getMarketState(id).protocolFeeGrowth, 0);
        cov.setMarketPause(id, true); // gov is the default pause address
        vm.expectRevert(Errors.E_MarketPaused.selector);
        cov.collectProtocolFee(id, gov, 1);
    }

    /// B-S03: previews use the Pyth preview path (15 min staleness bound) while the live action uses
    /// maxStaleness: previewMint returns a quote for an action that reverts.
    function test_S03_previewQuotesWhatLiveRejects() public {
        PythOracle tight = new PythOracle(address(pyth), address(weth), address(usd), FEED, 1 minutes, 100);
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(tight));
        cov.setEnabledCurator(address(c2), true);
        _pushPyth(2000e8, block.timestamp);
        MarketParams memory q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        MarketId qid = cov.createMarket(q, "");
        vm.warp(block.timestamp + 5 minutes);
        MintParams memory mp = MintParams({marketId: qid, marketParams: q, baseAmountIn: 1e18, to: alice, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0});
        (uint256 a, uint256 z,,,) = cov.previewMint(mp);
        assertGt(a + z, 0);
        vm.prank(alice);
        vm.expectRevert();
        cov.mint(mp);
    }

    /// B-S04: interest accrual for an untouched market is capped at one debtDuration per update
    /// (documented in code). zToken holders of an idle market accrue less than in an active one.
    function test_S04_idleMarketInterestCap() public {
        _mint(alice, id, p, 1e18);
        uint256 snap = vm.snapshot();
        // active: update every day for 60 days
        for (uint256 i; i < 60; i++) {
            vm.warp(block.timestamp + 1 days);
            agg.set(2000e8, block.timestamp);
            cov.updateState(id, p, "", 0);
        }
        uint256 active = lex.getLexState(id).lastDebtNotionalPrice;
        vm.revertTo(snap);
        // idle: one update after 60 days (= 2 x DURATION)
        vm.warp(block.timestamp + 60 days);
        agg.set(2000e8, block.timestamp);
        cov.updateState(id, p, "", 0);
        uint256 idle = lex.getLexState(id).lastDebtNotionalPrice;
        emit log_named_uint("notional active", active);
        emit log_named_uint("notional idle", idle);
        assertLt(idle, active);
    }

    /// B-S05: Covenant has no receive(); ETH force-sent (selfdestruct / coinbase) is stuck forever,
    /// multicall keeps working because it compares against balance - msg.value.
    function test_S05_strayEthStuck() public {
        vm.deal(address(cov), 1 ether);
        bytes[] memory calls = new bytes[](1);
        calls[0] = abi.encodeCall(Covenant.mint, (_mp(1e17, 0)));
        vm.prank(alice);
        cov.multicall(calls);
        assertEq(address(cov).balance, 1 ether);
    }

    /// B-S06: CrossAdapter._updatePriceFeeds never checks that (_base,_quote) is its own pair and
    /// forwards to both legs; any caller can push updates for unrelated addresses (harmless routing gap).
    function test_S06_crossAdapterUpdateIgnoresPair() public {
        PythB pyth2 = new PythB();
        TokB mid = new TokB("Mid", "MID", 18);
        PythOracle o1 = new PythOracle(address(pyth), address(weth), address(mid), FEED, 15 minutes, 100);
        PythOracle o2 = new PythOracle(address(pyth2), address(mid), address(usd), FEED, 15 minutes, 100);
        CrossAdapter x = new CrossAdapter(address(weth), address(mid), address(usd), address(o1), address(o2));
        bytes[] memory legs = new bytes[](2);
        legs[0] = _pythData(2000e8, block.timestamp);
        legs[1] = _pythData(1e8, block.timestamp);
        vm.prank(eve);
        x.updatePriceFeeds{value: 2}(address(0xdead), address(0xbeef), abi.encode(legs));
        assertEq(x.getQuote(1e18, address(weth), address(usd)), 2000e18);
    }

    /// B-S07: ChainlinkOracle accepts any positive answer (no min/max-answer or sequencer check).
    function test_S07_chainlinkNoBounds() public {
        agg.set(1, block.timestamp); // 1e-8 USD per WETH
        assertEq(clOracle.getQuote(1e18, address(weth), address(usd)), 1e10);
    }

    /// B-S08: market creation is permissionless and reads LEX/Covenant defaults at creation time:
    /// anyone can create a pair before governance sets the default fee, fixing fee 0 until gov acts.
    function test_S08_createBeforeDefaults() public {
        TokB other = new TokB("Other", "OTH", 18);
        AggB agg2 = new AggB();
        agg2.set(1e8, block.timestamp);
        ChainlinkOracle o = new ChainlinkOracle(address(other), address(usd), address(agg2), 1 hours);
        curator.govSetConfig(address(other), address(usd), address(o));
        MarketParams memory q = MarketParams({baseToken: address(other), quoteToken: address(usd), curator: address(curator), lex: address(lex)});
        vm.prank(eve);
        MarketId qid = cov.createMarket(q, "");
        cov.setDefaultFee(UtilsLib.encodeFee(1000, 100));
        assertEq(lex.getProtocolFee(qid), 0);
    }

    /// B-S09: LexConfig.adaptive is written once (false) and never read.
    function test_S09_adaptiveUnused() public view {
        assertEq(lex.getLexConfig(id).adaptive, false);
    }

    /// B-S10: setMarketProtocolFee / updateState revert while the oracle is stale (fee change blocked).
    function test_S10_feeChangeNeedsFreshOracle() public {
        vm.warp(block.timestamp + 2 hours);
        vm.expectRevert();
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(0, 100));
    }

    /// B-S11: LEX quote* functions are callable by anyone with an arbitrary baseTokenSupply (view only).
    function test_S11_quoteArbitrarySupply() public view {
        (uint256 a, uint256 z,,,) = lex.quoteMint(_mp(1e18, 0), eve, 123);
        assertGt(a + z, 0);
    }
}
