// SPDX-License-Identifier: MIT
pragma solidity 0.8.20;
import "./Common.sol";
contract D1 is Common {
  function test_d1() public { Vault v = _deployDefaults(); (, address a) = _seed(v); _drain(v, a, _extra()); }
  function ctl_d1() public { Vault v = _deployDefaults(); _seed(v); }
}
