// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseB.sol";

contract PremiumB is BaseB {
    TokenId tA; TokenId tB; TokenId tC;

    function setUp() public {
        _deploy();
        _fund(alice, 1e23);
        _fund(bob, 1e23);
        _fund(carol, 1e23);
        _fund(plp, 1e24);
        // three distinct tokenIds that share the same chunk (strike 0, width 10, token0 short) via different extra legs is not needed:
        // identical tokenIds held by different users share the chunk
        tA = _leg(_base(), 0, 0, 0, 0, 10);
        tB = tA;
        tC = tA;
    }

    function _churn() internal {
        for (uint256 i; i < 6; ++i) {
            _swap(true, -3e21);
            _swap(false, -3e21);
        }
    }

    function _availableShort(address u, TokenId t) internal view returns (uint256 p0, uint256 p1) {
        (LeftRightUnsigned sp, , ) = pp.getAccumulatedFeesAndPositionsData(u, false, _list1(t));
        p0 = sp.rightSlot();
        p1 = sp.leftSlot();
    }

    function _settleSelf(address u, TokenId t, uint128 size) internal {
        TokenId[] memory one = _list1(t);
        uint128[] memory sizes = new uint128[](1);
        sizes[0] = size;
        int24[3][] memory lim = new int24[3][](1);
        lim[0] = [int24(-887272), int24(887272), int24(0)];
        vm.prank(u);
        pp.dispatch(one, one, sizes, lim, false, 0);
    }

    function _setup() internal {
        _mint(alice, _list1(tA), tA, 1e22, 0);
        _mint(bob, _list1(tB), tB, 1e22, 0);
        _churn();
        // carol touches the chunk: SFPM collects the chunk's fees into s_settledTokens
        _mint(carol, _list1(tC), tC, 1e18, 0);
    }

    /// control: alice's available premium when nobody self-settles
    function test_B04_control() public {
        _setup();
        (uint256 a0, uint256 a1) = _availableShort(alice, tA);
        emit log_named_uint("alice available premium0 (control)", a0);
        emit log_named_uint("alice available premium1 (control)", a1);
        assertGt(a0 + a1, 0);
    }

    /// claim B-04: a seller's self-settle (dispatch with unchanged size) rewrites s_grossPremiumLast with the burn formula
    /// although the position stays open; the chunk's total owed premium is inflated and every other seller's withdrawable premium drops
    function test_B04_selfSettle_deflates_other_sellers_premium() public {
        _setup();
        (uint256 a0, uint256 a1) = _availableShort(alice, tA);
        (uint256 b0, uint256 b1) = _availableShort(bob, tB);
        emit log_named_uint("alice available0 before", a0);
        emit log_named_uint("bob   available0 before", b0);
        _settleSelf(bob, tB, 1e22);
        (uint256 a0b, uint256 a1b) = _availableShort(alice, tA);
        emit log_named_uint("alice available0 after bob self-settle", a0b);
        emit log_named_uint("alice available1 after bob self-settle", a1b);
        // alice's premium is still fully backed by settled tokens, but she can now withdraw far less
        assertLt(a0b + a1b, (a0 + a1) * 3 / 4, "alice lost >25% of withdrawable premium");
        b1; a1;
        // a second self-settle later keeps the chunk's grossPremiumLast clamped down
        _churn();
        _burn(carol, new TokenId[](0), tC);
    }

    /// claim B-04 (realized loss): alice's premium received when she closes, with vs without bob's self-settle
    function test_B04_realized_loss_on_close() public {
        _setup();
        uint256 snap = vm.snapshotState();
        uint256 v0 = ct0.assetsOf(alice) + ct1.assetsOf(alice);
        _burn(alice, new TokenId[](0), tA);
        uint256 gainControl = ct0.assetsOf(alice) + ct1.assetsOf(alice); v0;
        vm.revertToState(snap);
        (uint256 pa0, uint256 pa1) = _availableShort(alice, tA);
        _settleSelf(bob, tB, 1e22);
        (uint256 pb0, uint256 pb1) = _availableShort(alice, tA);
        uint256 v1 = ct0.assetsOf(alice) + ct1.assetsOf(alice);
        _burn(alice, new TokenId[](0), tA);
        uint256 gainAfter = ct0.assetsOf(alice) + ct1.assetsOf(alice);
        assertEq(v0, v1, "alice's balance untouched by bob's call");
        emit log_named_uint("alice assets after close (control)", gainControl);
        emit log_named_uint("alice assets after close (bob self-settled first)", gainAfter);
        emit log_named_uint("alice loss", gainControl - gainAfter);
        assertGt(gainControl - gainAfter, 3e18, "alice loses ~half her premium (both tokens)");
        // harm in numbers: alice's realized loss is exactly the drop in her available premium caused by bob's call
        uint256 premiumDrop = (pa0 + pa1) - (pb0 + pb1);
        emit log_named_uint("alice available premium before bob's self-settle (t0+t1)", pa0 + pa1);
        emit log_named_uint("alice available premium after  bob's self-settle (t0+t1)", pb0 + pb1);
        assertEq(gainControl - gainAfter, premiumDrop, "alice loses exactly the premium bob's self-settle removed");
        assertApproxEqAbs(premiumDrop * 2, pa0 + pa1, 1e6, "= 50% of alice's available premium (to 1e6 wei)");
    }
}
