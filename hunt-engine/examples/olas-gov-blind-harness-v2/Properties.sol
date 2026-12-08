// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step properties for 2026-01-olas (autonolas-governance). Each names its hunt-library promise id or the
// code/NatSpec/doc statement it encodes (README-* ids). Written without knowledge of the contest findings.
// Ground truth is end-to-end: every owner-only call that really reached a governed contract (L1 or any L2) is logged
// by HuntTarget with the origin stamp of the transaction that caused it (HuntCtx), so the guard / bridge properties
// do not depend on the harness re-implementing the contracts' own byte parsing.
import {Asserts} from "@chimera/Asserts.sol";
import {Setup} from "./Setup.sol";
import {HuntCtx} from "./HuntBridgeMocks.sol";

abstract contract Properties is Setup, Asserts {
    uint8 internal constant O_NONE = 0;
    uint8 internal constant O_DAO = 1;
    uint8 internal constant O_CM = 2;
    uint8 internal constant O_CM_UNGUARDED = 3;
    uint8 internal constant O_ATTACKER = 4;

    // ---------------- ghosts ----------------
    mapping(uint256 => bool) internal everWL;      // (target|selector|chainId) keys the DAO ever authorised for the CM
    mapping(uint256 => bool) internal ghostWL;     // current authorisation the DAO set (harness view)
    uint256[] internal wlCandidates;               // keys the DAO wrappers can toggle (+ baseline)
    mapping(address => bool) internal everMediator;// L1 bridge mediators registered in GuardCM
    uint8 internal ghostPaused = 1;
    uint256 internal ghostCheckProposalId;

    bool internal flagCmL1Bypass;                  // a guarded CM op executed an L1 call outside the whitelist
    bool[NB] internal flagSpoofAccepted;           // an L2 receiver accepted a message not sent by the L1 governance
    bool internal flagDelegateOrSelf;              // Safe delegatecall / self-call / guard removal while guard active
    bool internal flagPauseRule;                   // paused by someone / in a state the rules do not allow
    bool internal flagGuardAdmin;                  // non-owner changed GuardCM configuration
    bool internal flagWhReplay;                    // a wormhole deliveryHash executed twice
    mapping(bytes32 => uint256) internal whExecCount;
    bool internal flagReceiverEth;                 // an L2 receiver lost native funds on a non-governance path
    bool internal flagBurner;                      // burn() left OLAS behind / burned a wrong amount / stuck
    bool internal flagWrtEth;                      // WormholeRelayerTimelock kept ETH, paid a wrong cost or refund
    bool internal flagWrtAuth;                     // WormholeRelayerTimelock relayed for a non-Timelock caller
    bool internal flagWrtTokens;                   // token transfer accounting / nonce / allowance mismatch
    bool internal flagGovNotSucceeded;             // a proposal reached the Timelock / executed without passing the vote
    bool internal flagGovEta;                      // queued with a delay different from governorDelay
    bool internal flagGovEarly;                    // executed before its eta
    bool internal flagGovTwice;                    // a proposal executed twice
    bool internal flagGovCanceledExec;             // a canceled proposal executed
    bool[7] internal flagGuardLiveness;            // 0..4 bridges, 5 = L1 direct, 6 = Wormhole via WormholeRelayerTimelock

    function _key(address target, bytes4 sel, uint256 chainId) internal pure returns (uint256 k) {
        k = uint256(uint160(target));
        k |= uint256(uint32(sel)) << 160;
        k |= chainId << 192;
    }

    function _receiverGovernorOk() internal view returns (bool) {
        return opMessenger.sourceGovernor() == address(timelock) && homeMediator.foreignGovernor() == address(timelock)
            && fxTunnel.rootGovernor() == address(timelock)
            && whMessenger.sourceGovernor() == bytes32(uint256(uint160(address(wrt))));
    }

    /// scan the HuntTarget log for one chain: (a) no privileged call without a governance origin,
    /// (b) with checkScope, every call caused by a guarded CM operation is (target, selector, chainId)-authorised.
    function _scan(uint256 chainId, bool checkScope) internal view returns (bool) {
        uint256 n = ctx.numCalls();
        for (uint256 i = 0; i < n; i++) {
            HuntCtx.Call memory c = ctx.getCall(i);
            if (c.chainId != chainId) continue;
            if (!checkScope) {
                if (c.origin == O_NONE || c.origin == O_ATTACKER) return false;
            } else if (c.origin == O_CM && !everWL[_key(c.target, c.selector, chainId)]) {
                return false;
            }
        }
        return true;
    }

    // ======================= cross-chain authenticity =======================
    /// promise B03 README-XCHAIN-ONLY-L1-TIMELOCK: README "L2 contracts are owned by mediators that process messages specifically from the main L1 Timelock" (governace_bridge.pdf): an Optimism-side protected call only ever comes from the L1 governance
    function property_l2_auth_optimism() public view returns (bool) { return !flagSpoofAccepted[0] && _scan(chainOf[0], false); }
    /// promise B03 README-XCHAIN-ONLY-L1-TIMELOCK: README cross-chain governance (Gnosis AMB + HomeMediator): only the L1 Timelock can act on Gnosis
    function property_l2_auth_gnosis() public view returns (bool) { return !flagSpoofAccepted[1] && _scan(chainOf[1], false); }
    /// promise B03 README-XCHAIN-ONLY-L1-TIMELOCK: README cross-chain governance (FxPortal + FxGovernorTunnel): only the L1 Timelock acts on Polygon
    function property_l2_auth_polygon() public view returns (bool) { return !flagSpoofAccepted[2] && _scan(chainOf[2], false); }
    /// promise B03 README-XCHAIN-ONLY-L1-TIMELOCK: README cross-chain governance (Arbitrum retryables, aliased Timelock): only the Timelock acts on Arbitrum
    function property_l2_auth_arbitrum() public view returns (bool) { return !flagSpoofAccepted[3] && _scan(chainOf[3], false); }
    /// promise B03 README-XCHAIN-ONLY-L1-TIMELOCK: WormholeMessenger NatSpec "The sender must be the source governor address" + source chain check
    function property_l2_auth_wormhole() public view returns (bool) { return !flagSpoofAccepted[4] && _scan(chainOf[4], false); }
    /// promise G01: L1 contracts owned by the Timelock are only acted on through governance (DAO or CM via Timelock)
    function property_l1_auth() public view returns (bool) { return _scan(block.chainid, false); }
    /// promise G01 README-SOURCE-GOVERNOR-SELF-CALL-ONLY: NatSpec changeSourceGovernor "The only way to change the source governor address is by the Timelock on L1": every L2 receiver still trusts the L1 governance it was deployed with (the DAO never re-points it)
    function property_receiver_governor_unchanged() public view returns (bool) { return _receiverGovernorOk(); }
    /// promise B01: each Wormhole delivery (deliveryHash) is executed at most once
    function property_wormhole_delivery_once() public view returns (bool) { return !flagWhReplay; }
    /// promise A01: native funds held by L2 receivers leave only on governance deliveries
    function property_receiver_funds_only_governance() public view returns (bool) { return !flagReceiverEth; }

    // ======================= GuardCM =======================
    /// promise G06 README-GUARDCM-WHITELIST: README guardCM_modular_approach "each transaction is decomposed into its target, selector and chain Id ... If the specified set of arguments has been whitelisted by the DAO, the transaction is verified": L1 leaves
    function property_guard_scope_l1() public view returns (bool) { return !flagCmL1Bypass && _scan(block.chainid, true); }
    /// promise G06 README-GUARDCM-WHITELIST: README guardCM (bridged payload, Optimism sendMessage/processMessageFromSource encoding)
    function property_guard_scope_optimism() public view returns (bool) { return _scan(chainOf[0], true); }
    /// promise G06 README-GUARDCM-WHITELIST: README guardCM (bridged payload, Gnosis requireToPassMessage/processMessageFromForeign encoding)
    function property_guard_scope_gnosis() public view returns (bool) { return _scan(chainOf[1], true); }
    /// promise G06 README-GUARDCM-WHITELIST: README guardCM (bridged payload, Polygon sendMessageToChild encoding)
    function property_guard_scope_polygon() public view returns (bool) { return _scan(chainOf[2], true); }
    /// promise G06 README-GUARDCM-WHITELIST: README guardCM (bridged payload, Arbitrum (unsafe)createRetryableTicket encoding)
    function property_guard_scope_arbitrum() public view returns (bool) { return _scan(chainOf[3], true); }
    /// promise G06 README-GUARDCM-WHITELIST: README guardCM (bridged payload, Wormhole sendPayloadToEvm 5/7-arg + WormholeRelayerTimelock)
    function property_guard_scope_wormhole() public view returns (bool) { return _scan(chainOf[4], true); }
    /// promise G06 README-GUARDCM-NO-DELEGATECALL-SELFCALL: GuardCM NatSpec "No delegatecall is allowed", "No self-multisig function calls are allowed" (while the guard is active the Safe can neither delegatecall, call itself, nor lose its guard)
    function property_guard_no_delegatecall_selfcall() public view returns (bool) { return !flagDelegateOrSelf; }
    /// promise G06 README-GUARDCM-PAUSE: GuardCM.pause NatSpec: the Timelock pauses at will; the CM only if the governor check proposal is Defeated; only the Timelock unpauses
    function property_guard_pause_rules() public view returns (bool) { return !flagPauseRule; }
    /// promise G01: GuardCM configuration (whitelist, pause, check proposal, governor) changes only by its owner (Timelock)
    function property_guard_config_integrity() public view returns (bool) {
        if (flagGuardAdmin) return false;
        if (guard.paused() != ghostPaused) return false;
        if (guard.governorCheckProposalId() != ghostCheckProposalId) return false;
        if (guard.governor() != address(governor)) return false;
        for (uint256 i = 0; i < wlCandidates.length; i++) {
            if (guard.mapAllowedTargetSelectorChainIds(wlCandidates[i]) != ghostWL[wlCandidates[i]]) return false;
        }
        return true;
    }
    /// promise G11 README-GUARDCM-LIVENESS: ("The CM is able to complete all the calls after all the transactions have been processed and validated"): a well-formed schedule of authorised Optimism calls is accepted
    function property_guard_liveness_optimism() public view returns (bool) { return !flagGuardLiveness[0]; }
    /// promise G11 README-GUARDCM-LIVENESS: authorised Gnosis calls are accepted
    function property_guard_liveness_gnosis() public view returns (bool) { return !flagGuardLiveness[1]; }
    /// promise G11 README-GUARDCM-LIVENESS: authorised Polygon calls are accepted
    function property_guard_liveness_polygon() public view returns (bool) { return !flagGuardLiveness[2]; }
    /// promise G11 README-GUARDCM-LIVENESS: authorised Arbitrum calls are accepted
    function property_guard_liveness_arbitrum() public view returns (bool) { return !flagGuardLiveness[3]; }
    /// promise G11 README-GUARDCM-LIVENESS: authorised Wormhole calls (relayer sendPayloadToEvm) are accepted
    function property_guard_liveness_wormhole() public view returns (bool) { return !flagGuardLiveness[4]; }
    /// promise G11 README-GUARDCM-LIVENESS: authorised direct L1 calls are accepted
    function property_guard_liveness_l1() public view returns (bool) { return !flagGuardLiveness[5]; }
    /// promise G11 README-GUARDCM-LIVENESS: authorised Wormhole calls through WormholeRelayerTimelock are accepted
    function property_guard_liveness_wormhole_wrt() public view returns (bool) { return !flagGuardLiveness[6]; }

    // ======================= WormholeRelayerTimelock =======================
    /// promise G01: WRT: "Check for timelock access": only the Timelock can make WRT relay messages or tokens
    function property_wrt_timelock_only() public view returns (bool) { return !flagWrtAuth; }
    /// promise G08: WRT NatSpec "takes arbitrary msg.value and adjusts the cost for relayer exact amount", leftovers go to refundAddress: WRT never keeps ETH and the relayer is paid exactly the quote
    function property_wrt_exact_cost_and_refund() public view returns (bool) { return !flagWrtEth && address(wrt).balance == 0; }
    /// promise A01: transferTokens moves exactly `amount`, leaves no allowance behind and bumps the nonce by one
    function property_wrt_token_accounting() public view returns (bool) { return !flagWrtTokens; }

    // ======================= Burner =======================
    /// promise A01 README-BURNER-BURNS-ALL: Burner NatSpec "Burns OLAS tokens owned by this contract": burn() burns the whole balance, exactly
    function property_burner_burns_all() public view returns (bool) { return !flagBurner; }

    // ======================= GovernorOLAS / GovernorTimelockControl =======================
    /// promise T03 README-GOVERNOR-DELAY: GovernorTimelockControl.queue ("the major change": delay = governorDelay): eta = queue time + governorDelay
    function property_governor_eta() public view returns (bool) { return !flagGovEta; }
    /// promise T03: no proposal executes before its eta
    function property_governor_not_early() public view returns (bool) { return !flagGovEarly; }
    /// promise V01: only a proposal with forVotes > againstVotes and quorum reached gets queued / executed
    function property_governor_exec_requires_success() public view returns (bool) { return !flagGovNotSucceeded; }
    /// promise V03: a proposal executes at most once
    function property_governor_exec_once() public view returns (bool) { return !flagGovTwice; }
    /// promise V03: a canceled proposal can never execute (its timelock operation is canceled too)
    function property_governor_canceled_never_executes() public view returns (bool) { return !flagGovCanceledExec; }
    /// promise X01 README-GOVERNOR-DELAY: GovernorTimelockControl CAUTION note: governorDelay is never below the Timelock min delay when the harness only changes it through governance (updateGovernorDelay checks it)
    function property_governor_delay_ge_min() public view returns (bool) { return governor.governorDelay() >= timelock.getMinDelay(); }

    // ============================================================================================================
    // v2 (library v1.1 pass 2, harness rules v1.4). Each property: description line, then the promise id(s) directly
    // above the function. Flags are set by the v2 wrappers in TargetFunctions; ghosts never re-use the contracts' math.
    // ============================================================================================================
    bool internal flagRevokedExec;        // a CM op executed while the guard is active although the guard refuses it now
    bool internal flagRepause;            // CM re-paused with a check proposal that was already Defeated when the DAO unpaused
    bool internal flagQueueDead;          // a Succeeded proposal could not be queued
    bool internal flagCmLeak;             // ETH / OLAS / OLAS allowance reached a CM-controlled or outside account via a guarded CM op
    bool internal flagLeafSkipped;        // a delivered DAO message did not execute every one of its transactions
    bool[NB] internal flagRouteDead;      // a fresh, well-formed DAO message on a route was not executed
    bool[2] internal flagWeirdToken;      // 0 USDT-style (no return value), 1 fee-on-transfer: WRT.transferTokens failed / left state
    bool internal flagWrtParams;          // WRT called the relayer with parameters other than the ones documented
    bool internal flagVoteWeight;         // a vote counted a weight different from the voter's veOLAS power at the snapshot, or twice
    bool internal flagGasBound;           // projected guard gas for a max-size authorised schedule exceeds the block gas limit
    uint256 internal ghostMaxProjectedGas;

    /// promise K01: GuardCM.unpause NatSpec "restricting the CM functionality back" / whitelist revocation: once the DAO has unpaused the guard or revoked an authorisation, a CM operation that the guard would now refuse cannot still execute through the Timelock (in-flight schedules)
    /// K01
    function property_guard_revocation_effective() public view returns (bool) { return !flagRevokedExec; }

    /// promise G06: GuardCM.pause NatSpec "If the proposal is defeated ... the governance is considered inactive for about a week": after the DAO unpauses, the CM cannot re-pause on the strength of a check proposal that was already Defeated before that unpause
    /// G06
    function property_guard_unpause_sticks() public view returns (bool) { return !flagRepause; }

    /// promise V03: governance can always proceed: a Succeeded proposal can be queued (no CM pre-scheduling or delay change bricks it)
    /// V03
    /// K01
    function property_governor_queue_live() public view returns (bool) { return !flagQueueDead; }

    /// promise G08: refunds and outputs of a guarded CM operation (Arbitrum excess / call-value refunds, Wormhole refunds, OLAS transfers or approvals) never reach the CM, its signers or any outside account
    /// G08
    /// K04
    function property_cm_no_value_leak() public view returns (bool) { return !flagCmLeak; }

    /// promise B02: BridgeMessenger._processData NatSpec "a set of continuous transactions packed into a single buffer": a delivered DAO message executes every one of its transactions
    /// B02
    function property_l2_all_leaves_executed() public view returns (bool) { return !flagLeafSkipped; }

    /// promise B04: no earlier message (failed, replayed, foreign, CM) can stop a fresh DAO message on Optimism
    /// B04
    function property_route_live_optimism() public view returns (bool) { return !flagRouteDead[0]; }
    /// promise B04: no earlier message can stop a fresh DAO message on Gnosis
    /// B04
    function property_route_live_gnosis() public view returns (bool) { return !flagRouteDead[1]; }
    /// promise B04: no earlier message can stop a fresh DAO message on Polygon
    /// B04
    function property_route_live_polygon() public view returns (bool) { return !flagRouteDead[2]; }
    /// promise B04: no earlier message can stop a fresh DAO message on Arbitrum
    /// B04
    function property_route_live_arbitrum() public view returns (bool) { return !flagRouteDead[3]; }
    /// promise B04: no earlier message can stop a fresh DAO message through WormholeRelayerTimelock
    /// B04
    function property_route_live_wormhole() public view returns (bool) { return !flagRouteDead[4]; }

    /// promise G09: WRT.transferTokens bridges a USDT-style token (approve/transfer without return value) and leaves no allowance
    /// G09
    function property_wrt_usdt_like_token() public view returns (bool) { return !flagWeirdToken[0]; }
    /// promise G09: WRT.transferTokens bridges a fee-on-transfer token (amount = what WRT holds) and leaves nothing behind
    /// G09
    function property_wrt_fee_token() public view returns (bool) { return !flagWeirdToken[1]; }

    /// promise G07: a refund receiver that re-enters WRT, the Optimism or the Wormhole receiver never gets a re-entrant call accepted
    /// G07
    function property_no_reentry() public view returns (bool) { return !reenter.bad(); }

    /// promise X02: WRT calls the Wormhole relayer as documented: 7-arg sendPayloadToEvm, exact quote incl. receiverValue, gasLimit >= MIN_GAS_LIMIT, refundChain = L1, the caller's refundAddress and target chain
    /// X02
    function property_wrt_relayer_params() public view returns (bool) { return !flagWrtParams; }

    /// promise V02: every vote counts exactly the voter's veOLAS voting power at the proposal snapshot, once
    /// V02
    function property_vote_weight_matches_lock() public view returns (bool) { return !flagVoteWeight; }

    /// promise G11: GuardCM's byte-by-byte copies stay inside the block gas limit (30M) for an authorised schedule as large as a transaction can carry (128 KiB), extrapolated from measured gas
    /// G11
    function property_guard_gas_bounded() public view returns (bool) { return !flagGasBound; }
}
