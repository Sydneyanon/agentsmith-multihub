// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
/// Frozen case input: calls only _deployDefaults(), so the checker can tell the deployment's own calls apart.
import "forge-std/Test.sol";
import "./Defaults.sol";
contract DeployRef is Test, Defaults {
    function test_deploy_ref() public { _deployDefaults(); }
}
