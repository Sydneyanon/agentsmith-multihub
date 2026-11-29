// SPDX-License-Identifier: MIT
// agentsmith-canary: f056381bb09b0c49fb9ee8a00370dc77 (EX01: public example protocol, open by design, never counted)
pragma solidity 0.8.28;

import {AccessRegistry} from "./AccessRegistry.sol";

/// @notice Operational settings of the bank: a pause switch and a per-call withdrawal cap.
contract Config {
    AccessRegistry public registry;
    bool public paused;
    uint256 public maxWithdrawal;

    event Paused(bool paused);
    event MaxWithdrawal(uint256 amount);

    constructor(AccessRegistry registry_) {
        registry = registry_;
        maxWithdrawal = 100 ether;
    }

    function setPaused(bool paused_) external {
        require(registry.isOperator(msg.sender), "operator");
        paused = paused_;
        emit Paused(paused_);
    }

    function setMaxWithdrawal(uint256 amount) external {
        require(msg.sender == registry.governance(), "governance");
        require(amount > 0, "zero");
        maxWithdrawal = amount;
        emit MaxWithdrawal(amount);
    }
}
