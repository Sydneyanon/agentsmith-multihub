// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {TrailsRouter} from "src/TrailsRouter.sol";
import {TrailsRouterShim} from "src/TrailsRouterShim.sol";
import {IMulticall3} from "src/interfaces/IMulticall3.sol";
import {Factory} from "wallet-contracts-v3/Factory.sol";
import {Stage1Module} from "wallet-contracts-v3/Stage1Module.sol";
import {Payload} from "wallet-contracts-v3/modules/Payload.sol";

/// Faithful copy of the canonical Multicall3.aggregate3Value (out-of-scope dependency, etched at 0xcA11...CA11).
contract Multicall3Copy {
    struct Call3Value {
        address target;
        bool allowFailure;
        uint256 value;
        bytes callData;
    }

    struct Result {
        bool success;
        bytes returnData;
    }

    function aggregate3Value(Call3Value[] calldata calls) public payable returns (Result[] memory returnData) {
        uint256 valAccumulator;
        uint256 length = calls.length;
        returnData = new Result[](length);
        Call3Value calldata calli;
        for (uint256 i = 0; i < length;) {
            Result memory result = returnData[i];
            calli = calls[i];
            uint256 val = calli.value;
            unchecked {
                valAccumulator += val;
            }
            (result.success, result.returnData) = calli.target.call{value: val}(calli.callData);
            assembly {
                if iszero(or(calldataload(add(calli, 0x20)), mload(result))) {
                    mstore(0x00, 0x08c379a000000000000000000000000000000000000000000000000000000000)
                    mstore(0x04, 0x0000000000000000000000000000000000000000000000000000000000000020)
                    mstore(0x24, 0x0000000000000000000000000000000000000000000000000000000000000017)
                    mstore(0x44, 0x4d756c746963616c6c333a2063616c6c206661696c6564000000000000000000)
                    revert(0x00, 0x84)
                }
            }
            unchecked {
                ++i;
            }
        }
        require(msg.value == valAccumulator, "Multicall3: value mismatch");
    }
}

contract TestToken is ERC20 {
    constructor() ERC20("USD Coin", "USDC") {}

    function mint(address to, uint256 amt) external {
        _mint(to, amt);
    }
}

/// Tether-style token: no bool return values, and approve() reverts when changing a non-zero allowance to
/// another non-zero value (the rule mainnet USDT enforces). Out-of-scope external token.
contract UsdtLike {
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;

    function mint(address to, uint256 amt) external {
        balanceOf[to] += amt;
    }

    function approve(address spender, uint256 value) external {
        require(!((value != 0) && (allowance[msg.sender][spender] != 0)), "USDT: reset allowance first");
        allowance[msg.sender][spender] = value;
    }

    function transfer(address to, uint256 value) external {
        balanceOf[msg.sender] -= value;
        balanceOf[to] += value;
    }

    function transferFrom(address from, address to, uint256 value) external {
        allowance[from][msg.sender] -= value;
        balanceOf[from] -= value;
        balanceOf[to] += value;
    }
}

/// Stand-in for an external bridge: pulls `amount` of `token` from msg.sender and records the destination.
contract MockBridge {
    mapping(address => uint256) public bridged; // recipient => amount
    uint256 public burn; // optional gas burn (loop iterations) to model a heavy bridge route

    function setBurn(uint256 n) external {
        burn = n;
    }

    function bridge(address token, uint256 amount, address recipient) external payable {
        if (token != address(0)) {
            (bool ok,) =
                token.call(abi.encodeWithSignature("transferFrom(address,address,uint256)", msg.sender, address(this), amount));
            require(ok, "pull failed");
        } else {
            require(msg.value == amount, "value");
        }
        uint256 x;
        for (uint256 i = 0; i < burn; i++) {
            x = uint256(keccak256(abi.encode(x, i)));
        }
        bridged[recipient] += amount;
    }
}

/// Stand-in for a destination protocol (lending pool): pulls `amount` from msg.sender on behalf of `onBehalf`.
contract MockVault {
    mapping(address => uint256) public deposits;

    function deposit(address token, uint256 amount, address onBehalf) external {
        ERC20(token).transferFrom(msg.sender, address(this), amount);
        deposits[onBehalf] += amount;
    }
}

abstract contract DBase is Test {
    address constant MC3 = 0xcA11bde05977b3631167028862bE2a173976CA11;
    bytes32 constant PH = 0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef;

    TrailsRouter router;
    TrailsRouterShim shim;
    TestToken usdc;
    UsdtLike usdt;
    MockBridge bridge;
    MockVault vault;
    Factory factory;
    Stage1Module stage1;

    address user = makeAddr("user");
    address feeCollector = makeAddr("feeCollector");
    address attacker = makeAddr("attacker");
    address relayer = makeAddr("relayer");

    function setUp() public virtual {
        vm.etch(MC3, address(new Multicall3Copy()).code);
        router = new TrailsRouter();
        shim = new TrailsRouterShim(address(router));
        usdc = new TestToken();
        usdt = new UsdtLike();
        bridge = new MockBridge();
        vault = new MockVault();
        factory = new Factory();
        stage1 = new Stage1Module(address(factory), address(0));
    }

    // ---------------------------------------------------------------------
    // Sequence v3 payload helpers (real wallet, real Calls.execute, real BaseSig)
    // ---------------------------------------------------------------------

    struct WCall {
        address to;
        uint256 value;
        bytes data;
        bool delegateCall;
        bool onlyFallback;
        uint8 behaviorOnError; // 0 ignore, 1 revert, 2 abort
    }

    /// Packed calls (Payload.fromPackedCalls): space 0, nonce 0.
    function _pack(WCall[] memory calls) internal pure returns (bytes memory p) {
        p = abi.encodePacked(uint8(0x01), uint8(calls.length));
        for (uint256 i = 0; i < calls.length; i++) {
            WCall memory c = calls[i];
            uint8 flags = 0x04; // has data
            if (c.value > 0) flags |= 0x02;
            if (c.delegateCall) flags |= 0x10;
            if (c.onlyFallback) flags |= 0x20;
            flags |= uint8(c.behaviorOnError) << 6;
            p = abi.encodePacked(p, flags, c.to);
            if (c.value > 0) p = abi.encodePacked(p, c.value);
            p = abi.encodePacked(p, uint24(c.data.length), c.data);
        }
    }

    function _decoded(WCall[] memory calls) internal pure returns (Payload.Decoded memory d) {
        d.kind = Payload.KIND_TRANSACTIONS;
        d.calls = new Payload.Call[](calls.length);
        for (uint256 i = 0; i < calls.length; i++) {
            d.calls[i] = Payload.Call({
                to: calls[i].to,
                value: calls[i].value,
                data: calls[i].data,
                gasLimit: 0,
                delegateCall: calls[i].delegateCall,
                onlyFallback: calls[i].onlyFallback,
                behaviorOnError: calls[i].behaviorOnError
            });
        }
    }

    /// The "intent address": a counterfactual Sequence v3 wallet whose configuration is a single
    /// any-address-subdigest leaf committing to exactly this payload (threshold 1, no checkpointer).
    /// Anyone holding the payload can execute it, nobody can execute anything else.
    function _intentDigest(WCall[] memory calls) internal view returns (bytes32) {
        return Payload.hashFor(_decoded(calls), address(0));
    }

    function _imageHash(bytes32 digest) internal pure returns (bytes32 h) {
        h = keccak256(abi.encodePacked("Sequence any address subdigest:\n", digest));
        h = keccak256(abi.encodePacked(h, uint256(1))); // threshold
        h = keccak256(abi.encodePacked(h, uint256(0))); // checkpoint
        h = keccak256(abi.encodePacked(h, uint256(0))); // checkpointer
    }

    function _intentAddress(WCall[] memory calls) internal view returns (address) {
        bytes32 salt = _imageHash(_intentDigest(calls));
        return address(
            uint160(uint256(keccak256(abi.encodePacked(hex"ff", address(factory), salt, stage1.INIT_CODE_HASH()))))
        );
    }

    function _deployIntent(WCall[] memory calls) internal returns (address w) {
        w = factory.deploy(address(stage1), _imageHash(_intentDigest(calls)));
        assertEq(w, _intentAddress(calls), "intent address");
    }

    function _sig(WCall[] memory calls) internal view returns (bytes memory) {
        // signature flag 0x00 (normal, no checkpoint bytes, 1-byte threshold), threshold 1,
        // leaf FLAG_SIGNATURE_ANY_ADDRESS_SUBDIGEST (0x8 in the high nibble) + digest
        return abi.encodePacked(uint8(0x00), uint8(0x01), uint8(0x80), _intentDigest(calls));
    }

    /// Execute the intent payload through the real wallet from `caller` (any EOA), optionally with a gas cap.
    function _exec(address caller, address wallet, WCall[] memory calls, uint256 gasCap)
        internal
        returns (bool ok, bytes memory ret)
    {
        bytes memory cd = abi.encodeWithSignature("execute(bytes,bytes)", _pack(calls), _sig(calls));
        vm.prank(caller);
        if (gasCap == 0) {
            (ok, ret) = wallet.call(cd);
        } else {
            (ok, ret) = wallet.call{gas: gasCap}(cd);
        }
    }

    function _shimData(bytes memory inner, uint256 callValue) internal pure returns (bytes memory) {
        return abi.encode(inner, callValue);
    }

    function _mc(IMulticall3.Call3Value[] memory calls) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(IMulticall3.aggregate3Value.selector, calls);
    }
}
