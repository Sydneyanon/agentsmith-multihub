// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import {Black} from "contracts/Black.sol";
import {VotingEscrow} from "contracts/VotingEscrow.sol";
import {VoterV3} from "contracts/VoterV3.sol";
import {GaugeManager} from "contracts/GaugeManager.sol";
import {Bribe} from "contracts/Bribes.sol";
import {MinterUpgradeable} from "contracts/MinterUpgradeable.sol";
import {AutoVotingEscrowManager} from "contracts/AVM/AutoVotingEscrowManager.sol";

/* ----------------------------- light mocks ------------------------------ */

contract MockERC20C {
    string public symbol;
    uint8 public decimals = 18;
    mapping(address => uint256) public balanceOf;
    mapping(address => mapping(address => uint256)) public allowance;
    constructor(string memory s) { symbol = s; }
    function mint(address to, uint256 a) external { balanceOf[to] += a; }
    function approve(address s, uint256 a) external returns (bool) { allowance[msg.sender][s] = a; return true; }
    function transfer(address to, uint256 a) external returns (bool) { balanceOf[msg.sender] -= a; balanceOf[to] += a; return true; }
    function transferFrom(address f, address to, uint256 a) external returns (bool) {
        if (allowance[f][msg.sender] != type(uint256).max) allowance[f][msg.sender] -= a;
        balanceOf[f] -= a; balanceOf[to] += a; return true;
    }
}

contract MockPoolC {
    address public token0; address public token1; string public symbol = "vAMM-MOCK";
    constructor(address a, address b) { token0 = a; token1 = b; }
}

contract MockPermRegC {
    address public admin;
    constructor(address a) { admin = a; }
    function hasRole(bytes memory, address c) external view returns (bool) { return c == admin; }
    function blackTeamMultisig() external view returns (address) { return admin; }
    function emergencyCouncil() external view returns (address) { return admin; }
}

contract MockTokenHandlerC {
    function isWhitelisted(address) external pure returns (bool) { return true; }
    function isConnector(address) external pure returns (bool) { return true; }
    function isWhitelistedNFT(uint256) external pure returns (bool) { return false; }
}

contract MockPairFactoryC { function isPair(address) external pure returns (bool) { return true; } }

/// Gauge stand-in: pulls the emission from its distribution exactly like GaugeV2.notifyRewardAmount.
contract MockGaugeC {
    address public base; address public distribution; uint256 public received;
    constructor(address _base, address _dist) { base = _base; distribution = _dist; }
    function notifyRewardAmount(address token, uint256 amt) external {
        require(msg.sender == distribution && token == base, "NA");
        require(Black(base).transferFrom(distribution, address(this), amt), "TF");
        received += amt;
    }
    function emergency() external pure returns (bool) { return false; }
    function claimFees() external pure returns (uint256, uint256) { return (0, 0); }
}

contract MockGaugeFactoryC {
    function createGauge(address _rewardToken, address, address, address _distribution, address, address, bool, address)
        external returns (address) { return address(new MockGaugeC(_rewardToken, _distribution)); }
}

/// Deploys the REAL Bribe contract.
contract MockBribeFactoryC {
    address public voter; address public gm; address public th;
    constructor(address v, address g, address t) { voter = v; gm = g; th = t; }
    function createBribe(address _owner, address t0, address t1, string memory _type) external returns (address) {
        return address(new Bribe(_owner, voter, gm, address(this), th, t0, t1, _type));
    }
}

contract MockRewardsDistributorC {
    function checkpoint_token() external {}
    function claim(uint256) external pure returns (uint256) { return 0; }
}

contract MockStrategyC {
    address[] internal p; uint256[] internal w;
    function set(address[] memory _p, uint256[] memory _w) external { p = _p; w = _w; }
    function getTopNPools() external view returns (address[] memory) { return p; }
    function getVoteWeights() external view returns (uint256[] memory) { return w; }
    function setTopN() external {}
    function setAVM(address) external {}
}

/* ------------------------------- fixture -------------------------------- */

contract BaseC is Test {
    uint256 internal constant WEEK = 1800;          // BlackTimeLibrary.WEEK (in-scope value)
    uint256 internal constant NOVOTE = 300;         // BlackTimeLibrary.NO_VOTING_WINDOW

    address internal admin = address(0xA11CE);
    address internal alice = address(0xA1);
    address internal bob = address(0xB0B);
    address internal attacker = address(0xBAD);

    Black internal black;
    VotingEscrow internal ve;
    VoterV3 internal voter;
    GaugeManager internal gm;
    MinterUpgradeable internal minter;
    AutoVotingEscrowManager internal avmMgr;
    MockPermRegC internal perm;
    MockTokenHandlerC internal th;
    MockRewardsDistributorC internal rd;
    MockBribeFactoryC internal bf;
    MockStrategyC internal strat;

    MockERC20C internal tA; MockERC20C internal tB;
    address[] internal pools;
    address[] internal gauges;

    function _epochStart(uint256 t) internal pure returns (uint256) { return t - (t % WEEK); }

    function _deployCore(uint256 nPools) internal {
        vm.roll(60_000_000);                        // realistic chain height (Avalanche C-chain order of magnitude)
        vm.warp(1_750_001_400);                     // aligned to WEEK: 1_750_001_400 % 1800 == 0
        black = new Black();
        black.initialMint(address(this));           // 500M to the test as a bank

        perm = new MockPermRegC(admin);
        th = new MockTokenHandlerC();
        rd = new MockRewardsDistributorC();

        ve = new VotingEscrow(address(black), address(0), address(0));
        gm = new GaugeManager();
        MockGaugeFactoryC gf = new MockGaugeFactoryC();
        MockPairFactoryC pf = new MockPairFactoryC();
        gm.initialize(address(ve), address(th), address(gf), address(gf), address(pf), address(pf), address(perm));

        avmMgr = new AutoVotingEscrowManager();
        voter = new VoterV3();
        ve.setVoter(address(voter));
        avmMgr.initialize(address(ve), address(voter), address(rd));
        ve.setAVM(address(avmMgr));
        voter.initialize(address(ve), address(th), address(gm), address(perm));
        gm.setAVM(address(avmMgr));

        minter = new MinterUpgradeable();
        minter.initialize(address(gm), address(ve), address(rd));
        black.setMinter(address(minter));
        minter._initialize(new address[](0), new uint256[](0), 0);

        vm.startPrank(admin);
        gm.setVoter(address(voter));
        gm.setMinter(address(minter));
        bf = new MockBribeFactoryC(address(voter), address(gm), address(th));
        gm.setBribeFactory(address(bf));
        vm.stopPrank();

        tA = new MockERC20C("TA"); tB = new MockERC20C("TB");
        for (uint256 i = 0; i < nPools; i++) {
            MockPoolC p = new MockPoolC(address(tA), address(tB));
            (address g,,) = gm.createGauge(address(p), 0);
            pools.push(address(p));
            gauges.push(g);
        }

        strat = new MockStrategyC();
        avmMgr.setTopPoolsStrategy(address(strat));
        avmMgr.setVoteWeightStrategy(address(strat));
    }

    function _lock(address who, uint256 amt, uint256 dur, bool sm) internal returns (uint256 id) {
        black.transfer(who, amt);
        vm.startPrank(who);
        black.approve(address(ve), type(uint256).max);
        id = ve.create_lock(amt, dur, sm);
        vm.stopPrank();
    }

    function _vote1(address who, uint256 id, address pool) internal {
        address[] memory p = new address[](1); p[0] = pool;
        uint256[] memory w = new uint256[](1); w[0] = 100;
        vm.prank(who);
        voter.vote(id, p, w);
    }
}
