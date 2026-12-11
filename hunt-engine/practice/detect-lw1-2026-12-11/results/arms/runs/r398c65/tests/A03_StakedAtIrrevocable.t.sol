// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./BaseA.sol";

/// A-03: issue(true, ...) never clears stakedAt (issue(false) and claim() do), and xvsUpdated() never touches
/// stakedAt while the user holds a token. After a routine burn of the irrevocable token the user claims a
/// revocable token at once, without holding XVS for STAKING_PERIOD.
contract A03_StakedAtIrrevocable is BaseA {
    function test_A03_claimWithoutStakingAfterIrrevocableBurn() public {
        _deploy(address(0), 0);
        address u = _user(7);

        // day 0: user stakes 1000 XVS, vault hook records stakedAt
        vm.warp(1_000_000);
        _setupUser(u, 1_000e18, 0);
        prime.xvsUpdated(u);
        uint256 t0 = prime.stakedAt(u);
        assertEq(t0, 1_000_000);

        // governance grants an irrevocable token; stakedAt survives
        _issue(u, true);
        assertEq(prime.stakedAt(u), t0);

        // user withdraws all XVS; irrevocable branch keeps the token and stakedAt
        vault.set(u, 0, 0);
        prime.xvsUpdated(u);
        assertEq(prime.stakedAt(u), t0);

        // 90+ days later governance burns the irrevocable token
        vm.warp(t0 + 91 days);
        vm.prank(admin);
        prime.burn(u);

        // user re-stakes 1000 XVS right now (no hook call needed for the claim) and claims at once
        vault.set(u, 1_000e18, 0);
        vm.prank(u);
        prime.claim();
        (bool exists, bool irrevocable) = prime.tokens(u);
        assertTrue(exists);
        assertFalse(irrevocable);
        // the vault hook on the new deposit keeps the token (eligible holder)
        prime.xvsUpdated(u);
        (exists, ) = prime.tokens(u);
        assertTrue(exists);
    }

    /// even with zero XVS the claim succeeds and takes a revocable slot
    function test_A03_claimWithZeroXvs() public {
        _deploy(address(0), 0);
        address u = _user(8);
        vm.warp(1_000_000);
        _setupUser(u, 1_000e18, 0);
        prime.xvsUpdated(u);
        _issue(u, true);
        vault.set(u, 0, 0);
        prime.xvsUpdated(u);
        vm.warp(block.timestamp + 91 days);
        vm.prank(admin);
        prime.burn(u);
        vm.prank(u);
        prime.claim();
        (bool exists, ) = prime.tokens(u);
        assertTrue(exists);
        assertEq(prime.totalRevocable(), 1);
    }
}
