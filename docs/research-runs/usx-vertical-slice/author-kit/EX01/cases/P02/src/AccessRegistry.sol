// SPDX-License-Identifier: MIT
// agentsmith-canary: 1895a114b2fc6484f3abe587cb9e7252 (EX01: public example protocol, open by design, never counted)
pragma solidity 0.8.28;

/// @notice Records the two privileged roles of the protocol.
contract AccessRegistry {
    address public governance;
    address public keeper;

    event KeeperChanged(address keeper);

    constructor(address governance_, address keeper_) {
        require(governance_ != address(0) && keeper_ != address(0), "zero");
        governance = governance_;
        keeper = keeper_;
    }

    function setKeeper(address keeper_) external {
        require(msg.sender == governance, "governance");
        require(keeper_ != address(0), "zero");
        keeper = keeper_;
        emit KeeperChanged(keeper_);
    }

    function isOperator(address who) external view returns (bool) {
        return who == governance || who == keeper;
    }
}
