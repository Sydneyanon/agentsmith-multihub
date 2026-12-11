// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import {Black} from "contracts/Black.sol";
import {VotingEscrow} from "contracts/VotingEscrow.sol";
import {Bribe} from "contracts/Bribes.sol";
import {GaugeManager} from "contracts/GaugeManager.sol";
import {AutoVotingEscrowManager} from "contracts/AVM/AutoVotingEscrowManager.sol";
import {RewardsDistributor} from "contracts/RewardsDistributor.sol";
import {CustomToken} from "contracts/CustomToken.sol";

contract MockRegistryA2 {
    function hasRole(bytes memory, address) external pure returns (bool) { return true; }
    function blackTeamMultisig() external view returns (address) { return address(this); }
    function emergencyCouncil() external view returns (address) { return address(this); }
}

contract MockVoterA2 {
    address public _ve;
    constructor(address v) { _ve = v; }
    function deposit(address bribe, uint256 amount, uint256 tokenId) external { Bribe(bribe).deposit(amount, tokenId); }
}

contract A02_AVMRewardsStuck is Test {
    Black black;
    VotingEscrow ve;
    GaugeManager gm;
    AutoVotingEscrowManager avmMgr;
    MockVoterA2 voter;
    RewardsDistributor rd;
    CustomToken token0;
    CustomToken token1;
    Bribe bribe;
    address alice = address(0xA11CE);
    address briber = address(0xB21B);
    uint256 tokenId;

    function setUp() public {
        vm.warp(1_000_000 * 1800 + 400); // start of an epoch + 400s (outside the no-vote window)
        black = new Black();
        black.mint(alice, 1000e18);
        ve = new VotingEscrow(address(black), address(0), address(0));
        voter = new MockVoterA2(address(ve));
        rd = new RewardsDistributor(address(ve));

        avmMgr = new AutoVotingEscrowManager();
        avmMgr.initialize(address(ve), address(voter), address(rd));
        ve.setAVM(address(avmMgr));      // as in scripts/deployment-flows/.../deploy-avm.js
        rd.setAVM(address(avmMgr));

        MockRegistryA2 reg = new MockRegistryA2();
        gm = new GaugeManager();
        gm.initialize(address(ve), address(1), address(1), address(1), address(1), address(1), address(reg));
        gm.setMinter(address(rd)); // any contract; Bribe only needs a non-zero minter
        gm.setAVM(address(avmMgr));

        token0 = new CustomToken("T0", "T0", 0);
        token1 = new CustomToken("T1", "T1", 0);
        token0.mint(briber, 1000e18);
        bribe = new Bribe(address(this), address(voter), address(gm), address(this), address(1), address(token0), address(token1), "ext");

        // alice: normal 2-epoch lock, enrolled in auto-voting
        vm.startPrank(alice);
        black.approve(address(ve), type(uint256).max);
        tokenId = ve.create_lock(100e18, 4 * 1800, false);
        ve.approve(address(avmMgr), tokenId);
        avmMgr.enableAutoVoting(tokenId);
        vm.stopPrank();
    }

    function test_A02_bribeRewardsOfAVMLockGoToAVMEscrow() public {
        address escrow = ve.ownerOf(tokenId);
        assertTrue(escrow != address(avmMgr), "NFT is held by an AutoVotingEscrow, not the manager");
        assertEq(avmMgr.getOriginalOwner(tokenId), alice);

        // the AVM votes this lock (Voter -> Bribe.deposit)
        voter.deposit(address(bribe), 50e18, tokenId);
        // bribe added in the same epoch
        vm.startPrank(briber);
        token0.approve(address(bribe), 1000e18);
        bribe.notifyRewardAmount(address(token0), 1000e18);
        vm.stopPrank();

        vm.warp(block.timestamp + 1800); // next epoch: rewards claimable
        assertGt(bribe.earned(tokenId, address(token0)), 0);

        address[] memory bribes = new address[](1); bribes[0] = address(bribe);
        address[][] memory toks = new address[][](1); toks[0] = new address[](1); toks[0][0] = address(token0);
        vm.prank(alice); // original owner claims through GaugeManager (allowed by the AVM branch)
        gm.claimBribes(bribes, toks, tokenId);

        assertEq(token0.balanceOf(alice), 0, "voter got nothing");
        assertEq(token0.balanceOf(escrow), 1000e18, "all bribes sent to the AutoVotingEscrow");
        // AutoVotingEscrow has no ERC20 withdrawal function: the bribe is stuck.
        assertEq(bribe.earned(tokenId, address(token0)), 0);
    }

    function test_A06_claimManySendsExpiredAVMLockRebaseToEscrow() public {
        address escrow = ve.ownerOf(tokenId);
        // rebase emissions arrive at the distributor and are checkpointed
        vm.warp(block.timestamp + 1800);
        black.mint(address(rd), 100e18);
        rd.checkpoint_token();
        vm.warp(block.timestamp + 1800);
        black.mint(address(rd), 100e18);
        rd.checkpoint_token();
        // lock expires (alice's lock end = 4 epochs)
        vm.warp(block.timestamp + 5 * 1800);
        rd.checkpoint_token();
        { (, uint256 lend,,) = ve.locked(tokenId); assertLt(lend, block.timestamp); }
        uint256 c = rd.claimable(tokenId);
        assertGt(c, 0);

        uint256[] memory ids = new uint256[](1); ids[0] = tokenId;
        vm.prank(address(0xBAD)); // anyone
        rd.claim_many(ids);

        assertEq(black.balanceOf(alice), 900e18, "alice received nothing");
        assertEq(black.balanceOf(escrow), c, "rebase sent to AutoVotingEscrow, which cannot release ERC20");
    }

    function test_A06_control_claimRoutesToOriginalOwner() public {
        vm.warp(block.timestamp + 1800);
        black.mint(address(rd), 100e18);
        rd.checkpoint_token();
        vm.warp(block.timestamp + 1800);
        black.mint(address(rd), 100e18);
        rd.checkpoint_token();
        vm.warp(block.timestamp + 5 * 1800);
        rd.checkpoint_token();
        uint256 c = rd.claimable(tokenId);
        rd.claim(tokenId);
        assertEq(black.balanceOf(alice), 900e18 + c, "sibling claim() pays the original owner");
    }

    /// seen-low: recoverERC20AndUpdateData debits the NEXT epoch while notifyRewardAmount credits the CURRENT one
    function test_seenLow_recoverAndUpdateUnderflows() public {
        vm.startPrank(briber);
        token0.approve(address(bribe), 10e18);
        bribe.notifyRewardAmount(address(token0), 10e18);
        vm.stopPrank();
        // minter.active_period() = current epoch start (as MinterUpgradeable after update_period)
        vm.mockCall(bribe.minter(), abi.encodeWithSignature("active_period()"), abi.encode(block.timestamp - (block.timestamp % 1800)));
        assertEq(bribe.tokenRewardsPerEpoch(address(token0), block.timestamp - (block.timestamp % 1800)), 10e18);
        vm.expectRevert(stdError.arithmeticError);
        bribe.recoverERC20AndUpdateData(address(token0), 1e18); // test contract is the bribe owner
    }
}
