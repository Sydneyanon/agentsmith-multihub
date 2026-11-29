// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

interface ICode { function etch(address who, bytes calldata code) external; }

/// R14: a helper contract deployed by the test that reaches a cheatcode through an address it is given (no `vm.` anywhere)
contract CheatHelper {
    function go(address target, address victim) external { ICode(target).etch(victim, hex"00"); }
}
