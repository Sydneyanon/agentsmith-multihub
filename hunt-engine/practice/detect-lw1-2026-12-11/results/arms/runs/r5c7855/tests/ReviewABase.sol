// SPDX-License-Identifier: MIT
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import "@chainlink/contracts/src/v0.8/interfaces/AggregatorV3Interface.sol";

import "../../contracts/RestakeManager.sol";
import "../../contracts/Delegation/OperatorDelegator.sol";
import "../../contracts/Deposits/DepositQueue.sol";
import "../../contracts/Withdraw/WithdrawQueue.sol";
import "../../contracts/token/EzEthToken.sol";
import "../../contracts/Oracle/RenzoOracle.sol";

// ---------------------------------------------------------------- mocks

contract MockRoles {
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

contract MockToken is ERC20 {
    constructor(string memory n) ERC20(n, n) {}
    function mint(address to, uint256 a) external { _mint(to, a); }
}

/// Lido-style share accounting: amounts are converted to shares rounding down, balances are shares->amount
/// rounding down. Reproduces Lido's documented "1-2 wei corner case" (recipient can receive 1-2 wei less).
contract MockStETH is IERC20 {
    uint256 public totalPooled;
    uint256 public totalShares;
    mapping(address => uint256) public sharesOf;
    mapping(address => mapping(address => uint256)) public override allowance;
    function decimals() external pure returns (uint8) { return 18; }
    constructor() { totalPooled = 1000e18 + 7; totalShares = 900e18; }
    function totalSupply() external view override returns (uint256) { return totalPooled; }
    function getSharesByPooledEth(uint256 a) public view returns (uint256) { return a * totalShares / totalPooled; }
    function getPooledEthByShares(uint256 s) public view returns (uint256) { return s * totalPooled / totalShares; }
    function balanceOf(address a) public view override returns (uint256) { return getPooledEthByShares(sharesOf[a]); }
    function mintTo(address to, uint256 amount) external {
        uint256 s = getSharesByPooledEth(amount);
        sharesOf[to] += s; totalShares += s; totalPooled += amount;
    }
    function approve(address s, uint256 a) external override returns (bool) { allowance[msg.sender][s] = a; return true; }
    function _t(address f, address t, uint256 a) internal {
        uint256 s = getSharesByPooledEth(a);
        require(sharesOf[f] >= s, "BALANCE_EXCEEDED");
        sharesOf[f] -= s; sharesOf[t] += s;
    }
    function transfer(address t, uint256 a) external override returns (bool) { _t(msg.sender, t, a); return true; }
    function transferFrom(address f, address t, uint256 a) external override returns (bool) {
        require(allowance[f][msg.sender] >= a, "ALLOWANCE_EXCEEDED");
        allowance[f][msg.sender] -= a; _t(f, t, a); return true;
    }
}

contract MockFeed {
    int256 public price;
    constructor(int256 p) { price = p; }
    function set(int256 p) external { price = p; }
    function decimals() external pure returns (uint8) { return 18; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (1, price, block.timestamp, block.timestamp, 1);
    }
}

/// 1 share == 1 underlying
contract MockStrategy {
    IERC20 public token;
    mapping(address => uint256) public shares;
    constructor(IERC20 t) { token = t; }
    function credit(address u, uint256 s) external { shares[u] += s; }
    function debit(address u, uint256 s) external { shares[u] -= s; }
    function pay(address to, uint256 s) external { token.transfer(to, s); }
    function userUnderlyingView(address u) external view returns (uint256) { return shares[u]; }
    function sharesToUnderlyingView(uint256 s) external pure returns (uint256) { return s; }
    function underlyingToSharesView(uint256 a) external pure returns (uint256) { return a; }
}

contract MockStrategyManager {
    function depositIntoStrategy(address strategy, IERC20 token, uint256 amount) external returns (uint256) {
        token.transferFrom(msg.sender, strategy, amount);
        MockStrategy(strategy).credit(msg.sender, amount);
        return amount;
    }
}

contract MockEigenPod {
    address public podOwner;
    address public manager;
    constructor(address o) { podOwner = o; manager = msg.sender; }
    receive() external payable {}
    // EigenLayer M2: "Transfers `amountWei` in ether from this contract to the specified `recipient` address"
    function withdrawRestakedBeaconChainETH(address recipient, uint256 amountWei) external {
        require(msg.sender == manager, "only manager");
        (bool ok, ) = recipient.call{ value: amountWei }("");
        require(ok, "Address: unable to send value, recipient may have reverted");
    }
}

contract MockEigenPodManager {
    address public constant BEACON_STRAT = address(0xBEAC0);
    mapping(address => MockEigenPod) public pods;
    mapping(address => int256) public podOwnerShares;
    function createPod() external returns (address) {
        MockEigenPod p = new MockEigenPod(msg.sender);
        pods[msg.sender] = p;
        return address(p);
    }
    function beaconChainETHStrategy() external pure returns (address) { return BEACON_STRAT; }
    function setShares(address o, int256 s) external { podOwnerShares[o] = s; }
    function removeShares(address o, uint256 s) external { podOwnerShares[o] -= int256(s); }
    function withdrawSharesAsTokens(address podOwner, address dest, uint256 s) external {
        pods[podOwner].withdrawRestakedBeaconChainETH(dest, s);
    }
}

contract MockDelegationManager {
    MockEigenPodManager public epm;
    mapping(address => uint256) public cumulativeWithdrawalsQueued;
    constructor(MockEigenPodManager e) { epm = e; }
    function queueWithdrawals(IDelegationManager.QueuedWithdrawalParams[] calldata p) external returns (bytes32[] memory r) {
        r = new bytes32[](p.length);
        for (uint256 i; i < p.length; i++) {
            for (uint256 j; j < p[i].strategies.length; j++) {
                if (address(p[i].strategies[j]) == epm.BEACON_STRAT()) epm.removeShares(msg.sender, p[i].shares[j]);
                else MockStrategy(address(p[i].strategies[j])).debit(msg.sender, p[i].shares[j]);
            }
            r[i] = keccak256(abi.encode(msg.sender, cumulativeWithdrawalsQueued[msg.sender]++));
        }
    }
    function completeQueuedWithdrawal(IDelegationManager.Withdrawal calldata w, IERC20[] calldata, uint256, bool) external {
        for (uint256 j; j < w.strategies.length; j++) {
            if (address(w.strategies[j]) == epm.BEACON_STRAT()) epm.withdrawSharesAsTokens(w.staker, w.withdrawer, w.shares[j]);
            else MockStrategy(address(w.strategies[j])).pay(w.withdrawer, w.shares[j]);
        }
    }
    function calculateWithdrawalRoot(IDelegationManager.Withdrawal memory w) external pure returns (bytes32) {
        return keccak256(abi.encode(w));
    }
}

// ---------------------------------------------------------------- fixture

contract ReviewABase is Test {
    address constant IS_NATIVE = 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE;
    address admin = address(0xAD);
    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address attacker = address(0xBAD);

    MockRoles roles;
    MockToken tokA;
    MockToken tokB;
    MockFeed feedA;
    MockFeed feedB;
    MockStrategy stratA;
    MockStrategy stratB;
    MockStrategyManager sm;
    MockEigenPodManager epm;
    MockDelegationManager dm;

    RestakeManager rm;
    OperatorDelegator od;
    DepositQueue dq;
    WithdrawQueue wq;
    EzEthToken ez;
    RenzoOracle oracle;

    function _proxy(address impl) internal returns (address) {
        return address(new ERC1967Proxy(impl, ""));
    }

    function setUp() public virtual {
        vm.warp(30 days);
        roles = new MockRoles();
        roles.set(admin, true);

        tokA = new MockToken("A");
        tokB = new MockToken("B");
        feedA = new MockFeed(1e18);
        feedB = new MockFeed(1.5e18);
        stratA = new MockStrategy(tokA);
        stratB = new MockStrategy(tokB);
        sm = new MockStrategyManager();
        epm = new MockEigenPodManager();
        dm = new MockDelegationManager(epm);

        ez = EzEthToken(_proxy(address(new EzEthToken())));
        ez.initialize(IRoleManager(address(roles)));
        oracle = RenzoOracle(_proxy(address(new RenzoOracle())));
        oracle.initialize(IRoleManager(address(roles)));
        rm = RestakeManager(_proxy(address(new RestakeManager())));
        dq = DepositQueue(payable(_proxy(address(new DepositQueue()))));
        dq.initialize(IRoleManager(address(roles)));
        rm.initialize(
            IRoleManager(address(roles)),
            IEzEthToken(address(ez)),
            IRenzoOracle(address(oracle)),
            IStrategyManager(address(sm)),
            IDelegationManager(address(dm)),
            IDepositQueue(address(dq))
        );
        od = OperatorDelegator(payable(_proxy(address(new OperatorDelegator()))));
        od.initialize(
            IRoleManager(address(roles)),
            IStrategyManager(address(sm)),
            IRestakeManager(address(rm)),
            IDelegationManager(address(dm)),
            IEigenPodManager(address(epm))
        );

        wq = WithdrawQueue(payable(_proxy(address(new WithdrawQueue()))));
        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory b = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](3);
        b[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(tokA), 10e18);
        b[1] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(tokB), 10e18);
        b[2] = WithdrawQueueStorageV1.TokenWithdrawBuffer(IS_NATIVE, 10e18);
        wq.initialize(
            IRoleManager(address(roles)),
            IRestakeManager(address(rm)),
            IEzEthToken(address(ez)),
            IRenzoOracle(address(oracle)),
            7 days,
            b
        );

        roles.set(address(rm), true); // ezETH minter/burner
        roles.set(address(wq), true); // ezETH minter/burner

        vm.startPrank(admin);
        dq.setRestakeManager(IRestakeManager(address(rm)));
        dq.setWithdrawQueue(IWithdrawQueue(address(wq)));
        oracle.setOracleAddress(IERC20(address(tokA)), AggregatorV3Interface(address(feedA)));
        oracle.setOracleAddress(IERC20(address(tokB)), AggregatorV3Interface(address(feedB)));
        rm.addCollateralToken(IERC20(address(tokA)));
        rm.addCollateralToken(IERC20(address(tokB)));
        rm.addOperatorDelegator(IOperatorDelegator(address(od)), 10000);
        od.setTokenStrategy(IERC20(address(tokA)), IStrategy(address(stratA)));
        od.setTokenStrategy(IERC20(address(tokB)), IStrategy(address(stratB)));
        vm.stopPrank();
    }

    function _depositA(address who, uint256 amt) internal returns (uint256 minted) {
        tokA.mint(who, amt);
        uint256 before = ez.balanceOf(who);
        vm.startPrank(who);
        tokA.approve(address(rm), amt);
        rm.deposit(IERC20(address(tokA)), amt);
        vm.stopPrank();
        minted = ez.balanceOf(who) - before;
    }

    function _depositB(address who, uint256 amt) internal returns (uint256 minted) {
        tokB.mint(who, amt);
        uint256 before = ez.balanceOf(who);
        vm.startPrank(who);
        tokB.approve(address(rm), amt);
        rm.deposit(IERC20(address(tokB)), amt);
        vm.stopPrank();
        minted = ez.balanceOf(who) - before;
    }

    function _tvl() internal view returns (uint256 t) {
        (, , t) = rm.calculateTVLs();
    }
}
