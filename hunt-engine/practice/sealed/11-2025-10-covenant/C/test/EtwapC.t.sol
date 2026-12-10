// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseC.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";

/// Reviewer C probes on the redeem cap over time (ETWAP state left behind by earlier users).
/// Real contracts: Covenant, LatentSwapLEX (+ libraries), SynthToken, CovenantCurator, ChainlinkOracle.
/// Mocked: Chainlink aggregator feed and two plain ERC20s.
contract EtwapC is BaseC {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8); }

    /// C-S01 probe: a large holder leaves via the full-redeem branch (no redeem cap). The ETWAP keeps the old,
    /// large market size; the next depositors cannot redeem ANY part of their position until the ETWAP decays.
    function test_CS01_staleEtwapAfterFullExitBlocksPartialRedeems() public {
        // eve is alone in the market with 1000 WETH for 6 hours
        (uint256 ea, uint256 ez) = _mint(eve, 1000e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        emit log_named_uint("ETWAP before eve exits", _etwap());
        // eve leaves in one call (full redeem branch, no cap)
        _redeem(eve, ea, ez);
        assertEq(_baseSupply(), 0);
        // two users join right after (next block)
        _tick(12);
        (uint256 aa, uint256 az) = _mint(alice, 10e18);
        (uint256 ba, uint256 bz) = _mint(bob, 10e18);
        ba; bz;
        emit log_named_uint("ETWAP after the new deposits", _etwap());
        // alice tries to take out 10% of her position: blocked by the cap
        (bool ok, bytes4 sel, ) = _tryRedeem(alice, aa / 10, az / 10);
        assertFalse(ok);
        assertEq(sel, LSErrors.E_LEX_RedeemCapExceeded.selector);
        // count how long alice must wait until a 10% redeem is accepted (market active: updates every 10 min)
        uint256 waited;
        while (!ok && waited < 2 days) {
            _tick(10 minutes); waited += 10 minutes; _update();
            (ok, , ) = _tryRedeem(alice, aa / 10, az / 10);
        }
        emit log_named_uint("seconds alice waited for a 10% redeem", waited);
        assertTrue(ok);
        assertGt(waited, 2 hours, "blocked for more than 2 hours");
    }

    /// control: same two deposits in a market with no history: a 10% redeem works at once
    function test_CS01_control_freshMarket() public {
        _tick(12);
        (uint256 aa, uint256 az) = _mint(alice, 10e18);
        _tick(12);
        (bool ok, , ) = _tryRedeem(alice, aa / 10, az / 10);
        assertTrue(ok);
    }

    /// C-S02 probe: a dust holder (another user acting first) keeps the last real holder out of the full-redeem
    /// branch; the redeem cap then forces the holder to leave in ~25% chunks over many hours. Delay only, no loss.
    function test_CS02_dustHolderForcesChunkedExit() public {
        (uint256 ba, uint256 bz) = _mint(bob, 100e18);
        for (uint256 i; i < 12; i++) { _tick(30 minutes); _update(); }
        // control: with no dust holder bob leaves in one call (full-redeem branch)
        uint256 snapC = vm.snapshot();
        _tick(12);
        uint256 outOne = _redeem(bob, ba, bz);
        vm.revertTo(snapC);
        // eve keeps a dust position (1e12 wei of WETH, ~0.003 USD)
        _mint(eve, 1e12);
        _tick(12);
        (bool ok, bytes4 sel, ) = _tryRedeem(bob, ba, bz);
        assertFalse(ok, "bob cannot leave in one call");
        assertEq(sel, LSErrors.E_LEX_RedeemCapExceeded.selector);
        // bob exits in chunks of 20% of his remaining position, one try every 30 minutes
        uint256 start = block.timestamp; uint256 steps;
        while (aTok.balanceOf(bob) > 0 && block.timestamp - start < 10 days) {
            _tick(30 minutes); _update();
            uint256 a = aTok.balanceOf(bob); uint256 z = zTok.balanceOf(bob);
            (ok, , ) = _tryRedeem(bob, a, z); // try everything first
            if (!ok) { (ok, , ) = _tryRedeem(bob, a / 5, z / 5); }
            if (ok) steps++;
        }
        emit log_named_uint("hours for bob to exit", (block.timestamp - start) / 1 hours);
        emit log_named_uint("successful redeem calls", steps);
        emit log_named_uint("bob base back (wei)", base.balanceOf(bob) - (1e40 - 100e18));
        assertEq(aTok.balanceOf(bob), 0, "bob eventually leaves");
        assertGt(block.timestamp - start, 6 hours);
        // harm in numbers (step 05b): chunked exit vs one-call exit without the dust holder
        uint256 back = base.balanceOf(bob) - (1e40 - 100e18);
        emit log_named_uint("bob one-call exit, no dust holder (wei)", outOne);
        emit log_named_uint("bob shortfall from forced chunking (wei)", outOne - back);
        uint256 eveA = aTok.balanceOf(eve); uint256 eveZ = zTok.balanceOf(eve);
        uint256 eveOut = _redeem(eve, eveA, eveZ);
        emit log_named_uint("eve dust redeem out (wei)", eveOut);
        assertEq(outOne, 100e18, "control: bob gets his 100 WETH back in one call");
        assertEq(outOne - back, 2810933564413619, "bob loses 0.00281 WETH (28 ppm of his 100 WETH) through the forced chunked exit");
        assertEq(eveOut - 1e12, 2810933564413619, "eve's 1e12 wei dust position takes exactly bob's shortfall");
    }
}
