// SPDX-License-Identifier: UNLICENSED
pragma solidity 0.8.19;

import "forge-std/Test.sol";
import "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import "@openzeppelin/contracts/token/ERC20/ERC20.sol";
import "../../contracts/Permissions/RoleManager.sol";
import "../../contracts/token/EzEthToken.sol";
import "../../contracts/Oracle/RenzoOracle.sol";
import "../../contracts/RestakeManager.sol";
import "../../contracts/Deposits/DepositQueue.sol";
import "../../contracts/Withdraw/WithdrawQueue.sol";
import "../../contracts/Delegation/OperatorDelegator.sol";

contract TMockToken is ERC20 {
    constructor(string memory n) ERC20(n, n) {}
    function mint(address to, uint256 a) external { _mint(to, a); }
    function burnFrom(address f, uint256 a) external { _burn(f, a); }
}

contract TMockWETH is ERC20 {
    constructor() ERC20("WETH", "WETH") {}
    function deposit() external payable { _mint(msg.sender, msg.value); }
    function withdraw(uint256 a) external { _burn(msg.sender, a); payable(msg.sender).transfer(a); }
    function mint(address to, uint256 a) external { _mint(to, a); }
    receive() external payable { _mint(msg.sender, msg.value); }
}

contract TMockFeed {
    int256 public price = 1e18;
    uint256 public updatedAt;
    constructor() { updatedAt = block.timestamp; }
    function decimals() external pure returns (uint8) { return 18; }
    function set(int256 p, uint256 t) external { price = p; updatedAt = t; }
    function latestRoundData() external view returns (uint80, int256, uint256, uint256, uint80) {
        return (0, price, 0, updatedAt, 0);
    }
}

contract TMockStrategy {
    IERC20 public token;
    uint256 public rate = 1e18; // underlying per share
    mapping(address => uint256) public shares;
    constructor(IERC20 t) { token = t; }
    function setRate(uint256 r) external { rate = r; }
    function credit(address u, uint256 s) external { shares[u] += s; }
    function debit(address u, uint256 s) external { shares[u] -= s; }
    function userUnderlyingView(address u) external view returns (uint256) { return shares[u] * rate / 1e18; }
    function sharesToUnderlyingView(uint256 s) external view returns (uint256) { return s * rate / 1e18; }
    function underlyingToSharesView(uint256 a) external view returns (uint256) { return a * 1e18 / rate; }
}

contract TMockSM {
    function depositIntoStrategy(TMockStrategy s, IERC20 t, uint256 a) external returns (uint256 sh) {
        t.transferFrom(msg.sender, address(s), a);
        sh = s.underlyingToSharesView(a);
        s.credit(msg.sender, sh);
    }
}

contract TMockPod {
    TMockEPM public epm;
    constructor(TMockEPM e) { epm = e; }
    function verifyWithdrawalCredentials(
        uint64,
        BeaconChainProofs.StateRootProof calldata,
        uint40[] calldata,
        bytes[] calldata,
        bytes32[][] calldata validatorFields
    ) external {
        // M2 semantics: credit min(effective balance, 32 ETH) as shares
        for (uint256 i; i < validatorFields.length; i++) {
            uint64 eb = BeaconChainProofs.getEffectiveBalanceGwei(validatorFields[i]);
            if (eb > 32e9) eb = 32e9;
            epm.addShares(msg.sender, int256(uint256(eb) * 1e9));
        }
    }
    function sendTo(address payable to, uint256 a) external { (bool ok, ) = to.call{ value: a }(""); require(ok, "pod send failed"); }
    receive() external payable {}
}

contract TMockEPM {
    mapping(address => int256) public podOwnerShares;
    mapping(address => address) public pods;
    function createPod() external returns (address p) { p = address(new TMockPod(this)); pods[msg.sender] = p; }
    function addShares(address o, int256 s) external { podOwnerShares[o] += s; }
    function stake(bytes calldata, bytes calldata, bytes32) external payable {}
    function beaconChainETHStrategy() external pure returns (address) { return address(0xbeac0); }
}

contract TMockDM {
    TMockEPM public epm;
    uint256 public ethToSendOnComplete;
    constructor(TMockEPM e) { epm = e; }
    function cumulativeWithdrawalsQueued(address) external pure returns (uint256) { return 0; }
    function delegateTo(address, ISignatureUtils.SignatureWithExpiry memory, bytes32) external {}
    function queueWithdrawals(IDelegationManager.QueuedWithdrawalParams[] calldata) external pure returns (bytes32[] memory r) {
        r = new bytes32[](1);
    }
    function setEthOnComplete(uint256 a) external { ethToSendOnComplete = a; }
    function completeQueuedWithdrawal(IDelegationManager.Withdrawal calldata, IERC20[] calldata, uint256, bool) external {
        // native ETH is paid out by the staker's EigenPod to the withdrawer (msg.sender here)
        if (ethToSendOnComplete > 0) TMockPod(payable(epm.pods(msg.sender))).sendTo(payable(msg.sender), ethToSendOnComplete);
    }
    function calculateWithdrawalRoot(IDelegationManager.Withdrawal calldata) external pure returns (bytes32) { return bytes32(0); }
}

contract TriageBase is Test {
    address constant IS_NATIVE = 0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE;
    RoleManager roleManager;
    EzEthToken ezETH;
    RenzoOracle oracle;
    RestakeManager rm;
    DepositQueue dq;
    WithdrawQueue wq;
    OperatorDelegator od;
    TMockToken stETH;
    TMockFeed stFeed;
    TMockStrategy strat;
    TMockSM sm;
    TMockEPM epm;
    TMockDM dm;

    address alice = address(0xA11CE);
    address bob = address(0xB0B);
    address carol = address(0xCA201);

    function _proxy(address impl) internal returns (address) {
        return address(new ERC1967Proxy(impl, ""));
    }

    function setUp() public virtual {
        vm.warp(1_700_000_000);
        roleManager = RoleManager(_proxy(address(new RoleManager())));
        roleManager.initialize(address(this));
        bytes32[11] memory roles = [
            roleManager.OPERATOR_DELEGATOR_ADMIN(), roleManager.ORACLE_ADMIN(), roleManager.RESTAKE_MANAGER_ADMIN(),
            roleManager.TOKEN_ADMIN(), roleManager.NATIVE_ETH_RESTAKE_ADMIN(), roleManager.ERC20_REWARD_ADMIN(),
            roleManager.DEPOSIT_WITHDRAW_PAUSER(), roleManager.BRIDGE_ADMIN(), roleManager.PRICE_FEED_SENDER(),
            roleManager.WITHDRAW_QUEUE_ADMIN(), roleManager.RX_ETH_MINTER_BURNER()
        ];
        for (uint256 i; i < roles.length; i++) roleManager.grantRole(roles[i], address(this));

        ezETH = EzEthToken(_proxy(address(new EzEthToken())));
        ezETH.initialize(IRoleManager(address(roleManager)));
        oracle = RenzoOracle(_proxy(address(new RenzoOracle())));
        oracle.initialize(IRoleManager(address(roleManager)));
        dq = DepositQueue(payable(_proxy(address(new DepositQueue()))));
        dq.initialize(IRoleManager(address(roleManager)));

        stETH = new TMockToken("stETH");
        stFeed = new TMockFeed();
        oracle.setOracleAddress(IERC20(address(stETH)), AggregatorV3Interface(address(stFeed)));

        sm = new TMockSM();
        epm = new TMockEPM();
        dm = new TMockDM(epm);
        strat = new TMockStrategy(IERC20(address(stETH)));

        rm = RestakeManager(payable(_proxy(address(new RestakeManager()))));
        rm.initialize(
            IRoleManager(address(roleManager)), IEzEthToken(address(ezETH)), IRenzoOracle(address(oracle)),
            IStrategyManager(address(sm)), IDelegationManager(address(dm)), IDepositQueue(address(dq))
        );
        dq.setRestakeManager(IRestakeManager(address(rm)));
        roleManager.grantRole(roleManager.RX_ETH_MINTER_BURNER(), address(rm));

        wq = WithdrawQueue(payable(_proxy(address(new WithdrawQueue()))));
        WithdrawQueueStorageV1.TokenWithdrawBuffer[] memory b = new WithdrawQueueStorageV1.TokenWithdrawBuffer[](2);
        b[0] = WithdrawQueueStorageV1.TokenWithdrawBuffer(IS_NATIVE, 100 ether);
        b[1] = WithdrawQueueStorageV1.TokenWithdrawBuffer(address(stETH), 10 ether);
        wq.initialize(
            IRoleManager(address(roleManager)), IRestakeManager(address(rm)), IEzEthToken(address(ezETH)),
            IRenzoOracle(address(oracle)), 7 days, b
        );
        dq.setWithdrawQueue(IWithdrawQueue(address(wq)));
        roleManager.grantRole(roleManager.RX_ETH_MINTER_BURNER(), address(wq));

        od = OperatorDelegator(payable(_proxy(address(new OperatorDelegator()))));
        od.initialize(
            IRoleManager(address(roleManager)), IStrategyManager(address(sm)), IRestakeManager(address(rm)),
            IDelegationManager(address(dm)), IEigenPodManager(address(epm))
        );
        od.setTokenStrategy(IERC20(address(stETH)), IStrategy(address(strat)));
        rm.addOperatorDelegator(IOperatorDelegator(address(od)), 10000);
        rm.addCollateralToken(IERC20(address(stETH)));

        vm.deal(alice, 10_000 ether);
        vm.deal(bob, 10_000 ether);
        vm.deal(carol, 10_000 ether);
    }

    function _tvl() internal view returns (uint256 t) {
        (, , t) = rm.calculateTVLs();
    }

    function _price() internal view returns (uint256) {
        return _tvl() * 1e18 / ezETH.totalSupply();
    }

    function _depositETH(address u, uint256 a) internal {
        vm.prank(u);
        rm.depositETH{ value: a }();
    }

    function _depositStETH(address u, uint256 a) internal {
        stETH.mint(u, a);
        vm.startPrank(u);
        stETH.approve(address(rm), a);
        rm.deposit(IERC20(address(stETH)), a);
        vm.stopPrank();
    }
}
