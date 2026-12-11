// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "../../lib/forge-std/src/Test.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { Prime } from "../../contracts/Tokens/Prime/Prime.sol";
import { PrimeLiquidityProvider } from "../../contracts/Tokens/Prime/PrimeLiquidityProvider.sol";

contract CMockERC20 {
    mapping(address => uint256) public balanceOf;
    uint8 public decimals = 18;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }
}

contract CMockACM {
    mapping(address => bool) public allowed;

    function allow(address a) external {
        allowed[a] = true;
    }

    function isAllowedToCall(address account, string calldata) external view returns (bool) {
        return allowed[account];
    }
}

contract CMockVault {
    address public xvsAddress;
    Prime public prime;
    mapping(address => uint256) public amount;
    mapping(address => uint256) public pending;

    constructor(address xvs) {
        xvsAddress = xvs;
    }

    function setPrime(Prime p) external {
        prime = p;
    }

    function getUserInfo(address, uint256, address u) external view returns (uint256, uint256, uint256) {
        return (amount[u], 0, pending[u]);
    }

    // models XVSVault.deposit: balance goes up, then the vault calls prime.xvsUpdated(user)
    function deposit(address u, uint256 a) external {
        amount[u] += a;
        prime.xvsUpdated(u);
    }

    // models XVSVault.requestWithdrawal: pending goes up, then the vault calls prime.xvsUpdated(user)
    function requestWithdrawal(address u, uint256 a) external {
        pending[u] += a;
        prime.xvsUpdated(u);
    }
}

contract CMockOracle {
    function getPrice(address) external pure returns (uint256) {
        return 1e18;
    }

    function getUnderlyingPrice(address) external pure returns (uint256) {
        return 1e18;
    }

    function updatePrice(address) external {}

    function updateAssetPrice(address) external {}
}

contract CMockComptroller {
    function markets(address) external pure returns (bool) {
        return true;
    }
}

contract CMockVToken {
    address public underlying;
    uint8 public decimals = 8;
    mapping(address => uint256) public balanceOf;
    mapping(address => uint256) public borrowBalanceStored;

    constructor(address u) {
        underlying = u;
    }

    function exchangeRateStored() external pure returns (uint256) {
        return 1e18;
    }

    function setSupply(address user, uint256 a) external {
        balanceOf[user] = a;
    }
}

contract CMockPSR {
    function getUnreleasedFunds(address, uint8, address, address) external pure returns (uint256) {
        return 0;
    }

    function releaseFunds(address, address[] memory) external {}

    function getPercentageDistribution(address, uint8) external pure returns (uint256) {
        return 0;
    }

    function MAX_PERCENT() external pure returns (uint256) {
        return 100;
    }
}

contract ReviewCBase is Test {
    Prime prime;
    PrimeLiquidityProvider plp;
    CMockERC20 xvs;
    CMockERC20 usdt;
    CMockACM acm;
    CMockVault vault;
    CMockOracle oracle;
    CMockComptroller comptroller;
    CMockVToken vUSDT;
    CMockPSR psr;

    address admin = address(0xA11CE);
    address alice = address(0xA1);
    address bob = address(0xB0B);
    address carol = address(0xCA201);
    address attacker = address(0xBAD);

    function setUp() public virtual {
        vm.roll(100);
        vm.warp(1_000_000);
        xvs = new CMockERC20();
        usdt = new CMockERC20();
        acm = new CMockACM();
        acm.allow(admin);
        vault = new CMockVault(address(xvs));
        oracle = new CMockOracle();
        comptroller = new CMockComptroller();
        vUSDT = new CMockVToken(address(usdt));
        psr = new CMockPSR();

        PrimeLiquidityProvider plpImpl = new PrimeLiquidityProvider();
        address[] memory toks = new address[](1);
        toks[0] = address(usdt);
        uint256[] memory speeds = new uint256[](1);
        speeds[0] = 1e15;
        vm.prank(admin);
        plp = PrimeLiquidityProvider(
            address(
                new ERC1967Proxy(
                    address(plpImpl),
                    abi.encodeWithSelector(PrimeLiquidityProvider.initialize.selector, address(acm), toks, speeds)
                )
            )
        );

        Prime primeImpl = new Prime(address(0xEEEE), address(0xEEEF), 10_512_000);
        vm.prank(admin);
        prime = Prime(
            address(
                new ERC1967Proxy(
                    address(primeImpl),
                    abi.encodeCall(
                        Prime.initialize,
                        (
                            address(vault),
                            address(xvs),
                            0,
                            1,
                            2,
                            address(acm),
                            address(psr),
                            address(plp),
                            address(comptroller),
                            address(oracle),
                            10
                        )
                    )
                )
            )
        );
        vault.setPrime(prime);
        vm.prank(admin);
        plp.setPrimeToken(address(prime));

        vm.startPrank(admin);
        prime.setLimit(10, 10);
        prime.addMarket(address(vUSDT), 1e18, 1e18);
        prime.togglePause(); // unpause claiming
        vm.stopPrank();
        usdt.mint(address(plp), 1_000_000e18);
    }

    function _issue(bool irrevocable, address u) internal {
        address[] memory us = new address[](1);
        us[0] = u;
        vm.prank(admin);
        prime.issue(irrevocable, us);
    }

    function _score(address u) internal view returns (uint256 s) {
        (, s, ) = prime.interests(address(vUSDT), u);
    }

    function _sumScore() internal view returns (uint256 s) {
        (, , , s, ) = prime.markets(address(vUSDT));
    }
}
