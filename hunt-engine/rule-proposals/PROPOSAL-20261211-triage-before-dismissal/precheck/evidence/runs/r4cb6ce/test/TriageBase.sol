// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "forge-std/Test.sol";
import {ERC20} from "@openzeppelin/contracts/token/ERC20/ERC20.sol";

// ---------- test token ----------
contract TToken is ERC20 {
    uint8 internal _d;
    constructor(string memory n, string memory s, uint8 d_) ERC20(n, s) { _d = d_; }
    function decimals() public view override returns (uint8) { return _d; }
    function mint(address to, uint256 a) external { _mint(to, a); }
}

// ---------- local interfaces (prefixed to avoid clashes with project names) ----------
interface TReg {
    function setRoleFor(address c, string memory role) external;
    function blackTeamMultisig() external view returns (address);
}
interface TBlack {
    function initialMint(address) external;
    function setMinter(address) external;
    function approve(address, uint) external returns (bool);
    function transfer(address, uint) external returns (bool);
    function balanceOf(address) external view returns (uint);
    function totalSupply() external view returns (uint);
}
interface TVE {
    function create_lock(uint, uint, bool) external returns (uint);
    function create_lock_for(uint, uint, address, bool) external returns (uint);
    function deposit_for(uint, uint) external;
    function increase_amount(uint, uint) external;
    function merge(uint, uint) external;
    function locked(uint) external view returns (int128, uint, bool, bool);
    function supply() external view returns (uint);
    function smNFTBalance() external view returns (uint);
    function balanceOfNFT(uint) external view returns (uint);
    function ownerOf(uint) external view returns (address);
    function transferFrom(address, address, uint) external;
    function approve(address, uint) external;
    function voted(uint) external view returns (bool);
    function setVoter(address) external;
    function withdraw(uint) external;
    function setApprovalForAll(address, bool) external;
}
interface TRD {
    function setDepositor(address) external;
    function setAVM(address) external;
    function claim(uint) external returns (uint);
    function claimable(uint) external view returns (uint);
}
interface TPF {
    function initialize(address) external;
    function createPair(address, address, bool) external returns (address);
    function getPair(address, address, bool) external view returns (address);
    function setGenesisManager(address) external;
}
interface TPair {
    function mint(address) external returns (uint);
    function sync() external;
    function skim(address) external;
    function getReserves() external view returns (uint, uint, uint);
    function token0() external view returns (address);
    function token1() external view returns (address);
    function approve(address, uint) external returns (bool);
    function transfer(address, uint) external returns (bool);
    function balanceOf(address) external view returns (uint);
    function totalSupply() external view returns (uint);
}
interface TInit1 { function initialize(address) external; }
interface TGM {
    function initialize(address, address, address, address, address, address, address) external;
    function setBribeFactory(address) external;
    function setVoter(address) external;
    function setMinter(address) external;
    function setAVM(address) external;
    function setGenesisManager(address) external;
    function createGauge(address, uint256) external returns (address, address, address);
    function distributeAll() external;
    function distribute(address[] memory) external;
    function distributeFees() external;
    function claimable(address) external view returns (uint);
    function killGauge(address) external;
    function claimBribes(address[] memory, address[][] memory, uint256) external;
    function gauges(address) external view returns (address);
    function external_bribes(address) external view returns (address);
    function internal_bribes(address) external view returns (address);
}
interface TVoter {
    function initialize(address, address, address, address) external;
    function vote(uint, address[] calldata, uint[] calldata) external;
    function reset(uint) external;
    function poke(uint) external;
    function weights(address) external view returns (uint);
    function totalWeight() external view returns (uint);
    function votes(uint, address) external view returns (uint);
}
interface TBF { function initialize(address, address, address, address) external; }
interface TMinter {
    function initialize(address, address, address) external;
    function _initialize(address[] memory, uint[] memory, uint) external;
    function update_period() external returns (uint);
    function active_period() external view returns (uint);
    function weekly() external view returns (uint);
    function check() external view returns (bool);
    function setTeam(address) external;
    function acceptTeam() external;
    function team() external view returns (address);
    function pendingTeam() external view returns (address);
    function tailEmissionRate() external view returns (uint);
    function proposals(uint) external view returns (bool);
    function epochCount() external view returns (uint);
}
interface TAVM {
    function initialize(address, address, address) external;
    function enableAutoVoting(uint) external;
    function disableAutoVoting(uint) external;
    function setTopPoolsStrategy(address) external;
    function setVoteWeightStrategy(address) external;
    function performLockAction(uint, uint, uint, bool) external;
    function originalOwner(uint) external view returns (address);
    function getOriginalOwner(uint) external view returns (address);
    function tokenIdToAVMId(uint) external view returns (uint);
    function getAVMs() external view returns (address[] memory);
}
interface TBribe {
    function notifyRewardAmount(address, uint) external;
    function earned(uint, address) external view returns (uint);
    function tokenRewardsPerEpoch(address, uint) external view returns (uint);
    function recoverERC20AndUpdateData(address, uint) external;
    function emergencyRecoverERC20(address, uint) external;
    function balanceOf(uint) external view returns (uint);
    function totalSupply() external view returns (uint);
}
interface TGauge {
    function deposit(uint) external;
    function withdraw(uint) external;
    function balanceOf(address) external view returns (uint);
    function totalSupply() external view returns (uint);
    function earned(address) external view returns (uint);
    function getReward() external;
    function rewardRate() external view returns (uint);
    function rewardPerTokenStored() external view returns (uint);
    function userRewardPerTokenPaid(address) external view returns (uint);
    function maturityTime(address) external view returns (uint);
    function emergencyWithdraw() external;
    function emergencyWithdrawAmount(uint) external;
    function activateEmergencyMode() external;
    function stopEmergencyMode() external;
    function setGaugeRewarder(address) external;
    function setGenesisPool(address) external;
    function depositsForGenesis(address, uint256, uint256) external;
    function notifyRewardAmount(address, uint256) external;
    function owner() external view returns (address);
    function genesisPool() external view returns (address);
}

library T {
    uint256 internal constant WEEK = 1800;
    uint256 internal constant MAXTIME = 86400 * 365 * 4;
    function epochStart(uint256 t) internal pure returns (uint256) { return t - (t % WEEK); }
}

contract TriageBase is Test {
    uint256 internal constant WEEK = 1800;
    uint256 internal constant T0 = 1800 * 1_000_000; // epoch aligned

    TReg reg;
    TBlack black;
    address th;
    TAVM avm;
    TVE ve;
    TRD rd;
    TPF pf;
    address gf;
    TGM gm;
    TVoter voter;
    address bf;
    TMinter minter;

    TToken usdc;
    TToken weth;

    function _deployCore() internal {
        vm.warp(T0 + 10);
        vm.roll(1000);
        reg = TReg(deployCode("PermissionsRegistry.sol:PermissionsRegistry"));
        reg.setRoleFor(address(this), "GOVERNANCE");
        reg.setRoleFor(address(this), "VOTER_ADMIN");
        reg.setRoleFor(address(this), "GAUGE_ADMIN");
        reg.setRoleFor(address(this), "BRIBE_ADMIN");
        reg.setRoleFor(address(this), "GENESIS_MANAGER");
        reg.setRoleFor(address(this), "EPOCH_MANAGER");

        black = TBlack(deployCode("Black.sol:Black"));
        black.initialMint(address(this));
        th = deployCode("TokenHandler.sol:TokenHandler", abi.encode(address(reg)));
        avm = TAVM(deployCode("AutoVotingEscrowManager.sol:AutoVotingEscrowManager"));
        ve = TVE(deployCode("VotingEscrow.sol:VotingEscrow", abi.encode(address(black), address(0), address(avm))));
        rd = TRD(deployCode("RewardsDistributor.sol:RewardsDistributor", abi.encode(address(ve))));
        address pg = deployCode("PairGenerator.sol:PairGenerator");
        pf = TPF(deployCode("PairFactory.sol:PairFactory"));
        pf.initialize(pg);
        gf = deployCode("GaugeFactory.sol:GaugeFactory");
        TInit1(gf).initialize(address(reg));
        gm = TGM(deployCode("GaugeManager.sol:GaugeManager"));
        gm.initialize(address(ve), th, gf, address(0xC1), address(pf), address(0xC2), address(reg));
        voter = TVoter(deployCode("VoterV3.sol:VoterV3"));
        voter.initialize(address(ve), th, address(gm), address(reg));
        bf = deployCode("BribeFactoryV3.sol:BribeFactoryV3");
        TBF(bf).initialize(address(voter), address(gm), address(reg), th);
        gm.setBribeFactory(bf);
        gm.setVoter(address(voter));
        minter = TMinter(deployCode("MinterUpgradeable.sol:MinterUpgradeable"));
        minter.initialize(address(gm), address(ve), address(rd));
        gm.setMinter(address(minter));
        black.setMinter(address(minter));
        rd.setDepositor(address(minter));
        ve.setVoter(address(voter));
        avm.initialize(address(ve), address(voter), address(rd));
        rd.setAVM(address(avm));
        gm.setAVM(address(avm));
        minter._initialize(new address[](0), new uint[](0), 0);

        usdc = new TToken("USD Coin", "USDC", 6);
        weth = new TToken("Wrapped Ether", "WETH", 18);
        _wl(address(usdc), true);
        _wl(address(weth), false);
        _wl(address(black), true);
    }

    function _wl(address t, bool connector) internal {
        (bool ok,) = th.call(abi.encodeWithSignature("whitelistToken(address)", t));
        require(ok, "wl");
        if (connector) {
            (ok,) = th.call(abi.encodeWithSignature("whitelistConnector(address)", t));
            require(ok, "conn");
        }
    }

    function _pairWithLiquidity(address a, address b, uint amtA, uint amtB, address to) internal returns (address pair) {
        pair = pf.getPair(a, b, false);
        if (pair == address(0)) pair = pf.createPair(a, b, false);
        TToken(a).mint(pair, amtA);
        TToken(b).mint(pair, amtB);
        TPair(pair).mint(to);
    }

    function _lock(address user, uint amount) internal returns (uint id) {
        black.transfer(user, amount);
        vm.startPrank(user);
        black.approve(address(ve), amount);
        id = ve.create_lock(amount, T.MAXTIME, false);
        vm.stopPrank();
    }

    function _lockDur(address user, uint amount, uint dur) internal returns (uint id) {
        black.transfer(user, amount);
        vm.startPrank(user);
        black.approve(address(ve), amount);
        id = ve.create_lock(amount, dur, false);
        vm.stopPrank();
    }

    function _vote1(address user, uint id, address pool) internal {
        address[] memory p = new address[](1);
        p[0] = pool;
        uint[] memory w = new uint[](1);
        w[0] = 100;
        vm.prank(user);
        voter.vote(id, p, w);
    }

    // warp to `off` seconds into the next epoch
    function _nextEpoch(uint off) internal {
        uint s = T.epochStart(block.timestamp) + WEEK + off;
        vm.warp(s);
        vm.roll(block.number + 10);
    }
}
