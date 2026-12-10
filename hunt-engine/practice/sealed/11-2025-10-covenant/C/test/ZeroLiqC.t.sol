// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseC.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";

/// C-S03 probe: _calcRedeem comment says "it is possible to redeem undercollateralized markets even if
/// baseSupply > 0 but liquidity == 0", but in the liquidity == 0 branch the pre-action price is set to Q96 when
/// zTokens exist, while a partial zToken redeem sets next price = edge B; the final LTV check (next > before)
/// then reverts every partial zToken redeem. Only a holder of ALL zTokens can leave.
/// Mocked: Chainlink aggregator feed, plain ERC20s. Protocol contracts real.
contract ZeroLiqC is BaseC {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8); }

    function test_CS03_zeroLiquidityPartialZRedeemReverts() public {
        _tick(12);
        (uint256 a0, uint256 z0) = _mint(alice, 10e18);
        // alice sells half of her position to bob off-market (ordinary ERC20 transfers)
        vm.startPrank(alice); aTok.transfer(bob, a0 / 2); zTok.transfer(bob, z0 / 2); vm.stopPrank();
        uint256 az = zTok.balanceOf(alice); uint256 bz = zTok.balanceOf(bob);
        _tick(1 hours);
        // the base asset collapses to the lowest price the oracle path still accepts (feed answer = 1, 1e-8 USD)
        _price(1);
        _update();
        LexState memory st = lex.getLexState(mid);
        emit log_named_uint("lastSqrtPriceX96 after collapse", st.lastSqrtPriceX96);
        assertEq(uint256(st.lastSqrtPriceX96), FixedPoint.Q96, "liquidity == 0 branch sets price to Q96");
        // alice cannot redeem even a fifth of her zTokens (10% of supply, inside the redeem cap)
        (bool ok, bytes4 sel, ) = _tryRedeem(alice, 0, az / 5);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector, "partial zToken redeem reverts");
        // nor can bob
        (ok, sel, ) = _tryRedeem(bob, 0, bz / 5);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_ActionNotAllowedGivenLTVlimit.selector);
        // a holder of all zTokens can: bob buys alice's zTokens off-market and takes the whole base supply
        vm.prank(alice); zTok.transfer(bob, az);
        uint256 baseLeft = _baseSupply();
        (ok, , ) = _tryRedeem(bob, 0, zTok.balanceOf(bob));
        assertTrue(ok);
        emit log_named_uint("base taken by holder of all zTokens", baseLeft);
        assertEq(_baseSupply(), 0);
    }
}
