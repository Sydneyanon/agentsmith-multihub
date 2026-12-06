// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.19;

interface IAgToken {
    function mint(address account, uint256 amount) external;
    function burnSelf(uint256 amount, address burner) external;
}
