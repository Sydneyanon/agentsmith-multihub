// SPDX-License-Identifier: MIT
pragma solidity 0.8.27;

// Arm X (extreme-input pass) harness: exposes in-scope pure/view/internal library functions directly.
// Nothing here changes protocol code; each wrapper calls the real library function.

import {PackedFeeRates, PackedFeeRatesLib, FeeData, FeeDataLib, FeeDataStorageLib, FeeTiers} from
    "contracts/clob/types/FeeData.sol";
import {OrderIdLib, OrderId, Order, OrderLib, Side} from "contracts/clob/types/Order.sol";
import {OperatorHelperLib} from "contracts/utils/types/OperatorHelperLib.sol";
import {OperatorRoles} from "contracts/utils/Operator.sol";
import {EventNonceLib} from "contracts/utils/types/EventNonce.sol";
import {TransientMakerData, MakerCredit} from "contracts/clob/types/TransientMakerData.sol";
import {
    Book, BookLib, CLOBStorageLib, MarketConfig, MarketSettings, MarketMetadata, Limit
} from "contracts/clob/types/Book.sol";
import {RedBlackTree} from "contracts/clob/types/RedBlackTree.sol";
import {CLOBManager} from "contracts/clob/CLOBManager.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {HopLib, GTERouter} from "contracts/router/GTERouter.sol";

contract XLibHarness {
    using OrderIdLib for uint256;

    mapping(address => bool) public exempt;

    // ---------------- ICLOBManager stub used only by BookLib.isMaxLimitExempt -------------
    function getMaxLimitExempt(address who) external view returns (bool) {
        return exempt[who];
    }

    function setExempt(address who, bool v) external {
        exempt[who] = v;
    }

    // ---------------- PackedFeeRatesLib ----------------
    function packFeeRates(uint16[] memory fees) external pure returns (uint256) {
        return PackedFeeRates.unwrap(PackedFeeRatesLib.packFeeRates(fees));
    }

    function getFeeAt(uint256 packed, uint256 index) external pure returns (uint16) {
        return PackedFeeRatesLib.getFeeAt(PackedFeeRates.wrap(packed), index);
    }

    // ---------------- FeeDataLib ----------------
    function setTier(address account, FeeTiers tier) external {
        FeeDataStorageLib.getFeeDataStorage().setAccountFeeTier(account, tier);
    }

    function getTier(address account) external view returns (FeeTiers) {
        return FeeDataStorageLib.getFeeDataStorage().getAccountFeeTier(account);
    }

    function getTakerFee(uint256 rates, address account, uint256 amount) external view returns (uint256) {
        return FeeDataStorageLib.getFeeDataStorage().getTakerFee(PackedFeeRates.wrap(rates), account, amount);
    }

    function getMakerFee(uint256 rates, address account, uint256 amount) external view returns (uint256) {
        return FeeDataStorageLib.getFeeDataStorage().getMakerFee(PackedFeeRates.wrap(rates), account, amount);
    }

    function accrueAndClaim(address token, uint256 a, uint256 b)
        external
        returns (uint256 claimed, uint256 total, uint256 unclaimedAfter)
    {
        FeeData storage fd = FeeDataStorageLib.getFeeDataStorage();
        fd.accrueFee(token, a);
        fd.accrueFee(token, b);
        claimed = fd.claimFees(token);
        total = fd.totalFees[token];
        unclaimedAfter = fd.unclaimedFees[token];
    }

    // ---------------- OrderIdLib / OrderLib ----------------
    function getOrderId(address account, uint96 id) external pure returns (uint256) {
        return OrderIdLib.getOrderId(account, id);
    }

    function isNullId(uint256 id) external pure returns (bool) {
        return OrderId.wrap(id).isNull();
    }

    function isExpiredTs(uint256 ts) external view returns (bool) {
        return OrderLib.isExpired(ts);
    }

    function isExpiredOrder(uint32 ts) external view returns (bool) {
        Order memory o;
        o.cancelTimestamp = ts;
        return OrderLib.isExpired(o);
    }

    // ---------------- OperatorHelperLib ----------------
    function assertHasRole(uint256 packed, uint8 role) external pure {
        OperatorHelperLib.assertHasRole(packed, OperatorRoles(role));
    }

    // ---------------- EventNonceLib ----------------
    function incNonce(uint256 n) external returns (uint256 last) {
        for (uint256 i; i < n; ++i) {
            last = EventNonceLib.inc();
        }
    }

    function nonce() external view returns (uint256) {
        return EventNonceLib.getCurrentNonce();
    }

    // ---------------- TransientMakerData (all inside one call: transient state) ----------------
    function tmdRoundTrip(address[] calldata makers, uint256[] calldata q, uint256[] calldata b)
        external
        returns (MakerCredit[] memory credits, MakerCredit[] memory afterClear)
    {
        for (uint256 i; i < makers.length; ++i) {
            TransientMakerData.addQuoteToken(makers[i], q[i]);
            TransientMakerData.addBaseToken(makers[i], b[i]);
        }
        credits = TransientMakerData.getMakerCreditsAndClearStorage();
        afterClear = TransientMakerData.getMakerCreditsAndClearStorage();
    }

    function tmdOverflow(address maker, uint256 a, uint256 b, bool quote) external {
        if (quote) {
            TransientMakerData.addQuoteToken(maker, a);
            TransientMakerData.addQuoteToken(maker, b);
        } else {
            TransientMakerData.addBaseToken(maker, a);
            TransientMakerData.addBaseToken(maker, b);
        }
        TransientMakerData.getMakerCreditsAndClearStorage();
    }

    // ---------------- Book / CLOBStorageLib ----------------
    function _ds() internal pure returns (Book storage) {
        return CLOBStorageLib._getCLOBStorage();
    }

    function init(uint256 baseSize, uint256 tickSize, uint256 minAmt, uint256 lot, uint8 maxLimits) external {
        MarketConfig memory c = MarketConfig(address(0xA), address(0xB), 1e6, baseSize);
        MarketSettings memory s = MarketSettings(true, maxLimits, minAmt, tickSize, lot);
        CLOBStorageLib.init(_ds(), c, s);
    }

    function getQuoteTokenAmount(uint256 price, uint256 base) external view returns (uint256) {
        return _ds().getQuoteTokenAmount(price, base);
    }

    function getBaseTokenAmount(uint256 price, uint256 quote) external view returns (uint256) {
        return _ds().getBaseTokenAmount(price, quote);
    }

    function assertLimitPriceInBounds(uint256 price) external view {
        _ds().assertLimitPriceInBounds(price);
    }

    function assertLimitOrderAmountInBounds(uint256 a) external view {
        _ds().assertLimitOrderAmountInBounds(a);
    }

    function assertLotSizeCompliant(uint256 a) external view {
        _ds().assertLotSizeCompliant(a);
    }

    function setMaxLimitsPerTx(uint8 v) external {
        _ds().setMaxLimitsPerTx(v);
    }

    function setTickSize(uint256 v) external {
        _ds().setTickSize(v);
    }

    function setMinLimitOrderAmountInBase(uint256 v) external {
        _ds().setMinLimitOrderAmountInBase(v);
    }

    function setLotSizeInBase(uint256 v) external {
        _ds().setLotSizeInBase(v);
    }

    function settings() external view returns (MarketSettings memory) {
        return _ds().settings();
    }

    /// Calls incrementLimitsPlaced n times for `who` inside ONE call; returns the counter
    /// read back (uint8 view) and the raw transient word.
    function incLimits(address who, uint256 n) external returns (uint8 placed, uint256 raw) {
        Book storage ds = _ds();
        for (uint256 i; i < n; ++i) {
            ds.incrementLimitsPlaced(address(this), who);
        }
        placed = BookLib.getTransientLimitsPlaced();
        bytes32 slot = BookLib.TRANSIENT_LIMITS_PLACED;
        assembly {
            raw := tload(slot)
        }
    }

    function incrementOrderId() external returns (uint256) {
        return _ds().incrementOrderId();
    }

    function addOrder(uint256 id, Side side, uint256 price, uint256 amount) external {
        Order memory o;
        o.id = OrderId.wrap(id);
        o.side = side;
        o.price = price;
        o.amount = amount;
        o.owner = msg.sender;
        _ds().addOrderToBook(o);
    }

    function removeOrder(uint256 id) external {
        Book storage ds = _ds();
        ds.removeOrderFromBook(ds.orders[OrderId.wrap(id)]);
    }

    function metadata() external view returns (MarketMetadata memory) {
        return _ds().metadata();
    }

    function getLimit(uint256 price, Side side) external view returns (Limit memory) {
        return _ds().getLimit(price, side);
    }

    function getOrder(uint256 id) external view returns (Order memory) {
        return _ds().orders[OrderId.wrap(id)];
    }

    function treeSize(Side side) external view returns (uint256) {
        return side == Side.BUY ? _ds().bidTree.size() : _ds().askTree.size();
    }

    function best() external view returns (uint256 bid, uint256 ask, uint256 worstBid, uint256 worstAsk) {
        Book storage ds = _ds();
        return (ds.getBestBidPrice(), ds.getBestAskPrice(), ds.getWorstBidPrice(), ds.getWorstAskPrice());
    }

    function nextBiggest(uint256 price, Side side) external view returns (uint256) {
        return _ds().getNextBiggestPrice(price, side);
    }

    function nextSmallest(uint256 price, Side side) external view returns (uint256) {
        return _ds().getNextSmallestPrice(price, side);
    }

    function nextOrders(uint256 start, uint256 n) external view returns (Order[] memory) {
        return _ds().getNextOrders(OrderId.wrap(start), n);
    }

    function paginated(uint256 startId, uint256 pageSize)
        external
        view
        returns (Order[] memory result, Order memory nextOrder)
    {
        Book storage ds = _ds();
        return ds.getOrdersPaginated(ds.orders[OrderId.wrap(startId)], pageSize);
    }

    // ---------------- RedBlackTree wrapper (separate tree) ----------------
    RedBlackTree internal t;

    function tInsert(uint256 k) external {
        t.insert(k);
    }

    function tRemove(uint256 k) external {
        t.remove(k);
    }

    function tView(uint256 k)
        external
        view
        returns (uint256 size, uint256 mn, uint256 mx, bool has)
    {
        return (t.size(), t.minimum(), t.maximum(), t.contains(k));
    }

    function tNextBiggest(uint256 k) external view returns (uint256) {
        return t.getNextBiggest(k);
    }

    function tNextSmallest(uint256 k) external view returns (uint256) {
        return t.getNextSmallest(k);
    }

    // ---------------- HopLib ----------------
    function hopType(bytes calldata hop) external pure returns (uint8) {
        return uint8(HopLib.getHopType(hop));
    }
}

/// Exposes CLOBManager's internal pure assertions. Constructor args are dummies (never used).
contract XManagerHarness is CLOBManager {
    constructor() CLOBManager(address(1), address(1)) {}

    function assertValidSettings(SettingsParams calldata s, uint256 baseSize) external pure {
        _assertValidSettings(s, baseSize);
    }

    function assertValidTokenPair(address q, address b) external pure {
        _assertValidTokenPair(q, b);
    }

    function tokenHash(address a, address b) external pure returns (bytes32) {
        return _getTokenHash(a, b);
    }
}
