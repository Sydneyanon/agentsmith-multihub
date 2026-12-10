// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseC.sol";

/// C-D03 / U-03 probe: a zToken holder pushes the stored DEX price up (sell aTokens for zTokens) right before
/// an idle day, so the elapsed day accrues interest at the higher-LTV rate; then sells back. Does the extra
/// interest exceed the round-trip cost? Mocked: Chainlink feed, ERC20s. Protocol contracts real.
contract RateC is BaseC {
    function setUp() public { _deploy(30, 8000, 1.2e18, 30 days, 18, 6, 3000e8); }

    function _seed() internal {
        // probe convenience: governance lifts the caps (documented action) so sizes do not need hours of seeding
        vm.prank(gov); lex.setMarketNoCapLimit(mid, 200);
        _tick(12);
        _mint(alice, 100e18);
        _tick(1 hours); _update();
        _mint(eve, 10e18);
        _tick(1 hours); _update();
    }

    function _eveValueInBase() internal returns (uint256 v) {
        // value eve's whole position by redeeming it (snapshot / revert)
        uint256 s = vm.snapshot();
        uint256 b0 = base.balanceOf(eve);
        uint256 a = aTok.balanceOf(eve); uint256 z = zTok.balanceOf(eve);
        _redeem(eve, a, z);
        v = base.balanceOf(eve) - b0;
        vm.revertTo(s);
    }

    function test_CD03_ratePush_control() public {
        _seed();
        uint256 v0 = _eveValueInBase();
        _tick(1 days); _update();
        uint256 v1 = _eveValueInBase();
        emit log_named_uint("control: eve value before", v0);
        emit log_named_uint("control: eve value after 1 idle day", v1);
        emit log_named_uint("control notional", lex.getLexState(mid).lastDebtNotionalPrice);
    }

    function test_CD03_ratePush_attack() public {
        _seed();
        uint256 v0 = _eveValueInBase();
        // eve sells all her aTokens for zTokens (raises LTV / stored price)
        _swap(eve, AssetType.LEVERAGE, AssetType.DEBT, aTok.balanceOf(eve), true);
        emit log_named_uint("stored sqrtPrice after push", lex.getLexState(mid).lastSqrtPriceX96);
        _tick(1 days); _update();
        emit log_named_uint("attack notional", lex.getLexState(mid).lastDebtNotionalPrice);
        uint256 v1 = _eveValueInBase();
        emit log_named_uint("attack: eve value before", v0);
        emit log_named_uint("attack: eve value after 1 idle day", v1);
        assertLt(v1, v0, "pushing the stored price does not pay");
    }
}
