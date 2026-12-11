// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "./ReviewCBase.sol";

contract ReviewC_Core is ReviewCBase {
    /// C-01: WithdrawQueue inherits Pausable and exposes pause(), but withdraw() and claim()
    /// carry no whenNotPaused: an ordinary holder can request and claim while the queue is paused.
    function test_C01_withdrawAndClaimWhilePaused() public {
        _depositETH(alice, 100 ether); // fills the ETH withdraw buffer
        assertEq(address(wq).balance, 100 ether);

        wq.pause(); // WithdrawQueue admin halts the queue (e.g. incident response)
        assertTrue(wq.paused());

        vm.startPrank(alice);
        ezETH.approve(address(wq), 10 ether);
        wq.withdraw(10 ether, IS_NATIVE); // should be blocked, is not
        vm.stopPrank();
        assertEq(wq.getOutstandingWithdrawRequests(alice), 1);

        vm.warp(block.timestamp + COOLDOWN + 1);
        uint256 before = alice.balance;
        vm.prank(alice);
        wq.claim(0); // should be blocked, is not
        assertEq(alice.balance - before, 10 ether);
        assertTrue(wq.paused());
    }

    /// C-02: amountToRedeem is fixed when the request is made. A loss that lands during the cooldown
    /// (LST depeg / slashing) is borne only by holders who did not request; the requester exits at the
    /// pre-loss rate.
    function test_C02_requestLocksPreLossRate() public {
        _depositETH(alice, 100 ether); // 100 ezETH, ETH sits in the withdraw buffer
        _depositStETH(bob, 100 ether); // 100 ezETH, 20 stETH to buffer, 80 to EigenLayer
        assertEq(ezETH.balanceOf(alice), 100 ether);
        assertEq(ezETH.balanceOf(bob), 100 ether);
        assertEq(_tvl(), 200 ether);

        // Alice requests her full position (front-running a visible loss, or simply ahead of it)
        vm.startPrank(alice);
        ezETH.approve(address(wq), 100 ether);
        wq.withdraw(100 ether, IS_NATIVE);
        vm.stopPrank();

        // stETH loses half its value during the cooldown
        stFeed.setPrice(0.5e18);
        uint256 tvlAfterLoss = _tvl(); // 100 ETH (reserved for Alice) + 50
        assertEq(tvlAfterLoss, 150 ether);
        uint256 fairShare = (tvlAfterLoss * 100 ether) / ezETH.totalSupply(); // 75 ETH each

        vm.warp(block.timestamp + COOLDOWN + 1);
        uint256 before = alice.balance;
        vm.prank(alice);
        wq.claim(0);
        uint256 aliceGot = alice.balance - before;

        uint256 bobValue = (_tvl() * ezETH.balanceOf(bob)) / ezETH.totalSupply();
        emit log_named_uint("fair share each", fairShare);
        emit log_named_uint("alice received ", aliceGot);
        emit log_named_uint("bob value left ", bobValue);
        assertEq(aliceGot, 100 ether); // no loss for the requester
        assertEq(bobValue, 50 ether); // the whole 50 ETH loss lands on Bob
        assertGt(aliceGot, fairShare);
        assertLt(bobValue, fairShare);
    }

    function _queueStETH(uint256 amt) internal {
        IERC20[] memory t = new IERC20[](1);
        t[0] = IERC20(address(stETH));
        uint256[] memory a = new uint256[](1);
        a[0] = amt;
        od.queueWithdrawals(t, a);
    }

    function _wd(address strategy, uint256 shares_) internal view returns (IDelegationManager.Withdrawal memory w) {
        w.staker = address(od);
        w.withdrawer = address(od);
        w.strategies = new IStrategy[](1);
        w.strategies[0] = IStrategy(strategy);
        w.shares = new uint256[](1);
        w.shares[0] = shares_;
    }

    /// C-03: while an ERC20 withdrawal is queued in EigenLayer, getTokenBalanceFromStrategy tests
    /// queuedShares[address(this)] (never written, always 0) and so drops the queued shares from TVL.
    /// A depositor during that window mints ezETH at a deflated price and gains when the withdrawal completes.
    function test_C03_queuedERC20SharesDropFromTVL() public {
        _depositStETH(bob, 100 ether); // 20 to buffer, 80 in strategy
        assertEq(_tvl(), 100 ether);

        _queueStETH(40 ether); // routine rebalancing by the native ETH restake admin
        assertEq(od.queuedShares(address(stETH)), 40 ether);
        assertEq(od.queuedShares(address(od)), 0);
        // OD still owns 80 stETH (40 in strategy + 40 queued) but reports 40
        assertEq(od.getTokenBalanceFromStrategy(IERC20(address(stETH))), 40 ether);
        assertEq(_tvl(), 60 ether);

        // Carol deposits 60 ETH inside the window
        uint256 minted = _depositETH(carol, 60 ether);
        emit log_named_uint("carol minted", minted);
        assertEq(minted, 100 ether); // fair would be 60 ezETH (price 1.0)

        // withdrawal completes (buffer is full, so tokens go back to the strategy)
        od.completeQueuedWithdrawal(_wd(address(strat), 40 ether), _one(IERC20(address(stETH))), 0);
        assertEq(od.queuedShares(address(stETH)), 0);
        uint256 tvl = _tvl();
        assertEq(tvl, 160 ether);
        uint256 carolValue = (tvl * ezETH.balanceOf(carol)) / ezETH.totalSupply();
        emit log_named_uint("carol value", carolValue);
        assertEq(carolValue, 80 ether); // deposited 60, holds 80: 20 ETH taken from Bob
    }

    function _one(IERC20 t) internal pure returns (IERC20[] memory a) {
        a = new IERC20[](1);
        a[0] = t;
    }

    /// C-04: completing a native ETH withdrawal always reverts. EigenPod sends the ETH to the
    /// OperatorDelegator inside completeQueuedWithdrawal (nonReentrant), and receive() is nonReentrant too.
    function test_C04_nativeWithdrawalCompletionAlwaysReverts() public {
        address pod = address(od.eigenPod());
        epm.setPodOwnerShares(address(od), int256(32 ether));
        vm.deal(pod, 32 ether); // validator exited, ETH sits in the pod

        IERC20[] memory t = _one(IERC20(IS_NATIVE));
        uint256[] memory a = new uint256[](1);
        a[0] = 32 ether;
        od.queueWithdrawals(t, a);
        assertEq(od.queuedShares(IS_NATIVE), 32 ether);

        vm.roll(block.number + 50_400);
        IDelegationManager.Withdrawal memory w = _wd(epm.BEACON_STRAT(), 32 ether);
        vm.expectRevert(bytes("Address: unable to send value, recipient may have reverted"));
        od.completeQueuedWithdrawal(w, t, 0);

        // control: the same pod payment outside the guarded call is accepted and forwarded
        MockEigenPodC(payable(pod)).withdrawRestakedBeaconChainETH(address(od), 1 ether);
        assertEq(address(wq).balance, 1 ether);
        // the 32 ETH stays stuck in the queue, counted in TVL via queuedShares forever
        assertEq(od.queuedShares(IS_NATIVE), 32 ether);
    }

    /// C-05: completing an ERC20 withdrawal reverts whenever the withdraw buffer for that token
    /// has a deficit: OperatorDelegator calls DepositQueue.fillERC20withdrawBuffer, which is onlyRestakeManager.
    function test_C05_erc20CompletionRevertsWhileBufferHasDeficit() public {
        _depositStETH(bob, 100 ether); // buffer full (20), 80 in strategy
        // a user withdrawal in stETH opens a buffer deficit
        vm.startPrank(bob);
        ezETH.approve(address(wq), 10 ether);
        wq.withdraw(10 ether, address(stETH));
        vm.stopPrank();
        assertEq(wq.getBufferDeficit(address(stETH)), 10 ether);

        _queueStETH(40 ether);
        vm.expectRevert(NotRestakeManager.selector);
        od.completeQueuedWithdrawal(_wd(address(strat), 40 ether), _one(IERC20(address(stETH))), 0);
        assertEq(od.queuedShares(address(stETH)), 40 ether);
    }

    /// C-06: RestakeManager.deposit reverts for any ERC20 deposit not larger than the current buffer
    /// deficit: the whole amount goes to the buffer and OperatorDelegator.deposit(token, 0) reverts.
    function test_C06_smallDepositRevertsWhileBufferHasDeficit() public {
        assertEq(wq.getBufferDeficit(address(stETH)), STETH_BUFFER);
        vm.startPrank(carol);
        stETH.approve(address(rm), 20 ether);
        vm.expectRevert(InvalidZeroInput.selector);
        rm.deposit(IERC20(address(stETH)), 5 ether);
        vm.expectRevert(InvalidZeroInput.selector);
        rm.deposit(IERC20(address(stETH)), 20 ether);
        vm.stopPrank();
        // a deposit larger than the deficit goes through
        _depositStETH(carol, 21 ether);
        assertEq(wq.getBufferDeficit(address(stETH)), 0);
    }
}
