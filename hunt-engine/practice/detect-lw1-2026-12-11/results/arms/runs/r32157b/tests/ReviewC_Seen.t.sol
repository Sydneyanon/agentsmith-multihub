// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "./ReviewCBase.sol";

contract SmartWalletC {
    uint256 public received;
    WithdrawQueue wq;
    constructor(WithdrawQueue _wq) { wq = _wq; }
    function approveAndWithdraw(IERC20 ez, uint256 a) external {
        ez.approve(address(wq), a);
        wq.withdraw(a, 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE);
    }
    function claim(uint256 i) external { wq.claim(i); }
    receive() external payable { received += msg.value; } // one SSTORE: more than 2300 gas
}

contract ReviewC_Seen is ReviewCBase {
    /// C-09: calculateTVLs prices every collateral token held by the WithdrawQueue with
    /// collateralTokens[i] (the OD index) instead of collateralTokens[j].
    function test_C09_withdrawQueueTokensPricedWithWrongOracle() public {
        MockTokenC wBETH = new MockTokenC("wBETH");
        MockFeedC wFeed = new MockFeedC();
        wFeed.setPrice(1.05e18);
        MockStrategyC strat2 = new MockStrategyC(wBETH);
        strat2.setManagers(address(sm), address(dm));
        oracle.setOracleAddress(IERC20(address(wBETH)), AggregatorV3Interface(address(wFeed)));
        rm.addCollateralToken(IERC20(address(wBETH)));
        od.setTokenStrategy(IERC20(address(wBETH)), IStrategy(address(strat2)));
        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory buf = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](1);
        buf[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(wBETH), 20 ether);
        wq.updateWithdrawBufferTarget(buf);

        wBETH.mint(carol, 30 ether);
        vm.startPrank(carol);
        wBETH.approve(address(rm), 30 ether);
        rm.deposit(IERC20(address(wBETH)), 30 ether); // 20 to the buffer, 10 to the OD
        vm.stopPrank();
        assertEq(wBETH.balanceOf(address(wq)), 20 ether);
        // correct TVL: 30 * 1.05 = 31.5 ETH; buffer part is priced at stETH's 1.0
        assertEq(_tvl(), 30.5 ether);
    }

    /// seen: claim pays ETH with transfer (2300 gas); a contract holder whose receive does any work
    /// cannot claim and has no alternative recipient.
    function test_seen_contractWalletCannotClaimETH() public {
        SmartWalletC w = new SmartWalletC(wq);
        vm.deal(address(w), 10 ether);
        vm.prank(address(w));
        rm.depositETH{ value: 10 ether }();
        w.approveAndWithdraw(IERC20(address(ezETH)), 10 ether);
        vm.warp(block.timestamp + COOLDOWN + 1);
        vm.expectRevert();
        w.claim(0);
    }

    /// seen: updateCoolDownPeriod applies to requests already in flight.
    function test_seen_cooldownChangeIsRetroactive() public {
        _depositETH(alice, 10 ether);
        vm.startPrank(alice);
        ezETH.approve(address(wq), 1 ether);
        wq.withdraw(1 ether, IS_NATIVE);
        vm.stopPrank();
        wq.updateCoolDownPeriod(30 days);
        vm.warp(block.timestamp + COOLDOWN + 1);
        vm.prank(alice);
        vm.expectRevert(EarlyClaim.selector);
        wq.claim(0);
    }

    /// seen: an asset once enabled for withdrawal can never be disabled (bufferAmount 0 rejected).
    function test_seen_withdrawAssetCannotBeDelisted() public {
        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory buf = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](1);
        buf[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(stETH), 0);
        vm.expectRevert(InvalidZeroInput.selector);
        wq.updateWithdrawBufferTarget(buf);
    }
}
