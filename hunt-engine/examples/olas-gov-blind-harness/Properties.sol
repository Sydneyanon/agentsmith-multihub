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
}
