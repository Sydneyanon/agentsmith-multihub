// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./TriageBase.sol";

/// Items: r49fe42-s01 (expired lock keeps votes), rcc1ef3-s11 + r49fe42-s02 (claim reverts in DW window),
/// rdb89bd-s07 + r49fe42-s11 (claim at end == now), rdb89bd-s08 (balanceOfNFT 0 in transfer block),
/// rcc1ef3-s10 + rdb89bd-s14 (merge into smNFT leaves supply unchanged)
contract T02_VoteVe is TriageBase {
    address pool;
    address gauge;
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);

    function setUp() public {
        _deployCore();
        pool = _pairWithLiquidity(address(usdc), address(weth), 1e12, 1e24, address(this));
        (gauge,,) = gm.createGauge(pool, 0);
    }

    /// r49fe42-s01: a lock that has expired (zero voting power) keeps its pool weight and its bribe share
    /// in every later epoch; nobody else can poke or reset it.
    function test_r49_s01_expiredLockKeepsVotesAndBribes() public {
        uint a = _lockDur(alice, 1_000_000e18, 3 * WEEK); // short lock
        uint b = _lock(bob, 100e18);                     // max lock
        vm.warp(block.timestamp + 400);
        _vote1(alice, a, pool);
        _vote1(bob, b, pool);
        uint wA = voter.votes(a, pool);
        uint wB = voter.votes(b, pool);
        assertGt(wA, 0);

        // move well past alice's lock end
        for (uint i = 0; i < 5; i++) { _nextEpoch(400); }
        (, uint endA,,) = ve.locked(a);
        assertLt(endA, block.timestamp, "alice expired");
        assertEq(ve.balanceOfNFT(a), 0, "alice has no voting power");
        assertEq(voter.votes(a, pool), wA, "stale vote kept");
        assertEq(voter.weights(pool), wA + wB);

        // a third party cannot refresh it
        vm.prank(bob);
        vm.expectRevert(bytes("NAO||VE"));
        voter.poke(a);
        black.approve(address(ve), 1);
        vm.expectRevert(bytes("EXP"));
        ve.deposit_for(a, 1);

        // bribes posted now are shared with the expired lock
        address ext = gm.external_bribes(gauge);
        usdc.mint(address(this), 1000e6);
        usdc.approve(ext, 1000e6);
        TBribe(ext).notifyRewardAmount(address(usdc), 1000e6);
        _nextEpoch(400);
        uint ea = TBribe(ext).earned(a, address(usdc));
        uint eb = TBribe(ext).earned(b, address(usdc));
        emit log_named_uint("expired lock bribe", ea);
        emit log_named_uint("live lock bribe", eb);
        assertGt(ea, 0, "expired lock earns bribes");
        address[] memory bribes = new address[](1); bribes[0] = ext;
        address[][] memory toks = new address[][](1); toks[0] = new address[](1); toks[0][0] = address(usdc);
        vm.prank(alice);
        gm.claimBribes(bribes, toks, a);
        assertEq(usdc.balanceOf(alice), ea, "expired lock paid out");
    }

    function _rebaseSetup() internal returns (uint a) {
        a = _lock(alice, 1000e18);
        vm.warp(block.timestamp + 400);
        _vote1(alice, a, pool);
        _nextEpoch(1);
        gm.distributeAll();
        _nextEpoch(1);
        gm.distributeAll(); // second rebase lands; previous week now claimable
    }

    /// rcc1ef3-s11 / r49fe42-s02: claim reverts for a voted lock inside the first NO_VOTING_WINDOW, works later.
    function test_rcc_s11_claimRevertsInWindowThenWorks() public {
        uint a = _rebaseSetup();
        uint c = rd.claimable(a);
        assertGt(c, 0);
        vm.expectRevert(bytes("DW"));
        rd.claim(a);
        vm.warp(block.timestamp + 300);
        (int128 amtBefore,,,) = ve.locked(a);
        rd.claim(a);
        (int128 amtAfter,,,) = ve.locked(a);
        assertEq(uint(int256(amtAfter - amtBefore)), c, "full rebase credited after window");
    }

    /// rdb89bd-s07 / r49fe42-s11: claim at block.timestamp == lock end reverts; one second later pays out.
    function test_rdb_s07_claimAtLockEnd() public {
        uint a = _lockDur(alice, 1000e18, 3 * WEEK);
        (, uint end,,) = ve.locked(a);
        _nextEpoch(1);
        gm.distributeAll();
        _nextEpoch(1);
        gm.distributeAll();
        vm.warp(end);
        uint c = rd.claimable(a);
        assertGt(c, 0);
        vm.expectRevert(bytes("EXP"));
        rd.claim(a);
        vm.warp(end + 1);
        uint before = black.balanceOf(alice);
        rd.claim(a);
        assertEq(black.balanceOf(alice) - before, c, "paid to owner one second later");
    }

    /// rdb89bd-s08: voting in the block of an ownership change reverts (balanceOfNFT == 0); next block works.
    function test_rdb_s08_voteSameBlockAsTransfer() public {
        uint a = _lock(alice, 1000e18);
        vm.warp(block.timestamp + 400);
        vm.prank(alice);
        ve.transferFrom(alice, carol, a);
        address[] memory p = new address[](1); p[0] = pool;
        uint[] memory w = new uint[](1); w[0] = 100;
        vm.prank(carol);
        vm.expectRevert(bytes("ZV"));
        voter.vote(a, p, w);
        vm.roll(block.number + 1);
        vm.prank(carol);
        voter.vote(a, p, w);
        assertGt(voter.votes(a, pool), 0);
    }

    /// rcc1ef3-s10 / rdb89bd-s14: merge of a normal lock into an smNFT burns the BLACK but leaves `supply`.
    function test_rcc_s10_mergeIntoSmNftSupply() public {
        uint a = _lock(alice, 100e18);
        black.transfer(alice, 200e18);
        vm.startPrank(alice);
        black.approve(address(ve), 200e18);
        uint sm = ve.create_lock(200e18, T.MAXTIME, true); // smNFT: burned, but counted in supply
        vm.stopPrank();
        assertEq(ve.supply(), 300e18, "supply counts smNFT principal although it was burned");
        assertEq(black.balanceOf(address(ve)), 100e18);
        vm.prank(alice);
        ve.merge(a, sm);
        assertEq(black.balanceOf(address(ve)), 0, "normal principal burned");
        assertEq(ve.supply(), 300e18, "supply unchanged: same convention as create_lock(smNFT)");
        assertEq(ve.smNFTBalance(), 300e18);
    }
}
