// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Strengthening batch M2. Real protocol contracts from the contest PoC base (PoCTestBase -> CLOBTestBase):
// AccountManager, CLOBManager, CLOB (beacon proxy). Only ERC20 tokens are test doubles. No vm.store.
// Admin calls only where a comment says so (routine trusted setters, used exactly as the original proofs did,
// or to show that even the trusted setter cannot reach a state).

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {CLOBManager} from "contracts/clob/CLOBManager.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {Limit, BookLib} from "contracts/clob/types/Book.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {OperatorHelperLib} from "contracts/utils/types/OperatorHelperLib.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";
import {FeeTiers} from "contracts/clob/types/FeeData.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";

interface VmCoolM2 {
    function cool(address target) external;
}

contract TokDecM2 is ERC20 {
    uint8 internal immutable _d;

    constructor(string memory n, uint8 d) ERC20(n, n) {
        _d = d;
    }

    function decimals() public view override returns (uint8) {
        return _d;
    }

    function mint(address to, uint256 amount) external {
        _mint(to, amount);
    }
}

/// Minimal fee-on-transfer token (1% burnt on transferFrom), as in the original proof.
contract FoTTokenM2 {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 a) external {
        balanceOf[to] += a;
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
        balanceOf[to] += a - a / 100;
        return true;
    }
}

/// Ordinary taker contract: n fills of `slice` in ONE transaction on its own account.
contract SlicerM2 {
    function depositAll(AccountManager am, address token) external {
        uint256 bal = ERC20(token).balanceOf(address(this));
        ERC20(token).approve(address(am), bal);
        am.deposit(address(this), token, bal);
    }

    function run(CLOB clob, Side side, uint256 slice, uint256 priceLimit, uint256 n) external returns (uint256 fees) {
        ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
            amount: slice,
            priceLimit: priceLimit,
            side: side,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        for (uint256 i; i < n; i++) {
            fees += clob.postFillOrder(address(this), f).takerFee;
        }
    }
}

contract StrengthenM2 is PoCTestBase {
    address attacker = makeAddr("attackerM2");
    address honest = makeAddr("honestM2");
    address victim = makeAddr("victimM2");
    address third = makeAddr("thirdM2");

    uint256 constant MIN = 0.005 ether;
    uint256 constant TICK = 0.0001 ether;
    ICLOB.LimitOrderType constant GTC = ICLOB.LimitOrderType.GOOD_TILL_CANCELLED;
    ICLOB.LimitOrderType constant PO = ICLOB.LimitOrderType.POST_ONLY;

    // ------------------------------------------------------------------ helpers
    function _fund(address user, address token, uint256 amount) internal {
        TokDecM2(token).mint(user, amount);
        vm.startPrank(user);
        ERC20(token).approve(address(accountManager), amount);
        accountManager.deposit(user, token, amount);
        vm.stopPrank();
    }

    function _bal(address user, address token) internal view returns (uint256) {
        return accountManager.getAccountBalance(user, token);
    }

    function _largs(Side side, uint256 amount, uint256 price, uint32 ts, ICLOB.LimitOrderType t)
        internal
        pure
        returns (ICLOB.PostLimitOrderArgs memory)
    {
        return ICLOB.PostLimitOrderArgs({
            amountInBase: amount,
            price: price,
            cancelTimestamp: ts,
            side: side,
            clientOrderId: 0,
            limitOrderType: t
        });
    }

    function _limitOn(CLOB c, address user, Side side, uint256 amount, uint256 price, uint32 ts, ICLOB.LimitOrderType t)
        internal
        returns (ICLOB.PostLimitOrderResult memory)
    {
        vm.prank(user);
        return c.postLimitOrder(user, _largs(side, amount, price, ts, t));
    }

    function _limit(address user, Side side, uint256 amount, uint256 price, uint32 ts, ICLOB.LimitOrderType t)
        internal
        returns (ICLOB.PostLimitOrderResult memory)
    {
        return _limitOn(clob, user, side, amount, price, ts, t);
    }

    function _fargs(Side side, uint256 amount, uint256 priceLimit) internal pure returns (ICLOB.PostFillOrderArgs memory) {
        return ICLOB.PostFillOrderArgs({
            amount: amount,
            priceLimit: priceLimit,
            side: side,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
    }

    function _fill(address user, Side side, uint256 amount, uint256 priceLimit)
        internal
        returns (ICLOB.PostFillOrderResult memory)
    {
        vm.prank(user);
        return clob.postFillOrder(user, _fargs(side, amount, priceLimit));
    }

    function _cancel(address user, uint256 id) internal {
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(user);
        clob.cancel(user, ICLOB.CancelArgs({orderIds: ids}));
    }

    function BASE() internal view returns (address) {
        return address(baseToken);
    }

    function QUOTE() internal view returns (address) {
        return address(quoteToken);
    }

    function _cool() internal {
        VmCoolM2(address(vm)).cool(address(clob));
        VmCoolM2(address(vm)).cool(address(accountManager));
        VmCoolM2(address(vm)).cool(address(clobManager));
        VmCoolM2(address(vm)).cool(address(baseToken));
        VmCoolM2(address(vm)).cool(address(quoteToken));
    }

    /// gas of one call as a fresh transaction would see it (storage cooled first); refunds not subtracted
    function _gas(address who, address target, bytes memory data) internal returns (uint256 used, bool ok) {
        _cool();
        vm.prank(who);
        uint256 g = gasleft();
        (ok,) = target.call(data);
        used = g - gasleft();
    }

    // =================================================================================================
    // B-S13: can an ordinary account reach an unconfigured fee tier (TWO) without FEE_TIER_SETTER?
    // =================================================================================================
    function test_RM2_BS13_unconfiguredTierUnreachableWithoutSetter() public {
        address base = address(baseToken);
        assertEq(uint256(accountManager.getFeeTier(attacker)), uint256(FeeTiers.ZERO), "default tier is ZERO");

        // every ordinary-user path: deposit, limit, fill, amend, cancel, withdraw, operator approval
        _fund(attacker, base, 10 ether);
        _fund(attacker, address(quoteToken), 10 ether);
        uint256 id = _limit(attacker, Side.SELL, 1 ether, 1 ether, 0, GTC).orderId;
        vm.prank(attacker);
        clob.amend(attacker, ICLOB.AmendArgs(id, 2 ether, 1 ether, 0, Side.SELL, PO));
        _fill(attacker, Side.BUY, 0.5 ether, 1 ether); // self-trade, taker side
        _cancel(attacker, id);
        vm.prank(attacker);
        accountManager.approveOperator(honest, type(uint256).max);
        vm.prank(attacker);
        accountManager.withdraw(attacker, base, 1 ether);
        assertEq(uint256(accountManager.getFeeTier(attacker)), uint256(FeeTiers.ZERO), "still ZERO after every user path");

        // the only writers are access-controlled
        address[] memory a = new address[](1);
        a[0] = attacker;
        FeeTiers[] memory t = new FeeTiers[](1);
        t[0] = FeeTiers.TWO;
        vm.prank(attacker);
        vm.expectRevert();
        accountManager.setSpotAccountFeeTier(attacker, FeeTiers.TWO); // onlyCLOBManager
        vm.prank(attacker);
        vm.expectRevert();
        accountManager.setSpotAccountFeeTiers(a, t); // onlyCLOBManager
        vm.prank(attacker);
        vm.expectRevert();
        clobManager.setAccountFeeTiers(a, t); // onlyOwnerOrRoles(FEE_TIER_SETTER)
        // an operator with ALL roles of the account cannot either (the setter is not operator-gated)
        vm.prank(honest);
        vm.expectRevert();
        clobManager.setAccountFeeTiers(a, t);
        assertEq(uint256(accountManager.getFeeTier(attacker)), uint256(FeeTiers.ZERO), "tier unchanged");

        // the 0-rate for tier TWO is a property of the rate arrays the deployer passes to the AccountManager
        // constructor. The kit's only configurations are test bases: CLOBTestBase packs 2 rates, RouterTestBase 1.
        assertEq(accountManager.getSpotTakerFeeRateForTier(FeeTiers.ONE), 2500);
        assertEq(accountManager.getSpotTakerFeeRateForTier(FeeTiers.TWO), 0, "test base: tier TWO unconfigured");
    }

    // =================================================================================================
    // A-S02: can index 15 be reached through AccountManager (setSpotAccountFeeTier -> trade)?
    // The FeeTiers enum has 3 members; tiers are stored as FeeTiers. Even the trusted setter cannot write 15.
    // Admin call (test contract = CLOBManager owner) is used only to show the boundary.
    // =================================================================================================
    function test_RM2_AS02_tierIndex15UnreachableThroughAccountManager() public {
        address[] memory a = new address[](1);
        a[0] = attacker;
        uint256[] memory raw = new uint256[](1);

        raw[0] = 15;
        (bool ok,) = address(clobManager).call(abi.encodeWithSelector(CLOBManager.setAccountFeeTiers.selector, a, raw));
        assertFalse(ok, "setter with tier 15 reverts (enum out of range)");
        raw[0] = 3;
        (ok,) = address(clobManager).call(abi.encodeWithSelector(CLOBManager.setAccountFeeTiers.selector, a, raw));
        assertFalse(ok, "setter with tier 3 reverts");
        // direct AccountManager entry (as if from CLOBManager) also rejects 15
        vm.prank(address(clobManager));
        (ok,) = address(accountManager).call(
            abi.encodeWithSelector(AccountManager.setSpotAccountFeeTier.selector, attacker, uint256(15))
        );
        assertFalse(ok, "AccountManager.setSpotAccountFeeTier(15) reverts");
        assertEq(uint256(accountManager.getFeeTier(attacker)), 0);

        // the largest reachable index is 2 and getFeeAt(2) does not revert: a tier-TWO account trades
        raw[0] = 2;
        (ok,) = address(clobManager).call(abi.encodeWithSelector(CLOBManager.setAccountFeeTiers.selector, a, raw));
        assertTrue(ok, "tier 2 is the maximum");
        _fund(honest, address(baseToken), 1 ether);
        _limit(honest, Side.SELL, 1 ether, 1 ether, 0, GTC);
        _fund(attacker, address(quoteToken), 2 ether);
        ICLOB.PostFillOrderResult memory r = _fill(attacker, Side.BUY, 1 ether, 1 ether);
        assertEq(r.baseTokenAmountTraded, int256(1 ether), "tier-2 account trades; index 15 never read");
    }

    // =================================================================================================
    // D-S01: sustained cost of blocking a market maker's post-only amend with expired min-size asks vs what
    // the maker pays to get its order to the target price anyway. 3 rounds; gas per call measured with
    // storage cooled (a fresh tx), refunds not subtracted.
    // =================================================================================================
    function test_RM2_DS01_amendBlockCostComparison() public {
        address base = address(baseToken);
        _fund(victim, address(quoteToken), 100 ether);
        uint256 bidId = _limit(victim, Side.BUY, 1 ether, 0.9 ether, 0, GTC).orderId;
        _fund(attacker, base, MIN);

        // baseline: what the maker's amend costs with no attack
        uint256 snap = vm.snapshotState();
        (uint256 gAmendOk, bool ok0) = _gas(
            victim, address(clob), abi.encodeCall(CLOB.amend, (victim, ICLOB.AmendArgs(bidId, 1 ether, 0.91 ether, 0, Side.BUY, PO)))
        );
        assertTrue(ok0);
        vm.revertToState(snap);

        uint256 totAtk;
        uint256 totVic;
        for (uint256 r; r < 3; r++) {
            (uint256 gA, uint256 gV, uint256 nid) = _ds01Round(0.91 ether + r * 0.01 ether, bidId);
            bidId = nid;
            totAtk += gA;
            totVic += gV;
            vm.warp(block.timestamp + 1);
        }
        emit log_named_uint("baseline successful amend (gas)", gAmendOk);
        emit log_named_uint("attacker total, 3 blocks (gas)", totAtk);
        emit log_named_uint("maker total, 3 blocks (gas)", totVic);
        emit log_named_uint("maker extra vs baseline amends (gas)", totVic - 3 * gAmendOk);
        assertEq(_bal(victim, address(quoteToken)), 100 ether - 0.93 ether, "maker loses no tokens");
    }

    function _ds01Round(uint256 target, uint256 bidId) internal returns (uint256 gAtk, uint256 gVic, uint256 newId) {
        gAtk = _ds01Attack(target);
        vm.warp(block.timestamp + 1);
        gVic = _ds01MakerFail(target, bidId);
        uint256 g2;
        (g2, newId) = _ds01MakerWorkaround(target, bidId);
        gVic += g2;
        assertEq(clob.getNumAsks(), 0, "expired ask cleaned by the GTC post");
        assertEq(_bal(attacker, address(baseToken)), MIN, "attacker refunded in full each round");
    }

    // attacker: one min-size post-only ask at the maker's target, expiring next second
    function _ds01Attack(uint256 target) internal returns (uint256 gAtk) {
        bool ok;
        (gAtk, ok) = _gas(
            attacker,
            address(clob),
            abi.encodeCall(CLOB.postLimitOrder, (attacker, _largs(Side.SELL, MIN, target, uint32(block.timestamp), PO)))
        );
        assertTrue(ok);
        emit log_named_uint("round target price", target);
        emit log_named_uint("  attacker post (gas)", gAtk);
    }

    // maker's amend (the only amend type is POST_ONLY) reverts
    function _ds01MakerFail(uint256 target, uint256 bidId) internal returns (uint256 gFail) {
        bool ok;
        (gFail, ok) = _gas(
            victim, address(clob), abi.encodeCall(CLOB.amend, (victim, ICLOB.AmendArgs(bidId, 1 ether, target, 0, Side.BUY, PO)))
        );
        assertFalse(ok, "amend blocked by an order that cannot fill");
        emit log_named_uint("  maker failed amend (gas)", gFail);
    }

    // maker's workaround: cancel + GTC re-post at the target (cleans the expired ask, then rests)
    function _ds01MakerWorkaround(uint256 target, uint256 bidId) internal returns (uint256 gUsed, uint256 newId) {
        uint256[] memory ids = new uint256[](1);
        ids[0] = bidId;
        (uint256 gCancel, bool ok) =
            _gas(victim, address(clob), abi.encodeCall(CLOB.cancel, (victim, ICLOB.CancelArgs({orderIds: ids}))));
        assertTrue(ok);
        emit log_named_uint("  maker cancel (gas)", gCancel);
        _cool();
        vm.prank(victim);
        uint256 g = gasleft();
        ICLOB.PostLimitOrderResult memory res = clob.postLimitOrder(victim, _largs(Side.BUY, 1 ether, target, 0, GTC));
        g = g - gasleft();
        emit log_named_uint("  maker GTC re-post incl. cleaning (gas)", g);
        assertEq(res.amountPostedInBase, 1 ether, "GTC rested at the target; nothing traded");
        newId = res.orderId;
        gUsed = gCancel + g;
    }

    // =================================================================================================
    // D-S04: after a tick-size raise, is the off-tick resting order unusable or a loss?
    // Admin tick raise (TICK_SIZE_SETTER, trusted) exactly as in the original proof.
    // =================================================================================================
    function test_RM2_DS04_offTickOrderStillFillsAmendsAndCancels() public {
        address base = address(baseToken);
        _fund(victim, address(quoteToken), 100 ether);
        uint256 id = _limit(victim, Side.BUY, 1 ether, 0.9001 ether, 0, GTC).orderId;
        ICLOB[] memory clobs = new ICLOB[](1);
        clobs[0] = ICLOB(address(clob));
        uint256[] memory ticks = new uint256[](1);
        ticks[0] = 0.001 ether;
        clobManager.setTickSizes(clobs, ticks);

        // a competing bid cannot join or match the off-tick level; it must sit at 0.900
        _fund(third, address(quoteToken), 10 ether);
        vm.prank(third);
        vm.expectRevert(BookLib.LimitPriceInvalid.selector);
        clob.postLimitOrder(third, _largs(Side.BUY, 1 ether, 0.9001 ether, 0, GTC));
        _limit(third, Side.BUY, 1 ether, 0.9 ether, 0, GTC);

        uint256 snap = vm.snapshotState();
        // (1) it is still filled, first, at its own off-tick price (fill orders do not check ticks)
        _fund(honest, base, 1 ether);
        ICLOB.PostFillOrderResult memory r = _fill(honest, Side.SELL, 1 ether, 0.9 ether);
        assertEq(r.quoteTokenAmountTraded, int256(0.9001 ether), "filled at 0.9001 ahead of the 0.900 bid");
        assertEq(_bal(victim, base), 1 ether - getMakerFee(victim, 1 ether), "victim got its 1 base (net maker fee)");
        assertEq(clob.getOrder(id).amount, 0);
        vm.revertToState(snap);

        // (2) it can be amended (size) at an on-tick price in one call; funds reconcile exactly
        vm.prank(victim);
        clob.amend(victim, ICLOB.AmendArgs(id, 0.5 ether, 0.901 ether, 0, Side.BUY, PO));
        assertEq(_bal(victim, address(quoteToken)), 100 ether - 0.4505 ether, "amend repriced+resized, exact refund");
        vm.revertToState(snap);

        // (3) it can be cancelled with a full refund
        _cancel(victim, id);
        assertEq(_bal(victim, address(quoteToken)), 100 ether, "cancel returns all 0.9001 quote");
    }

    // =================================================================================================
    // D-S06: fee avoided per slice vs gas per slice (2-decimals quote market of the original proof).
    // =================================================================================================
    function test_RM2_DS06_feeAvoidedPerSliceVsGas() public {
        TokDecM2 q2 = new TokDecM2("GUSD2M2", 2);
        TokDecM2 b18 = new TokDecM2("BASE18M2", 18);
        CLOB m = CLOB(
            clobManager.createMarket(
                address(b18),
                address(q2),
                SettingsParams({owner: address(this), maxLimitsPerTx: 20, minLimitOrderAmountInBase: 1 ether, tickSize: 1, lotSizeInBase: 1})
            )
        );
        _fund(honest, address(q2), 1_000_000);
        _limitOn(m, honest, Side.BUY, 5000 ether, 100, 0, GTC);

        SlicerM2 s = new SlicerM2();
        b18.mint(address(s), 4000 ether);
        s.depositAll(accountManager, address(b18));

        uint256 snap = vm.snapshotState();
        VmCoolM2(address(vm)).cool(address(m));
        VmCoolM2(address(vm)).cool(address(accountManager));
        uint256 g = gasleft();
        uint256 fee1 = s.run(m, Side.SELL, 1990 ether, 100, 1);
        uint256 gOne = g - gasleft();
        vm.revertToState(snap);

        VmCoolM2(address(vm)).cool(address(m));
        VmCoolM2(address(vm)).cool(address(accountManager));
        g = gasleft();
        uint256 fees = s.run(m, Side.SELL, 19.9 ether, 100, 100);
        uint256 gSlices = g - gasleft();

        assertEq(fee1, 99, "one 1990-token sell pays 99 atoms");
        assertEq(fees, 0, "100 slices pay 0");
        uint256 extraGas = gSlices - gOne;
        emit log_named_uint("gas: one 1990-token sell", gOne);
        emit log_named_uint("gas: 100 x 19.9-token sells in one tx", gSlices);
        emit log_named_uint("extra gas for slicing", extraGas);
        emit log_named_uint("extra gas per quote atom of fee avoided", extraGas / 99);
        // max fee avoidable per slice is < 1 quote atom (floor of a value < 1); here 0.99 atom/slice
        assertGt(extraGas / 99, 20_000, "each avoided quote atom costs > 20k gas");
    }

    // =================================================================================================
    // D-02: gain per sub-atom slice vs gas per slice (2-decimals quote market of the original proof).
    // =================================================================================================
    function test_RM2_D02_gainPerSliceVsGas() public {
        TokDecM2 q2 = new TokDecM2("GUSD2bM2", 2);
        TokDecM2 b18 = new TokDecM2("BASE18bM2", 18);
        CLOB m = CLOB(
            clobManager.createMarket(
                address(b18),
                address(q2),
                SettingsParams({owner: address(this), maxLimitsPerTx: 20, minLimitOrderAmountInBase: 1 ether, tickSize: 1, lotSizeInBase: 1})
            )
        );
        _fund(honest, address(b18), 10 ether);
        _limitOn(m, honest, Side.SELL, 10 ether, 100, 0, GTC);
        SlicerM2 s = new SlicerM2();
        q2.mint(address(s), 1000);
        s.depositAll(accountManager, address(q2));

        uint256 slice = 0.0199 ether; // 1.99 atoms of value, pays 1
        VmCoolM2(address(vm)).cool(address(m));
        VmCoolM2(address(vm)).cool(address(accountManager));
        uint256 g = gasleft();
        s.run(m, Side.BUY, slice, 100, 100);
        uint256 gUsed = g - gasleft();

        uint256 paid = 1000 - _bal(address(s), address(q2));
        uint256 fair = 100 * slice * 100 / 1e18; // 199 atoms
        assertEq(paid, 100);
        assertEq(fair, 199);
        emit log_named_uint("gas for 100 sub-atom buy slices in one tx", gUsed);
        emit log_named_uint("gas per slice", gUsed / 100);
        emit log_named_uint("atoms gained (taken from the maker) per 100 slices", fair - paid);
        emit log_named_uint("gas per atom gained", gUsed / (fair - paid));
        assertGt(gUsed / (fair - paid), 20_000, "each stolen quote atom costs > 20k gas");
    }

    // =================================================================================================
    // B-S07: is there an in-scope path where an unlisted fee-on-transfer token hurts a third party who
    // never chose that token? (Answer recorded: harm stays with depositors of that token.)
    // =================================================================================================
    function test_RM2_BS07_unlistedFoTHarmConfinedToItsDepositors() public {
        FoTTokenM2 t = new FoTTokenM2();
        // not a market token; an ordinary user cannot list it
        assertEq(clobManager.getMarketAddress(address(t), address(quoteToken)), address(0));
        vm.prank(attacker);
        vm.expectRevert();
        clobManager.createMarket(
            address(t),
            address(quoteToken),
            SettingsParams({owner: attacker, maxLimitsPerTx: 20, minLimitOrderAmountInBase: 1 ether, tickSize: 1, lotSizeInBase: 1})
        );

        // a third party holding only the normal tokens
        _fund(third, address(quoteToken), 50 ether);
        _fund(third, address(baseToken), 50 ether);

        // FoT depositors (the original scenario)
        address u1 = makeAddr("fotM2_1");
        address u2 = makeAddr("fotM2_2");
        t.mint(u1, 100 ether);
        t.mint(u2, 100 ether);
        vm.startPrank(u1);
        t.approve(address(accountManager), 100 ether);
        accountManager.deposit(u1, address(t), 100 ether);
        vm.stopPrank();
        vm.startPrank(u2);
        t.approve(address(accountManager), 100 ether);
        accountManager.deposit(u2, address(t), 100 ether);
        vm.stopPrank();
        vm.prank(u1);
        accountManager.withdraw(u1, address(t), 100 ether);
        vm.startPrank(u2);
        vm.expectRevert();
        accountManager.withdraw(u2, address(t), 100 ether);
        vm.stopPrank();

        // third party fully whole in every token it holds
        vm.startPrank(third);
        accountManager.withdraw(third, address(quoteToken), 50 ether);
        accountManager.withdraw(third, address(baseToken), 50 ether);
        vm.stopPrank();
        assertEq(quoteToken.balanceOf(third), 50 ether);
        assertEq(baseToken.balanceOf(third), 50 ether);
        // the 2-ether shortfall sits only on u2, who deposited the FoT token
        assertEq(t.balanceOf(address(accountManager)), 98 ether);
        assertEq(_bal(u2, address(t)), 100 ether);
    }

    // =================================================================================================
    // B-S02: does the amend queue-jump extract value vs placing fresh? A known taker buy of 5 base at 1.0 is
    // pending; bids sit at 0.90. Attacker wants to sell 5 base now.
    // =================================================================================================
    function test_RM2_BS02_amendJumpCapturesKnownFillWorthMoreThanFresh() public {
        _fund(attacker, BASE(), 5 ether);
        _fund(honest, BASE(), 5 ether);
        _fund(third, QUOTE(), 10 ether);
        _limit(third, Side.BUY, 5 ether, 0.9 ether, 0, GTC); // the rest of the book: bids at 0.90
        uint256 aId = _limit(attacker, Side.SELL, 0.01 ether, 1 ether, 0, GTC).orderId; // a's small order, head of 1.0
        uint256 bId = _limit(honest, Side.SELL, 5 ether, 1 ether, 0, GTC).orderId; // b queued behind
        _fund(victim, QUOTE(), 10 ether); // the incoming taker

        uint256 snap = vm.snapshotState();

        // A) jump: a amends its head order up to 5 base, then the known taker buy arrives
        vm.prank(attacker);
        clob.amend(attacker, ICLOB.AmendArgs(aId, 5 ether, 1 ether, 0, Side.SELL, PO));
        _fill(victim, Side.BUY, 5 ether, 1 ether);
        uint256 aQuoteJump = _bal(attacker, QUOTE());
        uint256 bFillJump = 5 ether - clob.getOrder(bId).amount;
        assertEq(_bal(attacker, BASE()), 0, "a sold all 5 base");
        assertEq(aQuoteJump, 5 ether - getMakerFee(attacker, 5 ether), "a: 5 quote less maker fee");
        assertEq(bFillJump, 0, "b filled 0");

        vm.revertToState(snap);

        // B) fresh: a posts the extra 4.99 as a NEW order (tail, behind honest); the same taker buy arrives; a then
        //    sells its unfilled 4.99 at the best remaining price (the 0.90 bids) to also exit 5 base now
        uint256 freshId = _limit(attacker, Side.SELL, 4.99 ether, 1 ether, 0, GTC).orderId;
        _fill(victim, Side.BUY, 5 ether, 1 ether);
        assertEq(clob.getOrder(freshId).amount, 4.99 ether, "fresh order unfilled");
        uint256 bFillFresh = 5 ether - clob.getOrder(bId).amount;
        _cancel(attacker, freshId);
        _fill(attacker, Side.SELL, 4.99 ether, 0.9 ether);
        uint256 aQuoteFresh = _bal(attacker, QUOTE());
        assertEq(_bal(attacker, BASE()), 0, "a sold all 5 base");
        assertEq(bFillFresh, 4.99 ether, "b filled 4.99");

        uint256 extracted = aQuoteJump - aQuoteFresh;
        emit log_named_uint("a's quote for 5 base, amend jump", aQuoteJump);
        emit log_named_uint("a's quote for 5 base, fresh order", aQuoteFresh);
        emit log_named_uint("value extracted by the jump (quote wei)", extracted);
        assertEq(
            aQuoteFresh,
            (0.01 ether - getMakerFee(attacker, 0.01 ether)) + (4.491 ether - getTakerFee(attacker, 4.491 ether)),
            "fresh: 0.01 at 1.0 (maker) + 4.99 at 0.90 (taker)"
        );
        assertEq(extracted, 499748500000000000, "jump pays a 0.4997485 quote (~10%) more for the same 5 base");
    }

    // =================================================================================================
    // D-S02: value from the account to the operator through a CLOB_LIMIT-only approval.
    // =================================================================================================
    function test_RM2_DS02_limitOnlyOperatorExtractsValue() public {
        address op = makeAddr("opM2");
        _fund(honest, BASE(), 1 ether);
        _limit(honest, Side.SELL, 1 ether, 0.9 ether, 0, GTC); // fair market: 0.90
        _fund(op, BASE(), 1 ether);
        _limit(op, Side.SELL, 1 ether, 9 ether, 0, GTC); // operator's own ask at 10x
        _fund(victim, QUOTE(), 20 ether);
        vm.prank(victim);
        accountManager.approveOperator(op, 1 << uint256(OperatorRoles.CLOB_LIMIT));

        uint256 snap = vm.snapshotState();

        // control: without taking, the operator cannot rest a victim bid at 9.0 (post-only would fill) ...
        vm.prank(op);
        vm.expectRevert(CLOB.PostOnlyOrderWouldFill.selector);
        clob.postLimitOrder(victim, _largs(Side.BUY, 2 ether, 9 ether, 0, PO));
        // ... the best it can rest is 0.8999 (below the 0.90 ask); the operator self-sells into it at 0.8999
        vm.prank(op);
        clob.postLimitOrder(victim, _largs(Side.BUY, 1 ether, 0.8999 ether, 0, PO));
        uint256 opQ0 = _bal(op, QUOTE());
        _fund(op, BASE(), 1 ether);
        _fill(op, Side.SELL, 1 ether, 0.8999 ether);
        uint256 opGainNoTake = _bal(op, QUOTE()) - opQ0;
        assertEq(_bal(victim, QUOTE()), 20 ether - 0.8999 ether, "control: victim paid 0.8999 for 1 base (below fair)");
        vm.revertToState(snap);

        // attack: a crossing GTC bid for the victim sweeps the fair ask AND the operator's 10x ask
        uint256 opQ = _bal(op, QUOTE());
        vm.prank(op);
        ICLOB.PostLimitOrderResult memory r = clob.postLimitOrder(victim, _largs(Side.BUY, 2 ether, 9 ether, 0, GTC));
        assertEq(r.baseTokenAmountTraded, int256(2 ether));
        uint256 victimPaid = 20 ether - _bal(victim, QUOTE());
        uint256 opGain = _bal(op, QUOTE()) - opQ;
        assertEq(victimPaid, 9.9 ether, "victim paid 9.9 quote for 2 base worth 1.8 at the 0.90 market");
        assertEq(opGain, 9 ether - getMakerFee(op, 9 ether), "operator received 9 quote (net maker fee) for 1 base");
        uint256 overpay = victimPaid - 1.8 ether;
        emit log_named_uint("victim overpay vs 0.90 market (quote wei)", overpay);
        emit log_named_uint("attack: operator quote received for its 1 base (net maker fee)", opGain);
        emit log_named_uint("non-taking control: operator quote received for its 1 base (net taker fee)", opGainNoTake);
        assertEq(overpay, 8.1 ether, "8.1 quote of the victim's 20 leaves to the operator's ask");
    }

    // =================================================================================================
    // D-S03: measurable loss to the queued honest maker when the market moves after the diverted fill.
    // =================================================================================================
    function test_RM2_DS03_queuedMakerLossAfterPriceDrop() public {
        _fund(attacker, BASE(), 5 ether + MIN);
        _fund(attacker, QUOTE(), 1 ether);
        uint256 id = _limit(attacker, Side.SELL, MIN, 0.95 ether, 0, PO).orderId;
        _fill(attacker, Side.BUY, MIN - 1, 0.95 ether); // 1-wei placeholder
        _fund(honest, BASE(), 5 ether);
        uint256 hId = _limit(honest, Side.SELL, 5 ether, 0.95 ether, 0, PO).orderId;
        vm.warp(block.timestamp + 1 days);
        _fund(victim, QUOTE(), 10 ether); // benign taker
        _fund(third, QUOTE(), 10 ether); // later bidder after the price falls

        uint256 snap = vm.snapshotState();

        // control: no amend; taker buys 5 base at 0.95, then the price falls to 0.80
        _fill(victim, Side.BUY, 5 ether, 0.95 ether);
        _limit(third, Side.BUY, 5 ether, 0.8 ether, 0, GTC);
        uint256 hQuoteCtl = _bal(honest, QUOTE());
        uint256 hBaseLeftCtl = clob.getOrder(hId).amount; // 1 wei still resting
        uint256 valueCtl = hQuoteCtl + hBaseLeftCtl * 0.8 ether / 1 ether;
        vm.revertToState(snap);

        // attack: placeholder amended to 5 base, takes the fill; price falls; honest exits at 0.80
        vm.prank(attacker);
        clob.amend(attacker, ICLOB.AmendArgs(id, 5 ether, 0.95 ether, 0, Side.SELL, PO));
        _fill(victim, Side.BUY, 5 ether, 0.95 ether);
        assertEq(clob.getOrder(hId).amount, 5 ether, "honest unfilled");
        _limit(third, Side.BUY, 5 ether, 0.8 ether, 0, GTC);
        _cancel(honest, hId);
        _fill(honest, Side.SELL, 5 ether, 0.8 ether);
        uint256 valueAtk = _bal(honest, QUOTE());
        assertEq(_bal(honest, BASE()), 0);

        emit log_named_uint("honest maker, control: quote held (wei)", valueCtl);
        emit log_named_uint("honest maker, after jump + price drop (wei)", valueAtk);
        emit log_named_uint("honest maker loss (quote wei)", valueCtl - valueAtk);
        assertEq(valueAtk, 4 ether - getTakerFee(honest, 4 ether), "exited 5 base at 0.80 as taker");
        assertGt(valueCtl - valueAtk, 0.74 ether, "loss > 0.74 quote (~15.8% of the 4.75 sale)");
    }
}
