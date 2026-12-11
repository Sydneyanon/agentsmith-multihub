// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./GenesisBase.sol";

contract MockAuction {
    function getNativeTokenAmount(uint256 d) external pure returns (uint256) { return d * 1e13; }
    function getFundingTokenAmount(uint256 n) external pure returns (uint256) { return n / 1e13; }
    function purchased(uint256) external {}
    function getNativePrice() external pure returns (uint256) { return 1; }
}

/// stand-in for RouterV2.addLiquidity on an empty pair: pulls both tokens and mints sqrt(a*b)-1000 LP
contract MockRouter {
    TToken public lp;
    constructor(TToken _lp) { lp = _lp; }
    function addLiquidity(address a, address b, bool, uint da, uint db, uint, uint, address to, uint)
        external returns (uint, uint, uint liq) {
        TToken(a).transferFrom(msg.sender, address(this), da);
        TToken(b).transferFrom(msg.sender, address(this), db);
        liq = _sqrt(da * db) - 1000;
        lp.mint(to, liq);
        return (da, db, liq);
    }
    function _sqrt(uint y) internal pure returns (uint z) {
        if (y > 3) { z = y; uint x = y / 2 + 1; while (x < z) { z = x; x = (y / x + x) / 2; } } else if (y != 0) { z = 1; }
    }
}

interface TGPool {
    function setGenesisPoolInfo(GInfo calldata, GAlloc calldata, address) external;
    function approvePool(address) external;
    function depositToken(address, uint256) external returns (bool);
    function transferIncentives(address, address, address) external;
    function launch(address, uint256) external;
    function balanceOf(address) external view returns (uint256);
    function userDeposits(address) external view returns (uint256);
    function eligbleForPreLaunchPool() external view returns (bool);
    function eligbleForDisqualify() external view returns (bool);
}
interface TRewarder {
    function setDistributionRate(uint256) external;
    function pendingReward(address) external view returns (uint256);
    function userInfo(address) external view returns (uint256, uint256);
}

/// Items: rcc1ef3-s06 / rdb89bd-s04 / r4cb6ce-s01 / r49fe42-s03 (Bribe recover epoch),
/// rcc1ef3-s05 / r4cb6ce-s05 (extra rewarder not updated on emergency withdraw), r4cb6ce-s06 (emergency maturity),
/// rcc1ef3-s03 / rcc1ef3-d03 / r4cb6ce-s04 (deductAmount rounding), rcc1ef3-s04 (depositor maturity),
/// rdb89bd-s11 (totalDeposits == 0)
contract T04_GaugeBribeGenesisUnit is GenesisBase {
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address owner_ = address(0x0E);

    function setUp() public {
        _deployCore();
    }

    // ------------------------------------------------------------- Bribe recover
    function test_bribe_recoverAndUpdateDataUnusable() public {
        address pool = _pairWithLiquidity(address(usdc), address(weth), 1e12, 1e24, address(this));
        (address gauge,,) = gm.createGauge(pool, 0);
        TBribe ext = TBribe(gm.external_bribes(gauge));
        uint id = _lock(alice, 1000e18);
        vm.warp(block.timestamp + 400);
        _vote1(alice, id, pool);
        _nextEpoch(1);
        gm.distributeAll(); // minter.active_period == current epoch, as during normal operation
        assertEq(minter.active_period(), T.epochStart(block.timestamp));

        usdc.mint(address(this), 1000e6);
        usdc.approve(address(ext), 1000e6);
        ext.notifyRewardAmount(address(usdc), 1000e6);
        assertEq(ext.tokenRewardsPerEpoch(address(usdc), T.epochStart(block.timestamp)), 1000e6);

        // owner (this = blackTeamMultisig) tries to recover part of a mistaken bribe with bookkeeping
        vm.expectRevert(stdError.arithmeticError);
        ext.recoverERC20AndUpdateData(address(usdc), 100e6);

        // the only other path leaves the epoch entry untouched, so the voter's claim fails afterwards
        ext.emergencyRecoverERC20(address(usdc), 100e6);
        _nextEpoch(400);
        assertEq(ext.earned(id, address(usdc)), 1000e6, "voter still credited with the recovered amount");
        address[] memory bribes = new address[](1); bribes[0] = address(ext);
        address[][] memory toks = new address[][](1); toks[0] = new address[](1); toks[0][0] = address(usdc);
        vm.prank(alice);
        vm.expectRevert(bytes("ERC20: transfer amount exceeds balance"));
        gm.claimBribes(bribes, toks, id);
    }

    // --------------------------------------------- extra rewarder / emergency
    function _plainGauge(TToken lp) internal returns (TGauge g) {
        g = TGauge(deployCode("GaugeV2.sol:GaugeV2", abi.encode(address(black), address(ve), address(lp), address(this),
            address(0xB1), address(0xB2), false, address(this))));
    }

    function test_extraRewarder_staleAfterEmergencyWithdraw() public {
        TToken lp = new TToken("LP", "LP", 18);
        TGauge g = _plainGauge(lp);
        TToken rt = new TToken("Extra", "EXT", 18);
        address rew = deployCode("GaugeExtraRewarder.sol:GaugeExtraRewarder", abi.encode(address(rt), address(g)));
        g.setGaugeRewarder(rew);
        rt.mint(rew, 1800e18);
        TRewarder(rew).setDistributionRate(1800e18); // 1e18 per second for one epoch

        lp.mint(alice, 100e18); lp.mint(bob, 100e18);
        vm.startPrank(alice); lp.approve(address(g), 100e18); g.deposit(100e18); vm.stopPrank();
        vm.startPrank(bob); lp.approve(address(g), 100e18); g.deposit(100e18); vm.stopPrank();

        g.activateEmergencyMode(); // emergency council / owner
        vm.prank(alice);
        g.emergencyWithdraw();
        (uint amtA,) = TRewarder(rew).userInfo(alice);
        assertEq(amtA, 100e18, "rewarder still records alice's old balance");

        vm.warp(block.timestamp + WEEK);
        uint pa = TRewarder(rew).pendingReward(alice);
        uint pb = TRewarder(rew).pendingReward(bob);
        emit log_named_uint("alice (0 staked) pending", pa);
        emit log_named_uint("bob (100 staked) pending", pb);
        assertGt(pa + pb, rt.balanceOf(rew), "promised more than funded");

        vm.prank(alice);
        g.getReward(); // allowed in emergency; pays the phantom balance
        assertGt(rt.balanceOf(alice), 1700e18, "alice took the extra rewards without stake");
        vm.prank(bob);
        vm.expectRevert(bytes("ERC20: transfer amount exceeds balance"));
        g.getReward(); // bob, the only staker, cannot claim (also blocks his main reward claim)
    }

    // ------------------------------------------------------------- genesis unit setup
    TToken nat;
    TToken lpT;
    MockRouter mr;
    address gpool;
    TGauge gg;

    function _genesisLaunched(uint depA, uint depB) internal {
        nat = new TToken("Native", "NAT", 18);
        lpT = new TToken("LP", "LP", 18);
        mr = new MockRouter(lpT);
        MockAuction au = new MockAuction();
        gpool = deployCode("GenesisPool.sol:GenesisPool", abi.encode(address(this), th, owner_, address(nat), address(usdc)));
        GInfo memory info = GInfo({
            tokenOwner: owner_, nativeToken: address(nat), fundingToken: address(usdc), stable: false,
            duration: 2 * WEEK, threshold: 5000, supplyPercent: 10000, startPrice: 1,
            startTime: T.epochStart(block.timestamp), maturityTime: 0
        });
        TGPool(gpool).setGenesisPoolInfo(info, GAlloc(1_000_000e18, 100_000e6, 0, 0, 0), address(au));
        nat.mint(gpool, 1_000_000e18);
        TGPool(gpool).approvePool(address(lpT));
        gg = TGauge(deployCode("GaugeV2.sol:GaugeV2", abi.encode(address(black), address(ve), address(lpT), address(this),
            address(0xB1), address(0xB2), false, address(this))));
        if (depA > 0) _dep(alice, depA);
        if (depB > 0) _dep(bob, depB);
        TGPool(gpool).transferIncentives(address(gg), address(0xB2), address(0xB1));
        gg.setGenesisPool(gpool);
        TGPool(gpool).launch(address(mr), 2 days);
    }

    function _dep(address u, uint a) internal {
        usdc.mint(u, a);
        vm.prank(u);
        usdc.approve(gpool, a);
        TGPool(gpool).depositToken(u, a);
    }

    /// rcc1ef3-s03 / rcc1ef3-d03 / r4cb6ce-s04: small withdrawals deduct 0 deposits, but the gain is dust.
    function test_genesis_deductRoundingDust() public {
        _genesisLaunched(50_000e6, 50_000e6);
        uint balA = gg.balanceOf(alice);
        uint depA = TGPool(gpool).userDeposits(alice);
        uint totalLp = lpT.balanceOf(address(gg));
        uint maxFree = (totalLp / 2) / 100_000e6; // LP wei per funding wei
        emit log_named_uint("LP per tx without deduction", maxFree);
        vm.prank(alice);
        gg.withdraw(maxFree);
        assertEq(TGPool(gpool).userDeposits(alice), depA, "deposit not reduced");
        assertEq(gg.balanceOf(alice), balA, "balance unchanged after withdrawing LP");
        // value of the free LP: pool holds 1e24 native + 1e11 funding (~ 2 x 100k USD) for totalLp
        uint usdMicro = maxFree * 200_000e6 / totalLp; // in funding-token wei (1e-6 USD)
        emit log_named_uint("value per call (USDC wei)", usdMicro);
        assertLe(usdMicro, 2, "at most ~2e-6 USD per call");
    }

    /// rcc1ef3-s04: depositors have no maturity lock; only the token owner does (documented).
    function test_genesis_depositorNoMaturity() public {
        _genesisLaunched(50_000e6, 50_000e6);
        assertEq(gg.maturityTime(alice), 0);
        assertGt(gg.maturityTime(owner_), block.timestamp);
        uint b = gg.balanceOf(alice);
        vm.prank(alice);
        gg.withdraw(b);
        assertEq(lpT.balanceOf(alice), b);
        vm.prank(owner_);
        vm.expectRevert(bytes("!MATURE"));
        gg.withdraw(1e18);
    }

    /// r4cb6ce-s06: in emergency mode the owner exits before maturity (same as emergencyWithdraw).
    function test_genesis_emergencyBypassesMaturity() public {
        _genesisLaunched(50_000e6, 50_000e6);
        gg.activateEmergencyMode();
        uint ob = gg.balanceOf(owner_);
        vm.prank(owner_);
        gg.emergencyWithdrawAmount(ob);
        assertEq(lpT.balanceOf(owner_), ob);
        assertLt(block.timestamp, gg.maturityTime(owner_));
    }

    /// rdb89bd-s11: GenesisPool.balanceOf divides by totalDeposits; with zero deposits a pool is not eligible
    /// for pre-launch under the enforced threshold, so a launch with zero deposits does not happen.
    function test_genesis_zeroDeposits() public {
        nat = new TToken("Native", "NAT", 18);
        MockAuction au = new MockAuction();
        gpool = deployCode("GenesisPool.sol:GenesisPool", abi.encode(address(this), th, owner_, address(nat), address(usdc)));
        GInfo memory info = GInfo({
            tokenOwner: owner_, nativeToken: address(nat), fundingToken: address(usdc), stable: false,
            duration: 2 * WEEK, threshold: 5000, supplyPercent: 10000, startPrice: 1,
            startTime: T.epochStart(block.timestamp), maturityTime: 0
        });
        TGPool(gpool).setGenesisPoolInfo(info, GAlloc(1_000_000e18, 100_000e6, 0, 0, 0), address(au));
        TGPool(gpool).approvePool(address(0x1234));
        vm.expectRevert(stdError.divisionError);
        TGPool(gpool).balanceOf(alice);
        vm.warp(T.epochStart(block.timestamp) + WEEK + 1); // last epoch
        assertFalse(TGPool(gpool).eligbleForPreLaunchPool(), "zero deposits never eligible");
        assertTrue(TGPool(gpool).eligbleForDisqualify(), "it is disqualified instead");
    }
}
