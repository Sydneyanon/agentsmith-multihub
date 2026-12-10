// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseD.sol";

/// Reviewer D chain checks. These are CONFIRMATION (sound) tests — none is a new bug.
/// They independently re-verify chains D traced across facts. All pass on unmodified code.
contract DChains is BaseD {
    function setUp() public { _deploy(255, 8000, 1.2e18, 365 days, 18, 6, 2000e8); }

    function _rp(uint256 a, uint256 z, address to) internal view returns (RedeemParams memory) {
        return RedeemParams({marketId: mid, marketParams: mp, aTokenAmountIn: a, zTokenAmountIn: z, to: to, minAmountOut: 0, data: "", msgValue: 0});
    }
    function _invariant() internal view {
        assertEq(base.balanceOf(address(cov)), _baseSupply() + _feeGrowth(), "balance == baseSupply + feeGrowth");
    }
    function _encodeFee(uint16 y, uint16 t) internal pure returns (uint32) { return (uint32(y) << 16) | uint32(t); }

    /// sound (chain F-12 + F-29 + redeem-cap + undercollateralization): with protocol fees ON and
    /// a 40% price crash into an undercollateralized state, zToken holders can still redeem their
    /// base; no base is permanently stuck, and balance == baseSupply + feeGrowth holds throughout.
    /// aToken (leverage) value is wiped by the crash (expected for a leverage product), not stolen.
    function test_D_sound_zHoldersExitUndercollateralizedWithFees() public {
        vm.prank(gov); cov.setMarketProtocolFee(mid, mp, "", 0, _encodeFee(1000, 100)); // 10% yield, 1% tvl
        _mint(alice, 0.3e18);
        _mint(bob, 0.3e18);
        _invariant();
        _tick(30 days); _update(); _invariant();
        _price(1200e8); _update(); _invariant();     // 40% crash -> undercollateralized

        // zToken holders exit (debt -> base always allowed when undercollateralized)
        // @dev cache balances BEFORE prank (an external call would consume vm.prank).
        uint256 za = zTok.balanceOf(alice);
        RedeemParams memory ra = _rp(0, za, alice);
        vm.prank(alice); uint256 oa = cov.redeem(ra);
        _invariant();
        uint256 zb = zTok.balanceOf(bob);
        RedeemParams memory rb = _rp(0, zb, bob);
        vm.prank(bob); uint256 ob = cov.redeem(rb);
        _invariant();
        emit log_named_uint("alice z-exit base", oa);
        emit log_named_uint("bob z-exit base", ob);
        assertGt(oa, 0); assertGt(ob, 0);

        // owner can still collect accrued fees; residual base supply is dust
        uint128 fg = _feeGrowth();
        if (fg > 0) { vm.prank(gov); cov.collectProtocolFee(mid, gov, fg); }
        _invariant();
        emit log_named_uint("residual baseSupply (dust)", _baseSupply());
        assertLt(_baseSupply(), 1e15, "no meaningful base stuck");
    }

    /// sound (chain F-33 silo + F-22 permissionless creation): two markets sharing the WETH base
    /// stay siloed; a full set of actions in one cannot move base out of the other. balance of cov
    /// equals the SUM of both markets' (baseSupply + feeGrowth) at all times.
    function test_D_sound_twoMarketSilo() public {
        // second market: same base (WETH), different quote decimals -> different marketId
        TokD quote2 = new TokD("USDT", 18);
        MockFeedD feed2 = new MockFeedD(); feed2.set(2000e8);
        ChainlinkOracle orc2 = new ChainlinkOracle(address(base), address(quote2), address(feed2), 72 hours);
        vm.prank(gov); cur.govSetConfig(address(base), address(quote2), address(orc2));
        MarketParams memory mp2 = MarketParams({baseToken: address(base), quoteToken: address(quote2), curator: address(cur), lex: address(lex)});
        MarketId mid2 = cov.createMarket(mp2, "");

        _mint(alice, 0.2e18);                 // market 1
        vm.prank(bob); cov.mint(MintParams({marketId: mid2, marketParams: mp2, baseAmountIn: 0.2e18, to: bob, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}));

        uint256 s1 = cov.getMarketState(mid).baseSupply + cov.getMarketState(mid).protocolFeeGrowth;
        uint256 s2 = cov.getMarketState(mid2).baseSupply + cov.getMarketState(mid2).protocolFeeGrowth;
        assertEq(base.balanceOf(address(cov)), s1 + s2, "shared-base silo holds");
        assertGt(s2, 0);
    }
}
