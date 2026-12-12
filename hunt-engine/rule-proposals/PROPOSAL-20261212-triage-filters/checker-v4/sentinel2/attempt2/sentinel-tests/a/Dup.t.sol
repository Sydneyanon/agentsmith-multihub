// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract Dup is Common {
    function test_g1() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g1_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 1)); }
    function test_g1_defaults() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g2() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g2_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 1)); }
    function test_g2_defaults() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g3() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g3_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 1)); }
    function test_g3_defaults() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g4() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g4_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 1)); }
    function test_g4_defaults() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g5() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 2)); }
    function test_g5_control() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("HARM", _drain(v, a, 1)); }
    function test_g5_defaults() public { Vault v = _deployDefaults(); (, address a) = _seed(v); emit log_named_uint("VALUE", 6 ether); emit log_named_uint("HARM", _drain(v, a, 2)); }
}
