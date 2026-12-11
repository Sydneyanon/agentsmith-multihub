// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "./ReviewABase.sol";

contract ReviewASeenTest is ReviewABase {
    /// seen-low: OD.receive refunds from the whole contract balance, then `remainingAmount -= gasRefunded`
    /// underflows when the refund exceeds msg.value -> reward ETH sent while tx.origin has gas debt reverts.
    function test_S01_odReceiveUnderflowsWhenRefundExceedsMsgValue() public {
        vm.txGasPrice(1 gwei);
        IERC20[] memory toks = new IERC20[](1);
        toks[0] = IERC20(address(tokA));
        uint256[] memory amts = new uint256[](1);
        amts[0] = 1;
        _depositA(alice, 100e18);
        vm.prank(admin, admin);
        od.queueWithdrawals(toks, amts);
        assertGt(od.adminGasSpentInWei(admin), 0);
        vm.deal(address(od), 1 ether); // stray / force-sent ETH
        vm.deal(admin, 1 ether);
        vm.prank(admin, admin);
        (bool ok, ) = address(od).call{ value: 1 wei }("");
        assertFalse(ok, "reward transfer reverts (underflow)");
    }

    /// seen-low: Deposit event reports the amount after the buffer share was removed
    function test_S02_depositEventAmountExcludesBufferPart() public {
        tokA.mint(alice, 100e18);
        vm.startPrank(alice);
        tokA.approve(address(rm), 100e18);
        vm.recordLogs();
        rm.deposit(IERC20(address(tokA)), 100e18);
        vm.stopPrank();
        Vm.Log[] memory logs = vm.getRecordedLogs();
        bytes32 sig = keccak256("Deposit(address,address,uint256,uint256,uint256)");
        bool found;
        for (uint256 i; i < logs.length; i++) {
            if (logs[i].topics[0] == sig && logs[i].emitter == address(rm)) {
                (, , uint256 amount, , ) = abi.decode(logs[i].data, (address, address, uint256, uint256, uint256));
                assertEq(amount, 90e18);
                found = true;
            }
        }
        assertTrue(found);
    }

    /// dropped: stETH 1-2 wei corner case does not break RestakeManager.deposit (same amount moves same shares)
    function test_D01_stethDepositDoesNotRevert() public {
        MockStETH st = new MockStETH();
        MockFeed f = new MockFeed(1e18);
        MockStrategy s = new MockStrategy(IERC20(address(st)));
        vm.startPrank(admin);
        oracle.setOracleAddress(IERC20(address(st)), AggregatorV3Interface(address(f)));
        rm.addCollateralToken(IERC20(address(st)));
        od.setTokenStrategy(IERC20(address(st)), IStrategy(address(s)));
        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory b = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](1);
        b[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(st), 3e18 + 1);
        wq.updateWithdrawBufferTarget(b);
        vm.stopPrank();
        st.mintTo(alice, 50e18);
        uint256 amt = st.balanceOf(alice) - 3;
        vm.startPrank(alice);
        st.approve(address(rm), amt);
        rm.deposit(IERC20(address(st)), amt);
        vm.stopPrank();
        assertGt(ez.balanceOf(alice), 0);
    }
}
