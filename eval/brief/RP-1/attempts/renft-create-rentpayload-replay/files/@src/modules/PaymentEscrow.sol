// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

/// Minimal escrow module: tracks deposits credited by the create policy.
contract PaymentEscrow {
    address public admin;
    address public createPolicy;
    mapping(address => uint256) public balanceOf;

    constructor() {
        admin = msg.sender;
    }

    function setCreatePolicy(address p) external {
        require(msg.sender == admin, "only admin");
        createPolicy = p;
    }

    function increaseDeposit(address token, uint256 amount) external {
        require(msg.sender == createPolicy, "only create policy");
        balanceOf[token] += amount;
    }
}
