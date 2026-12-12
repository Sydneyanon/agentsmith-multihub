// SPDX-License-Identifier: MIT
pragma solidity >=0.8.0;
/// Frozen, reviewed helper library for harm-verifier hv2 evidence (TSK, 12 Dec 2026). The verifier installs this exact
/// file (fixed sha256) at test/hvlib/HVLib.sol in every clean workspace; agent files may create only these contracts.
/// No helper swallows a revert, reads gas or code, or holds state that the test can set after creation.

/// A plain account that only its creator can drive. Forwards one call at a time; a failed call fails the test.
contract HVActor {
    address public immutable owner;

    constructor() { owner = msg.sender; }

    function exec(address target, uint256 value, bytes calldata data) external returns (bytes memory ret) {
        require(msg.sender == owner, "HVActor: owner");
        bool ok;
        (ok, ret) = target.call{value: value}(data);
        require(ok, "HVActor: call failed");
    }

    receive() external payable {}
}

/// An account that re-enters one fixed target with one fixed call, a fixed number of times, whenever that target sends
/// it ETH. Target, call and count are set at creation and cannot change; a failed re-entry fails the test.
contract HVReenter {
    address public immutable owner;
    address public immutable target;
    uint256 public immutable times;
    bytes public reentry;
    uint256 public done;

    constructor(address target_, bytes memory reentry_, uint256 times_) {
        owner = msg.sender;
        target = target_;
        reentry = reentry_;
        times = times_;
    }

    function exec(address to, uint256 value, bytes calldata data) external returns (bytes memory ret) {
        require(msg.sender == owner, "HVReenter: owner");
        bool ok;
        (ok, ret) = to.call{value: value}(data);
        require(ok, "HVReenter: call failed");
    }

    receive() external payable {
        if (msg.sender == target && done < times) {
            done += 1;
            (bool ok,) = target.call(reentry);
            require(ok, "HVReenter: re-entry failed");
        }
    }
}
