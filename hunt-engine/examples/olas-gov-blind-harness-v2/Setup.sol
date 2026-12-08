// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step harness for 2026-01-olas (autonolas-governance, pinned contest commit). Deployment only.
// REAL: OLAS, veOLAS, wveOLAS (vote source), Timelock (OZ 4.8.3 TimelockController), GovernorOLAS (+ in-scope
// GovernorTimelockControl), GuardCM, the five ProcessBridgedData* verifiers, Burner, OptimismMessenger,
// WormholeMessenger, WormholeRelayerTimelock, and the in-repo L2 receivers HomeMediator (Gnosis) and FxGovernorTunnel
// (Polygon). MOCKED (./HuntBridgeMocks.sol): the bridge endpoints, the community-multisig Safe, and the protocol
// contracts governed on each chain (HuntTarget, which logs every owner-only call with its origin stamp).
// Chains: L1 = block.chainid; Optimism 10, Gnosis 100, Polygon 137, Arbitrum 42161, Wormhole L2 (Celo) 42220.
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {OLAS} from "contracts/OLAS.sol";
import {veOLAS} from "contracts/veOLAS.sol";
import {wveOLAS} from "contracts/wveOLAS.sol";
import {Timelock} from "contracts/Timelock.sol";
import {GovernorOLAS} from "contracts/GovernorOLAS.sol";
import {TimelockController} from "@openzeppelin/contracts/governance/TimelockController.sol";
import {IVotes} from "@openzeppelin/contracts/governance/utils/IVotes.sol";
import {GuardCM} from "contracts/multisigs/GuardCM.sol";
import {Burner} from "contracts/Burner.sol";
import {OptimismMessenger} from "contracts/bridges/OptimismMessenger.sol";
import {WormholeMessenger} from "contracts/bridges/WormholeMessenger.sol";
import {WormholeRelayerTimelock} from "contracts/bridges/WormholeRelayerTimelock.sol";
import {HomeMediator} from "contracts/bridges/HomeMediator.sol";
import {FxGovernorTunnel} from "contracts/bridges/FxGovernorTunnel.sol";
import {ProcessBridgedDataOptimism} from "contracts/multisigs/bridge_verifier/ProcessBridgedDataOptimism.sol";
import {ProcessBridgedDataGnosis} from "contracts/multisigs/bridge_verifier/ProcessBridgedDataGnosis.sol";
import {ProcessBridgedDataPolygon} from "contracts/multisigs/bridge_verifier/ProcessBridgedDataPolygon.sol";
import {ProcessBridgedDataArbitrum} from "contracts/multisigs/bridge_verifier/ProcessBridgedDataArbitrum.sol";
import {ProcessBridgedDataWormhole} from "contracts/multisigs/bridge_verifier/ProcessBridgedDataWormhole.sol";
import {HuntCtx, HuntTarget, HuntOptimismCDM, HuntGnosisAMB, HuntFxPortal, HuntArbitrumInbox, HuntWormholeRelayer,
    HuntWormholeCoreTokenBridge, HuntSafe, HuntDelegate, HuntNoReturnToken, HuntFeeToken, HuntReenter} from "./HuntBridgeMocks.sol";

abstract contract Setup is BaseSetup {
    // bridge indexes used everywhere: 0 Optimism, 1 Gnosis, 2 Polygon, 3 Arbitrum, 4 Wormhole
    uint256 internal constant NB = 5;
    uint16 internal constant WH_ETH = 2;      // wormhole chain id of L1 (Ethereum)
    uint16 internal constant WH_L2 = 14;      // wormhole chain id of the modelled L2 (Celo)
    uint16 internal constant WH_FOREIGN = 4;  // another wormhole chain (attacker-controlled source)
    uint256 internal constant MIN_DELAY = 1 hours;
    uint256 internal constant VOTING_DELAY = 1;     // blocks
    uint256 internal constant VOTING_PERIOD = 50;   // blocks
    uint256 internal constant WH_COST = 0.01 ether;
    uint256 internal constant WH_FEE = 0.001 ether;
    uint256 internal constant GAS_L2 = 2_000_000;

    address[] internal actors;
    address internal currentActor;

    HuntCtx internal ctx;
    OLAS internal olas;
    veOLAS internal ve;
    wveOLAS internal wve;
    Timelock internal timelock;
    GovernorOLAS internal governor;
    GuardCM internal guard;
    HuntSafe internal safe;
    Burner internal burner;
    HuntDelegate internal delegateCode;

    ProcessBridgedDataOptimism internal pOp;
    ProcessBridgedDataGnosis internal pGn;
    ProcessBridgedDataPolygon internal pPoly;
    ProcessBridgedDataArbitrum internal pArb;
    ProcessBridgedDataWormhole internal pWh;

    HuntOptimismCDM internal opCdm;
    HuntGnosisAMB internal amb;
    HuntFxPortal internal fx;
    HuntArbitrumInbox internal inbox;
    HuntWormholeRelayer internal whRelayer;
    HuntWormholeCoreTokenBridge internal whCore;

    OptimismMessenger internal opMessenger;
    HomeMediator internal homeMediator;
    FxGovernorTunnel internal fxTunnel;
    WormholeMessenger internal whMessenger;
    WormholeRelayerTimelock internal wrt;

    HuntTarget internal l1A;        // L1 protocol contract owned by the Timelock (setValue whitelisted for the CM)
    HuntTarget internal l1B;        // L1 protocol contract owned by the Timelock (nothing whitelisted)
    HuntTarget[NB] internal l2A;    // per-chain protocol contract (setValue whitelisted for the CM on that chain)
    HuntTarget[NB] internal l2B;    // per-chain protocol contract (nothing whitelisted)
    uint256[NB] internal chainOf;
    address[NB] internal l1Bridge;  // L1 entry point the Timelock calls
    address[NB] internal l2Receiver;// L2 receiver that owns the L2 contracts (Arbitrum: aliased Timelock)
    address internal arbAliasTimelock;

    // ---------------- v2 ----------------
    HuntNoReturnToken internal usdtLike;   // G09: USDT-style token held by the Timelock
    HuntFeeToken internal feeToken;        // G09: fee-on-transfer token held by the Timelock
    HuntReenter internal reenter;          // G07: re-entrant refund receiver
    OptimismMessenger internal opMessenger2; // K01: a second Optimism L2 mediator the DAO can migrate GuardCM to
    address internal shortLocker;          // V02: 4th voter with a short (decaying, expiring) veOLAS lock

    function setup() internal virtual override {
        actors.push(address(0x10000)); actors.push(address(0x20000)); actors.push(address(0x30000));
        currentActor = actors[0];
        chainOf = [uint256(10), 100, 137, 42161, 42220];

        ctx = new HuntCtx();
        // ---------------- token + votes ----------------
        olas = new OLAS();
        ve = new veOLAS(address(olas), "Voting Escrow OLAS", "veOLAS");
        wve = new wveOLAS(address(ve), address(olas));
        for (uint256 i = 0; i < actors.length; i++) {
            olas.mint(actors[i], 1_000_000 ether);
            vm.deal(actors[i], 100 ether);
            vm.prank(actors[i]); olas.approve(address(ve), type(uint256).max);
            vm.prank(actors[i]); ve.createLock(100_000 ether, block.timestamp + 3 * 365 days);
        }
        vm.roll(block.number + 1); vm.warp(block.timestamp + 12);

        // ---------------- L1 governance ----------------
        safe = new HuntSafe(address(this));
        address[] memory props = new address[](1); props[0] = address(safe);
        timelock = new Timelock(MIN_DELAY, props, props);   // CM is proposer (+canceller) and executor, admin = this
        governor = new GovernorOLAS(IVotes(address(wve)), TimelockController(payable(address(timelock))), VOTING_DELAY,
            VOTING_PERIOD, 1 ether, 3, MIN_DELAY);
        timelock.grantRole(timelock.PROPOSER_ROLE(), address(governor));
        timelock.grantRole(timelock.EXECUTOR_ROLE(), address(governor));
        timelock.grantRole(timelock.CANCELLER_ROLE(), address(governor));
        timelock.renounceRole(timelock.TIMELOCK_ADMIN_ROLE(), address(this));
        olas.mint(address(timelock), 1_000_000 ether);
        vm.deal(address(timelock), 1000 ether);
        vm.deal(address(safe), 10 ether);
        vm.deal(address(this), 1000 ether);

        guard = new GuardCM(address(timelock), address(safe), address(governor));
        safe.setGuard(address(guard));
        burner = new Burner(address(olas));
        delegateCode = new HuntDelegate();

        // ---------------- bridges (mocks) + L2 receivers (real) ----------------
        opCdm = new HuntOptimismCDM(ctx);
        amb = new HuntGnosisAMB(ctx);
        fx = new HuntFxPortal(ctx);
        inbox = new HuntArbitrumInbox(ctx);
        whRelayer = new HuntWormholeRelayer(ctx, WH_ETH, WH_L2, WH_COST);
        whCore = new HuntWormholeCoreTokenBridge(WH_FEE);
        wrt = new WormholeRelayerTimelock(address(timelock), address(whCore), address(whRelayer), address(whCore), WH_ETH);

        opMessenger = new OptimismMessenger(address(opCdm), address(timelock));
        homeMediator = new HomeMediator(address(amb), address(timelock));
        fxTunnel = new FxGovernorTunnel(address(fx), address(timelock));
        // WormholeRelayerTimelock is the L1 contract that talks to the relayer, so it is the source governor on L2
        whMessenger = new WormholeMessenger(address(whRelayer), bytes32(uint256(uint160(address(wrt)))), WH_ETH);
        arbAliasTimelock = inbox.applyL1ToL2Alias(address(timelock));

        l1Bridge = [address(opCdm), address(amb), address(fx), address(inbox), address(whRelayer)];
        l2Receiver = [address(opMessenger), address(homeMediator), address(fxTunnel), arbAliasTimelock, address(whMessenger)];
        opCdm.setAuthorizedL1(address(timelock), true);
        amb.setAuthorizedL1(address(timelock), true);
        fx.setAuthorizedL1(address(timelock), true);
        inbox.setAuthorizedL1(address(timelock), true);
        whRelayer.setAuthorizedL1(address(timelock), true);
        whRelayer.setAuthorizedL1(address(wrt), true);
        for (uint256 b = 0; b < NB; b++) ctx.setWriter(l1Bridge[b], true);
        ctx.setWriter(address(this), true);

        l1A = new HuntTarget(ctx, address(timelock), block.chainid);
        l1B = new HuntTarget(ctx, address(timelock), block.chainid);
        ctx.setWriter(address(l1A), true); ctx.setWriter(address(l1B), true);
        for (uint256 b = 0; b < NB; b++) {
            l2A[b] = new HuntTarget(ctx, l2Receiver[b], chainOf[b]);
            l2B[b] = new HuntTarget(ctx, l2Receiver[b], chainOf[b]);
            ctx.setWriter(address(l2A[b]), true); ctx.setWriter(address(l2B[b]), true);
            if (b != 3) vm.deal(l2Receiver[b], 10 ether);  // L2 receivers hold native funds they may forward
        }

        // ---------------- GuardCM configuration (as the DAO / Timelock) ----------------
        pOp = new ProcessBridgedDataOptimism();
        pGn = new ProcessBridgedDataGnosis();
        pPoly = new ProcessBridgedDataPolygon();
        pArb = new ProcessBridgedDataArbitrum();
        pWh = new ProcessBridgedDataWormhole();
        {
            address[] memory m1 = new address[](6);
            address[] memory v = new address[](6);
            uint256[] memory c = new uint256[](6);
            address[] memory m2 = new address[](6);
            m1[0] = address(opCdm); v[0] = address(pOp); c[0] = chainOf[0]; m2[0] = address(opMessenger);
            m1[1] = address(amb); v[1] = address(pGn); c[1] = chainOf[1]; m2[1] = address(homeMediator);
            m1[2] = address(fx); v[2] = address(pPoly); c[2] = chainOf[2]; m2[2] = address(fxTunnel);
            m1[3] = address(inbox); v[3] = address(pArb); c[3] = chainOf[3]; m2[3] = address(0);
            m1[4] = address(whRelayer); v[4] = address(pWh); c[4] = chainOf[4]; m2[4] = address(whMessenger);
            m1[5] = address(wrt); v[5] = address(pWh); c[5] = chainOf[4]; m2[5] = address(whMessenger);
            vm.prank(address(timelock));
            guard.setBridgeMediatorL1BridgeParams(m1, v, c, m2);
            _afterMediatorsSet(m1);
        }
        _initWhitelist();

        // governance-liveness check proposal (GuardCM.pause by the CM needs it to be Defeated)
        _setupCheckProposal();
        _setupV2();
    }

    /// v2 deployment (after the v1 system so every v1 address and id is unchanged)
    function _setupV2() internal {
        usdtLike = new HuntNoReturnToken();
        feeToken = new HuntFeeToken();
        usdtLike.mint(address(timelock), 1_000_000 ether);
        feeToken.mint(address(timelock), 1_000_000 ether);
        reenter = new HuntReenter(address(wrt), address(opMessenger), address(whMessenger));
        opMessenger2 = new OptimismMessenger(address(opCdm), address(timelock));
        vm.deal(address(opMessenger2), 10 ether);
        // 4th voter: small, short lock (decays to zero and expires within the run); joins the actor rotation
        shortLocker = address(0x40000);
        olas.mint(shortLocker, 1_000_000 ether);
        vm.deal(shortLocker, 100 ether);
        vm.prank(shortLocker); olas.approve(address(ve), type(uint256).max);
        vm.prank(shortLocker); ve.createLock(10_000 ether, block.timestamp + 5 weeks);
        actors.push(shortLocker);
        vm.roll(block.number + 1); vm.warp(block.timestamp + 12);
    }

    /// hooks implemented in Properties / TargetFunctions (ghost bookkeeping)
    function _afterMediatorsSet(address[] memory m1) internal virtual;
    function _initWhitelist() internal virtual;
    function _setupCheckProposal() internal virtual;
}
