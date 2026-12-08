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
}
