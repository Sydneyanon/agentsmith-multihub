// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step harness for 2025-11-megapot (deployment only). Deploys the in-scope system the way the sponsor fixture
// does (utils/test/jackpotFixture.ts parameters), but with the REAL ScaledEntropyProvider on top of the Pyth
// EntropyMock (so the in-scope entropy scaling is exercised), plus JackpotBridgeManager with a relay target
// (MockDepository). Actors have private keys so EIP-712 bridge signatures can be produced.
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {Jackpot} from "contracts/Jackpot.sol";
import {JackpotLPManager} from "contracts/JackpotLPManager.sol";
import {JackpotTicketNFT} from "contracts/JackpotTicketNFT.sol";
import {JackpotBridgeManager} from "contracts/JackpotBridgeManager.sol";
import {GuaranteedMinimumPayoutCalculator} from "contracts/GuaranteedMinimumPayoutCalculator.sol";
import {ScaledEntropyProvider} from "contracts/ScaledEntropyProvider.sol";
import {EntropyMock} from "contracts/mocks/EntropyMock.sol";
import {USDCMock} from "contracts/mocks/USDCMock.sol";
import {MockDepository} from "contracts/mocks/MockDepository.sol";
import {IJackpot} from "contracts/interfaces/IJackpot.sol";
import {IJackpotLPManager} from "contracts/interfaces/IJackpotLPManager.sol";
import {IJackpotTicketNFT} from "contracts/interfaces/IJackpotTicketNFT.sol";
import {IScaledEntropyProvider} from "contracts/interfaces/IScaledEntropyProvider.sol";
import {IPayoutCalculator} from "contracts/interfaces/IPayoutCalculator.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

abstract contract Setup is BaseSetup {
    USDCMock internal usdc;
    Jackpot internal jackpot;
    JackpotLPManager internal lpm;
    JackpotTicketNFT internal nft;
    GuaranteedMinimumPayoutCalculator internal calc;
    ScaledEntropyProvider internal sep;
    EntropyMock internal pyth;
    JackpotBridgeManager internal bridge;
    MockDepository internal depository;

    address[] internal actors;     // ticket buyers / LPs / bridge users
    uint256[] internal actorKeys;
    address internal currentActor;
    address[] internal referrers;
    address internal constant PYTH_PROVIDER = address(0x9E7);
    address internal constant FEE_SINK = address(0xFEE);
    uint256 internal constant USDC1 = 1e6;

    function setup() internal virtual override {
        usdc = new USDCMock(1e9 * USDC1, "USDC", "USDC");
        jackpot = new Jackpot(1 days, 30, 5, 0.3e18, 0.2e18, 0.065e18, 0.05e18, 0.01e18, 1 * USDC1, 1 * USDC1, 5, 10_000_000);
        jackpot.setEntropyVariableGasLimit(500_000);
        nft = new JackpotTicketNFT(IJackpot(address(jackpot)));
        lpm = new JackpotLPManager(IJackpot(address(jackpot)));
        bool[12] memory minTiers = [false, true, false, true, true, true, true, true, true, true, true, true];
        uint256[12] memory w = [uint256(0), 0.17e18, 0, 0.13e18, 0.12e18, 0.05e18, 0.05e18, 0.02e18, 0.02e18, 0.01e18, 0.04e18, 0.39e18];
        calc = new GuaranteedMinimumPayoutCalculator(IJackpot(address(jackpot)), 1 * USDC1, 0.2e18, minTiers, w);
        pyth = new EntropyMock(uint128(0.00005 ether));
        sep = new ScaledEntropyProvider(address(pyth), PYTH_PROVIDER);
        jackpot.initialize(IERC20(address(usdc)), IJackpotLPManager(address(lpm)), IJackpotTicketNFT(address(nft)),
                           IScaledEntropyProvider(address(sep)), IPayoutCalculator(address(calc)));
        jackpot.setProtocolFeeAddress(FEE_SINK);
        jackpot.initializeLPDeposits(10_000_000 * USDC1);
        usdc.approve(address(jackpot), type(uint256).max);
        jackpot.lpDeposit(1_000_000 * USDC1);              // seed LP = the harness (owner), as in the fixture
        jackpot.initializeJackpot(block.timestamp + 1 days);
        bridge = new JackpotBridgeManager(IJackpot(address(jackpot)), IJackpotTicketNFT(address(nft)), IERC20(address(usdc)), "MegapotBridgeManager", "1.0.0");
        depository = new MockDepository(address(usdc));

        for (uint256 i = 0; i < 3; i++) {
            uint256 k = 0xA11CE + i; actorKeys.push(k); address a = vm.addr(k); actors.push(a);
            usdc.transfer(a, 1_000_000 * USDC1);
            vm.prank(a); usdc.approve(address(jackpot), type(uint256).max);
            vm.prank(a); usdc.approve(address(bridge), type(uint256).max);
        }
        referrers.push(address(0x4EF1)); referrers.push(address(0x4EF2));
        currentActor = actors[0];
        vm.deal(address(this), 1000 ether);
    }
}
