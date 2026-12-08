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
    struct CmOp { address[] targets; uint256[] values; bytes[] datas; bytes32 pred; bytes32 salt; bool batch; bool guarded; bool done; uint256 readyAt; }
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
            to = address(inbox); value = L.v0;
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
        if (A.mutMode == 0 && allWl && _guardActive() && !_guardAccepts(sdata)) {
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
        uint8 prev = ctx.setOrigin(guarded ? O_CM : O_CM_UNGUARDED);
        bool ok;
        try safe.execTransaction(address(timelock), 0, call, 0) { ok = true; } catch { ok = false; }
        ctx.setOrigin(prev);
        if (!ok) return;
        o.done = true;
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
        try governor.state(guard.governorCheckProposalId()) returns (IGovernor.ProposalState s) { st = s; known = true; } catch {}
        bool ok;
        try safe.execTransaction(address(guard), 0, abi.encodeCall(GuardCM.pause, ()), 0) { ok = true; } catch { ok = false; }
        if (ok && (!known || st != IGovernor.ProposalState.Defeated)) flagPauseRule = true;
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
        uint8 prev = ctx.setOrigin(O_DAO);
        if (route == 4) {
            _daoViaWrt(L.packed, seed, extra, refundSel);
        } else {
            (address to, uint256 value, bytes memory data) = _bridgeCall(route == 5 ? 4 : route, L, l2Receiver[b], variant);
            vm.prank(address(timelock));
            (bool s,) = to.call{value: value}(data); s;
        }
        ctx.setOrigin(prev);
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
        kind %= 7;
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
        vm.prank(currentActor);
        try governor.castVote(p.id, support % 3) {} catch {}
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
        try governor.queue(t, v, d, p.descHash) {
            if (!_passed(p.id) || p.canceled) flagGovNotSucceeded = true;
            p.queued = true; p.eta = governor.proposalEta(p.id);
            if (p.eta != block.timestamp + delay) flagGovEta = true;
        } catch {}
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
}
