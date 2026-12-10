// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

// R1 strengthening round. Imports reviewer D's base read-only; payload builders are verbatim copies of the
// ones used by the original tests (P1Router.t.sol::_dest, PChain.t.sol::_originUsdcPullAll / _originEth).
import "../D/DBase.sol";
import {Vm} from "forge-std/Vm.sol";

contract R1StrengthenTest is DBase {
    uint256 constant DEPOSIT = 1_000e6;

    // ---------------- verbatim builders ----------------
    function _dest() internal view returns (WCall[] memory c) {
        bytes memory cd = abi.encodeCall(MockVault.deposit, (address(usdc), uint256(PH), user));
        c = new WCall[](2);
        c[0] = WCall(
            address(router),
            0,
            abi.encodeCall(TrailsRouter.injectAndCall, (address(usdc), address(vault), cd, 4 + 32, PH)),
            true,
            false,
            0
        );
        c[1] = WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdc), user)), true, true, 1);
    }

    function _originUsdcPullAll(address recipient) internal view returns (WCall[] memory c) {
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](2);
        m[0] = IMulticall3.Call3Value(address(usdc), false, 0, abi.encodeCall(usdc.approve, (address(bridge), DEPOSIT)));
        m[1] = IMulticall3.Call3Value(
            address(bridge), false, 0, abi.encodeCall(MockBridge.bridge, (address(usdc), DEPOSIT, recipient))
        );
        bytes memory inner = abi.encodeCall(TrailsRouter.pullAndExecute, (address(usdc), _mc(m)));
        c = new WCall[](4);
        c[0] = WCall(address(usdc), 0, abi.encodeCall(usdc.approve, (address(router), DEPOSIT)), false, false, 1);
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
            abi.encodeCall(TrailsRouter.refundAndSweep, (address(usdc), recipient, DEPOSIT, feeCollector)),
            true,
            true,
            1
        );
    }

    function _originEth(uint256 dep, address feeTo) internal view returns (WCall[] memory c) {
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](1);
        m[0] = IMulticall3.Call3Value(address(bridge), false, dep, abi.encodeCall(MockBridge.bridge, (address(0), dep, user)));
        bytes memory inner = abi.encodeCall(TrailsRouter.pullAndExecute, (address(0), _mc(m)));
        c = new WCall[](3);
        c[0] = WCall(address(shim), 0, _shimData(inner, dep), true, false, 0);
        c[1] = WCall(
            address(router), 0, abi.encodeCall(TrailsRouter.validateOpHashAndSweep, (bytes32(0), address(0), feeTo)), true, false, 0
        );
        c[2] = WCall(
            address(router), 0, abi.encodeCall(TrailsRouter.refundAndSweep, (address(0), user, dep, feeTo)), true, true, 1
        );
    }

    // ---------------- helpers ----------------
    function _contains(bytes memory hay, bytes memory needle) internal pure returns (bool) {
        if (needle.length == 0 || needle.length > hay.length) return false;
        for (uint256 i = 0; i + needle.length <= hay.length; i++) {
            bool eq = true;
            for (uint256 j = 0; j < needle.length; j++) {
                if (hay[i + j] != needle[j]) {
                    eq = false;
                    break;
                }
            }
            if (eq) return true;
        }
        return false;
    }

    // ================================================================== D-S02 evidence
    /// Ask: show the destination payload + signature are public before the fill, and that the production
    /// intent configuration has no user-recovery leaf.
    /// What can be shown with the code in hand (test model = DBase's single any-address-subdigest leaf, the
    /// only intent configuration available; the production configuration is NOT in the code or docs):
    ///  (1) the signature carries no secret: it is the payload digest itself, so whoever has the payload can run it;
    ///  (2) the ORIGIN-chain execution (calldata + logs) reveals only the destination intent ADDRESS, never the
    ///      destination payload, its digest, the destination target or the injectAndCall data;
    ///  (3) the address is a hash commitment: a different destination payload gives a different address.
    function test_DS02_R1_originChainRevealsOnlyDestAddress_notPayload() public {
        WCall[] memory dc = _dest();
        bytes32 destDigest = _intentDigest(dc);
        address destW = _intentAddress(dc); // counterfactual destination intent address

        // (1) the "signature" is derived from the payload alone, no key involved
        assertEq(_sig(dc), abi.encodePacked(uint8(0x00), uint8(0x01), uint8(0x80), destDigest), "sig == f(payload)");

        // (2) origin leg bridging to destW, executed by the relayer through the real wallet
        WCall[] memory oc = _originUsdcPullAll(destW);
        address ow = _deployIntent(oc);
        usdc.mint(ow, DEPOSIT);
        bytes memory originCalldata = abi.encodeWithSignature("execute(bytes,bytes)", _pack(oc), _sig(oc));
        vm.recordLogs();
        vm.prank(relayer);
        (bool ok,) = ow.call(originCalldata);
        assertTrue(ok, "origin leg ran");
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(bridge.bridged(destW), DEPOSIT, "bridged to the destination intent address");

        bytes memory destPacked = _pack(dc);
        bytes memory injectData = dc[0].data;
        assertTrue(_contains(originCalldata, abi.encodePacked(destW)), "origin calldata contains the dest ADDRESS");
        assertFalse(_contains(originCalldata, abi.encodePacked(destDigest)), "dest digest/signature NOT on origin");
        assertFalse(_contains(originCalldata, destPacked), "dest packed payload NOT on origin");
        assertFalse(_contains(originCalldata, injectData), "injectAndCall data NOT on origin");
        assertFalse(_contains(originCalldata, abi.encodePacked(address(vault))), "dest target (vault) NOT on origin");
        for (uint256 i = 0; i < logs.length; i++) {
            bytes memory blob = logs[i].data;
            for (uint256 t = 0; t < logs[i].topics.length; t++) {
                blob = abi.encodePacked(blob, logs[i].topics[t]);
            }
            assertFalse(_contains(blob, abi.encodePacked(destDigest)), "dest digest NOT in origin logs");
            assertFalse(_contains(blob, injectData), "dest payload NOT in origin logs");
        }
        emit log_named_uint("origin calldata bytes", originCalldata.length);
        emit log_named_uint("origin logs", logs.length);

        // (3) the address commits to the exact payload: a variant (sweep to attacker) maps elsewhere
        WCall[] memory variant = _dest();
        variant[1].data = abi.encodeCall(TrailsRouter.sweep, (address(usdc), attacker));
        assertTrue(_intentAddress(variant) != destW, "address does not reveal the payload");
    }

    // ================================================================== D-S04 evidence
    /// Ask: assert a loss beyond the quoted fee, or show the forced failure cannot be avoided by resubmission.
    function test_DS04_R1_forcedRefund_resubmissionCannotUndo_feeEqualsQuote() public {
        uint256 dep = 1 ether;
        uint256 fee = 0.01 ether;
        WCall[] memory c = _originEth(dep, feeCollector);
        address w = _deployIntent(c);
        bridge.setBurn(5_000); // the burn at which the original test found its cap (1_730_000)
        vm.deal(w, dep + fee);

        // control: honest run with full gas bridges dep and charges exactly the quoted fee
        uint256 snap = vm.snapshotState();
        (bool okHonest,) = _exec(relayer, w, c, 0);
        assertTrue(okHonest);
        assertEq(bridge.bridged(user), dep, "control: bridged 1 ether");
        assertEq(feeCollector.balance, fee, "control: fee 0.01 ether");
        vm.revertToState(snap);

        // find the starving gas cap (same search as the original)
        uint256 found;
        for (uint256 g = 150_000; g <= 3_000_000; g += 20_000) {
            uint256 s = vm.snapshotState();
            (bool ok,) = _exec(attacker, w, c, g);
            bool forced = ok && bridge.bridged(user) == 0 && user.balance == dep;
            vm.revertToState(s);
            if (forced) {
                found = g;
                break;
            }
        }
        assertGt(found, 0, "starving gas cap exists");
        emit log_named_uint("starving gas cap", found);

        (bool okA,) = _exec(attacker, w, c, found);
        assertTrue(okA, "starved run succeeds");
        assertEq(bridge.bridged(user), 0, "nothing bridged");
        assertEq(user.balance, dep, "1 ether refunded on origin");
        assertEq(feeCollector.balance, fee, "0.01 ether fee taken");

        // resubmission by the honest relayer with unlimited gas cannot redo the bridge: nonce consumed
        (bool okR,) = _exec(relayer, w, c, 0);
        assertFalse(okR, "honest resubmission reverts (payload already consumed)");
        (okR,) = _exec(user, w, c, 0);
        assertFalse(okR, "user resubmission reverts too");
        assertEq(bridge.bridged(user), 0, "still nothing bridged after resubmission attempts");
        assertEq(w.balance, 0, "intent wallet emptied");

        // loss accounting against the quote
        uint256 userPaid = dep + fee;
        uint256 userBack = user.balance;
        uint256 lossBeyondQuote = (userPaid - userBack) - fee;
        assertEq(userPaid - userBack, fee, "user is out exactly the quoted fee");
        assertEq(lossBeyondQuote, 0, "no loss beyond the quoted fee within this intent");
        emit log_named_uint("user out of pocket (wei)", userPaid - userBack);
        emit log_named_uint("loss beyond quoted fee (wei)", lossBeyondQuote);
    }
}
