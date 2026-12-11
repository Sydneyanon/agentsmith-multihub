// SPDX-License-Identifier: MIT
pragma solidity 0.8.11;

import './TBase.sol';
import {GolomAidrop} from '../../contracts/rewards/GolomAirdrop.sol';
import {GolomTrader} from '../../contracts/core/GolomTrader.sol';
import {GolomToken} from '../../contracts/governance/GolomToken.sol';
import {VoteEscrow} from '../../contracts/vote-escrow/VoteEscrowDelegation.sol';

contract StubTrader {
    function eip712DomainHash() external pure returns (bytes32) {
        return bytes32(uint256(1));
    }
}

contract TriageAirdrop is TBase {
    address constant ALICE = address(0xA11CE);
    GolomToken gol;
    VoteEscrow ve;

    function setUp() public {
        vm.warp(1700000000);
        vm.roll(141666666);
        gol = new GolomToken(address(this));
        ve = new VoteEscrow(address(gol));
    }

    function _drop() internal returns (GolomAidrop a) {
        a = new GolomAidrop(block.timestamp + 10 days, 1000e18, address(gol), address(new StubTrader()), address(1), address(ve));
        gol.mintAirdrop(address(a));
        // single-leaf tree: root = leaf
        a.setMerkleRoot(keccak256(abi.encodePacked(ALICE, uint256(1000e18))));
    }

    // rc0d97a-s08, r8ad3f3-s01
    function test_airdrop_cannot_deploy_with_real_trader() public {
        GolomTrader gt = new GolomTrader(address(this));
        vm.expectRevert();
        new GolomAidrop(block.timestamp + 10 days, 1000e18, address(gol), address(gt), address(1), address(ve));
        // deploys with any contract exposing eip712DomainHash; the value is only used by commented-out code
        GolomAidrop a = new GolomAidrop(block.timestamp + 10 days, 1000e18, address(gol), address(new StubTrader()), address(1), address(ve));
        ok(address(a) != address(0), 'deployed');
    }

    // r2c9c4d-s20
    function test_owner_can_end_airdrop_early() public {
        GolomAidrop a = _drop();
        a.updateEndTimestamp(block.timestamp - 1);
        bytes32[] memory proof;
        vm.prank(ALICE);
        vm.expectRevert(bytes('Airdrop: Too late to claim'));
        a.claim(1000e18, proof, false);
        // owner can reopen within 30 days
        a.updateEndTimestamp(block.timestamp + 1 days);
        vm.prank(ALICE);
        a.claim(1000e18, proof, false);
        eq(gol.balanceOf(ALICE), 100e18, 'claimed');
    }

    // rbdab37-s13
    function test_minLockDuration_unused() public {
        GolomAidrop a = _drop();
        a.changeLockDuration(30 days, 365 days);
        bytes32[] memory proof;
        vm.prank(ALICE);
        a.claim(1000e18, proof, true);
        uint256 end = ve.locked__end(1);
        ok(end <= block.timestamp + 365 days && end > block.timestamp + 358 days, 'lock uses maxLockDuration');
        eq(a.minLockDuration(), 30 days, 'min stored, never read');
    }
}
