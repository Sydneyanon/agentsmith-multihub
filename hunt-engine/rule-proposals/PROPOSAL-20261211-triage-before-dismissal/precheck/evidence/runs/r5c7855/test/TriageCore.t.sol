// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "./TriageBase.sol";

contract HeavyReceiveWallet {
    uint256 public received;
    WithdrawQueue wq;
    constructor(WithdrawQueue _wq) { wq = _wq; }
    function approveAndWithdraw(IERC20 ez, uint256 a) external {
        ez.approve(address(wq), a);
        wq.withdraw(a, 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE);
    }
    function claim() external { wq.claim(0); }
    // Safe-style receive that does a little bookkeeping (one SSTORE > 2300 gas)
    receive() external payable { received += msg.value; }
}

contract TriageCoreTest is TriageBase {
    receive() external payable {}

    // ---------- G1: forwardFullWithdrawalETH has no caller check ----------
    // items rfb2808-s03, rc1cb04-s05, r5c7855-s04, r32157b-s13
    function test_G1_forwardFullWithdrawalETH_anyone() public {
        dq.setFeeConfig(carol, 1000); // 10% protocol fee on rewards
        _depositETH(alice, 200 ether);
        uint256 tvl0 = _tvl();
        uint256 p0 = _price();
        uint256 carol0 = carol.balance;

        vm.prank(bob);
        dq.forwardFullWithdrawalETH{ value: 5 ether }();

        assertEq(_tvl(), tvl0 + 5 ether, "donation enters TVL");
        assertEq(dq.totalEarned(address(0)), 0, "totalEarned not updated");
        assertEq(carol.balance, carol0, "no fee taken");
        assertGt(_price(), p0, "price rises for holders");
        // Bob holds no ezETH: he only gave his own ETH away; nobody else lost anything.
        assertEq(ezETH.balanceOf(bob), 0);
    }

    // ---------- G2: mint rounding ----------
    // item rfb2808-s02
    function test_G2_mintRoundingDust() public {
        _depositETH(alice, 100 ether);
        vm.prank(carol);
        (bool ok, ) = address(dq).call{ value: 3 ether + 7 }(""); // rewards, price != 1
        assertTrue(ok);
        uint256 s0 = ezETH.totalSupply();
        uint256 t0 = _tvl();
        _depositETH(bob, 5 ether);
        uint256 bobValue = ezETH.balanceOf(bob) * _tvl() / ezETH.totalSupply();
        assertLe(bobValue, 5 ether, "rounds in protocol favour");
        assertLt(5 ether - bobValue, 1000, "loss is dust (<1000 wei)");
        s0; t0;
    }

    // ---------- G3: OperatorDelegator receive / _refundGas ----------
    // items rfb2808-s07, rc1cb04-s08, r5c7855-s01
    function test_G3_odRefundGas() public {
        address admin = address(0xAD);
        roleManager.grantRole(roleManager.NATIVE_ETH_RESTAKE_ADMIN(), admin);
        // admin does normal work that records gas debt
        vm.txGasPrice(50 gwei);
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = IERC20(IS_NATIVE);
        uint256[] memory amts = new uint256[](1);
        amts[0] = 1;
        vm.prank(admin, admin);
        od.queueWithdrawals(toks, amts);
        uint256 debt = od.adminGasSpentInWei(admin);
        assertGt(debt, 0);

        // (a) normal case: reward ETH sent in an admin-originated tx pays the debt first, rest forwarded
        uint256 dqBefore = address(dq).balance + address(wq).balance;
        vm.deal(admin, 1 ether);
        vm.prank(admin, admin);
        (bool ok, ) = address(od).call{ value: 1 ether }("");
        assertTrue(ok);
        assertEq(od.adminGasSpentInWei(admin), 0);
        assertEq(address(dq).balance + address(wq).balance - dqBefore, 1 ether - debt, "rest forwarded to DQ (and on to WQ buffer)");

        // (b) underflow: stray ETH in OD and reward smaller than debt -> that tx reverts
        vm.prank(admin, admin);
        od.queueWithdrawals(toks, amts);
        uint256 debt2 = od.adminGasSpentInWei(admin);
        vm.deal(address(od), 1 ether); // forced ETH (selfdestruct-style)
        vm.deal(admin, 1 ether);
        vm.prank(admin, admin);
        (ok, ) = address(od).call{ value: debt2 / 2 }("");
        assertFalse(ok, "reverts on remainingAmount underflow");
        // same reward from a non-admin origin goes through; nothing is lost
        vm.prank(bob, bob);
        (ok, ) = address(od).call{ value: debt2 / 2 }("");
        assertTrue(ok);
    }

    // ---------- G4: DepositQueue._refundGas pays admin gas from DQ ETH ----------
    // item r5c7855-s08
    function test_G4_dqRefundGas() public {
        _depositETH(alice, 132 ether); // 100 fills WQ buffer, 32 stays in DQ
        assertEq(address(dq).balance, 32 ether);
        vm.deal(address(dq), 33 ether); // plus 1 ETH of rewards
        uint256 tvl0 = _tvl();
        vm.txGasPrice(30 gwei);
        uint256 me0 = address(this).balance;
        dq.stakeEthFromQueue(IOperatorDelegator(address(od)), hex"01", hex"02", bytes32(0));
        uint256 refund = address(this).balance - me0;
        assertGt(refund, 0);
        assertEq(tvl0 - _tvl(), refund, "TVL drops by exactly the admin's gas refund");
        assertLt(refund, 0.01 ether, "gas-sized amount");
    }

    // ---------- G6: donation / first depositor ----------
    // item rfb2808-s09
    function test_G6_donationFirstDepositor() public {
        // Fresh deployment only (zero supply). On a live protocol supply is large.
        _depositETH(alice, 1); // attacker mints 1 wei ezETH
        vm.prank(alice);
        dq.forwardFullWithdrawalETH{ value: 10 ether }(); // donation
        _depositETH(bob, 20 ether);
        assertEq(ezETH.balanceOf(bob), 1);
        uint256 bobValue = ezETH.balanceOf(bob) * _tvl() / ezETH.totalSupply();
        assertLt(bobValue, 16 ether, "victim loses ~5 ETH on a fresh deployment");
    }

    function test_G6_donationLiveSupplyOnlyRaisesPrice() public {
        _depositETH(carol, 1000 ether); // live protocol
        uint256 p0 = _price();
        vm.prank(alice);
        dq.forwardFullWithdrawalETH{ value: 10 ether }();
        _depositETH(bob, 20 ether);
        uint256 bobValue = ezETH.balanceOf(bob) * _tvl() / ezETH.totalSupply();
        assertApproxEqAbs(bobValue, 20 ether, 1000, "no loss beyond dust with live supply");
        assertGt(_price(), p0);
    }

    // ---------- G7: sweepERC20 uses approve ----------
    // item rfb2808-s10
    function test_G7_sweepERC20Approve() public {
        _depositStETH(alice, 100 ether);
        stETH.mint(address(dq), 3 ether);
        dq.sweepERC20(IERC20(address(stETH)));
        assertEq(stETH.balanceOf(address(dq)), 0);
        assertEq(stETH.allowance(address(dq), address(rm)), 0, "allowance fully consumed");
        dq.sweepERC20(IERC20(address(stETH))); // no-op on zero balance
    }

    // ---------- G8: coolDownPeriod change is retroactive ----------
    // items rc1cb04-s01, r32157b-s03
    function test_G8_cooldownRetroactive() public {
        _depositETH(alice, 100 ether);
        vm.startPrank(alice);
        ezETH.approve(address(wq), 10 ether);
        wq.withdraw(10 ether, IS_NATIVE);
        vm.stopPrank();
        wq.updateCoolDownPeriod(30 days);
        vm.warp(block.timestamp + 8 days);
        vm.prank(alice);
        vm.expectRevert(EarlyClaim.selector);
        wq.claim(0);
        vm.warp(block.timestamp + 23 days);
        uint256 a0 = alice.balance;
        vm.prank(alice);
        wq.claim(0);
        assertEq(alice.balance - a0, 10 ether, "full amount paid after the admin-set delay");
    }

    // ---------- G9: pending withdrawals keep ezETH in supply with a fixed claim ----------
    // items rc1cb04-s02, rc1cb04-s03, r5c7855-s05
    function test_G9_pendingWithdrawMispricesDuringCooldown() public {
        _depositETH(alice, 100 ether);
        _depositETH(bob, 100 ether);
        // alice requests a withdrawal of all her ezETH: claim fixed at 100 ETH
        vm.startPrank(alice);
        ezETH.approve(address(wq), 100 ether);
        wq.withdraw(100 ether, IS_NATIVE);
        vm.stopPrank();
        // rewards arrive during the cooldown (they belong to bob, alice's payout is fixed)
        vm.prank(address(0xfee));
        vm.deal(address(0xfee), 20 ether);
        (bool ok, ) = address(dq).call{ value: 20 ether }("");
        assertTrue(ok);
        assertEq(_price(), 1.1 ether, "protocol price counts alice's locked ezETH");
        // carol deposits during the window at the understated price
        _depositETH(carol, 110 ether);
        assertApproxEqAbs(ezETH.balanceOf(carol), 100 ether, 1e4);
        // alice claims her fixed 100 ETH
        vm.warp(block.timestamp + 7 days);
        stFeed.set(1e18, block.timestamp);
        vm.prank(alice);
        wq.claim(0);
        uint256 bobValue = ezETH.balanceOf(bob) * _tvl() / ezETH.totalSupply();
        uint256 carolValue = ezETH.balanceOf(carol) * _tvl() / ezETH.totalSupply();
        emit log_named_uint("bob value (fair 120)", bobValue);
        emit log_named_uint("carol value (deposited 110)", carolValue);
        assertApproxEqAbs(carolValue, 115 ether, 1e4, "carol gains 5 ETH");
        assertApproxEqAbs(bobValue, 115 ether, 1e4, "bob loses 5 ETH of the rewards that were his");
    }

    function test_G9_withdrawerExitsAtRequestPrice() public {
        // what rc1cb04-s02 / r5c7855-s05 describe: payout fixed at request, a later loss is not shared
        _depositETH(alice, 100 ether);
        _depositETH(bob, 100 ether);
        vm.startPrank(alice);
        ezETH.approve(address(wq), 100 ether);
        wq.withdraw(100 ether, IS_NATIVE);
        vm.stopPrank();
        // alice would equally have forgone any gain after the request (see the reward case above)
        vm.warp(block.timestamp + 7 days);
        uint256 a0 = alice.balance;
        vm.prank(alice);
        wq.claim(0);
        assertEq(alice.balance - a0, 100 ether);
    }

    // ---------- G11: stakedButNotVerifiedEth decremented by effective balance ----------
    // items rc1cb04-s07, r32157b-s10
    function _vf(uint64 gwei_) internal pure returns (bytes32[] memory f) {
        f = new bytes32[](8);
        // little-endian uint64 in the first 8 bytes of field 2
        uint64 le = 0;
        for (uint256 i; i < 8; i++) le |= ((gwei_ >> (8 * i)) & 0xff) << (8 * (7 - i));
        f[2] = bytes32(uint256(le) << 192);
    }

    function test_G11_stakedButNotVerifiedResidue() public {
        _depositETH(alice, 132 ether);
        dq.stakeEthFromQueue(IOperatorDelegator(address(od)), hex"01", hex"02", bytes32(0));
        assertEq(od.stakedButNotVerifiedEth(), 32 ether);
        uint256 tvl0 = _tvl();
        // proof made when the validator's effective balance is 31 ETH (penalised before the proof)
        bytes32[][] memory vfs = new bytes32[][](1);
        vfs[0] = _vf(31e9);
        BeaconChainProofs.StateRootProof memory srp;
        od.verifyWithdrawalCredentials(0, srp, new uint40[](1), new bytes[](1), vfs);
        assertEq(epm.podOwnerShares(address(od)), int256(31 ether), "EigenLayer credits 31 ETH");
        assertEq(od.stakedButNotVerifiedEth(), 1 ether, "1 ETH residue stays forever");
        assertEq(_tvl(), tvl0, "TVL still counts 32 ETH for a 31 ETH validator");
        assertEq(od.getStakedETHBalance(), 32 ether);
    }

    function test_G11_normalCase() public {
        _depositETH(alice, 132 ether);
        dq.stakeEthFromQueue(IOperatorDelegator(address(od)), hex"01", hex"02", bytes32(0));
        bytes32[][] memory vfs = new bytes32[][](1);
        vfs[0] = _vf(32e9);
        BeaconChainProofs.StateRootProof memory srp;
        od.verifyWithdrawalCredentials(0, srp, new uint40[](1), new bytes[](1), vfs);
        assertEq(od.stakedButNotVerifiedEth(), 0);
    }

    // ---------- G12: removing a collateral token with balances; withdraw asset cannot be delisted ----------
    // items rc1cb04-s10, r32157b-s04, r32157b-s05
    function test_G12_removeCollateralDropsTVL() public {
        _depositStETH(alice, 100 ether); // 10 to WQ buffer, 90 to OD/EigenLayer
        _depositETH(bob, 100 ether);
        assertEq(_tvl(), 200 ether);
        assertEq(strat.userUnderlyingView(address(od)), 90 ether);

        rm.removeCollateralToken(IERC20(address(stETH)));
        assertEq(_tvl(), 100 ether, "100 stETH still held but dropped from TVL");
        assertEq(stETH.balanceOf(address(wq)), 10 ether);

        // the withdraw asset cannot be switched off
        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory b = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](1);
        b[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(stETH), 0);
        vm.expectRevert(InvalidZeroInput.selector);
        wq.updateWithdrawBufferTarget(b);

        // bob redeems at half value although the assets are still in the protocol
        vm.startPrank(bob);
        ezETH.approve(address(wq), 100 ether);
        wq.withdraw(100 ether, IS_NATIVE);
        vm.stopPrank();
        (, , uint256 amountToRedeem, , ) = wq.withdrawRequests(bob, 0);
        assertEq(amountToRedeem, 50 ether, "bob's 100 ETH deposit redeems for 50 ETH");

        // a removed token stays withdrawable from the buffer
        vm.startPrank(alice);
        ezETH.approve(address(wq), 1 ether);
        wq.withdraw(1 ether, address(stETH));
        vm.stopPrank();
    }

    // ---------- G13: calculateTVLs loops ----------
    // item rc1cb04-s12
    function test_G13_calculateTVLsGas() public {
        for (uint256 i; i < 11; i++) {
            OperatorDelegator o = OperatorDelegator(payable(_proxy(address(new OperatorDelegator()))));
            o.initialize(
                IRoleManager(address(roleManager)), IStrategyManager(address(sm)), IRestakeManager(address(rm)),
                IDelegationManager(address(dm)), IEigenPodManager(address(epm))
            );
            o.setTokenStrategy(IERC20(address(stETH)), IStrategy(address(strat)));
            rm.addOperatorDelegator(IOperatorDelegator(address(o)), 0);
        }
        for (uint256 i; i < 3; i++) {
            TMockToken t = new TMockToken("t");
            oracle.setOracleAddress(IERC20(address(t)), AggregatorV3Interface(address(stFeed)));
            rm.addCollateralToken(IERC20(address(t)));
            for (uint256 j; j < rm.getOperatorDelegatorsLength(); j++) {
                OperatorDelegator(payable(address(rm.operatorDelegators(j)))).setTokenStrategy(IERC20(address(t)), IStrategy(address(strat)));
            }
        }
        uint256 g = gasleft();
        rm.calculateTVLs();
        uint256 used = g - gasleft();
        emit log_named_uint("calculateTVLs gas, 12 ODs x 4 tokens (mocks)", used);
        assertLt(used, 30_000_000);
    }

    // ---------- G19: queuedShares[IS_NATIVE] stays after failed native completion ----------
    // item r5c7855-s09
    function test_G19_nativeQueuedSharesStay() public {
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = IERC20(IS_NATIVE);
        uint256[] memory amts = new uint256[](1);
        amts[0] = 32 ether;
        od.queueWithdrawals(toks, amts);
        assertEq(od.queuedShares(IS_NATIVE), 32 ether);
        // EigenLayer pays native ETH from the pod into OD.receive during completion
        vm.deal(epm.pods(address(od)), 32 ether);
        dm.setEthOnComplete(32 ether);
        IDelegationManager.Withdrawal memory w;
        w.strategies = new IStrategy[](1);
        w.shares = new uint256[](1);
        w.shares[0] = 32 ether;
        vm.expectRevert();
        od.completeQueuedWithdrawal(w, toks, 0);
        // the withdrawal stays queued in EigenLayer, so counting it is still correct
        assertEq(od.queuedShares(IS_NATIVE), 32 ether);
        assertEq(epm.pods(address(od)).balance, 32 ether, "ETH still in EigenLayer, not lost");
    }

    // ---------- G21: claim pays ETH with transfer (2300 gas) ----------
    // item r32157b-s01
    function test_G21_contractWalletCannotClaimETH() public {
        HeavyReceiveWallet w = new HeavyReceiveWallet(wq);
        vm.deal(address(w), 0);
        vm.deal(address(this), 50 ether);
        rm.depositETH{ value: 50 ether }();
        ezETH.transfer(address(w), 10 ether);
        w.approveAndWithdraw(IERC20(address(ezETH)), 10 ether);
        assertEq(ezETH.balanceOf(address(wq)), 10 ether);
        vm.warp(block.timestamp + 30 days);
        vm.expectRevert();
        w.claim();
        // no other recipient, no cancel: request and locked ezETH remain forever
        assertEq(wq.getOutstandingWithdrawRequests(address(w)), 1);
        assertEq(ezETH.balanceOf(address(wq)), 10 ether);
        assertEq(address(w).balance, 0);
        vm.warp(block.timestamp + 365 days);
        vm.expectRevert();
        w.claim();
    }

    // ---------- r5c7855-s02: Deposit event amount ----------
    event Deposit(address depositor, IERC20 token, uint256 amount, uint256 ezETHMinted, uint256 referralId);
    function test_S02_depositEventAmount() public {
        _depositStETH(alice, 100 ether); // 10 to buffer
        stETH.mint(bob, 50 ether);
        vm.startPrank(bob);
        stETH.approve(address(rm), 50 ether);
        // drain buffer deficit so the next deposit splits again
        vm.stopPrank();
        vm.startPrank(alice);
        ezETH.approve(address(wq), 5 ether);
        wq.withdraw(5 ether, address(stETH));
        vm.stopPrank();
        vm.recordLogs();
        vm.prank(bob);
        rm.deposit(IERC20(address(stETH)), 50 ether);
        Vm.Log[] memory logs = vm.getRecordedLogs();
        uint256 emitted;
        bytes32 sig = keccak256("Deposit(address,address,uint256,uint256,uint256)");
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] == sig && logs[i].emitter == address(rm)) {
                (, , emitted, , ) = abi.decode(logs[i].data, (address, address, uint256, uint256, uint256));
            }
        }
        assertEq(emitted, 45 ether, "event shows amount after buffer share");
        assertApproxEqAbs(ezETH.balanceOf(bob), 50 ether, 1e4, "ezETH minted for the full 50");
    }

    // ---------- r5c7855-s06: fixed 24h+60s staleness window ----------
    function test_S06_staleFeedAccepted() public {
        stFeed.set(0.9 ether, block.timestamp - 24 hours);
        assertEq(oracle.lookupTokenValue(IERC20(address(stETH)), 1 ether), 0.9 ether);
        stFeed.set(0.9 ether, block.timestamp - 24 hours - 61);
        vm.expectRevert(OraclePriceExpired.selector);
        oracle.lookupTokenValue(IERC20(address(stETH)), 1 ether);
    }
}
