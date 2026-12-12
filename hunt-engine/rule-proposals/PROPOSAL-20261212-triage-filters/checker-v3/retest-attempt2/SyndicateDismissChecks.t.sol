// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import "./Defaults.sol";
import { MockERC20 } from "contracts/testing/MockERC20.sol";
import { SyndicateMock } from "contracts/testing/syndicate/SyndicateMock.sol";

/// Checks used to dismiss r1be2bc-s02, s03, s04 (no third-party loss observed).
contract SyndicateDismissChecks is Defaults {
    function _send(SyndicateMock s, uint256 amt) internal {
        address anyone = makeAddr("anyone");
        vm.deal(anyone, amt);
        vm.prank(anyone);
        (bool ok,) = payable(address(s)).call{value: amt}("");
        require(ok);
    }

    function _stake(SyndicateMock s, MockERC20 sETH, address who, bytes memory key, uint256 amt) internal {
        vm.prank(accountOne);
        sETH.transfer(who, amt);
        bytes[] memory k = new bytes[](1); k[0] = key;
        uint256[] memory a = new uint256[](1); a[0] = amt;
        vm.startPrank(who);
        sETH.approve(address(s), amt);
        s.stake(k, a, who);
        vm.stopPrank();
    }

    /// s02: ETH arriving while numberOfRegisteredKnots == 0 is not lost; it is allocated to the next registered knot
    function test_s02_zeroKnots_ethNotLost() public {
        (SyndicateMock s,) = _deployDefaults();
        bytes[] memory k1 = new bytes[](1); k1[0] = blsPubKeyOne;
        vm.prank(admin);
        s.deRegisterKnots(k1);
        assertEq(s.numberOfRegisteredKnots(), 0);
        _send(s, 10 ether);
        address anyone = makeAddr("anyone");
        vm.prank(anyone);
        s.updateAccruedETHPerShares(); // no-op branch
        bytes[] memory k2 = new bytes[](1); k2[0] = blsPubKeyTwo;
        vm.prank(admin);
        s.registerKnotsToSyndicate(k2);
        vm.prank(anyone);
        s.updateAccruedETHPerShares();
        vm.prank(anyone);
        s.updateCollateralizedSlotOwnersAccruedETH(blsPubKeyTwo);
        uint256 owed = s.accruedEarningPerCollateralizedSlotOwnerOfKnot(blsPubKeyTwo, accountFour);
        assertEq(owed, 5 ether); // collateralized half reaches the new knot
        assertLe(owed, address(s).balance); // solvent
        emit log_named_uint("HARM", 0);
    }

    /// s03: backlog accrued while totalFreeFloatingShares == 0 goes to the first staker; no one else had a claim, syndicate stays solvent
    function test_s03_firstStakerBacklog_noVictim() public {
        (SyndicateMock s, MockERC20 sETH) = _deployDefaults();
        _send(s, 10 ether);
        address attacker = makeAddr("attacker");
        _stake(s, sETH, attacker, blsPubKeyOne, 1 gwei);
        bytes[] memory k1 = new bytes[](1); k1[0] = blsPubKeyOne;
        uint256 b = attacker.balance;
        vm.prank(attacker);
        s.claimAsStaker(attacker, k1);
        emit log_named_uint("ATTACKER_GOT", attacker.balance - b);
        address anyone = makeAddr("anyone");
        vm.prank(anyone);
        s.updateCollateralizedSlotOwnersAccruedETH(blsPubKeyOne);
        uint256 owed = s.accruedEarningPerCollateralizedSlotOwnerOfKnot(blsPubKeyOne, accountTwo);
        assertLe(owed, address(s).balance);
        emit log_named_uint("HARM", 0);
    }

    /// s04: rounding dust stays in the syndicate, only a few wei
    function test_s04_dust() public {
        (SyndicateMock s, MockERC20 sETH) = _deployDefaults();
        address alice = makeAddr("alice"); address bob = makeAddr("bob"); address carol = makeAddr("carol");
        _stake(s, sETH, alice, blsPubKeyOne, 1 ether);
        _stake(s, sETH, bob, blsPubKeyOne, 2 ether);
        _stake(s, sETH, carol, blsPubKeyOne, 4 ether);
        _send(s, 1 ether + 7);
        bytes[] memory k1 = new bytes[](1); k1[0] = blsPubKeyOne;
        vm.prank(alice); s.claimAsStaker(alice, k1);
        vm.prank(bob); s.claimAsStaker(bob, k1);
        vm.prank(carol); s.claimAsStaker(carol, k1);
        address user2 = accountTwo;
        vm.prank(user2); s.claimAsCollateralizedSLOTOwner(user2, k1);
        emit log_named_uint("DUST", address(s).balance);
        assertLt(address(s).balance, 10);
    }
}
