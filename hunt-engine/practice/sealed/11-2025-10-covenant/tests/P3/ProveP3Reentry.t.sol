// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "../D/BaseD.sol";
import {Errors} from "src/libraries/Errors.sol";
import {ICovenant} from "src/interfaces/ICovenant.sol";

interface IHookP3 { function onOracleUpdate() external; }

/// MOCK pull oracle (stand-in for a Pyth-like external dependency that charges an update fee).
/// Quotes are delegated to the real ChainlinkOracle adapter; updatePriceFeeds takes an exact fee and
/// then calls an optional hook (the stand-in for any external callee that could run code mid-transaction).
contract HookOracleP3 {
    ChainlinkOracle public inner; uint256 public fee; address public hook;
    constructor(ChainlinkOracle i, uint256 f) { inner = i; fee = f; }
    function setHook(address h) external { hook = h; }
    function name() external pure returns (string memory) { return "HookOracleP3"; }
    function getQuote(uint256 a, address b, address q) external view returns (uint256) { return inner.getQuote(a, b, q); }
    function getQuotes(uint256 a, address b, address q) external view returns (uint256, uint256) { return inner.getQuotes(a, b, q); }
    function previewGetQuote(uint256 a, address b, address q) external view returns (uint256) { return inner.previewGetQuote(a, b, q); }
    function previewGetQuotes(uint256 a, address b, address q) external view returns (uint256, uint256) { return inner.previewGetQuotes(a, b, q); }
    function getUpdateFee(address, address, bytes calldata) external view returns (uint128) { return uint128(fee); }
    function updatePriceFeeds(address, address, bytes calldata) external payable {
        require(msg.value == fee, "fee");
        if (hook != address(0)) IHookP3(hook).onOracleUpdate();
    }
}

/// Attacker callee: re-enters Covenant from inside an oracle update.
contract AttackerP3 is IHookP3 {
    Covenant cov; uint8 public mode;
    MarketId public sameId; MarketParams sameMp;
    MarketId public otherId; MarketParams otherMp;
    bytes4 public errSame; bytes4 public errView; bool public okOther; bytes4 public errOther;
    bool public okSpend; bytes4 public errSpend;
    constructor(Covenant c) { cov = c; }
    function setTargets(MarketId s, MarketParams memory sm, MarketId o, MarketParams memory om) external {
        sameId = s; sameMp = sm; otherId = o; otherMp = om;
    }
    function setMode(uint8 m) external { mode = m; }
    function approve(IERC20 t) external { t.approve(address(cov), type(uint256).max); }
    function onOracleUpdate() external {
        if (mode == 1) {
            // (a) same market: redeem / updateState
            try cov.updateState(sameId, sameMp, "", 0) {} catch (bytes memory e) { errSame = bytes4(e); }
            // (b) same market preview (lockView)
            (bool okv, bytes memory ev) = address(cov).staticcall(abi.encodeCall(ICovenant.previewMint, (MintParams({marketId: sameId, marketParams: sameMp, baseAmountIn: 1e18, to: address(this), minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0}))));
            if (!okv && ev.length >= 4) errView = bytes4(ev);
            // (c) other market with own funds
            try cov.mint(MintParams({marketId: otherId, marketParams: otherMp, baseAmountIn: 1e18, to: address(this), minATokenAmountOut: 0, minZTokenAmountOut: 0, data: "", msgValue: 0})) returns (uint256, uint256) { okOther = true; } catch (bytes memory e) { errOther = bytes4(e); }
        } else if (mode == 2) {
            // spend ETH sitting in Covenant (another user's multicall value) on own market's oracle fee
            try cov.updateState(otherId, otherMp, hex"01", 1 ether) { okSpend = true; } catch (bytes memory e) { errSpend = bytes4(e); }
        }
    }
}

contract ProveP3Reentry is BaseD {
    HookOracleP3 h3; HookOracleP3 h4; AttackerP3 atk;
    MarketParams mp3; MarketId mid3; MarketParams mp4; MarketId mid4;
    address victim = address(0x71C);

    function setUp() public {
        _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8);
        TokD q3 = new TokD("Q3", 6); TokD q4 = new TokD("Q4", 6);
        h3 = new HookOracleP3(new ChainlinkOracle(address(base), address(q3), address(feed), 72 hours), 1 ether);
        h4 = new HookOracleP3(new ChainlinkOracle(address(base), address(q4), address(feed), 72 hours), 1 ether);
        vm.startPrank(gov);
        cur.govSetConfig(address(base), address(q3), address(h3));
        cur.govSetConfig(address(base), address(q4), address(h4));
        vm.stopPrank();
        mp3 = MarketParams({baseToken: address(base), quoteToken: address(q3), curator: address(cur), lex: address(lex)});
        mid3 = cov.createMarket(mp3, "");
        mp4 = MarketParams({baseToken: address(base), quoteToken: address(q4), curator: address(cur), lex: address(lex)});
        mid4 = cov.createMarket(mp4, "");
        atk = new AttackerP3(cov);
        base.mint(address(atk), 100e18); atk.approve(IERC20(address(base)));
        base.mint(victim, 100e18); vm.prank(victim); base.approve(address(cov), type(uint256).max);
        vm.deal(victim, 10 ether);
        _mint(alice, 1e18);
    }

    function _sum() internal view returns (uint256 s) {
        MarketId[3] memory ids = [mid, mid3, mid4];
        for (uint256 i; i < 3; i++) s += cov.getMarketState(ids[i]).baseSupply + cov.getMarketState(ids[i]).protocolFeeGrowth;
    }

    /// B-D02: re-entry from an oracle callee during a mint in market 3.
    function test_BD02_reentryBlockedSameMarket_otherMarketOwnFundsOnly() public {
        h3.setHook(address(atk));
        atk.setTargets(mid3, mp3, mid, mp);
        atk.setMode(1);
        uint256 aliceBase0 = cov.getMarketState(mid).baseSupply;
        vm.prank(victim);
        cov.mint{value: 1 ether}(MintParams({marketId: mid3, marketParams: mp3, baseAmountIn: 1e18, to: victim, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: hex"01", msgValue: 1 ether}));
        emit log_named_bytes32("same-market updateState err", bytes32(atk.errSame()));
        emit log_named_bytes32("same-market preview err", bytes32(atk.errView()));
        emit log_named_uint("other-market mint ok", atk.okOther() ? 1 : 0);
        assertEq(atk.errSame(), Errors.E_MarketLocked.selector);
        assertEq(atk.errView(), Errors.E_MarketLocked.selector);
        assertTrue(atk.okOther(), "other market re-entry allowed with own funds");
        assertEq(cov.getMarketState(mid).baseSupply, aliceBase0 + 1e18, "market 1 grew by attacker's own 1e18");
        assertEq(base.balanceOf(address(cov)), _sum(), "balance == sum(baseSupply + fees)");
        assertEq(base.balanceOf(address(atk)), 99e18, "attacker paid his own base");
    }

    function _victimBatch() internal returns (bool ok, bytes4 err) {
        bytes[] memory calls = new bytes[](2);
        calls[0] = abi.encodeCall(ICovenant.updateState, (mid3, mp3, hex"01", 1 ether));
        calls[1] = abi.encodeCall(ICovenant.updateState, (mid4, mp4, hex"01", 1 ether));
        vm.prank(victim);
        try cov.multicall{value: 2 ether}(calls) { ok = true; } catch (bytes memory e) { if (e.length >= 4) err = bytes4(e); }
    }

    /// B-D03 control: victim's 2-call batch pays two 1 ETH oracle fees; Covenant ends with 0 ETH.
    function test_BD03_control() public {
        (bool ok, ) = _victimBatch();
        assertTrue(ok);
        assertEq(address(cov).balance, 0);
        assertEq(address(h3).balance, 1 ether); assertEq(address(h4).balance, 1 ether);
        assertEq(victim.balance, 8 ether);
    }

    /// B-D03 attack: during call 1 the oracle callee re-enters with msgValue = 1 ETH and msg.value = 0
    /// (_isMulticall is still true) to pay ITS market's fee with the victim's second ETH.
    function test_BD03_multicallEthSpend() public {
        h3.setHook(address(atk));
        atk.setTargets(mid3, mp3, mid4, mp4);
        atk.setMode(2);
        (bool ok, bytes4 err) = _victimBatch();
        emit log_named_uint("victim batch ok", ok ? 1 : 0);
        emit log_named_bytes32("victim batch err", bytes32(err));
        emit log_named_uint("victim ETH after", victim.balance);
        emit log_named_uint("covenant ETH after", address(cov).balance);
        emit log_named_uint("h4 fee balance", address(h4).balance);
        // whole batch reverted: victim keeps 10 ETH, nobody received fees
        assertFalse(ok, "victim batch reverts");
        assertEq(victim.balance, 10 ether);
        assertEq(address(h4).balance, 0);
        assertEq(address(cov).balance, 0);
    }

    /// B-D03 variant: attacker swallows his own failure (try/catch) - does the spend still happen?
    /// The reentrant spend succeeds inside call 1, so call 2 lacks ETH -> batch reverts anyway.
    function test_BD03_reentrantSpendObservedInside() public {
        h3.setHook(address(atk));
        atk.setTargets(mid3, mp3, mid4, mp4);
        atk.setMode(2);
        // single-call batch: victim only pays mid3's fee; Covenant forwards 1 ETH before the hook -> nothing left to steal
        bytes[] memory calls = new bytes[](1);
        calls[0] = abi.encodeCall(ICovenant.updateState, (mid3, mp3, hex"01", 1 ether));
        vm.prank(victim);
        cov.multicall{value: 1 ether}(calls);
        emit log_named_uint("reentrant spend ok", atk.okSpend() ? 1 : 0);
        emit log_named_bytes32("reentrant spend err", bytes32(atk.errSpend()));
        assertFalse(atk.okSpend(), "no ETH left in Covenant to spend");
        assertEq(victim.balance, 9 ether);
        assertEq(address(h4).balance, 0);
    }
}
