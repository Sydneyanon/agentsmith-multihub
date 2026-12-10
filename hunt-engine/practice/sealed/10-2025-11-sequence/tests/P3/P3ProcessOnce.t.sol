// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "../D/DBase.sol";

/// Destination protocol that tries to re-run the intent payload while it is being executed (re-entry),
/// then pulls the injected amount like a normal vault.
contract ReenterVault {
    mapping(address => uint256) public deposits;
    address public wallet;
    bytes public replayCd;
    bool public reentryOk;
    bool public tried;

    function arm(address w, bytes calldata cd) external {
        wallet = w;
        replayCd = cd;
    }

    function deposit(address token, uint256 amount, address onBehalf) external {
        if (!tried) {
            tried = true;
            (reentryOk,) = wallet.call(replayCd);
        }
        ERC20(token).transferFrom(msg.sender, address(this), amount);
        deposits[onBehalf] += amount;
    }
}

/// P3 / N-b-13: one honest attempt at the cross-chain "process at most once" (B01) angle that reviewer B
/// dismissed in a notes line. Every flow runs through a real Sequence v3 wallet (Factory + Stage1Module),
/// the real TrailsRouterShim and the real TrailsRouter; only externals are stand-ins.
contract P3ProcessOnceTest is DBase {
    uint256 constant AMT = 1_000e6;

    function _destTo(address target) internal view returns (WCall[] memory c) {
        bytes memory cd = abi.encodeCall(MockVault.deposit, (address(usdc), uint256(PH), user));
        c = new WCall[](2);
        c[0] = WCall(
            address(router),
            0,
            abi.encodeCall(TrailsRouter.injectAndCall, (address(usdc), target, cd, 4 + 32, PH)),
            true,
            false,
            0
        );
        c[1] = WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdc), user)), true, true, 1);
    }

    /// Origin leg: shim -> pullAmountAndExecute -> [approve(bridge), bridge] ; fee sweep ; fallback refund.
    function _origin(address recipient) internal view returns (WCall[] memory c) {
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](2);
        m[0] = IMulticall3.Call3Value(
            address(usdc), false, 0, abi.encodeWithSignature("approve(address,uint256)", address(bridge), AMT)
        );
        m[1] = IMulticall3.Call3Value(
            address(bridge), false, 0, abi.encodeCall(MockBridge.bridge, (address(usdc), AMT, recipient))
        );
        bytes memory inner = abi.encodeCall(TrailsRouter.pullAmountAndExecute, (address(usdc), AMT, _mc(m)));
        c = new WCall[](4);
        c[0] = WCall(
            address(usdc), 0, abi.encodeWithSignature("approve(address,uint256)", address(router), AMT), false, false, 1
        );
        c[1] = WCall(address(shim), 0, _shimData(inner, 0), true, false, 0);
        c[2] = WCall(
            address(router),
            0,
            abi.encodeCall(TrailsRouter.validateOpHashAndSweep, (bytes32(0), address(usdc), feeCollector)),
            true,
            false,
            0
        );
        c[3] = WCall(
            address(router),
            0,
            abi.encodeCall(TrailsRouter.refundAndSweep, (address(usdc), user, AMT, feeCollector)),
            true,
            true,
            1
        );
    }

    /// (1) Origin leg: a second delivery of the same origin payload (relayer retry / replay) after the wallet
    /// is re-funded does not bridge again: BadNonce. The bridge message is emitted exactly once.
    function test_B01_originLeg_secondProcessingReverts() public {
        WCall[] memory c = _origin(user);
        address w = _deployIntent(c);
        usdc.mint(w, AMT + 5e6);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok, "first run");
        assertEq(bridge.bridged(user), AMT, "bridged once");
        assertEq(usdc.balanceOf(feeCollector), 5e6, "fee once");

        usdc.mint(w, AMT); // a second deposit lands on the same intent address
        (ok,) = _exec(attacker, w, c, 0);
        assertFalse(ok, "replay of the origin payload reverts");
        assertEq(bridge.bridged(user), AMT, "still bridged once");
        assertEq(usdc.balanceOf(feeCollector), 5e6, "fee still once");
    }

    /// (2) Destination leg: same payload twice -> second reverts; the deposit is credited once.
    function test_B01_destLeg_secondProcessingReverts() public {
        WCall[] memory c = _destTo(address(vault));
        address w = _deployIntent(c);
        usdc.mint(w, AMT);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(vault.deposits(user), AMT);

        usdc.mint(w, AMT);
        (ok,) = _exec(attacker, w, c, 0);
        assertFalse(ok, "BadNonce on replay");
        assertEq(vault.deposits(user), AMT, "credited exactly once");
    }

    /// (3) Re-entry: the destination protocol re-submits the same payload from inside injectAndCall.
    /// Calls.execute is nonReentrant and consumes the nonce before running calls -> the inner run fails.
    function test_B01_destLeg_reentrantReprocessingBlocked() public {
        ReenterVault rv = new ReenterVault();
        WCall[] memory c = _destTo(address(rv));
        address w = _deployIntent(c);
        rv.arm(w, abi.encodeWithSignature("execute(bytes,bytes)", _pack(c), _sig(c)));
        usdc.mint(w, AMT);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertTrue(rv.tried(), "re-entry attempted");
        assertFalse(rv.reentryOk(), "re-entrant processing rejected");
        assertEq(rv.deposits(user), AMT, "credited once");
        assertEq(usdc.balanceOf(w), 0);
    }

    /// (4) Cross-chain replay: the payload digest is chain-bound (packed calls never set noChainId), so the
    /// signature that authorises the destination payload on chain A is rejected by the same-address wallet on
    /// chain B, and the counterfactual intent address itself differs per chain.
    function test_B01_crossChain_payloadNotReplayableOnOtherChain() public {
        WCall[] memory c = _destTo(address(vault));
        address wA = _intentAddress(c);
        bytes32 imageA = _imageHash(_intentDigest(c));
        bytes memory cdA = abi.encodeWithSignature("execute(bytes,bytes)", _pack(c), _sig(c));

        vm.chainId(10); // "chain B": same factory/stage1/router addresses (deterministic deploys)
        assertTrue(_intentAddress(c) != wA, "intent address is chain-specific");

        // Someone deploys the chain-A config on chain B (same address) and funds it, then replays chain-A data.
        address wB = factory.deploy(address(stage1), imageA);
        assertEq(wB, wA);
        usdc.mint(wB, AMT);
        vm.prank(attacker);
        (bool ok,) = wB.call(cdA);
        assertFalse(ok, "chain-A authorisation does not process on chain B");
        assertEq(vault.deposits(user), 0);
        assertEq(usdc.balanceOf(wB), AMT);
    }

    /// (5) Sentinel scope: a success sentinel written by one intent wallet's shim never gates another
    /// wallet's fee sweep (it lives in the wallet's own storage/transient space). Two origin intents in the
    /// same transaction: A succeeds, B's bridge leg fails -> B takes no success-path fee, B's user refunded.
    function test_B01_sentinel_notSharedAcrossWallets() public {
        WCall[] memory ca = _origin(user);
        address wa = _deployIntent(ca);
        usdc.mint(wa, AMT + 5e6);

        address bob = makeAddr("bob");
        // B: different recipient -> different payload/wallet; it is underfunded so the bridge pull fails
        WCall[] memory cb = _origin(bob);
        cb[3] = WCall(
            address(router),
            0,
            abi.encodeCall(TrailsRouter.refundAndSweep, (address(usdc), bob, AMT, feeCollector)),
            true,
            true,
            1
        );
        address wb = _deployIntent(cb);
        usdc.mint(wb, AMT - 1);

        (bool ok,) = _exec(relayer, wa, ca, 0);
        assertTrue(ok);
        (ok,) = _exec(relayer, wb, cb, 0);
        assertTrue(ok);
        assertEq(bridge.bridged(user), AMT);
        assertEq(bridge.bridged(bob), 0, "B not bridged");
        assertEq(usdc.balanceOf(bob), AMT - 1, "B fully refunded on origin");
        assertEq(usdc.balanceOf(feeCollector), 5e6, "only A's fee");
    }
}
