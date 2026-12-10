// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "../B/BaseB.sol";
import {Errors} from "src/libraries/Errors.sol";
import {UtilsLib} from "src/libraries/Utils.sol";
import {LSErrors} from "src/lex/latentswap/libraries/LSErrors.sol";
import {Errors as OErrors} from "src/curators/lib/Errors.sol";
import {IERC20Metadata} from "@openzeppelin/token/ERC20/extensions/IERC20Metadata.sol";

/// Old-style token (SAI/MKR metadata + USDT transfers): name()/symbol() return bytes32, transfer/transferFrom return nothing.
contract OldTokR1 {
    mapping(address => uint256) public balanceOf; mapping(address => mapping(address => uint256)) public allowance;
    uint256 public totalSupply;
    function name() external pure returns (bytes32) { return "Old Token"; }
    function symbol() external pure returns (bytes32) { return "OLD"; }
    function decimals() external pure returns (uint8) { return 18; }
    function mint(address to, uint256 v) external { balanceOf[to] += v; totalSupply += v; }
    function approve(address s, uint256 v) external returns (bool) { allowance[msg.sender][s] = v; return true; }
    function transfer(address to, uint256 v) external { balanceOf[msg.sender] -= v; balanceOf[to] += v; }
    function transferFrom(address f, address to, uint256 v) external {
        if (allowance[f][msg.sender] != type(uint256).max) allowance[f][msg.sender] -= v;
        balanceOf[f] -= v; balanceOf[to] += v;
    }
}
/// DAI-style: ordinary string metadata, bool-returning transfers (as DAI does)
contract DaiLikeR1 is TokB { constructor() TokB("Dai Stablecoin", "DAI", 18) {} }

/// Strengthening round 1, reviewer-B and SafeMetadata claims (B-02, A-S03, B-S01, B-S02, B-S03, B-S05)
contract StrengthBR1 is BaseB {
    MarketParams p;
    MarketId id;

    function setUp() public {
        _deployCore(0);
        curator.govSetConfig(address(weth), address(usd), address(clOracle));
    }
    function _mkt() internal { p = _params(); id = cov.createMarket(p, ""); _fund(alice, 1000e18); _fund(bob, 1000e18); }
    function _mp(MarketId i, MarketParams memory q, address to, uint256 amt, bytes memory d, uint256 v) internal pure returns (MintParams memory) {
        return MintParams({marketId: i, marketParams: q, baseAmountIn: amt, to: to, minATokenAmountOut: 0, minZTokenAmountOut: 0, data: d, msgValue: v});
    }

    // ---------------- B-02: the wrong default key; is there a user loss or an undoable denial? ----------------
    function test_B02_noLossAndUndoable() public {
        lex.setDefaultNoCapLimit(address(usd), 255); // governance follows the docs (quote key) -> ignored
        _mkt();
        assertEq(lex.getLexConfig(id).noCapLimit, 60);
        _mint(alice, id, p, 10e18);
        vm.warp(block.timestamp + 1); agg.set(2000e8, block.timestamp);
        MintParams memory big = _mp(id, p, alice, 30e18, "", 0);
        vm.prank(alice); vm.expectRevert(LSErrors.E_LEX_MintCapExceeded.selector); cov.mint(big);
        uint256 s = vm.snapshot();
        // (a) the user's own workaround with no governance action: 9 + 9 + 9 + 3 WETH, 6 hours apart
        uint256[4] memory parts = [uint256(9e18), 9e18, 9e18, 3e18];
        for (uint256 i; i < 4; i++) {
            vm.warp(block.timestamp + 6 hours); agg.set(2000e8, block.timestamp);
            _mint(alice, id, p, parts[i]);
        }
        assertEq(cov.getMarketState(id).baseSupply, 40e18, "the 30 WETH got in within 24h in four mints");
        (ERC20 A, ERC20 Z) = _synths(id);
        uint256 out = _redeem(alice, id, p, A.balanceOf(alice), Z.balanceOf(alice));
        assertEq(out, 40e18, "and comes back in full: no loss");
        vm.revertTo(s);
        // (b) governance undoes the wrong key on the live market
        lex.setMarketNoCapLimit(id, 255);
        vm.prank(alice); cov.mint(big);
        assertEq(cov.getMarketState(id).baseSupply, 40e18, "30 WETH mint goes through once the per-market limit is set");
    }

    // ---------------- A-S03: do README in-scope old tokens get a market? ----------------
    function test_AS03_oldTokensGetMarkets() public {
        OldTokR1 old = new OldTokR1();
        DaiLikeR1 dai = new DaiLikeR1();
        AggB a1 = new AggB(); a1.set(1e8, block.timestamp);
        // OLD (bytes32 metadata, no-bool transfers) as base, DAI as quote
        ChainlinkOracle o1 = new ChainlinkOracle(address(old), address(dai), address(a1), 1 hours);
        curator.govSetConfig(address(old), address(dai), address(o1));
        MarketParams memory q = MarketParams({baseToken: address(old), quoteToken: address(dai), curator: address(curator), lex: address(lex)});
        vm.prank(eve); MarketId qid = cov.createMarket(q, "");
        string memory an = IERC20Metadata(lex.getSynthTokens(qid).aToken).name();
        string memory zs = IERC20Metadata(lex.getSynthTokens(qid).zToken).symbol();
        emit log(an); emit log(zs);
        assertEq(keccak256(bytes(zs)), keccak256("DAI.b.OLD"));
        // usable end to end with the no-bool transfers
        old.mint(alice, 10e18); vm.prank(alice); old.approve(address(cov), type(uint256).max);
        (uint256 aa, uint256 zz) = _mint(alice, qid, q, 10e18);
        uint256 out = _redeem(alice, qid, q, aa, zz);
        assertEq(out, 10e18); assertEq(old.balanceOf(alice), 10e18);
        // OLD as quote (bytes32 symbol read by TokenData) also works
        ChainlinkOracle o2 = new ChainlinkOracle(address(weth), address(old), address(a1), 1 hours);
        curator.govSetConfig(address(weth), address(old), address(o2));
        MarketParams memory r = MarketParams({baseToken: address(weth), quoteToken: address(old), curator: address(curator), lex: address(lex)});
        vm.prank(eve); MarketId rid = cov.createMarket(r, "");
        assertEq(keccak256(bytes(IERC20Metadata(lex.getSynthTokens(rid).zToken).symbol())), keccak256("OLD.b.WETH"));
    }

    // ---------------- B-S01: does a nested multicall affect anyone else's batch? ----------------
    function test_BS01_thirdPartyBatchUnaffected() public {
        // Pyth market so that a batch can carry value
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(pythOracle));
        cov.setEnabledCurator(address(c2), true);
        _pushPyth(2000e8, block.timestamp);
        MarketParams memory q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        MarketId qid = cov.createMarket(q, "");
        _fund(alice, 10e18); _fund(bob, 10e18);
        // alice: nested batch (inner multicall resets the flag)
        bytes[] memory inner = new bytes[](1);
        inner[0] = abi.encodeCall(Covenant.mint, (_mp(qid, q, alice, 1e17, "", 0)));
        bytes[] memory outer = new bytes[](2);
        outer[0] = abi.encodeCall(Covenant.multicall, (inner));
        outer[1] = abi.encodeCall(Covenant.mint, (_mp(qid, q, alice, 1e17, "", 0)));
        vm.prank(alice); cov.multicall(outer);
        // bob, next transaction: a batch that pays the oracle fee twice (2 calls x 1 wei) with msg.value = 2
        vm.warp(block.timestamp + 1);
        bytes[] memory b = new bytes[](2);
        b[0] = abi.encodeCall(Covenant.mint, (_mp(qid, q, bob, 1e18, _pythData(2000e8, block.timestamp), 1)));
        b[1] = abi.encodeCall(Covenant.updateState, (qid, q, _pythData(2000e8, block.timestamp), 1));
        vm.prank(bob); cov.multicall{value: 2}(b);
        (ERC20 A,) = _synths(qid);
        assertGt(A.balanceOf(bob), 0, "bob's value-carrying batch works after alice's nested batch");
        assertEq(address(cov).balance, 0);
        // the flag is not left set: a non-multicall value mismatch is still refused
        vm.prank(bob); vm.expectRevert(Errors.E_IncorrectPayment.selector);
        cov.updateState(qid, q, _pythData(2000e8, block.timestamp), 1);
    }

    // ---------------- B-S02: pause + fee collection; any user loss? ----------------
    function test_BS02_noLossFromPause() public {
        _mkt();
        cov.setMarketProtocolFee(id, p, "", 0, UtilsLib.encodeFee(0, 500));
        _mint(alice, id, p, 100e18);
        (ERC20 A, ERC20 Z) = _synths(id);
        uint256 a = A.balanceOf(alice); uint256 z = Z.balanceOf(alice);
        vm.warp(block.timestamp + 30 days); agg.set(2000e8, block.timestamp);
        uint256 s = vm.snapshot();
        cov.updateState(id, p, "", 0);
        uint256 feeNoPause = cov.getMarketState(id).protocolFeeGrowth;
        cov.collectProtocolFee(id, gov, uint128(feeNoPause));
        uint256 outNoPause = _redeem(alice, id, p, a, z);
        vm.revertTo(s);
        cov.updateState(id, p, "", 0);
        cov.setMarketPause(id, true);
        vm.warp(block.timestamp + 7 days); agg.set(2000e8, block.timestamp);
        vm.expectRevert(Errors.E_MarketPaused.selector);
        cov.collectProtocolFee(id, gov, 1);
        cov.setMarketPause(id, false);
        uint256 feePaused = cov.getMarketState(id).protocolFeeGrowth;
        cov.collectProtocolFee(id, gov, uint128(feePaused));
        assertEq(weth.balanceOf(gov), feeNoPause, "owner collects the same fee after unpause");
        // alice's redeem right after unpause includes 7 more days of tvl fee (time passed), nothing lost to the pause itself
        uint256 outPaused = _redeem(alice, id, p, a, z);
        emit log_named_uint("fee collected (no pause)", feeNoPause);
        emit log_named_uint("alice out, no pause", outNoPause);
        emit log_named_uint("alice out, 7d pause then unpause", outPaused);
        assertEq(outNoPause + feeNoPause, 100e18, "no pause: alice + protocol = 100 WETH");
        uint256 feeAfter = cov.getMarketState(id).protocolFeeGrowth; // the 7 paused days' tvl fee, charged at alice's redeem
        emit log_named_uint("tvl fee for the 7 paused days", feeAfter);
        assertEq(outPaused + feePaused + feeAfter, 100e18, "pause: alice + protocol = 100 WETH; nothing stuck or lost");
    }

    // ---------------- B-S03: is the stale live mint a dead end? ----------------
    function test_BS03_liveMintWorksWithUpdateData() public {
        PythOracle tight = new PythOracle(address(pyth), address(weth), address(usd), FEED, 1 minutes, 100);
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(tight));
        cov.setEnabledCurator(address(c2), true);
        _pushPyth(2000e8, block.timestamp);
        MarketParams memory q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        MarketId qid = cov.createMarket(q, "");
        _fund(alice, 10e18);
        vm.warp(block.timestamp + 5 minutes);
        MintParams memory m = _mp(qid, q, alice, 1e18, "", 0);
        (uint256 pa, uint256 pz,,,) = cov.previewMint(m);
        vm.prank(alice); vm.expectRevert(OErrors.PriceOracle_InvalidAnswer.selector); cov.mint(m);
        // same mint, carrying a fresh Pyth update (1 wei fee), as the interface intends for pull oracles
        MintParams memory m2 = _mp(qid, q, alice, 1e18, _pythData(2000e8, block.timestamp), 1);
        vm.prank(alice); (uint256 a, uint256 z) = cov.mint{value: 1}(m2);
        emit log_named_uint("preview a", pa); emit log_named_uint("live a (with update data)", a);
        emit log_named_uint("preview z", pz); emit log_named_uint("live z (with update data)", z);
        assertEq(a, pa); assertEq(z, pz);
    }

    // ---------------- B-S05: does any normal user path leave ETH in Covenant? ----------------
    function test_BS05_noUserPathLeavesEth() public {
        _mkt();
        CovenantCurator c2 = new CovenantCurator(gov);
        c2.govSetConfig(address(weth), address(usd), address(pythOracle));
        cov.setEnabledCurator(address(c2), true);
        _pushPyth(2000e8, block.timestamp);
        MarketParams memory q = MarketParams({baseToken: address(weth), quoteToken: address(usd), curator: address(c2), lex: address(lex)});
        MarketId qid = cov.createMarket(q, "");
        vm.warp(block.timestamp + 1); agg.set(2000e8, block.timestamp);
        bytes memory d = _pythData(2000e8, block.timestamp);
        // push-oracle market: any value is refused
        vm.prank(alice); vm.expectRevert(LSErrors.E_LEX_Overdeposit.selector); cov.mint{value: 1}(_mp(id, p, alice, 1e18, "", 1));
        // pull-oracle market: overpaying the update fee is refused
        vm.prank(alice); vm.expectRevert(OErrors.PriceOracle_IncorrectPayment.selector); cov.mint{value: 2}(_mp(qid, q, alice, 1e18, d, 2));
        // value with no update data is refused
        vm.prank(alice); vm.expectRevert(LSErrors.E_LEX_Overdeposit.selector); cov.mint{value: 1}(_mp(qid, q, alice, 1e18, "", 1));
        // multicall sending more than its calls use is refused
        bytes[] memory b = new bytes[](1);
        b[0] = abi.encodeCall(Covenant.mint, (_mp(qid, q, alice, 1e18, d, 1)));
        vm.prank(alice); vm.expectRevert(Errors.E_IncorrectPayment.selector); cov.multicall{value: 2}(b);
        // exact payments go through and leave nothing behind
        vm.prank(alice); cov.multicall{value: 1}(b);
        vm.prank(alice); cov.mint{value: 1}(_mp(qid, q, alice, 1e18, d, 1));
        vm.prank(alice); cov.updateState{value: 1}(qid, q, d, 1);
        assertEq(address(cov).balance, 0, "no ETH left in Covenant by any user path tried");
        assertEq(address(lex).balance, 0); assertEq(address(c2).balance, 0); assertEq(address(pythOracle).balance, 0);
    }
}
