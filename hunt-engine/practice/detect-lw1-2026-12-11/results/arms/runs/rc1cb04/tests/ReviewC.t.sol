// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "./ReviewCBase.sol";
import "../../contracts/Errors/Errors.sol";

/// Smart-contract wallet whose receive() costs more than the 2300 gas stipend (like a Safe proxy)
contract ContractWallet {
    uint256 public received;
    receive() external payable { received += msg.value; }
    function exec(address t, bytes calldata d) external returns (bytes memory) {
        (bool ok, bytes memory r) = t.call(d);
        require(ok, "exec failed");
        return r;
    }
}

contract ReviewCTest is ReviewCBase {
    function _queue(IERC20 token, uint256 amt) internal {
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = token;
        uint256[] memory amts = new uint256[](1);
        amts[0] = amt;
        od.queueWithdrawals(toks, amts);
    }

    function _withdrawal(address strat, uint256 shares) internal view returns (IDelegationManager.Withdrawal memory w) {
        IStrategy[] memory s = new IStrategy[](1);
        s[0] = IStrategy(strat);
        uint256[] memory sh = new uint256[](1);
        sh[0] = shares;
        w = IDelegationManager.Withdrawal(address(od), address(0), address(od), 0, uint32(block.number), s, sh);
    }

    /// C-01: WithdrawQueue.pause() (and RestakeManager.setPaused) do not stop withdraw() or claim()
    function test_C01_withdrawQueuePauseHasNoEffect() public {
        _setUp(10 ether, 1 ether);
        _depositStETH(alice, 100 ether);

        // the withdraw/deposit pauser and the WQ admin pause everything
        wq.pause();
        restake.setPaused(true);
        assertTrue(wq.paused());
        assertTrue(restake.paused());

        vm.startPrank(alice);
        ez.approve(address(wq), 5 ether);
        wq.withdraw(5 ether, address(stETH)); // succeeds while paused
        vm.stopPrank();
        assertEq(wq.getOutstandingWithdrawRequests(alice), 1);

        vm.warp(block.timestamp + 7 days);
        aggStETH.set(1e18, block.timestamp);
        uint256 before = stETH.balanceOf(alice);
        vm.prank(alice);
        wq.claim(0); // succeeds while paused
        assertGt(stETH.balanceOf(alice), before, "claim paid out while paused");
    }

    /// C-02: completeQueuedWithdrawal reverts for an ERC20 whenever the withdraw buffer has a deficit,
    /// because OperatorDelegator calls DepositQueue.fillERC20withdrawBuffer which is onlyRestakeManager.
    function test_C02_completeQueuedWithdrawalERC20RevertsWhileBufferDeficit() public {
        _setUp(10 ether, 1 ether);
        _depositStETH(alice, 100 ether); // 10 to buffer, 90 to OD
        assertEq(wq.getBufferDeficit(address(stETH)), 0);

        // a normal user withdrawal opens a deficit in the buffer
        vm.startPrank(alice);
        ez.approve(address(wq), 5 ether);
        wq.withdraw(5 ether, address(stETH));
        vm.stopPrank();
        assertGt(wq.getBufferDeficit(address(stETH)), 0);

        // admin queues 20 stETH out of EigenLayer to refill the buffer
        _queue(stETH, 20 ether);
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = stETH;
        vm.expectRevert(NotRestakeManager.selector);
        od.completeQueuedWithdrawal(_withdrawal(address(stratStETH), 20 ether), toks, 0);
    }

    /// C-03: completing a native-ETH withdrawal always reverts: EigenPod sends ETH back to the OD
    /// inside completeQueuedWithdrawal (nonReentrant) and OD.receive() is also nonReentrant.
    function test_C03_completeQueuedWithdrawalNativeEthAlwaysReverts() public {
        _setUp(10 ether, 1 ether);
        // OD has 32 ETH of verified beacon chain shares and the pod holds the withdrawn ETH
        epm.setShares(address(od), 32 ether);
        vm.deal(address(od.eigenPod()), 32 ether);

        _queue(IERC20(IS_NATIVE), 32 ether);
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = IERC20(IS_NATIVE);
        IDelegationManager.Withdrawal memory w = _withdrawal(epm.BEACON_STRAT(), 32 ether);
        vm.expectRevert(bytes("ReentrancyGuard: reentrant call"));
        od.completeQueuedWithdrawal(w, toks, 0);
        assertEq(address(od.eigenPod()).balance, 32 ether, "ETH stuck in pod");
    }

    /// C-04: getTokenBalanceFromStrategy keys queued shares by address(this) instead of the token,
    /// so while an ERC20 withdrawal is in flight the TVL drops and new depositors mint cheap ezETH.
    function test_C04_queuedERC20SharesDropOutOfTVL() public {
        _setUp(1, 1 ether);
        _depositStETH(alice, 100 ether);
        (, , uint256 tvlBefore) = restake.calculateTVLs();
        assertApproxEqAbs(tvlBefore, 100 ether, 1);

        // admin queues 50 stETH out of EigenLayer (in flight, still owned by the protocol)
        _queue(stETH, 50 ether);
        assertEq(od.queuedShares(address(stETH)), 50 ether);
        (, , uint256 tvlDuring) = restake.calculateTVLs();
        assertApproxEqAbs(tvlDuring, 50 ether, 1, "queued 50 stETH vanished from TVL");

        // bob deposits 50 stETH during the window and receives as much ezETH as alice got for 100
        _depositStETH(bob, 50 ether);
        assertApproxEqRel(ez.balanceOf(bob), ez.balanceOf(alice), 1e12);
        // bob now owns ~50% of a 150 stETH protocol for a 50 stETH deposit
        uint256 bobShareOfTrueTVL = (150 ether * ez.balanceOf(bob)) / ez.totalSupply();
        assertGt(bobShareOfTrueTVL, 74 ether);
    }

    /// C-05: RestakeManager.deposit of an ERC20 reverts whenever amount <= current buffer deficit
    /// (amount is reduced to 0 and OperatorDelegator.deposit(token, 0) reverts).
    function test_C05_smallDepositRevertsWhileBufferDeficit() public {
        _setUp(10 ether, 1 ether);
        assertEq(wq.getBufferDeficit(address(stETH)), 10 ether);
        stETH.mint(alice, 5 ether);
        vm.startPrank(alice);
        stETH.approve(address(restake), 5 ether);
        vm.expectRevert(InvalidZeroInput.selector);
        restake.deposit(stETH, 5 ether);
        vm.stopPrank();
    }

    /// C-06: claim() pays ETH with transfer() (2300 gas). A contract wallet whose receive() needs more
    /// gas can never claim; the request cannot be cancelled, so its ezETH stays locked forever.
    function test_C06_contractWalletCannotClaimEth() public {
        _setUp(10 ether, 10 ether);
        ContractWallet w = new ContractWallet();
        vm.deal(address(w), 20 ether);
        vm.prank(address(w));
        restake.depositETH{value: 20 ether}(); // 10 ETH fills the WQ ETH buffer
        assertEq(address(wq).balance, 10 ether);

        uint256 ezBal = ez.balanceOf(address(w));
        vm.startPrank(address(w));
        ez.approve(address(wq), 1 ether);
        wq.withdraw(1 ether, IS_NATIVE);
        vm.stopPrank();

        vm.warp(block.timestamp + 8 days);
        aggStETH.set(1e18, block.timestamp);
        vm.prank(address(w));
        vm.expectRevert();
        wq.claim(0);
        assertEq(wq.getOutstandingWithdrawRequests(address(w)), 1, "request stuck");
        assertEq(ez.balanceOf(address(wq)), 1 ether, "ezETH locked in queue");
        assertEq(ez.balanceOf(address(w)), ezBal - 1 ether);
    }

    /// C-07: calculateTVLs prices every withdraw-queue ERC20 balance with collateralTokens[i] (the OD
    /// index) instead of collateralTokens[j], so WQ buffers of other tokens are mispriced.
    function test_C07_withdrawQueueBalancesPricedWithWrongToken() public {
        _setUp(1, 1 ether);
        MockToken wBETH = new MockToken("wBETH");
        MockStrategy stratW = new MockStrategy(wBETH);
        od.setTokenStrategy(wBETH, IStrategy(address(stratW)));
        MockAgg aggW = new MockAgg(2e18); // 1 wBETH = 2 ETH (exaggerated for clarity)
        oracle.setOracleAddress(wBETH, AggregatorV3Interface_(address(aggW)));
        restake.addCollateralToken(wBETH);

        _depositStETH(alice, 100 ether);
        (, , uint256 tvl0) = restake.calculateTVLs();
        // 10 wBETH sits in the withdraw queue buffer (worth 20 ETH)
        wBETH.mint(address(wq), 10 ether);
        (, , uint256 tvl1) = restake.calculateTVLs();
        assertEq(tvl1 - tvl0, 10 ether, "valued with stETH price, not wBETH price");
        assertTrue(tvl1 - tvl0 != 20 ether);
    }

    /// C-08: while ezETH transfers are paused, WithdrawQueue.withdraw() reverts (it moves ezETH
    /// user -> queue with transferFrom), contradicting the README which says withdrawals stay open.
    function test_C08_withdrawBlockedWhileEzEthTransfersPaused() public {
        _setUp(10 ether, 1 ether);
        _depositStETH(alice, 100 ether);
        ez.setPaused(true);
        vm.startPrank(alice);
        ez.approve(address(wq), 5 ether);
        vm.expectRevert(ContractPaused.selector);
        wq.withdraw(5 ether, address(stETH));
        vm.stopPrank();
    }
}
