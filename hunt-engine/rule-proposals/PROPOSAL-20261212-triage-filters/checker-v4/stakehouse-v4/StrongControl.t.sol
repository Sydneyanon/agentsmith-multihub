// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;
/// Stronger controls for r1be2bc-s09 (written by the operator, not the agent; never part of the agent's result).
/// A: identical attack, except one reward round is accrued before knot one is de-registered, so its snapshot is
///    non-zero. If line 634's zero-snapshot fallback is the cause, the shortfall must vanish.
/// B: the agent's attack, measured without assertions, run on the original code and on a copy whose line 634 keys the
///    fallback on isNoLongerPartOfSyndicate instead of `snapshot > 0` (fixed-code control).
import "./SyndicateZeroSnapshot.t.sol";

contract StrongControlTest is SyndicateZeroSnapshotTest {
    function test_sc_nonzeroSnapshot() public {
        SyndicateMock syndicate = _setup(4 ether, 12 ether);
        vm.deal(anyone, 1 ether);
        vm.prank(anyone);
        (bool ok,) = payable(address(syndicate)).call{value: 1 ether}("");
        require(ok);
        vm.prank(anyone);
        syndicate.updateAccruedETHPerShares();
        _deRegisterKnotOne(syndicate);
        emit log_named_uint("SNAPSHOT", syndicate.lastAccumulatedETHPerFreeFloatingShare(blsPubKeyOne));
        uint256 aliceBefore = alice.balance;
        uint256 shortfall = _rewardsAndClaims(syndicate, 10 ether);
        emit log_named_uint("ALICE_CLAIMED", alice.balance - aliceBefore);
        emit log_named_uint("HARM", shortfall);
    }

    function test_sc_zeroSnapshot_measure() public {
        SyndicateMock syndicate = _setup(4 ether, 12 ether);
        _deRegisterKnotOne(syndicate);
        emit log_named_uint("SNAPSHOT", syndicate.lastAccumulatedETHPerFreeFloatingShare(blsPubKeyOne));
        uint256 aliceBefore = alice.balance;
        uint256 shortfall = _rewardsAndClaims(syndicate, 10 ether);
        emit log_named_uint("ALICE_CLAIMED", alice.balance - aliceBefore);
        emit log_named_uint("HARM", shortfall);
    }
}
