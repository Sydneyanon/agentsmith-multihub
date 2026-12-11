// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./TriageBase.sol";

contract T_APR is TriageBase {
    function _setupIncome() internal {
        vA.setIncome(1_000_000e18, 1e10, 0.2e18);
        _fundPLP(address(usdt), 1_000_000e18, 1e15);
    }

    // rda2bff-s02, r398c65-s01, r398c65-s02, raff726-s06
    function test_estimateAPRDisagreesWithCalculateAPR() public {
        _setupIncome();
        _issue(alice, 10_000e18, 10_000e18, false);
        _issue(bob, 10_000e18, 10_000e18, false);
        (uint256 cs, ) = prime.calculateAPR(address(vA), alice);
        // ask for an estimate with exactly alice's current inputs
        (uint256 es, ) = prime.estimateAPR(address(vA), alice, 0, 10_000e18, 10_000e18);
        emit log_named_uint("calculateAPR supply bps", cs);
        emit log_named_uint("estimateAPR  supply bps", es);
        // capital scaled by 10**(18 - vToken.decimals()) = 1e10 for stored scores only
        // userScore in estimate is ~1e5 smaller than the stored score
        assertGt(cs, 100);
        assertLt(es * 1000, cs, "estimate is off by orders of magnitude");
        // within the market both holders share equally (uniform scaling): no payout effect
        assertEq(_score(address(vA), alice), _score(address(vA), bob));
    }

    // raff726-s08
    function test_calculateAPRUsesStoredScore() public {
        _setupIncome();
        _issue(alice, 10_000e18, 10_000e18, false);
        _issue(bob, 10_000e18, 10_000e18, false);
        (uint256 a1, ) = prime.calculateAPR(address(vA), alice);
        vA.setBalance(alice, 20_000e18); // balance change before the hook refreshes the score
        (uint256 a2, ) = prime.calculateAPR(address(vA), alice);
        // displayed APR follows the stored score, which is what accrual actually pays until refresh
        assertLt(a2, a1);
        prime.accrueInterestAndUpdateScore(alice, address(vA));
        (uint256 a3, ) = prime.calculateAPR(address(vA), alice);
        assertGt(a3, a2);
    }

    // rda2bff-d02
    function test_calculateAPRDoesNotUpdateOracle() public {
        _setupIncome();
        _issue(alice, 10_000e18, 10_000e18, false);
        uint256 u = oracle.updates();
        prime.calculateAPR(address(vA), alice);
        assertEq(oracle.updates(), u);
    }
}
