// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "./BaseA.sol";

/// USDT-style token: transfer / transferFrom / approve return nothing (README: "Missing return values: In scope").
contract NoRetToken {
    string public name = "USDT";
    string public symbol = "USDT";
    uint8 public decimals = 18;
    uint256 public totalSupply;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 a) external { balanceOf[to] += a; totalSupply += a; }
    function transfer(address to, uint256 a) external { balanceOf[msg.sender] -= a; balanceOf[to] += a; }
    function transferFrom(address f, address to, uint256 a) external {
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
    }
    function approve(address s, uint256 a) external { allowance[msg.sender][s] = a; }
}

contract NoReturnA is BaseA {
    /// A-11: VaultBase._redeemInternal pays out with a raw IERC20.transfer (bool expected). For a token that returns
    /// nothing, deposits succeed (safeTransferFrom) but every redeem / withdraw reverts: funds locked.
    function test_A11_noReturnToken_withdrawalsRevert() public {
        NoRetToken t = new NoRetToken();
        OZ4626 u = new OZ4626(IERC20(address(t)));
        StrategySupplyERC4626 s = new StrategySupplyERC4626(address(this), address(t), address(u));
        Vault v = _vault(address(t), IStrategy(address(s)));
        s.transferOwnership(address(v));

        t.mint(alice, 100e18);
        vm.startPrank(alice);
        t.approve(address(v), 100e18);
        uint256 sh = v.deposit(100e18, alice);
        assertEq(sh, 100e18);
        vm.expectRevert();
        v.redeem(sh, alice, alice);
        vm.expectRevert();
        v.withdraw(1e18, alice, alice);
        vm.stopPrank();
        assertEq(t.balanceOf(alice), 0);
        assertEq(v.totalAssets(), 100e18);
    }
}
