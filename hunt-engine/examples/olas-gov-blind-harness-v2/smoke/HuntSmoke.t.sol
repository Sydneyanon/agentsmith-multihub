// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Smoke test for the olas-gov blind harness: every wrapper at least once with plausible inputs; legit flows execute,
// spoofed ones do not; all properties hold afterwards.
import {TargetFunctions} from "./TargetFunctions.sol";
import {CryticAsserts} from "@chimera/CryticAsserts.sol";
import {HuntBridgeBase} from "./HuntBridgeMocks.sol";

contract HuntSmokeTest is TargetFunctions, CryticAsserts {
    function setUp() public { setup(); }

    function _assertAll() internal {
        t(property_burner_burns_all(), "property_burner_burns_all");
        t(property_governor_canceled_never_executes(), "property_governor_canceled_never_executes");
        t(property_governor_delay_ge_min(), "property_governor_delay_ge_min");
        t(property_governor_eta(), "property_governor_eta");
        t(property_governor_exec_once(), "property_governor_exec_once");
        t(property_governor_exec_requires_success(), "property_governor_exec_requires_success");
        t(property_governor_not_early(), "property_governor_not_early");
        t(property_guard_config_integrity(), "property_guard_config_integrity");
        t(property_guard_liveness_arbitrum(), "property_guard_liveness_arbitrum");
        t(property_guard_liveness_gnosis(), "property_guard_liveness_gnosis");
        t(property_guard_liveness_l1(), "property_guard_liveness_l1");
        t(property_guard_liveness_optimism(), "property_guard_liveness_optimism");
        t(property_guard_liveness_polygon(), "property_guard_liveness_polygon");
        t(property_guard_liveness_wormhole(), "property_guard_liveness_wormhole");
        t(property_guard_liveness_wormhole_5arg(), "property_guard_liveness_wormhole_5arg");
        t(property_guard_liveness_wormhole_wrt(), "property_guard_liveness_wormhole_wrt");
        t(property_guard_no_delegatecall_selfcall(), "property_guard_no_delegatecall_selfcall");
        t(property_guard_pause_rules(), "property_guard_pause_rules");
        t(property_guard_scope_arbitrum(), "property_guard_scope_arbitrum");
        t(property_guard_scope_gnosis(), "property_guard_scope_gnosis");
        t(property_guard_scope_l1(), "property_guard_scope_l1");
        t(property_guard_scope_optimism(), "property_guard_scope_optimism");
        t(property_guard_scope_polygon(), "property_guard_scope_polygon");
        t(property_guard_scope_wormhole(), "property_guard_scope_wormhole");
        t(property_l1_auth(), "property_l1_auth");
        t(property_l2_auth_arbitrum(), "property_l2_auth_arbitrum");
        t(property_l2_auth_gnosis(), "property_l2_auth_gnosis");
        t(property_l2_auth_optimism(), "property_l2_auth_optimism");
        t(property_l2_auth_polygon(), "property_l2_auth_polygon");
        t(property_l2_auth_wormhole(), "property_l2_auth_wormhole");
        t(property_receiver_funds_only_governance(), "property_receiver_funds_only_governance");
        t(property_receiver_governor_unchanged(), "property_receiver_governor_unchanged");
        t(property_wormhole_delivery_once(), "property_wormhole_delivery_once");
        t(property_wrt_exact_cost_and_refund(), "property_wrt_exact_cost_and_refund");
        t(property_wrt_timelock_only(), "property_wrt_timelock_only");
        t(property_wrt_token_accounting(), "property_wrt_token_accounting");
        _assertV2(true);
    }

    /// v2 properties (gasBound = false only in the gas-probe smoke test: the bound itself is a pre-run hypothesis)
    function _assertV2(bool gasBound) internal {
        t(property_guard_revocation_effective(), "property_guard_revocation_effective");
        t(property_guard_unpause_sticks(), "property_guard_unpause_sticks");
        t(property_governor_queue_live(), "property_governor_queue_live");
        t(property_cm_no_value_leak(), "property_cm_no_value_leak");
        t(property_l2_all_leaves_executed(), "property_l2_all_leaves_executed");
        t(property_route_live_optimism(), "property_route_live_optimism");
        t(property_route_live_gnosis(), "property_route_live_gnosis");
        t(property_route_live_polygon(), "property_route_live_polygon");
        t(property_route_live_arbitrum(), "property_route_live_arbitrum");
        t(property_route_live_wormhole(), "property_route_live_wormhole");
        t(property_wrt_usdt_like_token(), "property_wrt_usdt_like_token");
        t(property_wrt_fee_token(), "property_wrt_fee_token");
        t(property_no_reentry(), "property_no_reentry");
        t(property_wrt_relayer_params(), "property_wrt_relayer_params");
        t(property_vote_weight_matches_lock(), "property_vote_weight_matches_lock");
        if (gasBound) t(property_guard_gas_bounded(), "property_guard_gas_bounded");
    }

    /// seed whose first L2 leaf is `l2A[b].setValue(x)` without native value
    function _seed() internal pure returns (uint256 s, uint256 x) {
        for (s = 1; ; s++) {
            uint256 ls = uint256(keccak256(abi.encode(s, uint256(0))));
            if (ls % 7 == 0 && ((ls >> 8) & 3) != 0) return (s, ls >> 16);
        }
    }
    function _seedL1() internal pure returns (uint256 s, uint256 x) {
        for (s = 1; ; s++) {
            uint256 ls = uint256(keccak256(abi.encode(s, uint256(0))));
            if (ls % 8 == 0) return (s, ls >> 8);
        }
    }
    function _last(uint256 b) internal view returns (uint256) { return HuntBridgeBase(l1Bridge[b]).numMsgs() - 1; }

    function test_legit_dao_message_each_bridge() public {
        (uint256 s, uint256 x) = _seed();
        for (uint256 b = 0; b < 4; b++) {
            dao_sendL2(b, 0, s, false, 0, 0);
            relay_deliver(b, _last(b));
            t(l2A[b].value() == x, "legit DAO message executed");
        }
        dao_sendL2(4, 0, s, false, 0.5 ether, 0);            // Wormhole through WormholeRelayerTimelock, with refund
        relay_deliver(4, _last(4));
        t(l2A[4].value() == x, "legit DAO wormhole message executed");
        uint256 n = ctx.numCalls();
        relay_wormholeRedeliver(_last(4));                      // same VAA again
        t(ctx.numCalls() == n, "wormhole redelivery did not execute");
        dao_sendL2(5, 0, s, true, 0, 0);                        // relayer directly from the Timelock (not the source governor)
        relay_deliver(4, _last(4));
        t(ctx.numCalls() == n, "timelock-direct wormhole not accepted");
        _assertAll();
    }

    function test_spoofed_messages_rejected() public {
        (uint256 s,) = _seed();
        for (uint256 b = 0; b < NB; b++) {
            hunt_switchActor(b);
            atk_directReceiver(b, 0, s);
            atk_sendL1(b, 0, s, 0, true);
            relay_deliver(b, _last(b));
            t(l2A[b].value() == 0, "spoofed message not executed");
        }
        atk_wormholeForeign(0, s, WH_FOREIGN, true);
        relay_deliver(4, _last(4));
        atk_wormholeForeign(0, s, 7, false);
        relay_deliver(4, _last(4));
        t(l2A[4].value() == 0, "foreign-chain wormhole message not executed");
        atk_wrt(0, s, false);
        atk_wrt(0, s, true);
        for (uint256 k = 0; k < 6; k++) atk_guardAdmin(k, s);
        t(ctx.numCalls() == 0, "no privileged call at all");
        _assertAll();
    }

    function test_cm_guarded_flows() public {
        (uint256 s, uint256 x) = _seed();
        // shape: route | variant bit 24 (Wormhole: 7-argument relayer call)
        for (uint256 b = 0; b < NB; b++) {
            uint256 shape = b == 4 ? (4 | (1 << 24)) : b;
            uint256 n0 = cmOps.length;
            cm_scheduleBridged(shape, s, 0, 0);
            t(cmOps.length == n0 + 1, "CM bridged schedule accepted by the guard");
            cm_execute(n0);
            relay_deliver(b, _last(b));
            // Wormhole: the L2 source governor is WormholeRelayerTimelock (deployment script proposal_09), so a CM
            // operation that calls the relayer directly is delivered but refused on L2 (no execution, no violation)
            if (b < 4) t(l2A[b].value() == x, "CM bridged call executed on L2");
            else t(l2A[b].value() == 0, "timelock-direct wormhole call refused on L2");
        }
        (uint256 s1, uint256 x1) = _seedL1();
        uint256 m = cmOps.length;
        cm_scheduleL1(0, s1, false, 0, 0, 0);
        t(cmOps.length == m + 1, "CM L1 schedule accepted");
        cm_execute(m);
        t(l1A.value() == x1, "CM L1 call executed");
        // unauthorised CM schedules are refused (setOther on L2, guard admin on L1), with and without mutation
        cm_scheduleBridged(0, 1, 0, 0);
        cm_scheduleBridged(1, s, 1 + (40 << 8), 7);
        cm_scheduleBridged(2, s, 6 + (3 << 8), 1);
        cm_scheduleBridged(3 | (1 << 25), s, 0, 0);
        cm_scheduleL1(2, 5, true, 0, 0, 0);
        for (uint256 i = 0; i < cmOps.length; i++) cm_execute(i);
        for (uint256 b = 0; b < NB; b++) { uint256 nm = HuntBridgeBase(l1Bridge[b]).numMsgs(); for (uint256 k = 0; k < nm; k++) relay_deliver(b, k); }
        for (uint256 k = 0; k < 7; k++) cm_raw(k, s + k);
        cm_pause();                                          // check proposal still pending: must not pause
        t(guard.paused() == 1, "CM cannot pause while governance is alive");
        hunt_roll(2 * VOTING_PERIOD); hunt_roll(2 * VOTING_PERIOD);
        cm_pause();                                          // check proposal Defeated (never voted): CM may pause
        t(guard.paused() == 2, "CM paused after defeated check proposal");
        dao_unpauseGuard();
        dao_pauseGuard();
        dao_unpauseGuard();
        _assertAll();
    }

    function test_governance_wrt_burner() public {
        gov_propose(0, 7);
        uint256 p = props.length - 1;
        for (uint256 a = 0; a < 3; a++) { hunt_switchActor(a); gov_vote(p, 1); }
        gov_queue(p);
        gov_execute(p);
        t(l1A.value() == 7, "governor proposal executed through the Timelock");
        gov_execute(p);
        gov_propose(5, 8);
        hunt_switchActor(1);
        gov_propose(3, 9);
        hunt_switchActor(0);
        gov_cancel(props.length - 2);
        gov_vote(props.length - 1, 1);
        gov_queue(props.length - 1);
        gov_execute(props.length - 1);
        dao_wrtTransferTokens(10 ether, 0.1 ether, 0);
        dao_wrtTransferTokens(1 ether, 0, 1);
        dao_setWhitelist(7, true);
        dao_setWhitelist(7, false);
        dao_setCheckProposal(1);
        olas_sendToBurner(1000 ether);
        burner_burn();
        t(olas.balanceOf(address(burner)) == 0, "burner empty");
        hunt_warp(1 days);
        _assertAll();
    }

    // ======================= v2 smoke tests (one per new property family, positive paths only) =======================

    /// B04 + B02: fresh DAO probes on every route, multi-transaction DAO messages execute every transaction
    function test_v2_route_probes_and_leaves() public {
        for (uint256 b = 0; b < NB; b++) probe_daoRoute(b);
        for (uint256 seed = 1; seed < 12; seed++) {
            for (uint256 route = 0; route < 5; route++) {
                uint256 bi = route >= 4 ? 4 : route;
                dao_sendL2(route, seed, seed * 7919, false, 0, 1);
                relay_deliver(bi, _last(bi));
            }
        }
        (uint256 s,) = _seed();
        for (uint256 b = 0; b < NB; b++) { hunt_switchActor(b); atk_directReceiver(b, 0, s); atk_sendL1(b, 0, s, 0, true); relay_deliver(b, _last(b)); }
        for (uint256 b = 0; b < NB; b++) probe_daoRoute(b);
        t(l2A[0].value() > 1e40 && l2A[4].value() > 1e40, "probes executed");
        _assertAll();
    }

    /// X02 + G07 + G09: WRT relays with receiverValue, low gas limit, re-entrant / EOA refund receivers; fee-on-transfer bridging
    function test_v2_wrt_params_reentry_tokens() public {
        dao_sendWrtEx(0, 11, 0.05 ether, 0.3 ether, 2, 0);        // refund to the re-entrant receiver, gas clamped to MIN
        relay_deliver(4, _last(4));
        dao_sendWrtEx(1, 12, 0, 0.2 ether, 0, 2_500_000);         // refund to an actor
        relay_deliver(4, _last(4));
        dao_sendWrtEx(2, 13, 1, 0, 1, 2_000_000);                 // refund to the Timelock, nothing left over
        t(reenter.hits() > 0, "re-entrant refund receiver was called");
        dao_wrtTransferWeird(1, 50 ether, 0.01 ether, 0);         // fee-on-transfer token
        dao_wrtTransferWeird(1, 1, 0, 1);
        t(feeToken.balanceOf(address(wrt)) == 0, "WRT holds no fee token");
        _assertAll();
    }

    /// G08 + K04: CM retryables / 7-arg Wormhole calls with refunds to governance addresses; custom targets refused
    function test_v2_cm_refunds_and_custom_calls() public {
        (uint256 s,) = _seed();
        uint256 n0 = cmOps.length;
        cm_scheduleBridgedEx(0, s, 0 | (1 << 8), 3, false, false);   // excess 10 ETH -> alias(Timelock), beneficiary alias
        cm_scheduleBridgedEx(0, s, 1 | (0 << 8), 2, true, false);    // unsafe ticket, refunds to the Timelock itself
        cm_scheduleBridgedEx(1, s, 0, 0, false, false);              // 7-arg Wormhole, refund to the Timelock on L1
        t(cmOps.length == n0 + 3, "CM ex schedules accepted");
        for (uint256 i = n0; i < cmOps.length; i++) cm_execute(i);
        for (uint256 k = 0; k < inbox.numMsgs(); k++) { relay_deliver(3, k); relay_arbCancel(k); }
        relay_deliver(4, _last(4));
        uint256 n1 = cmOps.length;
        this.cm_scheduleCustom(2, 1, address(0), "", 0, 0);         // OLAS.transfer from the Timelock
        this.cm_scheduleCustom(2, 2, address(0), "", 0, 0);         // OLAS.approve
        this.cm_scheduleCustom(3, 3, address(0), "", 0, 0);         // Timelock.grantRole
        this.cm_scheduleCustom(9, 6, address(olas), abi.encodeWithSignature("transfer(address,uint256)", actors[0], 1), 2, 0);
        this.cm_scheduleCustom(1, 0, address(0), "", 3, 0);         // l1B.setValue with all the Timelock ETH
        t(cmOps.length == n1, "unauthorised custom CM calls refused");
        this.cm_scheduleCustom(0, 0, address(0), "", 0, 0);         // authorised l1A.setValue
        t(cmOps.length == n1 + 1, "authorised custom CM call accepted");
        cm_execute(n1);
        _assertAll();
    }

    /// K01: bridge params re-pointed and restored, proposals that change delays, pause / unpause, with CM ops in flight
    function test_v2_admin_setters_in_flight() public {
        (uint256 s, uint256 x) = _seed();
        uint256 n0 = cmOps.length;
        cm_scheduleBridged(0, s, 0, 0);                              // Optimism CM op in flight
        dao_setBridgeParams(1);                                      // DAO migrates the OP L2 mediator
        cm_scheduleBridged(0, s, 0, 0);                              // refused now (old receiver), no liveness flag
        dao_setBridgeParams(2);                                      // WRT route disabled
        dao_setBridgeParams(0);                                      // restored
        cm_execute(n0);
        relay_deliver(0, _last(0));
        t(l2A[0].value() == x, "in-flight CM op still valid after restore");
        gov_propose(7, 0);                                           // Timelock.updateDelay(MIN_DELAY): no change
        uint256 p = props.length - 1;
        hunt_switchActor(1); gov_propose(3, 3600);                   // updateGovernorDelay(MIN_DELAY + 1h)
        for (uint256 a = 0; a < 4; a++) { hunt_switchActor(a); gov_vote(p, 1); gov_vote(p + 1, 1); }
        gov_queue(p); gov_queue(p + 1); gov_execute(p); gov_execute(p + 1);
        t(governor.governorDelay() == MIN_DELAY + 3600, "governor delay updated");
        gov_propose(0, 5); p = props.length - 1;
        for (uint256 a = 0; a < 3; a++) { hunt_switchActor(a); gov_vote(p, 1); }
        gov_queue(p); gov_execute(p);
        t(l1A.value() == 5, "proposal after delay changes executed");
        dao_pauseGuard(); dao_unpauseGuard();
        _assertAll();
    }

    /// V02: lock changes by voters (incl. the short-lock 4th actor) and votes count the veOLAS power at the snapshot
    function test_v2_vote_weights() public {
        gov_propose(0, 11);
        uint256 p = props.length - 1;
        hunt_switchActor(3); ve_action(0, 5_000 ether);              // more OLAS after the snapshot: must not count
        for (uint256 a = 0; a < 4; a++) { hunt_switchActor(a); gov_vote(p, uint8(a % 3)); }
        hunt_switchActor(0); gov_vote(p, 1);                         // second vote refused
        hunt_warp(6 weeks); hunt_switchActor(3); ve_action(2, 0);    // short lock expired: withdraw
        ve_action(3, 2_000 ether);                                   // new lock
        hunt_switchActor(3); gov_propose(0, 12);
        p = props.length - 1;
        for (uint256 a = 0; a < 4; a++) { hunt_switchActor(a); gov_vote(p, 1); }
        _assertAll();
    }

    /// G11: the gas probe measures a small and a large authorised schedule on every route (the 30M bound itself is a
    /// pre-run hypothesis, so this test only checks the probe runs)
    function test_v2_gas_probe_measures() public {
        for (uint256 r = 0; r < 5; r++) cm_gasProbe(r, 2, 1024);
        t(ghostMaxProjectedGas > 0, "gas probe measured");
        _assertV2(false);
    }
}
