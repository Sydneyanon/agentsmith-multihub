// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// hunt-engine AI harness (v4lend): clamped actions. No exploit sequence is hard-coded; wrappers only measure.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {Properties} from "./Properties.sol";

import {Math} from "@openzeppelin/contracts/utils/math/Math.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {TickMath} from "@uniswap/v4-core/src/libraries/TickMath.sol";
import {SwapParams} from "@uniswap/v4-core/src/types/PoolOperation.sol";
import {PoolSwapTest} from "@uniswap/v4-core/src/test/PoolSwapTest.sol";

import {IVault} from "src/vault/interfaces/IVault.sol";
import {FlashloanLiquidator} from "src/vault/liquidation/FlashloanLiquidator.sol";
import {Swapper} from "src/shared/swap/Swapper.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    using PoolIdLibrary for *;

    // ================= helpers =================
    function _pick(uint256 seed) internal view returns (uint256 id, bool ok) {
        if (loanIds.length == 0) return (0, false);
        return (loanIds[seed % loanIds.length], true);
    }

    function _nftOwner(uint256 id) internal view returns (address o) {
        (bool ok, bytes memory r) = address(posm).staticcall(abi.encodeWithSignature("ownerOf(uint256)", id));
        if (ok && r.length == 32) o = abi.decode(r, (address));
    }

    function _lendRate() internal view returns (uint256) {
        try vault.convertToAssets(1e18) returns (uint256 r) { return r; } catch { return g_lastLendRate; }
    }

    /// called at the end of every wrapper that must not move debt shares nor lower the lend rate
    function _post(uint256 sharesBefore) internal {
        if (vault.debtSharesTotal() != sharesBefore) g_debtChangedWithoutRepay = true;
        _rateCheck(false);
    }

    function _rateCheck(bool lossAllowed) internal {
        uint256 r = _lendRate();
        if (!lossAllowed && r + 1 < g_lastLendRate) g_lendRateDropped = true;
        g_lastLendRate = r;
    }

    function _feedStale() internal view returns (bool) {
        return (feedB.frozen() && block.timestamp - feedB.frozenAt() > MAX_FEED_AGE)
            || (feedA.frozen() && block.timestamp - feedA.frozenAt() > MAX_FEED_AGE);
    }

    function _fundA(address who, uint256 amt) internal {
        uint256 bal = tokenA.balanceOf(who);
        if (bal < amt) tokenA.mint(who, amt - bal);
    }

    /// harness arbitrageur: swap the pool back to the oracle price (keeps the 2% pool-deviation guard satisfiable)
    function _align() internal {
        uint160 target;
        try oracle.getPoolSqrtPriceX96(Currency.unwrap(c0), Currency.unwrap(c1)) returns (uint160 t) { target = t; }
        catch { return; }
        (uint160 cur,,,) = StateLibrary.getSlot0(poolManager, poolKey.toId());
        if (cur == target) return;
        bool zeroForOne = cur > target;
        try swapRouter.swap(
            poolKey,
            SwapParams({zeroForOne: zeroForOne, amountSpecified: -int256(1e30), sqrtPriceLimitX96: target}),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ""
        ) {} catch {}
    }

    // ================= actors / time =================
    function hunt_switchActor(uint256 i) public {
        currentActor = actors[i % actors.length];
    }

    function hunt_warp(uint256 s) public {
        uint256 shares = vault.debtSharesTotal();
        vm.warp(block.timestamp + between(s, 1, 30 days));
        vm.roll(block.number + 1);
        _post(shares);
    }

    // ================= positions =================
    function pos_mint(uint256 lowerSteps, uint256 widthSteps, uint256 liq) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        (, int24 tick,,) = StateLibrary.getSlot0(poolManager, poolKey.toId());
        int24 base = (tick / 60) * 60;
        if (tick < 0 && tick % 60 != 0) base -= 60;
        int24 lower = base - int24(int256(between(lowerSteps, 0, 40))) * 60;
        int24 upper = lower + int24(int256(between(widthSteps, 1, 80))) * 60;
        int24 maxT = TickMath.maxUsableTick(60);
        if (lower < -maxT || upper > maxT) return;
        uint256 l = between(liq, 1e9, 1e16);
        vm.startPrank(currentActor);
        try this.hunt_mintAs(currentActor, lower, upper, l) returns (uint256 id) {
            loanIds.push(id);
        } catch {}
        vm.stopPrank();
        _post(shares);
    }

    /// helper so the mint can be wrapped in try/catch while pranked; only callable by the harness itself or an actor
    function hunt_mintAs(address owner, int24 lower, int24 upper, uint256 l) external returns (uint256) {
        require(msg.sender == address(this) || msg.sender == owner, "x");
        return _mintPosition(owner, lower, upper, l);
    }

    function vault_create(uint256 seed) public /// @money
    {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok || _nftOwner(id) != currentActor) return;
        uint256 shares = vault.debtSharesTotal();
        vm.prank(currentActor);
        try vault.create(id, currentActor) {} catch {}
        _post(shares);
    }

    // ================= lending side =================
    function vault_deposit(uint256 amt) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        amt = between(amt, 1, tokenA.balanceOf(currentActor) + 1);
        uint256 balBefore = tokenA.balanceOf(currentActor);
        vm.prank(currentActor);
        try vault.deposit(amt, currentActor) returns (uint256 minted) {
            uint256 paid = balBefore - tokenA.balanceOf(currentActor);
            if (vault.previewRedeem(minted) > paid) g_depositOverMinted = true;
        } catch {}
        _post(shares);
    }

    function vault_mint(uint256 sh) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        sh = between(sh, 1, 1e13);
        uint256 balBefore = tokenA.balanceOf(currentActor);
        vm.prank(currentActor);
        try vault.mint(sh, currentActor) {
            uint256 paid = balBefore - tokenA.balanceOf(currentActor);
            if (vault.previewRedeem(sh) > paid) g_depositOverMinted = true;
        } catch {}
        _post(shares);
    }

    function vault_withdraw(uint256 amt) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        uint256 claimBefore = vault.lendInfo(currentActor);
        amt = between(amt, 1, claimBefore + 1);
        uint256 balBefore = tokenA.balanceOf(currentActor);
        vm.prank(currentActor);
        try vault.withdraw(amt, currentActor, currentActor) {
            uint256 got = tokenA.balanceOf(currentActor) - balBefore;
            uint256 claimAfter = vault.lendInfo(currentActor);
            if (got > claimBefore - claimAfter + 1) g_withdrawRoundedAgainstVault = true;
        } catch {}
        _post(shares);
    }

    function vault_redeem(uint256 sh) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        sh = between(sh, 1, vault.balanceOf(currentActor) + 1);
        uint256 claimBefore = vault.lendInfo(currentActor);
        uint256 balBefore = tokenA.balanceOf(currentActor);
        vm.prank(currentActor);
        try vault.redeem(sh, currentActor, currentActor) {
            uint256 got = tokenA.balanceOf(currentActor) - balBefore;
            uint256 claimAfter = vault.lendInfo(currentActor);
            if (got > claimBefore - claimAfter + 1) g_withdrawRoundedAgainstVault = true;
        } catch {}
        _post(shares);
    }

    /// raw donation of the asset to the vault (first-depositor / inflation probes)
    function vault_donate(uint256 amt) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        amt = between(amt, 1, tokenA.balanceOf(currentActor) + 1);
        vm.prank(currentActor);
        try tokenA.transfer(address(vault), amt) {} catch {}
        _post(shares);
    }

    // ================= borrowing side =================
    function vault_borrow(uint256 seed, uint256 amt) public /// @money
    {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok) return;
        address owner = vault.ownerOf(id);
        if (owner == address(0)) return;
        bool stale = _feedStale();
        amt = between(amt, 1, 1e12);
        vm.prank(currentActor);
        try vault.borrow(id, amt) {
            if (currentActor != owner) g_nonOwnerActionSucceeded = true;
            if (stale) g_borrowWhileStale = true;
            try vault.loanInfo(id) returns (uint256 debt, uint256, uint256 coll, uint256, uint256) {
                if (coll < debt) g_borrowLeftUnhealthy = true;
                if (debt < vault.minLoanSize()) g_minLoanSizeBroken = true;
            } catch {}
            (uint256 tdebt,,,,,) = vault.vaultInfo();
            if (tdebt > vault.globalDebtLimit() + 2) g_capExceededAfterBorrow = true;
        } catch {}
        _rateCheck(false);
    }

    function vault_repay(uint256 seed, uint256 amt, bool isShare) public /// @money
    {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok) return;
        uint256 debtBefore;
        bool known;
        try vault.loanInfo(id) returns (uint256 d, uint256, uint256, uint256, uint256) { debtBefore = d; known = true; }
        catch {}
        amt = between(amt, 1, isShare ? vault.loans(id) + 1 : debtBefore + 1);
        uint256 balBefore = tokenA.balanceOf(currentActor);
        vm.prank(currentActor);
        try vault.repay(id, amt, isShare) {
            uint256 paid = balBefore - tokenA.balanceOf(currentActor);
            if (known) {
                try vault.loanInfo(id) returns (uint256 d, uint256, uint256, uint256, uint256) {
                    if (debtBefore > d && debtBefore - d > paid + 1) g_repayRoundedAgainstVault = true;
                } catch {}
            }
        } catch {}
        _rateCheck(false);
    }

    function vault_decreaseLiquidity(uint256 seed, uint256 pct) public /// @money
    {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok) return;
        address owner = vault.ownerOf(id);
        if (owner == address(0)) return;
        uint256 shares = vault.debtSharesTotal();
        uint128 liq = posm.getPositionLiquidity(id);
        uint128 take = uint128(uint256(liq) * between(pct, 0, 100) / 100);
        vm.prank(currentActor);
        try vault.decreaseLiquidityAndCollect(
            IVault.DecreaseLiquidityAndCollectParams({
                tokenId: id,
                liquidity: take,
                amount0Min: 0,
                amount1Min: 0,
                feeAmount0: type(uint128).max,
                feeAmount1: type(uint128).max,
                deadline: block.timestamp,
                recipient: currentActor,
                decreaseLiquidityHookData: ""
            })
        ) {
            if (currentActor != owner) g_nonOwnerActionSucceeded = true;
            try vault.loanInfo(id) returns (uint256 debt, uint256, uint256 coll, uint256, uint256) {
                if (coll < debt) g_withdrawCollLeftUnhealthy = true;
            } catch {}
        } catch {}
        _post(shares);
    }

    function vault_remove(uint256 seed) public /// @money
    {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok) return;
        address owner = vault.ownerOf(id);
        if (owner == address(0)) return;
        uint256 debtShares = vault.loans(id);
        uint256 shares = vault.debtSharesTotal();
        vm.prank(currentActor);
        try vault.remove(id, currentActor, "") {
            if (currentActor != owner || debtShares != 0) g_nonOwnerActionSucceeded = true;
        } catch {}
        _post(shares);
    }

    function vault_transferLoan(uint256 seed, uint256 toSeed) public {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok) return;
        address owner = vault.ownerOf(id);
        if (owner == address(0)) return;
        uint256 shares = vault.debtSharesTotal();
        address to = actors[toSeed % actors.length];
        vm.prank(currentActor);
        try vault.transferLoan(id, to) {
            if (currentActor != owner) g_nonOwnerActionSucceeded = true;
        } catch {}
        _post(shares);
    }

    struct LiqSnap {
        address owner;
        address liq;
        uint256 debt;
        uint256 cost;
        uint256 lv;
        uint256 pA;
        uint256 pB;
        uint256 balA;
        uint256 balB;
        uint256 lentBefore;
        uint256 reservesBefore;
    }

    function vault_liquidate(uint256 seed) public /// @money
    {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok) return;
        LiqSnap memory s;
        s.owner = vault.ownerOf(id);
        if (s.owner == address(0)) return;
        s.liq = currentActor == s.owner ? actors[(uint160(currentActor) / 0x10000) % actors.length] : currentActor;
        if (s.liq == s.owner) return;
        try vault.loanInfo(id) returns (uint256 d, uint256, uint256, uint256 c, uint256 v) {
            s.debt = d;
            s.cost = c;
            s.lv = v;
        } catch {
            return;
        }
        if (s.lv == 0) return;
        {
            (,, uint256 p0, uint256 p1) = oracle.getValue(id, address(tokenA));
            (s.pA, s.pB) = Currency.unwrap(c0) == address(tokenA) ? (p0, p1) : (p1, p0);
        }
        _fundA(s.liq, s.cost);
        (, s.lentBefore,, s.reservesBefore,,) = vault.vaultInfo();
        s.balA = tokenA.balanceOf(s.liq);
        s.balB = tokenB.balanceOf(s.liq);

        vm.prank(s.liq);
        try vault.liquidate(
            IVault.LiquidateParams({
                tokenId: id, amount0Min: 0, amount1Min: 0, recipient: s.liq, deadline: block.timestamp,
                decreaseLiquidityHookData: ""
            })
        ) {
            uint256 rA = tokenA.balanceOf(s.liq) + s.cost - s.balA;
            uint256 rB = tokenB.balanceOf(s.liq) - s.balB;
            uint256 value = Math.mulDiv(rA, s.pA, Q96) + Math.mulDiv(rB, s.pB, Q96);
            if (value > s.lv + s.lv / 1e6 + 2) g_liquidatorOverpaid = true;
            if (vault.loans(id) != 0) g_liquidationLeftDebt = true;
            if (vault.ownerOf(id) != s.owner) g_liquidationOwnerChanged = true;
            uint256 reserveCost = s.debt > s.cost ? s.debt - s.cost : 0;
            uint256 missing = reserveCost > s.reservesBefore ? reserveCost - s.reservesBefore : 0;
            uint256 lentAfter = vault.totalAssets();
            uint256 loss = s.lentBefore > lentAfter ? s.lentBefore - lentAfter : 0;
            if (loss > missing + 2 + s.lentBefore / 1e12) g_lenderLossAboveMissing = true;
            _rateCheck(missing > 0);
        } catch (bytes memory err) {
            g_liquidationReverted = true;
            g_liquidationRevertData = err;
        }
    }

    /// the FlashloanLiquidator callback is permissionless; the fuzzer picks caller (currentActor), the payout address
    /// and the prefund. Property: the loan owner never ends up as the liquidator through it (H01).
    function flash_callback(uint256 seed, uint256 liqSeed, uint256 prefundX) public /// @money
    {
        (uint256 id, bool ok) = _pick(seed);
        if (!ok) return;
        address owner = vault.ownerOf(id);
        if (owner == address(0)) return;
        uint256 cost;
        uint256 lv;
        try vault.loanInfo(id) returns (uint256, uint256, uint256, uint256 c, uint256 v) { cost = c; lv = v; }
        catch { return; }
        if (lv == 0) return;
        address liquidator = actors[liqSeed % actors.length];
        uint256 prefund = cost * between(prefundX, 1, 3);
        _fundA(currentActor, prefund);
        vm.prank(currentActor);
        tokenA.transfer(address(flashLiq), prefund);
        FlashloanLiquidator.FlashCallbackData memory d = FlashloanLiquidator.FlashCallbackData({
            tokenId: id,
            liquidationCost: cost,
            vault: IVault(address(vault)),
            asset: Currency.wrap(address(tokenA)),
            swap0: Swapper.RouterSwapParams(c0, Currency.wrap(address(tokenA)), 0, 0, ""),
            swap1: Swapper.RouterSwapParams(c1, Currency.wrap(address(tokenA)), 0, 0, ""),
            liquidator: liquidator,
            minReward: 0,
            deadline: block.timestamp,
            decreaseLiquidityHookData: ""
        });
        vm.prank(currentActor);
        try flashLiq.uniswapV3FlashCallback(0, 0, abi.encode(d)) {
            if (liquidator == owner || currentActor == owner) g_ownerLiquidatedViaHelper = true;
            if (tokenA.balanceOf(address(flashLiq)) != 0 || tokenB.balanceOf(address(flashLiq)) != 0) {
                g_helperKeptFunds = true;
            }
        } catch {
            // give the stray prefund back so balances stay meaningful
            uint256 stray = tokenA.balanceOf(address(flashLiq));
            if (stray != 0) {
                vm.prank(address(flashLiq));
                tokenA.transfer(currentActor, stray);
            }
        }
        _rateCheck(true);
    }

    function escrow_claim(bool tokenSel) public /// @money
    {
        address token = tokenSel ? address(tokenA) : address(tokenB);
        uint256 owed = escrow.claimable(token, currentActor);
        uint256 before = tokenSel ? tokenA.balanceOf(currentActor) : tokenB.balanceOf(currentActor);
        vm.prank(currentActor);
        try escrow.claim(token, currentActor) {
            uint256 got = (tokenSel ? tokenA.balanceOf(currentActor) : tokenB.balanceOf(currentActor)) - before;
            if (got != owed) g_escrowClaimFailed = true;
        } catch {
            if (owed != 0) g_escrowClaimFailed = true;
        }
    }

    // ================= market / oracle =================
    function pool_swap(bool zeroForOne, uint256 amt) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        Currency inC = zeroForOne ? c0 : c1;
        uint256 bal = inC == Currency.wrap(address(tokenA)) ? tokenA.balanceOf(currentActor) : tokenB.balanceOf(currentActor);
        if (bal == 0) return;
        amt = between(amt, 1, bal);
        vm.prank(currentActor);
        try swapRouter.swap(
            poolKey,
            SwapParams({
                zeroForOne: zeroForOne,
                amountSpecified: -int256(amt),
                sqrtPriceLimitX96: zeroForOne ? TickMath.MIN_SQRT_PRICE + 1 : TickMath.MAX_SQRT_PRICE - 1
            }),
            PoolSwapTest.TestSettings({takeClaims: false, settleUsingBurn: false}),
            ""
        ) {} catch {}
        _post(shares);
    }

    function pool_align() public {
        uint256 shares = vault.debtSharesTotal();
        _align();
        _post(shares);
    }

    /// moves the collateral token's feed by up to 25% and lets the harness arbitrageur re-align the pool
    function feed_moveB(uint256 pct, bool up) public {
        uint256 shares = vault.debtSharesTotal();
        int256 p = feedB.answer();
        int256 d = p * int256(between(pct, 0, 25)) / 100;
        int256 np = up ? p + d : p - d;
        if (np < 1e6) np = 1e6;
        if (np > 1e14) np = 1e14;
        feedB.set(np);
        _align();
        _post(shares);
    }

    function feed_freeze(bool which, bool frozen) public {
        uint256 shares = vault.debtSharesTotal();
        (which ? feedA : feedB).freeze(frozen);
        _post(shares);
    }

    // ================= admin (callable while loans / deposits are open, K01/K02) =================
    function admin_setLimits(uint256 minLoan, uint256 lendLimit, uint256 debtLimit, uint256 dLend, uint256 dDebt) public {
        uint256 shares = vault.debtSharesTotal();
        vault.setLimits(
            between(minLoan, 0, 1e9), between(lendLimit, 0, 1e15), between(debtLimit, 0, 1e15), between(dLend, 0, 1e14),
            between(dDebt, 0, 1e14)
        );
        _post(shares);
    }

    function admin_setCollateralFactor(bool tokenSel, uint256 cf) public {
        uint256 shares = vault.debtSharesTotal();
        vault.setTokenConfig(tokenSel ? address(tokenA) : address(tokenB), uint32(between(cf, 0, Q32 * 90 / 100)),
            type(uint32).max);
        _post(shares);
    }

    function admin_setTokenDebtLimit(bool tokenSel, uint256 limit) public {
        uint256 shares = vault.debtSharesTotal();
        vault.setTokenDebtLimit(tokenSel ? address(tokenA) : address(tokenB), between(limit, 0, 1e15));
        _post(shares);
    }

    function admin_setReserveFactor(uint256 rf) public {
        uint256 shares = vault.debtSharesTotal();
        vault.setReserveFactor(uint32(between(rf, 0, Q32 / 2)));
        _post(shares);
    }

    /// IRM values apply retroactively to the un-accrued window (documented L-c); the wrapper accrues first like
    /// governance is told to, then resyncs the rate ghost.
    function admin_setIrm(uint256 base, uint256 mult, uint256 jump, uint256 kink) public {
        uint256 shares = vault.debtSharesTotal();
        vault.setReserveFactor(vault.reserveFactorX32()); // accrues interest
        irm.setValues(between(base, 0, Q64 / 10), between(mult, 0, Q64 * 2), between(jump, 0, Q64 * 2),
            between(kink, 0, Q64 - 1));
        g_lastLendRate = _lendRate();
        _post(shares);
    }

    function admin_withdrawReserves(uint256 amt) public /// @money
    {
        uint256 shares = vault.debtSharesTotal();
        try vault.withdrawReserves(between(amt, 0, 1e12), address(this)) {} catch {}
        _post(shares);
    }
}
