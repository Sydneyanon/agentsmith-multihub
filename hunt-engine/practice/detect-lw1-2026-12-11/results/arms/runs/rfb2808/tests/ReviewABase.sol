// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/utils/Address.sol";

import "../../contracts/RestakeManager.sol";
import "../../contracts/Deposits/DepositQueue.sol";
import "../../contracts/Withdraw/WithdrawQueue.sol";
import "../../contracts/Oracle/RenzoOracle.sol";
import "../../contracts/token/EzEthToken.sol";
import "../../contracts/Delegation/OperatorDelegator.sol";
import "../../contracts/Permissions/IRoleManager.sol";
import "../../contracts/EigenLayer/interfaces/IDelegationManager.sol";
import "../../contracts/EigenLayer/interfaces/IStrategy.sol";

contract RA_RoleManager {
    mapping(address => bool) public ok;
    function set(address a, bool v) external { ok[a] = v; }
    function isRoleManagerAdmin(address a) external view returns (bool) { return ok[a]; }
    function isEzETHMinterBurner(address a) external view returns (bool) { return ok[a]; }
    function isOperatorDelegatorAdmin(address a) external view returns (bool) { return ok[a]; }
    function isOracleAdmin(address a) external view returns (bool) { return ok[a]; }
    function isRestakeManagerAdmin(address a) external view returns (bool) { return ok[a]; }
    function isTokenAdmin(address a) external view returns (bool) { return ok[a]; }
    function isNativeEthRestakeAdmin(address a) external view returns (bool) { return ok[a]; }
    function isERC20RewardsAdmin(address a) external view returns (bool) { return ok[a]; }
    function isDepositWithdrawPauser(address a) external view returns (bool) { return ok[a]; }
    function isBridgeAdmin(address a) external view returns (bool) { return ok[a]; }
    function isPriceFeedSender(address a) external view returns (bool) { return ok[a]; }
    function isWithdrawQueueAdmin(address a) external view returns (bool) { return ok[a]; }
}

contract RA_Token is ERC20 {
    constructor(string memory n) ERC20(n, n) {}
    function mint(address to, uint256 a) external { _mint(to, a); }
}

contract RA_Feed {
    int256 public price;
    constructor(int256 p) { price = p; }
    function setPrice(int256 p) external { price = p; }
    function decimals() external pure returns (uint8) { return 18; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (0, price, 0, block.timestamp, 0);
    }
}

/// 1:1 share/underlying strategy. Holds the underlying.
contract RA_Strategy {
    IERC20 public underlyingToken;
    mapping(address => uint256) public shares;
    address public sm;
    constructor(IERC20 t, address _sm) { underlyingToken = t; sm = _sm; }
    function addShares(address u, uint256 s) external { require(msg.sender == sm); shares[u] += s; }
    function removeShares(address u, uint256 s) external { require(msg.sender == sm); shares[u] -= s; }
    function sendOut(address to, uint256 a) external { require(msg.sender == sm); underlyingToken.transfer(to, a); }
    function userUnderlyingView(address u) external view returns (uint256) { return shares[u]; }
    function sharesToUnderlyingView(uint256 s) external pure returns (uint256) { return s; }
    function underlyingToSharesView(uint256 a) external pure returns (uint256) { return a; }
}

contract RA_EigenPod {
    address public podOwner;
    constructor(address o) { podOwner = o; }
    // M2: "Transfers `amountWei` in ether from this contract to the specified `recipient` address" (IEigenPod.sol:124)
    function withdrawRestakedBeaconChainETH(address recipient, uint256 amount) external {
        Address.sendValue(payable(recipient), amount);
    }
    receive() external payable {}
}

contract RA_EigenPodManager {
    mapping(address => address) public pods;
    address public constant BEACON = address(0xBEAC0);
    function createPod() external returns (address) {
        RA_EigenPod p = new RA_EigenPod(msg.sender);
        pods[msg.sender] = address(p);
        return address(p);
    }
    function podOwnerShares(address) external pure returns (int256) { return 0; }
    function beaconChainETHStrategy() external pure returns (address) { return BEACON; }
}

/// Plays both StrategyManager and DelegationManager (M2 semantics, simplified)
contract RA_EL {
    RA_EigenPodManager public epm;
    uint256 public nonce;
    constructor(RA_EigenPodManager _epm) { epm = _epm; }

    function depositIntoStrategy(address strategy, IERC20 token, uint256 amount) external returns (uint256) {
        token.transferFrom(msg.sender, strategy, amount);
        RA_Strategy(strategy).addShares(msg.sender, amount);
        return amount;
    }

    function cumulativeWithdrawalsQueued(address) external view returns (uint256) { return nonce; }

    function queueWithdrawals(IDelegationManager.QueuedWithdrawalParams[] calldata p) external returns (bytes32[] memory r) {
        r = new bytes32[](p.length);
        for (uint256 i; i < p.length; i++) {
            for (uint256 j; j < p[i].strategies.length; j++) {
                if (address(p[i].strategies[j]) != epm.BEACON()) {
                    RA_Strategy(address(p[i].strategies[j])).removeShares(msg.sender, p[i].shares[j]);
                }
            }
            r[i] = keccak256(abi.encode(msg.sender, nonce++));
        }
    }

    function completeQueuedWithdrawal(
        IDelegationManager.Withdrawal calldata w,
        IERC20[] calldata,
        uint256,
        bool
    ) external {
        for (uint256 j; j < w.strategies.length; j++) {
            if (address(w.strategies[j]) == epm.BEACON()) {
                // M2: EigenPodManager.withdrawSharesAsTokens -> EigenPod.withdrawRestakedBeaconChainETH(withdrawer)
                RA_EigenPod(payable(epm.pods(w.staker))).withdrawRestakedBeaconChainETH(w.withdrawer, w.shares[j]);
            } else {
                RA_Strategy(address(w.strategies[j])).sendOut(w.withdrawer, w.shares[j]);
            }
        }
    }

    function calculateWithdrawalRoot(IDelegationManager.Withdrawal memory w) external pure returns (bytes32) {
        return keccak256(abi.encode(w.staker, w.nonce));
    }

    // allow test to call strategy functions through SM
    function addSharesTo(address strategy, address u, uint256 s) external { RA_Strategy(strategy).addShares(u, s); }
}

contract ReviewABase is Test {
    address admin = address(0xA11CE);
    address alice = address(0xA1);
    address bob = address(0xB0B);

    RA_RoleManager rm;
    RA_EigenPodManager epm;
    RA_EL el;
    RestakeManager restake;
    DepositQueue dq;
    WithdrawQueue wq;
    RenzoOracle oracle;
    EzEthToken ezETH;
    OperatorDelegator od;

    RA_Token tokA; // collateral 0 (e.g. stETH, price 1.0)
    RA_Token tokB; // collateral 1 (e.g. wBETH, price 2.0 for clarity)
    RA_Feed feedA;
    RA_Feed feedB;
    RA_Strategy stratA;
    RA_Strategy stratB;

    address constant IS_NATIVE = 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE;

    function _proxy(address impl, bytes memory data) internal returns (address) {
        return address(new ERC1967Proxy(impl, data));
    }

    function _setUpProtocol(uint256 bufA, uint256 bufB, uint256 bufEth) internal {
        vm.warp(10 days);
        rm = new RA_RoleManager();
        rm.set(admin, true);
        epm = new RA_EigenPodManager();
        el = new RA_EL(epm);

        ezETH = EzEthToken(_proxy(address(new EzEthToken()), abi.encodeCall(EzEthToken.initialize, (IRoleManager(address(rm))))));
        oracle = RenzoOracle(_proxy(address(new RenzoOracle()), abi.encodeCall(RenzoOracle.initialize, (IRoleManager(address(rm))))));
        dq = DepositQueue(payable(_proxy(address(new DepositQueue()), abi.encodeCall(DepositQueue.initialize, (IRoleManager(address(rm)))))));
        restake = RestakeManager(_proxy(address(new RestakeManager()), abi.encodeCall(
            RestakeManager.initialize,
            (IRoleManager(address(rm)), IEzEthToken(address(ezETH)), IRenzoOracle(address(oracle)),
             IStrategyManager(address(el)), IDelegationManager(address(el)), IDepositQueue(address(dq)))
        )));
        od = OperatorDelegator(payable(_proxy(address(new OperatorDelegator()), abi.encodeCall(
            OperatorDelegator.initialize,
            (IRoleManager(address(rm)), IStrategyManager(address(el)), IRestakeManager(address(restake)),
             IDelegationManager(address(el)), IEigenPodManager(address(epm)))
        ))));

        tokA = new RA_Token("A");
        tokB = new RA_Token("B");
        feedA = new RA_Feed(1e18);
        feedB = new RA_Feed(2e18);
        stratA = new RA_Strategy(tokA, address(el));
        stratB = new RA_Strategy(tokB, address(el));

        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory bufs = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](3);
        bufs[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(tokA), bufA);
        bufs[1] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(tokB), bufB);
        bufs[2] = WithdrawQueueStorageV1.TokenWithdrawBuffer(IS_NATIVE, bufEth);
        wq = WithdrawQueue(payable(_proxy(address(new WithdrawQueue()), abi.encodeCall(
            WithdrawQueue.initialize,
            (IRoleManager(address(rm)), IRestakeManager(address(restake)), IEzEthToken(address(ezETH)),
             IRenzoOracle(address(oracle)), 1 days, bufs)
        ))));

        rm.set(address(restake), true); // minter/burner
        rm.set(address(wq), true); // burner

        vm.startPrank(admin);
        oracle.setOracleAddress(IERC20(address(tokA)), AggregatorV3Interface(address(feedA)));
        oracle.setOracleAddress(IERC20(address(tokB)), AggregatorV3Interface(address(feedB)));
        dq.setRestakeManager(IRestakeManager(address(restake)));
        dq.setWithdrawQueue(IWithdrawQueue(address(wq)));
        restake.addOperatorDelegator(IOperatorDelegator(address(od)), 100 * 100);
        restake.addCollateralToken(IERC20(address(tokA)));
        restake.addCollateralToken(IERC20(address(tokB)));
        od.setTokenStrategy(IERC20(address(tokA)), IStrategy(address(stratA)));
        od.setTokenStrategy(IERC20(address(tokB)), IStrategy(address(stratB)));
        vm.stopPrank();

        tokA.mint(alice, 1000e18);
        tokB.mint(alice, 1000e18);
        tokA.mint(bob, 1000e18);
        tokB.mint(bob, 1000e18);
        vm.deal(alice, 1000 ether);
        vm.deal(bob, 1000 ether);
    }

    function _depositA(address u, uint256 amt) internal {
        vm.startPrank(u);
        tokA.approve(address(restake), amt);
        restake.deposit(IERC20(address(tokA)), amt);
        vm.stopPrank();
    }
}
