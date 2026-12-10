// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

// Prover 2 (P2) replay tests. Imports reviewer D's setup base read-only.
import "../D/DBase.sol";

contract PRejectEth {
    receive() external payable {
        revert("no eth");
    }
}

/// All flows run through a REAL Sequence v3 wallet (Factory + Stage1Module, Calls.execute, BaseSig)
/// whose configuration commits to the intent payload, the real TrailsRouterShim and TrailsRouter.
contract P2ChainTest is DBase {
    uint256 constant DEPOSIT = 1_000e6;
    uint256 constant FEE = 5e6;

    // ----- payload builders (faithful to reviewer D's FLOW.md legs) -----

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

    // ================= D-S03 =================
    /// Dust-triggered destination execution deposits 1 wei, skips the fallback sweep, strands the real fill.
    function test_DS03_dustTriggeredExecution_deposits1Wei_realFillLeftBehind() public {
        WCall[] memory c = _dest();
        address w = _deployIntent(c);

        usdc.mint(attacker, 1);
        vm.prank(attacker);
        usdc.transfer(w, 1);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(vault.deposits(user), 1, "1 wei deposited for the user");

        usdc.mint(w, DEPOSIT); // real bridge fill
        (ok,) = _exec(relayer, w, c, 0);
        assertFalse(ok, "intent already consumed");
        assertEq(usdc.balanceOf(w), DEPOSIT, "real fill stranded in the single-use wallet");

        // harm (step 05b): who loses what. The user should have DEPOSIT in the vault; they have the attacker's 1 wei.
        uint256 intended = DEPOSIT;
        uint256 got = vault.deposits(user);
        assertEq(intended - got, DEPOSIT - 1, "user's vault position short by DEPOSIT - 1 wei");
        assertEq(usdc.balanceOf(user), 0, "user received nothing back either");
        // the fill is locked: every public way out fails for an ordinary account
        (ok,) = _exec(user, w, c, 0);
        assertFalse(ok, "user re-submitting the committed payload reverts (nonce consumed)");
        WCall[] memory rescue = new WCall[](1);
        rescue[0] = WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdc), user)), true, false, 1);
        (ok,) = _exec(user, w, rescue, 0);
        assertFalse(ok, "a rescue payload is rejected: the wallet commits to one payload only");
        vm.prank(user);
        vm.expectRevert();
        router.sweep(address(usdc), user); // direct call cannot reach the wallet's tokens (onlyDelegatecall)
        uint256 locked = usdc.balanceOf(w);
        assertEq(locked, DEPOSIT, "1000e6 locked = 100% of the bridged fill");
        assertEq(locked * 10_000 / DEPOSIT, 10_000, "locked share of the fill in bps");
        assertEq(usdc.balanceOf(attacker), 0, "attacker spent 1 wei and gains nothing (griefing)");
    }

    // ================= D-S04 =================
    /// Gas starvation: a payload submitter picks a gas cap under which the heavy bridge step runs out of gas;
    /// the ignored failure arms the fallback and the 1/64 kept per frame pays for refundAndSweep.
    function test_DS04_gasStarvation_forcesRefundPath_onHeavyRoute() public {
        uint256 dep = 1 ether;
        uint256 fee = 0.01 ether;
        WCall[] memory c = _originEth(dep, feeCollector);
        address w = _deployIntent(c);
        vm.deal(w, dep + fee);

        uint256 found;
        uint256[2] memory burns = [uint256(1_000), 5_000];
        for (uint256 b = 0; b < burns.length && found == 0; b++) {
            bridge.setBurn(burns[b]);
            for (uint256 g = 150_000; g <= 3_000_000; g += 20_000) {
                uint256 snap = vm.snapshotState();
                (bool ok,) = _exec(attacker, w, c, g);
                bool forced = ok && bridge.bridged(user) == 0 && user.balance == dep;
                vm.revertToState(snap);
                if (forced) {
                    found = g;
                    break;
                }
            }
            emit log_named_uint("gas cap that forces fallback (0=none), burn", found);
        }
        assertGt(found, 0, "a gas cap exists that forces the fallback");
        (bool ok3,) = _exec(attacker, w, c, found);
        assertTrue(ok3);
        assertEq(bridge.bridged(user), 0, "bridge step starved");
        assertEq(user.balance, dep, "deposit refunded");
        assertEq(feeCollector.balance, fee, "fee charged although nothing bridged");
    }

    // ================= D-S05 =================
    /// A failing success-path fee sweep arms refundAndSweep after a SUCCESSFUL origin leg: user bridged AND gets the fee.
    function test_DS05_feeSweepFailure_runsRefundOnSuccessPath() public {
        uint256 dep = 1 ether;
        uint256 fee = 0.01 ether;
        address badCollector = address(new PRejectEth());
        WCall[] memory c = _originEth(dep, badCollector);
        address w = _deployIntent(c);
        vm.deal(w, dep + fee);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(bridge.bridged(user), dep, "bridged");
        assertEq(user.balance, fee, "fallback refund ran after a successful leg: user got the fee");
        assertEq(badCollector.balance, 0);
    }

    // ================= D-S06 =================
    /// Only one onlyFallback call runs after a failure; refundAndSweep handles one token, so a second native asset is left behind.
    function test_DS06_secondFallbackSkipped_secondAssetNotRefunded() public {
        WCall[] memory base = _originUsdcPullAll(user);
        WCall[] memory c = new WCall[](5);
        for (uint256 i = 0; i < 4; i++) c[i] = base[i];
        c[4] = WCall(
            address(router), 0, abi.encodeCall(TrailsRouter.refundAndSweep, (address(0), user, 1 ether, feeCollector)), true, true, 1
        );
        address w = _deployIntent(c);
        usdc.mint(w, DEPOSIT);
        vm.deal(w, 1 ether);
        usdc.mint(attacker, 1);
        vm.prank(attacker);
        usdc.transfer(w, 1); // dust forces origin failure (D-S01 cause)

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(usdc.balanceOf(user), DEPOSIT, "token refunded");
        assertEq(user.balance, 0, "native NOT refunded");
        assertEq(w.balance, 1 ether, "native left in the consumed intent wallet");

        // harm (step 05b): who loses what. The user should get back 1 ether of native; they get 0.
        uint256 nativeOwed = 1 ether;
        assertEq(nativeOwed - user.balance, 1 ether, "user short 1 ether of native refund");
        assertEq(feeCollector.balance, 0, "nobody else received the native either: it is stranded");
        // the native is locked: every public way out fails for an ordinary account
        (ok,) = _exec(user, w, c, 0);
        assertFalse(ok, "user re-submitting the committed payload reverts (nonce consumed)");
        WCall[] memory rescue = new WCall[](1);
        rescue[0] = WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(0), user)), true, false, 1);
        (ok,) = _exec(user, w, rescue, 0);
        assertFalse(ok, "a rescue sweep payload is rejected: the wallet commits to one payload only");
        WCall[] memory rescue2 = new WCall[](1);
        rescue2[0] = WCall(
            address(router), 0, abi.encodeCall(TrailsRouter.refundAndSweep, (address(0), user, 1 ether, user)), true, false, 1
        );
        (ok,) = _exec(user, w, rescue2, 0);
        assertFalse(ok, "a rescue refundAndSweep payload is rejected too");
        vm.prank(user);
        vm.expectRevert();
        router.sweep(address(0), user); // direct call cannot reach the wallet's native (onlyDelegatecall)
        vm.prank(user);
        vm.expectRevert();
        router.refundAndSweep(address(0), user, 1 ether, user); // same (onlyDelegatecall)
        uint256 locked = w.balance;
        assertEq(locked, 1 ether, "1 ether locked = 100% of the wallet's native asset");
        assertEq(locked * 10_000 / nativeOwed, 10_000, "locked share of the native leg in bps");
    }

    // ================= D-S09 =================
    /// The shim never checks the inner selector (FLOW.md claims it validates 0x174dea71). An empty inner payload
    /// that merely hits the router's receive() still makes the shim write the success sentinel, so the later
    /// validateOpHashAndSweep passes and the fee sweep runs without any aggregate3Value call.
    function test_DS09_shimSetsSentinelForNonAggregateCall() public {
        uint256 bal = 1 ether;
        // #0: shim forwards EMPTY inner calldata with 0.4 ETH -> router.receive() -> success -> sentinel set
        bytes memory inner = ""; // not 0x174dea71, not any router selector
        WCall[] memory c = new WCall[](2);
        c[0] = WCall(address(shim), 0, _shimData(inner, 0.4 ether), true, false, 1);
        // #1: sentinel-gated sweep of the remaining wallet balance to the feeCollector
        c[1] = WCall(
            address(router), 0, abi.encodeCall(TrailsRouter.validateOpHashAndSweep, (bytes32(0), address(0), feeCollector)), true, false, 1
        );
        address w = _deployIntent(c);
        vm.deal(w, bal);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok, "payload executed: validateOpHashAndSweep did NOT revert SuccessSentinelNotSet");
        // 0.4 ETH went to the router via receive(); the remaining 0.6 ETH was swept by the sentinel-gated step
        assertEq(feeCollector.balance, bal - 0.4 ether, "sentinel was set by a non-aggregate3Value call, so the sweep fired");
        assertEq(address(router).balance, 0.4 ether, "the empty call simply parked value in the router");
    }

    // ================= D-S10 =================
    /// If Multicall3 is absent at 0xcA11..., delegatecall to an empty address returns success with empty data and
    /// abi.decode(...,(Result[])) reverts, so the leg fails closed: the ignored failure arms the fallback and the
    /// user is refunded on origin. Nothing is bridged, nothing is stuck.
    function test_DS10_multicall3Absent_failsClosed() public {
        WCall[] memory c = _originUsdcPullAll(user);
        address w = _deployIntent(c);
        usdc.mint(w, DEPOSIT);

        vm.etch(MC3, ""); // Multicall3 not deployed on this chain

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok, "tx completes on the fallback path");
        assertEq(bridge.bridged(user), 0, "nothing bridged");
        assertEq(usdc.balanceOf(user), DEPOSIT, "user refunded on origin (fail-closed)");
        assertEq(usdc.balanceOf(w), 0, "nothing stuck in the wallet");
    }

    // ================= D-D02 / N-notes-d.md:15 =================
    /// Stale sstore sentinel reuse requires reaching the SAME opHash twice. opHash binds space+nonce; execute()
    /// consumes the nonce before running and a revert reverts the sstore, so no later op can land on a prior
    /// opHash. Replaying the identical payload reverts (nonce consumed). No reuse path exists.
    function test_DD02_sameOpHash_notReusable_nonceConsumed() public {
        WCall[] memory c = _originEth(1 ether, feeCollector);
        address w = _deployIntent(c);
        vm.deal(w, 1.01 ether);

        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok, "first execution succeeds");
        assertEq(bridge.bridged(user), 1 ether);

        // The only way to the same opHash is the same payload; it is now nonce-consumed.
        (bool ok2,) = _exec(relayer, w, c, 0);
        assertFalse(ok2, "the same opHash/payload cannot be executed twice (BadNonce) -> no sentinel reuse");
    }

    // ================= D-D03 / N-notes-d.md:16 =================
    /// Gas starvation never leaves funds stuck: across every gas cap, a forced-fallback run (ok && bridged==0)
    /// ALWAYS carries a completed refund (user.balance==dep). Otherwise the whole tx reverts. Never success-with-loss.
    function test_DD03_gasStarvation_neverStuck() public {
        uint256 dep = 1 ether;
        uint256 fee = 0.01 ether;
        WCall[] memory c = _originEth(dep, feeCollector);
        address w = _deployIntent(c);
        bridge.setBurn(5_000);

        for (uint256 g = 150_000; g <= 2_500_000; g += 50_000) {
            vm.deal(w, dep + fee);
            vm.deal(user, 0);
            vm.deal(feeCollector, 0);
            uint256 snap = vm.snapshotState();
            (bool ok,) = _exec(attacker, w, c, g);
            if (ok && bridge.bridged(user) == 0) {
                // forced fallback: the refund must have completed, funds are never stuck
                assertEq(user.balance, dep, "forced-fallback always refunds the deposit; no stuck funds");
            }
            vm.revertToState(snap);
        }
    }

    // ================= D-D04 / N-notes-d.md:17 =================
    /// A router->attacker allowance set through execute() can only be spent mid-flight by a callback to attacker
    /// code INSIDE a victim's own committed multicall. A committed any-address-subdigest payload contains only the
    /// fixed calls the user signed over, so no such callback is reachable. Residual balances after a tx are the
    /// A-02/B-01 direct-drain surface, not a mid-flight theft. Shown: a poisoned allowance is left but the attacker
    /// moves nothing while a later honest victim's payload runs.
    function test_DD04_allowanceBackdoor_noMidFlightTheft() public {
        // attacker leaves a router->bridge allowance via the public execute()
        IMulticall3.Call3Value[] memory p = new IMulticall3.Call3Value[](1);
        p[0] = IMulticall3.Call3Value(address(usdc), false, 0, abi.encodeCall(usdc.approve, (address(bridge), 1_000e6)));
        vm.prank(attacker);
        router.execute(_mc(p));
        assertEq(usdc.balanceOf(attacker), 0, "attacker gained nothing from poisoning the allowance");

        // a later honest victim's committed payload runs; it contains no attacker callback
        WCall[] memory c = _originUsdcPullAll(user);
        address w = _deployIntent(c);
        usdc.mint(w, DEPOSIT);
        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(usdc.balanceOf(attacker), 0, "attacker took nothing mid-flight: no callback in the committed payload");
    }

    // ================= N-notes-b.md:12 (disproof check) =================
    /// Third-party standing-approval theft is DISPROVEN: pullAndExecute / injectSweepAndCall both pull
    /// balanceOf(msg.sender) FROM msg.sender, so an attacker with zero balance reverts even when a victim has
    /// max-approved the router. The described theft does not happen.
    function test_NB12_standingApprovalTheft_disproven() public {
        // victim max-approves the singleton router (as a careless integrator might)
        address victim = makeAddr("victimApprover");
        usdc.mint(victim, DEPOSIT);
        vm.prank(victim);
        usdc.approve(address(router), type(uint256).max);

        // attacker tries to pull via the public entry points; they read the ATTACKER's balance (zero)
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](1);
        m[0] = IMulticall3.Call3Value(address(usdc), false, 0, abi.encodeCall(usdc.transfer, (attacker, DEPOSIT)));

        vm.prank(attacker);
        vm.expectRevert(TrailsRouter.NoTokensToPull.selector);
        router.pullAndExecute(address(usdc), _mc(m));

        vm.prank(attacker);
        vm.expectRevert(TrailsRouter.NoTokensToSweep.selector);
        router.injectSweepAndCall(address(usdc), address(usdc), abi.encodeCall(usdc.transfer, (attacker, DEPOSIT)), 0, bytes32(0));

        assertEq(usdc.balanceOf(victim), DEPOSIT, "victim's standing approval is untouched");
        assertEq(usdc.balanceOf(attacker), 0, "theft disproven");
    }

    // ================= N-notes-b.md:11 (seen-low bundle: concrete behaviours) =================
    /// Two seen-low behaviours. (a) The ERC20-branch "locked ETH" claim does NOT replay through
    /// pullAmountAndExecute: the canonical Multicall3 enforces msg.value==sum(call values), so surplus ETH
    /// reverts (value mismatch) and the path fails closed rather than stranding ETH. (b) The success-path
    /// sweep takes the WHOLE remaining balance to the fee collector, with no on-chain fee cap (replays).
    function test_NB11_erc20BranchSurplusEthRevertsAnd_wholeBalanceFeeSweep() public {
        // --- (a) surplus ETH in the ERC20 branch reverts via MC3's value check (fails closed) ---
        usdc.mint(address(this), DEPOSIT);
        usdc.approve(address(router), DEPOSIT);
        IMulticall3.Call3Value[] memory m = new IMulticall3.Call3Value[](1);
        m[0] = IMulticall3.Call3Value(address(usdc), false, 0, abi.encodeCall(usdc.transfer, (address(0xdead), DEPOSIT)));
        vm.deal(address(this), 1 ether);
        vm.expectRevert(); // Multicall3: value mismatch -> no ETH can be stranded this way
        router.pullAmountAndExecute{value: 1 ether}(address(usdc), DEPOSIT, _mc(m));
        assertEq(address(router).balance, 0, "surplus ETH cannot be smuggled/stranded through the ERC20 branch");

        // --- (b) entire-balance fee sweep (no cap) ---
        // sweep in wallet (delegatecall) context moves the WHOLE balance to the recipient
        WCall[] memory c = new WCall[](1);
        c[0] = WCall(address(router), 0, abi.encodeCall(TrailsRouter.sweep, (address(usdc), feeCollector)), true, false, 1);
        address w = _deployIntent(c);
        usdc.mint(w, 777e6);
        (bool ok,) = _exec(relayer, w, c, 0);
        assertTrue(ok);
        assertEq(usdc.balanceOf(feeCollector), 777e6, "fee sweep takes the entire remaining balance (no on-chain cap)");
    }
}
