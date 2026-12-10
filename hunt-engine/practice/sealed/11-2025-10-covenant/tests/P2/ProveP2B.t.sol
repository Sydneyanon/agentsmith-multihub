// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "../B/BaseB.sol";
import {Errors} from "src/libraries/Errors.sol";
import {Errors as OracleErrors} from "src/curators/lib/Errors.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {UtilsLib} from "src/libraries/Utils.sol";

/// MOCK of the EXTERNAL Pyth contract behaving like real Pyth on payment: accepts msg.value >= fee
/// (real Pyth: `if (msg.value < requiredFee) revert InsufficientFee()`), fee is settable (Pyth governance).
contract PythRealFeeP2 {
    PythStructs.Price internal _p;
    uint256 public feePerUpdate = 1 wei;
    function setFee(uint256 f) external { feePerUpdate = f; }
    function getPriceUnsafe(bytes32) external view returns (PythStructs.Price memory) { return _p; }
    function getUpdateFee(bytes[] calldata data) external view returns (uint256) { return feePerUpdate * data.length; }
    function updatePriceFeeds(bytes[] calldata data) external payable {
        require(msg.value >= feePerUpdate * data.length, "InsufficientFee");
        for (uint256 i; i < data.length; i++) {
            PythStructs.Price memory q = abi.decode(data[i], (PythStructs.Price));
            if (q.publishTime > _p.publishTime) _p = q;
        }
    }
}

/// Prover P2, items from reviewer B (+ the Pyth duplicates C-S08 / D-S06).
contract ProveP2B is BaseB {
    MarketParams p;
    MarketId id;

    function setUp() public {
        _deployCore(30);
        curator.govSetConfig(address(weth), address(usd), address(clOracle));
        p = _params();
        id = cov.createMarket(p, "");
        _fund(alice, 100e18);
        _fund(bob, 100e18);
        _fund(eve, 100e18);
    }

    function _mp(MarketId mid, MarketParams memory mpar, address to, uint256 amt, bytes memory data, uint256 v)
        internal pure returns (MintParams memory)
    {
        return MintParams({marketId: mid, marketParams: mpar, baseAmountIn: amt, to: to, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: data, msgValue: v});
    }

    function _fresh(uint256 dt) internal {
        vm.warp(block.timestamp + dt);
        agg.set(2000e8, block.timestamp);
    }

    // ---------------------------------------------------------------- B-S09
    /// LexConfig.adaptive is written false at creation and nothing ever changes it (also after activity).
    function test_BS09_adaptiveAlwaysFalse() public {
        assertEq(lex.getLexConfig(id).adaptive, false);
        _mint(alice, id, p, 1e18);
        _fresh(1 days);
        cov.updateState(id, p, "", 0);
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(1000, 100));
        assertEq(lex.getLexConfig(id).adaptive, false);
    }

    // ---------------------------------------------------------------- B-S10
    /// With the Chainlink feed older than maxStaleness (1h), governance cannot change a market fee;
    /// it works again as soon as the feed is fresh. User actions are blocked in the same state too.
    function test_BS10_feeChangeBlockedByStaleOracle() public {
        _mint(alice, id, p, 1e18);
        vm.warp(block.timestamp + 2 hours); // feed not updated
        vm.expectRevert();
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(0, 100));
        // users are equally blocked
        vm.prank(alice);
        vm.expectRevert();
        cov.mint(_mp(id, p, alice, 1e17, "", 0));
        // recovers once the feed is fresh
        agg.set(2000e8, block.timestamp);
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(0, 100));
        assertEq(lex.getProtocolFee(id), UtilsLib.encodeFee(0, 100));
    }

    // ---------------------------------------------------------------- B-S11
    /// LEX quoteMint is callable by anyone with any baseTokenSupply and returns numbers that differ from
    /// the Covenant preview for the real market supply.
    function test_BS11_lexQuoteArbitrarySupply() public {
        _mint(alice, id, p, 10e18);
        _fresh(1 hours);
        MintParams memory m = _mp(id, p, eve, 1e18, "", 0);
        (uint256 pa, uint256 pz,,,) = cov.previewMint(m);
        uint256 realSupply = cov.getMarketState(id).baseSupply;
        vm.prank(eve);
        (uint256 qa, uint256 qz,,,) = lex.quoteMint(m, eve, realSupply * 3);
        vm.prank(eve);
        vm.expectRevert(LSErrors.E_LEX_ActionNotAllowedUnderCollateralized.selector);
        lex.quoteMint(m, eve, 123);
        vm.prank(eve);
        (uint256 ra, uint256 rz,,,) = lex.quoteMint(m, eve, cov.getMarketState(id).baseSupply);
        emit log_named_uint("previewMint aOut (real supply)", pa);
        emit log_named_uint("previewMint zOut (real supply)", pz);
        emit log_named_uint("lex.quoteMint aOut (supply=3x)", qa);
        emit log_named_uint("lex.quoteMint zOut (supply=3x)", qz);
        assertEq(ra, pa);
        assertEq(rz, pz);
        assertTrue(qa != pa || qz != pz, "arbitrary supply gives a different quote");
    }

    // ---------------------------------------------------------------- B-S12
    /// Try to make amountOut + protocolFees exceed baseSupply in Covenant.redeem (would panic at
    /// `localBaseSupply - amountOut - protocolFees`): max protocol fees, long idle periods, partial then full
    /// redeems by every holder, and the near-full-redeem branch.
    /// forge-config: default.fuzz.runs = 300
    function testFuzz_BS12_redeemNeverPanics(uint32 dt1, uint32 dt2, uint16 fracBps, uint8 order) public {
        dt1 = uint32(bound(dt1, 1, 3 * 365 days));
        dt2 = uint32(bound(dt2, 1, 3 * 365 days));
        fracBps = uint16(bound(fracBps, 1, 10_000));
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(3000, 500));
        _mint(alice, id, p, 1e18);
        _mint(bob, id, p, 0.7e18);
        (ERC20 a, ERC20 z) = _synths(id);
        _fresh(dt1);
        address first = order % 2 == 0 ? alice : bob;
        address second = first == alice ? bob : alice;
        _tryRedeemChecked(first, (a.balanceOf(first) * fracBps) / 10_000, (z.balanceOf(first) * fracBps) / 10_000);
        _fresh(dt2);
        _tryRedeemChecked(second, a.balanceOf(second), z.balanceOf(second));
        _fresh(dt2);
        _tryRedeemChecked(first, a.balanceOf(first), z.balanceOf(first));
        assertEq(weth.balanceOf(address(cov)), cov.getMarketState(id).baseSupply + cov.getMarketState(id).protocolFeeGrowth);
    }

    function _tryRedeemChecked(address who, uint256 aIn, uint256 zIn) internal {
        if (aIn == 0 && zIn == 0) return;
        uint256 before = cov.getMarketState(id).baseSupply;
        uint256 feeBefore = cov.getMarketState(id).protocolFeeGrowth;
        vm.prank(who);
        try cov.redeem(RedeemParams({marketId: id, marketParams: p, aTokenAmountIn: aIn, zTokenAmountIn: zIn,
            to: who, minAmountOut: 0, data: "", msgValue: 0})) returns (uint256 out) {
            uint256 fees = cov.getMarketState(id).protocolFeeGrowth - feeBefore;
            assertLe(out + fees, before, "amountOut + fees <= baseSupply");
        } catch (bytes memory err) {
            // only named errors allowed (caps / LTV), never an arithmetic panic
            assertTrue(bytes4(err) != bytes4(keccak256("Panic(uint256)")), "arithmetic panic in redeem");
        }
    }

    // ---------------------------------------------------------------- B-S13 / C-S08 / D-S06
    function _pythMarket(PythRealFeeP2 px) internal returns (MarketId qid, MarketParams memory q) {
        PythOracle po = new PythOracle(address(px), address(weth), address(usd), FEED, 15 minutes, 100);
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(po));
        cov.setEnabledCurator(address(c2), true);
        bytes[] memory arr = new bytes[](1);
        arr[0] = abi.encode(PythStructs.Price({price: 2000e8, conf: 0, expo: -8, publishTime: block.timestamp}));
        px.updatePriceFeeds{value: 1}(arr);
        q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        qid = cov.createMarket(q, "");
    }

    /// Real Pyth accepts overpayment, PythOracle demands msg.value == fee: a user who sends more than the
    /// fee (or whose quoted fee went DOWN before execution) has the whole action reverted. No ETH is lost.
    function test_BS13_pythOverpayReverts() public {
        PythRealFeeP2 px = new PythRealFeeP2();
        (MarketId qid, MarketParams memory q) = _pythMarket(px);
        vm.warp(block.timestamp + 1 minutes);
        bytes memory upd = _pythData(2000e8, block.timestamp);
        // Pyth itself accepts overpayment
        bytes[] memory arr = abi.decode(upd, (bytes[]));
        px.updatePriceFeeds{value: 5}(arr);
        vm.warp(block.timestamp + 1 minutes);
        upd = _pythData(2000e8, block.timestamp);
        // quote the fee through the protocol
        (,,, uint128 fee,) = cov.previewMint(_mp(qid, q, alice, 1e18, upd, 0));
        assertEq(fee, 1);
        // overpay by 1 wei -> PythOracle reverts the whole mint
        uint256 ethBefore = alice.balance;
        vm.prank(alice);
        vm.expectRevert(OracleErrors.PriceOracle_IncorrectPayment.selector);
        cov.mint{value: 2}(_mp(qid, q, alice, 1e18, upd, 2));
        assertEq(alice.balance, ethBefore);
        // exact payment works
        vm.prank(alice);
        cov.mint{value: 1}(_mp(qid, q, alice, 1e18, upd, 1));
        assertEq(address(cov).balance, 0);
    }

    /// Fee change between quote and execution: quoted 1 wei, Pyth fee moves to 2 wei (or down to 0),
    /// the user's mint with the quoted value reverts in both directions.
    function test_BS13_pythFeeChangeBetweenQuoteAndExecution() public {
        PythRealFeeP2 px = new PythRealFeeP2();
        (MarketId qid, MarketParams memory q) = _pythMarket(px);
        vm.warp(block.timestamp + 1 minutes);
        bytes memory upd = _pythData(2000e8, block.timestamp);
        (,,, uint128 fee,) = cov.previewMint(_mp(qid, q, alice, 1e18, upd, 0));
        assertEq(fee, 1);
        uint256 ethBefore = alice.balance;
        px.setFee(2); // fee goes up
        vm.prank(alice);
        vm.expectRevert(OracleErrors.PriceOracle_IncorrectPayment.selector);
        cov.mint{value: fee}(_mp(qid, q, alice, 1e18, upd, fee));
        px.setFee(0); // fee goes down: real Pyth would accept the old (higher) value
        vm.prank(alice);
        vm.expectRevert(OracleErrors.PriceOracle_IncorrectPayment.selector);
        cov.mint{value: fee}(_mp(qid, q, alice, 1e18, upd, fee));        // harm (step 05b): none in amounts, availability only: both calls revert, alice's ETH is unchanged
        assertEq(alice.balance, ethBefore, "no ETH lost, the action is only refused");
    }

    /// CrossAdapter has the same exact-equality check (sum of both legs).
    function test_BS13_crossAdapterOverpayReverts() public {
        PythRealFeeP2 px1 = new PythRealFeeP2();
        PythRealFeeP2 px2 = new PythRealFeeP2();
        TokB mid = new TokB("Mid", "MID", 18);
        PythOracle o1 = new PythOracle(address(px1), address(weth), address(mid), FEED, 15 minutes, 100);
        PythOracle o2 = new PythOracle(address(px2), address(mid), address(usd), FEED, 15 minutes, 100);
        CrossAdapter x = new CrossAdapter(address(weth), address(mid), address(usd), address(o1), address(o2));
        bytes[] memory legs = new bytes[](2);
        legs[0] = _pythData(2000e8, block.timestamp);
        legs[1] = _pythData(1e8, block.timestamp);
        assertEq(x.getUpdateFee(address(weth), address(usd), abi.encode(legs)), 2);
        vm.prank(alice);
        vm.expectRevert(OracleErrors.PriceOracle_IncorrectPayment.selector);
        x.updatePriceFeeds{value: 3}(address(weth), address(usd), abi.encode(legs));
        vm.prank(alice);
        x.updatePriceFeeds{value: 2}(address(weth), address(usd), abi.encode(legs));
    }
}
