// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./InvariantA.t.sol";
contract ReplayA is BaseInvA {
    HandlerA h;
    function setUp() public {
        _deploy(30, 8000, 1.2e18, 30 days, 18, 6, 3000e8);
        _mint(alice, 100e18); _tick(1 days);
        h = new HandlerA(this);
    }
    function _state(string memory tag) internal {
        emit log(tag);
        emit log_named_uint(" base", _baseSupply());
        emit log_named_uint(" aSup", aTok.totalSupply()); emit log_named_uint(" zSup", zTok.totalSupply());
        LexState memory ls = lex.getLexState(mid);
        emit log_named_uint(" sqrtP", ls.lastSqrtPriceX96); emit log_named_uint(" notional", ls.lastDebtNotionalPrice);
        emit log_named_uint(" alice a", aTok.balanceOf(alice)); emit log_named_uint(" alice z", zTok.balanceOf(alice));
        emit log_named_uint(" bob a", aTok.balanceOf(bob)); emit log_named_uint(" bob z", zTok.balanceOf(bob));
        emit log_named_uint(" eve a", aTok.balanceOf(eve)); emit log_named_uint(" eve z", zTok.balanceOf(eve));
    }
    function test_replay() public {
        h.mint(0, 620607749449991539396286239506405);
        h.price(90811732288);
        h.redeem(0, 335165375316107024, 0);
        h.warp(9843);
        h.mint(4997, 6277101735386680763835789423207666416102355444464034512896);
        h.warp(271194880567978956548303510450860524749544001107914663724384027);
        h.mint(595556208178716658483691114287601182000, 311494074398434084788047041787);
        h.warp(14828);
        h.price(9107);
        _state("after sequence");
        address[3] memory us = [alice, bob, eve];
        for (uint256 round; round < 40; round++) {
            for (uint256 i; i < 3; i++) {
                uint256 z = zTok.balanceOf(us[i]);
                if (z == 0) continue;
                try this.doRedeem(us[i], 0, z > 4 ? z / 4 : z) {} catch (bytes memory e) { if (round > 30) { emit log_named_bytes("z-redeem err", e); emit log_named_uint("  who idx", i); emit log_named_uint("  base", _baseSupply()); emit log_named_uint("  etwap", lex.getLexState(mid).lastETWAPBaseSupply); } }
            }
            vm.warp(block.timestamp + 6 hours); feed.set(feed.answer());
        }
        _state("after 40 rounds of z exits");
    }
}
