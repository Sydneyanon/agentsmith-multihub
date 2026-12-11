// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {MultiStrategyVault} from "../../contracts/core/MultiStrategyVault.sol";
import {IStrategy} from "../../contracts/interfaces/core/IStrategy.sol";
import {StrategySupplyAAVEv3} from "../../contracts/core/strategies/StrategySupplyAAVEv3.sol";
import {DataTypes} from "../../contracts/interfaces/aave/v3/DataTypes.sol";

contract Tok6 is ERC20 {
    constructor(string memory n) ERC20(n, n) {}
    function decimals() public pure override returns (uint8) {
        return 6;
    }
    function mint(address to, uint256 a) external {
        _mint(to, a);
    }
    function burn(address f, uint256 a) external {
        _burn(f, a);
    }
}

contract Pool6 {
    Tok6 public asset;
    Tok6 public aToken;
    constructor(Tok6 a) {
        asset = a;
        aToken = new Tok6("aUSD");
    }
    function supply(address, uint256 amount, address onBehalfOf, uint16) external {
        asset.transferFrom(msg.sender, address(this), amount);
        aToken.mint(onBehalfOf, amount);
    }
    function withdraw(address, uint256 amount, address to) external returns (uint256) {
        aToken.burn(msg.sender, amount);
        asset.transfer(to, amount);
        return amount;
    }
    function getReserveData(address) external view returns (DataTypes.ReserveData memory r) {
        r.aTokenAddress = address(aToken);
    }
}

contract ReviewC7Test is Test {
    // C-07: StrategySupplyAAVEv3 reports balance scaled to 18 decimals while deploy/undeploy use native units
    function test_C07_aaveSupplyLowDecimalsMispriced() public {
        Tok6 usd = new Tok6("USD");
        Pool6 pool = new Pool6(usd);
        StrategySupplyAAVEv3 s = new StrategySupplyAAVEv3(address(this), address(usd), address(pool));
        MultiStrategyVault impl = new MultiStrategyVault();
        IStrategy[] memory ss = new IStrategy[](1);
        ss[0] = IStrategy(address(s));
        uint16[] memory ws = new uint16[](1);
        ws[0] = 10000;
        bytes memory init = abi.encodeCall(
            MultiStrategyVault.initialize,
            (address(this), "V", "V", address(usd), ss, ws, address(0xE7))
        );
        MultiStrategyVault v = MultiStrategyVault(payable(address(new ERC1967Proxy(address(impl), init))));
        s.transferOwnership(address(v));

        address a = address(0xA1);
        address b = address(0xB2);
        usd.mint(a, 1000e6);
        usd.mint(b, 1000e6);
        vm.prank(a);
        usd.approve(address(v), type(uint256).max);
        vm.prank(b);
        usd.approve(address(v), type(uint256).max);

        vm.prank(a);
        v.deposit(100e6, a);
        assertEq(v.totalAssets(), 100e18, "100 USD reported as 1e20 units");

        // second depositor: 1 USD mints zero shares, the funds accrue to the first holder
        vm.prank(b);
        uint256 sh = v.deposit(1e6, b);
        assertEq(sh, 0, "1 USD deposit minted zero shares");
        assertEq(usd.balanceOf(b), 999e6);

        // first depositor cannot withdraw: undeploy asks the pool for 1e12x the real balance
        uint256 half = v.balanceOf(a) / 2;
        vm.prank(a);
        vm.expectRevert();
        v.redeem(half, a, a);
    }
}
