// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// AI harness (reviewer A): clamped wrappers over the deployed real contracts. Every money wrapper is tagged @money.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {Properties} from "./Properties.sol";
import {Currency} from "@uniswap/v4-core/src/types/Currency.sol";
import {PoolKey} from "@uniswap/v4-core/src/types/PoolKey.sol";
import {PoolIdLibrary} from "@uniswap/v4-core/src/types/PoolId.sol";
import {StateLibrary} from "@uniswap/v4-core/src/libraries/StateLibrary.sol";
import {IVault} from "src/vault/interfaces/IVault.sol";
import {V4Oracle, AggregatorV3Interface, IUniswapV3Pool} from "src/oracle/V4Oracle.sol";
import {HuntMockFeed} from "./Setup.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    using PoolIdLibrary for PoolKey;

    // ------------------------------------------------------------ actor / time
    function hunt_switchActor(uint256 i) public {
        currentActor = actors[i % actors.length];
    }

    function hunt_warp(uint256 s) public {
        vm.warp(block.timestamp + between(s, 1, 3 days));
        vm.roll(block.number + 1);
    }

    // ------------------------------------------------------------ helpers
    function _pickId(uint256 seed) internal view returns (uint256) {
        if (ghost_tokenIds.length == 0) return 0;
        return ghost_tokenIds[seed % ghost_tokenIds.length];
    }

    function _pickRecipient(uint256 seed) internal view returns (address) {
        uint256 k = seed % 6;
        if (k < 3) return actors[k];
        if (k == 3) return address(vault); // attacker-chosen `to` (v1.4)
        if (k == 4) return address(escrow);
        return address(0xBEEF);
    }

    function _checkCaps() internal {
        (uint256 debt, uint256 lent,,,,) = vault.vaultInfo();
        if (lent > vault.globalLendLimit() || debt > vault.globalDebtLimit()) ghost_capBreached++;
    }

    function _lendRate() internal view returns (uint256 r) {
        (,,,,, r) = vault.vaultInfo();
    }

    /// lend exchange rate may only fall inside a liquidation (bad-debt write-down)
    function _checkLendRate(bool isLiquidation) internal {
        uint256 r = _lendRate();
        if (!isLiquidation && r < ghost_lastLendRateX96) ghost_lendRateDropWithoutLiquidation++;
        ghost_lastLendRateX96 = r;
    }

    // ------------------------------------------------------------ oracle (price moves are the market, not admin)
    function feed_setPrice(uint256 p) public {
        feedB.set(int256(between(p, 5e7, 2e8))); // 0.5x .. 2x
    }

    /// market follows the oracle: an outside arbitrageur moves both pools to the feed price
    function market_arbToFeed() public {
        uint160 target = _feedSqrtPriceX96();
        (uint160 cur,,,) = StateLibrary.getSlot0(poolManager, vaultPoolKey.toId());
        if (cur != target) try router.swapTo(vaultPoolKey, target, cur, address(this)) {} catch {}
        (cur,,,) = StateLibrary.getSlot0(poolManager, leasePoolKey.toId());
        if (cur != target) try router.swapTo(leasePoolKey, target, cur, address(this)) {} catch {}
        _checkLendRate(false);
    }

    /// feed move plus arbitrage in one step (a realistic price shock)
    function market_shock(uint256 p) public {
        feed_setPrice(p);
        market_arbToFeed();
    }

    /// K03: swap the price provider (new mock feed, own counter) at any time, e.g. while a loan is open
    function admin_oracle_swapFeed(uint256 p) public {
        feedB = new HuntMockFeed(8, int256(between(p, 5e7, 2e8)));
        oracle.setTokenConfig(
            address(tokenB), AggregatorV3Interface(address(feedB)), 1 days, IUniswapV3Pool(address(0)), address(0), 0,
            V4Oracle.Mode.CHAINLINK, 0
        );
    }

    /// stale feed must be rejected (O01)
    function oracle_probeStale(uint256 seed) public {
        uint256 id = _pickId(seed);
        if (id == 0 || guardActive()) return;
        try oracle.getValue(id, address(tokenA)) returns (uint256, uint256, uint256, uint256) {
            ghost_staleReadAccepted++;
        } catch {}
    }

    // ------------------------------------------------------------ uniswap market
    function pool_swap(bool zeroForOne, uint256 amt, bool leasePool) public /// @money
    {
        amt = between(amt, 1e15, 50_000e18);
        PoolKey memory key = leasePool ? leasePoolKey : vaultPoolKey;
        if (leasePool) {
            // the real RevertHook calls the controller in beforeSwap; emulate that hop
            vm.prank(address(leaseHook));
            try lease.beforeSwap(key, currentActor) {} catch {}
        }
        vm.prank(currentActor);
        try router.swap(key, zeroForOne, amt, currentActor) {} catch {}
        _checkLendRate(false);
    }

    function pos_mint(uint256 liq, int24 lo, int24 width) public /// @money
    {
        liq = between(liq, 1e15, 100_000e18);
        int24 l = int24(int256(between(uint256(int256(lo) + 887220), 0, 2 * 887220 - 600))) - 887220;
        l = (l / 60) * 60;
        int24 w = int24(int256(between(uint256(uint24(width)), 1, 200))) * 60;
        int24 h = l + w > 887220 ? int24(887220) : l + w;
        if (h <= l) return;
        try this.ext_mint(currentActor, liq, l, h) {} catch {}
    }

    function ext_mint(address who, uint256 liq, int24 l, int24 h) external {
        require(msg.sender == address(this));
        _mintPosition(who, vaultPoolKey, l, h, liq);
    }

    // ------------------------------------------------------------ vault: lend side
    function vault_deposit(uint256 assets) public /// @money
    {
        assets = between(assets, 0, tokenA.balanceOf(currentActor));
        vm.prank(currentActor);
        try vault.deposit(assets, currentActor) { _checkCaps(); } catch {}
        _checkLendRate(false);
    }

    function vault_mint(uint256 shares) public /// @money
    {
        shares = between(shares, 0, 1_000_000e18);
        vm.prank(currentActor);
        try vault.mint(shares, currentActor) { _checkCaps(); } catch {}
        _checkLendRate(false);
    }

    function vault_withdraw(uint256 assets, uint256 r) public /// @money
    {
        assets = between(assets, 0, vault.maxWithdraw(currentActor));
        vm.prank(currentActor);
        try vault.withdraw(assets, _pickRecipient(r), currentActor) {} catch {}
        _checkLendRate(false);
    }

    function vault_redeem(uint256 shares, uint256 r) public /// @money
    {
        shares = between(shares, 0, vault.balanceOf(currentActor));
        vm.prank(currentActor);
        try vault.redeem(shares, _pickRecipient(r), currentActor) {} catch {}
        _checkLendRate(false);
    }

    /// G08: deposit then immediately redeem everything; never returns more than paid in
    function vault_roundTrip(uint256 assets) public /// @money
    {
        assets = between(assets, 1, tokenA.balanceOf(currentActor));
        uint256 b0 = tokenA.balanceOf(currentActor);
        vm.prank(currentActor);
        try vault.deposit(assets, currentActor) returns (uint256 shares) {
            vm.prank(currentActor);
            try vault.redeem(shares, currentActor, currentActor) {} catch {}
        } catch {}
        if (tokenA.balanceOf(currentActor) > b0) ghost_actorGainedWithoutCost++;
        _checkLendRate(false);
    }

    // ------------------------------------------------------------ vault: borrow side
    function vault_create(uint256 seed) public /// @money
    {
        uint256 id = _pickId(seed);
        if (id == 0 || _ownerOfNft(id) != currentActor) return;
        vm.startPrank(currentActor);
        (bool ok,) = address(posm).call(abi.encodeWithSignature("approve(address,uint256)", address(vault), id));
        if (ok) try vault.create(id, currentActor) {} catch {}
        vm.stopPrank();
    }

    function vault_borrow(uint256 seed, uint256 assets) public /// @money
    {
        uint256 id = _pickId(seed);
        if (id == 0) return;
        assets = between(assets, 0, 200_000e18);
        vm.prank(currentActor);
        try vault.borrow(id, assets) {
            _checkCaps();
            (uint256 d,, uint256 coll,,) = _loanInfo(id);
            if (d > coll) ghost_lastBorrowHealthViolations++;
        } catch {}
        _checkLendRate(false);
    }

    function vault_repay(uint256 seed, uint256 amount, bool isShare) public /// @money
    {
        uint256 id = _pickId(seed);
        if (id == 0) return;
        amount = between(amount, 0, 300_000e18);
        (uint256 d0,,,,) = _loanInfo(id);
        uint256 b0 = tokenA.balanceOf(currentActor);
        vm.prank(currentActor);
        try vault.repay(id, amount, isShare) {
            (uint256 d1,,,,) = _loanInfo(id);
            uint256 paid = b0 - tokenA.balanceOf(currentActor);
            if (d0 > d1 && d0 - d1 > paid + 1) ghost_debtDroppedWithoutRepay++;
            if (amount == 0 && d1 > d0 + 1) ghost_zeroActionBlocked++;
        } catch {}
        _checkLendRate(false);
    }

    function vault_liquidate(uint256 seed, uint256 r) public /// @money
    {
        uint256 id = _pickId(seed);
        address owner_ = vault.ownerOf(id);
        if (id == 0 || owner_ == address(0)) return;
        address recipient = _pickRecipient(r);
        (,,, uint256 cost,) = _loanInfo(id);
        bool canPay = tokenA.balanceOf(currentActor) >= cost;
        vm.prank(currentActor);
        tokenA.approve(address(vault), type(uint256).max);
        uint256 g = gasleft();
        vm.prank(currentActor);
        try vault.liquidate(
            IVault.LiquidateParams({
                tokenId: id,
                amount0Min: 0,
                amount1Min: 0,
                recipient: recipient,
                deadline: block.timestamp,
                decreaseLiquidityHookData: ""
            })
        ) {
            if (cost == 0) ghost_liquidateHealthyAccepted++;
        } catch {
            // the borrower and loan-owner recipient are refused by design (V4LE-18/91 policy)
            if (cost > 0 && canPay && currentActor != owner_ && recipient != owner_ && guardActive()) {
                ghost_liquidationBlocked++;
            }
        }
        uint256 used = g - gasleft();
        if (used > ghost_maxGasLiquidate) ghost_maxGasLiquidate = used;
        _checkLendRate(true);
    }

    function vault_decreaseLiquidityAndCollect(uint256 seed, uint128 liq, uint128 f0, uint128 f1, uint256 r, bytes calldata hookData)
        public /// @money
    {
        uint256 id = _pickId(seed);
        if (id == 0) return;
        vm.prank(currentActor);
        try vault.decreaseLiquidityAndCollect(
            IVault.DecreaseLiquidityAndCollectParams({
                tokenId: id,
                liquidity: uint128(between(liq, 0, 1_000_000e18)),
                amount0Min: 0,
                amount1Min: 0,
                feeAmount0: f0,
                feeAmount1: f1,
                deadline: block.timestamp,
                recipient: _pickRecipient(r),
                decreaseLiquidityHookData: hookData
            })
        ) {
            (uint256 d,, uint256 coll,,) = _loanInfo(id);
            if (d > coll) ghost_lastBorrowHealthViolations++;
        } catch {}
        _checkLendRate(false);
    }

    function vault_remove(uint256 seed, uint256 r, bytes calldata data) public /// @money
    {
        uint256 id = _pickId(seed);
        if (id == 0) return;
        vm.prank(currentActor);
        try vault.remove(id, _pickRecipient(r), data) {} catch {}
        _checkLendRate(false);
    }

    function vault_transferLoan(uint256 seed, uint256 r) public /// @money
    {
        uint256 id = _pickId(seed);
        if (id == 0) return;
        vm.prank(currentActor);
        try vault.transferLoan(id, _pickRecipient(r)) {} catch {}
    }

    function escrow_claim(bool tokenIsA, uint256 r) public /// @money
    {
        address token = tokenIsA ? address(tokenA) : address(tokenB);
        uint256 owed = escrow.claimable(token, currentActor);
        address to = _pickRecipient(r);
        uint256 b0 = HuntBal(token).balanceOf(to);
        vm.prank(currentActor);
        try escrow.claim(token, to) {
            if (to != address(escrow) && HuntBal(token).balanceOf(to) - b0 != owed) ghost_escrowUnderpaid++;
        } catch {}
    }

    // ------------------------------------------------------------ admin setters (owner = this) (v1.4)
    function admin_vault_setLimits(uint256 minLoan, uint256 lendLim, uint256 debtLim) public {
        vault.setLimits(between(minLoan, 0, 10e18), between(lendLim, 0, 1e30), between(debtLim, 0, 1e30), 1e30, 1e30);
        _checkLendRate(false);
    }

    function admin_vault_setTokenConfig(bool a, uint256 cf) public {
        vault.setTokenConfig(a ? address(tokenA) : address(tokenB), uint32(between(cf, 0, Q32 * 90 / 100)), type(uint32).max);
    }

    function admin_vault_withdrawReserves(uint256 amount) public /// @money
    {
        try vault.withdrawReserves(between(amount, 0, 1_000e18), address(this)) {} catch {}
        _checkLendRate(false);
    }

    function admin_vault_setReserveFactor(uint256 f) public {
        vault.setReserveFactor(uint32(between(f, 0, Q32 * 20 / 100)));
        _checkLendRate(false);
    }

    function admin_lease_setLeasingEnabled(bool e) public {
        lease.setLeasingEnabled(leasePoolKey, e);
    }

    function admin_lease_sweepPendingDonation() public /// @money
    {
        try lease.sweepPendingDonation(leasePoolKey, address(this)) {} catch {}
    }

    /// G01: same setters from an unprivileged actor must revert
    function attacker_adminCalls(uint256 which) public {
        vm.prank(currentActor);
        bool ok;
        uint256 w = which % 4;
        if (w == 0) (ok,) = address(vault).call(abi.encodeCall(vault.setLimits, (0, 1e40, 1e40, 1e40, 1e40)));
        else if (w == 1) (ok,) = address(vault).call(abi.encodeCall(vault.withdrawReserves, (1, currentActor)));
        else if (w == 2) (ok,) = address(oracle).call(abi.encodeCall(oracle.setMaxPoolPriceDifference, (10000)));
        else (ok,) = address(lease).call(abi.encodeCall(lease.setLeasingEnabled, (leasePoolKey, false)));
        if (ok) ghost_unauthorizedAdminSuccess++;
    }

    // ------------------------------------------------------------ lease controller (Harberger slot)
    function lease_startLease(uint256 price, uint256 rent) public /// @money
    {
        price = between(price, 1, 10_000e18);
        rent = between(rent, 0, 10_000e18);
        vm.prank(currentActor);
        try lease.startLease(leasePoolKey, address(executor), price, rent) {} catch {}
    }

    function lease_buyout(uint256 price, uint256 rent) public /// @money
    {
        price = between(price, 1, 20_000e18);
        rent = between(rent, 0, 10_000e18);
        vm.prank(currentActor);
        try lease.buyout(leasePoolKey, address(executor), price, rent) {} catch {}
    }

    function lease_fundRent(uint256 amount) public /// @money
    {
        vm.prank(currentActor);
        try lease.fundRent(leasePoolKey, between(amount, 0, 10_000e18)) {} catch {}
    }

    function lease_setPrice(uint256 p) public /// @money
    {
        vm.prank(currentActor);
        try lease.setPrice(leasePoolKey, between(p, 0, 20_000e18)) {} catch {}
    }

    function lease_exitLease() public /// @money
    {
        vm.prank(currentActor);
        try lease.exitLease(leasePoolKey) {} catch {}
    }

    function lease_evictLease() public /// @money
    {
        vm.prank(currentActor);
        try lease.evictLease(leasePoolKey) {} catch {}
    }

    function lease_drip() public /// @money
    {
        vm.prank(currentActor);
        try lease.drip(leasePoolKey) {} catch {}
    }

    function lease_hookBeforeLiquidityChange() public {
        vm.prank(address(leaseHook));
        try lease.beforeLiquidityChange(leasePoolKey) {} catch {}
    }

    function lease_claimRefund(uint256 r) public /// @money
    {
        Currency c = Currency.wrap(address(tokenA));
        uint256 owed = lease.refunds(c, currentActor);
        address to = _pickRecipient(r);
        uint256 b0 = tokenA.balanceOf(to);
        vm.prank(currentActor);
        try lease.claimRefund(c, to) {
            if (to != address(lease) && tokenA.balanceOf(to) - b0 != owed) ghost_leaseRefundUnderpaid++;
        } catch {}
    }

    function lease_claimProtocolFees() public /// @money
    {
        vm.prank(FEE_RECIPIENT);
        try lease.claimProtocolFees(Currency.wrap(address(tokenA)), FEE_RECIPIENT) {} catch {}
    }
}

interface HuntBal {
    function balanceOf(address) external view returns (uint256);
}
