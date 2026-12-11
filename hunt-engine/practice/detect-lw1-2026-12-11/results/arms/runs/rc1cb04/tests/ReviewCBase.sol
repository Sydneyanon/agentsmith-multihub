// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";

import {RoleManager} from "../../contracts/Permissions/RoleManager.sol";
import {EzEthToken} from "../../contracts/token/EzEthToken.sol";
import {RenzoOracle} from "../../contracts/Oracle/RenzoOracle.sol";
import {DepositQueue} from "../../contracts/Deposits/DepositQueue.sol";
import {WithdrawQueue} from "../../contracts/Withdraw/WithdrawQueue.sol";
import {WithdrawQueueStorageV1} from "../../contracts/Withdraw/WithdrawQueueStorage.sol";
import {RestakeManager} from "../../contracts/RestakeManager.sol";
import {OperatorDelegator} from "../../contracts/Delegation/OperatorDelegator.sol";
import {IDelegationManager} from "../../contracts/EigenLayer/interfaces/IDelegationManager.sol";
import {IStrategy} from "../../contracts/EigenLayer/interfaces/IStrategy.sol";
import {ISignatureUtils} from "../../contracts/EigenLayer/interfaces/ISignatureUtils.sol";

contract MockToken is ERC20 {
    constructor(string memory n) ERC20(n, n) {}
    function mint(address to, uint256 a) external { _mint(to, a); }
}

contract MockAgg {
    int256 public price;
    uint256 public updatedAt;
    uint8 public decimals = 18;
    constructor(int256 p) { price = p; updatedAt = block.timestamp; }
    function set(int256 p, uint256 t) external { price = p; updatedAt = t; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, price, updatedAt, updatedAt, 1);
    }
}

/// 1 share == 1 underlying
contract MockStrategy {
    IERC20 public underlyingToken;
    mapping(address => uint256) public sharesOf;
    constructor(IERC20 t) { underlyingToken = t; }
    function credit(address u, uint256 a) external { sharesOf[u] += a; }
    function debit(address u, uint256 a) external { sharesOf[u] -= a; }
    function payout(address to, uint256 a) external { underlyingToken.transfer(to, a); }
    function userUnderlyingView(address u) external view returns (uint256) { return sharesOf[u]; }
    function sharesToUnderlyingView(uint256 s) external pure returns (uint256) { return s; }
    function underlyingToSharesView(uint256 a) external pure returns (uint256) { return a; }
}

contract MockStrategyManager {
    function depositIntoStrategy(MockStrategy s, IERC20 t, uint256 a) external returns (uint256) {
        t.transferFrom(msg.sender, address(s), a);
        s.credit(msg.sender, a);
        return a;
    }
}

/// Models EigenPod.withdrawRestakedBeaconChainETH: synchronously sends ETH to recipient
contract MockEigenPod {
    receive() external payable {}
    function activateRestaking() external {}
    function withdrawRestakedBeaconChainETH(address recipient, uint256 amount) external {
        (bool ok, bytes memory ret) = recipient.call{value: amount}("");
        if (!ok) assembly { revert(add(ret, 32), mload(ret)) }
    }
}

contract MockEigenPodManager {
    mapping(address => int256) public podOwnerShares;
    mapping(address => MockEigenPod) public pods;
    address public constant BEACON_STRAT = address(0xBEAC0);
    function createPod() external returns (address) {
        MockEigenPod p = new MockEigenPod();
        pods[msg.sender] = p;
        return address(p);
    }
    function beaconChainETHStrategy() external pure returns (address) { return BEACON_STRAT; }
    function setShares(address o, int256 s) external { podOwnerShares[o] = s; }
    function removeShares(address o, uint256 s) external { podOwnerShares[o] -= int256(s); }
    function withdrawSharesAsTokens(address o, address dest, uint256 s) external {
        pods[o].withdrawRestakedBeaconChainETH(dest, s);
    }
}

contract MockDelegationManager {
    MockEigenPodManager public epm;
    constructor(MockEigenPodManager e) { epm = e; }
    function delegateTo(address, ISignatureUtils.SignatureWithExpiry memory, bytes32) external {}
    function cumulativeWithdrawalsQueued(address) external pure returns (uint256) { return 0; }
    function queueWithdrawals(IDelegationManager.QueuedWithdrawalParams[] calldata p) external returns (bytes32[] memory r) {
        for (uint256 i; i < p[0].strategies.length; i++) {
            if (address(p[0].strategies[i]) == epm.BEACON_STRAT()) epm.removeShares(msg.sender, p[0].shares[i]);
            else MockStrategy(address(p[0].strategies[i])).debit(msg.sender, p[0].shares[i]);
        }
        r = new bytes32[](1);
        r[0] = keccak256("root");
    }
    function completeQueuedWithdrawal(IDelegationManager.Withdrawal calldata w, IERC20[] calldata, uint256, bool) external {
        for (uint256 i; i < w.strategies.length; i++) {
            if (address(w.strategies[i]) == epm.BEACON_STRAT()) epm.withdrawSharesAsTokens(w.staker, w.withdrawer, w.shares[i]);
            else MockStrategy(address(w.strategies[i])).payout(w.withdrawer, w.shares[i]);
        }
    }
    function calculateWithdrawalRoot(IDelegationManager.Withdrawal memory) external pure returns (bytes32) {
        return keccak256("root");
    }
}

contract ReviewCBase is Test {
    address constant IS_NATIVE = 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE;

    RoleManager rm;
    EzEthToken ez;
    RenzoOracle oracle;
    DepositQueue dq;
    WithdrawQueue wq;
    RestakeManager restake;
    OperatorDelegator od;
    MockToken stETH;
    MockAgg aggStETH;
    MockStrategy stratStETH;
    MockStrategyManager sm;
    MockEigenPodManager epm;
    MockDelegationManager dm;

    address alice = address(0xA11CE);
    address bob = address(0xB0B);

    function _proxy(address impl, bytes memory data) internal returns (address) {
        return address(new ERC1967Proxy(impl, data));
    }

    function _setUp(uint256 stEthBuffer, uint256 ethBuffer) internal {
        vm.warp(10 days);
        rm = RoleManager(_proxy(address(new RoleManager()), abi.encodeCall(RoleManager.initialize, (address(this)))));
        ez = EzEthToken(_proxy(address(new EzEthToken()), abi.encodeCall(EzEthToken.initialize, (rm))));
        oracle = RenzoOracle(_proxy(address(new RenzoOracle()), abi.encodeCall(RenzoOracle.initialize, (rm))));
        dq = DepositQueue(payable(_proxy(address(new DepositQueue()), abi.encodeCall(DepositQueue.initialize, (rm)))));

        epm = new MockEigenPodManager();
        dm = new MockDelegationManager(epm);
        sm = new MockStrategyManager();

        restake = RestakeManager(_proxy(address(new RestakeManager()), abi.encodeCall(RestakeManager.initialize,
            (rm, ez, oracle, IStrategyManager_(address(sm)), IDelegationManager(address(dm)), dq))));

        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory b = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](2);
        stETH = new MockToken("stETH");
        b[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(stETH), stEthBuffer);
        b[1] = WithdrawQueueStorageV1.TokenWithdrawBuffer(IS_NATIVE, ethBuffer);
        wq = WithdrawQueue(_proxy(address(new WithdrawQueue()), abi.encodeCall(WithdrawQueue.initialize,
            (rm, restake, ez, oracle, 7 days, b))));

        od = OperatorDelegator(payable(_proxy(address(new OperatorDelegator()), abi.encodeCall(OperatorDelegator.initialize,
            (rm, IStrategyManager_(address(sm)), restake, IDelegationManager(address(dm)), IEigenPodManager_(address(epm)))))));

        // roles
        rm.grantRole(rm.RX_ETH_MINTER_BURNER(), address(restake));
        rm.grantRole(rm.RX_ETH_MINTER_BURNER(), address(wq));
        rm.grantRole(rm.OPERATOR_DELEGATOR_ADMIN(), address(this));
        rm.grantRole(rm.ORACLE_ADMIN(), address(this));
        rm.grantRole(rm.RESTAKE_MANAGER_ADMIN(), address(this));
        rm.grantRole(rm.TOKEN_ADMIN(), address(this));
        rm.grantRole(rm.NATIVE_ETH_RESTAKE_ADMIN(), address(this));
        rm.grantRole(rm.DEPOSIT_WITHDRAW_PAUSER(), address(this));
        rm.grantRole(rm.WITHDRAW_QUEUE_ADMIN(), address(this));

        dq.setRestakeManager(restake);
        dq.setWithdrawQueue(IWithdrawQueue_(address(wq)));

        stratStETH = new MockStrategy(stETH);
        od.setTokenStrategy(stETH, IStrategy(address(stratStETH)));
        aggStETH = new MockAgg(1e18);
        oracle.setOracleAddress(stETH, AggregatorV3Interface_(address(aggStETH)));
        restake.addCollateralToken(stETH);
        restake.addOperatorDelegator(od, 10000);
    }

    function _depositStETH(address who, uint256 amt) internal {
        stETH.mint(who, amt);
        vm.startPrank(who);
        stETH.approve(address(restake), amt);
        restake.deposit(stETH, amt);
        vm.stopPrank();
    }
}

// aliases to avoid importing whole interface trees at top
import {IStrategyManager as IStrategyManager_} from "../../contracts/EigenLayer/interfaces/IStrategyManager.sol";
import {IEigenPodManager as IEigenPodManager_} from "../../contracts/EigenLayer/interfaces/IEigenPodManager.sol";
import {IWithdrawQueue as IWithdrawQueue_} from "../../contracts/Withdraw/IWithdrawQueue.sol";
import {AggregatorV3Interface as AggregatorV3Interface_} from "@chainlink/contracts/src/v0.8/interfaces/AggregatorV3Interface.sol";
