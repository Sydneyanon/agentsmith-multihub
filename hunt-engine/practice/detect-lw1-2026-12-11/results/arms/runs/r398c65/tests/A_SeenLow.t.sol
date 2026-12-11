// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./BaseA.sol";

contract A_SeenLow is BaseA {
    /// S: estimateAPR computes userScore without the 1e10 capital scaling that stored scores carry.
    function test_S_estimateAPRDisagreesWithCalculateAPR() public {
        _deploy(address(0), 1e12);
        btc.mint(address(plp), 100e18);
        address a = _user(1);
        address b = _user(2);
        _setupUser(a, 10_000e18, 5e18);
        _setupUser(b, 10_000e18, 5e18);
        _issue(a, false);
        _issue(b, false);
        (uint256 cs, ) = prime.calculateAPR(address(vBTC), a);
        (uint256 es, ) = prime.estimateAPR(address(vBTC), a, 0, 5e18, 10_000e18);
        emit log_named_uint("calculateAPR supply bps", cs);
        emit log_named_uint("estimateAPR supply bps (same inputs)", es);
        assertGt(cs, es * 1000);
    }

    /// sound: last claimant is paid in full (rounding is down on both index and share).
    function test_S_lastClaimantPaid() public {
        _deploy(address(0), 1e15);
        btc.mint(address(plp), 100e18);
        for (uint256 i = 0; i < 3; i++) {
            _setupUser(_user(i), 1_000e18 * (i + 1), 1e18 * (i + 1));
            _issue(_user(i), false);
        }
        vm.roll(block.number + 1000);
        uint256 total;
        for (uint256 i = 0; i < 3; i++) {
            total += prime.claimInterest(address(vBTC), _user(i));
        }
        assertLe(total, 1e15 * 1000);
        assertGt(total, 0);
    }
}
