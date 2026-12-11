// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {Bribe} from "contracts/Bribes.sol";
import {AutoVotingEscrowManager} from "contracts/AVM/AutoVotingEscrowManager.sol";
import {IAutoVotingEscrow} from "contracts/AVM/interfaces/IAutoVotingEscrow.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract TokC5 is ERC20 {
    constructor() ERC20("T", "T") { _mint(msg.sender, 1e30); }
}

contract VoterGMRouter5 {
    address public intB;
    address public extB;
    function setBribes(address i, address e) external { intB = i; extB = e; }
    function isGaugeAliveForPool(address) external pure returns (bool) { return true; }
    function fetchInternalBribeFromPool(address) external view returns (address) { return intB; }
    function fetchExternalBribeFromPool(address) external view returns (address) { return extB; }
}

contract PoolStrat {
    address public p;
    constructor(address _p) { p = _p; }
    function getTopNPools() external view returns (address[] memory a) { a = new address[](1); a[0] = p; }
    function getVoteWeights() external pure returns (uint256[] memory w) { w = new uint256[](1); w[0] = 1; }
    function setTopN() external {}
}

/// C-05: Bribe.getReward pays `ownerOf(tokenId)` unless that owner equals `avm` (the AutoVotingEscrowManager
/// stored in VotingEscrow). AVM locks are held by the per-batch AutoVotingEscrow child contracts, never by the
/// manager, so the swap to the original owner never happens: bribe/fee rewards of AVM locks are sent to the
/// AutoVotingEscrow child, which has no function to move ERC20 out. GaugeManager.claimBribes explicitly lets the
/// original owner claim for an AVM lock, so the designed claim path burns the user's rewards.
contract C05_AVMBribeRecipient is BaseC {
    AutoVotingEscrowManager internal mgr;
    VoterGMRouter5 internal router;
    Bribe internal eb;
    Bribe internal ib;
    TokC5 internal t0;
    TokC5 internal t1;
    address internal pool = address(0x9001);

    function setUp() public {
        _deployCore(1_000_000e18, 1_000_000e18);
        t0 = new TokC5();
        t1 = new TokC5();
        mgr = new AutoVotingEscrowManager();
        mgr.initialize(address(ve), address(voter), address(rd));
        PoolStrat ps = new PoolStrat(pool);
        mgr.setTopPoolsStrategy(address(ps));
        mgr.setVoteWeightStrategy(address(ps));
        ve.setAVM(address(mgr));
        voter.setAVM();
        gm.setAVM(address(mgr));

        router = new VoterGMRouter5();
        // bribes are bound to the real GaugeManager (only it may call getReward)
        ib = new Bribe(admin, address(voter), address(gm), address(0xBF), address(dummy), address(t0), address(t1), "int");
        eb = new Bribe(admin, address(voter), address(gm), address(0xBF), address(dummy), address(t0), address(t1), "ext");
        router.setBribes(address(ib), address(eb));
        voter.setGaugeManager(address(router));
    }

    function test_C05_avmLockBribesSentToAutoVotingEscrow() public {
        vm.startPrank(alice);
        black.approve(address(ve), type(uint256).max);
        uint256 id = ve.create_lock(100_000e18, 4 * 365 days, false);
        vm.roll(block.number + 1);
        ve.approve(address(mgr), id);
        mgr.enableAutoVoting(id);
        vm.stopPrank();
        IAutoVotingEscrow child = mgr.getAVMs()[0];
        assertEq(ve.ownerOf(id), address(child), "lock held by AVM child");
        assertEq(mgr.getOriginalOwner(id), alice);

        // AVM votes in the last window of the epoch (executor = deployer)
        vm.warp(BlackTimeLibrary.epochVoteEnd(block.timestamp) + 10);
        vm.roll(block.number + 1);
        mgr.performLockAction(0, 0, 1, true);
        assertGt(voter.weights(pool), 0, "AVM vote recorded");

        // a briber pays this epoch's voters
        t0.approve(address(eb), 1000e18);
        eb.notifyRewardAmount(address(t0), 1000e18);

        _toNextEpoch();
        assertApproxEqAbs(eb.earned(id, address(t0)), 1000e18, 1, "alice's lock earned the bribe");

        // alice claims through the path GaugeManager offers to AVM original owners
        address[] memory bribes = new address[](1);
        bribes[0] = address(eb);
        address[][] memory toks = new address[][](1);
        toks[0] = new address[](1);
        toks[0][0] = address(t0);
        vm.prank(alice);
        gm.claimBribes(bribes, toks, id);

        assertEq(t0.balanceOf(alice), 0, "alice got nothing");
        assertApproxEqAbs(t0.balanceOf(address(child)), 1000e18, 1, "reward parked in AutoVotingEscrow");
        assertEq(eb.earned(id, address(t0)), 0, "claim consumed");
    }

    /// same root cause in RewardsDistributor.claim_many (claim() resolves the AVM owner, claim_many does not):
    /// any outsider can push an expired AVM lock's rebase into the AutoVotingEscrow child.
    function test_C05b_claimManySendsExpiredAvmRebaseToChild() public {
        vm.startPrank(alice);
        black.approve(address(ve), type(uint256).max);
        uint256 id = ve.create_lock(100_000e18, 4 * WEEK, false);
        vm.roll(block.number + 1);
        ve.approve(address(mgr), id);
        mgr.enableAutoVoting(id);
        vm.stopPrank();
        IAutoVotingEscrow child = mgr.getAVMs()[0];

        // emissions run; rebases accrue to the lock while it is live
        for (uint256 i = 0; i < 6; i++) {
            _toNextEpoch();
            minter.update_period();
        }
        assertEq(ve.balanceOfNFT(id), 0, "lock expired");
        uint256 owed = rd.claimable(id);
        assertGt(owed, 0, "rebase owed to alice's lock");

        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(carol);
        rd.claim_many(ids);
        assertEq(black.balanceOf(address(child)), owed, "rebase sent to AutoVotingEscrow child");
        assertEq(rd.claimable(id), 0);
    }
}
