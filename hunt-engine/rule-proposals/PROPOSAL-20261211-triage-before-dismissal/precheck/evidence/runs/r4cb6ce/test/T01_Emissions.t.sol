// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./TriageBase.sol";

/// Items: r49fe42-s08 (emission stuck at totalWeight 0), rdb89bd-s10 (killGauge weight),
/// r49fe42-s10 (skipped weeks), r49fe42-s12 (pendingTeam not cleared)
contract T01_Emissions is TriageBase {
    address pool;
    address gauge;
    address pool2;
    address gauge2;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function setUp() public {
        _deployCore();
        pool = _pairWithLiquidity(address(usdc), address(weth), 1e12, 1e24, address(this));
        (gauge,,) = gm.createGauge(pool, 0);
        pool2 = _pairWithLiquidity(address(usdc), address(_tk2()), 1e12, 1e24, address(this));
        (gauge2,,) = gm.createGauge(pool2, 0);
    }

    TToken tk2;
    function _tk2() internal returns (TToken) {
        if (address(tk2) == address(0)) {
            tk2 = new TToken("Other", "OTH", 18);
            _wl(address(tk2), false);
        }
        return tk2;
    }

    /// r49fe42-s08: an epoch's gauge emission sent while totalWeight == 0 stays in GaugeManager forever.
    function test_r49_s08_emissionStuckWhenNoVotes() public {
        // first distribution happens before anybody could vote
        _nextEpoch(1);
        assertEq(voter.totalWeight(), 0);
        uint gmBefore = black.balanceOf(address(gm));
        gm.distributeAll();
        uint stuck = black.balanceOf(address(gm)) - gmBefore;
        assertGt(stuck, 1_000_000e18, "emission landed in GaugeManager");
        assertEq(gm.claimable(gauge), 0);
        assertEq(gm.claimable(gauge2), 0);

        // later epochs with votes never pay this amount out
        uint id = _lock(alice, 1000e18);
        vm.warp(block.timestamp + 400);
        _vote1(alice, id, pool);
        for (uint i = 0; i < 3; i++) {
            _nextEpoch(1);
            gm.distributeAll();
        }
        // everything sent to GaugeManager in later epochs was forwarded to gauges; the first emission is still there
        assertGe(black.balanceOf(address(gm)), stuck, "first emission still stuck");
        assertLt(black.balanceOf(address(gm)) - stuck, 1e6, "only rounding dust on top");
        emit log_named_uint("stuck BLACK (wei)", stuck);
    }

    /// rdb89bd-s10: killed gauge keeps its weight in totalWeight; its share is sent back to the minter
    /// and netted against the next mint.
    function test_rdb_s10_killGaugeShareRecycled() public {
        uint a = _lock(alice, 1000e18);
        uint b = _lock(bob, 1000e18);
        vm.warp(block.timestamp + 400);
        _vote1(alice, a, pool);
        _vote1(bob, b, pool2);
        _nextEpoch(1);
        gm.distributeAll(); // epoch 1 emission split 50/50
        gm.killGauge(gauge2);
        _nextEpoch(1);
        uint g1Before = black.balanceOf(gauge);
        uint minterBefore = black.balanceOf(address(minter));
        uint supplyBefore = black.totalSupply();
        uint weekly = minter.weekly();
        gm.distributeAll();
        uint toG1 = black.balanceOf(gauge) - g1Before;
        uint back = black.balanceOf(address(minter)) - minterBefore;
        emit log_named_uint("to alive gauge", toG1);
        emit log_named_uint("returned to minter", back);
        assertApproxEqRel(back, toG1, 1e15, "killed share returned to minter");
        // next mint is reduced by the minter's balance: nothing is lost or created
        _nextEpoch(1);
        uint sBefore = black.totalSupply();
        uint mBal = black.balanceOf(address(minter));
        uint w2 = minter.weekly();
        gm.distributeAll();
        uint minted = black.totalSupply() - sBefore;
        assertEq(minted + mBal, w2, "minted = emission - minter balance");
        supplyBefore; weekly;
    }

    /// r49fe42-s10: several skipped weeks produce a single week of emission.
    function test_r49_s10_skippedWeeksMintOnce() public {
        uint id = _lock(alice, 1000e18);
        vm.warp(block.timestamp + 400);
        _vote1(alice, id, pool);
        vm.warp(T.epochStart(block.timestamp) + 4 * WEEK + 5);
        uint s0 = black.totalSupply();
        uint w = minter.weekly();
        gm.distributeAll();
        assertEq(black.totalSupply() - s0, w, "only one week minted for 4 elapsed weeks");
        assertEq(minter.epochCount(), 1);
    }

    /// r49fe42-s12: acceptTeam leaves pendingTeam set.
    function test_r49_s12_pendingTeamNotCleared() public {
        address newTeam = address(0x7EA);
        minter.setTeam(newTeam);
        vm.prank(newTeam);
        minter.acceptTeam();
        assertEq(minter.team(), newTeam);
        assertEq(minter.pendingTeam(), newTeam, "pendingTeam not cleared");
        // the only party that can use the stale value is the team itself: no third party gains anything
        vm.prank(newTeam);
        minter.acceptTeam();
        assertEq(minter.team(), newTeam);
        // once team hands over, pendingTeam is overwritten
        vm.prank(newTeam);
        minter.setTeam(address(0xBEEF));
        assertEq(minter.pendingTeam(), address(0xBEEF));
    }
}
