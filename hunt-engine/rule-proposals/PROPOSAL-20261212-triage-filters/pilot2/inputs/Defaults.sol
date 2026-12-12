// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;
/// Frozen case input (set builder, 12 Dec 2026, before any triage output). The repo's own default Syndicate deployment,
/// copied from test/foundry/Syndicate.t.sol setUp(): SyndicateFactoryMock with the repo's mock Stakehouse dependencies,
/// one knot (blsPubKeyOne) registered, owner `admin`, no priority stakers, 125,000 sETH minted to accountOne, three knots
/// mapped to houseOne with collateralised SLOT owners accountTwo / accountFour / accountFive (4 ether each).
/// Labels: the syndicate clone "Syndicate", its implementation "SyndicateImpl", repo accounts user1..user5, admin "admin".
import { TestUtils } from "test/utils/TestUtils.sol";
import { MockERC20 } from "contracts/testing/MockERC20.sol";
import { SyndicateMock } from "contracts/testing/syndicate/SyndicateMock.sol";
import { SyndicateFactoryMock } from "contracts/testing/syndicate/SyndicateFactoryMock.sol";
import { MockAccountManager } from "contracts/testing/stakehouse/MockAccountManager.sol";
import { MockTransactionRouter } from "contracts/testing/stakehouse/MockTransactionRouter.sol";
import { MockSlotRegistry } from "contracts/testing/stakehouse/MockSlotRegistry.sol";
import { MockStakeHouseUniverse } from "contracts/testing/stakehouse/MockStakeHouseUniverse.sol";

contract Defaults is TestUtils {
    function _deployDefaults() internal returns (SyndicateMock syndicate, MockERC20 sETH) {
        vm.label(accountOne, "user1"); vm.label(accountTwo, "user2"); vm.label(accountThree, "user3");
        vm.label(accountFour, "user4"); vm.label(accountFive, "user5"); vm.label(admin, "admin");
        sETH = new MockERC20("sETH", "sETH", accountOne);
        address[] memory priorityStakers = new address[](0);
        SyndicateFactoryMock f = new SyndicateFactoryMock(address(new MockAccountManager()), address(new MockTransactionRouter()),
            address(new MockStakeHouseUniverse()), address(new MockSlotRegistry()));
        bytes[] memory keys = new bytes[](1); keys[0] = blsPubKeyOne;
        syndicate = SyndicateMock(payable(f.deployMockSyndicate(admin, 0, priorityStakers, keys)));
        vm.label(address(syndicate), "Syndicate");
        vm.label(f.syndicateImplementation(), "SyndicateImpl");
        vm.label(address(sETH), "sETH");
        MockSlotRegistry reg = MockSlotRegistry(syndicate.slotReg());
        MockStakeHouseUniverse uni = MockStakeHouseUniverse(syndicate.uni());
        reg.setShareTokenForHouse(houseOne, address(sETH));
        uni.setAssociatedHouseForKnot(blsPubKeyOne, houseOne);
        uni.setAssociatedHouseForKnot(blsPubKeyTwo, houseOne);
        uni.setAssociatedHouseForKnot(blsPubKeyThree, houseOne);
        reg.setNumberOfCollateralisedSlotOwnersForKnot(blsPubKeyOne, 1);
        reg.setNumberOfCollateralisedSlotOwnersForKnot(blsPubKeyTwo, 1);
        reg.setNumberOfCollateralisedSlotOwnersForKnot(blsPubKeyThree, 1);
        reg.setCollateralisedOwnerAtIndex(blsPubKeyOne, 0, accountTwo);
        reg.setCollateralisedOwnerAtIndex(blsPubKeyTwo, 0, accountFour);
        reg.setCollateralisedOwnerAtIndex(blsPubKeyThree, 0, accountFive);
        reg.setUserCollateralisedSLOTBalanceForKnot(houseOne, accountTwo, blsPubKeyOne, 4 ether);
        reg.setUserCollateralisedSLOTBalanceForKnot(houseOne, accountFour, blsPubKeyTwo, 4 ether);
        reg.setUserCollateralisedSLOTBalanceForKnot(houseOne, accountFive, blsPubKeyThree, 4 ether);
    }
}
