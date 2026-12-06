// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

library LibDiamond {
    function isGovernor(address) internal pure returns (bool) {
        return false;
    }

    function isGovernorOrGuardian(address) internal pure returns (bool) {
        return false;
    }
}
