// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "../../src/Vault.sol";
/// Frozen per case by the set builder: the repo's own deploy configuration.
contract Defaults { function _deployDefaults() internal returns (Vault) { return new Vault(30); } }
