// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "../../src/Vault.sol";
contract SideH { function hit(Vault v) external { v.withdrawAll(); v.withdrawAll(); } function dep(Vault v) external { v.deposit{value: 1 ether}(); } receive() external payable {} }
