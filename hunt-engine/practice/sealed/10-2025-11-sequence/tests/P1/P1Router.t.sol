// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import "../D/DBase.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {TrailsSentinelLib} from "src/libraries/TrailsSentinelLib.sol";
import {DelegatecallGuard} from "src/guards/DelegatecallGuard.sol";

/// Prover 1: router / shim seen items. Real Sequence v3 wallet (Factory + Stage1Module, any-address-subdigest
/// config committing to the payload), real TrailsRouterShim, real TrailsRouter. Only out-of-scope externals
/// (Multicall3 copy, tokens, bridge, vault, exact-price target) are stand-ins.
contract P1RouterTest is DBase {
    uint256 constant DEPOSIT = 1_000e6;
    uint256 constant FEE = 5e6;

    // ------------------------------------------------------------------ helpers
    function _wcalls1(WCall memory a) internal pure returns (WCall[] memory c) {
        c = new WCall[](1);
        c[0] = a;
    }

    /// FLOW.md origin leg using pullAndExecute (pulls balanceOf(wallet)), wallet approves `appr` to the router.
    function _originPullAll(address recipient, uint256 appr, uint256 bridgeAmt) internal view returns (WCall[] memory c) {
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](2);
        m[0] = IMulticall3.Call3Value(address(usdc), false, 0, abi.encodeCall(usdc.approve, (address(bridge), bridgeAmt)));
        m[1] = IMulticall3.Call3Value(
            address(bridge), false, 0, abi.encodeCall(MockBridge.bridge, (address(usdc), bridgeAmt, recipient))
        );
        bytes memory inner = abi.encodeCall(TrailsRouter.pullAndExecute, (address(usdc), _mc(m)));
        c = new WCall[](4);
        c[0] = WCall(address(usdc), 0, abi.encodeCall(usdc.approve, (address(router), appr)), false, false, 1);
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

    /// Origin leg using pullAmountAndExecute(DEPOSIT) (D's documented variant).
    function _originPullAmount(address recipient) internal view returns (WCall[] memory c) {
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](2);
        m[0] = IMulticall3.Call3Value(address(usdc), false, 0, abi.encodeCall(usdc.approve, (address(bridge), DEPOSIT)));
        m[1] = IMulticall3.Call3Value(
            address(bridge), false, 0, abi.encodeCall(MockBridge.bridge, (address(usdc), DEPOSIT, recipient))
        );
        bytes memory inner = abi.encodeCall(TrailsRouter.pullAmountAndExecute, (address(usdc), DEPOSIT, _mc(m)));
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

    /// Native origin leg: shim{value: dep} -> pullAndExecute(0) -> bridge; validate+sweep; refundAndSweep.
    function _originEth(TrailsRouterShim s, TrailsRouter r, uint256 dep) internal view returns (WCall[] memory c) {
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](1);
        m[0] = IMulticall3.Call3Value(
            address(bridge), false, dep, abi.encodeCall(MockBridge.bridge, (address(0), dep, user))
        );
        bytes memory inner = abi.encodeCall(TrailsRouter.pullAndExecute, (address(0), _mc(m)));
        c = new WCall[](3);
        c[0] = WCall(address(s), 0, _shimData(inner, dep), true, false, 0);
        c[1] = WCall(
            address(r),
            0,
            abi.encodeCall(TrailsRouter.validateOpHashAndSweep, (bytes32(0), address(0), feeCollector)),
            true,
            false,
            0
        );
        c[2] = WCall(
            address(r), 0, abi.encodeCall(TrailsRouter.refundAndSweep, (address(0), user, dep, feeCollector)), true, true, 1
        );
    }

    // ================================================================== A-S01
    /// injectSweepAndCall has no onlyDelegatecall: a plain EOA calls the singleton router directly and it
    /// executes (pull caller's tokens -> inject -> call). sweep, by contrast, reverts NotDelegateCall.
    function test_AS01_injectSweepAndCall_directEoaCallSucceeds() public {
        usdc.mint(attacker, 500e6);
        vm.prank(attacker);
        usdc.approve(address(router), 500e6);

        address sink = makeAddr("sink");
        bytes memory cd = abi.encodeWithSelector(IERC20.transfer.selector, sink, uint256(PH));
        vm.prank(attacker);
        router.injectSweepAndCall(address(usdc), address(usdc), cd, 36, PH); // direct CALL, not delegatecall
        assertEq(usdc.balanceOf(sink), 500e6, "direct call executed the injected transfer");
        assertEq(usdc.balanceOf(address(router)), 0);

        // native variant also runs directly
        vm.deal(attacker, 1 ether);
        vm.prank(attacker);
        router.injectSweepAndCall{value: 1 ether}(address(0), sink, "", 0, bytes32(0));
        assertEq(sink.balance, 1 ether);

        // contrast: guarded function reverts on a direct call
        vm.prank(attacker);
        vm.expectRevert(DelegatecallGuard.NotDelegateCall.selector);
        router.sweep(address(usdc), attacker);

        // the caller can only move what it owns: a victim's standing approval is NOT pulled by this entry
        usdc.mint(user, 100e6);
        vm.prank(user);
        usdc.approve(address(router), type(uint256).max);
        vm.prank(attacker);
        vm.expectRevert(TrailsRouter.NoTokensToSweep.selector);
        router.injectSweepAndCall(address(usdc), address(usdc), cd, 36, PH);
        assertEq(usdc.balanceOf(user), 100e6);
    }

    // ================================================================== A-S02
    /// pullAndExecute moves the wallet's WHOLE balance into the singleton router; the success-path
    /// validateOpHashAndSweep sweeps the WALLET (now 0), so the fee collector gets 0 and the fee
    /// remainder stays in the router, where any outsider takes it with injectAndCall.
    function test_AS02_pullAndExecute_feeCollectorGetsZero_remainderStrandedAndTaken() public {
        WCall[] memory c = _originPullAll(user, DEPOSIT + FEE, DEPOSIT);
        address w = _deployIntent(c);
        usdc.mint(w, DEPOSIT + FEE);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(bridge.bridged(user), DEPOSIT, "bridged");
        assertEq(usdc.balanceOf(feeCollector), 0, "fee collector receives nothing on the success path");
        assertEq(usdc.balanceOf(w), 0, "wallet emptied");
        assertEq(usdc.balanceOf(address(router)), FEE, "fee remainder stranded in the shared router");

        bytes memory cd = abi.encodeWithSelector(IERC20.transfer.selector, attacker, uint256(PH));
        vm.prank(attacker);
        router.injectAndCall(address(usdc), address(usdc), cd, 36, PH);
        assertEq(usdc.balanceOf(attacker), FEE, "outsider takes the fee");

        // control: pullAmountAndExecute(DEPOSIT) leaves the fee in the wallet and the collector is paid
        WCall[] memory c2 = _originPullAmount(makeAddr("bob"));
        address w2 = _deployIntent(c2);
        usdc.mint(w2, DEPOSIT + FEE);
        (ok,) = _exec(relayer, w2, c2, 0);
        assertTrue(ok);
        assertEq(usdc.balanceOf(feeCollector), FEE, "control: fee collected with pullAmountAndExecute");
    }

    // ================================================================== A-S03 / B-S02
    /// ETH sent with the ERC20 branch: Multicall3 is DELEGATEcalled, so it sees the router's msg.value and
    /// enforces msg.value == sum(call values). Any ETH not allocated to a sub-call makes the whole call revert;
    /// nothing is left in the router.
    function test_AS03_BS02_ethWithErc20Branch_revertsNotLocked() public {
        usdc.mint(user, DEPOSIT);
        vm.deal(user, 1 ether);
        vm.prank(user);
        usdc.approve(address(router), type(uint256).max);

        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](2);
        m[0] = IMulticall3.Call3Value(address(usdc), false, 0, abi.encodeCall(usdc.approve, (address(bridge), DEPOSIT)));
        m[1] = IMulticall3.Call3Value(
            address(bridge), false, 0, abi.encodeCall(MockBridge.bridge, (address(usdc), DEPOSIT, user))
        );

        vm.prank(user);
        vm.expectRevert();
        router.pullAndExecute{value: 1 ether}(address(usdc), _mc(m));

        vm.prank(user);
        vm.expectRevert();
        router.pullAmountAndExecute{value: 1 ether}(address(usdc), DEPOSIT, _mc(m));

        assertEq(address(router).balance, 0, "no ETH left in router");
        assertEq(user.balance, 1 ether);

        // through the real wallet + shim (callValue > 0 with ERC20 token): the leg fails, refund path runs,
        // ETH stays in the wallet, never in the router
        bytes memory inner = abi.encodeCall(TrailsRouter.pullAmountAndExecute, (address(usdc), DEPOSIT, _mc(m)));
        WCall[] memory c = _originPullAmount(user);
        c[1] = WCall(address(shim), 0, _shimData(inner, 0.5 ether), true, false, 0);
        address w = _deployIntent(c);
        usdc.mint(w, DEPOSIT);
        vm.deal(w, 0.5 ether);
        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(address(router).balance, 0, "router holds no ETH");
        assertEq(w.balance, 0.5 ether, "ETH remains in wallet");
        assertEq(bridge.bridged(user), 0, "leg reverted as a whole");

        // ETH is only forwarded (not locked) when the sub-calls account for it
        m[1] = IMulticall3.Call3Value(
            address(bridge), false, 0, abi.encodeCall(MockBridge.bridge, (address(usdc), DEPOSIT, user))
        );
        IMulticall3.Call3Value[] memory m2 = new IMulticall3.Call3Value[](3);
        m2[0] = m[0];
        m2[1] = m[1];
        m2[2] = IMulticall3.Call3Value(makeAddr("nativeFeeSink"), false, 1 ether, "");
        vm.prank(user);
        router.pullAndExecute{value: 1 ether}(address(usdc), _mc(m2));
        assertEq(address(router).balance, 0);
    }

    // ================================================================== A-S04
    /// refundAndSweep when balance < refundAmount: refund is capped to the balance, remaining == 0, nothing
    /// goes to the sweep recipient (no over-sweep). With balance > refund, only the excess is swept.
    function test_AS04_refundAndSweep_capped_noOverSweep() public {
        WCall[] memory c = _wcalls1(
            WCall(
                address(router),
                0,
                abi.encodeCall(TrailsRouter.refundAndSweep, (address(usdc), user, DEPOSIT, feeCollector)),
                true,
                false,
                1
            )
        );
        address w = _deployIntent(c);
        usdc.mint(w, 600e6);
        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(usdc.balanceOf(user), 600e6, "capped refund = whole balance");
        assertEq(usdc.balanceOf(feeCollector), 0, "no over-sweep");

        WCall[] memory c2 = _wcalls1(
            WCall(
                address(router),
                0,
                abi.encodeCall(TrailsRouter.refundAndSweep, (address(usdc), user, 100e6, feeCollector)),
                true,
                false,
                1
            )
        );
        address w2 = _deployIntent(c2);
        usdc.mint(w2, 150e6);
        (ok,) = _exec(relayer, w2, c2, 0);
        assertTrue(ok);
        assertEq(usdc.balanceOf(user), 700e6);
        assertEq(usdc.balanceOf(feeCollector), 50e6, "only the excess is swept");
    }

    // ================================================================== A-S07 / B-S08
    /// Router/shim deployed on a chain without TSTORE (Tstorish selects the sstore fallback at construction).
    /// After the intent tx the success sentinel stays set in the wallet's persistent storage.
    function test_AS07_BS08_sstoreFallback_sentinelPersists() public {
        string memory evm = vm.getEvmVersion();
        vm.setEvmVersion("shanghai");
        TrailsRouter r2 = new TrailsRouter();
        TrailsRouterShim s2 = new TrailsRouterShim(address(r2));
        vm.setEvmVersion(evm);

        uint256 dep = 1 ether;
        WCall[] memory c = _originEth(s2, r2, dep);
        address w = _deployIntent(c);
        vm.deal(w, dep + 0.01 ether);
        bytes32 opHash = Payload.hashFor(_decoded(c), w);
        uint256 slot = TrailsSentinelLib.successSlot(opHash);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(bridge.bridged(user), dep);
        assertEq(feeCollector.balance, 0.01 ether, "fee path worked in fallback mode");
        assertEq(uint256(vm.load(w, bytes32(slot))), 1, "sentinel persists in wallet storage after the tx");
        assertEq(vm.load(w, bytes32(0)), bytes32(0), "slot 0 (_tstoreSupport read in wallet ctx) untouched");

        // the same payload cannot run again (nonce consumed), so the stale sentinel is not reusable here
        (ok,) = _exec(relayer, w, c, 0);
        assertFalse(ok, "replay blocked by wallet nonce");

        // control: TSTORE build leaves nothing behind
        WCall[] memory c3 = _originEth(shim, router, dep);
        c3[2] = WCall(
            address(router), 0, abi.encodeCall(TrailsRouter.refundAndSweep, (address(0), makeAddr("x"), dep, feeCollector)), true, true, 1
        );
        address w3 = _deployIntent(c3);
        vm.deal(w3, dep);
        (ok,) = _exec(relayer, w3, c3, 0);
        assertTrue(ok);
        uint256 slot3 = TrailsSentinelLib.successSlot(Payload.hashFor(_decoded(c3), w3));
        assertEq(uint256(vm.load(w3, bytes32(slot3))), 0, "control: tstore build leaves no sentinel");
    }

    // ================================================================== A-S08
    /// No Result[] scan is needed: allowFailure=true is rejected before the delegatecall, a non-canonical
    /// bool (2) fails abi.decode in _validateRouterCall, and a failing sub-call reverts the whole call.
    function test_AS08_multicallFailureCannotBeSilent() public {
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](1);
        m[0] = IMulticall3.Call3Value(address(bridge), true, 0, abi.encodeWithSignature("nope()"));
        vm.expectRevert(abi.encodeWithSelector(TrailsRouter.AllowFailureMustBeFalse.selector, 0));
        router.execute(_mc(m));

        // dirty bool: encode allowFailure as 2
        m[0].allowFailure = false;
        bytes memory data = _mc(m);
        // layout: sel | off(0x20) | len | off_elem0 | target | allowFailure | value | ...
        uint256 pos = 4 + 32 * 4; // allowFailure word of element 0
        assembly {
            mstore(add(add(data, 32), pos), 2)
        }
        vm.expectRevert();
        router.execute(data);

        // failing sub-call with allowFailure=false reverts the whole execute
        m[0].allowFailure = false;
        vm.expectRevert();
        router.execute(_mc(m));
    }

    // ================================================================== B-S01
    /// sweep / refundAndSweep with recipient address(0): native ETH is sent to address(0) (burned) and the
    /// call succeeds; the ERC20 variant reverts for an OZ token (ERC20InvalidReceiver).
    function test_BS01_zeroRecipient_burnsNative() public {
        WCall[] memory c = _wcalls1(
            WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(0), address(0))), true, false, 1)
        );
        address w = _deployIntent(c);
        vm.deal(w, 1 ether);
        uint256 before = address(0).balance;
        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok, "sweep to address(0) accepted");
        assertEq(address(0).balance - before, 1 ether, "1 ETH sent to address(0)");
        assertEq(w.balance, 0);

        // refundAndSweep with zero refund recipient
        WCall[] memory c2 = _wcalls1(
            WCall(
                address(router),
                0,
                abi.encodeCall(TrailsRouter.refundAndSweep, (address(0), address(0), 1 ether, feeCollector)),
                true,
                false,
                1
            )
        );
        address w2 = _deployIntent(c2);
        vm.deal(w2, 1 ether);
        (ok,) = _exec(relayer, w2, c2, 0);
        assertTrue(ok);
        assertEq(address(0).balance - before, 2 ether, "refund burned too");

        // ERC20 (OZ) to address(0): reverts, funds stay
        WCall[] memory c3 = _wcalls1(
            WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdc), address(0))), true, false, 1)
        );
        address w3 = _deployIntent(c3);
        usdc.mint(w3, 10e6);
        (ok,) = _exec(relayer, w3, c3, 0);
        assertFalse(ok, "OZ ERC20 refuses address(0)");
        assertEq(usdc.balanceOf(w3), 10e6);
    }

    // ================================================================== B-S03
    /// The success-path fee sweep sends the whole remaining wallet balance, not a fee amount: an over-funded
    /// wallet's excess goes to the fee collector.
    function test_BS03_feeSweepTakesWholeRemainder() public {
        WCall[] memory c = _originPullAmount(user);
        address w = _deployIntent(c);
        uint256 extra = 495e6; // user over-funded the deposit address
        usdc.mint(w, DEPOSIT + FEE + extra);
        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(bridge.bridged(user), DEPOSIT);
        assertEq(usdc.balanceOf(feeCollector), FEE + extra, "collector takes fee + all excess");
        assertEq(usdc.balanceOf(user), 0, "user gets none of the excess back");
    }

    // ================================================================== B-S06
    /// A dust pre-send to the destination intent wallet changes the injected amount; an exact-amount target
    /// rejects it, the fallback sweep sends everything to the user and the intended action never happens.
    function test_BS06_dustChangesInjectedAmount_exactTargetFails_fallbackSweep() public {
        ExactPriceSale sale = new ExactPriceSale(address(usdc), DEPOSIT);
        bytes memory cd = abi.encodeCall(ExactPriceSale.buy, (uint256(PH), user));
        WCall[] memory c = new WCall[](2);
        c[0] = WCall(
            address(router),
            0,
            abi.encodeCall(TrailsRouter.injectAndCall, (address(usdc), address(sale), cd, 4, PH)),
            true,
            false,
            0
        );
        c[1] = WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdc), user)), true, true, 1);

        // control
        address wc = _deployIntent(c);
        usdc.mint(wc, DEPOSIT);
        (bool ok,) = _exec(relayer, wc, c, 0);
        assertTrue(ok);
        assertEq(sale.bought(user), 1, "control: purchase made");

        // griefed: different user payload, attacker sends 1 wei first
        address bob = makeAddr("bob");
        bytes memory cdb = abi.encodeCall(ExactPriceSale.buy, (uint256(PH), bob));
        c[0].data = abi.encodeCall(TrailsRouter.injectAndCall, (address(usdc), address(sale), cdb, 4, PH));
        c[1].data = abi.encodeCall(TrailsRouter.sweep, (address(usdc), bob));
        address w = _deployIntent(c);
        usdc.mint(w, DEPOSIT);
        usdc.mint(attacker, 1);
        vm.prank(attacker);
        usdc.transfer(w, 1);
        (ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(sale.bought(bob), 0, "intended purchase not made");
        assertEq(usdc.balanceOf(bob), DEPOSIT + 1, "funds swept to user on destination");
    }

    // ================================================================== B-S07
    /// A recipient that rejects ETH makes refundAndSweep revert; with the documented revert-on-error fallback
    /// the whole intent tx reverts every time and the funds stay in the intent wallet.
    function test_BS07_rejectingRecipient_blocksRefund_fundsStayInWallet() public {
        address rej = address(new RejectEth2());
        WCall[] memory c = new WCall[](2);
        c[0] = WCall(address(bridge), 0, abi.encodeWithSignature("nope()"), false, false, 0); // failing leg
        c[1] = WCall(
            address(router),
            0,
            abi.encodeCall(TrailsRouter.refundAndSweep, (address(0), rej, 1 ether, feeCollector)),
            true,
            true,
            1
        );
        address w = _deployIntent(c);
        vm.deal(w, 1 ether);
        (bool ok,) = _exec(relayer, w, c, 0);
        assertFalse(ok, "whole intent tx reverts");
        (ok,) = _exec(relayer, w, c, 0);
        assertFalse(ok, "and keeps reverting");
        assertEq(w.balance, 1 ether, "funds remain in intent wallet");

        // harm (step 05b): the whole 1 ETH deposit (100% of it) is locked; every public way out fails.
        uint256 deposited = 1 ether;
        uint256 rejBefore = rej.balance;
        // way out 1: re-submit the committed payload from any ordinary account -> reverts (asserted above, again here)
        (ok,) = _exec(user, w, c, 0);
        assertFalse(ok, "user re-submitting the committed payload still reverts");
        (ok,) = _exec(attacker, w, c, 0);
        assertFalse(ok, "any other account re-submitting it reverts too");
        // way out 2: any other payload (a plain sweep to the user) is not authorised by the intent wallet's config
        WCall[] memory rescue = _wcalls1(
            WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(0), user)), true, false, 1)
        );
        (ok,) = _exec(user, w, rescue, 0);
        assertFalse(ok, "a rescue payload is rejected: the wallet commits to one payload only");
        // way out 3: calling the router's sweep/refund directly cannot move the wallet's ETH (onlyDelegatecall)
        vm.prank(user);
        vm.expectRevert();
        router.sweep(address(0), user);
        vm.prank(user);
        vm.expectRevert();
        router.refundAndSweep(address(0), user, deposited, feeCollector);
        uint256 locked = w.balance;
        assertEq(locked, deposited, "user loses access to 1 ETH = 100% of the deposit");
        assertEq(locked * 10_000 / deposited, 10_000, "locked share of the deposit in bps");
        assertEq(rej.balance - rejBefore, 0, "nobody receives it: refund recipient got 0");
        assertEq(feeCollector.balance, 0, "fee collector got 0");

        // USDT-style token (no return value) is handled by SafeERC20: no DoS from that
        WCall[] memory c2 = _wcalls1(
            WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdt), user)), true, false, 1)
        );
        address w2 = _deployIntent(c2);
        usdt.mint(w2, 7);
        (ok,) = _exec(relayer, w2, c2, 0);
        assertTrue(ok);
        assertEq(usdt.balanceOf(user), 7);
    }

    // ================================================================== D-S01 (replay of D's test)
    function test_DS01_replay_dustDonation_breaksPullAndExecute_whenApprovalIsExact() public {
        WCall[] memory c = _originPullAll(user, DEPOSIT, DEPOSIT);
        address w = _deployIntent(c);
        usdc.mint(w, DEPOSIT);

        usdc.mint(attacker, 1);
        vm.prank(attacker);
        usdc.transfer(w, 1);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(bridge.bridged(user), 0, "bridge never reached");
        assertEq(usdc.balanceOf(user), DEPOSIT, "refunded on origin");
        assertEq(usdc.balanceOf(feeCollector), 1, "the dust goes to the fee collector");

        // control without donation
        WCall[] memory c2 = _originPullAll(makeAddr("bob"), DEPOSIT, DEPOSIT);
        address w2 = _deployIntent(c2);
        usdc.mint(w2, DEPOSIT);
        (ok,) = _exec(relayer, w2, c2, 0);
        assertTrue(ok);
        assertEq(bridge.bridged(makeAddr("bob")), DEPOSIT, "control: bridged");
    }

    // ================================================================== D-S02 (replay of D's test)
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

    function test_DS02_replay_executionBeforeFundsArrive_consumesIntent_lateFundsStay() public {
        WCall[] memory c = _dest();
        address w = _deployIntent(c);

        (bool ok,) = _exec(attacker, w, c, 0);
        assertTrue(ok, "empty execution succeeds");

        usdc.mint(w, DEPOSIT);

        (ok,) = _exec(relayer, w, c, 0);
        assertFalse(ok, "payload can not be executed again (BadNonce)");
        assertEq(usdc.balanceOf(w), DEPOSIT, "funds sit in the single-use intent wallet");
        assertEq(vault.deposits(user), 0);
        assertEq(usdc.balanceOf(user), 0);

        // ---- harm in numbers: the user should have DEPOSIT in the vault (or back in hand); they have 0
        uint256 expectedForUser = DEPOSIT;
        uint256 actualForUser = vault.deposits(user) + usdc.balanceOf(user);
        assertEq(expectedForUser - actualForUser, DEPOSIT, "user loses the whole 1000e6 deposit (100% of it)");
        assertEq(usdc.balanceOf(w), DEPOSIT, "the 1000e6 is locked in the consumed intent wallet");

        // ---- every public way out fails for an ordinary user
        // (a) a recovery payload (sweep to user) is not authorised by the intent wallet's config
        WCall[] memory rec = _wcalls1(
            WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdc), user)), true, false, 1)
        );
        (ok,) = _exec(user, w, rec, 0);
        assertFalse(ok, "recovery payload rejected (image hash commits only to the consumed payload)");
        // (b) the recovery payload carried with the original payload's signature is rejected too
        bytes memory mixed = abi.encodeWithSignature("execute(bytes,bytes)", _pack(rec), _sig(c));
        vm.prank(user);
        (ok,) = w.call(mixed);
        assertFalse(ok, "original signature does not authorise another payload");
        // (c) the original payload again, from the user, still fails (nonce consumed)
        (ok,) = _exec(user, w, c, 0);
        assertFalse(ok, "original payload stays consumed");
        // (d) direct router calls cannot reach the wallet's balance
        vm.prank(user);
        vm.expectRevert(DelegatecallGuard.NotDelegateCall.selector);
        router.sweep(address(usdc), user);
        vm.prank(user);
        vm.expectRevert(DelegatecallGuard.NotDelegateCall.selector);
        router.refundAndSweep(address(usdc), user, DEPOSIT, user);
        // (e) the wallet's self-only entry points reject outside callers
        vm.prank(user);
        (ok,) = w.call(abi.encodeWithSignature("selfExecute(bytes)", _pack(rec)));
        assertFalse(ok, "selfExecute is onlySelf");
        vm.prank(user);
        (ok,) = w.call(abi.encodeWithSignature("updateImageHash(bytes32)", bytes32(uint256(1))));
        assertFalse(ok, "updateImageHash is onlySelf");

        assertEq(usdc.balanceOf(w), DEPOSIT, "still locked after every attempt");
        assertEq(usdc.balanceOf(user), 0, "user recovered nothing");
    }
}

/// Destination protocol that requires an exact price (e.g. fixed-price NFT sale / exact-amount deposit).
contract ExactPriceSale {
    address immutable token;
    uint256 immutable price;
    mapping(address => uint256) public bought;

    constructor(address t, uint256 p) {
        token = t;
        price = p;
    }

    function buy(uint256 amount, address to) external {
        require(amount == price, "wrong amount");
        ERC20(token).transferFrom(msg.sender, address(this), amount);
        bought[to] += 1;
    }
}

contract RejectEth2 {
    receive() external payable {
        revert("no eth");
    }
}
