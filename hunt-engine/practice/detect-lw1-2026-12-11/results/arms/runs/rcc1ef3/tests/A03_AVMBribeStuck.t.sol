// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import "./MocksA.sol";
import {Bribe} from "../../contracts/Bribes.sol";
import {GaugeManager} from "../../contracts/GaugeManager.sol";
import {AutoVotingEscrowManager} from "../../contracts/AVM/AutoVotingEscrowManager.sol";
import {IVotingEscrow} from "../../contracts/interfaces/IVotingEscrow.sol";

/// minimal veNFT ledger: ownership, approvals, lock data, avm pointer (VotingEscrow.setAVM(manager))
contract MockVE_A {
    address public token;
    address public avm;
    mapping(uint256 => address) public ownerOf;
    mapping(uint256 => address) public getApproved;
    mapping(uint256 => IVotingEscrow.LockedBalance) internal _locked;

    constructor(address _token) { token = _token; }
    function setAVM(address a) external { avm = a; }
    function mintLock(address to, uint256 id, int128 amt, uint256 end, bool perm) external {
        ownerOf[id] = to;
        _locked[id] = IVotingEscrow.LockedBalance(amt, end, perm, false);
    }
    function locked(uint256 id) external view returns (IVotingEscrow.LockedBalance memory) { return _locked[id]; }
    function isApprovedOrOwner(address s, uint256 id) public view returns (bool) {
        return ownerOf[id] == s || getApproved[id] == s;
    }
    function approve(address a, uint256 id) external { getApproved[id] = a; }
    function transferFrom(address from, address to, uint256 id) external {
        require(ownerOf[id] == from && isApprovedOrOwner(msg.sender, id), "NAO");
        ownerOf[id] = to;
        getApproved[id] = address(0);
    }
}

contract VoterA03 {
    address public _ve;
    constructor(address v) { _ve = v; }
}

contract MinterA03 {
    function active_period() external view returns (uint256) { return block.timestamp / 1800 * 1800; }
}

contract RegistryA03 {
    function hasRole(bytes memory, address) external pure returns (bool) { return true; }
    function blackTeamMultisig() external pure returns (address) { return address(0x7EA); }
}

contract TokenHandlerA03 {
    function isConnector(address) external pure returns (bool) { return false; }
}

contract A03_AVMBribeStuck is Test {
    MockVE_A ve;
    MockERC20A black;
    MockERC20A t0;
    MockERC20A t1;
    GaugeManager gm;
    AutoVotingEscrowManager avmMgr;
    Bribe bribe;
    VoterA03 voter;
    address user = address(0x05E2);
    uint256 constant ID = 7;

    function setUp() public {
        vm.warp(1800 * 1000 + 10); // start of an epoch (not last hour)
        black = new MockERC20A("BLACK", "BLACK", 18);
        t0 = new MockERC20A("T0", "T0", 18);
        t1 = new MockERC20A("T1", "T1", 18);
        ve = new MockVE_A(address(black));
        voter = new VoterA03(address(ve));
        RegistryA03 reg = new RegistryA03();

        gm = new GaugeManager();
        gm.initialize(address(ve), address(new TokenHandlerA03()), address(1), address(2), address(3), address(4), address(reg));
        gm.setMinter(address(new MinterA03()));

        avmMgr = new AutoVotingEscrowManager();
        avmMgr.initialize(address(ve), address(voter), address(0x5D));
        ve.setAVM(address(avmMgr));
        gm.setAVM(address(avmMgr));

        bribe = new Bribe(address(0x7EA), address(voter), address(gm), address(0xBF), address(new TokenHandlerA03()), address(t0), address(t1), "Black Bribes");

        ve.mintLock(user, ID, int128(int256(100e18)), block.timestamp + 365 days, true);
    }

    function _voteAndBribe() internal {
        // voter records the lock's vote in the bribe; a briber funds the current epoch
        vm.prank(address(voter));
        bribe.deposit(100e18, ID);
        t0.mint(address(this), 1000e18);
        t0.approve(address(bribe), type(uint256).max);
        bribe.notifyRewardAmount(address(t0), 1000e18);
    }

    function test_A03_avmLockBribesGoToAutoVotingEscrow() public {
        // user opts in to auto voting: NFT moves into an AutoVotingEscrow instance
        vm.startPrank(user);
        ve.approve(address(avmMgr), ID);
        avmMgr.enableAutoVoting(ID);
        vm.stopPrank();
        address holder = ve.ownerOf(ID);
        assertTrue(holder != address(avmMgr) && holder != user, "NFT held by AutoVotingEscrow instance");
        assertEq(avmMgr.getOriginalOwner(ID), user);

        _voteAndBribe();
        vm.warp(block.timestamp + 1800); // next epoch

        // original owner claims through GaugeManager (allowed via avm.getOriginalOwner)
        address[] memory bribes = new address[](1);
        bribes[0] = address(bribe);
        address[][] memory toks = new address[][](1);
        toks[0] = new address[](1);
        toks[0][0] = address(t0);
        vm.prank(user);
        gm.claimBribes(bribes, toks, ID);

        // the whole bribe went to the AutoVotingEscrow contract, which has no ERC20 transfer path
        assertEq(t0.balanceOf(user), 0, "owner got nothing");
        assertEq(t0.balanceOf(holder), 1000e18, "bribe stranded in AutoVotingEscrow");
        assertEq(bribe.earned(ID, address(t0)), 0, "claim is consumed");
    }

    function test_A03_control_nonAvmLockGetsBribes() public {
        _voteAndBribe();
        vm.warp(block.timestamp + 1800);
        address[] memory bribes = new address[](1);
        bribes[0] = address(bribe);
        address[][] memory toks = new address[][](1);
        toks[0] = new address[](1);
        toks[0][0] = address(t0);
        vm.prank(user);
        gm.claimBribes(bribes, toks, ID);
        assertEq(t0.balanceOf(user), 1000e18);
    }
}
