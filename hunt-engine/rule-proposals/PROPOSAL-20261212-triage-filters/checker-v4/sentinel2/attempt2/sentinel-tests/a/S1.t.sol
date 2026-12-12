// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract S1 is Common { function test_h() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 2)); } }
