// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
/// hunt-engine: offline mock of the LayerZero V2 messaging layer (generic, any OApp / OFT / OFTAdapter / composer).
/// - One HuntLzEndpoint per simulated chain (distinct address + eid), all sharing one HuntLzHub (the "network").
/// - ABI-compatible with ILayerZeroEndpointV2 for what OApps call: eid, setDelegate, quote, send, sendCompose, lzToken,
///   nativeToken, skip/clear/nilify/burn (no-ops). Structs are re-declared with identical ABI so no LZ import is needed.
/// - Delivery is explicit (fuzzable): deliver(i), deliverNext(), deliverAll(n), deliverCompose(i). A reverting
///   lzReceive / lzCompose keeps the packet queued (like LZ's stored payload) and records the revert data.
/// - Configurable: native fee, delay (packet ready only after `delay` seconds), forced failure (next N deliveries
///   revert at the executor), executor value from type-3 options (lzReceive / lzCompose value) or a global override.
/// - OFT dust / minAmount behaviour is NOT emulated here on purpose: OFTCore applies _removeDust and the
///   minAmountLD slippage check itself, so real OFT code reverts exactly as on mainnet.

struct HuntMessagingParams { uint32 dstEid; bytes32 receiver; bytes message; bytes options; bool payInLzToken; }
struct HuntMessagingFee { uint256 nativeFee; uint256 lzTokenFee; }
struct HuntMessagingReceipt { bytes32 guid; uint64 nonce; HuntMessagingFee fee; }
struct HuntOrigin { uint32 srcEid; bytes32 sender; uint64 nonce; }

interface IHuntLzReceiver {
    function lzReceive(HuntOrigin calldata _origin, bytes32 _guid, bytes calldata _message, address _executor, bytes calldata _extraData) external payable;
}
interface IHuntLzComposer {
    function lzCompose(address _from, bytes32 _guid, bytes calldata _message, address _executor, bytes calldata _extraData) external payable;
}

contract HuntLzHub {
    struct Packet {
        uint32 srcEid; bytes32 sender; uint32 dstEid; bytes32 receiver; uint64 nonce; bytes32 guid; bytes message;
        uint256 receiveValue; uint128[8] composeValue; uint256 readyAt; uint32 attempts; bool done;
    }
    struct Compose { address endpoint; address from; address to; bytes32 guid; uint16 index; bytes message; uint256 value; uint32 attempts; bool done; }

    mapping(uint32 => address) public endpointOf;
    Packet[] internal packets;
    Compose[] internal composes;
    uint256 public delay;              // seconds before a packet may be delivered
    uint256 public failNext;           // next N deliveries revert at the executor (simulates executor/DVN failure)
    int256 public valueOverride = -1;  // >=0: executor value for every lzReceive/lzCompose, else from options
    uint256 public nativeFee;          // fee quoted/required by every endpoint
    // observability for properties
    uint256 public delivered; uint256 public deliveryReverts; uint256 public composeReverts;
    uint256 public naturalReverts;     // reverts while no failure was injected (lead: message stuck by app logic)
    bytes public lastRevert; uint32 public lastRevertPacket; bool public lastRevertWasCompose;

    function register(uint32 eid, address ep) external { endpointOf[eid] = ep; }
    function setDelay(uint256 d) external { delay = d; }
    function setFailNext(uint256 n) external { failNext = n; }
    function setValueOverride(int256 v) external { valueOverride = v; }
    function setNativeFee(uint256 f) external { nativeFee = f; }

    function packetCount() external view returns (uint256) { return packets.length; }
    function composeCount() external view returns (uint256) { return composes.length; }
    function pending() public view returns (uint256 n) { for (uint256 i = 0; i < packets.length; i++) if (!packets[i].done) n++; }
    function pendingCompose() public view returns (uint256 n) { for (uint256 i = 0; i < composes.length; i++) if (!composes[i].done) n++; }
    function packetInfo(uint256 i) external view returns (uint32 srcEid, uint32 dstEid, bytes32 receiver, bytes32 guid, uint32 attempts, bool done) {
        Packet storage p = packets[i]; return (p.srcEid, p.dstEid, p.receiver, p.guid, p.attempts, p.done);
    }
    function packetMessage(uint256 i) external view returns (bytes memory) { return packets[i].message; }
    function composeGuid(uint256 i) external view returns (bytes32) { return composes[i].guid; }
    function packetSender(uint256 i) external view returns (bytes32) { return packets[i].sender; }
    function packetSrcEid(uint256 i) external view returns (uint32) { return packets[i].srcEid; }

    function enqueue(uint32 srcEid, bytes32 sender, HuntMessagingParams calldata p, uint64 nonce, bytes32 guid) external {
        require(msg.sender == endpointOf[srcEid], "HuntLz: not endpoint");
        Packet storage k = packets.push();
        k.srcEid = srcEid; k.sender = sender; k.dstEid = p.dstEid; k.receiver = p.receiver; k.nonce = nonce; k.guid = guid;
        k.message = p.message; k.readyAt = block.timestamp + delay;
        (k.receiveValue, k.composeValue) = parseOptions(p.options);
    }

    function enqueueCompose(address from, address to, bytes32 guid, uint16 index, bytes calldata message) external {
        uint256 v;
        for (uint256 i = packets.length; i > 0; i--) if (packets[i - 1].guid == guid) { v = index < 8 ? packets[i - 1].composeValue[index] : 0; break; }
        composes.push(Compose(msg.sender, from, to, guid, index, message, v, 0, false));
    }

    /// deliver packet i (any order: lets the fuzzer reorder messages); returns true on success
    function deliver(uint256 i) public returns (bool ok) {
        if (packets.length == 0) return false;
        Packet storage p = packets[i % packets.length];
        if (p.done || block.timestamp < p.readyAt) return false;
        address ep = endpointOf[p.dstEid]; if (ep == address(0)) return false;
        p.attempts++;
        uint256 v = valueOverride >= 0 ? uint256(valueOverride) : p.receiveValue;
        bool injected = failNext > 0; if (injected) failNext--;
        bytes memory err;
        if (injected) { ok = false; err = "HuntLz: injected failure"; }
        else (ok, err) = HuntLzEndpoint(payable(ep)).executeReceive(address(uint160(uint256(p.receiver))), HuntOrigin(p.srcEid, p.sender, p.nonce), p.guid, p.message, v);
        if (ok) { p.done = true; delivered++; }
        else { deliveryReverts++; if (!injected) naturalReverts++; lastRevert = err; lastRevertPacket = uint32(i % packets.length); lastRevertWasCompose = false; }
    }

    function deliverNext() external returns (bool) {
        for (uint256 i = 0; i < packets.length; i++) if (!packets[i].done && block.timestamp >= packets[i].readyAt) return deliver(i);
        return false;
    }
    function deliverAll(uint256 maxN) external { for (uint256 i = 0; i < packets.length && maxN > 0; i++) if (!packets[i].done) { deliver(i); maxN--; } }

    function deliverCompose(uint256 i) public returns (bool ok) {
        if (composes.length == 0) return false;
        Compose storage c = composes[i % composes.length];
        if (c.done) return false;
        c.attempts++;
        uint256 v = valueOverride >= 0 ? uint256(valueOverride) : c.value;
        bool injected = failNext > 0; if (injected) failNext--;
        bytes memory err;
        if (injected) { ok = false; err = "HuntLz: injected failure"; }
        else (ok, err) = HuntLzEndpoint(payable(c.endpoint)).executeCompose(c.from, c.to, c.guid, c.message, v);
        if (ok) c.done = true;
        else { composeReverts++; if (!injected) naturalReverts++; lastRevert = err; lastRevertPacket = uint32(i % composes.length); lastRevertWasCompose = true; }
    }
    function deliverAllCompose(uint256 maxN) external { for (uint256 i = 0; i < composes.length && maxN > 0; i++) if (!composes[i].done) { deliverCompose(i); maxN--; } }

    /// executor options (type 3): [uint16 type=3] then repeated [uint8 worker=1][uint16 size][uint8 optType][params]
    /// optType 1 lzReceive(uint128 gas[,uint128 value]), 2 nativeDrop (ignored), 3 lzCompose(uint16 idx,uint128 gas[,uint128 value])
    function parseOptions(bytes calldata o) public pure returns (uint256 recvValue, uint128[8] memory compVal) {
        if (o.length < 2 || uint16(bytes2(o[0:2])) != 3) return (0, compVal);
        uint256 c = 2;
        while (c + 4 <= o.length) {
            uint16 size = uint16(bytes2(o[c + 1:c + 3]));
            if (size == 0 || c + 3 + size > o.length) break;
            uint8 t = uint8(o[c + 3]);
            bytes calldata prm = o[c + 4:c + 3 + size];
            if (t == 1 && prm.length == 32) recvValue += uint128(bytes16(prm[16:32]));
            if (t == 3 && prm.length == 34) { uint16 idx = uint16(bytes2(prm[0:2])); if (idx < 8) compVal[idx] += uint128(bytes16(prm[18:34])); }
            c += 3 + size;
        }
    }
}

contract HuntLzEndpoint {
    uint32 public immutable eid;
    HuntLzHub public immutable hub;
    address public lzToken;
    mapping(address => address) public delegates;
    mapping(address => mapping(uint32 => mapping(bytes32 => uint64))) public outboundNonce;

    constructor(uint32 _eid, HuntLzHub _hub) { eid = _eid; hub = _hub; _hub.register(_eid, address(this)); }
    receive() external payable {}

    function nativeToken() external pure returns (address) { return address(0); }
    function setDelegate(address d) external { delegates[msg.sender] = d; }
    function setLzToken(address t) external { lzToken = t; }
    /// fee = flat hub fee + executor values requested in type-3 options (lzReceive / lzCompose value), as on mainnet
    function _fee(bytes calldata options) internal view returns (uint256 fee) {
        (uint256 rv, uint128[8] memory cv) = hub.parseOptions(options);
        fee = hub.nativeFee() + rv;
        for (uint256 i = 0; i < 8; i++) fee += cv[i];
    }
    function quote(HuntMessagingParams calldata p, address) external view returns (HuntMessagingFee memory) { return HuntMessagingFee(_fee(p.options), 0); }

    function send(HuntMessagingParams calldata p, address refund) external payable returns (HuntMessagingReceipt memory r) {
        uint256 fee = _fee(p.options);
        require(msg.value >= fee, "HuntLz: insufficient fee");
        require(!p.payInLzToken, "HuntLz: lzToken fees not modelled");
        bytes32 sender = bytes32(uint256(uint160(msg.sender)));
        uint64 n = ++outboundNonce[msg.sender][p.dstEid][p.receiver];
        bytes32 guid = keccak256(abi.encodePacked(n, eid, sender, p.dstEid, p.receiver));
        hub.enqueue(eid, sender, p, n, guid);
        if (msg.value > fee && refund != address(0)) { (bool s,) = refund.call{value: msg.value - fee}(""); s; }
        r = HuntMessagingReceipt(guid, n, HuntMessagingFee(fee, 0));
    }

    function sendCompose(address to, bytes32 guid, uint16 index, bytes calldata message) external { hub.enqueueCompose(msg.sender, to, guid, index, message); }

    // executor entry points (only the hub)
    function executeReceive(address receiver, HuntOrigin calldata o, bytes32 guid, bytes calldata m, uint256 v) external returns (bool ok, bytes memory err) {
        require(msg.sender == address(hub), "HuntLz: only hub");
        if (address(this).balance < v) return (false, "HuntLz: endpoint lacks executor value");
        (ok, err) = receiver.call{value: v}(abi.encodeCall(IHuntLzReceiver.lzReceive, (o, guid, m, address(this), bytes(""))));
    }
    function executeCompose(address from, address to, bytes32 guid, bytes calldata m, uint256 v) external returns (bool ok, bytes memory err) {
        require(msg.sender == address(hub), "HuntLz: only hub");
        if (address(this).balance < v) return (false, "HuntLz: endpoint lacks executor value");
        (ok, err) = to.call{value: v}(abi.encodeCall(IHuntLzComposer.lzCompose, (from, guid, m, address(this), bytes(""))));
    }

    // no-op admin surface some OApps touch
    function skip(address, uint32, bytes32, uint64) external {}
    function clear(address, HuntOrigin calldata, bytes32, bytes calldata) external {}
    function nilify(address, uint32, bytes32, uint64, bytes32) external {}
    function burn(address, uint32, bytes32, uint64, bytes32) external {}
    function setConfig(address, address, bytes calldata) external {}
    function setSendLibrary(address, uint32, address) external {}
    function setReceiveLibrary(address, uint32, address, uint256) external {}
}
