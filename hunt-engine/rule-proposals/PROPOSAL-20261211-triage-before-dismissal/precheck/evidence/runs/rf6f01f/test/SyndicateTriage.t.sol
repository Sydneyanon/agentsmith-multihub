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

contract SyndicateTriageTest is TestUtils {
    MockERC20 sETH;
    SyndicateFactoryMock syndicateFactory;
    SyndicateMock syndicate;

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
        MockSlotRegistry slot = MockSlotRegistry(syndicate.slotReg());
        MockStakeHouseUniverse uni = MockStakeHouseUniverse(syndicate.uni());
        slot.setShareTokenForHouse(houseOne, address(sETH));
        uni.setAssociatedHouseForKnot(blsPubKeyOne, houseOne);
        uni.setAssociatedHouseForKnot(blsPubKeyTwo, houseOne);
        slot.setCollateralisedOwnerAtIndex(blsPubKeyOne, 0, accountTwo);
        slot.setCollateralisedOwnerAtIndex(blsPubKeyTwo, 0, accountFour);
        slot.setUserCollateralisedSLOTBalanceForKnot(houseOne, accountTwo, blsPubKeyOne, 4 ether);
        slot.setUserCollateralisedSLOTBalanceForKnot(houseOne, accountFour, blsPubKeyTwo, 4 ether);

        vm.startPrank(accountOne);
        sETH.transfer(accountThree, 100 ether);
        sETH.transfer(accountFive, 100 ether);
        vm.stopPrank();
    }

    function _stake(address user, bytes memory key, uint256 amt, address onBehalf) internal {
        vm.startPrank(user);
        sETH.approve(address(syndicate), amt);
        syndicate.stake(getBytesArrayFromBytes(key), getUint256ArrayFromValues(amt), onBehalf);
        vm.stopPrank();
    }

    function _claim(address user, bytes memory key) internal returns (uint256 got) {
        uint256 b = user.balance;
        vm.prank(user);
        syndicate.claimAsStaker(user, getBytesArrayFromBytes(key));
        got = user.balance - b;
    }

    function _reward(uint256 amt) internal {
        vm.deal(address(this), amt);
        (bool ok,) = address(syndicate).call{value: amt}("");
        require(ok);
    }

    // r1be2bc-s09 / r1be2bc-d01: de-registered knot with zero snapshot keeps earning from the live index
    function test_zeroSnapshotDeregisteredKnotOverClaims() public {
        vm.prank(admin);
        syndicate.registerKnotsToSyndicate(getBytesArrayFromBytes(blsPubKeyTwo));
        _stake(accountOne, blsPubKeyOne, 12 ether, accountOne);
        _stake(accountThree, blsPubKeyTwo, 12 ether, accountThree);

        // knot one leaves before any reward ever accrued: snapshot == 0
        vm.prank(admin);
        syndicate.deRegisterKnots(getBytesArrayFromBytes(blsPubKeyOne));
        assertEq(syndicate.lastAccumulatedETHPerFreeFloatingShare(blsPubKeyOne), 0);

        _reward(10 ether); // 5 free floating (all for knot two stakers), 5 collateralized (knot two owner)

        assertApproxEqAbs(_claim(accountThree, blsPubKeyTwo), 5 ether, 10);
        uint256 stolen = _claim(accountOne, blsPubKeyOne); // should be 0
        assertApproxEqAbs(stolen, 5 ether, 10);

        // knot two collateralized owner can no longer be paid
        vm.prank(accountFour);
        vm.expectRevert();
        syndicate.claimAsCollateralizedSLOTOwner(accountFour, getBytesArrayFromBytes(blsPubKeyTwo));
        assertApproxEqAbs(address(syndicate).balance, 0, 10);
    }

    // rf6f01f-s03 / rbe5b44-s04 (stake part): second stake overwrites claim debt -> re-claim of old rewards
    function test_stakeOverwriteDoubleClaim() public {
        _stake(accountOne, blsPubKeyOne, 6 ether, accountOne);
        _reward(2 ether); // 1 ether free floating, 1 ether collateralized
        assertApproxEqAbs(_claim(accountOne, blsPubKeyOne), 1 ether, 10);

        _stake(accountOne, blsPubKeyOne, 6 ether, accountOne);
        // no new rewards, yet the staker can claim again
        uint256 again = _claim(accountOne, blsPubKeyOne);
        assertApproxEqAbs(again, 1 ether, 10);

        // collateralized owner is now unpaid
        vm.prank(accountTwo);
        vm.expectRevert();
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
    }

    // r845033-s12: anyone staking on behalf of a staker resets that staker's claim debt
    function test_stakeOnBehalfResetsDebt() public {
        _stake(accountOne, blsPubKeyOne, 6 ether, accountOne);
        _reward(2 ether);
        assertApproxEqAbs(_claim(accountOne, blsPubKeyOne), 1 ether, 10);

        // accountThree stakes 1 gwei on behalf of accountOne
        _stake(accountThree, blsPubKeyOne, 1 gwei, accountOne);
        uint256 again = _claim(accountOne, blsPubKeyOne);
        assertGt(again, 0.99 ether);

        vm.prank(accountTwo);
        vm.expectRevert();
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
    }

    // rf6f01f-s04 / rbe5b44-s04 (unstake part): partial unstake keeps the old claim debt (active knot: rewards lost)
    function test_partialUnstakeLosesRewards() public {
        vm.prank(admin);
        syndicate.registerKnotsToSyndicate(getBytesArrayFromBytes(blsPubKeyTwo));
        _stake(accountOne, blsPubKeyOne, 12 ether, accountOne);
        _reward(2 ether); // ff 1 ether to accountOne

        vm.prank(accountOne);
        syndicate.unstake(accountOne, accountOne, getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(6 ether));
        assertApproxEqAbs(syndicate.sETHUserClaimForKnot(blsPubKeyOne, accountOne), 1 ether, 10); // still on 12 sETH

        // further claims revert until the index doubles
        vm.prank(accountOne);
        vm.expectRevert();
        syndicate.claimAsStaker(accountOne, getBytesArrayFromBytes(blsPubKeyOne));

        _reward(2 ether); // ff 1 ether, all to accountOne's remaining 6 sETH
        uint256 got = _claim(accountOne, blsPubKeyOne);
        assertApproxEqAbs(got, 0.5 ether, 10); // entitled to 1 ether, gets 0.5
        assertApproxEqAbs(address(syndicate).balance, 2 ether + 0.5 ether, 10); // 0.5 ether stranded beyond the 2 ether collateralized share
    }

    // rf6f01f-s04 / r845033-d04: on a de-registered knot the index is frozen, so the remaining stake is locked forever
    function test_partialUnstakeOnDeregisteredKnotLocksSETH() public {
        vm.prank(admin);
        syndicate.registerKnotsToSyndicate(getBytesArrayFromBytes(blsPubKeyTwo));
        _stake(accountOne, blsPubKeyOne, 12 ether, accountOne);
        _reward(2 ether);
        vm.prank(admin);
        syndicate.deRegisterKnots(getBytesArrayFromBytes(blsPubKeyOne));

        vm.prank(accountOne);
        syndicate.unstake(accountOne, accountOne, getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(6 ether));

        _reward(10 ether);
        vm.prank(accountOne);
        vm.expectRevert();
        syndicate.unstake(accountOne, accountOne, getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(6 ether));
        assertEq(syndicate.sETHStakedBalanceForKnot(blsPubKeyOne, accountOne), 6 ether);
    }

    // r1be2bc-s02 / r845033-s02 / rbe5b44-s05: ETH received with zero registered knots
    function test_zeroKnotsETHCarriedToNextKnot() public {
        _stake(accountOne, blsPubKeyOne, 12 ether, accountOne);
        _reward(2 ether);
        vm.prank(admin);
        syndicate.deRegisterKnots(getBytesArrayFromBytes(blsPubKeyOne));
        assertApproxEqAbs(syndicate.numberOfRegisteredKnots(), 0, 10);

        _reward(4 ether); // arrives while no knot is registered
        assertApproxEqAbs(_claim(accountOne, blsPubKeyOne), 1 ether, 10); // old staker keeps exactly its share
        vm.prank(accountTwo);
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
        assertApproxEqAbs(accountTwo.balance, 1 ether, 10);
        assertApproxEqAbs(address(syndicate).balance, 4 ether, 10); // not lost, waiting

        vm.prank(admin);
        syndicate.registerKnotsToSyndicate(getBytesArrayFromBytes(blsPubKeyTwo));
        _stake(accountFive, blsPubKeyTwo, 12 ether, accountFive);
        assertApproxEqAbs(_claim(accountFive, blsPubKeyTwo), 2 ether, 10);
        vm.prank(accountFour);
        syndicate.claimAsCollateralizedSLOTOwner(accountFour, getBytesArrayFromBytes(blsPubKeyTwo));
        assertApproxEqAbs(accountFour.balance, 2 ether, 10);
        assertApproxEqAbs(address(syndicate).balance, 0, 10);
    }

    // r1be2bc-s03 / r845033-s01 / rbe5b44-s05: free-floating backlog goes to the first staker
    function test_firstStakerTakesBacklog() public {
        _reward(2 ether); // no free floating stakers yet
        _stake(accountThree, blsPubKeyOne, 1 gwei, accountThree);
        _stake(accountFive, blsPubKeyOne, 12 ether - 1 gwei, accountFive);
        uint256 a = _claim(accountThree, blsPubKeyOne);
        assertApproxEqAbs(a, 1 ether, 10);
        vm.prank(accountFive);
        syndicate.claimAsStaker(accountFive, getBytesArrayFromBytes(blsPubKeyOne));
        assertEq(accountFive.balance, 0);
    }

    // r1be2bc-s04 / r845033-s11 / rf6f01f-s07 (syndicate side): rounding dust
    function test_roundingDustOnly() public {
        _stake(accountOne, blsPubKeyOne, 5 ether, accountOne);
        _stake(accountThree, blsPubKeyOne, 4 ether, accountThree);
        _stake(accountFive, blsPubKeyOne, 3 ether, accountFive);
        _reward(1 ether + 7);
        uint256 a = _claim(accountOne, blsPubKeyOne);
        uint256 b = _claim(accountThree, blsPubKeyOne);
        uint256 c = _claim(accountFive, blsPubKeyOne);
        vm.prank(accountTwo);
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
        assertLe(address(syndicate).balance, 5);
        uint256 floorExpected = 5e17 - 2;
        assertGe(a + b + c, floorExpected);
    }

    // r845033-s06: equal consecutive priority stakers pass
    function test_duplicatePriorityStakersHarmless() public {
        address[] memory s = new address[](2);
        s[0] = accountThree; s[1] = accountThree;
        vm.prank(admin);
        syndicate.addPriorityStakers(s);
        assertTrue(syndicate.isPriorityStaker(accountThree));
    }
}

contract ToggleUniverse {
    mapping(bytes => bool) public inactive;
    address public house;
    constructor(address _house) { house = _house; }
    function setInactive(bytes calldata k) external { inactive[k] = true; }
    function stakeHouseKnotInfo(bytes calldata k) external view returns (address, address, address, uint256, uint256, bool) {
        return (house, address(0), address(0), 0, 0, !inactive[k]);
    }
}

// rf6f01f-d02: collateralized / free-floating accounting when a knot leaves through the isActive path
contract SyndicateDeregTriageTest is TestUtils {
    MockERC20 sETH;
    SyndicateMock syndicate;
    ToggleUniverse uni;

    function setUp() public {
        sETH = new MockERC20("sETH", "sETH", accountOne);
        uni = new ToggleUniverse(houseOne);
        MockSlotRegistry slot = new MockSlotRegistry();
        SyndicateFactoryMock f = new SyndicateFactoryMock(address(new MockAccountManager()), address(new MockTransactionRouter()), address(uni), address(slot));
        address[] memory none = new address[](0);
        syndicate = SyndicateMock(payable(f.deployMockSyndicate(admin, 0, none, getBytesArrayFromBytes(blsPubKeyOne, blsPubKeyTwo))));
        slot.setShareTokenForHouse(houseOne, address(sETH));
        slot.setCollateralisedOwnerAtIndex(blsPubKeyOne, 0, accountTwo);
        slot.setCollateralisedOwnerAtIndex(blsPubKeyTwo, 0, accountFour);
        vm.startPrank(accountOne);
        sETH.transfer(accountThree, 100 ether);
        sETH.approve(address(syndicate), 12 ether);
        syndicate.stake(getBytesArrayFromBytes(blsPubKeyOne), getUint256ArrayFromValues(12 ether), accountOne);
        vm.stopPrank();
        vm.startPrank(accountThree);
        sETH.approve(address(syndicate), 12 ether);
        syndicate.stake(getBytesArrayFromBytes(blsPubKeyTwo), getUint256ArrayFromValues(12 ether), accountThree);
        vm.stopPrank();
        // seed the index so snapshots are non-zero (keeps the zero-snapshot bug out of this test)
        vm.deal(address(this), 10 ether);
        (bool ok,) = address(syndicate).call{value: 2 ether}(""); require(ok);
        syndicate.updateAccruedETHPerShares();
    }

    function _claimAll() internal returns (uint256 k1ff, uint256 k2ff, uint256 k1col, uint256 k2col) {
        uint256 b;
        b = accountOne.balance; vm.prank(accountOne); syndicate.claimAsStaker(accountOne, getBytesArrayFromBytes(blsPubKeyOne)); k1ff = accountOne.balance - b;
        b = accountThree.balance; vm.prank(accountThree); syndicate.claimAsStaker(accountThree, getBytesArrayFromBytes(blsPubKeyTwo)); k2ff = accountThree.balance - b;
        b = accountTwo.balance; vm.prank(accountTwo); syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne)); k1col = accountTwo.balance - b;
        b = accountFour.balance; vm.prank(accountFour); syndicate.claimAsCollateralizedSLOTOwner(accountFour, getBytesArrayFromBytes(blsPubKeyTwo)); k2col = accountFour.balance - b;
    }

    // owner path: update runs first, split is correct
    function test_ownerDeregistrationSplitsCorrectly() public {
        (bool ok,) = address(syndicate).call{value: 4 ether}(""); require(ok); // earned while both registered
        vm.prank(admin);
        syndicate.deRegisterKnots(getBytesArrayFromBytes(blsPubKeyOne));
        (uint256 a, uint256 b, uint256 c, uint256 d) = _claimAll();
        // total 6 ether: ff 3 split 1.5/1.5, col 3 split 1.5/1.5
        assertApproxEqAbs(a, 1.5 ether, 10);
        assertApproxEqAbs(b, 1.5 ether, 10);
        assertApproxEqAbs(c, 1.5 ether, 10);
        assertApproxEqAbs(d, 1.5 ether, 10);
    }

    // isActive path: anyone de-registers without processing the pending ETH first
    function test_isActivePathMisallocatesPendingETH() public {
        (bool ok,) = address(syndicate).call{value: 4 ether}(""); require(ok); // earned while both registered
        uni.setInactive(blsPubKeyOne);
        vm.prank(accountFive);
        syndicate.updateCollateralizedSlotOwnersAccruedETH(blsPubKeyOne);
        assertTrue(syndicate.isNoLongerPartOfSyndicate(blsPubKeyOne));
        (uint256 a, uint256 b, uint256 c, uint256 d) = _claimAll();
        emit log_named_uint("knot1 ff", a);
        emit log_named_uint("knot2 ff", b);
        emit log_named_uint("knot1 col", c);
        emit log_named_uint("knot2 col", d);
        // correct would be 1.5 each (as in the owner path); knot one keeps only its pre-seed share
        assertApproxEqAbs(a, 0.5 ether, 10);
        assertApproxEqAbs(b, 2.5 ether, 10);
        assertApproxEqAbs(c, 0.5 ether, 10);
        assertApproxEqAbs(d, 2.5 ether, 10);
    }
}
