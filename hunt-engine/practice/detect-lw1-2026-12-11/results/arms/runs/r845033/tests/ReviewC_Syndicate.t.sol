// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { console } from "forge-std/console.sol";
import { MockERC20 } from "../../contracts/testing/MockERC20.sol";
import { SyndicateMock } from "../../contracts/testing/syndicate/SyndicateMock.sol";
import { MockAccountManager } from "../../contracts/testing/stakehouse/MockAccountManager.sol";
import { MockTransactionRouter } from "../../contracts/testing/stakehouse/MockTransactionRouter.sol";
import { MockSlotRegistry } from "../../contracts/testing/stakehouse/MockSlotRegistry.sol";
import { MockStakeHouseUniverse } from "../../contracts/testing/stakehouse/MockStakeHouseUniverse.sol";
import { SyndicateFactoryMock } from "../../contracts/testing/syndicate/SyndicateFactoryMock.sol";
import { IStakeHouseUniverse } from "@blockswaplab/stakehouse-contract-interfaces/contracts/interfaces/IStakeHouseUniverse.sol";
import { TestUtils } from "../utils/TestUtils.sol";

contract ReviewC_Syndicate is TestUtils {
    MockERC20 sETH;
    SyndicateMock syndicate;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        sETH = new MockERC20("sETH", "sETH", accountOne);
        address[] memory priorityStakers = new address[](0);
        SyndicateFactoryMock f = new SyndicateFactoryMock(
            address(new MockAccountManager()),
            address(new MockTransactionRouter()),
            address(new MockStakeHouseUniverse()),
            address(new MockSlotRegistry())
        );
        syndicate = SyndicateMock(payable(f.deployMockSyndicate(admin, 0, priorityStakers, getBytesArrayFromBytes(blsPubKeyOne))));
        MockSlotRegistry(syndicate.slotReg()).setShareTokenForHouse(houseOne, address(sETH));
        MockStakeHouseUniverse(syndicate.uni()).setAssociatedHouseForKnot(blsPubKeyOne, houseOne);
        MockStakeHouseUniverse(syndicate.uni()).setAssociatedHouseForKnot(blsPubKeyTwo, houseOne);
        MockSlotRegistry(syndicate.slotReg()).setCollateralisedOwnerAtIndex(blsPubKeyOne, 0, accountTwo);
        MockSlotRegistry(syndicate.slotReg()).setCollateralisedOwnerAtIndex(blsPubKeyTwo, 0, accountFour);

        vm.startPrank(accountOne);
        sETH.transfer(alice, 100 ether);
        sETH.transfer(bob, 100 ether);
        vm.stopPrank();
        vm.prank(alice); sETH.approve(address(syndicate), type(uint256).max);
        vm.prank(bob); sETH.approve(address(syndicate), type(uint256).max);
    }

    function _stake(address who, bytes memory key, uint256 amt) internal {
        vm.prank(who);
        syndicate.stake(getBytesArrayFromBytes(key), getUint256ArrayFromValues(amt), who);
    }

    function _send(uint256 amt) internal {
        (bool ok,) = address(syndicate).call{value: amt}("");
        assertTrue(ok);
    }

    function _registerTwo() internal {
        vm.prank(admin);
        syndicate.registerKnotsToSyndicate(getBytesArrayFromBytes(blsPubKeyTwo));
    }

    function _makeInactive(bytes memory key) internal {
        vm.mockCall(
            syndicate.uni(),
            abi.encodeWithSelector(IStakeHouseUniverse.stakeHouseKnotInfo.selector, key),
            abi.encode(houseOne, address(0), address(0), uint256(0), uint256(0), false)
        );
    }

    /// C-08: a second stake overwrites sETHUserClaimForKnot, letting the staker claim the same rewards again
    function test_C08_restakeResetsClaimDebt() public {
        _stake(alice, blsPubKeyOne, 5 ether);
        _stake(bob, blsPubKeyOne, 5 ether);
        _send(4 ether); // 2 ETH free floating -> 1 ETH each

        vm.prank(alice);
        syndicate.claimAsStaker(alice, getBytesArrayFromBytes(blsPubKeyOne));
        assertApproxEqAbs(alice.balance, 1 ether, 1e6);

        _stake(alice, blsPubKeyOne, 1 gwei); // tiny top-up wipes her claim debt
        vm.prank(alice);
        syndicate.claimAsStaker(alice, getBytesArrayFromBytes(blsPubKeyOne));
        assertGt(alice.balance, 1.9 ether, "alice claimed her 1 ETH twice");

        // the overpayment comes out of the collateralized SLOT owner's share
        vm.prank(bob);
        syndicate.claimAsStaker(bob, getBytesArrayFromBytes(blsPubKeyOne));
        vm.prank(accountTwo);
        vm.expectRevert(); // TransferFailed: not enough ETH left for the 2 ETH owed
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
    }

    /// C-09: unstake does not rebase sETHUserClaimForKnot, so after a partial unstake the rest is locked
    function test_C09_partialUnstakeLocksRemainder() public {
        _stake(alice, blsPubKeyOne, 6 ether);
        _stake(bob, blsPubKeyOne, 6 ether);
        _send(2 ether); // 1 ETH free floating -> 0.5 each

        vm.prank(alice);
        syndicate.unstake(alice, alice, getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(3 ether));
        assertApproxEqAbs(alice.balance, 0.5 ether, 1e6);

        // more rewards arrive later (alice is owed ~0.1667 ETH of them); she can neither exit nor claim
        _send(1 ether);
        vm.prank(alice);
        vm.expectRevert(); // arithmetic underflow in calculateUnclaimedFreeFloatingETHShare
        syndicate.unstake(alice, alice, getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(3 ether));
        vm.prank(alice);
        vm.expectRevert();
        syndicate.claimAsStaker(alice, getBytesArrayFromBytes(blsPubKeyOne));
        assertEq(syndicate.sETHStakedBalanceForKnot(blsPubKeyOne, alice), 3 ether);
    }

    /// C-10: a knot de-registered while accumulatedETHPerFreeFloatingShare == 0 keeps earning at the live rate
    function test_C10_zeroSnapshotKnotKeepsEarning() public {
        _registerTwo();
        _stake(alice, blsPubKeyOne, 12 ether);
        _stake(bob, blsPubKeyTwo, 12 ether);

        // knot two leaves the beacon chain before any tips arrived; anyone propagates it
        _makeInactive(blsPubKeyTwo);
        vm.prank(address(0xBAD));
        syndicate.updateCollateralizedSlotOwnersAccruedETH(blsPubKeyTwo);
        assertTrue(syndicate.isNoLongerPartOfSyndicate(blsPubKeyTwo));
        assertEq(syndicate.totalFreeFloatingShares(), 12 ether);

        _send(10 ether); // 5 ETH for the 12 active free floating shares (alice only)

        vm.prank(alice);
        syndicate.claimAsStaker(alice, getBytesArrayFromBytes(blsPubKeyOne));
        assertApproxEqAbs(alice.balance, 5 ether, 1e6);

        vm.prank(bob);
        syndicate.claimAsStaker(bob, getBytesArrayFromBytes(blsPubKeyTwo));
        assertApproxEqAbs(bob.balance, 5 ether, 1e6); // bob should get 0

        // collateralized owner of the only active knot is owed 5 ETH, nothing is left
        vm.prank(accountTwo);
        vm.expectRevert();
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
    }

    /// C-12: permissionless de-registration skips updateAccruedETHPerShares, so pending ETH accrued while the knot was active is lost to it
    function test_C12_autoDeregisterDropsPendingRewards() public {
        _registerTwo();
        _stake(alice, blsPubKeyOne, 12 ether);
        _stake(bob, blsPubKeyTwo, 12 ether);
        _send(2 ether);
        syndicate.updateAccruedETHPerShares(); // round 1 processed: 1 ETH free floating -> 0.5 each

        _send(4 ether); // round 2 pending while both knots active: should give 1 ETH each to alice and bob

        _makeInactive(blsPubKeyTwo);
        vm.prank(alice); // front-runs any updateAccruedETHPerShares
        syndicate.updateCollateralizedSlotOwnersAccruedETH(blsPubKeyTwo);

        vm.prank(alice);
        syndicate.claimAsStaker(alice, getBytesArrayFromBytes(blsPubKeyOne));
        vm.prank(bob);
        syndicate.claimAsStaker(bob, getBytesArrayFromBytes(blsPubKeyTwo));
        console.log("alice", alice.balance, "bob", bob.balance);
        assertApproxEqAbs(bob.balance, 0.5 ether, 1e6);   // fair: 1.5 ETH
        assertApproxEqAbs(alice.balance, 2.5 ether, 1e6); // fair: 1.5 ETH

        // collateralized side: knot two's owner also misses round 2, knot one's owner takes it
        vm.prank(accountFour);
        syndicate.claimAsCollateralizedSLOTOwner(accountFour, getBytesArrayFromBytes(blsPubKeyTwo));
        vm.prank(accountTwo);
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
        console.log("coll1", accountTwo.balance, "coll2", accountFour.balance);
        assertApproxEqAbs(accountFour.balance, 0.5 ether, 1e6); // fair: 1.5 ETH
        assertApproxEqAbs(accountTwo.balance, 2.5 ether, 1e6);  // fair: 1.5 ETH
    }
}
