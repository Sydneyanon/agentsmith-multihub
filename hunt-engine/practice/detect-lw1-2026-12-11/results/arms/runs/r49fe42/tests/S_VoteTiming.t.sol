// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./BaseC.sol";
import {Bribe} from "contracts/Bribes.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

contract TokC is ERC20 {
    constructor() ERC20("T", "T") { _mint(msg.sender, 1e30); }
}

contract VoterGMRouter {
    address public intB;
    address public extB;
    address public minter;
    constructor(address _m) { minter = _m; }
    function setBribes(address i, address e) external { intB = i; extB = e; }
    function isGaugeAliveForPool(address) external pure returns (bool) { return true; }
    function fetchInternalBribeFromPool(address) external view returns (address) { return intB; }
    function fetchExternalBribeFromPool(address) external view returns (address) { return extB; }
}

/// Seen-low evidence for lens C (vote state over time).
contract S_VoteTiming is BaseC {
    VoterGMRouter internal router;
    Bribe internal ib;
    Bribe internal eb;
    TokC internal t0;
    TokC internal t1;
    address internal pool = address(0x9001);

    function setUp() public {
        _deployCore(1_000_000e18, 1_000_000e18);
        t0 = new TokC();
        t1 = new TokC();
        router = new VoterGMRouter(address(minter));
        ib = new Bribe(admin, address(voter), address(gm), address(0xBF), address(dummy), address(t0), address(t1), "int");
        eb = new Bribe(admin, address(voter), address(gm), address(0xBF), address(dummy), address(t0), address(t1), "ext");
        router.setBribes(address(ib), address(eb));
        voter.setGaugeManager(address(router));
        vm.prank(alice);
        black.approve(address(ve), type(uint256).max);
        vm.prank(bob);
        black.approve(address(ve), type(uint256).max);
    }

    function _vote(address who, uint256 id) internal {
        address[] memory p = new address[](1);
        p[0] = pool;
        uint256[] memory w = new uint256[](1);
        w[0] = 1;
        vm.roll(block.number + 1);
        vm.prank(who);
        voter.vote(id, p, w);
    }

    /// expired lock keeps its full vote weight (gauge emissions + bribes) forever; third parties cannot poke it
    function test_S_expiredLockKeepsVotes() public {
        vm.prank(alice);
        uint256 id = ve.create_lock(100_000e18, 3 * WEEK, false);
        vm.warp(BlackTimeLibrary.epochNext(block.timestamp) + 400);
        _vote(alice, id);
        uint256 w0 = voter.weights(pool);
        assertGt(w0, 0);

        // lock expires; several epochs pass
        for (uint256 i = 0; i < 5; i++) _toNextEpoch();
        vm.warp(block.timestamp + 400);
        assertEq(ve.balanceOfNFT(id), 0, "no voting power left");
        assertEq(voter.weights(pool), w0, "pool weight unchanged");
        assertEq(voter.totalWeight(), w0);

        vm.prank(carol);
        vm.expectRevert(bytes("NAO||VE"));
        voter.poke(id);
        vm.prank(carol);
        vm.expectRevert(bytes("EXP"));
        ve.deposit_for(id, 1);

        // a bribe posted now goes 100% to the expired lock
        t0.approve(address(eb), 1000e18);
        eb.notifyRewardAmount(address(t0), 1000e18);
        _toNextEpoch();
        assertApproxEqAbs(eb.earned(id, address(t0)), 1000e18, 1, "zero-power lock earns full bribe");
    }

    /// any VE action that pokes a voted lock reverts during the first NO_VOTING_WINDOW of each epoch
    function test_S_pokeWindowBlocksVeActions() public {
        vm.prank(alice);
        uint256 id = ve.create_lock(100_000e18, 4 * 365 days, false);
        vm.warp(BlackTimeLibrary.epochNext(block.timestamp) + 400);
        _vote(alice, id);
        _toNextEpoch(); // epochStart + 1: inside the no-voting window
        vm.prank(bob);
        vm.expectRevert(bytes("DW"));
        ve.deposit_for(id, 1e18); // RewardsDistributor.claim uses this path for live locks
        vm.prank(alice);
        vm.expectRevert(bytes("DW"));
        ve.increase_amount(id, 1e18);
        vm.warp(block.timestamp + 400);
        vm.prank(bob);
        ve.deposit_for(id, 1e18);
    }
}
