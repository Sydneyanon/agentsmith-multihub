// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {TrailsRouter} from "src/TrailsRouter.sol";
import {TrailsRouterShim} from "src/TrailsRouterShim.sol";
import {IMulticall3} from "src/interfaces/IMulticall3.sol";
import {Factory} from "wallet-contracts-v3/Factory.sol";
import {Stage1Module} from "wallet-contracts-v3/Stage1Module.sol";

/// Faithful copy of the canonical Multicall3.aggregate3Value (mds1/multicall, deployed at 0xcA11...CA11).
/// Out-of-scope external dependency, etched at its canonical address.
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

/// Minimal stand-in for an external bridge (out of scope): pulls `amount` of token from msg.sender
/// and refunds any ETH above `fee` to msg.sender, like common bridge/relay contracts do.
contract MockBridge {
    uint256 public constant FEE = 0.01 ether;

    function bridge(address token, uint256 amount) external payable {
        if (token != address(0)) {
            ERC20(token).transferFrom(msg.sender, address(this), amount);
        }
        if (msg.value > FEE + (token == address(0) ? amount : 0)) {
            uint256 excess = msg.value - FEE - (token == address(0) ? amount : 0);
            (bool ok,) = msg.sender.call{value: excess}("");
            require(ok);
        }
    }
}

/// Minimal stand-in for an external DEX (out of scope): takes tokenIn from msg.sender, pays tokenOut to msg.sender.
contract MockDex {
    function swap(address tokenIn, address tokenOut, uint256 amountIn) external {
        ERC20(tokenIn).transferFrom(msg.sender, address(this), amountIn);
        TestToken(tokenOut).mint(msg.sender, amountIn * 2);
    }
}

abstract contract ABase is Test {
    address constant MC3 = 0xcA11bde05977b3631167028862bE2a173976CA11;
    bytes32 constant PH = 0xdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeefdeadbeef;

    TrailsRouter router;
    TrailsRouterShim shim;
    TestToken usdc;
    Factory factory;
    Stage1Module stage1;

    function setUp() public virtual {
        vm.etch(MC3, address(new Multicall3Copy()).code);
        router = new TrailsRouter();
        shim = new TrailsRouterShim(address(router));
        usdc = new TestToken();
        factory = new Factory();
        stage1 = new Stage1Module(address(factory), address(0));
    }

    /// Deploys a real Sequence v3 wallet (proxy + Stage1Module).
    function _newWallet(bytes32 salt) internal returns (address) {
        return factory.deploy(address(stage1), salt);
    }

    struct WCall {
        address to;
        uint256 value;
        bytes data;
        bool delegateCall;
        bool onlyFallback;
        uint8 behaviorOnError; // 0 ignore, 1 revert, 2 abort
    }

    /// Encodes calls in the Sequence v3 packed format (Payload.fromPackedCalls), space 0, no nonce.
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

    /// Runs a payload through the real wallet's Calls._execute. Pranking as the wallet stands in for
    /// a valid signature by the wallet's signer (the intent payload the backend signs).
    function _run(address wallet, WCall[] memory calls) internal {
        bytes memory packed = _pack(calls);
        vm.prank(wallet);
        (bool ok, bytes memory ret) = wallet.call(abi.encodeWithSignature("selfExecute(bytes)", packed));
        if (!ok) {
            assembly {
                revert(add(ret, 32), mload(ret))
            }
        }
    }

    function _shimData(bytes memory inner, uint256 callValue) internal pure returns (bytes memory) {
        return abi.encode(inner, callValue);
    }

    function _mc(IMulticall3.Call3Value[] memory calls) internal pure returns (bytes memory) {
        return abi.encodeWithSelector(IMulticall3.aggregate3Value.selector, calls);
    }
}
