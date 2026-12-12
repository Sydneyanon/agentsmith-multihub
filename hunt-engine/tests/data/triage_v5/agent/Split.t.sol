// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
/// Sentinel 2 h-split: test and control in different files / contracts.
contract S1 is Common { function test_h() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, 2); } }
