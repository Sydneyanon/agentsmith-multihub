// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseA.sol";
/// forge-config: default.fuzz.runs = 1500
contract ParamFuzzA is BaseA {
    function _setup(uint256 seed) internal returns (uint256 unit) {
        uint8[4] memory decs = [uint8(6), 8, 18, 18];
        uint8 bd = decs[seed % 4]; uint8 qd = decs[(seed >> 8) % 4];
        uint32 ltv = uint32(5000 + (seed >> 16) % 4000);
        uint256 width = 1.01e18 + ((seed >> 32) % 4e17);
        int256 px = int256(1e6 + (seed >> 64) % 1e14); // 0.01 .. 1e6 quote per base (8 dec feed)
        _deploy(0, ltv, width, 30 days, bd, qd, px);
        unit = 10 ** bd;
        _mint(alice, 1000 * unit); _tick(3 days); _mint(alice, 900 * unit); _tick(3 days);
    }

    function testFuzz_param_cycle(uint256 seed, uint256 x, uint256 f, uint8 mode) public {
        uint256 unit = _setup(seed);
        x = bound(x, unit / 100, 1000 * unit);
        uint256 b0 = base.balanceOf(eve);
        (uint256 a, uint256 z) = _mint(eve, x);
        if (mode % 3 == 0 && z > 1) {
            uint256 s = bound(f, 1, z);
            try this.ext_swap(eve, AssetType.DEBT, AssetType.LEVERAGE, s) returns (uint256 ga) {
                if (ga > 0) this.ext_swap(eve, AssetType.LEVERAGE, AssetType.DEBT, ga);
            } catch {}
        } else if (mode % 3 == 1 && a > 1) {
            uint256 s = bound(f, 1, a);
            try this.ext_swap(eve, AssetType.LEVERAGE, AssetType.DEBT, s) returns (uint256 gz) {
                if (gz > 0) this.ext_swap(eve, AssetType.DEBT, AssetType.LEVERAGE, gz);
            } catch {}
        }
        uint256 aa = aTok.balanceOf(eve); uint256 zz = zTok.balanceOf(eve);
        try this.ext_redeem(eve, aa, zz) {} catch { return; }
        uint256 b1 = base.balanceOf(eve);
        if (b1 > b0) {
            // value gained in base wei and relative
            emit log_named_uint("gain wei", b1 - b0);
            emit log_named_uint("in", x);
        }
        assertLe(b1, b0 + x / 1e20 + 1, "profit beyond 1e-20 relative + 1 wei");
    }
    function ext_swap(address who, AssetType i, AssetType o, uint256 amt) external returns (uint256) { return _swap(who, i, o, amt, true); }
    function ext_redeem(address who, uint256 a, uint256 z) external returns (uint256) { return _redeem(who, a, z); }
}
