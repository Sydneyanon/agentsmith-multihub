// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
/// Synthetic fixture for triage_filters.py. Not real code.
contract Vault {
    address public owner;
    uint256 public fee;            // bps, owner-set
    uint256 public lastPrice;      // never written after construction (fixture bug, unused by tests)
    mapping(address => uint256) public bal;
    constructor(uint256 f) { owner = msg.sender; fee = f; lastPrice = 1e18; }
    function setFee(uint256 f) external { require(msg.sender == owner, "owner"); fee = f; }
    function deposit() external payable { bal[msg.sender] += msg.value; }
    function withdraw(uint256 a) external {
        bal[msg.sender] -= a;
        uint256 out = a - a * fee / 1e4;
        (bool ok,) = msg.sender.call{value: out}(""); require(ok);
    }
    // BUG: pays the balance but never zeroes it, so anyone can withdraw repeatedly
    function withdrawAll() external {
        uint256 a = bal[msg.sender];
        uint256 out = a - a * fee / 1e4;
        (bool ok,) = msg.sender.call{value: out}(""); require(ok);
    }
    // rounding: fee rounds down, 1 wei per call at most (dust)
    function skim(uint256 a) external view returns (uint256) { return a * fee / 1e4; }
    receive() external payable {}
}
