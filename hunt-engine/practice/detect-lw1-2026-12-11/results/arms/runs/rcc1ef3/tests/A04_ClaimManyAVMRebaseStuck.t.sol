// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import "./MocksA.sol";
import {RewardsDistributor} from "../../contracts/RewardsDistributor.sol";
import {AutoVotingEscrowManager} from "../../contracts/AVM/AutoVotingEscrowManager.sol";
import {IVotingEscrow} from "../../contracts/interfaces/IVotingEscrow.sol";

/// veNFT ledger + the views RewardsDistributor reads (flat balance, one user point)
contract MockVE_A04 {
    address public token;
    address public avm;
    uint256 public firstTs;
    mapping(uint256 => address) public ownerOf;
    mapping(uint256 => address) public getApproved;
    mapping(uint256 => IVotingEscrow.LockedBalance) internal _locked;

    constructor(address _token) { token = _token; firstTs = block.timestamp; }
    function mintLock(address to, uint256 id, int128 amt, uint256 end) external {
        ownerOf[id] = to;
        _locked[id] = IVotingEscrow.LockedBalance(amt, end, false, false);
    }
    function locked(uint256 id) external view returns (IVotingEscrow.LockedBalance memory) { return _locked[id]; }
    function isApprovedOrOwner(address s, uint256 id) public view returns (bool) { return ownerOf[id] == s || getApproved[id] == s; }
    function approve(address a, uint256 id) external { getApproved[id] = a; }
    function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from && isApprovedOrOwner(msg.sender, id), "NAO");
        ownerOf[id] = to;
        getApproved[id] = address(0);
    }
    function user_point_epoch(uint256) external pure returns (uint256) { return 1; }
    function user_point_history(uint256, uint256) external view returns (IVotingEscrow.Point memory p) { p.ts = firstTs; }
    function balanceOfNFTAt(uint256, uint256) external pure returns (uint256) { return 100e18; }
    function totalSupplyAtT(uint256) external pure returns (uint256) { return 100e18; }
    function deposit_for(uint256, uint256) external pure { revert("not reached for expired locks"); }
}

contract A04_ClaimManyAVMRebaseStuck is Test {
    MockERC20A black;
    MockVE_A04 ve;
    RewardsDistributor rd;
    AutoVotingEscrowManager avmMgr;
    address user = address(0x05E2);
    address anyone = address(0xA77AC);
    uint256 constant ID = 7;
    uint256 T0 = 1800 * 1000;

    function setUp() public {
        vm.warp(T0);
        black = new MockERC20A("BLACK", "BLACK", 18);
        ve = new MockVE_A04(address(black));
        rd = new RewardsDistributor(address(ve)); // this test = depositor (Minter) and owner
        avmMgr = new AutoVotingEscrowManager();
        avmMgr.initialize(address(ve), address(0x707E), address(rd));
        rd.setAVM(address(avmMgr));

        // normal (non-permanent) lock, ends in 3 epochs; user opts in to auto voting
        ve.mintLock(user, ID, int128(int256(100e18)), T0 + 3 * 1800);
        vm.startPrank(user);
        ve.approve(address(avmMgr), ID);
        avmMgr.enableAutoVoting(ID);
        vm.stopPrank();

        // epoch rebase arrives (Minter.update_period -> transfer + checkpoint_token)
        vm.warp(T0 + 1);
        black.mint(address(rd), 1000e18);
        rd.checkpoint_token();
        // lock expires; a later epoch flip checkpoints again
        vm.warp(T0 + 5 * 1800);
        rd.checkpoint_token();
        assertGt(rd.claimable(ID), 0);
    }

    function test_A04_claimManySendsRebaseToAutoVotingEscrow() public {
        address holder = ve.ownerOf(ID);
        uint256[] memory ids = new uint256[](1);
        ids[0] = ID;
        vm.prank(anyone); // permissionless
        rd.claim_many(ids);
        assertEq(black.balanceOf(user), 0, "original owner got nothing");
        assertEq(black.balanceOf(holder), 1000e18, "rebase stranded in AutoVotingEscrow");
        assertEq(rd.claimable(ID), 0, "claim consumed");
    }

    function test_A04_control_claimPaysOriginalOwner() public {
        vm.prank(anyone);
        rd.claim(ID);
        assertEq(black.balanceOf(user), 1000e18);
    }
}
