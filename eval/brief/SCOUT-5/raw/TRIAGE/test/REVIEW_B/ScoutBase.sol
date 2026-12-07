// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.20;

/// ScoutBase: deployment base for the Ramses V3 (CL) hunt team.
///
/// Deploys, through the project's own constructors and initializers:
///   - OZ AccessManager (governor = admin)            -> authority of RamsesV3Factory
///   - RamsesV3Factory + RamsesV3PoolDeployer          -> factory.initialize(deployer) by governor
///   - one RamsesV3Pool  (token0/token1, tickSpacing 10, fee 500, price 1.0 / tick 0)
///   - NonfungiblePositionManager (deployer, WETH9, descriptor = dummy, voter)
///   - FeeCollector behind an ERC1967Proxy (its constructor disables initializers), initialize(treasury, voter)
///   - ClGaugeFactory + GaugeV3 for the pool (created by the voter, as in production)
///   - TestRamsesV3Callee (project test router) for direct pool mint / swap / flash
///
/// Out-of-scope pieces are MOCKED with the minimum surface the in-scope code calls:
///   - ScoutVoter: emissionsToken, gaugeForPool, isAlive, poolRedirect, feeDistributorForGauge, createCLGauge
///   - ScoutFeeDistributor: notifyRewardAmount(token, amount) pulls the tokens (transferFrom)
///
/// HARNESS NOTE (read before writing a proof):
///   NonfungiblePositionManager finds pools with PoolAddress.computeAddress(deployer, key), which uses the HARD-CODED
///   POOL_INIT_CODE_HASH of the sponsor's build. Our forge build (different solc / linked library addresses) gives a
///   different creation-code hash, so the pool the factory deploys (`factoryPool`) is NOT at the address the NFP expects.
///   setUp() therefore copies the factory-deployed pool's runtime code (immutables included: factory, token0, token1,
///   tickSpacing, maxLiquidityPerTick) to the canonical address with vm.etch, BEFORE initialize, and uses that address as
///   `pool` everywhere (NFP, gauge, fee collector). The copy has fresh storage and is initialized through
///   pool.initialize(), so every state change afterwards goes through the real code paths. The one constructor-written
///   storage field (`fee`, in ERC-7201 storage) is not copied by etch, so setUp restores it with governor ->
///   factory.setFee(pool, 500). (Observed in run 1: without this, pool.fee() == 0 and swaps pay no fee.) If the hashes ever match,
///   no etch happens (`poolWasEtched == false`). `factory.getPool` still points at `factoryPool` (unused, uninitialized).
///   This is a build-environment workaround, not attacker power: say so in any write-up.
///
/// Time: setUp warps to START = 2800 weeks + 1 day (period 2800), so period maths is easy (period = t / 1 weeks).

import {Test} from "forge-std/Test.sol";

import {AccessManager} from "@openzeppelin/contracts/access/manager/AccessManager.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

import {RamsesV3Factory} from "../../../contracts/CL/core/RamsesV3Factory.sol";
import {RamsesV3PoolDeployer} from "../../../contracts/CL/core/RamsesV3PoolDeployer.sol";
import {RamsesV3Pool} from "../../../contracts/CL/core/RamsesV3Pool.sol";
import {TestRamsesV3Callee} from "../../../contracts/CL/core/test/TestRamsesV3Callee.sol";
import {TickMath} from "../../../contracts/CL/core/libraries/TickMath.sol";

import {NonfungiblePositionManager} from "../../../contracts/CL/periphery/NonfungiblePositionManager.sol";
import {INonfungiblePositionManager} from "../../../contracts/CL/periphery/interfaces/INonfungiblePositionManager.sol";
import {PoolAddress} from "../../../contracts/CL/periphery/libraries/PoolAddress.sol";

import {GaugeV3} from "../../../contracts/CL/gauge/GaugeV3.sol";
import {ClGaugeFactory} from "../../../contracts/CL/gauge/ClGaugeFactory.sol";
import {FeeCollector} from "../../../contracts/CL/gauge/FeeCollector.sol";

/// @dev plain mintable 18-decimals ERC20
contract ScoutERC20 is ERC20 {
    constructor(string memory n, string memory s) ERC20(n, s) {}

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// @dev minimal WETH (the project's WETH9 is solidity 0.4 and cannot be compiled here)
contract ScoutWETH is ERC20 {
    constructor() ERC20("Wrapped Ether", "WETH") {}

    function deposit() external payable {
        _mint(msg.sender, msg.value);
    }

    function withdraw(uint256 amount) external {
        _burn(msg.sender, amount);
        payable(msg.sender).transfer(amount);
    }
}

/// @dev minimal fee distributor: pulls what the FeeCollector approved
contract ScoutFeeDistributor {
    mapping(address => uint256) public received;

    function notifyRewardAmount(address token, uint256 amount) external {
        IERC20(token).transferFrom(msg.sender, address(this), amount);
        received[token] += amount;
    }
}

/// @dev minimal voter: only what GaugeV3 / FeeCollector / NFP / ClGaugeFactory call
contract ScoutVoter {
    address public emissionsToken;
    mapping(address => address) public gaugeForPool;
    mapping(address => bool) public isAlive;
    mapping(address => address) public poolRedirect;
    mapping(address => address) public feeDistributorForGauge;

    constructor(address _emissionsToken) {
        emissionsToken = _emissionsToken;
    }

    /// @dev creates the gauge the production way (ClGaugeFactory only accepts the voter) and registers it
    function createCLGauge(ClGaugeFactory gaugeFactory, address pool, address feeDist) external returns (address gauge) {
        gauge = gaugeFactory.createGauge(pool);
        gaugeForPool[pool] = gauge;
        isAlive[gauge] = true;
        feeDistributorForGauge[gauge] = feeDist;
    }

    function setAlive(address gauge, bool alive) external {
        isAlive[gauge] = alive;
    }

    /// @dev the voter is the only one allowed to call gauge.addRewards/removeRewards/getRewardForOwner
    function addGaugeReward(GaugeV3 gauge, address reward) external {
        gauge.addRewards(reward);
    }

    function removeGaugeReward(GaugeV3 gauge, address reward) external {
        gauge.removeRewards(reward);
    }
}

abstract contract ScoutBase is Test {
    uint256 internal constant WEEK = 1 weeks;
    uint256 internal constant START = 2800 * 1 weeks + 1 days;
    int24 internal constant TICK_SPACING = 10; // fee 500 (0.05%) by factory default
    uint160 internal constant SQRT_PRICE_1 = uint160(1 << 96); // price 1.0, tick 0

    // ---- actors ----
    address internal governor = makeAddr("governor"); // AccessManager admin: factory restricted fns
    address internal treasury = makeAddr("treasury"); // FeeCollector treasury
    address internal alice = makeAddr("alice"); // honest LP
    address internal bob = makeAddr("bob"); // honest LP
    address internal carol = makeAddr("carol"); // trader
    address internal attacker = makeAddr("attacker"); // unprivileged
    address internal distributor = makeAddr("distributor"); // funds gauge rewards (stands in for the voter's distribution)

    // ---- system ----
    AccessManager internal accessManager;
    RamsesV3Factory internal factory;
    RamsesV3PoolDeployer internal poolDeployer;
    RamsesV3Pool internal pool; // canonical pool used by everything (see HARNESS NOTE)
    address internal factoryPool; // what factory.getPool returns
    bool internal poolWasEtched;
    NonfungiblePositionManager internal nfp;
    ScoutWETH internal weth;
    ScoutVoter internal voter;
    ScoutFeeDistributor internal feeDist;
    FeeCollector internal feeCollector;
    ClGaugeFactory internal gaugeFactory;
    GaugeV3 internal gauge;
    TestRamsesV3Callee internal router;

    ScoutERC20 internal token0;
    ScoutERC20 internal token1;
    ScoutERC20 internal emissions;

    function setUp() public virtual {
        vm.warp(START);

        // tokens, sorted so token0 < token1
        ScoutERC20 a = new ScoutERC20("TokenA", "TKA");
        ScoutERC20 b = new ScoutERC20("TokenB", "TKB");
        (token0, token1) = address(a) < address(b) ? (a, b) : (b, a);
        emissions = new ScoutERC20("Emissions", "RAM");
        weth = new ScoutWETH();

        // access control + factory + deployer
        accessManager = new AccessManager(governor);
        factory = new RamsesV3Factory(address(accessManager));
        poolDeployer = new RamsesV3PoolDeployer(address(factory));
        vm.prank(governor);
        factory.initialize(address(poolDeployer));

        // voter mock, NFP, fee collector (proxy), gauge factory
        voter = new ScoutVoter(address(emissions));
        nfp = new NonfungiblePositionManager(address(poolDeployer), address(weth), address(0xdead), address(voter));
        feeDist = new ScoutFeeDistributor();
        FeeCollector impl = new FeeCollector();
        feeCollector = FeeCollector(
            address(new ERC1967Proxy(address(impl), abi.encodeCall(FeeCollector.initialize, (treasury, address(voter)))))
        );
        vm.prank(treasury);
        feeCollector.setIsLive(true);
        vm.prank(governor);
        factory.setFeeCollector(address(feeCollector));
        gaugeFactory = new ClGaugeFactory(address(nfp), address(0xbeef), address(voter), address(feeCollector));

        // pool: create through the factory (uninitialized), then place at the canonical NFP address if needed
        factoryPool = factory.createPool(address(token0), address(token1), TICK_SPACING, 0);
        address canonical = PoolAddress.computeAddress(
            address(poolDeployer),
            PoolAddress.PoolKey({token0: address(token0), token1: address(token1), tickSpacing: TICK_SPACING})
        );
        if (canonical != factoryPool) {
            vm.etch(canonical, factoryPool.code);
            poolWasEtched = true;
        }
        pool = RamsesV3Pool(canonical);
        pool.initialize(SQRT_PRICE_1);
        if (poolWasEtched) {
            // the pool constructor writes `fee` into ERC-7201 storage, which vm.etch does not copy; restore it
            // through the governor's real path (factory.setFee -> pool.setFee, factory-only)
            uint24 initialFee = factory.tickSpacingInitialFee(TICK_SPACING); // read before prank (prank hits next call)
            vm.prank(governor);
            factory.setFee(address(pool), initialFee);
        }
        pool.setFeeProtocol(); // permissionless sync with factory.poolFeeProtocol (80%)

        // gauge, created by the voter like production
        gauge = GaugeV3(voter.createCLGauge(gaugeFactory, address(pool), address(feeDist)));

        router = new TestRamsesV3Callee();

        // fund and approve actors
        address[6] memory actors = [alice, bob, carol, attacker, distributor, governor];
        for (uint256 i; i < actors.length; ++i) {
            address u = actors[i];
            token0.mint(u, 1e30);
            token1.mint(u, 1e30);
            emissions.mint(u, 1e30);
            vm.startPrank(u);
            token0.approve(address(router), type(uint256).max);
            token1.approve(address(router), type(uint256).max);
            token0.approve(address(nfp), type(uint256).max);
            token1.approve(address(nfp), type(uint256).max);
            token0.approve(address(gauge), type(uint256).max);
            token1.approve(address(gauge), type(uint256).max);
            emissions.approve(address(gauge), type(uint256).max);
            vm.stopPrank();
        }

        vm.label(address(pool), "pool");
        vm.label(address(nfp), "nfp");
        vm.label(address(gauge), "gauge");
        vm.label(address(feeCollector), "feeCollector");
        vm.label(address(router), "router");
    }

    // ------------------------------------------------------------------ helpers

    function currentPeriod() internal view returns (uint256) {
        return block.timestamp / WEEK;
    }

    /// @dev warp to `secs` into the next period
    function warpToNextPeriod(uint256 secs) internal {
        vm.warp((block.timestamp / WEEK + 1) * WEEK + secs);
    }

    /// @dev direct pool position: owner = `recipient`, paid by `payer` via the router
    function mintDirect(address payer, address recipient, uint256 index, int24 lo, int24 hi, uint128 liq) internal {
        vm.prank(payer);
        router.mint(address(pool), recipient, index, lo, hi, liq);
    }

    /// @dev direct burn + collect everything owed, by the position owner
    function burnDirect(address owner, uint256 index, int24 lo, int24 hi, uint128 liq)
        internal
        returns (uint256 a0, uint256 a1)
    {
        vm.startPrank(owner);
        pool.burn(index, lo, hi, liq);
        (uint128 c0, uint128 c1) = pool.collect(owner, index, lo, hi, type(uint128).max, type(uint128).max);
        vm.stopPrank();
        (a0, a1) = (c0, c1);
    }

    /// @dev NFP mint for `user`
    function mintNfp(address user, int24 lo, int24 hi, uint256 amt0, uint256 amt1)
        internal
        returns (uint256 tokenId, uint128 liquidity)
    {
        vm.prank(user);
        (tokenId, liquidity,,) = nfp.mint(
            INonfungiblePositionManager.MintParams({
                token0: address(token0),
                token1: address(token1),
                tickSpacing: TICK_SPACING,
                tickLower: lo,
                tickUpper: hi,
                amount0Desired: amt0,
                amount1Desired: amt1,
                amount0Min: 0,
                amount1Min: 0,
                recipient: user,
                deadline: block.timestamp
            })
        );
    }

    function swap0For1(address trader, uint256 amountIn) internal {
        vm.prank(trader);
        router.swapExact0For1(address(pool), amountIn, trader, TickMath.MIN_SQRT_RATIO + 1);
    }

    function swap1For0(address trader, uint256 amountIn) internal {
        vm.prank(trader);
        router.swapExact1For0(address(pool), amountIn, trader, TickMath.MAX_SQRT_RATIO - 1);
    }

    /// @dev fund the current period's emissions on the gauge (also pushes protocol fees through FeeCollector)
    function notifyEmissions(uint256 amount) internal {
        vm.prank(distributor);
        gauge.notifyRewardAmount(address(emissions), amount);
    }

    function tokenList1(address t) internal pure returns (address[] memory l) {
        l = new address[](1);
        l[0] = t;
    }

    function currentTick() internal view returns (int24 tick) {
        (, tick,,,,,) = pool.slot0();
    }
}
