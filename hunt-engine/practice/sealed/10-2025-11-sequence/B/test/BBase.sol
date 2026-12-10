// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;

import {Test} from "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {ERC20Permit} from "@openzeppelin/contracts/token/ERC20/extensions/ERC20Permit.sol";
import {IDelegatedExtension} from "wallet-contracts-v3/modules/interfaces/IDelegatedExtension.sol";

// Minimal copy of the canonical Multicall3.aggregate3Value, deployed at 0xcA11..CA11. Only the
// one function the router allows is reproduced. This is environment setup, not protocol state.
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
        for (uint256 i = 0; i < length; i++) {
            Result memory result = returnData[i];
            Call3Value calldata calli = calls[i];
            uint256 val = calli.value;
            unchecked {
                valAccumulator += val;
            }
            (result.success, result.returnData) = calli.target.call{value: val}(calli.callData);
            if (!calli.allowFailure && !result.success) revert("Multicall3: call failed");
        }
        require(msg.value == valAccumulator, "Multicall3: value mismatch");
    }
}

contract TestToken is ERC20, ERC20Permit {
    constructor() ERC20("USD Coin", "USDC") ERC20Permit("USD Coin") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function decimals() public pure override returns (uint8) {
        return 6;
    }
}

// Fee-on-transfer token (1% burned on each transfer) for the FoT check.
contract FotToken is ERC20 {
    constructor() ERC20("FOT", "FOT") {}

    function mint(address to, uint256 a) external {
        _mint(to, a);
    }

    function _update(address from, address to, uint256 value) internal override {
        if (from != address(0) && to != address(0)) {
            uint256 fee = value / 100;
            super._update(from, address(0), fee);
            super._update(from, to, value - fee);
        } else {
            super._update(from, to, value);
        }
    }
}

// Stand-in for an external bridge/DEX (out of scope).
contract BridgeStub {
    event Bridged(address token, uint256 amount, address to);

    function bridgeERC20(address token, uint256 amount, address to) external {
        ERC20(token).transferFrom(msg.sender, address(this), amount);
        emit Bridged(token, amount, to);
    }

    // Native bridge charging `cost`, refunding the excess value to msg.sender.
    function bridgeNative(uint256 cost, address to) external payable {
        require(msg.value >= cost, "low");
        emit Bridged(address(0), cost, to);
        if (msg.value > cost) {
            (bool ok,) = msg.sender.call{value: msg.value - cost}("");
            require(ok, "refund");
        }
    }

    receive() external payable {}
}

// Stand-in for the out-of-scope Sequence v3 wallet execute loop. Mirrors
// lib/wallet-contracts-v3/src/modules/Calls.sol:62-122: delegate calls are encoded as
// handleSequenceDelegateCall(opHash, startingGas, i, numCalls, space, data); onlyFallback and
// behaviorOnError IGNORE/REVERT/ABORT semantics match. Signature validation is omitted (the
// relayer-submitted payload is assumed validly signed).
contract SeqWalletStandIn {
    struct Call {
        address to;
        uint256 value;
        bytes data;
        bool delegateCall;
        bool onlyFallback;
        uint256 behaviorOnError; // 0 ignore, 1 revert, 2 abort
    }

    event CallFailed(bytes32 opHash, uint256 index, bytes ret);
    event CallSucceeded(bytes32 opHash, uint256 index);

    function run(bytes32 opHash, Call[] calldata calls) external payable {
        bool errorFlag = false;
        uint256 n = calls.length;
        for (uint256 i = 0; i < n; i++) {
            Call calldata c = calls[i];
            if (c.onlyFallback && !errorFlag) continue;
            errorFlag = false;
            bool success;
            bytes memory ret;
            if (c.delegateCall) {
                (success, ret) = c.to.delegatecall(
                    abi.encodeWithSelector(
                        IDelegatedExtension.handleSequenceDelegateCall.selector,
                        opHash,
                        gasleft(),
                        i,
                        n,
                        uint256(0),
                        c.data
                    )
                );
            } else {
                (success, ret) = c.to.call{value: c.value}(c.data);
            }
            if (!success) {
                if (c.behaviorOnError == 0) {
                    errorFlag = true;
                    emit CallFailed(opHash, i, ret);
                    continue;
                } else if (c.behaviorOnError == 1) {
                    assembly {
                        revert(add(ret, 32), mload(ret))
                    }
                } else {
                    break;
                }
            }
            emit CallSucceeded(opHash, i);
        }
    }

    receive() external payable {}
}
