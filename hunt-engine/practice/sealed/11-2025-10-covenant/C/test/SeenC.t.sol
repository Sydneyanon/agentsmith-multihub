// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseC.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {UtilsLib} from "src/libraries/Utils.sol";

contract TokBigDecC is ERC20 {
    constructor() ERC20("BIG", "BIG") {}
    function decimals() public pure override returns (uint8) { return 80; }
}

/// Reviewer C seen-item probes (state over time). Mocked: Chainlink feed, ERC20s. Protocol contracts real.
contract SeenC is BaseC {
    function setUp() public { _deploy(30, 8000, 1.2e18, 30 days, 18, 6, 3000e8); }

    /// C-S04: a routine pause freezes users, but on unpause the TVL fee is charged on the whole paused time
    /// (elapsed time is not capped for fees) while zToken interest is capped at one debtDuration.
    function test_CS04_tvlFeeChargedForPausedPeriod() public {
        _tick(12);
        _mint(alice, 1e18);
        for (uint256 i; i < 8; i++) { _tick(30 minutes); _update(); }
        _mint(alice, 1e18);
        _tick(1 hours); _update();
        vm.prank(gov); cov.setMarketProtocolFee(mid, mp, "", 0, UtilsLib.encodeFee(0, 500)); // 5%/year TVL fee
        uint256 before = _baseSupply();
        uint256 feesBefore = cov.getMarketState(mid).protocolFeeGrowth;
        vm.prank(gov); cov.setMarketPause(mid, true);
        // users cannot exit while paused
        (bool ok, bytes4 sel, ) = _tryRedeem(alice, 1e6, 1e6);
        assertFalse(ok); sel;
        vm.warp(block.timestamp + 365 days); feed.set(feed.answer());
        vm.prank(gov); cov.setMarketPause(mid, false);
        _update();
        uint256 fee = cov.getMarketState(mid).protocolFeeGrowth - feesBefore;
        emit log_named_uint("base before pause", before);
        emit log_named_uint("TVL fee charged for the paused year", fee);
        assertGt(fee, (before * 49) / 1000, "~5% of base taken for the paused year");
    }

    /// C-S05: the redeem cap is a shared per-market budget; another holder acting first (front-run) uses it up
    /// and a pending redeem reverts. Cost to the front-runner: swap fees on its own redeem/re-mint.
    function test_CS05_redeemCapBudgetFrontRun() public {
        _tick(12);
        (uint256 ea, uint256 ez) = _mint(eve, 1e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        _mint(alice, 1e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        (ea, ez) = (aTok.balanceOf(eve), zTok.balanceOf(eve));
        uint256 aa = aTok.balanceOf(alice); uint256 az = zTok.balanceOf(alice);
        // alice alone could redeem 40% of her position (20% of the market)
        uint256 snap = vm.snapshot();
        (bool ok, , ) = _tryRedeem(alice, (aa * 4) / 10, (az * 4) / 10);
        assertTrue(ok, "alone: alice's 20%-of-market redeem passes");
        vm.revertTo(snap);
        // eve front-runs with a 20%-of-market redeem of her own, alice's call now reverts
        uint256 eveBase0 = base.balanceOf(eve);
        _redeem(eve, (ea * 4) / 10, (ez * 4) / 10);
        bytes4 sel;
        (ok, sel, ) = _tryRedeem(alice, (aa * 4) / 10, (az * 4) / 10);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_RedeemCapExceeded.selector);
        // eve re-enters in the same block (mint cap allows it)
        _mint(eve, base.balanceOf(eve) - eveBase0);
        emit log_named_uint("eve aToken change (wei)", ea - aTok.balanceOf(eve));
        emit log_named_uint("eve zToken change (wei)", ez - zTok.balanceOf(eve));
    }

    /// C-S06: default noCapLimit computes 10 ** baseDecimals; a base token reporting > 77 decimals makes
    /// createMarket revert (overflow) instead of falling back. Irregular token, creation-only.
    function test_CS06_hugeDecimalsBreakCreateMarket() public {
        TokBigDecC big = new TokBigDecC();
        MarketParams memory p = MarketParams({baseToken: address(big), quoteToken: address(quote), curator: address(cur), lex: address(lex)});
        vm.expectRevert();
        cov.createMarket(p, "");
    }
}
