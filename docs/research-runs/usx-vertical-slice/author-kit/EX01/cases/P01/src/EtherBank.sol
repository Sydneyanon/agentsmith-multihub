// SPDX-License-Identifier: MIT
// agentsmith-canary: f056381bb09b0c49fb9ee8a00370dc77 (EX01: public example protocol, open by design, never counted)
pragma solidity 0.8.28;

import {Config} from "./Config.sol";
import {Ledger} from "./Ledger.sol";

/// @notice Holds native ether for its customers; balances are booked in a separate Ledger.
contract EtherBank {
    Config public config;
    Ledger public ledger;

    event Deposit(address indexed account, uint256 amount);
    event Withdrawal(address indexed account, uint256 amount);
    event Surplus(address indexed to, uint256 amount);

    constructor(Config config_) {
        config = config_;
        ledger = new Ledger();
    }

    function deposit() external payable {
        require(!config.paused(), "paused");
        require(msg.value > 0, "zero");
        ledger.credit(msg.sender, msg.value);
        emit Deposit(msg.sender, msg.value);
    }

    /// @notice Pays out the caller's whole balance.
    function withdrawAll() external {
        require(!config.paused(), "paused");
        uint256 amount = ledger.balanceOf(msg.sender);
        require(amount > 0, "empty");
        require(amount <= config.maxWithdrawal(), "cap");
        (bool ok, ) = msg.sender.call{value: amount}("");
        require(ok, "send");
        ledger.reset(msg.sender);
        emit Withdrawal(msg.sender, amount);
    }

    /// @notice Sends ether held above the booked total (for example forced-in ether) to governance.
    function sweepSurplus(address to) external {
        require(msg.sender == config.registry().governance(), "governance");
        require(to == msg.sender, "to");
        uint256 booked = ledger.total();
        uint256 held = address(this).balance;
        require(held > booked, "none");
        uint256 surplus = held - booked;
        (bool ok, ) = to.call{value: surplus}("");
        require(ok, "send");
        emit Surplus(to, surplus);
    }
}
