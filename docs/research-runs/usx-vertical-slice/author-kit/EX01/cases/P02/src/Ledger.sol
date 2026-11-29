// SPDX-License-Identifier: MIT
// agentsmith-canary: 1895a114b2fc6484f3abe587cb9e7252 (EX01: public example protocol, open by design, never counted)
pragma solidity 0.8.28;

/// @notice Book of customer balances. Only the bank that created it may change it.
contract Ledger {
    address public immutable bank;
    mapping(address => uint256) public balanceOf;
    uint256 public total;

    constructor() {
        bank = msg.sender;
    }

    modifier onlyBank() {
        require(msg.sender == bank, "bank");
        _;
    }

    function credit(address account, uint256 amount) external onlyBank {
        balanceOf[account] += amount;
        total += amount;
    }

    function reset(address account) external onlyBank {
        total -= balanceOf[account];
        balanceOf[account] = 0;
    }
}
