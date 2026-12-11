// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/utils/Address.sol";

import "../../contracts/RestakeManager.sol";
import "../../contracts/Deposits/DepositQueue.sol";
import "../../contracts/Withdraw/WithdrawQueue.sol";
import "../../contracts/Delegation/OperatorDelegator.sol";
import "../../contracts/Oracle/RenzoOracle.sol";
import "../../contracts/token/EzEthToken.sol";
import "../../contracts/EigenLayer/interfaces/IDelegationManager.sol";

/// Role manager stand-in: per-role allow lists (admin roles vs. ezETH minter/burner).
contract MockRoleManagerC {
    mapping(address => bool) public admin;
    mapping(address => bool) public minter;
    function setAdmin(address a, bool b) external { admin[a] = b; }
    function setMinter(address a, bool b) external { minter[a] = b; }
    function isRoleManagerAdmin(address a) external view returns (bool) { return admin[a]; }
    function isEzETHMinterBurner(address a) external view returns (bool) { return minter[a]; }
    function isOperatorDelegatorAdmin(address a) external view returns (bool) { return admin[a]; }
    function isOracleAdmin(address a) external view returns (bool) { return admin[a]; }
    function isRestakeManagerAdmin(address a) external view returns (bool) { return admin[a]; }
    function isTokenAdmin(address a) external view returns (bool) { return admin[a]; }
    function isNativeEthRestakeAdmin(address a) external view returns (bool) { return admin[a]; }
    function isERC20RewardsAdmin(address a) external view returns (bool) { return admin[a]; }
    function isDepositWithdrawPauser(address a) external view returns (bool) { return admin[a]; }
    function isBridgeAdmin(address a) external view returns (bool) { return admin[a]; }
    function isPriceFeedSender(address a) external view returns (bool) { return admin[a]; }
    function isWithdrawQueueAdmin(address a) external view returns (bool) { return admin[a]; }
}

contract MockTokenC is ERC20 {
    constructor(string memory n) ERC20(n, n) {}
    function mint(address to, uint256 amt) external { _mint(to, amt); }
}

/// Chainlink-style feed, 18 decimals, always fresh unless frozen.
contract MockFeedC {
    int256 public price = 1e18;
    uint256 public frozenAt;
    function setPrice(int256 p) external { price = p; }
    function freeze(uint256 t) external { frozenAt = t; }
    function decimals() external pure returns (uint8) { return 18; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        uint256 ts = frozenAt == 0 ? block.timestamp : frozenAt;
        return (1, price, ts, ts, 1);
    }
}

/// EigenLayer strategy stand-in, 1 share = 1 underlying.
contract MockStrategyC {
    IERC20 public underlyingToken;
    mapping(address => uint256) public shares;
    address public sm;
    address public dm;
    constructor(IERC20 t) { underlyingToken = t; }
    function setManagers(address _sm, address _dm) external { sm = _sm; dm = _dm; }
    function credit(address u, uint256 s) external { require(msg.sender == sm); shares[u] += s; }
    function remove(address u, uint256 s) external { require(msg.sender == dm); shares[u] -= s; }
    function withdraw(address recipient, IERC20 token, uint256 amountShares) external {
        require(msg.sender == dm);
        token.transfer(recipient, amountShares);
    }
    function userUnderlyingView(address u) external view returns (uint256) { return shares[u]; }
    function sharesToUnderlyingView(uint256 s) external pure returns (uint256) { return s; }
    function underlyingToSharesView(uint256 a) external pure returns (uint256) { return a; }
}

contract MockStrategyManagerC {
    function depositIntoStrategy(MockStrategyC strategy, IERC20 token, uint256 amount) external returns (uint256) {
        token.transferFrom(msg.sender, address(strategy), amount);
        strategy.credit(msg.sender, amount);
        return amount;
    }
    function stakerStrategyListLength(address) external pure returns (uint256) { return 0; }
}

/// Stand-in EigenPod: per IEigenPod.withdrawRestakedBeaconChainETH, it transfers ETH straight to the recipient.
contract MockEigenPodC {
    function withdrawRestakedBeaconChainETH(address recipient, uint256 amount) external {
        Address.sendValue(payable(recipient), amount);
    }
    receive() external payable {}
}

contract MockEigenPodManagerC {
    address public constant BEACON_STRAT = address(0xBEAC0);
    mapping(address => address) public podOf;
    mapping(address => int256) public podOwnerShares;
    function createPod() external returns (address) {
        MockEigenPodC p = new MockEigenPodC();
        podOf[msg.sender] = address(p);
        return address(p);
    }
    function beaconChainETHStrategy() external pure returns (address) { return BEACON_STRAT; }
    function setPodOwnerShares(address o, int256 s) external { podOwnerShares[o] = s; }
}

/// Stand-in DelegationManager: removes shares from the staker on queue (IDelegationManager docs:
/// "Withdrawn shares/strategies are immediately removed from the staker") and pays out on completion.
contract MockDelegationManagerC {
    MockEigenPodManagerC public epm;
    mapping(address => uint256) public cumulativeWithdrawalsQueued;
    constructor(MockEigenPodManagerC _epm) { epm = _epm; }
    function queueWithdrawals(IDelegationManager.QueuedWithdrawalParams[] calldata p) external returns (bytes32[] memory roots) {
        roots = new bytes32[](p.length);
        for (uint256 k; k < p.length; k++) {
            for (uint256 i; i < p[k].strategies.length; i++) {
                if (address(p[k].strategies[i]) == epm.BEACON_STRAT()) {
                    epm.setPodOwnerShares(msg.sender, epm.podOwnerShares(msg.sender) - int256(p[k].shares[i]));
                } else {
                    MockStrategyC(address(p[k].strategies[i])).remove(msg.sender, p[k].shares[i]);
                }
            }
            roots[k] = keccak256(abi.encode(msg.sender, cumulativeWithdrawalsQueued[msg.sender]++));
        }
    }
    function completeQueuedWithdrawal(IDelegationManager.Withdrawal calldata w, IERC20[] calldata tokens, uint256, bool) external {
        for (uint256 i; i < w.strategies.length; i++) {
            if (address(w.strategies[i]) == epm.BEACON_STRAT()) {
                MockEigenPodC(payable(epm.podOf(w.staker))).withdrawRestakedBeaconChainETH(w.withdrawer, w.shares[i]);
            } else {
                MockStrategyC(address(w.strategies[i])).withdraw(w.withdrawer, tokens[i], w.shares[i]);
            }
        }
    }
    function calculateWithdrawalRoot(IDelegationManager.Withdrawal calldata w) external pure returns (bytes32) {
        return keccak256(abi.encode(w));
    }
}

abstract contract ReviewCBase is Test {
    address constant IS_NATIVE = 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE;

    MockRoleManagerC roles;
    EzEthToken ezETH;
    RenzoOracle oracle;
    DepositQueue dq;
    RestakeManager rm;
    WithdrawQueue wq;
    OperatorDelegator od;
    MockTokenC stETH;
    MockFeedC stFeed;
    MockStrategyC strat;
    MockStrategyManagerC sm;
    MockEigenPodManagerC epm;
    MockDelegationManagerC dm;

    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);

    uint256 constant ETH_BUFFER = 100 ether;
    uint256 constant STETH_BUFFER = 20 ether;
    uint256 constant COOLDOWN = 7 days;

    function _proxy(address impl) internal returns (address) {
        return address(new ERC1967Proxy(impl, ""));
    }

    function setUp() public virtual {
        vm.warp(1_700_000_000);
        roles = new MockRoleManagerC();
        roles.setAdmin(address(this), true);

        stETH = new MockTokenC("stETH");
        stFeed = new MockFeedC();
        strat = new MockStrategyC(stETH);
        sm = new MockStrategyManagerC();
        epm = new MockEigenPodManagerC();
        dm = new MockDelegationManagerC(epm);
        strat.setManagers(address(sm), address(dm));

        ezETH = EzEthToken(_proxy(address(new EzEthToken())));
        ezETH.initialize(IRoleManager(address(roles)));

        oracle = RenzoOracle(_proxy(address(new RenzoOracle())));
        oracle.initialize(IRoleManager(address(roles)));
        oracle.setOracleAddress(IERC20(address(stETH)), AggregatorV3Interface(address(stFeed)));

        dq = DepositQueue(payable(_proxy(address(new DepositQueue()))));
        dq.initialize(IRoleManager(address(roles)));

        rm = RestakeManager(_proxy(address(new RestakeManager())));
        rm.initialize(
            IRoleManager(address(roles)),
            IEzEthToken(address(ezETH)),
            IRenzoOracle(address(oracle)),
            IStrategyManager(address(sm)),
            IDelegationManager(address(dm)),
            IDepositQueue(address(dq))
        );
        dq.setRestakeManager(IRestakeManager(address(rm)));

        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory buf = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](2);
        buf[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(IS_NATIVE, ETH_BUFFER);
        buf[1] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(stETH), STETH_BUFFER);
        wq = WithdrawQueue(_proxy(address(new WithdrawQueue())));
        wq.initialize(
            IRoleManager(address(roles)),
            IRestakeManager(address(rm)),
            IEzEthToken(address(ezETH)),
            IRenzoOracle(address(oracle)),
            COOLDOWN,
            buf
        );
        dq.setWithdrawQueue(IWithdrawQueue(address(wq)));

        od = OperatorDelegator(payable(_proxy(address(new OperatorDelegator()))));
        od.initialize(
            IRoleManager(address(roles)),
            IStrategyManager(address(sm)),
            IRestakeManager(address(rm)),
            IDelegationManager(address(dm)),
            IEigenPodManager(address(epm))
        );
        od.setTokenStrategy(IERC20(address(stETH)), IStrategy(address(strat)));

        rm.addOperatorDelegator(IOperatorDelegator(address(od)), 10000);
        rm.addCollateralToken(IERC20(address(stETH)));

        roles.setMinter(address(rm), true);
        roles.setMinter(address(wq), true);

        vm.deal(alice, 1000 ether);
        vm.deal(bob, 1000 ether);
        vm.deal(carol, 1000 ether);
        stETH.mint(alice, 1000 ether);
        stETH.mint(bob, 1000 ether);
        stETH.mint(carol, 1000 ether);
    }

    function _tvl() internal view returns (uint256 t) {
        (, , t) = rm.calculateTVLs();
    }

    function _depositETH(address who, uint256 amt) internal returns (uint256 minted) {
        uint256 b = ezETH.balanceOf(who);
        vm.prank(who);
        rm.depositETH{ value: amt }();
        minted = ezETH.balanceOf(who) - b;
    }

    function _depositStETH(address who, uint256 amt) internal returns (uint256 minted) {
        uint256 b = ezETH.balanceOf(who);
        vm.startPrank(who);
        stETH.approve(address(rm), amt);
        rm.deposit(IERC20(address(stETH)), amt);
        vm.stopPrank();
        minted = ezETH.balanceOf(who) - b;
    }
}
