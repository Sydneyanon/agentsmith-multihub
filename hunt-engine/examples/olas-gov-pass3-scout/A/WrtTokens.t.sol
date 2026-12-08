// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import {ScoutBase} from "./ScoutBase.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {WormholeRelayerTimelock} from "contracts/bridges/WormholeRelayerTimelock.sol";

/// USDT-style token: approve/transfer/transferFrom return nothing.
contract NoRetToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external { allowance[msg.sender][s] = a; }
    function transfer(address to, uint256 a) external { balanceOf[msg.sender] -= a; balanceOf[to] += a; }
    function transferFrom(address f, address t, uint256 a) external {
        allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[t] += a;
    }
}

contract WrtTokensTest is ScoutBase {
    function setUp() public { setup(); }

    /// A-03 (Low): WRT.transferTokens decodes a bool from approve(); USDT-like tokens make it revert, and WRT has no
    /// sweep, so tokens moved to WRT in an earlier operation cannot leave it.
    function test_A03_wrtCannotBridgeNoReturnTokenAndTokensStay() public {
        NoRetToken t = new NoRetToken();
        t.mint(address(wrt), 1000e6); // e.g. sent to WRT by a previous DAO operation (as WRT's NatSpec requires)
        vm.deal(address(timelock), 1 ether);
        vm.prank(address(timelock));
        vm.expectRevert();
        wrt.transferTokens{value: WH_FEE}(address(t), 1000e6, WH_L2, bytes32(uint256(1)), address(timelock));
        assertEq(t.balanceOf(address(wrt)), 1000e6);
    }
}
