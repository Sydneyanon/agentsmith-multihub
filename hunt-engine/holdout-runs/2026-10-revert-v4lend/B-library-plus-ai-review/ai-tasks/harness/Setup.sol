// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// AI harness (reviewer A). Deploys the real v4 PoolManager + PositionManager (init code compiled from lib/
// with the pinned solc 0.8.26, see HuntV4Bytecode.sol), Permit2 (etched canonical bytecode), solmate WETH,
// the real V4Oracle (CHAINLINK mode on mock feeds), InterestRateModel, V4Vault (+ its LiquidationEscrow
// and V4VaultPositionActions), and the real HookLeaseController on a dynamic-fee pool whose hook is a
// flag-less forwarding mock. RevertHook + sidecars, HookAuctionController, the automators and
// FlashloanLiquidator are NOT deployed (see promise-coverage.json).
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";
import {HuntV4Bytecode} from "./HuntV4Bytecode.sol";

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IUnlockCallback} from "@uniswap/v4-core/src/interfaces/callback/IUnlockCallback.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {BalanceDelta} from "@uniswap/v4-core/src/types/BalanceDelta.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {DeployPermit2} from "permit2/test/utils/DeployPermit2.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";

import {V4Oracle, AggregatorV3Interface, IUniswapV3Pool} from "src/oracle/V4Oracle.sol";
import {IV4Oracle} from "src/oracle/interfaces/IV4Oracle.sol";
import {InterestRateModel} from "src/vault/InterestRateModel.sol";
import {IInterestRateModel} from "src/vault/interfaces/IInterestRateModel.sol";
import {V4Vault} from "src/vault/V4Vault.sol";
import {LiquidationEscrow} from "src/vault/LiquidationEscrow.sol";
import {HookLeaseController} from "src/hook/HookLeaseController.sol";
import {IWETH9} from "@uniswap/v4-periphery/src/interfaces/external/IWETH9.sol";

/// Chainlink-style feed; counts reads (v1.4 "mock providers with counters").
contract HuntMockFeed {
    int256 public answer;
    uint256 public updatedAt;
    uint80 public roundId;
    uint8 public immutable decimals;
    uint256 public sets;
    constructor(uint8 d, int256 a) { decimals = d; _set(a); }
    function set(int256 a) external { _set(a); }
    function _set(int256 a) internal { answer = a; updatedAt = block.timestamp; roundId++; sets++; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (roundId, answer, updatedAt, updatedAt, roundId);
    }
}

/// Flag-less hook stand-in for the lease controller (a dynamic-fee pool accepts a hook with no flag bits).
/// It only forwards the owner-driven fee update, exactly what RevertHook.updateDynamicLPFee does for its controller.
contract HuntLeaseHook {
    IPoolManager public immutable pm;
    address public immutable owner;
    address public controller;
    uint256 public feeUpdates;
    constructor(IPoolManager p, address o) { pm = p; owner = o; }
    function setController(address c) external { require(msg.sender == owner); controller = c; }
    function updateDynamicLPFee(PoolKey calldata key, uint24 fee) external payable {
        require(msg.sender == controller);
        feeUpdates++;
        pm.updateDynamicLPFee(key, fee);
    }
}

/// Executor contract admitted by code hash; has receive() (v1.4).
contract HuntExecutor { receive() external payable {} }

/// Minimal exact-input swap router on the real PoolManager. Payer is the router's caller (pre-funded by pull).
contract HuntSwapRouter is IUnlockCallback {
    IPoolManager public immutable pm;
    uint256 public swaps;
    constructor(IPoolManager p) { pm = p; }
    function swap(PoolKey memory key, bool zeroForOne, uint256 amountIn, address payer) external returns (BalanceDelta d) {
        swaps++;
        uint160 lim = zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1;
        d = abi.decode(pm.unlock(abi.encode(key, zeroForOne, amountIn, lim, payer)), (BalanceDelta));
    }
    /// arbitrage the pool to a target sqrt price (used to follow an oracle move)
    function swapTo(PoolKey memory key, uint160 target, uint160 current, address payer) external returns (BalanceDelta d) {
        swaps++;
        bool zfo = target < current;
        d = abi.decode(pm.unlock(abi.encode(key, zfo, uint256(1e30), target, payer)), (BalanceDelta));
    }
    function unlockCallback(bytes calldata data) external returns (bytes memory) {
        require(msg.sender == address(pm));
        (PoolKey memory key, bool zfo, uint256 amountIn, uint160 lim, address payer) =
            abi.decode(data, (PoolKey, bool, uint256, uint160, address));
        BalanceDelta d = pm.swap(
            key,
            SwapParams({
                zeroForOne: zfo,
                amountSpecified: -int256(amountIn),
                sqrtPriceLimitX96: lim
            }),
            ""
        );
        _settleOrTake(key.currency0, d.amount0(), payer);
        _settleOrTake(key.currency1, d.amount1(), payer);
        return abi.encode(d);
    }
    function _settleOrTake(Currency c, int128 amt, address payer) internal {
        if (amt < 0) {
            pm.sync(c);
            HuntMockToken(Currency.unwrap(c)).transferFrom(payer, address(pm), uint256(uint128(-amt)));
            pm.settle();
        } else if (amt > 0) {
            pm.take(c, payer, uint256(uint128(amt)));
        }
    }
}

abstract contract Setup is BaseSetup {
    HuntMockToken internal tokenA; // currency0, vault asset, oracle reference token
    HuntMockToken internal tokenB; // currency1
    address[] internal actors;
    address internal currentActor;
    uint256 internal constant INITIAL = 1_000_000e18;
    uint256 internal constant Q32 = 1 << 32;
    uint256 internal constant Q64 = 1 << 64;
    address internal constant FEE_RECIPIENT = address(0xFEE00);

    IPoolManager internal poolManager;
    IPositionManager internal posm;
    IAllowanceTransfer internal permit2;
    WETH internal weth;
    HuntMockFeed internal feedB;
    V4Oracle internal oracle;
    InterestRateModel internal irm;
    V4Vault internal vault;
    LiquidationEscrow internal escrow;
    HookLeaseController internal lease;
    HuntLeaseHook internal leaseHook;
    HuntExecutor internal executor;
    HuntSwapRouter internal router;

    PoolKey internal vaultPoolKey; // un-hooked 0.3% pool: positions used as vault collateral
    PoolKey internal leasePoolKey; // dynamic-fee pool behind the lease controller

    // ghosts
    uint256[] internal ghost_tokenIds; // every position minted by the harness
    mapping(uint256 => address) internal ghost_minter;
    uint256 internal ghost_lastBorrowHealthViolations; // L01: borrow that left the loan unhealthy
    uint256 internal ghost_debtDroppedWithoutRepay; // L06
    uint256 internal ghost_staleReadAccepted; // O01
    uint256 internal ghost_liquidateHealthyAccepted; // L02 converse
    uint256 internal ghost_liquidationBlocked; // L02: unhealthy, enough funds, still reverted with unexpected reason
    uint256 internal ghost_escrowCredited; // sum credited by vault into LiquidationEscrow (from events not available: via balance delta)
    uint256 internal ghost_maxGasLiquidate; // gas property

    function setup() internal virtual override {
        actors.push(address(0x10000));
        actors.push(address(0x20000));
        actors.push(address(0x30000));
        currentActor = actors[0];

        HuntMockToken x = new HuntMockToken("HuntA", "HA", 18);
        HuntMockToken y = new HuntMockToken("HuntB", "HB", 18);
        (tokenA, tokenB) = address(x) < address(y) ? (x, y) : (y, x);

        // --- Uniswap v4 core + periphery (real bytecode) ---
        poolManager = IPoolManager(_create(abi.encodePacked(HuntV4Bytecode.POOL_MANAGER, abi.encode(address(this)))));
        permit2 = IAllowanceTransfer(new DeployPermit2().deployPermit2());
        weth = new WETH();
        posm = IPositionManager(
            _create(
                abi.encodePacked(
                    HuntV4Bytecode.POSITION_MANAGER,
                    abi.encode(address(poolManager), address(permit2), uint256(100_000), address(0), address(weth))
                )
            )
        );
        router = new HuntSwapRouter(poolManager);

        // --- oracle: tokenA is reference and chainlink reference (identity), tokenB priced by a feed ---
        oracle = new V4Oracle(posm, address(tokenA), address(tokenA));
        feedB = new HuntMockFeed(8, 1e8);
        oracle.setTokenConfig(
            address(tokenB), AggregatorV3Interface(address(feedB)), 1 days, IUniswapV3Pool(address(0)), address(0), 0,
            V4Oracle.Mode.CHAINLINK, 0
        );
        oracle.setMaxPoolPriceDifference(1000); // 10%

        // --- vault ---
        irm = new InterestRateModel(0, Q64 / 10, Q64, Q64 * 80 / 100);
        vault = new V4Vault("HuntVault", "hV", address(tokenA), posm, IInterestRateModel(address(irm)), IV4Oracle(address(oracle)), IWETH9(address(weth)));
        escrow = vault.liquidationEscrow();
        vault.setTokenConfig(address(tokenA), uint32(Q32 * 80 / 100), type(uint32).max);
        vault.setTokenConfig(address(tokenB), uint32(Q32 * 80 / 100), type(uint32).max);
        vault.setLimits(1e18, 1e30, 1e30, 1e30, 1e30);
        vault.setReserveFactor(uint32(Q32 * 10 / 100));
        vault.setHookAllowList(address(0), true);

        // --- pools ---
        vaultPoolKey = PoolKey(Currency.wrap(address(tokenA)), Currency.wrap(address(tokenB)), 3000, 60, IHooks(address(0)));
        poolManager.initialize(vaultPoolKey, uint160(1 << 96));

        HuntLeaseHook hookImpl = new HuntLeaseHook(poolManager, address(this));
        address hookAddr = address(uint160(0xC0FFEE) << 20); // low 14 bits zero: no hook permissions
        vm.etch(hookAddr, address(hookImpl).code);
        leaseHook = HuntLeaseHook(hookAddr);
        lease = new HookLeaseController(hookAddr, poolManager);
        // immutables are in code; the controller slot lives in the etched account's storage
        vm.store(hookAddr, bytes32(uint256(0)), bytes32(uint256(uint160(address(lease)))));
        leasePoolKey = PoolKey(Currency.wrap(address(tokenA)), Currency.wrap(address(tokenB)), 0x800000, 60, IHooks(hookAddr));
        poolManager.initialize(leasePoolKey, uint160(1 << 96));
        executor = new HuntExecutor();
        lease.setExecutorAdmission(address(executor), true);
        lease.configurePool(
            leasePoolKey,
            HookLeaseController.PoolLeaseConfig({
                startTime: 0,
                minDripSeconds: 60,
                dripHorizonSeconds: 1 hours,
                normalLpFee: 3000,
                feeDiscountPpm: 500_000,
                leasingEnabled: true,
                auctionCurrency: Currency.wrap(address(tokenA)),
                minBuyoutBumpPpm: 50_000,
                protocolFeeBps: 1000,
                minRentDepositSeconds: 1 days,
                protocolFeeRecipient: FEE_RECIPIENT,
                taxRatePerSecondX64: uint64(Q64 / 1e7)
            })
        );

        // --- actor funding and approvals ---
        for (uint256 i = 0; i < actors.length; i++) {
            address a = actors[i];
            tokenA.mint(a, INITIAL);
            tokenB.mint(a, INITIAL);
            vm.startPrank(a);
            tokenA.approve(address(permit2), type(uint256).max);
            tokenB.approve(address(permit2), type(uint256).max);
            permit2.approve(address(tokenA), address(posm), type(uint160).max, type(uint48).max);
            permit2.approve(address(tokenB), address(posm), type(uint160).max, type(uint48).max);
            tokenA.approve(address(vault), type(uint256).max);
            tokenA.approve(address(lease), type(uint256).max);
            tokenA.approve(address(router), type(uint256).max);
            tokenB.approve(address(router), type(uint256).max);
            vm.stopPrank();
        }

        // outside arbitrageur (the harness itself) that keeps pools near the feed price
        tokenA.mint(address(this), 1e30);
        tokenB.mint(address(this), 1e30);
        tokenA.approve(address(router), type(uint256).max);
        tokenB.approve(address(router), type(uint256).max);

        // seed: lenders and LP depth in both pools so swaps, donations and borrows are reachable
        vm.prank(actors[2]);
        vault.deposit(100_000e18, actors[2]);
        _mintPosition(actors[2], vaultPoolKey, -6000, 6000, 1_000_000e18);
        _mintPosition(actors[2], leasePoolKey, -6000, 6000, 1_000_000e18);
    }

    function _create(bytes memory init) internal returns (address a) {
        assembly {
            a := create(0, add(init, 0x20), mload(init))
        }
        require(a != address(0), "create failed");
    }

    function _mintPosition(address owner, PoolKey memory key, int24 lo, int24 hi, uint256 liquidity)
        internal
        returns (uint256 tokenId)
    {
        tokenId = posm.nextTokenId();
        bytes memory actions = abi.encodePacked(uint8(0x02), uint8(0x0d)); // MINT_POSITION, SETTLE_PAIR
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(key, lo, hi, liquidity, type(uint128).max, type(uint128).max, owner, bytes(""));
        params[1] = abi.encode(key.currency0, key.currency1);
        vm.prank(owner);
        posm.modifyLiquidities(abi.encode(actions, params), block.timestamp);
        ghost_tokenIds.push(tokenId);
        ghost_minter[tokenId] = owner;
    }
}
