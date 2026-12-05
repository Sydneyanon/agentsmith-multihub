// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

// Minimal stub of the reNFT PaymentEscrow module.
contract PaymentEscrow {
    mapping(address => uint256) public deposits;

    function increaseDeposit(address token, uint256 amount) external {
        deposits[token] += amount;
    }
}
