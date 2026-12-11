// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

// Uses the contest PoC base (PoCTestBase -> real AccountManager, CLOBManager, CLOB beacon proxy).
// Only the ERC20 tokens are test tokens (plain OpenZeppelin ERC20 with a chosen decimals()).

import {PoCTestBase} from "test/c4-poc/PoCTestBase.t.sol";
import {ICLOB} from "contracts/clob/ICLOB.sol";
import {CLOB} from "contracts/clob/CLOB.sol";
import {Side} from "contracts/clob/types/Order.sol";
import {SettingsParams} from "contracts/clob/ICLOBManager.sol";
import {AccountManager} from "contracts/account-manager/AccountManager.sol";
import {ERC20} from "@openzeppelin/token/ERC20/ERC20.sol";

contract DecimalsToken is ERC20 {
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

/// Ordinary taker contract: owns its own account and sends many small IOC buys in one transaction.
contract Slicer {
    function run(CLOB clob, uint256 slice, uint256 priceLimit, uint256 n) external {
        ICLOB.PostFillOrderArgs memory f = ICLOB.PostFillOrderArgs({
            amount: slice,
            priceLimit: priceLimit,
            side: Side.BUY,
            amountIsBase: true,
            fillOrderType: ICLOB.FillOrderType.IMMEDIATE_OR_CANCEL
        });
        for (uint256 i; i < n; i++) {
            clob.postFillOrder(address(this), f);
        }
    }

    function depositAll(AccountManager am, address token) external {
        uint256 bal = ERC20(token).balanceOf(address(this));
        ERC20(token).approve(address(am), bal);
        am.deposit(address(this), token, bal);
    }
}

contract SubAtomSlicesPoC is PoCTestBase {
    address maker = makeAddr("maker");

    function _fund(address user, address token, uint256 amount) internal {
        DecimalsToken(token).mint(user, amount);
        vm.startPrank(user);
        ERC20(token).approve(address(accountManager), amount);
        accountManager.deposit(user, token, amount);
        vm.stopPrank();
    }

    function _ask(CLOB c, address user, uint256 amount, uint256 price) internal {
        ICLOB.PostLimitOrderArgs memory args = ICLOB.PostLimitOrderArgs({
            amountInBase: amount,
            price: price,
            cancelTimestamp: 0,
            side: Side.SELL,
            clientOrderId: 0,
            limitOrderType: ICLOB.LimitOrderType.GOOD_TILL_CANCELLED
        });
        vm.prank(user);
        c.postLimitOrder(user, args);
    }

    function test_submissionValidity_subAtomSlicesBuyAtHalfPrice() public {
        DecimalsToken q2 = new DecimalsToken("GUSD2", 2); // 2-decimals dollar token: 1 atom = $0.01
        DecimalsToken b18 = new DecimalsToken("BASE18", 18);
        // price unit: quote atoms per 1e18 base. $1.00 = 100. tick = 1 atom, min order = 1 token.
        CLOB m = CLOB(
            clobManager.createMarket(
                address(b18),
                address(q2),
                SettingsParams({
                    owner: address(this),
                    maxLimitsPerTx: 20,
                    minLimitOrderAmountInBase: 1 ether,
                    tickSize: 1,
                    lotSizeInBase: 1
                })
            )
        );

        // Honest maker sells 10 tokens at $1.00 (expects $10.00 = 1000 atoms, less 3 bps maker fee).
        _fund(maker, address(b18), 10 ether);
        _ask(m, maker, 10 ether, 100);

        // Taker: a plain contract account with $10.
        Slicer s = new Slicer();
        q2.mint(address(s), 1000);
        s.depositAll(accountManager, address(q2));

        // each slice: 0.0199 token = 1.99 atoms of value, pays floor(1.99) = 1 atom
        uint256 slice = 0.0199 ether;
        assertEq(m.getQuoteTokenAmount(100, slice), 1);
        uint256 n = 500; // 500 fills, split over 5 transactions of 100 fills
        for (uint256 i; i < 5; i++) {
            s.run(m, slice, 100, n / 5);
        }

        uint256 baseBought = accountManager.getAccountBalance(address(s), address(b18));
        uint256 quotePaid = 1000 - accountManager.getAccountBalance(address(s), address(q2));
        uint256 makerGot = accountManager.getAccountBalance(maker, address(q2));
        uint256 fairAtoms = (n * slice * 100) / 1e18; // 995 atoms = $9.95

        assertEq(quotePaid, 500, "taker paid $5.00");
        assertEq(fairAtoms, 995, "for base worth $9.95 at the maker's price");
        assertGt(baseBought, 9.94 ether, "taker holds 9.95 tokens less 5 bps taker fee");
        assertEq(makerGot, 500, "maker received $5.00 for 9.95 tokens (maker fee floors to 0)");
        assertEq(fairAtoms - makerGot, 495, "maker short-paid by $4.95 = 49.7% of the sale");
        emit log_named_uint("base bought (wei)", baseBought);
        emit log_named_uint("quote paid (atoms, 2 decimals)", quotePaid);
        emit log_named_uint("fair cost at maker price (atoms)", fairAtoms);
    }

    // Same mechanics on an 18-decimals base / 6-decimals quote market (USDC-like): the discount is the same
    // ~50% but one atom is 1e-6 dollars, so this variant is dust.
    function test_submissionValidity_sixDecimalQuoteSlicesAreDust() public {
        DecimalsToken q6 = new DecimalsToken("USD6", 6);
        DecimalsToken b18 = new DecimalsToken("BASE18b", 18);
        CLOB m = CLOB(
            clobManager.createMarket(
                address(b18),
                address(q6),
                SettingsParams({
                    owner: address(this),
                    maxLimitsPerTx: 20,
                    minLimitOrderAmountInBase: 0.01 ether,
                    tickSize: 1e4,
                    lotSizeInBase: 1
                })
            )
        );
        _fund(maker, address(b18), 10 ether);
        _ask(m, maker, 10 ether, 1e6);
        Slicer s = new Slicer();
        q6.mint(address(s), 1e6);
        s.depositAll(accountManager, address(q6));
        uint256 slice = 1.999999e12; // 1.999999 atoms of value
        uint256 g = gasleft();
        s.run(m, slice, 1e6, 100);
        g -= gasleft();
        uint256 paid = 1e6 - accountManager.getAccountBalance(address(s), address(q6));
        assertEq(paid, 100, "100 atoms paid for 199.9999 atoms of value");
        emit log_named_uint("gas for 100 slices", g);
        emit log_named_uint("atoms gained (1e-6 USD each)", 99);
    }
}
