// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "./ReviewABase.sol";

/// A contract wallet whose receive() needs more than the 2300 gas stipend (e.g. a Safe proxy / event + SSTORE)
contract RA_ContractWallet {
    uint256 public received;
    RestakeManager rmgr;
    WithdrawQueue q;
    IERC20 ez;
    constructor(RestakeManager _r, WithdrawQueue _q, IERC20 _ez) { rmgr = _r; q = _q; ez = _ez; }
    function depositETH() external payable { rmgr.depositETH{ value: msg.value }(); }
    function requestAll(address asset) external {
        uint256 b = ez.balanceOf(address(this));
        ez.approve(address(q), b);
        q.withdraw(b, asset);
    }
    function claim0() external { q.claim(0); }
    receive() external payable { received += msg.value; }
}

contract ReviewATest is ReviewABase {
    function setUp() public {
        _setUpProtocol(10e18, 10e18, 10e18);
    }

    function _buf(address asset, uint256 amt) internal {
        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory b = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](1);
        b[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(asset, amt);
        vm.prank(admin);
        wq.updateWithdrawBufferTarget(b);
    }

    function _trueTVL() internal view returns (uint256 v) {
        // every token held by OD strategies + WQ + queued, each at its OWN price, plus ETH in DQ/WQ
        uint256 a = stratA.shares(address(od)) + tokA.balanceOf(address(wq));
        uint256 b = stratB.shares(address(od)) + tokB.balanceOf(address(wq));
        v = (a * uint256(feedA.price())) / 1e18 + (b * uint256(feedB.price())) / 1e18;
        v += address(dq).balance + address(wq).balance;
    }

    /// A-01: withdraw-queue token balances are all priced with collateralTokens[i] (i = OD index, always 0)
    function test_A01_withdrawQueueBalancePricedWithWrongToken() public {
        // alice deposits 100 B (price 2.0): 10 B goes to the WQ buffer, 90 B to EigenLayer
        vm.startPrank(alice);
        tokB.approve(address(restake), 100e18);
        restake.deposit(IERC20(address(tokB)), 100e18);
        vm.stopPrank();
        assertEq(tokB.balanceOf(address(wq)), 10e18);

        (, , uint256 tvl) = restake.calculateTVLs();
        assertEq(_trueTVL(), 200e18, "true value 100 B * 2.0");
        assertEq(tvl, 190e18, "WQ 10 B priced at token A price 1.0 instead of 2.0");

        // consequence: next depositor bob gets ezETH worth more than he put in
        _depositA(bob, 100e18); // value 100
        uint256 bobEz = ezETH.balanceOf(bob);
        uint256 supply = ezETH.totalSupply();
        uint256 bobTrueValue = (bobEz * _trueTVL()) / supply;
        assertGt(bobTrueValue, 101e18, "bob's claim on true TVL exceeds the 100 he deposited");
        uint256 aliceTrueValue = (ezETH.balanceOf(alice) * _trueTVL()) / supply;
        assertLt(aliceTrueValue, 199e18, "alice diluted");
    }

    /// A-02: getTokenBalanceFromStrategy tests queuedShares[address(this)] (always 0) instead of queuedShares[token]
    function test_A02_queuedSharesExcludedFromTVL() public {
        _depositA(alice, 100e18); // 10 to WQ, 90 to OD
        (, , uint256 tvlBefore) = restake.calculateTVLs();
        assertEq(tvlBefore, 100e18);

        // routine admin action: queue a withdrawal of 50 A from EigenLayer
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = IERC20(address(tokA));
        uint256[] memory amts = new uint256[](1);
        amts[0] = 50e18;
        vm.prank(admin);
        od.queueWithdrawals(toks, amts);
        assertEq(od.queuedShares(address(tokA)), 50e18, "queued shares tracked");

        (, , uint256 tvlAfter) = restake.calculateTVLs();
        assertEq(tvlAfter, 50e18, "queued 50 A vanished from TVL");

        // bob deposits 50 A during the queue window and receives as much ezETH as alice's 100 A
        _depositA(bob, 50e18);
        assertEq(ezETH.balanceOf(bob), ezETH.balanceOf(alice), "bob got 50% of supply for 1/3 of the value");
    }

    /// A-03: deposit() reverts whenever _amount <= withdraw-buffer deficit (OD.deposit(0) reverts)
    function test_A03_depositRevertsWhenAmountFitsInBuffer() public {
        _buf(address(tokA), 100e18); // deficit 100 A
        vm.startPrank(alice);
        tokA.approve(address(restake), 50e18);
        vm.expectRevert(InvalidZeroInput.selector);
        restake.deposit(IERC20(address(tokA)), 50e18);
        // exactly the deficit also reverts
        tokA.approve(address(restake), 100e18);
        vm.expectRevert(InvalidZeroInput.selector);
        restake.deposit(IERC20(address(tokA)), 100e18);
        // larger deposit works
        tokA.approve(address(restake), 101e18);
        restake.deposit(IERC20(address(tokA)), 101e18);
        vm.stopPrank();
        // and once the buffer is drained again by a withdrawal request, small deposits are blocked again
    }

    /// A-04: OD.completeQueuedWithdrawal (ERC20) calls DepositQueue.fillERC20withdrawBuffer, which is onlyRestakeManager
    function test_A04_completeQueuedWithdrawalERC20RevertsWhenBufferHasDeficit() public {
        _depositA(alice, 100e18); // buffer full (10 A), 90 A in EL
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = IERC20(address(tokA));
        uint256[] memory amts = new uint256[](1);
        amts[0] = 50e18;
        vm.prank(admin);
        od.queueWithdrawals(toks, amts);

        // any user withdrawal request reserves buffer -> deficit > 0 (the normal reason to pull funds from EL)
        vm.startPrank(alice);
        ezETH.approve(address(wq), 5e18);
        wq.withdraw(5e18, address(tokA));
        vm.stopPrank();
        assertGt(wq.getBufferDeficit(address(tokA)), 0);

        IDelegationManager.Withdrawal memory w;
        w.staker = address(od);
        w.withdrawer = address(od);
        w.strategies = new IStrategy[](1);
        w.strategies[0] = IStrategy(address(stratA));
        w.shares = new uint256[](1);
        w.shares[0] = 50e18;

        vm.prank(admin);
        vm.expectRevert(NotRestakeManager.selector);
        od.completeQueuedWithdrawal(w, toks, 0);
        // the 50 A stays queued in EigenLayer: cannot be completed while the buffer has a deficit
        assertEq(od.queuedShares(address(tokA)), 50e18);
    }

    /// A-05: native ETH from EigenPod arrives in OD.receive() (nonReentrant) while completeQueuedWithdrawal holds the lock
    function test_A05_completeQueuedWithdrawalNativeRevertsOnReentrancyGuard() public {
        address pod = address(od.eigenPod());
        vm.deal(pod, 32 ether); // withdrawn validator ETH sitting in the pod

        IERC20[] memory toks = new IERC20[](1);
        toks[0] = IERC20(IS_NATIVE);
        uint256[] memory amts = new uint256[](1);
        amts[0] = 32 ether;
        vm.prank(admin);
        od.queueWithdrawals(toks, amts);

        IDelegationManager.Withdrawal memory w;
        w.staker = address(od);
        w.withdrawer = address(od);
        w.strategies = new IStrategy[](1);
        w.strategies[0] = IStrategy(epm.BEACON());
        w.shares = new uint256[](1);
        w.shares[0] = 32 ether;

        vm.prank(admin);
        vm.expectRevert(bytes("Address: unable to send value, recipient may have reverted"));
        od.completeQueuedWithdrawal(w, toks, 0);
        assertEq(pod.balance, 32 ether, "ETH stuck in the pod");

        // control: the same pod->OD transfer outside the lock succeeds and is forwarded to the DepositQueue
        vm.prank(pod);
        (bool ok, ) = address(od).call{ value: 1 ether }("");
        assertTrue(ok);
    }

    /// A-06: claim() pays ETH with transfer (2300 gas): contract wallets can never claim, ezETH stays locked
    function test_A06_contractWalletCannotClaimETH() public {
        RA_ContractWallet cw = new RA_ContractWallet(restake, wq, IERC20(address(ezETH)));
        _depositA(alice, 100e18);
        vm.deal(address(cw), 5 ether);
        vm.prank(address(cw));
        cw.depositETH{ value: 5 ether }();
        cw.requestAll(IS_NATIVE);
        vm.warp(block.timestamp + 1 days + 1);
        vm.expectRevert();
        cw.claim0();
        assertEq(cw.received(), 0);
        assertEq(wq.getOutstandingWithdrawRequests(address(cw)), 1, "request stuck, no cancel path");
        assertGt(ezETH.balanceOf(address(wq)), 0, "ezETH locked in queue");
    }

    /// A-07: WithdrawQueue.pause() has no effect: withdraw() and claim() have no whenNotPaused
    function test_A07_pauseDoesNotStopWithdrawOrClaim() public {
        _depositA(alice, 100e18);
        vm.prank(admin);
        wq.pause();
        assertTrue(wq.paused());
        vm.startPrank(alice);
        ezETH.approve(address(wq), 5e18);
        wq.withdraw(5e18, address(tokA));
        vm.warp(block.timestamp + 1 days + 1);
        uint256 before = tokA.balanceOf(alice);
        wq.claim(0);
        vm.stopPrank();
        assertEq(tokA.balanceOf(alice) - before, 5e18, "claimed while paused");
    }

    /// A-08: redeem amount is fixed at request time; a TVL drop during cool-down is borne entirely by remaining holders
    function test_A08_requestLocksPreLossValue() public {
        _buf(IS_NATIVE, 200e18);
        _buf(address(tokA), 1e18);
        _depositA(alice, 100e18); // value 100
        vm.prank(bob);
        restake.depositETH{ value: 100 ether }(); // value 100, all into the ETH buffer
        (, , uint256 tvl0) = restake.calculateTVLs();
        assertEq(tvl0, 200e18);

        // bob sees a pending price drop / slashing of token A and requests withdrawal first
        uint256 bobEz = ezETH.balanceOf(bob);
        vm.startPrank(bob);
        ezETH.approve(address(wq), bobEz);
        wq.withdraw(bobEz, IS_NATIVE);
        vm.stopPrank();

        feedA.setPrice(0.8e18); // A loses 20%

        vm.warp(block.timestamp + 1 days + 1);
        feedA.setPrice(0.8e18); // keep fresh (timestamp is block.timestamp in mock)
        uint256 b0 = bob.balance;
        vm.prank(bob);
        wq.claim(0);
        assertEq(bob.balance - b0, 100 ether, "bob escapes the loss entirely");

        (, , uint256 tvl1) = restake.calculateTVLs();
        // alice is the only holder left: value 80 out of total 180, a fair split would be 90
        assertEq(ezETH.totalSupply(), ezETH.balanceOf(alice));
        assertEq(tvl1, 80e18);
    }

    /// A-09: during cool-down, locked ezETH stays in totalSupply and its fixed claimReserve stays in TVL, so the
    /// exchange rate seen by depositors is wrong after any price move; a depositor in the window takes holders' gains
    function test_A09_lockedEzETHDistortsRateDuringCooldown() public {
        address charlie = address(0xC4A);
        vm.deal(charlie, 1000 ether);
        _buf(IS_NATIVE, 300e18);
        _buf(address(tokA), 1e18);
        _depositA(alice, 100e18);
        vm.prank(bob);
        restake.depositETH{ value: 100 ether }();

        uint256 bobEz = ezETH.balanceOf(bob);
        vm.startPrank(bob);
        ezETH.approve(address(wq), bobEz);
        wq.withdraw(bobEz, IS_NATIVE); // fixed 100 ETH
        vm.stopPrank();

        feedA.setPrice(1.2e18); // alice's collateral gains 20%: her fair value is 120
        // rate seen now = (120 + 100) / 200 = 1.1 instead of 1.2 for live holders
        vm.prank(charlie);
        restake.depositETH{ value: 110 ether }();

        vm.warp(block.timestamp + 1 days + 1);
        vm.prank(bob);
        wq.claim(0);

        (, , uint256 tvl) = restake.calculateTVLs();
        uint256 supply = ezETH.totalSupply();
        uint256 aliceVal = (ezETH.balanceOf(alice) * tvl) / supply;
        uint256 charlieVal = (ezETH.balanceOf(charlie) * tvl) / supply;
        assertLt(aliceVal, 116e18, "alice ends with ~115 instead of 120");
        assertGt(charlieVal, 114e18, "charlie turns 110 into ~115");
    }
}
