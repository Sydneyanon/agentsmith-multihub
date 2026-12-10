// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseA.sol";
contract RoundTripA is BaseA {
    function setUp() public { _deploy(0, 8000, 1.2e18, 365 days, 18, 6, 3000e8); _mint(alice, 1000e18); _tick(2 days); _mint(alice, 500e18); _tick(2 days); }

    function testFuzz_mintRedeem(uint256 x) public {
        x = bound(x, 1e15, 500e18);
        uint256 b0 = base.balanceOf(eve);
        (uint256 a, uint256 z) = _mint(eve, x);
        _redeem(eve, a, z);
        uint256 b1 = base.balanceOf(eve);
        assertLe(b1, b0, "mint+redeem profit");
    }

    function testFuzz_mintSwapCycle(uint256 x, uint256 f, bool dir) public {
        x = bound(x, 1e15, 400e18);
        uint256 b0 = base.balanceOf(eve);
        (uint256 a, uint256 z) = _mint(eve, x);
        if (dir) {
            uint256 s = bound(f, z / 1e6 + 1, z);
            uint256 ga = _swap(eve, AssetType.DEBT, AssetType.LEVERAGE, s, true);
            if (ga == 0) return;
            uint256 gz = _swap(eve, AssetType.LEVERAGE, AssetType.DEBT, ga, true);
            z = z - s + gz;
        } else {
            uint256 s = bound(f, a / 1e6 + 1, a);
            uint256 gz = _swap(eve, AssetType.LEVERAGE, AssetType.DEBT, s, true);
            if (gz == 0) return;
            uint256 ga = _swap(eve, AssetType.DEBT, AssetType.LEVERAGE, gz, true);
            a = a - s + ga;
        }
        _redeem(eve, aTok.balanceOf(eve), zTok.balanceOf(eve));
        assertLe(base.balanceOf(eve), b0, "cycle profit");
    }

    function testFuzz_baseSwapCycle(uint256 x, bool toDebt) public {
        x = bound(x, 1e15, 400e18);
        uint256 b0 = base.balanceOf(eve);
        AssetType o = toDebt ? AssetType.DEBT : AssetType.LEVERAGE;
        uint256 got = _swap(eve, AssetType.BASE, o, x, true);
        if (got == 0) return;
        _swap(eve, o, AssetType.BASE, got, true);
        assertLe(base.balanceOf(eve), b0, "base cycle profit");
    }

    function testFuzz_singleSidedRedeem(uint256 x, bool onlyZ) public {
        x = bound(x, 1e15, 400e18);
        uint256 b0 = base.balanceOf(eve);
        (uint256 a, uint256 z) = _mint(eve, x);
        if (onlyZ) { _redeem(eve, 0, z); _redeem(eve, a, 0); } else { _redeem(eve, a, 0); _redeem(eve, 0, z); }
        assertLe(base.balanceOf(eve), b0, "split redeem profit");
    }
}
