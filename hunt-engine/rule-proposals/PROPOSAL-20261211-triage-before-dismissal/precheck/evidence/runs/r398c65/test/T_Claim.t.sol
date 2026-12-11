// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./TriageBase.sol";
import { InvalidLimit } from "../../contracts/Tokens/Prime/Prime.sol";

contract T_Claim is TriageBase {
    // rda2bff-s10, raff726-s10
    function test_claimPrimeWithZeroStake() public {
        vault.setStake(alice, 2_000e18); // vault deposit -> stakedAt set
        uint256 t0 = prime.stakedAt(alice);
        assertGt(t0, 0);
        prime.issue(true, _one(alice)); // governance issues irrevocable (OG) token; stakedAt not cleared
        assertEq(prime.stakedAt(alice), t0);
        vault.setStake(alice, 0); // alice withdraws everything; irrevocable -> only rescored
        assertEq(prime.stakedAt(alice), t0, "stakedAt survives with zero stake");
        vm.warp(block.timestamp + 90 days);
        prime.burn(alice); // governance revokes the OG token
        (bool ex, ) = prime.tokens(alice);
        assertFalse(ex);
        assertEq(vault.stake(alice), 0);
        vm.prank(alice);
        prime.claim(); // succeeds with zero XVS staked during the whole 90 days
        (ex, ) = prime.tokens(alice);
        assertTrue(ex, "revocable Prime token minted without staking");
        // she stakes the minimum only now and keeps the token
        vault.setStake(alice, 1_000e18);
        (ex, ) = prime.tokens(alice);
        assertTrue(ex);
        assertEq(prime.totalRevocable(), 1);
    }

    // r71c70b-s07, r398c65-s03
    function test_claimForOtherPaysOwner() public {
        _issue(alice, 10_000e18, 10_000e18, false);
        _fundPLP(address(usdt), 1_000e18, 1e18);
        vm.roll(block.number + 100);
        vm.prank(stranger);
        uint256 amt = prime.claimInterest(address(vA), alice);
        assertEq(usdt.balanceOf(alice), amt);
        assertEq(usdt.balanceOf(stranger), 0);
        assertApproxEqAbs(amt, 100e18, 1e10);
    }

    // raff726-s07
    function test_revocableLimitDelaysClaimOnly() public {
        prime.setLimit(100, 1);
        _issue(alice, 10_000e18, 0, false);
        vault.setStake(bob, 2_000e18);
        uint256 t0 = prime.stakedAt(bob);
        vm.warp(block.timestamp + 91 days);
        vm.prank(bob);
        vm.expectRevert(InvalidLimit.selector);
        prime.claim();
        assertEq(prime.stakedAt(bob), t0, "revert keeps stakedAt");
        prime.setLimit(100, 2);
        vm.prank(bob);
        prime.claim();
        (bool ex, ) = prime.tokens(bob);
        assertTrue(ex);
    }

    // r71c70b-s03, rda2bff-d04
    function test_lastClaimantPaidAndDustTiny() public {
        _issue(alice, 10_000e18, 7_000e18, false);
        _issue(bob, 3_333e18, 12_345e18, false);
        _issue(carol, 77_777e18, 1_234e18, false);
        _fundPLP(address(usdt), 1_000_000e18, 1e18 - 12345);
        psr.addIncome(address(usdt), 0);
        uint256 streamed;
        for (uint256 i; i < 200; i++) {
            vm.roll(block.number + 1);
            prime.accrueInterest(address(vA));
            if (i % 50 == 0) psr.addIncome(address(usdt), 1e18 + i);
        }
        streamed = plp.tokenAmountAccrued(address(usdt)) + psr.income(address(usdt));
        vm.prank(alice);
        uint256 a = prime.claimInterest(address(vA));
        vm.prank(bob);
        uint256 b = prime.claimInterest(address(vA));
        vm.prank(carol);
        uint256 c = prime.claimInterest(address(vA)); // last claimant paid in full
        // everything that reached Prime minus claims = dust
        uint256 left = usdt.balanceOf(address(prime)) + plp.tokenAmountAccrued(address(usdt)) + psr.income(address(usdt));
        emit log_named_uint("streamed", streamed);
        emit log_named_uint("claimed ", a + b + c);
        emit log_named_uint("dust wei", left);
        assertLe(a + b + c, streamed);
        assertLt(left, 1e12); // < 1e-6 token over 200 accruals
    }
}
