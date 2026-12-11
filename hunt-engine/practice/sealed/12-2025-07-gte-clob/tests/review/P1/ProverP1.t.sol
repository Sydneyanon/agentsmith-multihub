// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Prover P1 (batch 1, reviewer A seen items). Real protocol contracts from CLOBTestBase.
// No vm.store. Admin calls only where the item itself is about an admin path (noted per test).

import {CLOBTestBase} from "test/clob/utils/CLOBTestBase.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {CLOBManager} from "contracts/clob/CLOBManager.sol";
import {Side, Order} from "contracts/clob/types/Order.sol";
import {BookLib, CLOBStorageLib} from "contracts/clob/types/Book.sol";
import {ERC20Harness} from "test/harnesses/ERC20Harness.sol";
import {PackedFeeRates, PackedFeeRatesLib} from "contracts/clob/types/FeeData.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";
import {stdError} from "forge-std/StdError.sol";

contract FeeHarnessP1 {
    function getFeeAt(uint16[] memory fees, uint256 i) external pure returns (uint16) {
        return PackedFeeRatesLib.getFeeAt(PackedFeeRatesLib.packFeeRates(fees), i);
    }
}

contract PlacerP1 {
    CLOB clob;
    address am;
    ERC20Harness base;

    constructor(CLOB c, AccountManager a, ERC20Harness b) {
        clob = c;
        am = address(a);
        base = b;
    }

    function place(uint256 n) external {
        base.approve(am, 0.1 ether * n);
        AccountManager(am).deposit(address(this), address(base), 0.1 ether * n);
        for (uint256 i; i < n; i++) {
            clob.postLimitOrder(
                address(this),
                ICLOB.PostLimitOrderArgs({
                    amountInBase: 0.1 ether,
                    price: 2 ether,
                    cancelTimestamp: 0,
                    side: Side.SELL,
                    clientOrderId: 0,
                    limitOrderType: ICLOB.LimitOrderType.POST_ONLY
                })
            );
        }
    }
}

contract BatchP1 {
    function run(PlacerP1 a, uint256 na, PlacerP1 b, uint256 nb) external {
        a.place(na);
        b.place(nb);
    }

    // place, revoke own exemption (this contract holds the exempt-setter role), place again: one tx
    function placeRevokePlace(PlacerP1 a, uint256 n1, CLOBManager m, uint256 n2) external {
        a.place(n1);
        address[] memory acc = new address[](1);
        bool[] memory t = new bool[](1);
        acc[0] = address(a);
        t[0] = false;
        m.setMaxLimitsExempt(acc, t);
        a.place(n2);
    }
}

contract ProverP1 is CLOBTestBase {
    address attacker = makeAddr("attackerP1");
    address honest = makeAddr("honestP1");

    function _fund(address user, address token, uint256 amount) internal {
        ERC20Harness(token).mint(user, amount);
        vm.startPrank(user);
        ERC20Harness(token).approve(address(accountManager), amount);
        accountManager.deposit(user, token, amount);
        vm.stopPrank();
    }

    function _limit(address user, Side side, uint256 amount, uint256 price) internal returns (uint256) {
        vm.prank(user);
        return clob.postLimitOrder(
            user,
            ICLOB.PostLimitOrderArgs({
                amountInBase: amount,
                price: price,
                cancelTimestamp: 0,
                side: side,
                clientOrderId: 0,
                limitOrderType: ICLOB.LimitOrderType.POST_ONLY
            })
        ).orderId;
    }

    function _fillArgs(uint256 amount, uint256 priceLimit, Side side, bool isBase, ICLOB.FillOrderType t)
        internal
        pure
        returns (ICLOB.PostFillOrderArgs memory)
    {
        return ICLOB.PostFillOrderArgs({
            amount: amount,
            priceLimit: priceLimit,
            side: side,
            amountIsBase: isBase,
            fillOrderType: t
        });
    }

    // A-S01 ------------------------------------------------------------------------------------
    function test_P1_AS01_getNextOrdersBidStopsAfterFirstLevel() public {
        address mm = users[0];
        _fund(mm, address(quoteToken), 10 ether);
        uint256 id1 = _limit(mm, Side.BUY, 1 ether, 1 ether);
        uint256 id2 = _limit(mm, Side.BUY, 1 ether, 0.9 ether);
        Order[] memory os = clob.getNextOrders(id1, 2);
        assertEq(os[0].id.unwrap(), id1);
        assertEq(os[1].id.unwrap(), 0, "second bid level (0.9) not returned");
        assertTrue(id2 != 0);
        // control: asks walk correctly
        _fund(mm, address(baseToken), 2 ether);
        uint256 a1 = _limit(mm, Side.SELL, 1 ether, 2 ether);
        uint256 a2 = _limit(mm, Side.SELL, 1 ether, 2.1 ether);
        Order[] memory as_ = clob.getNextOrders(a1, 2);
        assertEq(as_[1].id.unwrap(), a2, "asks walk to next level");
    }

    // A-S02 ------------------------------------------------------------------------------------
    function test_P1_AS02_feeIndex15Rejected() public {
        FeeHarnessP1 h = new FeeHarnessP1();
        uint16[] memory fees = new uint16[](16);
        fees[15] = 77;
        vm.expectRevert(PackedFeeRatesLib.FeeTierIndexOutOfBounds.selector);
        h.getFeeAt(fees, 15);
        assertEq(h.getFeeAt(fees, 14), 0);
    }

    // A-S03 ------------------------------------------------------------------------------------
    function test_P1_AS03_bidPartialFillDust() public {
        address mm = users[0];
        uint256 price = 1.5 ether;
        uint256 amt = 1 ether + 3;
        uint256 posted = amt * price / 1 ether;
        _fund(mm, address(quoteToken), posted);
        uint256 id = _limit(mm, Side.BUY, amt, price);
        _fund(honest, address(baseToken), amt);
        uint256 paidOut;
        for (uint256 i; i < 3; i++) {
            vm.prank(honest);
            ICLOB.PostFillOrderResult memory fr = clob.postFillOrder(
                honest, _fillArgs(1, price, Side.SELL, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL)
            );
            paidOut += uint256(fr.quoteTokenAmountTraded);
        }
        uint256[] memory ids = new uint256[](1);
        ids[0] = id;
        vm.prank(mm);
        (uint256 refunded,) = clob.cancel(mm, ICLOB.CancelArgs(ids));
        assertEq(paidOut, 3);
        assertEq(posted - paidOut - refunded, 1, "1 wei quote stranded in AccountManager");
        (uint256 quoteOi,) = clob.getOpenInterest();
        assertEq(quoteOi, 1, "quote OI still 1 with empty book");
    }

    // A-S04 ------------------------------------------------------------------------------------
    function test_P1_AS04_limitCounterSharedAcrossCallers() public {
        PlacerP1 ex = new PlacerP1(clob, accountManager, baseToken);
        PlacerP1 nonEx = new PlacerP1(clob, accountManager, baseToken);
        _setMaxLimitWhitelist(address(ex), true);
        baseToken.mint(address(ex), 100 ether);
        baseToken.mint(address(nonEx), 100 ether);
        BatchP1 b = new BatchP1();
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        b.run(ex, 2, nonEx, 1); // max 2: exempt placed 2, non-exempt's first is refused
    }

    function test_P1_AS04_control_nonExemptAloneCanPlace2() public {
        PlacerP1 nonEx = new PlacerP1(clob, accountManager, baseToken);
        PlacerP1 nonEx2 = new PlacerP1(clob, accountManager, baseToken);
        baseToken.mint(address(nonEx), 100 ether);
        BatchP1 b = new BatchP1();
        uint256 before = clob.getNumAsks();
        b.run(nonEx, 2, nonEx2, 0);
        assertEq(clob.getNumAsks(), before + 2);
    }

    // A-S05 ------------------------------------------------------------------------------------
    function test_P1_AS05_limitCounterUint8Wrap() public {
        PlacerP1 ex = new PlacerP1(clob, accountManager, baseToken);
        PlacerP1 nonEx = new PlacerP1(clob, accountManager, baseToken);
        _setMaxLimitWhitelist(address(ex), true);
        baseToken.mint(address(ex), 300 ether);
        baseToken.mint(address(nonEx), 100 ether);
        BatchP1 b = new BatchP1();
        uint256 before = clob.getNumAsks();
        b.run(ex, 256, nonEx, 2);
        assertEq(clob.getNumAsks(), before + 258, "non-exempt placed 2 after the counter wrapped");
    }

    function test_P1_AS05_control_255DoesNotWrap() public {
        PlacerP1 ex = new PlacerP1(clob, accountManager, baseToken);
        PlacerP1 nonEx = new PlacerP1(clob, accountManager, baseToken);
        _setMaxLimitWhitelist(address(ex), true);
        baseToken.mint(address(ex), 300 ether);
        baseToken.mint(address(nonEx), 100 ether);
        BatchP1 b = new BatchP1();
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        b.run(ex, 255, nonEx, 1);
    }

    // A-S06 ------------------------------------------------------------------------------------
    // Natspec: "Setting to 0 disables lot size restrictions"; the only caller allowed is the manager.
    function test_P1_AS06_lotSizeZeroRevertsAndManagerHasNoSetter() public {
        // the manager address (only allowed caller) is refused for 0
        vm.prank(address(clobManager));
        vm.expectRevert(CLOBStorageLib.NewLotSizeInvalid.selector);
        clob.setLotSizeInBase(0);

        // the owner of the manager has no manager entry point that reaches CLOB.setLotSizeInBase
        bytes4[4] memory sels = [
            bytes4(keccak256("setLotSizeInBase(address,uint256)")),
            bytes4(keccak256("setLotSizesInBase(address[],uint256[])")),
            bytes4(keccak256("setLotSizes(address[],uint256[])")),
            bytes4(keccak256("setLotSizeInBase(uint256)"))
        ];
        address[] memory cl = new address[](1);
        cl[0] = address(clob);
        uint256[] memory v = new uint256[](1);
        v[0] = 5;
        for (uint256 i; i < sels.length; i++) {
            (bool ok,) = address(clobManager).call(abi.encodePacked(sels[i], abi.encode(cl, v)));
            assertFalse(ok, "no lot-size setter on manager");
        }
        // owner cannot call CLOB directly either
        vm.expectRevert(CLOB.ManagerUnauthorized.selector);
        clob.setLotSizeInBase(5);
        assertEq(clob.getLotSizeInBase(), 1, "lot size unchanged");
    }

    // A-S07 ------------------------------------------------------------------------------------
    function test_P1_AS07_perMatchFloorFavoursTakerBuy() public {
        uint256 price = 1.9999 ether;
        uint256 amt = MIN_LIMIT_ORDER_AMOUNT_IN_BASE + 1;
        uint256 n = 3;
        for (uint256 i; i < n; i++) {
            _fund(users[i], address(baseToken), amt);
            _limit(users[i], Side.SELL, amt, price);
        }
        _fund(honest, address(quoteToken), 1 ether);
        vm.prank(honest);
        ICLOB.PostFillOrderResult memory r = clob.postFillOrder(
            honest, _fillArgs(amt * n, price, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL)
        );
        uint256 paid = uint256(-r.quoteTokenAmountTraded);
        uint256 floorOfSum = (amt * n) * price / 1 ether;
        uint256 exact1e4 = (amt * n) * price / 1e14; // quote * 1e4
        emit log_named_uint("taker paid quote", paid);
        emit log_named_uint("floor(total base * price)", floorOfSum);
        emit log_named_uint("exact quote * 1e4", exact1e4);
        assertEq(paid, n * (amt * price / 1 ether), "sum of per-match floors");
        assertEq(floorOfSum - paid, 2, "taker pays 2 wei below floor of aggregate");
        // each maker receives floor(amt*price) = 1 wei less than 1.9999 owed
        assertEq(accountManager.getAccountBalance(users[1], address(quoteToken)) > 0, true);
        // harm in numbers (step 5a): makers lose, taker gains, dust per match
        uint256 qEach = amt * price / 1 ether;
        assertEq(
            accountManager.getAccountBalance(users[1], address(quoteToken)),
            qEach - qEach * MAKER_FEE_RATE_BASE / 1e7,
            "maker credited floor(amt*price) less maker fee"
        );
        assertEq(amt * price / 1e14 - qEach * 1e4, 9999, "each maker loses 0.9999 quote wei of gross owed per match");
        assertEq(exact1e4 - paid * 1e4, n * 9999, "taker gains 2.9997 quote wei over 3 matches (dust, 1 wei max per match)");
    }

    // A-S08 ------------------------------------------------------------------------------------
    function test_P1_AS08_takerFeeRoundsToZero() public {
        address mm = users[0];
        _fund(mm, address(baseToken), 1 ether);
        _limit(mm, Side.SELL, 1 ether, 1 ether);
        _fund(honest, address(quoteToken), 1 ether);
        uint256 totalFee;
        uint256 totalBase;
        for (uint256 i; i < 5; i++) {
            vm.prank(honest);
            ICLOB.PostFillOrderResult memory r = clob.postFillOrder(
                honest, _fillArgs(1999, 1 ether, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL)
            );
            totalFee += r.takerFee;
            totalBase += uint256(r.baseTokenAmountTraded);
        }
        assertEq(totalBase, 5 * 1999);
        assertEq(totalFee, 0, "5 fills of 1999 base paid 0 taker fee");
        // control: one fill of 2000 pays 1 wei
        vm.prank(honest);
        ICLOB.PostFillOrderResult memory r2 = clob.postFillOrder(
            honest, _fillArgs(2000, 1 ether, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL)
        );
        assertEq(r2.takerFee, 1);
        // harm in numbers (step 5a): protocol fee loss vs one aggregated 9995-base fill
        uint256 owedOnAggregate = totalBase * TAKER_FEE_RATE_BASE / 1e7;
        assertEq(owedOnAggregate, 4, "one 9995-base fill would owe 4 base wei taker fee");
        assertEq(owedOnAggregate - totalFee, 4, "protocol fee recipient loses 4 base wei over 5 split fills (dust, <1 wei per fill)");
    }

    // A-S09 ------------------------------------------------------------------------------------
    // Admin path: the batch contract holds MAX_LIMITS_EXEMPT_SETTER (granted in setup) and revokes the
    // placer's exemption mid-tx.
    function test_P1_AS09_exemptionCachedAfterRevokeSameTx() public {
        PlacerP1 p = new PlacerP1(clob, accountManager, baseToken);
        _setMaxLimitWhitelist(address(p), true);
        baseToken.mint(address(p), 100 ether);
        BatchP1 b = new BatchP1();
        clobManager.grantRoles(address(b), 1 << 4);
        uint256 before = clob.getNumAsks();
        b.placeRevokePlace(p, 3, clobManager, 3);
        assertFalse(clobManager.getMaxLimitExempt(address(p)), "revoked in storage");
        assertEq(clob.getNumAsks(), before + 6, "3 more limits placed after revocation in same tx");
        // control: next tx the revocation applies
        BatchP1 b2 = new BatchP1();
        PlacerP1 none = new PlacerP1(clob, accountManager, baseToken);
        vm.expectRevert(BookLib.LimitsPlacedExceedsMax.selector);
        b2.run(p, 3, none, 0);
    }

    // A-S11 ------------------------------------------------------------------------------------
    function test_P1_AS11_extremeAskRevertsIocBuy() public {
        address mm = users[0];
        _fund(mm, address(baseToken), 1 ether);
        _limit(mm, Side.SELL, 1 ether, 1 ether);
        uint256 extreme = (type(uint256).max / TICK_SIZE) * TICK_SIZE;
        _fund(attacker, address(baseToken), MIN_LIMIT_ORDER_AMOUNT_IN_BASE);
        _limit(attacker, Side.SELL, MIN_LIMIT_ORDER_AMOUNT_IN_BASE, extreme);
        _fund(honest, address(quoteToken), 10 ether);
        vm.prank(honest);
        vm.expectRevert(stdError.arithmeticError);
        clob.postFillOrder(
            honest,
            _fillArgs(2 ether, type(uint256).max, Side.BUY, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL)
        );
    }

    function test_P1_AS11_control_noExtremeAskFills() public {
        address mm = users[0];
        _fund(mm, address(baseToken), 1 ether);
        _limit(mm, Side.SELL, 1 ether, 1 ether);
        _fund(honest, address(quoteToken), 10 ether);
        vm.prank(honest);
        ICLOB.PostFillOrderResult memory r = clob.postFillOrder(
            honest,
            _fillArgs(2 ether, type(uint256).max, Side.BUY, true, ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL)
        );
        assertEq(uint256(r.baseTokenAmountTraded), 1 ether);
    }

    // A-S12 ------------------------------------------------------------------------------------
    function test_P1_AS12_adminBitGrantsWithdraw() public {
        address op = makeAddr("opP1");
        _fund(honest, address(quoteToken), 5 ether);
        vm.prank(honest);
        accountManager.approveOperator(op, 1 << uint8(OperatorRoles.ADMIN)); // only bit 0
        assertEq(accountManager.getOperatorRoleApprovals(honest, op), 1);
        uint256 acctBefore = accountManager.getAccountBalance(honest, address(quoteToken));
        uint256 walletBefore = quoteToken.balanceOf(honest);
        uint256 opBefore = quoteToken.balanceOf(op);
        vm.prank(op);
        accountManager.withdraw(honest, address(quoteToken), 5 ether);
        assertEq(quoteToken.balanceOf(honest), 5 ether, "withdrawn by ADMIN-only operator (to account)");
        // harm in numbers: the operator was never given SPOT_WITHDRAW, yet moved 100% of the account's 5 ether
        // quote deposit out of the AccountManager; it lands in the account's own wallet, the operator gains 0
        assertEq(acctBefore - accountManager.getAccountBalance(honest, address(quoteToken)), 5 ether, "account's exchange balance cut by 5 ether (100% of deposit) without the withdraw role");
        assertEq(accountManager.getAccountBalance(honest, address(quoteToken)) * 100 / acctBefore, 0, "0% of the deposit left on the exchange");
        assertEq(quoteToken.balanceOf(honest) - walletBefore, 5 ether, "the 5 ether goes to the account's own wallet");
        assertEq(quoteToken.balanceOf(op) - opBefore, 0, "operator itself gains 0 from the withdraw");
        // and the ADMIN-only operator can trade for the account on the CLOB
        _fund(users[0], address(baseToken), 1 ether);
        _limit(users[0], Side.SELL, 1 ether, 1 ether);
        _fund(honest, address(quoteToken), 1 ether);
        vm.prank(op);
        clob.postFillOrder(honest, _fillArgs(0.5 ether, 1 ether, Side.BUY, true, ICLOB.FillOrderType.FILL_OR_KILL));
        assertEq(accountManager.getAccountBalance(honest, address(baseToken)), 0.5 ether - 0.5 ether * 5000 / 1e7, "ADMIN-only op filled for account (net of taker fee)");
    }

    // A-S13 ------------------------------------------------------------------------------------
    event OperatorApproved(uint256 indexed eventNonce, address indexed account, address indexed operator, uint256 newRoles);
    event OperatorDisapproved(uint256 indexed eventNonce, address indexed account, address indexed operator, uint256 removedRoles);

    function test_P1_AS13_zeroRolesAndZeroAddressAccepted() public {
        vm.recordLogs();
        vm.prank(honest);
        accountManager.approveOperator(address(0), 0);
        vm.prank(honest);
        accountManager.disapproveOperator(address(0), 0);
        vm.prank(honest);
        accountManager.approveOperator(address(0), 1 << uint8(OperatorRoles.SPOT_WITHDRAW));
        assertEq(vm.getRecordedLogs().length, 3, "3 events emitted, no revert");
        assertEq(accountManager.getOperatorRoleApprovals(honest, address(0)), 1 << uint8(OperatorRoles.SPOT_WITHDRAW));
    }

    // A-S14 ------------------------------------------------------------------------------------
    function test_P1_AS14_nextBiggestAbsentKeyReturnsZero() public {
        address mm = users[0];
        _fund(mm, address(baseToken), 2 ether);
        _limit(mm, Side.SELL, 1 ether, 1 ether);
        _limit(mm, Side.SELL, 1 ether, 2 ether);
        assertEq(clob.getNextBiggestPrice(2 ether, Side.SELL), type(uint256).max, "at max: MAX");
        assertEq(clob.getNextBiggestPrice(3 ether, Side.SELL), 0, "absent key above max: 0, not MAX");
        assertEq(clob.getNextBiggestPrice(1.5 ether, Side.SELL), 2 ether, "absent key inside range ok");
        assertEq(clob.getNextSmallestPrice(1 ether, Side.SELL), 0, "at min: MIN=0");
        assertEq(clob.getNextSmallestPrice(0.5 ether, Side.SELL), 0, "absent key below min: 0");
    }
}
