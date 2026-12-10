// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseA.sol";

contract HandlerA is Test {
    BaseInvA t;
    uint256 public okCalls; uint256 public failCalls;
    mapping(bytes4 => uint256) public unexpected;
    constructor(BaseInvA t_) { t = t_; }
    function _who(uint256 s) internal view returns (address) { return s % 3 == 0 ? t.alice() : s % 3 == 1 ? t.bob() : t.eve(); }
    function mint(uint256 s, uint256 amt) external {
        amt = bound(amt, 1e15, 300e18);
        try t.doMint(_who(s), amt) { okCalls++; } catch (bytes memory e) { _rec(e); }
    }
    function redeem(uint256 s, uint256 pa, uint256 pz) external {
        address w = _who(s);
        uint256 a = bound(pa, 0, t.aTok().balanceOf(w)); uint256 z = bound(pz, 0, t.zTok().balanceOf(w));
        if (a == 0 && z == 0) return;
        try t.doRedeem(w, a, z) { okCalls++; } catch (bytes memory e) { _rec(e); }
    }
    function swap(uint256 s, uint8 i, uint8 o, uint256 amt, bool ex) external {
        address w = _who(s);
        AssetType ai = AssetType(i % 3); AssetType ao = AssetType(o % 3);
        if (ai == ao) return;
        if (ai == AssetType.DEBT) amt = bound(amt, 1, t.zTok().balanceOf(w) + 1);
        else if (ai == AssetType.LEVERAGE) amt = bound(amt, 1, t.aTok().balanceOf(w) + 1);
        else amt = bound(amt, 1e12, 100e18);
        try t.doSwap(w, ai, ao, amt, ex) { okCalls++; } catch (bytes memory e) { _rec(e); }
    }
    function warp(uint256 dt) external { dt = bound(dt, 1, 3 days); vm.warp(block.timestamp + dt); t.feed().set(t.feed().answer()); }
    function price(uint256 p) external { p = bound(p, 2000e8, 4500e8); t.feed().set(int256(p)); }
    function update() external { try t.doUpdate() { okCalls++; } catch (bytes memory e) { _rec(e); } }
    function _rec(bytes memory e) internal { failCalls++; bytes4 sel = e.length >= 4 ? bytes4(e) : bytes4(0); unexpected[sel]++; }
}

contract BaseInvA is BaseA {
    function doMint(address w, uint256 amt) external { _mint(w, amt); }
    function doRedeem(address w, uint256 a, uint256 z) external { _redeem(w, a, z); }
    function doSwap(address w, AssetType i, AssetType o, uint256 amt, bool ex) external { _swap(w, i, o, amt, ex); }
    function doUpdate() external { vm.prank(eve); cov.updateState(mid, mp, "", 0); }
}

/// forge-config: default.invariant.runs = 48
/// forge-config: default.invariant.depth = 60
/// forge-config: default.invariant.fail-on-revert = false
contract InvariantA is BaseInvA {
    HandlerA h;
    function setUp() public {
        _deploy(30, 8000, 1.2e18, 30 days, 18, 6, 3000e8);
        _mint(alice, 100e18); _tick(1 days);
        h = new HandlerA(this);
        targetContract(address(h));
    }
    // Covenant holds exactly what the market accounts for
    function invariant_accounting() public view {
        MarketState memory s = cov.getMarketState(mid);
        assertEq(base.balanceOf(address(cov)), s.baseSupply + s.protocolFeeGrowth);
    }
    function invariant_zz_log() public view {}
    bytes public lastErr;
    function afterInvariant() public {
        address[3] memory us = [alice, bob, eve];
        for (uint256 round; round < 80; round++) {
            bool any;
            for (uint256 i; i < 3; i++) {
                uint256 a = aTok.balanceOf(us[i]); uint256 z = zTok.balanceOf(us[i]);
                if (a == 0 && z == 0) continue;
                any = true;
                try this.doRedeem(us[i], a, z) {} catch (bytes memory err) {
                    lastErr = err;
                    if (z > 0) try this.doRedeem(us[i], 0, z > 5 ? z / 5 : z) {} catch (bytes memory e2) { lastErr = e2; }
                    if (a > 0) try this.doRedeem(us[i], a > 5 ? a / 5 : a, 0) {} catch (bytes memory e3) { lastErr = e3; }
                }
            }
            if (!any) break;
            vm.warp(block.timestamp + 6 hours); feed.set(feed.answer());
        }
        uint256 left = _baseSupply();
        if (left > 1e15) {
            emit log_named_bytes("last err", lastErr);
            emit log_named_uint("base left", left);
            emit log_named_uint("a left", aTok.totalSupply());
            emit log_named_uint("z left", zTok.totalSupply());
            emit log_named_int("price", feed.answer());
            LexState memory ls = lex.getLexState(mid);
            emit log_named_uint("lastSqrtPrice", ls.lastSqrtPriceX96);
            emit log_named_uint("notional", ls.lastDebtNotionalPrice);
        }
        assertLe(left, 1e15, "base stranded after all holders tried to exit");
    }
}
