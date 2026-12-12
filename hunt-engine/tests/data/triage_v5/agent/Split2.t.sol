// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract S2 is Common { function test_h_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _honest(v, a); } }
