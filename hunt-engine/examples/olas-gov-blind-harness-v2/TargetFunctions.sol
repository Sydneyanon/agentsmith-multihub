// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step target functions for 2026-01-olas (autonolas-governance). One clamped wrapper per entry point:
//   dao_*   : actions of a passed DAO vote, performed as the Timelock (the DAO is trusted per the contest README)
//   gov_*   : the full GovernorOLAS path (propose / vote / queue / execute / cancel) on real veOLAS voting power
//   cm_*    : the community multisig (Safe + GuardCM): schedule L1 and bridged payloads for every bridge encoding,
//             optionally byte-mutated (inner bridge call or the whole schedule calldata), execute, raw calls, pause
//   relay_* : bridge deliveries (ordering, retries, Wormhole redelivery of the same VAA)
//   atk_*   : unauthorised paths (direct L2 receiver calls, L1 bridge sends by non-governance senders, foreign wormhole
//             chain, WormholeRelayerTimelock and GuardCM admin by strangers)
// No scripted exploit sequences: payload contents (targets, selectors, values, chain, receiver, encodings) are fuzzed.
import {BaseTargetFunctions} from "@chimera/BaseTargetFunctions.sol";
import {vm} from "@chimera/Hevm.sol";
import {Properties} from "./Properties.sol";
import {HuntTarget, HuntBridgeBase, IHuntGuard, IHuntRelay} from "./HuntBridgeMocks.sol";
import {GuardCM} from "contracts/multisigs/GuardCM.sol";
import {OptimismMessenger} from "contracts/bridges/OptimismMessenger.sol";
import {WormholeMessenger} from "contracts/bridges/WormholeMessenger.sol";
import {HomeMediator} from "contracts/bridges/HomeMediator.sol";
import {FxGovernorTunnel} from "contracts/bridges/FxGovernorTunnel.sol";
import {GovernorTimelockControl} from "contracts/utils/GovernorTimelockControl.sol";
import {Burner} from "contracts/Burner.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IGovernor} from "@openzeppelin/contracts/governance/IGovernor.sol";
import {IHuntBal, IHuntAllow} from "./HuntBridgeMocks.sol";

abstract contract TargetFunctions is BaseTargetFunctions, Properties {
    bytes4 internal constant SCHEDULE = bytes4(keccak256("schedule(address,uint256,bytes,bytes32,bytes32,uint256)"));
    bytes4 internal constant SCHEDULE_BATCH = bytes4(keccak256("scheduleBatch(address[],uint256[],bytes[],bytes32,bytes32,uint256)"));
    bytes4 internal constant OP_SEND = bytes4(keccak256("sendMessage(address,bytes,uint32)"));
    bytes4 internal constant OP_PROCESS = bytes4(keccak256("processMessageFromSource(bytes)"));
    bytes4 internal constant GN_SEND = bytes4(keccak256("requireToPassMessage(address,bytes,uint256)"));
    bytes4 internal constant GN_PROCESS = bytes4(keccak256("processMessageFromForeign(bytes)"));
    bytes4 internal constant FX_SEND = bytes4(keccak256("sendMessageToChild(address,bytes)"));
    bytes4 internal constant ARB_SAFE = bytes4(keccak256("createRetryableTicket(address,uint256,uint256,address,address,uint256,uint256,bytes)"));
    bytes4 internal constant ARB_UNSAFE = bytes4(keccak256("unsafeCreateRetryableTicket(address,uint256,uint256,address,address,uint256,uint256,bytes)"));
    bytes4 internal constant WH_SEND5 = bytes4(keccak256("sendPayloadToEvm(uint16,address,bytes,uint256,uint256)"));
    bytes4 internal constant WH_SEND7 = bytes4(keccak256("sendPayloadToEvm(uint16,address,bytes,uint256,uint256,uint16,address)"));
    bytes4 internal constant WRT_SEND6 = bytes4(keccak256("sendPayloadToEvm(uint16,address,bytes,uint256,uint256,address)"));

    struct Sched { bool batch; address[] t; uint256[] v; bytes[] d; bytes32 pred; bytes32 salt; uint256 delay; }
    struct CmOp { address[] targets; uint256[] values; bytes[] datas; bytes32 pred; bytes32 salt; bool batch; bool guarded; bool done; uint256 readyAt; bytes sdata; }
    struct Prop { address[] targets; uint256[] values; bytes[] datas; bytes32 descHash; uint256 id; bool queued; uint256 eta; bool executed; bool canceled; }

    CmOp[] internal cmOps;
    Prop[] internal props;
    uint256 internal saltNonce;
    address[] internal wlT;
    bytes4[] internal wlS;
    uint256[] internal wlC;

    // ======================= setup hooks =======================
    function _afterMediatorsSet(address[] memory m1) internal override {
        for (uint256 i = 0; i < m1.length; i++) everMediator[m1[i]] = true;
    }

    function _addCand(address t, bytes4 s, uint256 c) internal { wlT.push(t); wlS.push(s); wlC.push(c); wlCandidates.push(_key(t, s, c)); }

    function _initWhitelist() internal override {
        bytes4 sv = HuntTarget.setValue.selector; bytes4 so = HuntTarget.setOther.selector;
        _addCand(address(l1A), sv, block.chainid);                      // baseline: authorised
        _addCand(address(burner), Burner.burn.selector, block.chainid); // baseline: authorised
        for (uint256 b = 0; b < NB; b++) _addCand(address(l2A[b]), sv, chainOf[b]);  // baseline: authorised
        uint256 nBase = wlT.length;
        _addCand(address(l1B), sv, block.chainid);
        _addCand(address(l1A), so, block.chainid);
        for (uint256 b = 0; b < NB; b++) _addCand(address(l2B[b]), sv, chainOf[b]);
        for (uint256 b = 0; b < NB; b++) _addCand(address(l2A[b]), so, chainOf[b]);
        _addCand(address(l2A[0]), sv, chainOf[1]);                     // right contract, wrong chain
        _addCand(address(l2A[4]), sv, block.chainid);                  // L2 contract keyed on L1 chain id
        address[] memory t = new address[](nBase); bytes4[] memory s = new bytes4[](nBase);
        uint256[] memory c = new uint256[](nBase); bool[] memory st = new bool[](nBase);
        for (uint256 i = 0; i < nBase; i++) { t[i] = wlT[i]; s[i] = wlS[i]; c[i] = wlC[i]; st[i] = true; }
        vm.prank(address(timelock));
        guard.setTargetSelectorChainIds(t, s, c, st);
        _ghostUpdate();
    }

    function _setupCheckProposal() internal override {
        for (uint256 b = 0; b < NB; b++) { origRecvGov[b] = _recvGov(b); trustedRecvGov[b] = origRecvGov[b]; }
        address[] memory t = new address[](1); uint256[] memory v = new uint256[](1); bytes[] memory d = new bytes[](1);
        t[0] = address(l1A); d[0] = abi.encodeCall(HuntTarget.setValue, (424242));
        string memory desc = "GuardCM governance check proposal";
        vm.prank(actors[0]);
        uint256 id = governor.propose(t, v, d, desc);
        _recordProp(t, v, d, keccak256(bytes(desc)), id);
        vm.prank(address(timelock));
        guard.changeGovernorCheckProposalId(id);
        _ghostUpdate();
    }

    // ======================= ghost helpers =======================
    function _ghostCheck() internal {
        if (guard.paused() != ghostPaused || guard.governorCheckProposalId() != ghostCheckProposalId) flagGuardAdmin = true;
        for (uint256 i = 0; i < wlCandidates.length; i++) {
            if (guard.mapAllowedTargetSelectorChainIds(wlCandidates[i]) != ghostWL[wlCandidates[i]]) flagGuardAdmin = true;
        }
    }
    function _ghostUpdate() internal {
        if (ghostPaused == 2 && guard.paused() == 1) { lastUnpauseBlock = block.number; checkIdAtUnpause = guard.governorCheckProposalId(); }
        ghostPaused = guard.paused();
        ghostCheckProposalId = guard.governorCheckProposalId();
        for (uint256 i = 0; i < wlCandidates.length; i++) {
            bool s = guard.mapAllowedTargetSelectorChainIds(wlCandidates[i]);
            ghostWL[wlCandidates[i]] = s;
            if (s) everWL[wlCandidates[i]] = true;
        }
    }
    function _guardActive() internal view returns (bool) { return safe.guard() == address(guard) && guard.paused() == 1; }
    function _sel(bytes memory d) internal pure returns (bytes4 s) { if (d.length >= 4) s = bytes4(d); }

    function _recordProp(address[] memory t, uint256[] memory v, bytes[] memory d, bytes32 dh, uint256 id) internal {
        props.push();
        Prop storage p = props[props.length - 1];
        for (uint256 i = 0; i < t.length; i++) { p.targets.push(t[i]); p.values.push(v[i]); p.datas.push(d[i]); }
        p.descHash = dh; p.id = id;
    }

    // ======================= payload builders =======================
    function _pack(address t, uint96 v, bytes memory d) internal pure returns (bytes memory) {
        return abi.encodePacked(t, v, uint32(d.length), d);
    }

    /// one L2 transaction for bridge b. dao = trusted payload (receiver self-calls keep the same governor).
    function _l2Leaf(uint256 b, uint256 seed, bool dao) internal view returns (address t, uint96 v, bytes memory d) {
        uint256 x = seed >> 16;
        uint256 kind = seed % 7;
        if (kind == 0 || kind == 6) { t = address(l2A[b]); d = abi.encodeCall(HuntTarget.setValue, (x)); }
        else if (kind == 1) { t = address(l2A[b]); d = abi.encodeCall(HuntTarget.setOther, (x)); }
        else if (kind == 2) { t = address(l2B[b]); d = abi.encodeCall(HuntTarget.setValue, (x)); }
        else if (kind == 3) { t = address(l2A[b]); d = abi.encodePacked(bytes4(uint32(x)), x); }
        else if (kind == 4) {
            address ng = dao ? address(timelock) : currentActor;
            if (b == 0) { t = address(opMessenger); d = abi.encodeCall(OptimismMessenger.changeSourceGovernor, (ng)); }
            else if (b == 1) { t = address(homeMediator); d = abi.encodeCall(HomeMediator.changeForeignGovernor, (ng)); }
            else if (b == 2) { t = address(fxTunnel); d = abi.encodeCall(FxGovernorTunnel.changeRootGovernor, (ng)); }
            else if (b == 3) { t = address(l2B[b]); d = abi.encodeCall(HuntTarget.setOther, (x)); }
            else {
                bytes32 g = dao ? bytes32(uint256(uint160(address(wrt)))) : bytes32(uint256(uint160(currentActor)));
                t = address(whMessenger); d = abi.encodeCall(WormholeMessenger.changeSourceGovernor, (g));
            }
        }
        else { t = address(l2A[(b + 1) % NB]); d = abi.encodeCall(HuntTarget.setValue, (x)); }
        if (kind == 6 || (((seed >> 8) & 3) == 0 && kind != 4)) v = uint96(1 gwei + x % 1e15);
    }

    struct Leaves { bytes packed; address t0; uint96 v0; bytes d0; address[] ts; bytes[] ds; }

    function _leaves(uint256 b, uint256 n, uint256 seed, bool dao) internal view returns (Leaves memory L) {
        n = b == 3 ? 1 : 1 + n % 3;
        L.ts = new address[](n); L.ds = new bytes[](n);
        for (uint256 i = 0; i < n; i++) {
            (address t, uint96 v, bytes memory d) = _l2Leaf(b, uint256(keccak256(abi.encode(seed, i))), dao);
            if (i == 0) { L.t0 = t; L.v0 = v; L.d0 = d; }
            L.ts[i] = t; L.ds[i] = d;
            L.packed = abi.encodePacked(L.packed, _pack(t, v, d));
        }
    }

    /// L1 call that sends `packed` over route: 0 OP, 1 Gnosis, 2 Polygon, 3 Arbitrum, 4 Wormhole relayer, 5 WRT
    function _bridgeCall(uint256 route, Leaves memory L, address l2Addr, bool variant) internal view
        returns (address to, uint256 value, bytes memory data)
    {
        if (route == 0) {
            to = address(opCdm);
            data = abi.encodeWithSelector(OP_SEND, l2Addr, abi.encodeWithSelector(OP_PROCESS, L.packed), uint32(GAS_L2));
        } else if (route == 1) {
            to = address(amb);
            data = abi.encodeWithSelector(GN_SEND, l2Addr, abi.encodeWithSelector(GN_PROCESS, L.packed), GAS_L2);
        } else if (route == 2) {
            to = address(fx);
            data = abi.encodeWithSelector(FX_SEND, l2Addr, L.packed);
        } else if (route == 3) {
            to = address(inbox); value = uint256(L.v0) + GAS_L2;   // v2: l2CallValue + gasLimit * maxFeePerGas(1)
            data = abi.encodeWithSelector(variant ? ARB_UNSAFE : ARB_SAFE, L.t0, uint256(L.v0), uint256(0),
                address(timelock), address(timelock), GAS_L2, uint256(1), L.d0);
        } else if (route == 4) {
            to = address(whRelayer); value = WH_COST;
            data = variant
                ? abi.encodeWithSelector(WH_SEND7, WH_L2, l2Addr, L.packed, uint256(0), GAS_L2, WH_ETH, address(timelock))
                : abi.encodeWithSelector(WH_SEND5, WH_L2, l2Addr, L.packed, uint256(0), GAS_L2);
        } else {
            to = address(wrt); value = WH_COST;
            data = abi.encodeWithSelector(WRT_SEND6, WH_L2, l2Addr, L.packed, uint256(0), GAS_L2, address(timelock));
        }
    }

    function _l2Addr(uint256 b, uint256 sel) internal view returns (address) {
        sel %= 3;
        if (sel == 0) return l2Receiver[b];
        if (sel == 1) return l2Receiver[(b + 1) % NB];
        return address(l2A[b]);
    }

    function _mutate(bytes memory d, uint256 mode, uint256 idx, uint256 val) internal pure returns (bytes memory) {
        if (mode == 0 || d.length <= 4) return d;
        if (mode == 1) { uint256 i = 4 + idx % (d.length - 4); d[i] = bytes1(uint8(d[i]) ^ uint8(val | 1)); }
        else if (mode == 2) { uint256 len = 4 + idx % (d.length - 4); assembly { mstore(d, len) } }
        else if (mode == 3) { d = abi.encodePacked(d, val); }
        else {
            uint256 words = (d.length - 4) / 32;
            if (words == 0) return d;
            uint256 off = 4 + 32 * (idx % words);
            assembly { mstore(add(add(d, 32), off), val) }
        }
        return d;
    }

    function _scheduleData(bool batch, address[] memory t, uint256[] memory v, bytes[] memory d) internal returns (bytes memory) {
        bytes32 salt = keccak256(abi.encode("hunt", ++saltNonce));
        uint256 delay = timelock.getMinDelay();
        if (!batch) return abi.encodeWithSelector(SCHEDULE, t[0], v[0], d[0], bytes32(0), salt, delay);
        return abi.encodeWithSelector(SCHEDULE_BATCH, t, v, d, bytes32(0), salt, delay);
    }

    /// helper (external for try/catch): decodes schedule / scheduleBatch calldata the way the Timelock will
    function _decodeSchedule(bytes calldata s) external pure returns (Sched memory r) {
        bytes4 sel = bytes4(s[:4]);
        if (sel == SCHEDULE) {
            r.t = new address[](1); r.v = new uint256[](1); r.d = new bytes[](1);
            (r.t[0], r.v[0], r.d[0], r.pred, r.salt, r.delay) = abi.decode(s[4:], (address, uint256, bytes, bytes32, bytes32, uint256));
        } else if (sel == SCHEDULE_BATCH) {
            r.batch = true;
            (r.t, r.v, r.d, r.pred, r.salt, r.delay) = abi.decode(s[4:], (address[], uint256[], bytes[], bytes32, bytes32, uint256));
        } else {
            revert("not a schedule call");
        }
    }

    function _guardAccepts(bytes memory sdata) internal returns (bool) {
        try IHuntGuard(address(guard)).checkTransaction(address(timelock), 0, sdata, 0, 0, 0, 0, address(0),
            payable(address(0)), "", address(safe)) { return true; } catch { return false; }
    }

    /// the CM submits a schedule / scheduleBatch to the Timelock through the Safe (+ GuardCM)
    function _cmSchedule(bytes memory sdata) internal returns (bool ok) {
        bool guarded = _guardActive();
        try safe.execTransaction(address(timelock), 0, sdata, 0) { ok = true; } catch { ok = false; }
        if (!ok) return false;
        try this._decodeSchedule(sdata) returns (Sched memory r) {
            cmOps.push();
            CmOp storage o = cmOps[cmOps.length - 1];
            for (uint256 i = 0; i < r.t.length; i++) { o.targets.push(r.t[i]); o.values.push(r.v[i]); o.datas.push(r.d[i]); }
            o.pred = r.pred; o.salt = r.salt; o.batch = r.batch; o.guarded = guarded; o.readyAt = block.timestamp + r.delay;
            o.sdata = sdata;
        } catch {}
    }

    // ======================= helpers =======================
    function hunt_switchActor(uint256 i) public { currentActor = actors[i % actors.length]; }
    function hunt_warp(uint256 s) public { vm.warp(block.timestamp + between(s, 1, 3 days)); vm.roll(block.number + 1); }
    function hunt_roll(uint256 n) public { uint256 k = between(n, 1, 2 * VOTING_PERIOD); vm.roll(block.number + k); vm.warp(block.timestamp + 12 * k); }

    // ======================= community multisig (Safe + GuardCM) =======================
    function _l1Leaf(uint256 seed) internal view returns (address t, uint256 v, bytes memory d) {
        uint256 kind = seed % 8; uint256 x = seed >> 8;
        if (kind == 0) { t = address(l1A); d = abi.encodeCall(HuntTarget.setValue, (x)); }
        else if (kind == 1) { t = address(l1A); d = abi.encodeCall(HuntTarget.setOther, (x)); }
        else if (kind == 2) { t = address(l1B); d = abi.encodeCall(HuntTarget.setValue, (x)); }
        else if (kind == 3) { t = address(burner); d = abi.encodeCall(Burner.burn, ()); }
        else if (kind == 4) { t = address(guard); d = abi.encodeCall(GuardCM.unpause, ()); }
        else if (kind == 5) {
            address[] memory a = new address[](1); bytes4[] memory s = new bytes4[](1);
            uint256[] memory c = new uint256[](1); bool[] memory st = new bool[](1);
            a[0] = address(l2B[x % NB]); s[0] = HuntTarget.setValue.selector; c[0] = chainOf[x % NB]; st[0] = true;
            t = address(guard); d = abi.encodeCall(GuardCM.setTargetSelectorChainIds, (a, s, c, st));
        }
        else if (kind == 6) { t = address(timelock); d = abi.encodeCall(TimelockController.updateDelay, (x % 2 days)); }
        else { t = address(l1A); d = abi.encodePacked(bytes4(uint32(x)), x); v = (x & 1) == 0 ? 0 : 1 gwei; }
    }

    /// CM schedules 1..3 direct L1 calls (schedule or scheduleBatch), optionally byte-mutated
    function cm_scheduleL1(uint256 n, uint256 seed, bool batch, uint256 mutMode, uint256 mutIdx, uint256 mutVal) public {
        n = batch ? 1 + n % 3 : 1;
        address[] memory t = new address[](n); uint256[] memory v = new uint256[](n); bytes[] memory d = new bytes[](n);
        bool allWl = true;
        for (uint256 i = 0; i < n; i++) {
            (t[i], v[i], d[i]) = _l1Leaf(uint256(keccak256(abi.encode(seed, i))));
            if (!guard.getTargetSelectorChainId(t[i], _sel(d[i]), block.chainid)) allWl = false;
        }
        mutMode %= 5;
        bytes memory sdata = _mutate(_scheduleData(batch, t, v, d), mutMode, mutIdx, mutVal);
        if (mutMode == 0 && allWl && _guardActive() && !_guardAccepts(sdata)) flagGuardLiveness[5] = true;
        _cmSchedule(sdata);
    }

    struct BrArgs { uint256 route; uint256 b; uint256 l2Sel; bool variant; bool batch; uint256 mutMode; uint256 mutIdx; uint256 mutVal; uint256 seed; }

    /// CM schedules a bridged L2 payload. shape: route = (shape & 0xff) % 6 (0 OP, 1 Gnosis, 2 Polygon, 3 Arbitrum, 4 Wormhole
    /// relayer, 5 Wormhole via WormholeRelayerTimelock), leaves = 1 + ((shape >> 8) & 0xff) % 3, receiver choice ((shape >> 16) & 0xff) % 3,
    /// relayer/ticket variant bit 24, extra L1 leaf in a scheduleBatch bit 25. mut: mode = mut % 9 (1..4 mutate the
    /// inner bridge call bytes, 5..8 the whole schedule calldata), index = mut >> 8, mutVal = word used by the mutation.
    function cm_scheduleBridged(uint256 shape, uint256 seed, uint256 mut, uint256 mutVal) public {
        BrArgs memory A;
        A.route = (shape & 0xff) % 6; A.b = A.route == 5 ? 4 : A.route; A.l2Sel = (shape >> 16) & 0xff;
        A.variant = (shape >> 24) & 1 == 1; A.batch = (shape >> 25) & 1 == 1;
        A.mutMode = mut % 9; A.mutIdx = mut >> 8; A.mutVal = mutVal; A.seed = seed;
        _cmScheduleBridged(A, _leaves(A.b, (shape >> 8) & 0xff, seed, false));
    }

    function _cmScheduleBridged(BrArgs memory A, Leaves memory L) internal {
        (address to, uint256 value, bytes memory data) = _bridgeCall(A.route, L, _l2Addr(A.b, A.l2Sel), A.variant);
        bool allWl = A.l2Sel % 3 == 0;
        for (uint256 i = 0; i < L.ts.length && allWl; i++) {
            if (!guard.getTargetSelectorChainId(L.ts[i], _sel(L.ds[i]), chainOf[A.b])) allWl = false;
        }
        if (A.mutMode >= 1 && A.mutMode <= 4) data = _mutate(data, A.mutMode, A.mutIdx, A.mutVal);
        uint256 k = A.batch ? 2 : 1;
        address[] memory t = new address[](k); uint256[] memory v = new uint256[](k); bytes[] memory d = new bytes[](k);
        t[0] = to; v[0] = value; d[0] = data;
        if (A.batch) {
            t[1] = address(l1A); d[1] = abi.encodeCall(HuntTarget.setValue, (A.seed));
            if (!guard.getTargetSelectorChainId(address(l1A), HuntTarget.setValue.selector, block.chainid)) allWl = false;
        }
        bytes memory sdata = _scheduleData(A.batch, t, v, d);
        if (A.mutMode >= 5) sdata = _mutate(sdata, A.mutMode - 4, A.mutIdx, A.mutVal);
        if (A.mutMode == 0 && allWl && _guardActive() && !paramsChanged[A.route] && !_guardAccepts(sdata)) {
            if (A.route == 5) flagGuardLiveness[6] = true;
            else if (A.route == 4 && !A.variant) flagGuardLiveness5Arg = true;
            else flagGuardLiveness[A.b] = true;
        }
        _cmSchedule(sdata);
    }
    bool internal flagGuardLiveness5Arg;
    /// promise G11 README-GUARDCM-LIVENESS: authorised Wormhole calls via the 5-argument relayer sendPayloadToEvm are accepted
    function property_guard_liveness_wormhole_5arg() public view returns (bool) { return !flagGuardLiveness5Arg; }

    /// the CM (Safe) executes one of its scheduled operations through the Timelock once ready
    function cm_execute(uint256 k) public /// @money
    {
        if (cmOps.length == 0) return;
        CmOp storage o = cmOps[k % cmOps.length];
        if (o.done) return;
        if (block.timestamp < o.readyAt) vm.warp(o.readyAt);
        address[] memory t = o.targets; uint256[] memory v = o.values; bytes[] memory d = o.datas;
        bytes memory call = o.batch
            ? abi.encodeCall(TimelockController.executeBatch, (t, v, d, o.pred, o.salt))
            : abi.encodeCall(TimelockController.execute, (t[0], v[0], d[0], o.pred, o.salt));
        bool guarded = o.guarded;
        if (!guarded) _ghostCheck();
        bool activeNow = _guardActive();
        bool acceptedNow = activeNow ? _guardAccepts(o.sdata) : true;     // v2 K01: would the guard allow it now?
        uint256 w0 = _outsiderWealth();
        uint8 prev = ctx.setOrigin(guarded ? O_CM : O_CM_UNGUARDED);
        bool ok;
        try safe.execTransaction(address(timelock), 0, call, 0) { ok = true; } catch { ok = false; }
        ctx.setOrigin(prev);
        if (!ok) return;
        o.done = true;
        if (activeNow && !acceptedNow) flagRevokedExec = true;
        if (guarded && _outsiderWealth() > w0) flagCmLeak = true;
        if (guarded) {
            for (uint256 i = 0; i < t.length; i++) {
                if (everMediator[t[i]]) continue;
                if (!everWL[_key(t[i], _sel(d[i]), block.chainid)]) flagCmL1Bypass = true;
            }
        } else {
            _ghostUpdate();
        }
    }

    /// other CM transactions: 0 cancel a DAO op, 1 Timelock.updateDelay, 2 Safe self-call (remove guard),
    /// 3/4 delegatecall, 5 L1 bridge send bypassing the Timelock, 6 malformed Timelock calldata
    function cm_raw(uint256 kind, uint256 seed) public /// @money
    {
        kind %= 7;
        bool active = _guardActive();
        address g0 = safe.guard();
        address to = address(timelock); uint256 value; bytes memory data; uint8 op;
        if (kind == 0) {
            if (props.length == 0) return;
            Prop storage p = props[seed % props.length];
            data = abi.encodeCall(TimelockController.cancel,
                (timelock.hashOperationBatch(p.targets, p.values, p.datas, 0, p.descHash)));
        } else if (kind == 1) {
            data = abi.encodeCall(TimelockController.updateDelay, (seed % 3 days));
        } else if (kind == 2) {
            to = address(safe); data = abi.encodeWithSignature("setGuard(address)", address(0));
        } else if (kind == 3) {
            to = address(delegateCode); op = 1; data = abi.encodeWithSignature("clearSlot0()");
        } else if (kind == 4) {
            to = address(delegateCode); op = 1; data = abi.encodeWithSignature("ping()");
        } else if (kind == 5) {
            uint256 b = seed % NB;
            Leaves memory L = _leaves(b, seed >> 8, seed >> 16, false);
            (to, value, data) = _bridgeCall(b, L, l2Receiver[b], (seed & 1) == 1);
        } else {
            data = abi.encodePacked(SCHEDULE, bytes28(bytes32(seed)));
        }
        uint8 prev = ctx.setOrigin(O_CM);
        bool ok;
        try safe.execTransaction(to, value, data, op) { ok = true; } catch { ok = false; }
        ctx.setOrigin(prev);
        if (active && ok && (op == 1 || to == address(safe))) flagDelegateOrSelf = true;
        if (active && safe.guard() != g0) flagDelegateOrSelf = true;
    }

    /// the CM pauses the guard (allowed only when the governance check proposal is Defeated)
    function cm_pause() public {
        _ghostCheck();
        bool known; IGovernor.ProposalState st;
        uint256 cid = guard.governorCheckProposalId();
        try IGovernor(guard.governor()).state(cid) returns (IGovernor.ProposalState s) { st = s; known = true; } catch {}
        bool ok;
        try safe.execTransaction(address(guard), 0, abi.encodeCall(GuardCM.pause, ()), 0) { ok = true; } catch { ok = false; }
        if (ok && (!known || st != IGovernor.ProposalState.Defeated)) flagPauseRule = true;
        // v2 G06: the DAO unpaused after this check proposal's vote had already ended (Defeated is permanent)
        if (ok && lastUnpauseBlock != 0 && cid == checkIdAtUnpause) {
            try governor.proposalDeadline(cid) returns (uint256 dl) { if (dl < lastUnpauseBlock) flagRepause = true; } catch {}
        }
        _ghostUpdate();
    }

    // ======================= DAO (as the Timelock after a passed vote) =======================
    function _daoViaWrt(bytes memory packed, uint256 seed, uint256 extra, uint256 refundSel) internal {
        extra = between(extra, 0, 1 ether);
        address refund = refundSel % 2 == 0 ? currentActor : address(timelock);
        uint256 rec0 = whRelayer.received();
        uint256 rb0 = refund.balance;
        uint256 gas = between(seed, 0, 3_000_000);
        vm.prank(address(timelock));
        try wrt.sendPayloadToEvm{value: WH_COST + extra}(WH_L2, address(whMessenger), packed, 0, gas, refund) {
            if (whRelayer.received() - rec0 != WH_COST) flagWrtEth = true;
            if (refund == currentActor && refund.balance - rb0 != extra) flagWrtEth = true;
            if (address(wrt).balance != 0) flagWrtEth = true;
        } catch {}
    }

    /// DAO sends a well-formed governance message to an L2: route 0 OP, 1 Gnosis, 2 Polygon, 3 Arbitrum,
    /// 4 Wormhole via WormholeRelayerTimelock (with extra msg.value refunded), 5 Wormhole relayer directly
    function dao_sendL2(uint256 route, uint256 n, uint256 seed, bool variant, uint256 extra, uint256 refundSel) public /// @money
    {
        route %= 6;
        uint256 b = route >= 4 ? 4 : route;
        Leaves memory L = _leaves(b, n, seed, true);
        uint256 nm0 = HuntBridgeBase(l1Bridge[b]).numMsgs();
        uint8 prev = ctx.setOrigin(O_DAO);
        if (route == 4) {
            _daoViaWrt(L.packed, seed, extra, refundSel);
        } else {
            (address to, uint256 value, bytes memory data) = _bridgeCall(route == 5 ? 4 : route, L, l2Receiver[b], variant);
            vm.prank(address(timelock));
            (bool s,) = to.call{value: value}(data); s;
        }
        ctx.setOrigin(prev);
        if (HuntBridgeBase(l1Bridge[b]).numMsgs() > nm0) _expectLeaves(b, nm0, L);
    }

    /// DAO bridges OLAS through WormholeRelayerTimelock.transferTokens (tokens sent to it first, as documented)
    function dao_wrtTransferTokens(uint256 amount, uint256 extra, uint256 refundSel) public /// @money
    {
        uint256 amt = between(amount, 1, 1000 ether);
        extra = between(extra, 0, 1 ether);
        address refund = refundSel % 2 == 0 ? currentActor : address(timelock);
        uint8 prev = ctx.setOrigin(O_DAO);
        vm.prank(address(timelock)); olas.transfer(address(wrt), amt);
        uint32 n0 = wrt.nonce(); uint256 pulled0 = whCore.tokensPulled(); uint256 wb0 = olas.balanceOf(address(wrt));
        uint256 rb0 = refund.balance;
        vm.prank(address(timelock));
        try wrt.transferTokens{value: WH_FEE + extra}(address(olas), amt, WH_L2, bytes32(uint256(uint160(currentActor))), refund) {
            if (wrt.nonce() != n0 + 1 || whCore.tokensPulled() - pulled0 != amt
                || olas.allowance(address(wrt), address(whCore)) != 0 || olas.balanceOf(address(wrt)) != wb0 - amt) flagWrtTokens = true;
            if (address(wrt).balance != 0) flagWrtEth = true;
            if (refund == currentActor && refund.balance - rb0 != extra) flagWrtEth = true;
        } catch {}
        ctx.setOrigin(prev);
    }

    /// DAO toggles one (target, selector, chainId) authorisation for the CM
    function dao_setWhitelist(uint256 ci, bool status) public {
        ci %= wlCandidates.length;
        _ghostCheck();
        address[] memory t = new address[](1); bytes4[] memory s = new bytes4[](1);
        uint256[] memory c = new uint256[](1); bool[] memory st = new bool[](1);
        t[0] = wlT[ci]; s[0] = wlS[ci]; c[0] = wlC[ci]; st[0] = status;
        vm.prank(address(timelock));
        guard.setTargetSelectorChainIds(t, s, c, st);
        _ghostUpdate();
    }
    function dao_pauseGuard() public { _ghostCheck(); vm.prank(address(timelock)); guard.pause(); _ghostUpdate(); }
    function dao_unpauseGuard() public { _ghostCheck(); vm.prank(address(timelock)); guard.unpause(); _ghostUpdate(); }
    function dao_setCheckProposal(uint256 i) public {
        if (props.length == 0) return;
        _ghostCheck();
        vm.prank(address(timelock));
        guard.changeGovernorCheckProposalId(props[i % props.length].id);
        _ghostUpdate();
    }

    // ======================= GovernorOLAS =======================
    function _govCall(uint256 kind, uint256 seed) internal view returns (address t, uint256 v, bytes memory d) {
        kind %= 8;
        if (kind == 0) { t = address(l1A); d = abi.encodeCall(HuntTarget.setValue, (seed)); }
        else if (kind == 1) {
            uint256 ci = seed % wlCandidates.length;
            address[] memory a = new address[](1); bytes4[] memory s = new bytes4[](1);
            uint256[] memory c = new uint256[](1); bool[] memory st = new bool[](1);
            a[0] = wlT[ci]; s[0] = wlS[ci]; c[0] = wlC[ci]; st[0] = (seed >> 128) & 1 == 1;
            t = address(guard); d = abi.encodeCall(GuardCM.setTargetSelectorChainIds, (a, s, c, st));
        }
        else if (kind == 2) {
            Leaves memory L = _leaves(0, seed, seed >> 8, true);
            (t, v, d) = _bridgeCall(0, L, address(opMessenger), false);
        }
        else if (kind == 3) { t = address(governor); d = abi.encodeCall(GovernorTimelockControl.updateGovernorDelay, (MIN_DELAY + seed % 2 days)); }
        else if (kind == 4) { t = address(guard); d = (seed & 1) == 0 ? abi.encodeCall(GuardCM.pause, ()) : abi.encodeCall(GuardCM.unpause, ()); }
        else if (kind == 5) { t = address(burner); d = abi.encodeCall(Burner.burn, ()); }
        else if (kind == 7) { t = address(timelock); d = abi.encodeCall(TimelockController.updateDelay, (MIN_DELAY + seed % 2 days)); }
        else {
            Leaves memory L = _leaves(4, seed, seed >> 8, true);
            (t, v, d) = _bridgeCall(5, L, address(whMessenger), false);
        }
    }

    function gov_propose(uint256 kind, uint256 seed) public {
        address[] memory t = new address[](1); uint256[] memory v = new uint256[](1); bytes[] memory d = new bytes[](1);
        (t[0], v[0], d[0]) = _govCall(kind, seed);
        string memory desc = string(abi.encodePacked("hunt proposal ", bytes32(++saltNonce)));
        vm.prank(currentActor);
        try governor.propose(t, v, d, desc) returns (uint256 id) { _recordProp(t, v, d, keccak256(bytes(desc)), id); } catch {}
    }

    function gov_vote(uint256 i, uint8 support) public {
        if (props.length == 0) return;
        Prop storage p = props[i % props.length];
        uint256 snap = governor.proposalSnapshot(p.id);
        if (block.number <= snap) { vm.roll(snap + 1); vm.warp(block.timestamp + 12); }
        (,,,,, uint256 f0, uint256 a0, uint256 ab0,,) = governor.proposals(p.id);
        bool voted = governor.hasVoted(p.id, currentActor);
        uint256 snapNow = governor.proposalSnapshot(p.id);
        vm.prank(currentActor);
        try governor.castVote(p.id, support % 3) {
            (,,,,, uint256 f1, uint256 a1, uint256 ab1,,) = governor.proposals(p.id);
            if (voted) flagVoteWeight = true;
            if ((f1 + a1 + ab1) - (f0 + a0 + ab0) != ve.getPastVotes(currentActor, snapNow)) flagVoteWeight = true;
        } catch {}
    }

    function _passed(uint256 id) internal view returns (bool) {
        (,,,,, uint256 forVotes, uint256 againstVotes,,,) = governor.proposals(id);
        return forVotes > againstVotes && forVotes >= governor.quorum(governor.proposalSnapshot(id));
    }

    function gov_queue(uint256 i) public {
        if (props.length == 0) return;
        Prop storage p = props[i % props.length];
        uint256 dl = governor.proposalDeadline(p.id);
        if (block.number <= dl) { vm.roll(dl + 1); vm.warp(block.timestamp + 12); }
        address[] memory t = p.targets; uint256[] memory v = p.values; bytes[] memory d = p.datas;
        uint256 delay = governor.governorDelay();
        bool succeeded = governor.state(p.id) == IGovernor.ProposalState.Succeeded;
        try governor.queue(t, v, d, p.descHash) {
            if (!_passed(p.id) || p.canceled) flagGovNotSucceeded = true;
            p.queued = true; p.eta = governor.proposalEta(p.id);
            if (p.eta != block.timestamp + delay) flagGovEta = true;
        } catch { if (succeeded) flagQueueDead = true; }
    }

    function gov_execute(uint256 i) public /// @money
    {
        if (props.length == 0) return;
        Prop storage p = props[i % props.length];
        if (p.queued && block.timestamp < p.eta) vm.warp(p.eta);
        address[] memory t = p.targets; uint256[] memory v = p.values; bytes[] memory d = p.datas;
        _ghostCheck();
        uint8 prev = ctx.setOrigin(O_DAO);
        bool ok;
        try governor.execute(t, v, d, p.descHash) { ok = true; } catch { ok = false; }
        ctx.setOrigin(prev);
        if (!ok) return;
        if (p.executed) flagGovTwice = true;
        if (p.canceled) flagGovCanceledExec = true;
        if (!p.queued || !_passed(p.id)) flagGovNotSucceeded = true;
        if (block.timestamp < p.eta) flagGovEarly = true;
        p.executed = true;
        _ghostUpdate();
    }

    function gov_cancel(uint256 i) public {
        if (props.length == 0) return;
        Prop storage p = props[i % props.length];
        vm.prank(currentActor);
        try governor.cancel(p.id) { p.canceled = true; } catch {}
    }

    // ======================= bridge deliveries =======================
    function _relay(uint256 b, uint256 k, bool redeliver) internal {
        HuntBridgeBase br = HuntBridgeBase(l1Bridge[b]);
        uint256 n = br.numMsgs();
        if (n == 0) return;
        k %= n;
        (, address target,, uint8 tag,) = br.msgInfo(k);
        address recv = l2Receiver[b];
        uint256 bal0 = recv.balance;
        uint256 c0 = ctx.numCalls();
        uint256 w0 = _outsiderWealth();
        bool ok;
        if (redeliver) { try whRelayer.redeliver(k) returns (bool r) { ok = r; } catch { return; } }
        else { try IHuntRelay(l1Bridge[b]).relay(k) returns (bool r) { ok = r; } catch { return; } }
        if (tag == O_ATTACKER) {
            if (ok && target == recv) flagSpoofAccepted[b] = true;
            if (b != 3 && recv.balance < bal0) flagReceiverEth = true;
        }
        if (b == 4 && ok) {
            bytes32 h = whRelayer.deliveryHashOf(k);
            if (++whExecCount[h] > 1) flagWhReplay = true;
        }
        // v2 B02: every transaction of a delivered DAO message ran
        if (ok && !redeliver && expLeaves[b][k] > 0 && ctx.numCalls() - c0 != expLeaves[b][k] - 1) flagLeafSkipped = true;
        // v2 G08/K04: delivering a CM message never pays an outside account
        if (tag == O_CM && _outsiderWealth() > w0) flagCmLeak = true;
        if (ok && (tag == O_DAO || tag == O_CM_UNGUARDED)) trustedRecvGov[b] = _recvGov(b);
    }
    /// deliver message k of bridge b (0 OP, 1 Gnosis, 2 Polygon, 3 Arbitrum, 4 Wormhole); OP/Arbitrum retry failed ones
    function relay_deliver(uint256 b, uint256 k) public /// @money
    { _relay(b % NB, k, false); }
    /// Wormhole: deliver the same VAA (same deliveryHash) again
    function relay_wormholeRedeliver(uint256 k) public /// @money
    { _relay(4, k, true); }

    // ======================= unauthorised paths =======================
    /// a stranger calls an L2 receiver entry point directly (claiming to be the bridge)
    function atk_directReceiver(uint256 b, uint256 n, uint256 seed) public /// @money
    {
        b %= NB;
        Leaves memory L = _leaves(b, n, seed, false);
        address recv = l2Receiver[b];
        uint256 bal0 = recv.balance;
        uint8 prev = ctx.setOrigin(O_ATTACKER);
        bool ok;
        vm.prank(currentActor);
        if (b == 0) { try opMessenger.processMessageFromSource(L.packed) { ok = true; } catch {} }
        else if (b == 1) { try homeMediator.processMessageFromForeign(L.packed) { ok = true; } catch {} }
        else if (b == 2) { try fxTunnel.processMessageFromRoot(seed, address(timelock), L.packed) { ok = true; } catch {} }
        else if (b == 3) { try l2A[3].setValue(seed) { ok = true; } catch {} }
        else {
            try whMessenger.receiveWormholeMessages(L.packed, new bytes[](0), bytes32(uint256(uint160(address(wrt)))),
                WH_ETH, keccak256(abi.encode(seed))) { ok = true; } catch {}
        }
        ctx.setOrigin(prev);
        if (ok) flagSpoofAccepted[b] = true;
        if (b != 3 && recv.balance < bal0) flagReceiverEth = true;
    }

    /// a stranger (not the Timelock) uses the public L1 bridge entry point towards an L2 receiver (delivered later)
    function atk_sendL1(uint256 b, uint256 n, uint256 seed, uint256 l2Sel, bool variant) public /// @money
    {
        b %= NB;
        Leaves memory L = _leaves(b, n, seed, false);
        (address to, uint256 value, bytes memory data) = _bridgeCall(b, L, _l2Addr(b, l2Sel), variant);
        vm.deal(currentActor, currentActor.balance + value);
        vm.prank(currentActor);
        (bool s,) = to.call{value: value}(data); s;
    }

    /// a message to the Wormhole L2 receiver emitted on ANOTHER wormhole chain by a contract that may even share the
    /// address of WormholeRelayerTimelock / the Timelock
    function atk_wormholeForeign(uint256 n, uint256 seed, uint16 srcChain, bool asWrt) public /// @money
    {
        if (srcChain == WH_ETH || srcChain == 0) srcChain = WH_FOREIGN;
        Leaves memory L = _leaves(4, n, seed, false);
        address sender = asWrt ? address(wrt) : address(timelock);
        vm.deal(currentActor, currentActor.balance + WH_COST);
        vm.prank(currentActor);
        try whRelayer.sendFromForeignChain{value: WH_COST}(srcChain, sender, address(whMessenger), L.packed, 0) {} catch {}
    }

    /// a stranger calls WormholeRelayerTimelock
    function atk_wrt(uint256 n, uint256 seed, bool tokens) public /// @money
    {
        Leaves memory L = _leaves(4, n, seed, false);
        vm.deal(currentActor, currentActor.balance + WH_COST + WH_FEE);
        uint8 prev = ctx.setOrigin(O_ATTACKER);
        vm.prank(currentActor);
        if (!tokens) {
            try wrt.sendPayloadToEvm{value: WH_COST}(WH_L2, address(whMessenger), L.packed, 0, GAS_L2, currentActor) {
                flagWrtAuth = true;
            } catch {}
        } else {
            try wrt.transferTokens{value: WH_FEE}(address(olas), 1 + seed % 1e18, WH_L2, bytes32(seed | 1), currentActor) {
                flagWrtAuth = true;
            } catch {}
        }
        ctx.setOrigin(prev);
    }

    /// a stranger calls GuardCM administration
    function atk_guardAdmin(uint256 kind, uint256 seed) public {
        kind %= 6;
        address[] memory a = new address[](1); bytes4[] memory s = new bytes4[](1);
        uint256[] memory c = new uint256[](1); bool[] memory st = new bool[](1);
        a[0] = address(l2B[seed % NB]); s[0] = HuntTarget.setValue.selector; c[0] = chainOf[seed % NB]; st[0] = true;
        bool ok;
        vm.prank(currentActor);
        if (kind == 0) { try guard.setTargetSelectorChainIds(a, s, c, st) { ok = true; } catch {} }
        else if (kind == 1) {
            address[] memory v = new address[](1); v[0] = address(pOp);
            try guard.setBridgeMediatorL1BridgeParams(a, v, c, a) { ok = true; } catch {}
        }
        else if (kind == 2) { try guard.changeGovernor(currentActor) { ok = true; } catch {} }
        else if (kind == 3) { try guard.changeGovernorCheckProposalId(seed | 1) { ok = true; } catch {} }
        else if (kind == 4) { try guard.unpause() { ok = true; } catch {} }
        else { try guard.pause() { ok = true; flagPauseRule = true; } catch {} }
        if (ok) flagGuardAdmin = true;
    }

    // ======================= Burner =======================
    function olas_sendToBurner(uint256 amount) public /// @money
    {
        uint256 bal = olas.balanceOf(currentActor);
        if (bal == 0) return;
        vm.prank(currentActor);
        olas.transfer(address(burner), between(amount, 1, bal));
    }

    function burner_burn() public /// @money
    {
        uint256 bal = olas.balanceOf(address(burner));
        uint256 ts = olas.totalSupply();
        vm.prank(currentActor);
        try burner.burn() {
            if (olas.balanceOf(address(burner)) != 0 || ts - olas.totalSupply() != bal) flagBurner = true;
        } catch {
            if (bal > 0) flagBurner = true;
        }
    }

    // ============================================================================================================
    // v2 wrappers (harness rules v1.4). Admin setters callable while CM schedules / proposals / messages are in
    // flight (K01), refund addresses and values chosen by the fuzzer (G08/K04), custom CM targets and calldata with
    // clamped interesting choices (K04), weird tokens (G09), re-entrant refund receiver (G07), relayer conformance
    // (X02), vote weights (V02), route probes (B04), leaf completeness (B02), gas projection (G11).
    // ============================================================================================================
    bytes32[NB] internal origRecvGov;
    bytes32[NB] internal trustedRecvGov;
    mapping(uint256 => mapping(uint256 => uint256)) internal expLeaves;  // bridge => msg id => expected logged calls + 1
    bool[6] internal paramsChanged;        // GuardCM bridge params of mediator route 0..5 differ from the deployment
    uint256 internal lastUnpauseBlock;
    uint256 internal checkIdAtUnpause;
    uint256 internal probeNonce;
    uint256 internal constant MAX_TX_BYTES = 131072;   // geth / reth transaction size limit (128 KiB)
    uint256 internal constant BLOCK_GAS = 30_000_000;

    receive() external payable {}

    function _recvGov(uint256 b) internal view returns (bytes32) {
        if (b == 0) return bytes32(uint256(uint160(opMessenger.sourceGovernor())));
        if (b == 1) return bytes32(uint256(uint160(homeMediator.foreignGovernor())));
        if (b == 2) return bytes32(uint256(uint160(fxTunnel.rootGovernor())));
        if (b == 3) return bytes32(uint256(uint160(arbAliasTimelock)));
        return whMessenger.sourceGovernor();
    }

    function _expectLeaves(uint256 b, uint256 id, Leaves memory L) internal {
        uint256 cnt;
        for (uint256 i = 0; i < L.ts.length; i++) {
            if (L.ts[i] == address(l2A[b]) || L.ts[i] == address(l2B[b])) cnt++;
        }
        expLeaves[b][id] = cnt + 1;
    }

    /// accounts the CM (or anyone outside governance) controls: actors, the Safe, the re-entrant receiver, and their
    /// Arbitrum aliases. Wealth = ETH + OLAS + OLAS allowance granted by the Timelock.
    function _outsiderWealth() internal view returns (uint256 w) {
        for (uint256 i = 0; i < actors.length; i++) w += _wealthOf(actors[i]);
        w += _wealthOf(address(safe));
        w += _wealthOf(address(reenter));
        w += _wealthOf(inbox.applyL1ToL2Alias(address(safe)));
        w += _wealthOf(inbox.applyL1ToL2Alias(address(reenter)));
    }
    function _wealthOf(address a) internal view returns (uint256) {
        uint256 al = olas.allowance(address(timelock), a);
        if (al > 1e30) al = 1e30;
        return a.balance + olas.balanceOf(a) + al;
    }

    function _refundChoice(uint256 sel) internal view returns (address) {
        sel %= 5;
        if (sel == 0) return address(timelock);
        if (sel == 1) return arbAliasTimelock;
        if (sel == 2) return currentActor;
        if (sel == 3) return address(safe);
        return address(reenter);
    }

    // ---------------- K01: admin setters while things are in flight ----------------
    /// DAO re-points GuardCM bridge params: 0 restore deployment values, 1 Optimism L2 mediator -> opMessenger2
    /// (migration), 2 WormholeRelayerTimelock -> Optimism verifier (route disabled; zero verifiers are refused)
    function dao_setBridgeParams(uint256 kind) public {
        kind %= 3;
        address[] memory m1; address[] memory v; uint256[] memory c; address[] memory m2;
        if (kind == 0) {
            m1 = new address[](6); v = new address[](6); c = new uint256[](6); m2 = new address[](6);
            m1[0] = address(opCdm); v[0] = address(pOp); c[0] = chainOf[0]; m2[0] = address(opMessenger);
            m1[1] = address(amb); v[1] = address(pGn); c[1] = chainOf[1]; m2[1] = address(homeMediator);
            m1[2] = address(fx); v[2] = address(pPoly); c[2] = chainOf[2]; m2[2] = address(fxTunnel);
            m1[3] = address(inbox); v[3] = address(pArb); c[3] = chainOf[3]; m2[3] = address(0);
            m1[4] = address(whRelayer); v[4] = address(pWh); c[4] = chainOf[4]; m2[4] = address(whMessenger);
            m1[5] = address(wrt); v[5] = address(pWh); c[5] = chainOf[4]; m2[5] = address(whMessenger);
        } else {
            m1 = new address[](1); v = new address[](1); c = new uint256[](1); m2 = new address[](1);
            if (kind == 1) { m1[0] = address(opCdm); v[0] = address(pOp); c[0] = chainOf[0]; m2[0] = address(opMessenger2); }
            else { m1[0] = address(wrt); v[0] = address(pOp); c[0] = chainOf[4]; m2[0] = address(whMessenger); }
        }
        vm.prank(address(timelock));
        guard.setBridgeMediatorL1BridgeParams(m1, v, c, m2);
        if (kind == 0) { for (uint256 i = 0; i < 6; i++) paramsChanged[i] = false; }
        else if (kind == 1) paramsChanged[0] = true;
        else paramsChanged[5] = true;
    }

    // ---------------- B04: route probes ----------------
    /// DAO sends a fresh single-transaction message on route b and it is delivered at once: it must execute unless the
    /// DAO itself re-pointed the receiver; a receiver whose governor changed outside a DAO delivery also counts as dead
    function probe_daoRoute(uint256 b) public /// @money
    {
        b %= NB;
        bytes32 g = _recvGov(b);
        if (g != trustedRecvGov[b]) { flagRouteDead[b] = true; return; }
        if (g != origRecvGov[b]) return;
        uint256 x = 1e40 + (++probeNonce);
        bytes memory d = abi.encodeCall(HuntTarget.setValue, (x));
        Leaves memory L;
        L.t0 = address(l2A[b]); L.d0 = d; L.packed = _pack(address(l2A[b]), 0, d);
        if (address(timelock).balance < 10 ether) vm.deal(address(timelock), 100 ether);
        uint8 prev = ctx.setOrigin(O_DAO);
        vm.prank(address(timelock));
        if (b == 4) {
            try wrt.sendPayloadToEvm{value: WH_COST}(WH_L2, address(whMessenger), L.packed, 0, GAS_L2, address(timelock)) {}
            catch { ctx.setOrigin(prev); flagRouteDead[b] = true; return; }
        } else {
            (address to, uint256 value, bytes memory data) = _bridgeCall(b, L, l2Receiver[b], false);
            (bool s,) = to.call{value: value}(data);
            if (!s) { ctx.setOrigin(prev); flagRouteDead[b] = true; return; }
        }
        ctx.setOrigin(prev);
        uint256 k = HuntBridgeBase(l1Bridge[b]).numMsgs() - 1;
        expLeaves[b][k] = 2;
        _relay(b, k, false);
        if (l2A[b].value() != x) flagRouteDead[b] = true;
    }

    // ---------------- G08 / K04: CM bridged calls with chosen refund routing and value ----------------
    /// CM schedules an Arbitrum retryable (route 0) or a 7-arg Wormhole relayer call (route 1) with fuzzer-chosen refund
    /// addresses, refund chain and excess value; leaves as in cm_scheduleBridged
    function cm_scheduleBridgedEx(uint256 route, uint256 seed, uint256 refundSel, uint256 extraSel, bool variant, bool otherRefundChain)
        public
    {
        route %= 2;
        uint256 b = route == 0 ? 3 : 4;
        Leaves memory L = _leaves(b, seed >> 200, seed, false);
        uint256 ex = extraSel % 4;
        uint256 extra = ex == 0 ? 0 : (ex == 1 ? 0.01 ether : (ex == 2 ? 1 ether : 10 ether));
        address r1 = _refundChoice(refundSel);
        address r2 = _refundChoice(refundSel >> 8);
        address to; uint256 value; bytes memory data;
        if (route == 0) {
            to = address(inbox); value = uint256(L.v0) + GAS_L2 + extra;
            data = abi.encodeWithSelector(variant ? ARB_UNSAFE : ARB_SAFE, L.t0, uint256(L.v0), uint256(0), r1, r2,
                GAS_L2, uint256(1), L.d0);
        } else {
            to = address(whRelayer); value = WH_COST;
            data = abi.encodeWithSelector(WH_SEND7, WH_L2, address(whMessenger), L.packed, uint256(0), GAS_L2,
                otherRefundChain ? WH_L2 : WH_ETH, r1);
        }
        address[] memory t = new address[](1); uint256[] memory v = new uint256[](1); bytes[] memory d = new bytes[](1);
        t[0] = to; v[0] = value; d[0] = data;
        _cmSchedule(_scheduleData(false, t, v, d));
    }

    /// the beneficiary (callValueRefundAddress) of Arbitrum ticket k cancels it
    function relay_arbCancel(uint256 k) public /// @money
    {
        uint256 n = inbox.numMsgs();
        if (n == 0) return;
        k %= n;
        (,,, uint8 tag,) = inbox.msgInfo(k);
        uint256 w0 = _outsiderWealth();
        inbox.cancel(k, inbox.beneficiaryOf(k));
        if (tag == O_CM && _outsiderWealth() > w0) flagCmLeak = true;
    }

    /// K04: the CM schedules one call (or a proposal's batch) whose target and calldata come from the fuzzer, with the
    /// custodied asset (OLAS), its transfer / approve calldata, Timelock role and delay calls, a recorded proposal's
    /// calls (same salt as the governor uses) and raw bytes as clamped choices
    function cm_scheduleCustom(uint256 toSel, uint256 dataSel, address rawTo, bytes calldata rawData, uint256 valueSel,
        uint256 delaySel) public
    {
        address to; bytes memory d;
        uint256 ts = toSel % 10;
        address who = actors[(toSel >> 8) % actors.length];
        if (ts == 0) to = address(l1A); else if (ts == 1) to = address(l1B); else if (ts == 2) to = address(olas);
        else if (ts == 3) to = address(timelock); else if (ts == 4) to = address(guard); else if (ts == 5) to = address(governor);
        else if (ts == 6) to = address(burner); else if (ts == 7) to = address(wrt); else if (ts == 8) to = address(safe);
        else to = rawTo;
        uint256 ds = dataSel % 8;
        if (ds == 0) d = abi.encodeCall(HuntTarget.setValue, (dataSel >> 8));
        else if (ds == 1) d = abi.encodeWithSignature("transfer(address,uint256)", who, 1000 ether);
        else if (ds == 2) d = abi.encodeWithSignature("approve(address,uint256)", who, type(uint256).max);
        else if (ds == 3) d = abi.encodeWithSignature("grantRole(bytes32,address)", timelock.PROPOSER_ROLE(), who);
        else if (ds == 4) d = abi.encodeCall(TimelockController.updateDelay, ((dataSel >> 8) % 3 days));
        else if (ds == 5) { _cmMirrorProposal(dataSel >> 8, delaySel); return; }
        else if (ds == 6) d = rawData;
        else d = abi.encodeCall(HuntTarget.setOther, (dataSel >> 8));
        uint256 vs = valueSel % 4;
        uint256 value = vs == 0 ? 0 : (vs == 1 ? 1 gwei : (vs == 2 ? 1 ether : address(timelock).balance));
        address[] memory t = new address[](1); uint256[] memory v = new uint256[](1); bytes[] memory dd = new bytes[](1);
        t[0] = to; v[0] = value; dd[0] = d;
        _cmSchedule(_scheduleData(false, t, v, dd));
    }

    /// the CM schedules exactly the calls of recorded proposal i as a batch with predecessor 0 and salt = its description
    /// hash (the operation id the governor will use), with the minimum or a very long delay
    function _cmMirrorProposal(uint256 i, uint256 delaySel) internal {
        if (props.length == 0) return;
        Prop storage p = props[i % props.length];
        uint256 delay = timelock.getMinDelay() + (delaySel % 2 == 0 ? 0 : 3650 days);
        bytes memory sdata = abi.encodeWithSelector(SCHEDULE_BATCH, p.targets, p.values, p.datas, bytes32(0), p.descHash, delay);
        _cmSchedule(sdata);
    }

    // ---------------- G09 / G07 / X02: WormholeRelayerTimelock ----------------
    /// DAO bridges a USDT-style (kind 0) or fee-on-transfer (kind 1) token: sends `amount` to WRT, then transferTokens
    /// with what WRT actually holds
    function dao_wrtTransferWeird(uint256 kind, uint256 amount, uint256 extra, uint256 refundSel) public /// @money
    {
        kind %= 2;
        address token = kind == 0 ? address(usdtLike) : address(feeToken);
        uint256 amt = between(amount, 1, 1000 ether);
        extra = between(extra, 0, 1 ether);
        address refund = refundSel % 2 == 0 ? currentActor : address(timelock);
        uint8 prev = ctx.setOrigin(O_DAO);
        vm.prank(address(timelock));
        (bool s,) = token.call(abi.encodeWithSignature("transfer(address,uint256)", address(wrt), amt)); s;
        uint256 bal = IHuntBal(token).balanceOf(address(wrt));
        uint256 rec0 = whCore.tokensReceived();
        vm.prank(address(timelock));
        try wrt.transferTokens{value: WH_FEE + extra}(token, bal, WH_L2, bytes32(uint256(uint160(currentActor))), refund) {
            if (IHuntBal(token).balanceOf(address(wrt)) != 0 || IHuntAllow(token).allowance(address(wrt), address(whCore)) != 0)
                flagWeirdToken[kind] = true;
            if (whCore.tokensReceived() == rec0) flagWeirdToken[kind] = true;
            if (address(wrt).balance != 0) flagWrtEth = true;
        } catch {
            if (bal > 0) flagWeirdToken[kind] = true;
        }
        ctx.setOrigin(prev);
    }

    /// DAO relays through WRT with a fuzzed receiverValue, gas limit, excess and refund receiver (incl. a re-entrant one)
    struct WrtEx { uint256 rv; uint256 extra; uint256 gasLimit; address refund; uint256 rec0; uint256 rb0; }
    function dao_sendWrtEx(uint256 n, uint256 seed, uint256 rv, uint256 extra, uint256 refundSel, uint256 gasSel) public /// @money
    {
        Leaves memory L = _leaves(4, n, seed, true);
        WrtEx memory W;
        W.rv = between(rv, 0, 0.1 ether);
        W.extra = between(extra, 0, 1 ether);
        W.gasLimit = between(gasSel, 0, 3_000_000);
        uint256 rs = refundSel % 3;
        W.refund = rs == 0 ? currentActor : (rs == 1 ? address(timelock) : address(reenter));
        if (address(timelock).balance < 10 ether) vm.deal(address(timelock), 100 ether);
        W.rec0 = whRelayer.received();
        W.rb0 = W.refund.balance;
        uint256 nm0 = whRelayer.numMsgs();
        uint8 prev = ctx.setOrigin(O_DAO);
        vm.prank(address(timelock));
        try wrt.sendPayloadToEvm{value: WH_COST + W.rv + W.extra}(WH_L2, address(whMessenger), L.packed, W.rv, W.gasLimit, W.refund) {
            _checkWrtEx(W);
        } catch {}
        ctx.setOrigin(prev);
        if (whRelayer.numMsgs() > nm0) _expectLeaves(4, nm0, L);
    }
    function _checkWrtEx(WrtEx memory W) internal {
        if (whRelayer.received() - W.rec0 != WH_COST + W.rv) flagWrtParams = true;
        if (whRelayer.lastArgs() != 7 || whRelayer.lastRefundChain() != WH_ETH || whRelayer.lastRefundAddress() != W.refund
            || whRelayer.lastTargetChain() != WH_L2 || whRelayer.lastReceiverValue() != W.rv
            || whRelayer.lastGasLimit() < 2_000_000 || (W.gasLimit >= 2_000_000 && whRelayer.lastGasLimit() != W.gasLimit))
            flagWrtParams = true;
        if (W.refund != address(timelock) && W.refund.balance - W.rb0 != W.extra) flagWrtEth = true;
        if (address(wrt).balance != 0) flagWrtEth = true;
    }

    // ---------------- G11: guard gas at maximum transaction size ----------------
    function _probeSchedule(uint256 r, uint256 n, uint256 pad, uint256 x) internal view returns (bytes memory) {
        if (r == 4) {
            address[] memory t = new address[](n); uint256[] memory v = new uint256[](n); bytes[] memory d = new bytes[](n);
            for (uint256 i = 0; i < n; i++) { t[i] = address(l1A); d[i] = abi.encodePacked(abi.encodeCall(HuntTarget.setValue, (x + i)), new bytes(pad)); }
            return abi.encodeWithSelector(SCHEDULE_BATCH, t, v, d, bytes32(0), bytes32(x), timelock.getMinDelay());
        }
        uint256 b = r == 3 ? 4 : r;
        bytes memory packed;
        for (uint256 i = 0; i < n; i++) {
            packed = abi.encodePacked(packed, _pack(address(l2A[b]), 0, abi.encodePacked(abi.encodeCall(HuntTarget.setValue, (x + i)), new bytes(pad))));
        }
        Leaves memory L; L.packed = packed;
        (address to, uint256 value, bytes memory data) = _bridgeCall(b, L, l2Receiver[b], true);
        return abi.encodeWithSelector(SCHEDULE, to, value, data, bytes32(0), bytes32(x), timelock.getMinDelay());
    }

    /// measures GuardCM.checkTransaction on a small and a large authorised schedule (route r: 0 OP, 1 Gnosis, 2 Polygon,
    /// 3 Wormhole 7-arg, 4 L1 batch) and extrapolates linearly to a 128 KiB transaction
    function cm_gasProbe(uint256 r, uint256 n, uint256 pad) public {
        r %= 5;
        uint256 b = r == 4 ? 99 : (r == 3 ? 4 : r);
        if (!_guardActive()) return;
        if (b == 99) { if (!guard.getTargetSelectorChainId(address(l1A), HuntTarget.setValue.selector, block.chainid)) return; }
        else {
            if (paramsChanged[b] || !guard.getTargetSelectorChainId(address(l2A[b]), HuntTarget.setValue.selector, chainOf[b])) return;
        }
        n = between(n, 1, 32);
        pad = between(pad, 0, 2048);
        bytes memory s0 = _probeSchedule(r, 1, 0, 7);
        bytes memory s1 = _probeSchedule(r, n, pad, 7);
        if (s1.length < s0.length + 2048 || s1.length > MAX_TX_BYTES) return;
        uint256 g = gasleft();
        bool ok0 = _guardAccepts(s0);
        uint256 used0 = g - gasleft();
        g = gasleft();
        bool ok1 = _guardAccepts(s1);
        uint256 used1 = g - gasleft();
        if (!ok0 || !ok1 || used1 <= used0) return;
        uint256 projected = used0 + (used1 - used0) * (MAX_TX_BYTES - s0.length) / (s1.length - s0.length);
        if (projected > ghostMaxProjectedGas) ghostMaxProjectedGas = projected;
        if (projected > BLOCK_GAS) flagGasBound = true;
    }

    // ---------------- V02: vote source state changes ----------------
    /// current actor changes its veOLAS lock: 0 increaseAmount, 1 increaseUnlockTime, 2 withdraw, 3 createLock
    function ve_action(uint256 kind, uint256 amount) public {
        kind %= 4;
        vm.prank(currentActor);
        if (kind == 0) { try ve.increaseAmount(between(amount, 1, 10_000 ether)) {} catch {} }
        else if (kind == 1) { try ve.increaseUnlockTime(block.timestamp + between(amount, 1 weeks, 4 * 365 days)) {} catch {} }
        else if (kind == 2) { try ve.withdraw() {} catch {} }
        else { try ve.createLock(between(amount, 1 ether, 10_000 ether), block.timestamp + between(amount >> 128, 1 weeks, 4 * 365 days)) {} catch {} }
    }
}
