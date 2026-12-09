// SPDX-License-Identifier: BUSL-1.1
pragma solidity ^0.8.28;

// Shared base: full Cap test env (mock network for the default agents) PLUS a REAL local Symbiotic
// deployment (core factories/registries/services, Vault, NetworkRestakeDelegator, Slasher, BurnerRouter,
// DefaultStakerRewards) deployed from the precompiled 0.8.25 artifacts in node_modules/@symbioticfi/*/out
// (no fork, no RPC). The real Cap SymbioticNetwork + SymbioticNetworkMiddleware are wired exactly like the
// non-mock branch of TestDeployer (same deploy-service helpers), for fresh agents `ragents`.

import { TestDeployer } from "../deploy/TestDeployer.sol";
import { SymbioticNetworkMiddleware } from
    "../../contracts/delegation/providers/symbiotic/SymbioticNetworkMiddleware.sol";
import { SymbioticNetwork } from "../../contracts/delegation/providers/symbiotic/SymbioticNetwork.sol";
import {
    SymbioticNetworkAdapterConfig,
    SymbioticNetworkAdapterParams,
    SymbioticNetworkRewardsConfig,
    SymbioticVaultConfig,
    SymbioticVaultParams
} from "../../contracts/deploy/interfaces/SymbioticsDeployConfigs.sol";
import { Oracle } from "../../contracts/oracle/Oracle.sol";
import { MockERC20 } from "../mocks/MockERC20.sol";
import { IVault as ISymVault } from "@symbioticfi/core/src/interfaces/vault/IVault.sol";
import { IERC20 } from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

interface IOwnableFactory {
    function whitelist(address implementation) external;
}

contract P2Base is TestDeployer {
    string constant CORE = "node_modules/@symbioticfi/core/out/";
    address symOwner = makeAddr("symOwner");

    SymbioticNetworkAdapterConfig adapter;
    SymbioticVaultConfig sv; // real symbiotic WETH vault
    SymbioticNetworkRewardsConfig rw;
    SymbioticNetworkMiddleware mwr; // real middleware
    address[] ragents;
    address restaker = makeAddr("restaker");
    address liq;

    function useMockBackingNetwork() internal pure override returns (bool) {
        return true;
    }

    function _art(string memory pkg, string memory name) internal pure returns (string memory) {
        return string.concat("node_modules/@symbioticfi/", pkg, "/out/", name, ".sol/", name, ".json");
    }

    function _deployLocalSymbiotic() internal {
        vm.startPrank(symOwner);
        address vaultFactory = vm.deployCode(_art("core", "VaultFactory"), abi.encode(symOwner));
        address delegatorFactory = vm.deployCode(_art("core", "DelegatorFactory"), abi.encode(symOwner));
        address slasherFactory = vm.deployCode(_art("core", "SlasherFactory"), abi.encode(symOwner));
        address networkRegistry = vm.deployCode(_art("core", "NetworkRegistry"));
        address operatorRegistry = vm.deployCode(_art("core", "OperatorRegistry"));
        address nms = vm.deployCode(_art("core", "NetworkMiddlewareService"), abi.encode(networkRegistry));
        address vaultOptIn = vm.deployCode(
            _art("core", "OptInService"), abi.encode(operatorRegistry, vaultFactory, "OperatorVaultOptInService")
        );
        address networkOptIn = vm.deployCode(
            _art("core", "OptInService"), abi.encode(operatorRegistry, networkRegistry, "OperatorNetworkOptInService")
        );
        address vaultImpl =
            vm.deployCode(_art("core", "Vault"), abi.encode(delegatorFactory, slasherFactory, vaultFactory));
        IOwnableFactory(vaultFactory).whitelist(vaultImpl); // version 1
        address nrdImpl = vm.deployCode(
            _art("core", "NetworkRestakeDelegator"),
            abi.encode(networkRegistry, vaultFactory, vaultOptIn, networkOptIn, delegatorFactory, uint64(0))
        );
        IOwnableFactory(delegatorFactory).whitelist(nrdImpl); // type 0 = NETWORK_RESTAKE
        address slasherImpl =
            vm.deployCode(_art("core", "Slasher"), abi.encode(vaultFactory, nms, slasherFactory, uint64(0)));
        IOwnableFactory(slasherFactory).whitelist(slasherImpl); // type 0 = INSTANT
        address configurator = vm.deployCode(
            _art("core", "VaultConfigurator"), abi.encode(vaultFactory, delegatorFactory, slasherFactory)
        );
        address dsrImpl =
            vm.deployCode(_art("rewards", "DefaultStakerRewards"), abi.encode(vaultFactory, nms));
        address dsrFactory = vm.deployCode(_art("rewards", "DefaultStakerRewardsFactory"), abi.encode(dsrImpl));
        address brImpl = vm.deployCode(_art("burners", "BurnerRouter"));
        address brFactory = vm.deployCode(_art("burners", "BurnerRouterFactory"), abi.encode(brImpl));
        vm.stopPrank();

        symbioticAb.factories.vaultFactory = vaultFactory;
        symbioticAb.factories.delegatorFactory = delegatorFactory;
        symbioticAb.factories.slasherFactory = slasherFactory;
        symbioticAb.factories.defaultStakerRewardsFactory = dsrFactory;
        symbioticAb.factories.burnerRouterFactory = brFactory;
        symbioticAb.registries.networkRegistry = networkRegistry;
        symbioticAb.registries.vaultRegistry = vaultFactory;
        symbioticAb.registries.operatorRegistry = operatorRegistry;
        symbioticAb.services.networkMiddlewareService = nms;
        symbioticAb.services.vaultOptInService = vaultOptIn;
        symbioticAb.services.networkOptInService = networkOptIn;
        symbioticAb.services.vaultConfigurator = configurator;
    }

    /// mirrors the non-mock branch of TestDeployer._deployCapTestEnvironment, with nAgents fresh agents
    function _setUpReal(uint256 nAgents, uint256 feeAllowed) internal {
        _deployCapTestEnvironment();
        _deployLocalSymbiotic();
        for (uint256 i = 0; i < nAgents; i++) {
            ragents.push(makeAddr(string.concat("ragent", vm.toString(i))));
        }

        vm.startPrank(env.users.deployer);
        adapter = _deploySymbioticNetworkAdapterInfra(
            env.infra,
            symbioticAb,
            _deploySymbioticNetworkAdapterImplems(),
            SymbioticNetworkAdapterParams({ vaultEpochDuration: 7 days, feeAllowed: feeAllowed })
        );
        mwr = SymbioticNetworkMiddleware(adapter.networkMiddleware);
        vm.startPrank(env.users.delegation_admin);
        _registerNetworkForCapDelegation(env.infra, adapter.networkMiddleware);
        vm.startPrank(env.users.access_control_admin);
        _initSymbioticNetworkAdapterAccessControl(env.infra, adapter, env.users);
        vm.startPrank(env.users.middleware_admin);
        _registerCapNetwork(symbioticAb, adapter);
        for (uint256 i = 0; i < nAgents; i++) {
            vm.startPrank(ragents[i]);
            _agentRegisterAsOperator(symbioticAb);
            _agentOptInToSymbioticNetwork(symbioticAb, adapter);
        }
        vm.startPrank(env.users.delegation_admin);
        for (uint256 i = 0; i < nAgents; i++) {
            _addAgentToDelegationContract(env.infra, ragents[i], adapter.networkMiddleware);
        }
        vm.startPrank(env.users.rate_oracle_admin);
        for (uint256 i = 0; i < nAgents; i++) {
            Oracle(env.infra.oracle).setRestakerRate(ragents[i], 0.05e27);
        }

        // vault (same params as TestDeployer._deployAndConfigureTestnetSymbioticVault)
        address vaultAdmin = makeAddr("vault_admin");
        vm.startPrank(vaultAdmin);
        sv = _deploySymbioticVault(
            symbioticAb,
            SymbioticVaultParams({
                vault_admin: vaultAdmin,
                collateral: address(weth),
                vaultEpochDuration: 7 days,
                burnerRouterDelay: 0
            })
        );
        vm.startPrank(env.users.staker_rewards_admin);
        rw = _deploySymbioticRestakerRewardContract(symbioticAb, env.users, sv);
        vm.startPrank(vaultAdmin);
        _registerCapNetworkInVault(adapter, sv);
        vm.startPrank(env.users.middleware_admin);
        _registerVaultInNetworkMiddleware(adapter, sv, rw);
        for (uint256 i = 0; i < nAgents; i++) {
            _registerAgentInNetworkMiddleware(adapter, sv, ragents[i]);
        }
        for (uint256 i = 0; i < nAgents; i++) {
            vm.startPrank(ragents[i]);
            _agentOptInToSymbioticVault(symbioticAb, sv);
        }
        vm.startPrank(env.users.middleware_admin);
        for (uint256 i = 0; i < nAgents; i++) {
            _networkOptInToSymbioticVault(adapter, sv, ragents[i]);
        }
        vm.startPrank(vaultAdmin);
        for (uint256 i = 0; i < nAgents; i++) {
            _symbioticVaultDelegateToAgent(sv, adapter, ragents[i], type(uint256).max);
        }
        vm.stopPrank();
        _initTestUserMintCapToken(usdVault, makeAddr("cusd_holder"), 50_000e18); // cUSD holders = lenders
        liq = env.testUsers.liquidator;
    }

    function _restake(address who, uint256 amount) internal {
        MockERC20(address(weth)).mint(who, amount);
        vm.startPrank(who);
        IERC20(address(weth)).approve(sv.vault, amount);
        ISymVault(sv.vault).deposit(who, amount);
        vm.stopPrank();
    }
}
