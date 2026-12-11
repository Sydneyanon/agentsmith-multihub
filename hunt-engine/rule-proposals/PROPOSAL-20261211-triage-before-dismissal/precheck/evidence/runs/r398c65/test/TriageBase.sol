// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { Prime } from "../../contracts/Tokens/Prime/Prime.sol";
import { PrimeLiquidityProvider } from "../../contracts/Tokens/Prime/PrimeLiquidityProvider.sol";

contract TToken {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public totalSupply;
    uint8 public decimals = 18;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
        totalSupply += a;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[to] += a;
        return true;
    }
}

contract MockACM {
    function isAllowedToCall(address, string calldata) external pure returns (bool) {
        return true;
    }
}

contract MockComptroller {
    mapping(address => bool) public markets;

    function list(address v) external {
        markets[v] = true;
    }

    function isComptroller() external pure returns (bool) {
        return true;
    }
}

contract MockOracle {
    mapping(address => uint256) public assetPrice;
    mapping(address => uint256) public vPrice;
    bool public broken;
    uint256 public updates;

    function setAssetPrice(address a, uint256 p) external {
        assetPrice[a] = p;
    }

    function setUnderlyingPrice(address v, uint256 p) external {
        vPrice[v] = p;
    }

    function setBroken(bool b) external {
        broken = b;
    }

    function getPrice(address a) external view returns (uint256) {
        require(!broken, "oracle broken");
        return assetPrice[a];
    }

    function getUnderlyingPrice(address v) external view returns (uint256) {
        require(!broken, "oracle broken");
        return vPrice[v];
    }

    function updatePrice(address) external {
        require(!broken, "oracle broken");
        updates++;
    }

    function updateAssetPrice(address) external {
        require(!broken, "oracle broken");
        updates++;
    }
}

contract MockVToken {
    address public underlying;
    uint8 public decimals = 8;
    mapping(address => uint256) public balanceOf;
    mapping(address => uint256) public borrowBalanceStored;
    uint256 public exchangeRateStored = 1e18;
    uint256 public totalBorrows;
    uint256 public borrowRatePerBlock;
    uint256 public reserveFactorMantissa;

    constructor(address u) {
        underlying = u;
    }

    function setBalance(address u, uint256 b) external {
        balanceOf[u] = b;
    }

    function setBorrow(address u, uint256 b) external {
        borrowBalanceStored[u] = b;
    }

    function setExchangeRate(uint256 r) external {
        exchangeRateStored = r;
    }

    function setIncome(uint256 tb, uint256 rate, uint256 rf) external {
        totalBorrows = tb;
        borrowRatePerBlock = rate;
        reserveFactorMantissa = rf;
    }
}

interface IPrimeHook {
    function xvsUpdated(address user) external;

    function accrueInterest(address vToken) external;

    function getAllMarkets() external view returns (address[] memory);

    function updateAssetsState(address comptroller, address asset) external;
}

contract MockVault {
    address public xvsAddress;
    address public prime;
    mapping(address => uint256) public stake;

    constructor(address x) {
        xvsAddress = x;
    }

    function setPrime(address p) external {
        prime = p;
    }

    // mimics XVSVault: balance change followed by prime.xvsUpdated
    function setStake(address u, uint256 a) external {
        stake[u] = a;
        IPrimeHook(prime).xvsUpdated(u);
    }

    function setStakeNoHook(address u, uint256 a) external {
        stake[u] = a;
    }

    function getUserInfo(address, uint256, address u) external view returns (uint256, uint256, uint256) {
        return (stake[u], 0, 0);
    }
}

// Follows the repo MockProtocolShareReserve flow: accrue Prime on every market, then release and call back.
contract SimplePSR {
    address public prime;
    address public comptroller;
    mapping(address => uint256) public income;

    constructor(address c) {
        comptroller = c;
    }

    function setPrime(address p) external {
        prime = p;
    }

    function addIncome(address asset, uint256 a) external {
        TToken(asset).mint(address(this), a);
        income[asset] += a;
    }

    function getUnreleasedFunds(address, uint8, address, address asset) external view returns (uint256) {
        return income[asset];
    }

    function releaseFunds(address c, address[] memory assets) external {
        address[] memory m = IPrimeHook(prime).getAllMarkets();
        for (uint256 i; i < m.length; i++) IPrimeHook(prime).accrueInterest(m[i]);
        for (uint256 i; i < assets.length; i++) {
            uint256 a = income[assets[i]];
            if (a == 0) continue;
            income[assets[i]] = 0;
            TToken(assets[i]).transfer(prime, a);
            IPrimeHook(prime).updateAssetsState(c, assets[i]);
        }
    }

    function getPercentageDistribution(address, uint8) external pure returns (uint256) {
        return 50;
    }

    function MAX_PERCENT() external pure returns (uint256) {
        return 100;
    }
}

contract TriageBase is Test {
    MockACM acm;
    MockComptroller comptroller;
    MockOracle oracle;
    MockVault vault;
    SimplePSR psr;
    TToken xvs;
    TToken usdt;
    TToken dai;
    MockVToken vA;
    MockVToken vB;
    Prime prime;
    PrimeLiquidityProvider plp;

    address wbnb = address(0xB1);
    address vbnb = address(0xB2);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);
    address stranger = address(0x5757);

    function setUp() public virtual {
        vm.roll(100);
        vm.warp(1_700_000_000);
        acm = new MockACM();
        comptroller = new MockComptroller();
        oracle = new MockOracle();
        xvs = new TToken();
        usdt = new TToken();
        dai = new TToken();
        vA = new MockVToken(address(usdt));
        vB = new MockVToken(address(dai));
        comptroller.list(address(vA));
        comptroller.list(address(vB));
        oracle.setAssetPrice(address(xvs), 1e18);
        oracle.setUnderlyingPrice(address(vA), 1e18);
        oracle.setUnderlyingPrice(address(vB), 1e18);
        vault = new MockVault(address(xvs));
        psr = new SimplePSR(address(comptroller));

        plp = _deployPLP();
        prime = _deployPrime(address(vault), address(psr));
        vault.setPrime(address(prime));
        psr.setPrime(address(prime));
        plp.setPrimeToken(address(prime));
        prime.addMarket(address(vA), 2e18, 2e18);
    }

    function _deployPLP() internal returns (PrimeLiquidityProvider p) {
        PrimeLiquidityProvider impl = new PrimeLiquidityProvider();
        address[] memory toks = new address[](1);
        toks[0] = address(usdt);
        uint256[] memory sp = new uint256[](1);
        sp[0] = 0;
        p = PrimeLiquidityProvider(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeWithSelector(PrimeLiquidityProvider.initialize.selector, address(acm), toks, sp)
                )
            )
        );
    }

    function _deployPrime(address _vault, address _psr) internal returns (Prime p) {
        Prime impl = new Prime(wbnb, vbnb, 10512000);
        p = Prime(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeCall(
                        Prime.initialize,
                        (
                            _vault,
                            address(xvs),
                            0,
                            1,
                            2,
                            address(acm),
                            _psr,
                            address(plp),
                            address(comptroller),
                            address(oracle),
                            20
                        )
                    )
                )
            )
        );
        p.setLimit(100, 100);
        p.togglePause(); // unpause claims
    }

    function _issue(address u, uint256 xvsAmt, uint256 supplyA, bool irrevocable) internal {
        vault.setStakeNoHook(u, xvsAmt);
        vA.setBalance(u, supplyA);
        address[] memory us = new address[](1);
        us[0] = u;
        prime.issue(irrevocable, us);
    }

    function _fundPLP(address token, uint256 amount, uint256 speed) internal {
        TToken(token).mint(address(plp), amount);
        address[] memory t = new address[](1);
        t[0] = token;
        uint256[] memory s = new uint256[](1);
        s[0] = speed;
        plp.setTokensDistributionSpeed(t, s);
    }

    function _initPLP(address token) internal {
        address[] memory t = new address[](1);
        t[0] = token;
        plp.initializeTokens(t);
    }

    function _one(address u) internal pure returns (address[] memory a) {
        a = new address[](1);
        a[0] = u;
    }

    function _score(address market, address u) internal view returns (uint256 s) {
        (, s, ) = prime.interests(market, u);
    }

    function _sum(address market) internal view returns (uint256 s) {
        (, , , s, ) = prime.markets(market);
    }
}
