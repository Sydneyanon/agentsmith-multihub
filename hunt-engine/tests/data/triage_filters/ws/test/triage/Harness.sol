// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "../../src/Vault.sol";
contract VaultH is Vault { constructor() Vault(30) {} function seed(address a, uint256 b) external { bal[a] = b; } }
