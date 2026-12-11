// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './CBase.sol';
import {VoteEscrow} from '../../contracts/vote-escrow/VoteEscrowDelegation.sol';

contract VoteEscrowCTest is CBase {
    VoteEscrow internal ve;
    address internal alice = address(0xA11);
    address internal bob = address(0xB0B0);
    uint256 internal idA;
    uint256 internal idB;

    function setUp() public {
        vm.warp(1_660_000_000);
        vm.roll(15_000_000);
        token = new GolomToken(address(this));
        token.setMinter(address(this));
        token.executeSetMinter();
        token.mint(alice, 1_000_000 ether);
        token.mint(bob, 1_000_000 ether);
        ve = new VoteEscrow(address(token));
        vm.startPrank(alice);
        token.approve(address(ve), type(uint256).max);
        idA = ve.create_lock(500_000 ether, 4 * 365 days);
        vm.stopPrank();
        vm.startPrank(bob);
        token.approve(address(ve), type(uint256).max);
        idB = ve.create_lock(500_000 ether, 4 * 365 days);
        vm.stopPrank();
        vm.roll(block.number + 1);
        vm.warp(block.timestamp + 12);
    }

    /// C-02: the first delegation to any token reads checkpoints[to][nCheckpoints - 1] with nCheckpoints == 0
    /// and panics, so no checkpoint can ever be written and every getPriorVotes stays 0.
    function test_C02_delegateAlwaysReverts() public {
        require(ve.balanceOfNFT(idA) > 0, 'no power');
        vm.prank(alice);
        (bool ok, bytes memory ret) = address(ve).call(abi.encodeWithSelector(ve.delegate.selector, idA, idB));
        require(!ok, 'delegate should revert');
        // Panic(0x11) arithmetic underflow
        require(ret.length == 36 && bytes4(ret) == bytes4(keccak256('Panic(uint256)')), 'not a panic');
        vm.prank(alice);
        (ok, ) = address(ve).call(abi.encodeWithSelector(ve.delegate.selector, idA, idA)); // self-delegation too
        require(!ok, 'self delegate should revert');
        require(ve.numCheckpoints(idB) == 0 && ve.numCheckpoints(idA) == 0, 'checkpoint written');
        vm.roll(block.number + 5);
        require(ve.getPriorVotes(idA, block.number - 1) == 0, 'votes nonzero');
        require(ve.getPriorVotes(idB, block.number - 1) == 0, 'votes nonzero');
    }

    /// C-03: VoteEscrow._transferFrom calls this.removeDelegation(_tokenId); inside that external call
    /// msg.sender is the VoteEscrow itself, never the NFT owner, so every veNFT transfer reverts.
    function test_C03_veNftTransfersAlwaysRevert() public {
        vm.prank(alice);
        (bool ok, bytes memory ret) = address(ve).call(
            abi.encodeWithSignature('transferFrom(address,address,uint256)', alice, bob, idA)
        );
        require(!ok, 'transfer should revert');
        require(keccak256(ret) == keccak256(abi.encodeWithSignature('Error(string)', 'VEDelegation: Not allowed')), 'other reason');
        vm.prank(alice);
        (ok, ) = address(ve).call(
            abi.encodeWithSignature('safeTransferFrom(address,address,uint256)', alice, bob, idA)
        );
        require(!ok, 'safeTransfer should revert');
        // an approved operator fails the same way
        vm.prank(alice);
        ve.approve(bob, idA);
        vm.prank(bob);
        (ok, ) = address(ve).call(abi.encodeWithSignature('transferFrom(address,address,uint256)', alice, bob, idA));
        require(!ok, 'operator transfer should revert');
        require(ve.ownerOf(idA) == alice, 'moved');
    }

    /// seen-low C-S04: withdraw/merge burn via _removeTokenFrom(msg.sender, ..): an approved operator passes the
    /// approval check and then reverts.
    function test_CS04_approvedOperatorCannotWithdraw() public {
        vm.startPrank(alice);
        uint256 id = ve.create_lock(1 ether, 1 weeks + 1 days);
        ve.approve(bob, id);
        vm.stopPrank();
        vm.warp(block.timestamp + 3 weeks);
        vm.prank(bob);
        (bool ok, ) = address(ve).call(abi.encodeWithSelector(ve.withdraw.selector, id));
        require(!ok, 'operator withdraw should revert');
        vm.prank(alice);
        ve.withdraw(id);
    }
}
