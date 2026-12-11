// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;

import { IStakeHouseUniverse } from "@blockswaplab/stakehouse-contract-interfaces/contracts/interfaces/IStakeHouseUniverse.sol";
import { MockERC20 } from "../../contracts/testing/MockERC20.sol";
import { SyndicateMock } from "../../contracts/testing/syndicate/SyndicateMock.sol";
import { MockAccountManager } from "../../contracts/testing/stakehouse/MockAccountManager.sol";
import { MockTransactionRouter } from "../../contracts/testing/stakehouse/MockTransactionRouter.sol";
import { MockSlotRegistry } from "../../contracts/testing/stakehouse/MockSlotRegistry.sol";
import { SyndicateFactoryMock } from "../../contracts/testing/syndicate/SyndicateFactoryMock.sol";
import { TestUtils } from "../utils/TestUtils.sol";

/// Universe mock whose knots can become inactive (models a rage quit / exit reported by the Stakehouse universe)
contract UniverseWithActivity is IStakeHouseUniverse {
    mapping(bytes => bool) public inactive;
    address public house;
    constructor(address _house) { house = _house; }
    function setInactive(bytes calldata k) external { inactive[k] = true; }
    function numberOfStakeHouses() external pure returns (uint256) { return 0; }
    function stakeHouseAtIndex(uint256) external pure returns (address) { return address(0); }
    function numberOfSubKNOTsAtIndex(uint256) external pure returns (uint256) { return 0; }
    function subKNOTAtIndexCoordinates(uint256, uint256) external pure returns (bytes memory) { return ""; }
    function stakeHouseKnotInfoGivenCoordinates(uint256, uint256) external pure returns (
        address, address, address, uint256, uint256, bool
    ) { return (address(0), address(0), address(0), 0, 0, true); }
    function stakeHouseKnotInfo(bytes calldata k) external view returns (
        address, address, address, uint256, uint256, bool
    ) { return (house, address(0), address(0), 0, 0, !inactive[k]); }
    function memberKnotToStakeHouse(bytes calldata) external view returns (address) { return house; }
}

contract ReviewASyndicateDeregTest is TestUtils {
    MockERC20 sETH;
    SyndicateMock syndicate;
    UniverseWithActivity uni;

    function setUp() public {
        sETH = new MockERC20("sETH", "sETH", accountOne);
        uni = new UniverseWithActivity(houseOne);
        address[] memory priorityStakers = new address[](0);
        SyndicateFactoryMock f = new SyndicateFactoryMock(
            address(new MockAccountManager()), address(new MockTransactionRouter()), address(uni), address(new MockSlotRegistry())
        );
        MockSlotRegistry slot = MockSlotRegistry(f.slot());
        slot.setShareTokenForHouse(houseOne, address(sETH));
        slot.setNumberOfCollateralisedSlotOwnersForKnot(blsPubKeyOne, 1);
        slot.setNumberOfCollateralisedSlotOwnersForKnot(blsPubKeyTwo, 1);
        slot.setCollateralisedOwnerAtIndex(blsPubKeyOne, 0, accountTwo);
        slot.setCollateralisedOwnerAtIndex(blsPubKeyTwo, 0, accountFour);
        slot.setUserCollateralisedSLOTBalanceForKnot(houseOne, accountTwo, blsPubKeyOne, 4 ether);
        slot.setUserCollateralisedSLOTBalanceForKnot(houseOne, accountFour, blsPubKeyTwo, 4 ether);
        syndicate = SyndicateMock(payable(f.deployMockSyndicate(
            admin, 0, priorityStakers, getBytesArrayFromBytes(blsPubKeyOne, blsPubKeyTwo)
        )));
    }

    /// claim A-09: the public updateCollateralizedSlotOwnersAccruedETH de-registers an inactive knot without first
    /// calling updateAccruedETHPerShares, so ETH the knot earned while active is re-assigned to the other knots
    function test_A09_deregisterWithoutAccrualShiftsEarnedETH() public {
        // 4 ETH of rewards while both knots are active: fair = 1 ETH to each knot's collateralized owner
        vm.deal(address(this), 4 ether);
        (bool ok,) = address(syndicate).call{value: 4 ether}("");
        assertTrue(ok);

        // knot one exits the beacon chain / rage quits -> universe reports inactive
        uni.setInactive(blsPubKeyOne);

        // anyone (here the other knot's owner) pokes the public snapshot function for knot one first
        vm.prank(accountFour);
        syndicate.updateCollateralizedSlotOwnersAccruedETH(blsPubKeyOne);
        assertTrue(syndicate.isNoLongerPartOfSyndicate(blsPubKeyOne));

        vm.prank(accountFour);
        syndicate.claimAsCollateralizedSLOTOwner(accountFour, getBytesArrayFromBytes(blsPubKeyTwo));
        assertEq(accountFour.balance, 2 ether, "knot two owner took knot one's 1 ETH");

        vm.prank(accountTwo);
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
        assertEq(accountTwo.balance, 0, "knot one owner lost the ETH earned while active");
    }

    /// control: if updateAccruedETHPerShares runs first (as claimAsCollateralizedSLOTOwner does), each owner gets 1 ETH
    function test_A09_control_fairSplitWhenAccrualFirst() public {
        vm.deal(address(this), 4 ether);
        (bool ok,) = address(syndicate).call{value: 4 ether}("");
        assertTrue(ok);
        uni.setInactive(blsPubKeyOne);
        vm.prank(accountTwo);
        syndicate.claimAsCollateralizedSLOTOwner(accountTwo, getBytesArrayFromBytes(blsPubKeyOne));
        assertEq(accountTwo.balance, 1 ether);
    }
}
