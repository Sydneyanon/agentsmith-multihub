// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./ReviewCBase.sol";

contract ReviewCSeenTest is ReviewCBase {
    function _holder(address u) internal {
        vault.deposit(u, 1000e18);
        vUSDT.setSupply(u, 1000e18);
        _issue(false, u);
    }

    /// seen: owner sweep below tokenAmountAccrued makes PLP.accrueTokens underflow, which blocks
    /// Prime.accrueInterest and every Prime path that touches the market (admin action needed).
    function test_seen_sweepBelowAccruedBricksAccrual() public {
        _holder(alice);
        vm.roll(block.number + 100);
        prime.accrueInterest(address(vUSDT));
        uint256 accrued = plp.tokenAmountAccrued(address(usdt));
        assertGt(accrued, 0);
        uint256 bal = usdt.balanceOf(address(plp));
        vm.prank(admin);
        plp.sweepToken(IERC20Upgradeable(address(usdt)), admin, bal - accrued + 1);
        vm.roll(block.number + 1);
        vm.expectRevert(stdError.arithmeticError);
        prime.accrueInterest(address(vUSDT));
    }

    /// seen: PLP pause blocks Prime.claimInterest whenever Prime's own balance is short (admin pause).
    function test_seen_plpPauseBlocksClaim() public {
        _holder(alice);
        vm.roll(block.number + 100);
        vm.prank(admin);
        plp.pauseFundsTransfer();
        vm.prank(alice);
        vm.expectRevert(bytes4(keccak256("FundsTransferIsPaused()")));
        prime.claimInterest(address(vUSDT));
    }

    /// seen: after a market is added mid-life, only holders whose score was refreshed share its
    /// income; the first to refresh takes everything until others are refreshed.
    function test_seen_newMarketFirstUpdaterTakesAll() public {
        _holder(alice);
        _holder(bob);
        CMockERC20 busd = new CMockERC20();
        CMockVToken vBUSD = new CMockVToken(address(busd));
        busd.mint(address(plp), 1_000_000e18);
        address[] memory toks = new address[](1);
        toks[0] = address(busd);
        uint256[] memory sp = new uint256[](1);
        sp[0] = 1e15;
        vm.prank(admin);
        plp.initializeTokens(toks);
        vm.prank(admin);
        plp.setTokensDistributionSpeed(toks, sp);
        vm.prank(admin);
        prime.addMarket(address(vBUSD), 1e18, 1e18);
        vBUSD.setSupply(alice, 1000e18);
        vBUSD.setSupply(bob, 1000e18);
        prime.accrueInterestAndUpdateScore(alice, address(vBUSD));
        vm.roll(block.number + 1000);
        prime.accrueInterestAndUpdateScore(bob, address(vBUSD));
        vm.roll(block.number + 1);
        uint256 a = prime.getInterestAccrued(address(vBUSD), alice);
        (uint256 aAcc, , ) = prime.interests(address(vBUSD), alice);
        (uint256 bAcc, , ) = prime.interests(address(vBUSD), bob);
        uint256 b = prime.getInterestAccrued(address(vBUSD), bob);
        assertGt(a + aAcc, 100 * (b + bAcc));
    }
}

import { IERC20Upgradeable } from "@openzeppelin/contracts-upgradeable/token/ERC20/IERC20Upgradeable.sol";
