// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

interface IHook {
    function onStart(
        address safe,
        address token,
        uint256 identifier,
        uint256 amount,
        bytes memory data
    ) external;
}
