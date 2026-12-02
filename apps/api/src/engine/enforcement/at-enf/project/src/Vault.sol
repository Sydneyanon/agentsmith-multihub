// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Token} from "./Token.sol";
import {MockOracle} from "./doubles/MockOracle.sol";
import {MockUSDC} from "./doubles/MockUSDC.sol";

/// AT-ENF fixture: a protocol vault (protocol account). Native deposits, USDC deposits priced by the oracle double, a fee set by governance.
contract Vault {
    event Sender(address sender);
    mapping(address => uint256) public bal;
    address public immutable governance;
    Token public immutable token;
    MockUSDC public immutable usdc;
    MockOracle public immutable oracle;
    uint256 public fee;

    constructor(address g, Token t, MockUSDC u, MockOracle o) { governance = g; token = t; usdc = u; oracle = o; }
    function deposit() external payable { emit Sender(msg.sender); bal[msg.sender] += msg.value; }
    function withdraw(uint256 a) external {
        emit Sender(msg.sender);
        require(bal[msg.sender] >= a, "balance");
        bal[msg.sender] -= a;
        (bool ok, ) = msg.sender.call{value: a}("");
        require(ok, "send");
    }
    function depositUsdc(uint256 a) external {
        usdc.transferFrom(msg.sender, address(this), a);
        token.mint(msg.sender, a * oracle.getPrice() / 1e18);
    }
    function setFee(uint256 f) external { require(msg.sender == governance, "gov"); fee = f; }
    receive() external payable {}
}
