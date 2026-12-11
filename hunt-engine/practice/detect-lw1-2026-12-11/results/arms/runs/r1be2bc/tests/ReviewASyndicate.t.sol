// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { MockERC20 } from "../../contracts/testing/MockERC20.sol";
import { SyndicateMock } from "../../contracts/testing/syndicate/SyndicateMock.sol";
import { MockAccountManager } from "../../contracts/testing/stakehouse/MockAccountManager.sol";
import { MockTransactionRouter } from "../../contracts/testing/stakehouse/MockTransactionRouter.sol";
import { MockSlotRegistry } from "../../contracts/testing/stakehouse/MockSlotRegistry.sol";
import { MockStakeHouseUniverse } from "../../contracts/testing/stakehouse/MockStakeHouseUniverse.sol";
import { SyndicateFactoryMock } from "../../contracts/testing/syndicate/SyndicateFactoryMock.sol";
import { TestUtils } from "../utils/TestUtils.sol";

contract ReviewASyndicateTest is TestUtils {

    MockERC20 sETH;
    SyndicateFactoryMock syndicateFactory;
    SyndicateMock syndicate;

    address attacker = address(0xA77);
    address honest = address(0x40E5);

    function setUp() public {
        sETH = new MockERC20("sETH", "sETH", accountOne);
        address[] memory priorityStakers = new address[](0);
        syndicateFactory = new SyndicateFactoryMock(
            address(new MockAccountManager()),
            address(new MockTransactionRouter()),
            address(new MockStakeHouseUniverse()),
            address(new MockSlotRegistry())
        );
        syndicate = SyndicateMock(payable(syndicateFactory.deployMockSyndicate(
            admin, 0, priorityStakers, getBytesArrayFromBytes(blsPubKeyOne)
        )));
        MockSlotRegistry(syndicate.slotReg()).setShareTokenForHouse(houseOne, address(sETH));
        MockStakeHouseUniverse(syndicate.uni()).setAssociatedHouseForKnot(blsPubKeyOne, houseOne);
        MockSlotRegistry(syndicate.slotReg()).setNumberOfCollateralisedSlotOwnersForKnot(blsPubKeyOne, 1);
        MockSlotRegistry(syndicate.slotReg()).setCollateralisedOwnerAtIndex(blsPubKeyOne, 0, accountTwo);
        MockSlotRegistry(syndicate.slotReg()).setUserCollateralisedSLOTBalanceForKnot(houseOne, accountTwo, blsPubKeyOne, 4 ether);

        vm.startPrank(accountOne);
        sETH.transfer(attacker, 100 ether);
        sETH.transfer(honest, 100 ether);
        vm.stopPrank();
        vm.prank(attacker);
        sETH.approve(address(syndicate), type(uint256).max);
        vm.prank(honest);
        sETH.approve(address(syndicate), type(uint256).max);
    }

    function _stake(address who, uint256 amt) internal {
        vm.prank(who);
        syndicate.stake(getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(amt), who);
    }

    function _reward(uint256 amt) internal {
        vm.deal(address(this), amt);
        (bool ok,) = address(syndicate).call{value: amt}("");
        require(ok);
    }

    /// claim A-07: stake() overwrites sETHUserClaimForKnot with the new amount only, letting a staker re-claim past rewards
    function test_A07_restakeOverwritesClaimDoubleClaim() public {
        _stake(attacker, 5 ether);
        _stake(honest, 5 ether);
        _reward(4 ether); // 2 ETH to free floating -> 1 ETH each

        vm.prank(attacker);
        syndicate.claimAsStaker(attacker, getBytesArrayFromBytes(blsPubKeyOne));
        assertApproxEqAbs(attacker.balance, 1 ether, 10);

        // attacker stakes a tiny extra amount: claim snapshot reset to 1 gwei worth
        _stake(attacker, 1 gwei);
        vm.prank(attacker);
        syndicate.claimAsStaker(attacker, getBytesArrayFromBytes(blsPubKeyOne));
        assertGt(attacker.balance, 1.9 ether, "attacker claimed his 1 ETH twice");

        // honest staker is paid out of the collateralized SLOT owner's half...
        vm.prank(honest);
        syndicate.claimAsStaker(honest, getBytesArrayFromBytes(blsPubKeyOne));
        // ...so the collateralized SLOT owner (owed 2 ETH) can no longer be paid
        assertLt(address(syndicate).balance, 2 ether);
        vm.prank(accountTwo);
        vm.expectRevert();
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
    }

    /// claim A-08: unstake() leaves sETHUserClaimForKnot at the old (larger) balance; remaining stake's rewards are lost
    function test_A08_partialUnstakeLosesRewards() public {
        _stake(honest, 6 ether);
        _stake(attacker, 6 ether);
        _reward(4 ether); // 2 ETH to free floating, 1 each

        // honest unstakes half (claims 1 ETH first)
        vm.prank(honest);
        syndicate.unstake(honest, honest, getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(3 ether));
        assertApproxEqAbs(honest.balance, 1 ether, 10);

        // straight after, the remaining 3 sETH cannot be unstaked: claim snapshot (acc*6) > acc*3 underflows
        vm.prank(honest);
        vm.expectRevert();
        syndicate.unstake(honest, honest, getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(3 ether));

        // new rewards: 3 ETH free floating over 15 shares -> honest (3 sETH) entitled to 1 ETH
        _reward(6 ether);
        vm.prank(honest);
        syndicate.claimAsStaker(honest, getBytesArrayFromBytes(blsPubKeyOne));
        uint256 secondClaim = honest.balance - 1 ether;
        assertApproxEqAbs(secondClaim, 0.5 ether, 1e6, "honest received only half of the 1 ETH owed");
        // attacker (never unstaked) gets his full 3 ETH; 0.5 ETH stays stranded in the syndicate
        assertApproxEqAbs(syndicate.previewUnclaimedETHAsFreeFloatingStaker(attacker, blsPubKeyOne), 3 ether, 1e6);
    }
}
