// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Tare harness (reviewer A, step 02). Deploys the real system:
// Loans + LoansNFT + LoansExchange + NavCalculator + VaultShareToken + PortfolioVault (fresh CREATE deployer to break the
// vault <-> share-token constructor cycle) + TrustedCalls + TrustedSpender + SmartAccountFactory with a real
// Safe 1.4.1 singleton / proxy factory. The harness itself is guardian, admin, portfolio manager, investor
// manager and calculating agent (all trusted roles, documented in SECURITY.md T-1..T-10).
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";

import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import {Loans} from "contracts/Loans.sol";
import {LoansNFT} from "contracts/LoansNFT.sol";
import {LoansExchange} from "contracts/LoansExchange.sol";
import {NavCalculator} from "contracts/NavCalculator.sol";
import {VaultShareToken} from "contracts/VaultShareToken.sol";
import {PortfolioVault} from "contracts/PortfolioVault.sol";
import {TrustedCalls} from "contracts/TrustedCalls.sol";
import {TrustedSpender} from "contracts/TrustedSpender.sol";
import {SmartAccountFactory} from "contracts/SmartAccountFactory.sol";
import {ILoans, Roles} from "contracts/interfaces/ILoans.sol";
import {ILoansNFT} from "contracts/interfaces/ILoansNFT.sol";
import {ILoansExchange} from "contracts/interfaces/ILoansExchange.sol";
import {IVaultShareToken} from "contracts/interfaces/IVaultShareToken.sol";
import {INavCalculator} from "contracts/interfaces/INavCalculator.sol";
import {HuntSafeBytecode} from "./HuntSafeBytecode.sol"; // real Safe 1.4.1, legacy-compiled (see file)
import {SafeProxyFactory} from "safe-smart-account/proxies/SafeProxyFactory.sol";

abstract contract Setup is BaseSetup {
    // ---------------- deployed system ----------------
    HuntMockToken internal usdc;
    Loans internal loans;
    LoansNFT internal nft;
    LoansExchange internal exchange;
    NavCalculator internal calc;
    VaultShareToken internal share;
    PortfolioVault internal vault;
    TrustedCalls internal tcalls;
    TrustedSpender internal tspender;
    SmartAccountFactory internal saf;
    address internal safeSingleton;
    SafeProxyFactory internal proxyFactory;
    address internal safe; // Safe deployed through SmartAccountFactory

    // ---------------- actors / roles ----------------
    address[] internal actors;
    address internal currentActor;
    address internal constant ORIG = address(0x40000); // approved originator
    address internal constant SERV = address(0x50000); // approved servicer
    address internal constant SAFE_DELEGATE = address(0x60000); // hot key of the Safe (TrustedCalls + TrustedSpender)
    address internal constant SAFE_RECIPIENT = address(0x70000); // the Safe's pre-approved TrustedSpender route
    address internal constant DEAD = address(0xdead);

    uint256 internal constant INITIAL = 10_000_000e6; // USDC (6 decimals)
    uint256 internal constant VAULT_SEED = 1_000e6; // SECURITY.md 7: vault must be seeded before first NAV
    uint256 internal constant MAX_NAV_AGE = 1 days;
    uint256 internal constant MAX_NAV_COMPUTE = 1 hours;

    // allowlist of recipients the Safe may pay through TrustedSpender (K06 ghost)
    mapping(address => bool) internal safeAllowedRecipient;

    function setup() internal virtual override {
        usdc = new HuntMockToken("USD Coin", "USDC", 6);

        actors.push(address(0x10000));
        actors.push(address(0x20000));
        actors.push(address(0x30000));
        currentActor = actors[0];

        // ---- Loans + NFT + exchange ----
        loans = new Loans(IERC20(address(usdc)), address(this), address(this));
        nft = new LoansNFT(address(loans), "Tare Loans", "ipfs://");
        loans.setLoansNFT(address(nft));
        exchange = new LoansExchange(ILoansNFT(address(nft)), ILoans(address(loans)), address(this), address(this));

        // ---- NAV calculator ----
        uint256[8] memory f;
        f[0] = 1e18; f[1] = 0.9e18; f[2] = 0.7e18; f[3] = 0.5e18; f[4] = 0.2e18; f[5] = 0.1e18; f[6] = 0; f[7] = 0;
        calc = new NavCalculator(address(this), f);
        calc.grantRole(calc.CALCULATING_AGENT(), address(this));

        // ---- share token + vault ----
        // The share token needs the vault address and the vault needs the share address. A fresh CREATE deployer
        // (nonce 1 -> share, nonce 2 -> vault) makes both addresses known in advance on every EVM.
        HuntCreator creator = new HuntCreator();
        address predictedShare = _createAddr(address(creator), 1);
        address predictedVault = _createAddr(address(creator), 2);
        share = VaultShareToken(creator.create(abi.encodePacked(
            type(VaultShareToken).creationCode,
            abi.encode("Tare Vault Share", "TVS", address(this), address(this), predictedVault, address(usdc))
        )));
        require(address(share) == predictedShare, "share prediction");
        share.grantRole(share.WHITELISTER_ROLE(), address(this));
        share.grantRole(share.SHAREHOLDER_ROLE(), DEAD);
        for (uint256 i; i < actors.length; ++i) share.grantRole(share.SHAREHOLDER_ROLE(), actors[i]);
        vault = PortfolioVault(creator.create(abi.encodePacked(
            type(PortfolioVault).creationCode,
            abi.encode(
                address(loans), address(nft), address(exchange), address(usdc), address(share), address(calc),
                address(this), address(this), MAX_NAV_AGE, MAX_NAV_COMPUTE
            )
        )));
        require(address(vault) == predictedVault, "vault prediction");
        share.revokeRole(share.SHAREHOLDER_ROLE(), DEAD); // as in production (SECURITY.md 17)
        vault.grantRole(vault.PORTFOLIO_MANAGER(), address(this));
        vault.grantRole(vault.INVESTOR_MANAGER(), address(this));

        // ---- Safe modules + factory + one Safe ----
        tcalls = new TrustedCalls(address(this), address(this));
        tspender = new TrustedSpender(address(this), address(this));
        safeSingleton = HuntSafeBytecode.deploy();
        proxyFactory = new SafeProxyFactory();
        saf = new SmartAccountFactory(address(proxyFactory), safeSingleton, address(tcalls), address(tspender));
        {
            address[] memory dels = new address[](1); dels[0] = SAFE_DELEGATE;
            address[] memory curs = new address[](1); curs[0] = address(usdc);
            address[] memory nfts = new address[](1); nfts[0] = address(nft);
            address[] memory recs = new address[](1); recs[0] = SAFE_RECIPIENT;
            address[] memory owners = new address[](1); owners[0] = actors[0];
            vm.prank(actors[0]);
            safe = saf.deploySmartAccount(dels, curs, nfts, recs, uint48(block.timestamp + 3650 days), owners, 1);
        }
        safeAllowedRecipient[SAFE_RECIPIENT] = true;
        // Default whitelist subset from specs/trusted-calls.md (never-whitelist entries are NOT added).
        tcalls.addTrustedCall(address(loans), Loans.investorWithdraw.selector);
        tcalls.addTrustedCall(address(loans), Loans.fund.selector);
        tcalls.addTrustedCall(address(loans), Loans.pay.selector);
        tcalls.addTrustedCall(address(exchange), LoansExchange.createOffer.selector);
        tcalls.addTrustedCall(address(exchange), LoansExchange.acceptOffer.selector);
        tcalls.addTrustedCall(address(exchange), LoansExchange.cancelOffer.selector);
        tcalls.addTrustedCall(address(vault), PortfolioVault.requestDeposit.selector);
        tcalls.addTrustedCall(address(vault), PortfolioVault.cancelDepositRequest.selector);

        // ---- roles on Loans ----
        loans.approveOriginator(ORIG);
        loans.approveServicer(SERV);
        vm.prank(ORIG); loans.registerAddress(Roles.Servicer, SERV);
        vm.prank(ORIG); loans.registerAddress(Roles.Investor, address(vault));
        vm.prank(ORIG); loans.registerAddress(Roles.Investor, safe);
        for (uint256 i; i < actors.length; ++i) {
            address a = actors[i];
            vm.prank(ORIG); loans.registerAddress(Roles.Borrower, a);
            vm.prank(ORIG); loans.registerAddress(Roles.Investor, a);
            vm.prank(SERV); loans.registerAddress(Roles.Borrower, a);
            // exchange: every actor whitelists the vault and the other actors as counterparties
            vm.prank(a); loans.registerAddress(Roles.Investor, address(vault));
            for (uint256 j; j < actors.length; ++j) {
                if (i != j) { vm.prank(a); loans.registerAddress(Roles.Investor, actors[j]); }
            }
            vault.registerAddress(a);
        }

        // ---- balances / approvals ----
        for (uint256 i; i < actors.length; ++i) {
            address a = actors[i];
            usdc.mint(a, INITIAL);
            vm.prank(a); usdc.approve(address(loans), type(uint256).max);
            vm.prank(a); usdc.approve(address(vault), type(uint256).max);
            vm.prank(a); usdc.approve(address(exchange), type(uint256).max);
            vm.prank(a); share.approve(address(vault), type(uint256).max);
        }
        usdc.mint(SERV, INITIAL);
        vm.prank(SERV); usdc.approve(address(loans), type(uint256).max);
        usdc.mint(safe, INITIAL);
        vm.prank(safe); usdc.approve(address(loans), type(uint256).max); // multisig-signed standing approval

        // ---- vault bootstrap: seed + first NAV ----
        usdc.mint(address(vault), VAULT_SEED);
        vault.updateNav(10);
    }

    function _createAddr(address deployer, uint8 n) internal pure returns (address) {
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xd6), bytes1(0x94), deployer, bytes1(n))))));
    }

    receive() external payable {}
}

/// Plain CREATE deployer used only to break the share-token <-> vault constructor cycle.
contract HuntCreator {
    function create(bytes memory code) external returns (address a) {
        assembly { a := create(0, add(code, 0x20), mload(code)) }
        require(a != address(0), "create failed");
    }
}
