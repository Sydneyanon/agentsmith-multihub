// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// hunt-engine AI harness (v4lend). Deploys the REAL lending stack on a REAL local Uniswap v4:
//   PoolManager + PositionManager + Permit2 (bytecode built from workspace lib/ with their own solc, see HuntV4Bytecode.sol),
//   V4Oracle (CHAINLINK mode on mock feeds), InterestRateModel, V4Vault (+ its LiquidationEscrow / position-actions helper),
//   FlashloanLiquidator (callback path only; router addresses are dummies, swaps are never routed).
// Mocked: Chainlink feeds (HuntFeed), ERC20s (HuntMockToken), WETH (solmate WETH). Not deployed: RevertHook and its
// sidecars/controllers, automators, transformers (see promise-coverage.json).
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";
import {HuntV4Bytecode} from "./HuntV4Bytecode.sol";

import {IPoolManager} from "@uniswap/v4-core/src/interfaces/IPoolManager.sol";
import {IHooks} from "@uniswap/v4-core/src/interfaces/IHooks.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";
import {IPositionManager} from "@uniswap/v4-periphery/src/interfaces/IPositionManager.sol";
import {Actions} from "@uniswap/v4-periphery/src/libraries/Actions.sol";
import {IWETH9} from "@uniswap/v4-periphery/src/interfaces/external/IWETH9.sol";
import {IAllowanceTransfer} from "permit2/src/interfaces/IAllowanceTransfer.sol";
import {WETH} from "solmate/src/tokens/WETH.sol";

import {V4Oracle, AggregatorV3Interface, IUniswapV3Pool} from "src/oracle/V4Oracle.sol";
import {V4Vault} from "src/vault/V4Vault.sol";
import {InterestRateModel} from "src/vault/InterestRateModel.sol";
import {LiquidationEscrow} from "src/vault/LiquidationEscrow.sol";
import {FlashloanLiquidator} from "src/vault/liquidation/FlashloanLiquidator.sol";
import {IInterestRateModel} from "src/vault/interfaces/IInterestRateModel.sol";

/// Chainlink-compatible mock: settable answer; fresh by default (updatedAt = now) unless frozen.
contract HuntFeed {
    uint8 public decimals;
    int256 public answer;
    bool public frozen;
    uint256 public frozenAt;
    uint80 public round = 1;
    constructor(uint8 d, int256 a) { decimals = d; answer = a; }
    function set(int256 a) external { answer = a; round++; }
    function freeze(bool f) external { frozen = f; frozenAt = block.timestamp; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        uint256 ts = frozen ? frozenAt : block.timestamp;
        return (round, answer, ts, ts, round);
    }
}

abstract contract Setup is BaseSetup {
    // ---- system ----
    IPoolManager internal poolManager;
    IPositionManager internal posm;
    IAllowanceTransfer internal permit2;
    WETH internal weth;
    PoolSwapTest internal swapRouter;
    V4Oracle internal oracle;
    InterestRateModel internal irm;
    V4Vault internal vault;
    LiquidationEscrow internal escrow;
    FlashloanLiquidator internal flashLiq;
    HuntFeed internal feedA;
    HuntFeed internal feedB;

    HuntMockToken internal tokenA; // vault asset, oracle reference token, 6 decimals
    HuntMockToken internal tokenB; // collateral token, 18 decimals
    PoolKey internal poolKey;
    Currency internal c0;
    Currency internal c1;

    address[] internal actors;
    address internal currentActor;
    uint256[] internal loanIds; // every position NFT minted by an actor (in or out of the vault)

    uint256 internal constant INITIAL = 1_000_000e18; // kept for generic engine checks
    uint256 internal constant ACTOR_A = 1_000_000e6;
    uint256 internal constant ACTOR_B = 1_000e18;
    uint32 internal constant MAX_FEED_AGE = 1 days;
    int256 internal constant B_PRICE0 = 2000e8;
    uint256 internal constant Q32 = 2 ** 32;
    uint256 internal constant Q64 = 2 ** 64;
    uint256 internal constant Q96 = 2 ** 96;

    function _create(bytes memory code) internal returns (address a) {
        assembly ("memory-safe") { a := create(0, add(code, 0x20), mload(code)) }
        require(a != address(0), "deploy failed");
    }

    function setup() internal virtual override {
        tokenA = new HuntMockToken("HuntUSD", "HUSD", 6);
        tokenB = new HuntMockToken("HuntB", "HB", 18);
        weth = new WETH();

        poolManager = IPoolManager(_create(abi.encodePacked(HuntV4Bytecode.POOL_MANAGER, abi.encode(address(this)))));
        permit2 = IAllowanceTransfer(_create(HuntV4Bytecode.PERMIT2));
        posm = IPositionManager(
            _create(
                abi.encodePacked(
                    HuntV4Bytecode.POSITION_MANAGER,
                    abi.encode(address(poolManager), address(permit2), uint256(300_000), address(0), address(weth))
                )
            )
        );
        swapRouter = new PoolSwapTest(poolManager);

        // ---- oracle: reference = tokenA, Chainlink denominated in USD (0xdead) ----
        feedA = new HuntFeed(8, 1e8);
        feedB = new HuntFeed(8, B_PRICE0);
        oracle = new V4Oracle(posm, address(tokenA), address(0xdead));
        oracle.setTokenConfig(address(tokenA), AggregatorV3Interface(address(feedA)), MAX_FEED_AGE,
            IUniswapV3Pool(address(0)), address(0), 0, V4Oracle.Mode.CHAINLINK, type(uint16).max);
        oracle.setTokenConfig(address(tokenB), AggregatorV3Interface(address(feedB)), MAX_FEED_AGE,
            IUniswapV3Pool(address(0)), address(0), 0, V4Oracle.Mode.CHAINLINK, type(uint16).max);
        oracle.setMaxPoolPriceDifference(200);

        // ---- pool A/B, unhooked, initialised at the oracle price ----
        (c0, c1) = address(tokenA) < address(tokenB)
            ? (Currency.wrap(address(tokenA)), Currency.wrap(address(tokenB)))
            : (Currency.wrap(address(tokenB)), Currency.wrap(address(tokenA)));
        poolKey = PoolKey({currency0: c0, currency1: c1, fee: 3000, tickSpacing: 60, hooks: IHooks(address(0))});
        poolManager.initialize(poolKey, oracle.getPoolSqrtPriceX96(Currency.unwrap(c0), Currency.unwrap(c1)));

        // ---- vault ----
        irm = new InterestRateModel(0, Q64 / 10, Q64 * 2, Q64 * 80 / 100);
        vault = new V4Vault("Hunt Vault", "hvUSD", address(tokenA), posm, IInterestRateModel(address(irm)), oracle,
            IWETH9(address(weth)));
        escrow = vault.liquidationEscrow();
        vault.setTokenConfig(address(tokenA), uint32(Q32 * 90 / 100), type(uint32).max);
        vault.setTokenConfig(address(tokenB), uint32(Q32 * 85 / 100), type(uint32).max);
        vault.setHookAllowList(address(0), true);
        vault.setReserveFactor(uint32(Q32 * 10 / 100));
        vault.setLimits(1e6, 1e15, 1e15, 1e14, 1e14);

        flashLiq = new FlashloanLiquidator(posm, address(0xBEEF01), address(0xBEEF02));

        // ---- harness = ambient LP + price arbitrageur ----
        tokenA.mint(address(this), 1e15);
        tokenB.mint(address(this), 1e24);
        _approveAll(address(this));
        int24 maxT = TickMath.maxUsableTick(60);
        _mintPosition(address(this), -maxT, maxT, 1e18);

        // ---- actors ----
        actors.push(address(0x10000));
        actors.push(address(0x20000));
        actors.push(address(0x30000));
        currentActor = actors[0];
        for (uint256 i = 0; i < actors.length; i++) {
            tokenA.mint(actors[i], ACTOR_A);
            tokenB.mint(actors[i], ACTOR_B);
            vm.startPrank(actors[i]);
            _approveAll(actors[i]);
            vm.stopPrank();
        }
    }

    /// approvals for `who` (caller must already be `who`: startPrank or the harness itself)
    function _approveAll(address) internal {
        tokenA.approve(address(vault), type(uint256).max);
        tokenA.approve(address(permit2), type(uint256).max);
        tokenB.approve(address(permit2), type(uint256).max);
        tokenA.approve(address(swapRouter), type(uint256).max);
        tokenB.approve(address(swapRouter), type(uint256).max);
        permit2.approve(address(tokenA), address(posm), type(uint160).max, type(uint48).max);
        permit2.approve(address(tokenB), address(posm), type(uint160).max, type(uint48).max);
        (bool ok,) = address(posm).call(abi.encodeWithSignature("setApprovalForAll(address,bool)", address(vault), true));
        require(ok, "approvalForAll");
    }

    /// mints a position to `owner`, paid by msg.sender of the PositionManager call (caller pranks when needed)
    function _mintPosition(address owner, int24 lower, int24 upper, uint256 liquidity) internal returns (uint256 tokenId) {
        tokenId = posm.nextTokenId();
        bytes memory actions = abi.encodePacked(uint8(Actions.MINT_POSITION), uint8(Actions.SETTLE_PAIR));
        bytes[] memory params = new bytes[](2);
        params[0] = abi.encode(poolKey, lower, upper, liquidity, type(uint128).max, type(uint128).max, owner, bytes(""));
        params[1] = abi.encode(c0, c1);
        posm.modifyLiquidities(abi.encode(actions, params), block.timestamp + 1);
    }

    receive() external payable {}
}
