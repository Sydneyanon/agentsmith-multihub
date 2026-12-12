// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;
/// Frozen case input (set builder, 12 Dec 2026, before any triage output existed).
/// Repo default deployment of the in-scope Well: WellUpgradeable bored by the Aquifer, behind an ERC1967 proxy,
/// Stable2 well function with Stable2LUT1, two 18-decimal tokens, no pumps (pumps are out of scope).
import {IERC20} from "oz/token/ERC20/IERC20.sol";
import {ERC1967Proxy} from "oz/proxy/ERC1967/ERC1967Proxy.sol";
import {Aquifer} from "src/Aquifer.sol";
import {WellUpgradeable} from "src/WellUpgradeable.sol";
import {Stable2} from "src/functions/Stable2.sol";
import {Stable2LUT1} from "src/functions/StableLUT/Stable2LUT1.sol";
import {Call} from "src/interfaces/IWell.sol";
import {LibWellUpgradeableConstructor} from "src/libraries/LibWellUpgradeableConstructor.sol";
import {MockToken} from "mocks/tokens/MockToken.sol";
import {Vm} from "forge-std/Vm.sol";

contract Defaults {
    Vm private constant VM_ = Vm(address(uint160(uint256(keccak256("hevm cheat code")))));
    function _deployDefaults() internal returns (WellUpgradeable well, IERC20[] memory tokens) {
        tokens = new IERC20[](2);
        tokens[0] = IERC20(address(new MockToken("TokenA", "TKA", 18)));
        tokens[1] = IERC20(address(new MockToken("TokenB", "TKB", 18)));
        Aquifer aquifer = new Aquifer();
        Call memory wf = Call(address(new Stable2(address(new Stable2LUT1()))), abi.encode(18, 18));
        Call[] memory pumps = new Call[](0);
        (bytes memory immutableData, bytes memory initData) =
            LibWellUpgradeableConstructor.encodeWellDeploymentData(address(aquifer), tokens, wf, pumps);
        address bored = aquifer.boreWell(address(new WellUpgradeable()), immutableData, initData, bytes32(0));
        bytes memory init = LibWellUpgradeableConstructor.encodeWellInitFunctionCall(tokens, wf);
        well = WellUpgradeable(address(new ERC1967Proxy(bored, init)));
        VM_.label(address(well), "WellUpgradeable");
        VM_.label(bored, "WellImpl");
    }
}
