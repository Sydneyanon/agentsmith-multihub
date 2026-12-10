// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 2: new tests for E-S05/F-S12, E-S07..E-S18 (reviewer E seen items without a test).

import {console2} from "forge-std/console2.sol";
import {Vm} from "forge-std/Vm.sol";
import {FBase} from "../F/FBase.sol";
import {WrapLocker} from "../E/EClaims.t.sol";
import {MockERC20} from "../../../lib/solady/test/utils/mocks/MockERC20.sol";

import {Core} from "../../../src/Core.sol";
import {ICore} from "../../../src/interfaces/ICore.sol";
import {IFlashAccountant} from "../../../src/interfaces/IFlashAccountant.sol";
import {Router} from "../../../src/Router.sol";
import {Positions} from "../../../src/Positions.sol";
import {Orders} from "../../../src/Orders.sol";
import {RevenueBuybacks} from "../../../src/RevenueBuybacks.sol";
import {IOrders} from "../../../src/interfaces/IOrders.sol";
import {TokenWrapper} from "../../../src/TokenWrapper.sol";
import {Incentives} from "../../../src/Incentives.sol";
import {BaseLocker} from "../../../src/base/BaseLocker.sol";
import {CoreLib} from "../../../src/libraries/CoreLib.sol";
import {IncentivesLib} from "../../../src/libraries/IncentivesLib.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {PoolId} from "../../../src/types/poolId.sol";
import {PositionId, createPositionId} from "../../../src/types/positionId.sol";
import {Position} from "../../../src/types/position.sol";
import {DropKey} from "../../../src/types/dropKey.sol";
import {ClaimKey} from "../../../src/types/claimKey.sol";
import {createConcentratedPoolConfig, createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {SqrtRatio} from "../../../src/types/sqrtRatio.sol";
import {tickToSqrtRatio} from "../../../src/math/ticks.sol";
import {MIN_TICK, MAX_TICK, NATIVE_TOKEN_ADDRESS} from "../../../src/math/constants.sol";
import {IERC20} from "forge-std/interfaces/IERC20.sol";

/// ordinary locker that calls Core.updatePosition with ETH attached
contract ValueLocker is BaseLocker {
    ICore immutable C;

    constructor(ICore c) BaseLocker(IFlashAccountant(payable(address(c)))) {
        C = c;
    }

    function go(PoolKey memory pk, PositionId pid, int128 delta) external payable {
        lock(abi.encode(pk, pid, delta));
    }

    function handleLockData(uint256, bytes memory data) internal override returns (bytes memory) {
        (PoolKey memory pk, PositionId pid, int128 delta) = abi.decode(data, (PoolKey, PositionId, int128));
        C.updatePosition{value: address(this).balance}(pk, pid, delta);
        return "";
    }

    receive() external payable {}
}

/// contract with no onERC721Received
contract NoReceiver {
    function mintOn(Positions p) external returns (uint256) {
        return p.mint();
    }
}

contract Seq {
    function run(TokenWrapper w, WrapLocker wl, address victim, address core) external returns (uint256, uint256) {
        wl.wrap(w, 100, address(wl));
        wl.unwrap(w, 100, address(wl));
        wl.wrap(w, 100, victim);
        return (w.balanceOf(core), w.balanceOf(victim));
    }
}

contract P2CoreTest is FBase {
    using CoreLib for ICore;

    address lp = makeAddr("p2lp");
    address victim = makeAddr("p2victim");
    address other = makeAddr("p2other");
    address attacker = makeAddr("p2attacker");
    Router plainRouter;
    MockERC20 tok;

    function setUp() public override {
        super.setUp();
        plainRouter = new Router(ICore(payable(address(core))));
        tok = new MockERC20("T", "T", 18);
    }

    function _nativePool() internal returns (PoolKey memory pk) {
        pk = PoolKey({
            token0: NATIVE_TOKEN_ADDRESS, token1: address(tok), config: createConcentratedPoolConfig(FEE_30BPS, 100, address(0))
        });
        tok.mint(lp, 1e30);
        vm.deal(lp, 1e30);
        vm.startPrank(lp);
        tok.approve(address(positions), type(uint256).max);
        positions.maybeInitializePool(pk, 0);
        positions.mintAndDeposit{value: 1e22}(pk, -10000, 10000, 1e22, 1e22, 0);
        positions.refundNativeToken();
        vm.stopPrank();
    }

    // E-S05 / F-S12 (swap path): a Router native swap whose limit equals the current price is a Core no-op;
    // Core does not credit msg.value, Router refunds nothing, the lock settles and the swapper's ETH is gone.
    // Realistic trigger: another swap in front ends exactly at the victim's limit.
    function test_P2_E_S05_F_S12_noopNativeSwapEthLost() public {
        PoolKey memory pk = _nativePool();
        SqrtRatio limit = tickToSqrtRatio(-500);
        // someone else's swap ends exactly at `limit`
        vm.deal(other, 1e22);
        vm.prank(other);
        plainRouter.swap{value: 1e21}(pk, false, int128(1e21), limit, 0, type(int256).min);
        assertEq(SqrtRatio.unwrap(ICore(payable(address(core))).poolState(pk.toPoolId()).sqrtRatio()), SqrtRatio.unwrap(limit));
        plainRouter.refundNativeToken(); // nothing left in router from `other` (partial swap refund already done by Router)

        uint256 coreEthBefore = address(core).balance;
        vm.deal(victim, 1 ether);
        vm.prank(victim);
        plainRouter.swap{value: 1 ether}(pk, false, int128(1 ether), limit, 0, type(int256).min);
        console2.log("E-S05 victim ETH after no-op swap:", victim.balance);
        console2.log("E-S05 Core ETH increase (unaccounted):", address(core).balance - coreEthBefore);
        assertEq(victim.balance, 0, "victim lost 1 ETH");
        assertEq(address(core).balance - coreEthBefore, 1 ether, "ETH sits in Core, owned by nobody");
        assertEq(address(plainRouter).balance, 0);
        assertEq(tok.balanceOf(victim), 0, "received nothing");
    }

    // E-S05 (updatePosition path): liquidityDelta == 0 with ETH attached: Core keeps the ETH uncredited.
    function test_P2_E_S05_updatePositionZeroDeltaEthLost() public {
        PoolKey memory pk = _nativePool();
        ValueLocker vl = new ValueLocker(ICore(payable(address(core))));
        uint256 coreEthBefore = address(core).balance;
        vm.deal(address(this), 1 ether);
        vl.go{value: 1 ether}(pk, createPositionId(bytes24(0), -100, 100), 0);
        assertEq(address(vl).balance, 0);
        assertEq(address(core).balance - coreEthBefore, 1 ether, "1 ETH absorbed by Core, no debt credited");
    }

    // E-S07: on a full withdrawal Core computes feesPerLiquidityInside and discards it; position fees are zeroed.
    // Observable: withdrawing all liquidity with withFees=false wipes the accrued fees (collectFees afterwards = 0).
    function test_P2_E_S07_fullWithdrawDiscardsFees() public {
        fund(lp, 1e30);
        fund(victim, 1e30);
        PoolKey memory pk =
            PoolKey({token0: token0, token1: token1, config: createConcentratedPoolConfig(FEE_30BPS, 100, address(0))});
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        (uint256 id, uint128 liq,,) = positions.mintAndDeposit(pk, -1000, 1000, 1e21, 1e21, 0);
        // trading generates fees
        vm.prank(victim);
        router.swap(pk, false, int128(1e20), SqrtRatio.wrap(0), 0, type(int256).min);
        (,,, uint128 f0, uint128 f1) = positions.getPositionFeesAndLiquidity(id, pk, -1000, 1000);
        console2.log("E-S07 fees accrued before full withdraw:", f0, f1);
        assertGt(f0 + f1, 0);
        vm.prank(lp);
        positions.withdraw(id, pk, -1000, 1000, liq, lp, false);
        vm.prank(lp);
        (uint128 c0, uint128 c1) = positions.collectFees(id, pk, -1000, 1000);
        assertEq(c0 + c1, 0, "fees gone after full withdrawal");
    }

    function _wrapper() internal returns (TokenWrapper w, WrapLocker wl) {
        w = new TokenWrapper(ICore(payable(address(core))), IERC20(address(tok)), 0);
        wl = new WrapLocker(IFlashAccountant(payable(address(core))));
        tok.mint(address(wl), 1e30);
    }

    // E-S08: transferFrom to address(0) credits _balanceOf[0]; transfer to address(0) burns.
    // Also: transferFrom emits Transfer(msg.sender, to) instead of Transfer(from, to).
    function test_P2_E_S08_transferFromToZeroCreditsZero() public {
        (TokenWrapper w, WrapLocker wl) = _wrapper();
        wl.wrap(w, 100, victim);
        vm.prank(victim);
        w.transfer(address(0), 10);
        assertEq(w.balanceOf(address(0)), 0, "transfer to 0 burns");
        vm.prank(victim);
        w.approve(other, type(uint256).max);
        vm.recordLogs();
        vm.prank(other);
        w.transferFrom(victim, address(0), 20);
        assertEq(w.balanceOf(address(0)), 20, "transferFrom to 0 credits address(0)");
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        assertEq(address(uint160(uint256(logs[0].topics[1]))), other, "Transfer.from is the spender, not the owner");
        assertEq(w.totalSupply(), 100, "supply not reduced by either 'burn'");
    }

    // E-S09: self transfer emits Transfer and leaves balance unchanged.
    function test_P2_E_S09_selfTransfer() public {
        (TokenWrapper w, WrapLocker wl) = _wrapper();
        wl.wrap(w, 100, victim);
        vm.recordLogs();
        vm.prank(victim);
        w.transfer(victim, 40);
        assertEq(w.balanceOf(victim), 100);
        assertEq(vm.getRecordedLogs().length, 1);
    }

    // E-S18: transient coreBalance is never decremented when Core sends the wrapper out (all in one call frame).
    function test_P2_E_S18_coreBalanceNeverDecremented() public {
        (TokenWrapper w, WrapLocker wl) = _wrapper();
        Seq seq = new Seq();
        (uint256 coreBal, uint256 victimBal) = seq.run(w, wl, victim, address(core));
        console2.log("E-S18 balanceOf(core), balanceOf(victim), totalSupply:", coreBal, victimBal, w.totalSupply());
        assertEq(coreBal, 100, "core still reported holding 100 after sending it out");
        assertEq(victimBal, 100);
        assertEq(w.totalSupply(), 100, "reported balances sum to 200 vs supply 100 within the tx");
    }

    // E-S10: ETH sent with owner-only withdrawProtocolFees (payable) is taken by anyone via refundNativeToken.
    function test_P2_E_S10_ownerEthSweepable() public {
        vm.deal(address(this), 1 ether);
        positions.withdrawProtocolFees{value: 1 ether}(token0, token1, 0, 0, address(this)); // test contract is Positions owner
        assertEq(address(positions).balance, 1 ether);
        vm.prank(attacker);
        positions.refundNativeToken();
        assertEq(attacker.balance, 1 ether);
    }

    // E-S11: setExtraData writes to a position that does not exist (caller's own namespace), no lock needed.
    function test_P2_E_S11_setExtraDataNonexistent() public {
        PoolKey memory pk =
            PoolKey({token0: token0, token1: token1, config: createConcentratedPoolConfig(FEE_30BPS, 100, address(0))});
        PoolId pid = pk.toPoolId(); // pool not even initialized
        PositionId posId = createPositionId(bytes24(uint192(7)), -100, 100);
        vm.prank(attacker);
        ICore(payable(address(core))).setExtraData(pid, posId, bytes16(uint128(0xdead)));
        Position memory p = ICore(payable(address(core))).poolPositions(pid, attacker, posId);
        assertEq(p.extraData, bytes16(uint128(0xdead)));
        assertEq(p.liquidity, 0);
        // another owner's namespace is untouched
        assertEq(ICore(payable(address(core))).poolPositions(pid, address(positions), posId).extraData, bytes16(0));
    }

    // E-S12: mint uses _mint: a contract with no onERC721Received receives the NFT.
    function test_P2_E_S12_mintToNonReceiver() public {
        NoReceiver nr = new NoReceiver();
        uint256 id = nr.mintOn(positions);
        assertEq(positions.ownerOf(id), address(nr));
    }

    // E-S13: burned NFT is re-minted by the original minter with the same salt and inherits the position.
    function test_P2_E_S13_remintAfterBurnInheritsPosition() public {
        fund(lp, 1e30);
        PoolKey memory pk =
            PoolKey({token0: token0, token1: token1, config: createConcentratedPoolConfig(FEE_30BPS, 100, address(0))});
        positions.maybeInitializePool(pk, 0);
        vm.prank(lp);
        uint256 id = positions.mint(bytes32("s"));
        vm.prank(lp);
        (uint128 liq,,) = positions.deposit(id, pk, -1000, 1000, 1e20, 1e20, 0);
        // NFT (with the position) goes to victim, who burns it
        vm.prank(lp);
        positions.transferFrom(lp, victim, id);
        vm.prank(victim);
        positions.burn(id);
        // original minter re-mints the same id and takes the liquidity
        vm.prank(lp);
        uint256 id2 = positions.mint(bytes32("s"));
        assertEq(id2, id);
        (uint128 l2,,,,) = positions.getPositionFeesAndLiquidity(id2, pk, -1000, 1000);
        assertEq(l2, liq, "re-minted NFT carries the old position");
        uint256 b0 = bal0(lp);
        vm.prank(lp);
        positions.withdraw(id2, pk, -1000, 1000, liq);
        assertGt(bal0(lp) - b0, 0);
    }

    // E-S14: salt = uint192(id). Two ids equal mod 2^192 share a Core position, but ids are keccak outputs.
    function test_P2_E_S14_saltTruncation() public view {
        uint256 id = positions.saltToId(lp, bytes32("s"));
        uint256 id2 = id ^ (uint256(1) << 200);
        assertEq(
            PositionId.unwrap(createPositionId(bytes24(uint192(id)), -100, 100)),
            PositionId.unwrap(createPositionId(bytes24(uint192(id2)), -100, 100))
        );
        // finding (minter,salt) with saltToId == id2 needs a 2^96-work partial collision; not shown.
    }

    // E-S15: withdrawal protocol fee = computeFee(amount, fee / DENOM): pools with fee < DENOM pay nothing,
    // and fees are truncated per pool.
    function test_P2_E_S15_withdrawalFeeIntegerDivision() public {
        Positions p2 = new Positions(ICore(payable(address(core))), address(this), 0, 10);
        fund(lp, 1e30);
        vm.startPrank(lp);
        MockERC20(token0).approve(address(p2), type(uint256).max);
        MockERC20(token1).approve(address(p2), type(uint256).max);
        vm.stopPrank();
        uint64[2] memory fees_ = [uint64(9), uint64(19)];
        uint128[2] memory got;
        for (uint256 i = 0; i < 2; i++) {
            (uint128 before0,) = p2.getProtocolFees(token0, token1);
            PoolKey memory pk =
                PoolKey({token0: token0, token1: token1, config: createConcentratedPoolConfig(fees_[i], 100, address(0))});
            p2.maybeInitializePool(pk, 0);
            vm.prank(lp);
            (uint256 id, uint128 liq,,) = p2.mintAndDeposit(pk, -1000, 1000, 1e24, 1e24, 0);
            vm.prank(lp);
            p2.withdraw(id, pk, -1000, 1000, liq);
            (uint128 after0,) = p2.getProtocolFees(token0, token1);
            got[i] = after0 - before0;
        }
        console2.log("E-S15 withdrawal protocol fee token0: fee=9 pool, fee=19 pool:", got[0], got[1]);
        assertEq(got[0], 0, "fee 9 < denominator 10: no withdrawal fee");
        assertGt(got[1], 0, "fee 19 charged as fee 1 (19/10 truncated)");
    }

    // E-S16: owner configures targetOrderDuration near 2^32 -> nextValidTime returns 0 -> roll reverts.
    // Requires the trusted RevenueBuybacks owner (setup misconfiguration).
    function test_P2_E_S16_hugeTargetDurationRollReverts() public {
        address owner_ = makeAddr("bbowner");
        RevenueBuybacks bb = new RevenueBuybacks(owner_, IOrders(address(orders)), address(tok));
        vm.prank(owner_);
        bb.configure(NATIVE_TOKEN_ADDRESS, type(uint32).max, 1, FEE_30BPS);
        vm.deal(address(bb), 1 ether);
        vm.expectRevert();
        bb.roll(NATIVE_TOKEN_ADDRESS);
    }

    // E-S17: bitmap slot id+1+(index>>8) can be aimed at another drop's state only if the index is chosen
    // after the drop id is known, but the drop id hashes the root which commits to the index.
    function test_P2_E_S17_bitmapOverlapCircular() public {
        Incentives inc = new Incentives();
        DropKey memory victimDrop = DropKey({owner: victim, token: address(tok), root: bytes32(uint256(1))});
        bytes32 target = victimDrop.toDropId();
        // attacker guesses an index from a provisional id; committing that index changes the root and the id
        DropKey memory provisional = DropKey({owner: attacker, token: address(tok), root: bytes32(0)});
        uint256 idx;
        unchecked {
            idx = (uint256(target) - uint256(provisional.toDropId()) - 1) << 8;
        }
        ClaimKey memory c = ClaimKey({index: idx, account: attacker, amount: 0});
        DropKey memory real = DropKey({owner: attacker, token: address(tok), root: c.toClaimId()});
        uint256 slot;
        unchecked {
            slot = uint256(real.toDropId()) + 1 + (idx >> 8);
        }
        assertTrue(bytes32(slot) != target, "aim misses: circular dependency through the root");
        inc; // deployed only to show the contract builds with these types
    }
}
