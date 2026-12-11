// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC4626} from "@openzeppelin/contracts/token/ERC20/extensions/ERC4626.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {DataTypes} from "contracts/interfaces/aave/v3/DataTypes.sol";
import {Vault} from "contracts/core/Vault.sol";
import {MultiStrategyVault} from "contracts/core/MultiStrategyVault.sol";
import {VaultRouter} from "contracts/core/VaultRouter.sol";
import {IStrategy} from "contracts/interfaces/core/IStrategy.sol";
import {IVault} from "contracts/interfaces/core/IVault.sol";
import {IWETH} from "contracts/interfaces/tokens/IWETH.sol";
import {WETH} from "contracts/mocks/WETH.sol";
import {StrategySupplyAAVEv3} from "contracts/core/strategies/StrategySupplyAAVEv3.sol";
import {StrategySupplyERC4626} from "contracts/core/strategies/StrategySupplyERC4626.sol";
import {Command} from "contracts/core/MultiCommand.sol";
import {Commands} from "contracts/core/router/Commands.sol";

contract TokA is ERC20 {
    uint8 private _d;
    constructor(string memory n, uint8 d_) ERC20(n, n) { _d = d_; }
    function decimals() public view override returns (uint8) { return _d; }
    function mint(address to, uint256 a) external { _mint(to, a); }
    function burnFrom_(address from, uint256 a) external { _burn(from, a); }
}

/// Minimal AAVE v3 pool: aToken 1:1 with deposits, yield = extra aToken minted (test backs it with asset).
contract MiniAave {
    mapping(address => TokA) public aTok;
    function list(address asset) external returns (address) {
        TokA t = new TokA("aTok", ERC20(asset).decimals());
        aTok[asset] = t;
        return address(t);
    }
    function supply(address asset, uint256 amount, address onBehalfOf, uint16) external {
        IERC20(asset).transferFrom(msg.sender, address(this), amount);
        aTok[asset].mint(onBehalfOf, amount);
    }
    function withdraw(address asset, uint256 amount, address to) external returns (uint256) {
        aTok[asset].burnFrom_(msg.sender, amount); // reverts if the caller's aToken balance is short, like AAVE
        IERC20(asset).transfer(to, amount);
        return amount;
    }
    function getReserveData(address asset) external view returns (DataTypes.ReserveData memory r) {
        r.aTokenAddress = address(aTok[asset]);
    }
    function accrue(address asset, address user, uint256 amount) external {
        TokA(asset).mint(address(this), amount);
        aTok[asset].mint(user, amount);
    }
}

contract OZ4626 is ERC4626 {
    constructor(IERC20 a) ERC4626(a) ERC20("u4626", "u4626") {}
}

abstract contract BaseA is Test {
    address internal owner = address(0xA11CE);
    address internal alice = address(0xA1);
    address internal bob = address(0xB0B);
    address internal attacker = address(0xBAD);
    address internal feeRx = address(0xFEE);
    WETH internal weth;

    function _weth() internal returns (address) {
        if (address(weth) == address(0)) weth = new WETH();
        return address(weth);
    }

    function _vault(address asset, IStrategy strat) internal returns (Vault v) {
        Vault impl = new Vault();
        bytes memory init = abi.encodeCall(Vault.initialize, (owner, "bv", "bv", asset, strat, _weth()));
        v = Vault(payable(address(new ERC1967Proxy(address(impl), init))));
    }

    function _msvault(address asset, IStrategy[] memory s, uint16[] memory w) internal returns (MultiStrategyVault v) {
        MultiStrategyVault impl = new MultiStrategyVault();
        bytes memory init = abi.encodeCall(MultiStrategyVault.initialize, (owner, "mv", "mv", asset, s, w, _weth()));
        v = MultiStrategyVault(payable(address(new ERC1967Proxy(address(impl), init))));
    }

    function _router() internal returns (VaultRouter r) {
        VaultRouter impl = new VaultRouter();
        bytes memory init = abi.encodeCall(VaultRouter.initialize, (owner, IWETH(_weth())));
        r = VaultRouter(payable(address(new ERC1967Proxy(address(impl), init))));
    }

    /// AAVE supply strategy owned by a fresh single-strategy Vault
    function _aaveVault(TokA t, MiniAave pool) internal returns (Vault v, StrategySupplyAAVEv3 s) {
        pool.list(address(t));
        s = new StrategySupplyAAVEv3(address(this), address(t), address(pool));
        v = _vault(address(t), IStrategy(address(s)));
        s.transferOwnership(address(v));
    }

    function _deposit(address vault, TokA t, address who, uint256 amt) internal returns (uint256 sh) {
        t.mint(who, amt);
        vm.startPrank(who);
        t.approve(vault, amt);
        sh = Vault(payable(vault)).deposit(amt, who);
        vm.stopPrank();
    }

    function _harvestCmd() internal pure returns (IVault.RebalanceCommand[] memory c) {
        c = new IVault.RebalanceCommand[](1);
        c[0] = IVault.RebalanceCommand({action: 1, data: ""});
    }
}
