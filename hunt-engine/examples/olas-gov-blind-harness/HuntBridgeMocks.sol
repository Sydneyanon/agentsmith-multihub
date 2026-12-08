// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Offline mocks for the olas-governance BLIND harness (hunt-engine). Everything runs in one EVM: "L1" and every "L2"
// are the same chain, each L2 is identified by the chain id its contracts are configured with.
// Each bridge mock is BOTH the L1 entry point the Timelock calls and the L2 endpoint that delivers to the L2 receiver,
// with the same external interface the in-scope / in-repo contracts call:
//   Optimism  : L1CrossDomainMessenger.sendMessage(address,bytes,uint32) / L2 CDM.xDomainMessageSender()
//   Gnosis    : AMB requireToPassMessage(address,bytes,uint256) / AMB(home).messageSender()
//   Polygon   : FxRoot.sendMessageToChild(address,bytes) / FxChild -> processMessageFromRoot(stateId, rootSender, data)
//   Arbitrum  : Inbox.(unsafe)createRetryableTicket(8 args) / L2 call from the aliased L1 sender
//   Wormhole  : Relayer.quoteEVMDeliveryPrice + sendPayloadToEvm (5- and 7-arg) / receiveWormholeMessages(payload,
//               additionalVaas, sourceAddress, sourceChain, deliveryHash); Core.messageFee; TokenBridge.transferTokens
// A delivery is a separate step (relay(id)), so the fuzzer chooses ordering, retries and replays.
// Every message is stamped at L1 send time with the origin of the transaction that sent it (HuntCtx.origin): DAO, CM
// (community multisig op through the Timelock, guard active), CM_UNGUARDED (guard paused at schedule time), or ATTACKER
// (L1 sender is not an authorised governance contract). The stamp is restored during delivery so that HuntTarget can
// record "who really caused this privileged call".
import {vm} from "@chimera/Hevm.sol";

interface IHuntRelay { function relay(uint256 id) external returns (bool); }

interface IHuntERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
}

/// Shared context: current origin stamp + log of every privileged call that reached a HuntTarget.
contract HuntCtx {
    uint8 public constant NONE = 0;
    uint8 public constant DAO = 1;
    uint8 public constant CM = 2;
    uint8 public constant CM_UNGUARDED = 3;
    uint8 public constant ATTACKER = 4;

    struct Call { uint256 chainId; address target; bytes4 selector; uint256 value; uint8 origin; }

    address public immutable admin;
    mapping(address => bool) public writer;
    uint8 public origin;
    Call[] internal _calls;

    constructor() { admin = msg.sender; writer[msg.sender] = true; }

    function setWriter(address w, bool s) external { require(msg.sender == admin, "ctx: admin"); writer[w] = s; }
    function setOrigin(uint8 o) external returns (uint8 prev) {
        require(writer[msg.sender], "ctx: writer");
        prev = origin; origin = o;
    }
    function log(uint256 chainId, bytes4 sel, uint256 value) external {
        require(writer[msg.sender], "ctx: writer");
        _calls.push(Call(chainId, msg.sender, sel, value, origin));
    }
    function numCalls() external view returns (uint256) { return _calls.length; }
    function getCall(uint256 i) external view returns (Call memory) { return _calls[i]; }
}

/// A protocol contract owned by a governance executor (Timelock on L1, the bridge receiver or the aliased Timelock
/// on L2). Every successful owner-only call is logged into HuntCtx with the current origin stamp.
contract HuntTarget {
    HuntCtx public immutable ctx;
    address public immutable owner;
    uint256 public immutable chain;
    uint256 public value;
    uint256 public other;

    constructor(HuntCtx c, address o, uint256 ch) { ctx = c; owner = o; chain = ch; }

    function _auth() internal view { require(msg.sender == owner, "HuntTarget: owner only"); }
    function setValue(uint256 v) external payable { _auth(); value = v; ctx.log(chain, msg.sig, msg.value); }
    function setOther(uint256 v) external payable { _auth(); other = v; ctx.log(chain, msg.sig, msg.value); }
    fallback() external payable {
        _auth();
        ctx.log(chain, msg.data.length >= 4 ? bytes4(msg.data[:4]) : bytes4(0), msg.value);
    }
}

abstract contract HuntBridgeBase {
    struct Msg {
        address l1Sender; address target; bytes data; uint256 value; uint8 tag; uint8 status; uint16 srcChain; uint16 dstChain;
    }
    HuntCtx public immutable ctx;
    address public immutable admin;
    mapping(address => bool) public authorizedL1;   // L1 governance senders (Timelock, WormholeRelayerTimelock)
    Msg[] internal _msgs;
    uint8 internal constant PENDING = 0;
    uint8 internal constant DONE = 1;
    uint8 internal constant FAILED = 2;

    constructor(HuntCtx c) { ctx = c; admin = msg.sender; }

    function setAuthorizedL1(address a, bool s) external { require(msg.sender == admin, "bridge: admin"); authorizedL1[a] = s; }
    function numMsgs() external view returns (uint256) { return _msgs.length; }
    function msgInfo(uint256 id) external view returns (address l1Sender, address target, uint256 value, uint8 tag, uint8 status) {
        Msg storage m = _msgs[id];
        return (m.l1Sender, m.target, m.value, m.tag, m.status);
    }
    function msgData(uint256 id) external view returns (bytes memory) { return _msgs[id].data; }

    function _tag(address sender) internal view returns (uint8) {
        if (!authorizedL1[sender]) return 4; // ATTACKER
        uint8 o = ctx.origin();
        return o == 0 ? 1 : o;               // authorised sender outside a tagged execution = DAO
    }
    function _queue(address sender, address target, bytes memory data, uint256 value) internal returns (uint256 id) {
        id = _msgs.length;
        _msgs.push(Msg(sender, target, data, value, _tag(sender), PENDING, 0, 0));
    }
}

/// Optimism / Base: L1CrossDomainMessenger + L2CrossDomainMessenger.
contract HuntOptimismCDM is HuntBridgeBase {
    address internal constant DEFAULT_L2_SENDER = 0x000000000000000000000000000000000000dEaD;
    address internal _xSender = DEFAULT_L2_SENDER;
    constructor(HuntCtx c) HuntBridgeBase(c) {}

    function sendMessage(address _target, bytes calldata _message, uint32) external payable {
        _queue(msg.sender, _target, _message, msg.value);
    }
    function xDomainMessageSender() external view returns (address) {
        require(_xSender != DEFAULT_L2_SENDER, "CrossDomainMessenger: xDomainMessageSender is not set");
        return _xSender;
    }
    /// relayMessage: a failed message stays replayable (OP semantics), a successful one is never relayed again.
    function relay(uint256 id) external returns (bool ok) {
        Msg storage m = _msgs[id];
        require(m.status != DONE, "CDM: message already relayed");
        uint8 prev = ctx.setOrigin(m.tag);
        _xSender = m.l1Sender;
        (ok,) = m.target.call{value: m.value}(m.data);
        _xSender = DEFAULT_L2_SENDER;
        ctx.setOrigin(prev);
        m.status = ok ? DONE : FAILED;
    }
    receive() external payable {}
}

/// Gnosis: AMB foreign (requireToPassMessage) + AMB home (messageSender during execution). One attempt per message.
contract HuntGnosisAMB is HuntBridgeBase {
    address internal _sender;
    constructor(HuntCtx c) HuntBridgeBase(c) {}

    function requireToPassMessage(address _contract, bytes calldata _data, uint256) external returns (bytes32) {
        uint256 id = _queue(msg.sender, _contract, _data, 0);
        return bytes32(id);
    }
    function messageSender() external view returns (address) { return _sender; }
    function relay(uint256 id) external returns (bool ok) {
        Msg storage m = _msgs[id];
        require(m.status == PENDING, "AMB: already processed");
        uint8 prev = ctx.setOrigin(m.tag);
        _sender = m.l1Sender;
        (ok,) = m.target.call(m.data);
        _sender = address(0);
        ctx.setOrigin(prev);
        m.status = ok ? DONE : FAILED;
    }
}

interface IFxMessageProcessorHunt {
    function processMessageFromRoot(uint256 stateId, address rootMessageSender, bytes calldata data) external;
}

/// Polygon: FxRoot.sendMessageToChild + FxChild.onStateReceive -> processMessageFromRoot. One state sync per message.
contract HuntFxPortal is HuntBridgeBase {
    constructor(HuntCtx c) HuntBridgeBase(c) {}

    function sendMessageToChild(address _receiver, bytes calldata _data) external {
        _queue(msg.sender, _receiver, _data, 0);
    }
    function relay(uint256 id) external returns (bool ok) {
        Msg storage m = _msgs[id];
        require(m.status == PENDING, "Fx: state already synced");
        uint8 prev = ctx.setOrigin(m.tag);
        (ok,) = m.target.call(abi.encodeCall(IFxMessageProcessorHunt.processMessageFromRoot, (id + 1, m.l1Sender, m.data)));
        ctx.setOrigin(prev);
        m.status = ok ? DONE : FAILED;
    }
}

/// Arbitrum: Inbox retryable tickets; the L2 call comes from the aliased L1 sender. Failed tickets can be redeemed again.
contract HuntArbitrumInbox is HuntBridgeBase {
    uint160 internal constant OFFSET = uint160(0x1111000000000000000000000000000000001111);
    constructor(HuntCtx c) HuntBridgeBase(c) {}

    function applyL1ToL2Alias(address l1) public pure returns (address) { unchecked { return address(uint160(l1) + OFFSET); } }

    function _ticket(address to, uint256 l2CallValue, bytes calldata data) internal returns (uint256) {
        require(msg.value >= l2CallValue, "Inbox: insufficient value");
        return _queue(msg.sender, to, data, l2CallValue);
    }
    function createRetryableTicket(address to, uint256 l2CallValue, uint256, address, address, uint256, uint256,
        bytes calldata data) external payable returns (uint256) { return _ticket(to, l2CallValue, data); }
    function unsafeCreateRetryableTicket(address to, uint256 l2CallValue, uint256, address, address, uint256, uint256,
        bytes calldata data) external payable returns (uint256) { return _ticket(to, l2CallValue, data); }

    function relay(uint256 id) external returns (bool ok) {
        Msg storage m = _msgs[id];
        require(m.status != DONE, "Arb: ticket already redeemed");
        address a = applyL1ToL2Alias(m.l1Sender);
        uint8 prev = ctx.setOrigin(m.tag);
        vm.deal(a, a.balance + m.value);
        vm.prank(a);
        (ok,) = m.target.call{value: m.value}(m.data);
        ctx.setOrigin(prev);
        m.status = ok ? DONE : FAILED;
    }
    receive() external payable {}
}

interface IWormholeReceiverHunt {
    function receiveWormholeMessages(bytes memory payload, bytes[] memory additionalVaas, bytes32 sourceAddress,
        uint16 sourceChain, bytes32 deliveryHash) external payable;
}

/// Wormhole: one relayer contract used as the L1 relayer (sendPayloadToEvm) and as the L2 relayer that calls
/// receiveWormholeMessages. Messages may come from the L1 chain (`homeChain`) or, via sendFromForeignChain, from another
/// wormhole chain (an attacker contract there may even share the Timelock's address). The receiver is responsible for
/// replay protection: redeliver(id) delivers the same VAA (same deliveryHash) again.
contract HuntWormholeRelayer is HuntBridgeBase {
    uint16 public immutable homeChain;      // wormhole id of the L1 this relayer sits on (Ethereum = 2)
    uint16 public immutable l2Chain;        // wormhole id of the single L2 we model (deliverable target chain)
    uint256 public immutable baseCost;
    mapping(uint256 => bytes32) public deliveryHashOf;
    uint256 public sends;                   // number of successful sendPayloadToEvm calls (for accounting checks)
    uint256 public received;                // ETH received by sendPayloadToEvm
    constructor(HuntCtx c, uint16 _home, uint16 _l2, uint256 _cost) HuntBridgeBase(c) { homeChain = _home; l2Chain = _l2; baseCost = _cost; }

    function quoteEVMDeliveryPrice(uint16, uint256 receiverValue, uint256) public view
        returns (uint256 nativePriceQuote, uint256 targetChainRefundPerGasUnused)
    { return (baseCost + receiverValue, 1); }

    function _send(uint16 targetChain, address targetAddress, bytes memory payload, uint256 receiverValue, uint16 src,
        address sender) internal returns (uint64) {
        (uint256 price,) = quoteEVMDeliveryPrice(targetChain, receiverValue, 0);
        require(msg.value == price, "WormholeRelayer: invalid msg.value");
        uint256 id = _queue(sender, targetAddress, payload, receiverValue);
        _msgs[id].srcChain = src; _msgs[id].dstChain = targetChain;
        if (src != homeChain) _msgs[id].tag = 4;
        deliveryHashOf[id] = keccak256(abi.encode(address(this), src, id));
        sends++; received += msg.value;
        return uint64(id);
    }
    function sendPayloadToEvm(uint16 targetChain, address targetAddress, bytes memory payload, uint256 receiverValue,
        uint256) external payable returns (uint64) {
        return _send(targetChain, targetAddress, payload, receiverValue, homeChain, msg.sender);
    }
    function sendPayloadToEvm(uint16 targetChain, address targetAddress, bytes memory payload, uint256 receiverValue,
        uint256, uint16, address) external payable returns (uint64) {
        return _send(targetChain, targetAddress, payload, receiverValue, homeChain, msg.sender);
    }
    /// A message emitted on another wormhole chain by `sender` (attacker controlled).
    function sendFromForeignChain(uint16 srcChain, address sender, address targetAddress, bytes memory payload,
        uint256 receiverValue) external payable returns (uint64) {
        return _send(l2Chain, targetAddress, payload, receiverValue, srcChain, sender);
    }

    function _deliver(uint256 id) internal returns (bool ok) {
        Msg storage m = _msgs[id];
        if (m.dstChain != l2Chain) return false;        // not deliverable on the modelled L2
        uint8 prev = ctx.setOrigin(m.tag);
        try IWormholeReceiverHunt(m.target).receiveWormholeMessages{value: m.value}(m.data, new bytes[](0),
            bytes32(uint256(uint160(m.l1Sender))), m.srcChain, deliveryHashOf[id]) { ok = true; } catch { ok = false; }
        ctx.setOrigin(prev);
    }
    function relay(uint256 id) external returns (bool ok) {
        Msg storage m = _msgs[id];
        require(m.status == PENDING, "WormholeRelayer: delivered");
        ok = _deliver(id);
        m.status = ok ? DONE : FAILED;
    }
    /// Redelivery of the same VAA (same deliveryHash), e.g. a resend request or a second relayer.
    function redeliver(uint256 id) external returns (bool ok) {
        require(_msgs[id].status != PENDING, "WormholeRelayer: not yet delivered");
        ok = _deliver(id);
        if (ok) _msgs[id].status = DONE;
    }
    receive() external payable {}
}

/// Wormhole core (messageFee) + token bridge (transferTokens pulls the approved tokens).
contract HuntWormholeCoreTokenBridge {
    uint256 public immutable fee;
    uint256 public transfers;
    uint256 public tokensPulled;
    constructor(uint256 _fee) { fee = _fee; }
    function messageFee() external view returns (uint256) { return fee; }
    function transferTokens(address token, uint256 amount, uint16, bytes32, uint256, uint32) external payable
        returns (uint64 sequence)
    {
        require(msg.value == fee, "TokenBridge: fee");
        require(IHuntERC20(token).transferFrom(msg.sender, address(this), amount), "TokenBridge: pull");
        transfers++; tokensPulled += amount;
        return uint64(transfers);
    }
}

interface IHuntGuard {
    function checkTransaction(address to, uint256 value, bytes memory data, uint8 operation, uint256 safeTxGas,
        uint256 baseGas, uint256 gasPrice, address gasToken, address payable refundReceiver, bytes memory signatures,
        address msgSender) external;
    function checkAfterExecution(bytes32 txHash, bool success) external;
}

/// Minimal Gnosis Safe (community multisig): execTransaction asks the guard first (same 11 arguments as Safe v1.3),
/// then CALLs or DELEGATECALLs, reverts on failure (safeTxGas == 0 && gasPrice == 0), then checkAfterExecution.
/// The signer set is abstracted as `controller` (the harness). setGuard is self-call only, like the real Safe.
contract HuntSafe {
    address public guard;
    address public immutable controller;
    uint256 public delegateCalls;
    uint256 public selfCalls;
    constructor(address _controller) { controller = _controller; }

    function setGuard(address g) external {
        require(msg.sender == address(this) || (msg.sender == controller && guard == address(0)), "GS031");
        guard = g;
    }
    function execTransaction(address to, uint256 value, bytes calldata data, uint8 operation) external returns (bool success) {
        require(msg.sender == controller, "GS026");
        address g = guard;
        if (g != address(0)) {
            IHuntGuard(g).checkTransaction(to, value, data, operation, 0, 0, 0, address(0), payable(address(0)), "", msg.sender);
        }
        bytes memory ret;
        if (operation == 1) (success, ret) = to.delegatecall(data);
        else (success, ret) = to.call{value: value}(data);
        if (!success) { assembly { revert(add(ret, 32), mload(ret)) } }
        if (operation == 1) delegateCalls++;
        if (to == address(this)) selfCalls++;
        if (g != address(0)) IHuntGuard(g).checkAfterExecution(keccak256(data), success);
    }
    receive() external payable {}
}

/// Code a delegatecall from the Safe could run (writes the Safe's storage slot 0 = guard).
contract HuntDelegate {
    function clearSlot0() external { assembly { sstore(0, 0) } }
    function ping() external pure returns (uint256) { return 1; }
}
