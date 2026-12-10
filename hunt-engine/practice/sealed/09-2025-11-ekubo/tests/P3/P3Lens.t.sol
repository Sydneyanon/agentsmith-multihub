// SPDX-License-Identifier: UNLICENSED
pragma solidity >=0.8.30;

// Prover 3: lens items (G-S03..G-S06, G-D01, G-D02). Inherits reviewer G's setup (read-only import), so G's own
// tests are replayed here unchanged as well.

import {GLensTest, GToken, GRevertingToken, GLongReturnToken} from "../G/GLens.t.sol";
import {PoolKey} from "../../../src/types/poolKey.sol";
import {createConcentratedPoolConfig, createFullRangePoolConfig} from "../../../src/types/poolConfig.sol";
import {QuoteData} from "../../../src/lens/QuoteDataFetcher.sol";
import {PoolState as TwPoolState} from "../../../src/lens/TWAMMDataFetcher.sol";
import {TokenDataFetcher} from "../../../src/lens/TokenDataFetcher.sol";
import {console2} from "forge-std/console2.sol";

contract GasBurnToken {
    function balanceOf(address) external view returns (uint256) {
        uint256 x;
        while (gasleft() > 0) {
            x++;
        }
        return x;
    }

    function allowance(address, address) external view returns (uint256) {
        uint256 x;
        while (gasleft() > 0) {
            x++;
        }
        return x;
    }
}

contract P3LensTest is GLensTest {
    // G-S03: non-TWAMM pool and uninitialized pool both accepted; lastVirtualOrderExecutionTime fabricated
    function test_P3_G_S03_twammFetcherAcceptsNonTwammAndUninitialized() public {
        vm.warp(1_700_000_123);
        PoolKey memory k = _key(createConcentratedPoolConfig(uint64(1 << 60), 100, address(0)));
        core.initializePool(k, 7);
        TwPoolState memory st = tdf.getPoolState(k);
        uint256 fabricated = 1_700_000_123 - uint256(uint32(1_700_000_123)); // = 0 before 2106
        assertEq(st.lastVirtualOrderExecutionTime, fabricated, "fabricated time");
        assertEq(st.lastVirtualOrderExecutionTime, 0, "reported last execution at unix 0");
        assertEq(st.tick, 7);

        // uninitialized TWAMM-config pool: also no revert
        PoolKey memory u = _key(createFullRangePoolConfig(uint64(1 << 57), address(twamm)));
        TwPoolState memory su = tdf.getPoolState(u);
        assertEq(su.lastVirtualOrderExecutionTime, 0);
        assertEq(su.saleRateDeltas.length, 0);
    }

    // G-S04: getQuoteData gas grows linearly with initialized ticks in the window
    function test_P3_G_S04_quoteGasGrowsWithTicks() public {
        PoolKey memory k = _key(createConcentratedPoolConfig(uint64(1 << 60), 1, address(0)));
        core.initializePool(k, 0);
        vm.startPrank(alice);
        _mint(k, -1, 1, 1e18);
        vm.stopPrank();
        PoolKey[] memory keys = new PoolKey[](1);
        keys[0] = k;
        uint256 g0 = gasleft();
        QuoteData[] memory q = qdf.getQuoteData(keys, 1);
        uint256 gasFew = g0 - gasleft();
        assertEq(q[0].ticks.length, 2);

        // a griefer (any LP) initializes 100 more ticks with dust positions
        address griefer = address(0x6123);
        t0.mint(griefer, 1e30);
        t1.mint(griefer, 1e30);
        vm.startPrank(griefer);
        t0.approve(address(positions), type(uint256).max);
        t1.approve(address(positions), type(uint256).max);
        for (int32 i = 2; i < 52; i++) {
            positions.mintAndDeposit(k, -i, i, 1000, 1000, 0);
        }
        vm.stopPrank();
        g0 = gasleft();
        q = qdf.getQuoteData(keys, 1);
        uint256 gasMany = g0 - gasleft();
        assertEq(q[0].ticks.length, 102);
        console2.log("gas with 2 ticks  ", gasFew);
        console2.log("gas with 102 ticks", gasMany);
        assertGt(gasMany, gasFew * 10, "cost grows with number of initialized ticks");
    }

    // G-S05: reverting / EOA token treated as zero balance; allowance with 64-byte return data dropped
    function test_P3_G_S05_tokenFetcherSilentlyDrops() public {
        GRevertingToken rev = new GRevertingToken();
        GLongReturnToken lng = new GLongReturnToken();
        address[] memory tokens = new address[](3);
        tokens[0] = address(rev);
        tokens[1] = address(lng);
        tokens[2] = address(0xC0FFEE);
        address[] memory spenders = new address[](1);
        spenders[0] = address(0xDEAD);
        (TokenDataFetcher.Balance[] memory b, TokenDataFetcher.Allowance[] memory a) =
            tokdf.getNonzeroBalancesAndAllowances(alice, tokens, spenders);
        assertEq(b.length, 1, "reverting and EOA tokens reported as zero balance (omitted)");
        assertEq(b[0].token, address(lng));
        assertEq(b[0].amount, 7);
        assertEq(a.length, 0, "allowance of 5 returned with 64 bytes silently dropped");
    }

    // G-S06: one malicious token burns forwarded gas; with spenders the whole eth_call fails
    function test_P3_G_S06_gasBurningTokenBreaksWholeCall() public {
        GasBurnToken bad = new GasBurnToken();
        address[] memory tokens = new address[](2);
        tokens[0] = address(t0);
        tokens[1] = address(bad);
        address[] memory spenders = new address[](2);
        spenders[0] = address(positions);
        spenders[1] = address(0xDEAD);

        // control: without the bad token the call succeeds
        address[] memory good = new address[](1);
        good[0] = address(t0);
        (bool okGood,) = address(tokdf).call{gas: 30_000_000}(
            abi.encodeCall(TokenDataFetcher.getNonzeroBalancesAndAllowances, (alice, good, spenders))
        );
        assertTrue(okGood);

        (bool ok,) = address(tokdf).call{gas: 30_000_000}(
            abi.encodeCall(TokenDataFetcher.getNonzeroBalancesAndAllowances, (alice, tokens, spenders))
        );
        assertFalse(ok, "30M gas eth_call fails because of one token in the list");
    }
}
