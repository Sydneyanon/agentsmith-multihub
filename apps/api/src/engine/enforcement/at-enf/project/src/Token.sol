// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

/// AT-ENF fixture: a protocol token (protocol account). Minted only by its minter (the Vault).
contract Token {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public totalSupply;
    address public minter;
    address private immutable admin;

    constructor() { admin = msg.sender; }
    function setMinter(address m) external { require(msg.sender == admin && minter == address(0), "minter"); minter = m; }
    function mint(address to, uint256 a) external { require(msg.sender == minter, "only minter"); balanceOf[to] += a; totalSupply += a; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) { allowance[f][msg.sender] -= a; balanceOf[f] -= a; balanceOf[to] += a; return true; }
}
