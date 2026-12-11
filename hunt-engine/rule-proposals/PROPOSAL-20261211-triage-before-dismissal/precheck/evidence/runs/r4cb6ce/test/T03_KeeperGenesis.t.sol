// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./GenesisBase.sol";

/// Items: rdb89bd-s01 (keeper pre-emption), r49fe42-d03 (pool left PRE_LISTING), rdb89bd-d04 (stale supplyIndex),
/// r4cb6ce-d02 + r49fe42-d02 (genesis depositors' userRewardPerTokenPaid = 0), rcc1ef3-s01 (pair pre-creation + 1 wei)
contract T03_KeeperGenesis is GenesisBase {
    address owner_ = address(0x0E);
    address dep = address(0xD0);
    address bob = address(0xB0B);
    address att = address(0xA77);
    TToken nat;
    address gp;

    function setUp() public {
        _deployCore();
        _deployGenesis();
        nat = new TToken("Native", "NAT", 18);
        gp = _proposeGenesis(nat, owner_, 1_000_000e18, 100_000e6);
        gpm.approveGenesisPool(address(nat));
        assertEq(TGP(gp).poolStatus(), PRE_LISTING);
    }

    // ---------------------------------------------------------------- control
    function test_control_flipPromotesFundedPool() public {
        _depositFunding(gp, dep, 100_000e6);
        vm.warp(T0 + WEEK + 1);
        _keeperFlip();
        assertEq(TGP(gp).poolStatus(), PRE_LAUNCH);
    }

    // ------------------------------------------- rdb89bd-s01 + r49fe42-d03
    /// Anyone calling the public Minter.update_period (or GaugeManager.distribute*) at the flip makes the keeper's
    /// performUpkeep revert for the whole epoch, so checkAtEpochFlip is skipped. A fully funded genesis pool whose
    /// last-epoch flip is skipped is never promoted and its deposits stay locked until governance rejects it.
    function test_rdb_s01_r49_d03_preemptedFlipStrandsGenesis() public {
        _depositFunding(gp, dep, 100_000e6); // fully funded before its last epoch
        vm.warp(T0 + WEEK + 1);
        vm.prank(att);
        minter.update_period(); // permissionless
        vm.prank(keeper);
        vm.expectRevert(bytes("condition not met"));
        ec.performUpkeep("");
        assertEq(TGP(gp).poolStatus(), PRE_LISTING, "not promoted at its last-epoch flip");

        // no deposit can promote it (fully allocated)
        usdc.mint(bob, 1e6);
        vm.startPrank(bob);
        usdc.approve(gp, 1e6);
        vm.expectRevert(bytes("ZV"));
        gpm.depositToken(gp, 1e6);
        vm.stopPrank();

        vm.warp(T0 + 2 * WEEK - 600 + 1);
        _preUpkeep();
        assertEq(TGP(gp).poolStatus(), PRE_LISTING);
        for (uint i = 0; i < 4; i++) {
            _nextEpoch(1);
            _keeperFlip();
            assertEq(TGP(gp).poolStatus(), PRE_LISTING, "stuck in PRE_LISTING");
        }
        vm.prank(dep);
        vm.expectRevert(bytes("INS"));
        TGP(gp).claimDeposits();
        assertEq(usdc.balanceOf(gp), 100_000e6, "depositor funds held by the pool");
        // only governance can free them (admin recovery), and the sale is lost
        gpm.rejectGenesisPool(address(nat));
        vm.prank(dep);
        TGP(gp).claimDeposits();
        assertEq(usdc.balanceOf(dep), 100_000e6);
    }

    // ---------------------------------------------------------------- rdb89bd-d04
    /// A zero-weight gauge skipped by a partial distribution keeps a stale supplyIndex; a vote cast afterwards is
    /// paid the skipped epoch's index increment, taking other gauges' emission.
    function test_rdb_d04_staleSupplyIndexOverpays() public {
        address p1 = _pairWithLiquidity(address(usdc), address(weth), 1e12, 1e24, address(this));
        (address g1,,) = gm.createGauge(p1, 0);
        TToken tk = new TToken("Other", "OTH", 18);
        _wl(address(tk), false);
        address p2 = _pairWithLiquidity(address(usdc), address(tk), 1e12, 1e24, address(this));
        (address g2,,) = gm.createGauge(p2, 0);

        uint b = _lock(bob, 1000e18);
        vm.warp(block.timestamp + 400);
        _vote1(bob, b, p1);
        vm.warp(T0 + WEEK + 1);
        _keeperFlip(); // normal: g2 index synced

        // epoch 2: attacker distributes only g1; keeper is locked out; g2 stays stale
        vm.warp(T0 + 2 * WEEK + 1);
        address[] memory only1 = new address[](1); only1[0] = g1;
        vm.prank(att);
        gm.distribute(only1);
        vm.prank(keeper);
        vm.expectRevert(bytes("condition not met"));
        ec.performUpkeep("");

        uint a = _lock(att, 100e18); // a small vote
        vm.warp(block.timestamp + 400);
        _vote1(att, a, p2);

        // epoch 3
        vm.warp(T0 + 3 * WEEK + 1);
        minter.update_period();
        uint pot = black.balanceOf(address(gm));
        uint wa = voter.weights(p2);
        uint wb = voter.weights(p1);
        uint fair2 = pot * wa / (wa + wb);
        address[] memory only2 = new address[](1); only2[0] = g2;
        uint g2Before = black.balanceOf(g2);
        gm.distribute(only2);
        uint got2 = black.balanceOf(g2) - g2Before;
        emit log_named_uint("pot", pot);
        emit log_named_uint("fair share g2", fair2);
        emit log_named_uint("paid to g2", got2);
        assertGt(got2, fair2 * 3 / 2, "g2 paid far more than its share");
        // the remaining gauge can no longer be paid
        vm.expectRevert();
        gm.distribute(only1);
    }

    // ---------------------------------------------------- r4cb6ce-d02 + r49fe42-d02
    /// Emission that reaches the genesis gauge before launch (flip pre-empted) is credited again to genesis
    /// balances, because depositsForGenesis never checkpoints them (userRewardPerTokenPaid = 0).
    function test_r4cb_d02_genesisRetroactiveRewards() public {
        _depositFunding(gp, dep, 100_000e6);
        vm.warp(T0 + WEEK + 1);
        _keeperFlip();
        assertEq(TGP(gp).poolStatus(), PRE_LAUNCH);
        GLP memory lp = TGP(gp).getLiquidityPoolInfo();
        TGauge gg = TGauge(lp.gaugeAddress);

        // a voter supports the new gauge; an outside LP (holding native tokens) stakes before launch
        uint b = _lock(bob, 1000e18);
        vm.warp(block.timestamp + 400);
        _vote1(bob, b, lp.pairAddress);
        address o = address(0x0B5);
        nat.mint(lp.pairAddress, 100_000e18);
        usdc.mint(lp.pairAddress, 10_000e6);
        uint oLp = TPair(lp.pairAddress).mint(o);
        vm.startPrank(o);
        TPair(lp.pairAddress).approve(address(gg), oLp);
        gg.deposit(oLp);
        vm.stopPrank();

        vm.warp(T0 + 2 * WEEK - 600 + 1);
        _preUpkeep();
        assertEq(TGP(gp).poolStatus(), PRE_LAUNCH_DEPOSIT_DISABLED);

        // flip: a distribution call lands first; the keeper (and the launch) is skipped this epoch
        vm.warp(T0 + 2 * WEEK + 1);
        address[] memory one = new address[](1); one[0] = address(gg);
        gm.distribute(one);
        vm.prank(keeper);
        vm.expectRevert(bytes("condition not met"));
        ec.performUpkeep("");

        // next flip: launch happens
        vm.warp(T0 + 3 * WEEK + 1);
        uint preLaunchPaid = black.balanceOf(address(gg)); // all emission the gauge ever received
        uint oEarned = gg.earned(o);
        assertGt(oEarned, preLaunchPaid * 99 / 100, "outside LP (only staker) earned the pre-launch emission");
        _keeperFlip();
        assertEq(TGP(gp).poolStatus(), LAUNCH);
        assertEq(gg.userRewardPerTokenPaid(dep), 0, "depositor never checkpointed");
        uint dEarned = gg.earned(dep);
        uint ownEarned = gg.earned(owner_);
        emit log_named_uint("pre-launch emission in gauge", preLaunchPaid);
        emit log_named_uint("outside LP earned", oEarned);
        emit log_named_uint("genesis depositor earned at launch", dEarned);
        emit log_named_uint("token owner earned at launch", ownEarned);
        assertGt(dEarned, 0, "depositor credited for time before it existed");
        assertGt(oEarned + dEarned + ownEarned, preLaunchPaid, "credited rewards exceed what was emitted");
    }

    // ---------------------------------------------------------------- rcc1ef3-s01
    /// Anyone can pre-create the genesis pair (both flavours), donate 1 wei of the funding token and sync:
    /// the balance check then blocks the genesis for that native/funding token pair permanently.
    function test_rcc_s01_pairPrecreationBlocksGenesis() public {
        TToken nat2 = new TToken("Native2", "NT2", 18);
        vm.startPrank(att);
        address pv = pf.createPair(address(nat2), address(usdc), false);
        address ps = pf.createPair(address(nat2), address(usdc), true);
        usdc.mint(att, 2);
        usdc.transfer(pv, 1);
        usdc.transfer(ps, 1);
        TPair(pv).sync();
        TPair(ps).sync();
        vm.stopPrank();
        // skim cannot remove a synced balance
        TPair(pv).skim(address(this));
        assertEq(usdc.balanceOf(pv), 1);

        address o2 = address(0x0E2);
        gpm.whiteListUserAndToken(o2, address(nat2));
        nat2.mint(o2, 1_000_000e18);
        for (uint i = 0; i < 2; i++) {
            GInfo memory info = GInfo({
                tokenOwner: o2, nativeToken: address(nat2), fundingToken: address(usdc), stable: i == 1,
                duration: 2 * WEEK, threshold: 5000, supplyPercent: 10000, startPrice: 1,
                startTime: T.epochStart(block.timestamp), maturityTime: 0
            });
            GAlloc memory al = GAlloc(1_000_000e18, 100_000e6, 0, 0, 0);
            vm.startPrank(o2);
            nat2.approve(address(gpm), 1_000_000e18);
            vm.expectRevert(bytes("!ZV"));
            gpm.depositNativeToken(address(nat2), 0, info, al);
            vm.stopPrank();
        }
    }

    /// rcc1ef3-s01 (approval variant): a pool already holding the native tokens cannot be approved.
    function test_rcc_s01_approvalBlocked() public {
        TToken nat3 = new TToken("Native3", "NT3", 18);
        address gp3 = _proposeGenesis(nat3, address(0x0E3), 1_000_000e18, 100_000e6);
        vm.startPrank(att);
        address pv = pf.createPair(address(nat3), address(usdc), false);
        usdc.mint(att, 1);
        usdc.transfer(pv, 1);
        TPair(pv).sync();
        vm.stopPrank();
        vm.expectRevert(bytes("!ZV"));
        gpm.approveGenesisPool(address(nat3));
        assertEq(TGP(gp3).poolStatus(), NATIVE_TOKEN_DEPOSITED);
        assertEq(nat3.balanceOf(gp3), 1_000_000e18, "native held until governance rejects");
    }
}
