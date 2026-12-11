// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import { IERC20Upgradeable } from "@openzeppelin/contracts-upgradeable/token/ERC20/IERC20Upgradeable.sol";
import { ERC1967Proxy } from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import { Prime } from "../../contracts/Tokens/Prime/Prime.sol";
import { PrimeLiquidityProvider } from "../../contracts/Tokens/Prime/PrimeLiquidityProvider.sol";
import { MockProtocolShareReserve, IMockProtocolShareReserve } from "../../contracts/test/MockProtocolShareReserve.sol";

contract RAToken {
    string public name = "T";
    uint8 public decimals;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    uint256 public totalSupply;

    constructor(uint8 d) {
        decimals = d;
    }

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
        totalSupply += a;
    }

    function burnFrom(address from, uint256 a) external {
        balanceOf[from] -= a;
        totalSupply -= a;
    }

    function transfer(address to, uint256 a) external returns (bool) {
        balanceOf[msg.sender] -= a;
        balanceOf[to] += a;
        return true;
    }

    function approve(address s, uint256 a) external returns (bool) {
        allowance[msg.sender][s] = a;
        return true;
    }

    function transferFrom(address f, address t, uint256 a) external returns (bool) {
        allowance[f][msg.sender] -= a;
        balanceOf[f] -= a;
        balanceOf[t] += a;
        return true;
    }
}

contract RAVToken {
    address public underlying;
    uint8 public decimals = 8;
    mapping(address => uint256) public balanceOf;
    mapping(address => uint256) public borrowBalanceStored;
    uint256 public exchangeRateStored = 1e18; // 1 vToken unit == 1 underlying unit (simplifies maths)
    uint256 public totalBorrows;
    uint256 public borrowRatePerBlock;
    uint256 public reserveFactorMantissa;

    constructor(address u) {
        underlying = u;
    }

    function setSupply(address a, uint256 v) external {
        balanceOf[a] = v;
    }

    function setBorrow(address a, uint256 v) external {
        borrowBalanceStored[a] = v;
    }

    function setMarketIncome(uint256 tb, uint256 rate, uint256 rf) external {
        totalBorrows = tb;
        borrowRatePerBlock = rate;
        reserveFactorMantissa = rf;
    }
}

contract RAOracle {
    mapping(address => uint256) public price; // asset => price
    mapping(address => uint256) public uPrice; // vToken => price

    function set(address asset, uint256 p) external {
        price[asset] = p;
    }

    function setU(address vt, uint256 p) external {
        uPrice[vt] = p;
    }

    function getPrice(address a) external view returns (uint256) {
        return price[a];
    }

    function getUnderlyingPrice(address v) external view returns (uint256) {
        return uPrice[v];
    }

    function updatePrice(address) external {}

    function updateAssetPrice(address) external {}
}

interface IPrimeHook {
    function xvsUpdated(address user) external;
}

contract RAVault {
    address public xvsAddress;
    IPrimeHook public prime;
    mapping(address => uint256) public amount;
    mapping(address => uint256) public pending;

    constructor(address x) {
        xvsAddress = x;
    }

    function setPrime(address p) external {
        prime = IPrimeHook(p);
    }

    // emulates XVSVault.deposit / requestWithdrawal: change balance then call the hook
    function setStake(address user, uint256 a) external {
        amount[user] = a;
        prime.xvsUpdated(user);
    }

    function getUserInfo(address, uint256, address user) external view returns (uint256, uint256, uint256) {
        return (amount[user], 0, pending[user]);
    }
}

contract RAComptroller {
    function markets(address) external pure returns (bool) {
        return true;
    }

    function isComptroller() external pure returns (bool) {
        return true;
    }
}

contract RAACM {
    address public admin;

    constructor(address a) {
        admin = a;
    }

    function isAllowedToCall(address account, string calldata) external view returns (bool) {
        return account == admin;
    }
}

// Simple PSR with no income, used where PSR is not the subject.
contract RASimplePSR {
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

contract RATreasury {
    function updateAssetsState(address, address) external {}
}

contract ReviewABase is Test {
    address admin = address(this);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address attacker = address(0xBAD);

    RAToken xvs;
    RAToken usdt;
    RAToken wbnb;
    RAVToken vUsdt;
    RAOracle oracle;
    RAVault vault;
    RAComptroller comp;
    RAACM acm;
    PrimeLiquidityProvider plp;
    Prime prime;
    address psr;

    function _deployCommon(uint8 underlyingDecimals) internal {
        vm.roll(100);
        xvs = new RAToken(18);
        usdt = new RAToken(underlyingDecimals);
        wbnb = new RAToken(18);
        vUsdt = new RAVToken(address(usdt));
        oracle = new RAOracle();
        oracle.set(address(xvs), 5e18);
        oracle.setU(address(vUsdt), 1e18 * (10 ** (18 - underlyingDecimals)));
        vault = new RAVault(address(xvs));
        comp = new RAComptroller();
        acm = new RAACM(admin);
    }

    function _deployPLP(uint256 speed) internal {
        PrimeLiquidityProvider impl = new PrimeLiquidityProvider();
        address[] memory toks = new address[](1);
        toks[0] = address(usdt);
        uint256[] memory sp = new uint256[](1);
        sp[0] = speed;
        plp = PrimeLiquidityProvider(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeWithSelector(PrimeLiquidityProvider.initialize.selector, address(acm), toks, sp)
                )
            )
        );
    }

    function _deployPrime() internal {
        Prime impl = new Prime(address(wbnb), address(0xBB), 10512000);
        prime = Prime(
            address(
                new ERC1967Proxy(
                    address(impl),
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
                        address(comp),
                        address(oracle),
                        uint256(20)
                    )
                )
            )
        );
        plp.setPrimeToken(address(prime));
        vault.setPrime(address(prime));
        prime.setLimit(100, 100);
        prime.addMarket(address(vUsdt), 2e18, 4e18);
        prime.togglePause(); // unpause claims
    }

    function setUpDefault() internal {
        _deployCommon(18);
        psr = address(new RASimplePSR());
        _deployPLP(1e16);
        _deployPrime();
    }
}

/// A-01: stakedAt is not cleared when an irrevocable token is issued; after the irrevocable token
/// is burned the user claims a revocable token instantly with zero XVS staked.
contract ReviewA_StakedAt is ReviewABase {
    function setUp() public {
        setUpDefault();
    }

    function test_A01_claimRevocableWithZeroStakeAfterIrrevocableBurn() public {
        // alice stakes the minimum: the vault hook starts her 90-day clock
        vault.setStake(alice, 1000e18);
        uint256 t0 = prime.stakedAt(alice);
        assertGt(t0, 0);

        // governance issues her an irrevocable token (e.g. a promotional grant)
        address[] memory users = new address[](1);
        users[0] = alice;
        prime.issue(true, users);
        assertEq(prime.stakedAt(alice), t0, "stakedAt survives irrevocable issue");

        // alice withdraws all XVS: irrevocable token kept, stakedAt still not reset
        vault.setStake(alice, 0);
        assertEq(prime.stakedAt(alice), t0, "stakedAt survives withdrawal while holding token");

        vm.warp(block.timestamp + 91 days);

        // governance burns the irrevocable token (normal admin action)
        prime.burn(alice);
        (bool exists, ) = prime.tokens(alice);
        assertFalse(exists);

        // alice, with ZERO XVS staked, claims a revocable token immediately
        vm.prank(alice);
        prime.claim();
        (exists, ) = prime.tokens(alice);
        assertTrue(exists, "alice holds a revocable Prime token with 0 XVS staked");
        (uint256 staked, , ) = vault.getUserInfo(address(xvs), 0, alice);
        assertEq(staked, 0);
        assertEq(prime.totalRevocable(), 1);
    }
}

/// A-02: updateScores `continue` skips i++ -> any already-updated user in the list makes the call
/// loop until it runs out of gas. An outsider front-runs the keeper batch with one entry.
contract ReviewA_UpdateScores is ReviewABase {
    function setUp() public {
        setUpDefault();
        vault.setStake(alice, 2000e18);
        vault.setStake(bob, 2000e18);
        address[] memory users = new address[](2);
        users[0] = alice;
        users[1] = bob;
        prime.issue(false, users);
        // governance changes alpha: a score update round starts with 2 pending
        prime.updateAlpha(1, 3);
        assertEq(prime.pendingScoreUpdates(), 2);
    }

    function test_A02_updateScoresInfiniteLoopOnAlreadyUpdatedUser() public {
        // attacker front-runs: updates alice alone
        address[] memory one = new address[](1);
        one[0] = alice;
        vm.prank(attacker);
        prime.updateScores(one);
        assertEq(prime.pendingScoreUpdates(), 1);

        // keeper's batch [alice, bob] now burns all gas it is given and reverts
        address[] memory both = new address[](2);
        both[0] = alice;
        both[1] = bob;
        uint256 g0 = gasleft();
        (bool ok, ) = address(prime).call{ gas: 3_000_000 }(abi.encodeWithSelector(Prime.updateScores.selector, both));
        uint256 used = g0 - gasleft();
        assertFalse(ok, "keeper batch reverted");
        assertGt(used, 2_900_000, "all forwarded gas consumed: infinite loop");
        assertEq(prime.pendingScoreUpdates(), 1, "bob still not updated");
        assertFalse(prime.isScoreUpdated(prime.nextScoreUpdateRoundId(), bob));
    }
}

/// A-03: Prime.updateAssetsState reverts for any asset that is not a Prime market (or any non-core
/// comptroller); the repo's ProtocolShareReserve calls it for every destination on every release,
/// so income of non-Prime assets cannot be released from the PSR at all.
contract ReviewA_PSR is ReviewABase {
    MockProtocolShareReserve mpsr;
    RAToken other; // a non-Prime asset (e.g. any core market without a Prime market)
    RATreasury treasury;

    function setUp() public {
        _deployCommon(18);
        other = new RAToken(18);
        treasury = new RATreasury();
        MockProtocolShareReserve impl = new MockProtocolShareReserve(address(comp), address(wbnb), address(0xBB));
        mpsr = MockProtocolShareReserve(
            address(
                new ERC1967Proxy(
                    address(impl),
                    abi.encodeWithSelector(MockProtocolShareReserve.initialize.selector, address(acm), uint256(20))
                )
            )
        );
        psr = address(mpsr);
        _deployPLP(1e16);
        _deployPrime();
        mpsr.setPrime(address(prime));
        MockProtocolShareReserve.DistributionConfig[] memory cfg = new MockProtocolShareReserve.DistributionConfig[](
            2
        );
        cfg[0] = MockProtocolShareReserve.DistributionConfig(
            MockProtocolShareReserve.Schema.SPREAD_PRIME_CORE,
            100,
            address(prime)
        );
        cfg[1] = MockProtocolShareReserve.DistributionConfig(
            MockProtocolShareReserve.Schema.DEFAULT,
            100,
            address(treasury)
        );
        mpsr.addOrUpdateDistributionConfigs(cfg);
    }

    function test_A03_nonPrimeAssetIncomeStuckInPSR() public {
        // 1000 units of protocol income in a non-Prime asset arrive at the PSR
        other.mint(address(mpsr), 1000e18);
        mpsr.updateAssetsState(address(comp), address(other), IMockProtocolShareReserve.IncomeType.SPREAD);
        assertEq(mpsr.assetsReserves(address(comp), address(other), MockProtocolShareReserve.Schema.DEFAULT), 1000e18);

        address[] memory assets = new address[](1);
        assets[0] = address(other);
        // anyone trying to release it hits Prime.updateAssetsState -> MarketNotSupported
        vm.expectRevert(bytes4(keccak256("MarketNotSupported()")));
        mpsr.releaseFunds(address(comp), assets);
        assertEq(other.balanceOf(address(treasury)), 0, "treasury never receives its 100%");
        assertEq(other.balanceOf(address(mpsr)), 1000e18, "income stuck in PSR");
    }

    function test_A03_primeAssetReleaseStillWorks() public {
        usdt.mint(address(mpsr), 1000e18);
        mpsr.updateAssetsState(address(comp), address(usdt), IMockProtocolShareReserve.IncomeType.SPREAD);
        address[] memory assets = new address[](1);
        assets[0] = address(usdt);
        mpsr.releaseFunds(address(comp), assets);
        assertEq(usdt.balanceOf(address(prime)), 1000e18);
    }
}

/// A-04 (K07): xvsUpdated is an XVSVault hook with no caller check, unlike its sibling hook
/// updateAssetsState (protocolShareReserve only). Any outsider can drive it for any user.
contract ReviewA_Hook is ReviewABase {
    function setUp() public {
        setUpDefault();
    }

    function test_A04_outsiderCallsXvsUpdatedHook() public {
        // alice staked before Prime was wired to the vault (no hook ran): stakedAt == 0
        vault.setPrime(address(0xdead)); // vault not yet pointing at Prime
        vm.mockCall(address(0xdead), abi.encodeWithSelector(IPrimeHook.xvsUpdated.selector), "");
        vault.setStake(alice, 5000e18);
        assertEq(prime.stakedAt(alice), 0);

        // sibling hook rejects outsiders
        vm.prank(attacker);
        vm.expectRevert(bytes4(keccak256("InvalidCaller()")));
        prime.updateAssetsState(address(comp), address(usdt));

        // xvsUpdated accepts the outsider and writes alice's state
        vm.prank(attacker);
        prime.xvsUpdated(alice);
        assertEq(prime.stakedAt(alice), block.timestamp, "outsider drove the vault-only hook");
    }
}

/// A-05: _calculateScore normalises capital with vToken.decimals() (always 8) instead of the
/// underlying decimals; estimateAPR mixes these inflated stored scores with an unscaled estimate.
contract ReviewA_Decimals is ReviewABase {
    function setUp() public {
        _deployCommon(6); // a 6-decimal underlying (USDC/USDT-like)
        psr = address(new RASimplePSR());
        _deployPLP(1e4);
        usdt.mint(address(plp), 1_000_000e6);
        _deployPrime();
    }

    function test_A05_scoreUsesVTokenDecimals() public {
        vault.setStake(alice, 1000e18);
        vUsdt.setSupply(alice, 1000e6); // $1000 supplied, under the cap
        vault.setStake(bob, 1000e18);
        vUsdt.setSupply(bob, 1000e6); // bob: identical position
        address[] memory users = new address[](2);
        users[0] = alice;
        users[1] = bob;
        prime.issue(true, users);
        (, uint256 score, ) = prime.interests(address(vUsdt), alice);
        // documented: capital in 1e18 units -> capital = 1000e18 = xvs -> score = xvs = 1000e18
        // actual: capital = 1000e6 * 1e10 = 1000e16 -> score = sqrt(1000e18 * 1000e16) = 100e18
        assertTrue(score != 1000e18, "score is not the documented 1e18-normalised value");
        assertApproxEqRel(score, 100e18, 1e15);

        // estimateAPR mixes scaled stored scores with its own unscaled estimate
        vUsdt.setMarketIncome(1_000_000e6, 1e10, 0.2e18);
        (uint256 aprEst, ) = prime.estimateAPR(address(vUsdt), alice, 0, 1000e6, 1000e18);
        (uint256 aprReal, ) = prime.calculateAPR(address(vUsdt), alice);
        assertGt(aprReal, 0);
        // alice and bob are identical, so alice's share is 50%; estimateAPR computes her score without the
        // 1e10 capital scaling the stored scores carry and prices her share at about 1e-5
        assertLt(aprEst * 1000, aprReal, "estimate for the exact same position is over 1000x below calculateAPR");
        emit log_named_uint("calculateAPR bps", aprReal);
        emit log_named_uint("estimateAPR bps (same inputs)", aprEst);
    }
}

/// Seen / sound checks
contract ReviewA_Seen is ReviewABase {
    function setUp() public {
        setUpDefault();
        vault.setStake(alice, 2000e18);
        vault.setStake(bob, 3000e18);
        vUsdt.setSupply(alice, 500e18);
        vUsdt.setSupply(bob, 700e18);
        address[] memory users = new address[](2);
        users[0] = alice;
        users[1] = bob;
        prime.issue(false, users);
        usdt.mint(address(plp), 1_000_000e18);
    }

    // sound: last claimant gets paid, payouts never exceed released income
    function test_sound_lastClaimantPaid() public {
        vm.roll(block.number + 1000);
        vm.prank(alice);
        uint256 a = prime.claimInterest(address(vUsdt));
        vm.prank(bob);
        uint256 b = prime.claimInterest(address(vUsdt));
        assertGt(a, 0);
        assertGt(b, 0);
        assertLe(a + b, 1000 * 1e16);
        emit log_named_uint("dust left unpaid", 1000 * 1e16 - (a + b));
    }

    // seen: owner sweep of accrued PLP tokens bricks accrueTokens -> Prime hooks -> XVSVault deposits
    function test_seen_sweepAccruedBricksHooks() public {
        vm.roll(block.number + 1000);
        plp.accrueTokens(address(usdt));
        uint256 accrued = plp.tokenAmountAccrued(address(usdt));
        plp.sweepToken(IERC20Upgradeable(address(usdt)), admin, usdt.balanceOf(address(plp)) - accrued + 1);
        vm.roll(block.number + 1);
        vm.expectRevert();
        vault.setStake(alice, 2500e18);
    }
}

/// A-06: accrueInterest advances unreleasedPLPIncome / unreleasedPSRIncome by the full income but adds
/// only floor(income * 1e18 / sumOfMembersScore) to the index. Scores are inflated by the vToken-decimals
/// scaling (capital * 1e10), so for a high-price 18-decimal asset (BTCB-like) the per-accrual truncation is
/// a large fraction of the income; anyone calling accrueInterest every block makes that share unclaimable.
contract ReviewA_IndexPrecision is ReviewABase {
    address[] holders;
    uint256 constant SPEED = 1e10; // 1e-8 BTC per block (about $3k a year at $30k and 10.5M blocks a year)

    function setUp() public {
        _deployCommon(18);
        oracle.setU(address(vUsdt), 30_000e18); // BTCB-like: 18 decimals, $30k
        psr = address(new RASimplePSR());
        _deployPLP(SPEED);
        _deployPrime();
        usdt.mint(address(plp), 1_000e18);
        for (uint256 i = 0; i < 10; i++) {
            address h = address(uint160(0x1000 + i));
            holders.push(h);
            vault.setStake(h, 100_000e18);
            vUsdt.setSupply(h, 33e18); // about $1M, just under the $1M supply cap (100k XVS * $5 * 2)
        }
        prime.issue(true, holders);
    }

    function _claimAll() internal returns (uint256 paid) {
        for (uint256 i = 0; i < holders.length; i++) {
            vm.prank(holders[i]);
            paid += prime.claimInterest(address(vUsdt));
        }
    }

    function test_A06_perBlockAccrualLosesIncome() public {
        (, , , uint256 sum, ) = prime.markets(address(vUsdt));
        emit log_named_uint("sumOfMembersScore", sum);
        uint256 blocks = 200;
        for (uint256 b = 0; b < blocks; b++) {
            vm.roll(block.number + 1);
            vm.prank(attacker);
            prime.accrueInterest(address(vUsdt)); // anyone; every comptroller hook also does this
        }
        uint256 paid = _claimAll();
        uint256 income = blocks * SPEED;
        emit log_named_uint("income released to Prime", income);
        emit log_named_uint("paid to holders", paid);
        emit log_named_uint("stuck in Prime", usdt.balanceOf(address(prime)));
        assertLt(paid * 100, income * 95, "more than 5% of the income is never claimable");
        assertEq(usdt.balanceOf(address(prime)), income - paid);
    }

    function test_A06_control_singleAccrual() public {
        vm.roll(block.number + 200);
        uint256 paid = _claimAll();
        uint256 income = 200 * SPEED;
        assertGt(paid * 1000, income * 999, "one accrual: loss under 0.1%");
    }
}


