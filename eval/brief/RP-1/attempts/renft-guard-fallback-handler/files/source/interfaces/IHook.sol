// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.20;

interface IHook {
    function onTransaction(
        address safe,
        address to,
        uint256 value,
        bytes memory data
    ) external;
}
