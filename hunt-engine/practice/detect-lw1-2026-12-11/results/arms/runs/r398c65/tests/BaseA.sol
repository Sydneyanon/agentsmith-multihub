// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { Prime } from "../../contracts/Tokens/Prime/Prime.sol";
import { PrimeLiquidityProvider } from "../../contracts/Tokens/Prime/PrimeLiquidityProvider.sol";

contract AToken {
    string public name;
    uint8 public decimals;
    mapping(address => uint256) public balanceOf;
    uint256 public totalSupply;

    constructor(string memory n, uint8 d) {
        name = n;
        decimals = d;
    }

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
        totalSupply += a;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        balanceOf[f] -= a;
        balanceOf[to] += a;
        return true;
    }
}

contract AACM {
    mapping(address => bool) public admin;

    function setAdmin(address a, bool b) external {
        admin[a] = b;
    }

    function isAllowedToCall(address account, string calldata) external view returns (bool) {
        return admin[account];
    }
}

contract AVault {
    address public xvsAddress;
    mapping(address => uint256) public amount;
    mapping(address => uint256) public pending;

    constructor(address x) {
        xvsAddress = x;
    }

    function set(address u, uint256 a, uint256 p) external {
        amount[u] = a;
        pending[u] = p;
    }

    function getUserInfo(address, uint256, address u) external view returns (uint256, uint256, uint256) {
        return (amount[u], 0, pending[u]);
    }
}

contract AOracle {
    mapping(address => uint256) public price; // asset => price
    mapping(address => uint256) public uprice; // vToken => underlying price

    function setPrice(address a, uint256 p) external {
        price[a] = p;
    }

    function setUnderlyingPrice(address v, uint256 p) external {
        uprice[v] = p;
    }

    function getPrice(address a) external view returns (uint256) {
        return price[a];
    }

    function getUnderlyingPrice(address v) external view returns (uint256) {
        return uprice[v];
    }

    function updatePrice(address) external {}

    function updateAssetPrice(address) external {}
}

contract AComptroller {
    function markets(address) external pure returns (bool) {
        return true;
    }

    function isComptroller() external pure returns (bool) {
        return true;
    }
}

contract AVToken {
    address public underlying;
    uint8 public constant decimals = 8;
    mapping(address => uint256) public balanceOf;
    mapping(address => uint256) public borrowBalanceStored;

    constructor(address u) {
        underlying = u;
    }

    function setSupply(address user, uint256 underlyingAmount) external {
        balanceOf[user] = underlyingAmount; // exchange rate 1e18 => supply == balance
    }

    function exchangeRateStored() external pure returns (uint256) {
        return 1e18;
    }

    function totalBorrows() external pure returns (uint256) {
        return 0;
    }

    function borrowRatePerBlock() external pure returns (uint256) {
        return 0;
    }

    function reserveFactorMantissa() external pure returns (uint256) {
        return 0;
    }
}

/// simple PSR: no income (keeps the PLP path isolated)
contract APSR {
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

contract BaseA is Test {
    Prime prime;
    PrimeLiquidityProvider plp;
    AACM acm;
    AVault vault;
    AOracle oracle;
    AComptroller comptroller;
    AToken xvs;
    AToken btc;
    AVToken vBTC;
    address psr;
    address admin = address(0xAD);
    address constant WBNB = address(0xB1);
    address constant VBNB = address(0xB2);

    function _deploy(address psr_, uint256 plpSpeed) internal {
        if (address(acm) == address(0)) acm = new AACM();
        acm.setAdmin(admin, true);
        xvs = new AToken("XVS", 18);
        btc = new AToken("BTCB", 18);
        vault = new AVault(address(xvs));
        oracle = new AOracle();
        if (address(comptroller) == address(0)) comptroller = new AComptroller();
        vBTC = new AVToken(address(btc));
        psr = psr_ == address(0) ? address(new APSR()) : psr_;

        oracle.setPrice(address(xvs), 5e18); // $5
        oracle.setUnderlyingPrice(address(vBTC), 30_000e18); // $30k, 18-dec underlying

        address[] memory toks = new address[](1);
        toks[0] = address(btc);
        uint256[] memory speeds = new uint256[](1);
        speeds[0] = plpSpeed;
        PrimeLiquidityProvider plpImpl = new PrimeLiquidityProvider();
        plp = PrimeLiquidityProvider(
            address(
                new ERC1967Proxy(
                    address(plpImpl),
                    abi.encodeWithSelector(PrimeLiquidityProvider.initialize.selector, address(acm), toks, speeds)
                )
            )
        );

        Prime primeImpl = new Prime(WBNB, VBNB, 10_512_000);
        prime = Prime(
            address(
                new ERC1967Proxy(
                    address(primeImpl),
                    abi.encodeWithSelector(
                        Prime.initialize.selector,
                        address(vault),
                        address(xvs),
                        uint256(0),
                        uint128(1),
                        uint128(2),
                        address(acm),
                        psr,
                        address(plp),
                        address(comptroller),
                        address(oracle),
                        uint256(20)
                    )
                )
            )
        );
        plp.setPrimeToken(address(prime));

        vm.startPrank(admin);
        prime.setLimit(100, 1000);
        prime.addMarket(address(vBTC), 2e18, 4e18);
        prime.togglePause(); // unpause claims
        vm.stopPrank();
    }

    function _user(uint256 i) internal pure returns (address) {
        return address(uint160(0x10000 + i));
    }

    /// user i: `x` XVS staked, `s` BTC wei supplied
    function _setupUser(address u, uint256 x, uint256 s) internal {
        vault.set(u, x, 0);
        vBTC.setSupply(u, s);
    }

    function _issue(address u, bool irrevocable) internal {
        address[] memory us = new address[](1);
        us[0] = u;
        vm.prank(admin);
        prime.issue(irrevocable, us);
    }
}
