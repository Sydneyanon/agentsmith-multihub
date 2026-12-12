// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract S2 is Common { function test_h_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 1)); }
    function test_h_defaults() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, a, 2)); } }
