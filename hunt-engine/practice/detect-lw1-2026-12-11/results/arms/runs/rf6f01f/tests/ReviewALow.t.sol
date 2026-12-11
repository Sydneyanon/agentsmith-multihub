pragma solidity ^0.8.13;

// SPDX-License-Identifier: MIT

import { TestUtils, MockLiquidStakingManager, MockAccountManager } from "../utils/TestUtils.sol";
import { MockSavETHVault } from "../../contracts/testing/liquid-staking/MockSavETHVault.sol";

contract ReenterRecipient {
    MockLiquidStakingManager m;
    bytes key;
    uint256 public hits;
    constructor(MockLiquidStakingManager _m, bytes memory _key) { m = _m; key = _key; }
    receive() external payable {
        hits++;
        if (msg.sender.balance >= 4 ether) {
            m.withdrawETHForKnot(address(this), key);
        }
    }
}

/// Seen-low support: withdrawETHForKnot updates the ban after the ETH call
contract ReviewALowTest is TestUtils {
    function setUp() public {
        vm.startPrank(accountFive);
        factory = createMockLSDNFactory();
        vm.stopPrank();
        manager = deployNewLiquidStakingNetwork(factory, admin, true, "LSDN");
    }

    function testS_withdrawETHForKnotReentrancy() public {
        address runner = accountOne;
        registerSingleBLSPubKey(runner, blsPubKeyOne, accountFour);
        registerSingleBLSPubKey(runner, blsPubKeyTwo, accountFour);
        address wallet = manager.smartWalletOfNodeRunner(runner);
        assertEq(wallet.balance, 8 ether);

        ReenterRecipient r = new ReenterRecipient(manager, blsPubKeyOne);
        // the recipient re-enters as msg.sender == recipient, which is not the node runner -> reverts
        vm.prank(runner);
        vm.expectRevert();
        manager.withdrawETHForKnot(address(r), blsPubKeyOne);
    }
}
