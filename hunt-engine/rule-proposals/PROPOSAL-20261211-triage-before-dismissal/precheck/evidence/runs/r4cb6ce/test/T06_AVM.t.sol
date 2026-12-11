// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./TriageBase.sol";

contract MockStrategy {
    address[] public pools;
    uint[] public w;
    function set(address p) external { delete pools; delete w; pools.push(p); w.push(100); }
    function getTopNPools() external view returns (address[] memory) { return pools; }
    function getVoteWeights() external view returns (uint256[] memory) { return w; }
    function setTopN() external {}
}

/// tries to use GaugeManager's context when called through claimRewards(address,uint256[],bool)
contract FakeCLGauge {
    address public gm; address public token; bool public pulled;
    constructor(address _gm, address _t) { gm = _gm; token = _t; }
    function getReward(uint256, bool) external {
        (bool ok,) = token.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", gm, address(this), 1));
        pulled = ok;
    }
}
interface TGMClaimCL { function claimRewards(address, uint256[] memory, bool) external; }

/// Items: r4cb6ce-s13 (AVM originalOwner never written), rdb89bd-s09 / r49fe42-s13 (resetLocks only expired),
/// r4cb6ce-s12 (claimRewards accepts any gauge)
contract T06_AVM is TriageBase {
    address alice = address(0xA11CE);
    address pool;
    address pool2;
    address gauge;
    MockStrategy strat;

    function setUp() public {
        _deployCore();
        pool = _pairWithLiquidity(address(usdc), address(weth), 1e12, 1e24, address(this));
        (gauge,,) = gm.createGauge(pool, 0);
        TToken tk = new TToken("Other", "OTH", 18);
        _wl(address(tk), false);
        pool2 = _pairWithLiquidity(address(usdc), address(tk), 1e12, 1e24, address(this));
        gm.createGauge(pool2, 0);
        strat = new MockStrategy();
        strat.set(pool);
        avm.setTopPoolsStrategy(address(strat));
        avm.setVoteWeightStrategy(address(strat));
    }

    function _lastHour() internal {
        vm.warp(T.epochStart(block.timestamp) + WEEK - 300 + 10);
        vm.roll(block.number + 5);
    }

    /// r4cb6ce-s13: originalOwner is never recorded and the NFT sits in a child escrow, so bribes earned by an
    /// auto-voted NFT are paid to the child escrow, which cannot forward them.
    function test_r4cb_s13_avmBribesStuck() public {
        uint id = _lock(alice, 1000e18);
        vm.warp(block.timestamp + 400);
        vm.prank(alice);
        ve.approve(address(avm), id);
        vm.prank(alice);
        avm.enableAutoVoting(id);
        address child = ve.ownerOf(id);
        assertTrue(child != address(avm), "NFT held by a child escrow, not the manager");
        assertEq(avm.originalOwner(id), address(0), "originalOwner never written");
        assertEq(avm.getOriginalOwner(id), alice);

        _lastHour();
        avm.performLockAction(0, 0, 1, true);
        assertGt(voter.votes(id, pool), 0);
        _nextEpoch(400);
        address ext = gm.external_bribes(gauge);
        usdc.mint(address(this), 1000e6);
        usdc.approve(ext, 1000e6);
        TBribe(ext).notifyRewardAmount(address(usdc), 1000e6);
        _nextEpoch(400);
        uint e = TBribe(ext).earned(id, address(usdc));
        assertGt(e, 0);
        address[] memory bribes = new address[](1); bribes[0] = ext;
        address[][] memory toks = new address[][](1); toks[0] = new address[](1); toks[0][0] = address(usdc);
        vm.prank(alice);
        gm.claimBribes(bribes, toks, id);
        assertEq(usdc.balanceOf(alice), 0, "original owner receives nothing");
        assertEq(usdc.balanceOf(child), e, "bribe sent to the child escrow (no withdraw path)");
    }

    /// rdb89bd-s09 / r49fe42-s13: resetLocks skips live locks, but voteLocks re-votes them (vote() resets first);
    /// a lock with end == now cannot be met inside the last-hour window (ends are epoch aligned).
    function test_rdb_s09_resetOnlyExpiredHarmless() public {
        uint id = _lock(alice, 1000e18);
        vm.warp(block.timestamp + 400);
        vm.prank(alice);
        ve.approve(address(avm), id);
        vm.prank(alice);
        avm.enableAutoVoting(id);
        _lastHour();
        avm.performLockAction(0, 0, 1, true);
        uint w1 = voter.weights(pool);
        assertGt(w1, 0);

        _nextEpoch(400);
        strat.set(pool2);
        _lastHour();
        avm.performLockAction(0, 0, 1, false); // reset step: live lock untouched
        assertEq(voter.weights(pool), w1);
        avm.performLockAction(0, 0, 1, true);  // vote step: old votes replaced
        assertEq(voter.weights(pool), 0, "old pool cleared by vote()");
        assertGt(voter.weights(pool2), 0);

        (, uint end,,) = ve.locked(id);
        assertEq(end % WEEK, 0, "lock ends are epoch aligned");
        vm.warp(end);
        vm.expectRevert(bytes("!LH"));
        avm.performLockAction(0, 0, 1, false);
    }

    /// r4cb6ce-s12: claimRewards forwards to any address, but the callee gains nothing from GaugeManager.
    function test_r4cb_s12_claimRewardsArbitraryGauge() public {
        _nextEpoch(1);
        gm.distributeAll(); // GaugeManager now holds BLACK (no votes yet)
        assertGt(black.balanceOf(address(gm)), 0);
        FakeCLGauge f = new FakeCLGauge(address(gm), address(black));
        uint[] memory ids = new uint[](1); ids[0] = 1;
        TGMClaimCL(address(gm)).claimRewards(address(f), ids, false);
        assertFalse(f.pulled(), "no allowance: nothing can be pulled");
    }
}
