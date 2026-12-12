// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.13;
/// Frozen case input: calls only _deployDefaults(), so the checker can tell the deployment's own calls apart.
import "./Defaults.sol";
contract DeployRef is Defaults {
    function test_deploy_ref() public { _deployDefaults(); }
}
