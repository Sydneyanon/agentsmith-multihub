// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
interface IHook {
    function onStop(address safe, address token, uint256 identifier, uint256 amount, bytes calldata extraData) external;
}
