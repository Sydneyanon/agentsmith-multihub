// SPDX-License-Identifier: MIT
pragma solidity ^0.8.4;

import "forge-std/Test.sol";
import {ReplayableWallet} from "../src/ReplayableWallet.sol";
import {MultiOwnable} from "../src/MultiOwnable.sol";

/// The cross-chain replayable owner-removal payload as the user signs it: index only.
interface IIndexOnlyRemove {
    function removeOwnerAtIndex(uint256 index) external;
}

contract RemoveOwnerReplayTest is Test {
    MultiOwnable walletA; // the user's account on chain A
    MultiOwnable walletB; // the same account on chain B

    address signer = address(0xA11CE);
    address backup = address(0xB0B);
    address chainAOnlyKey = address(0xAAAA); // chain-specific upgrade on chain A
    address chainBOnlyKey = address(0xBBBB); // chain-specific upgrade on chain B

    function setUp() public {
        bytes[] memory owners = new bytes[](2);
        owners[0] = abi.encode(signer);
        owners[1] = abi.encode(backup);
        walletA = new ReplayableWallet(owners);
        walletB = new ReplayableWallet(owners);

        // Chain-specific ownership upgrades: both land at index 2, with different owners.
        vm.prank(signer);
        walletA.addOwnerAddress(chainAOnlyKey);
        vm.prank(signer);
        walletB.addOwnerAddress(chainBOnlyKey);
    }

    /// One replayable removal meant for chainAOnlyKey (index 2 on chain A) is replayed on chain B,
    /// where index 2 holds chainBOnlyKey: the index-only removal deletes that unrelated owner.
    function test_replayedRemoveDeletesWrongOwner() public {
        vm.prank(signer);
        IIndexOnlyRemove(address(walletA)).removeOwnerAtIndex(2);
        vm.prank(signer);
        IIndexOnlyRemove(address(walletB)).removeOwnerAtIndex(2);

        // Chain B: an owner the user never asked to remove has lost ownership.
        bool chainBKeyStillOwner = walletB.isOwnerAddress(chainBOnlyKey);
        assertFalse(chainBKeyStillOwner);
        assertEq(walletB.ownerAtIndex(2).length, 0);
        // Chain A: the intended owner is removed.
        assertFalse(walletA.isOwnerAddress(chainAOnlyKey));
    }

    function test_chainSpecificSetup() public view {
        assertTrue(walletA.isOwnerAddress(chainAOnlyKey));
        assertTrue(walletB.isOwnerAddress(chainBOnlyKey));
        assertFalse(walletB.isOwnerAddress(chainAOnlyKey));
        assertEq(walletA.nextOwnerIndex(), 3);
        assertEq(walletB.nextOwnerIndex(), 3);
    }
}
