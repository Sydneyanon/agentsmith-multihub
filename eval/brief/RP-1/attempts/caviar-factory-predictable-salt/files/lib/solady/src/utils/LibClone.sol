// SPDX-License-Identifier: MIT
pragma solidity ^0.8.4;

interface ICloneDeployer {
    function spawn(bytes32 salt) external returns (address);
    function clones(bytes32 salt) external view returns (address);
}

/// @notice Minimal stand-in for solady LibClone.
/// @dev solady's cloneDeterministic deploys a clone whose address is a deterministic function of
/// (implementation, salt) ONLY -- independent of who calls it. This stub reproduces that salt-only determinism
/// by delegating to the implementation, which deploys a real child contract (via plain CREATE, not CREATE2) and
/// records the exact salt argument it was given. The Factory decides what salt to pass: the vulnerable Factory
/// passes the caller-supplied salt verbatim, so the deployment is fully predictable from the salt alone.
library LibClone {
    function cloneDeterministic(address implementation, bytes32 salt) internal returns (address instance) {
        instance = ICloneDeployer(implementation).spawn(salt);
    }

    function predictDeterministicAddress(address implementation, bytes32 salt, address /*deployer*/ )
        internal
        view
        returns (address predicted)
    {
        predicted = ICloneDeployer(implementation).clones(salt);
    }
}
