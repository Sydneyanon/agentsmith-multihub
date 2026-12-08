// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Target-specific Chimera setup for Tare (Loans / LoansNFT / LoansExchange / PortfolioVault / NavCalculator /
// VaultShareToken / TrustedSpender). Deploys the real system; only the currency is a mock (6-decimal USDC-like).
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
import {TrustedSpender} from "contracts/TrustedSpender.sol";
import {ILoans, Roles} from "contracts/interfaces/ILoans.sol";
import {ILoansNFT} from "contracts/interfaces/ILoansNFT.sol";
import {ILoansExchange} from "contracts/interfaces/ILoansExchange.sol";
import {IVaultShareToken} from "contracts/interfaces/IVaultShareToken.sol";
import {INavCalculator} from "contracts/interfaces/INavCalculator.sol";

/// Fresh deployer (nonce 1) so the vault address can be predicted before the share token exists.
contract HuntVaultDeployer {
    function deploy(
        ILoans loans_,
        ILoansNFT nft_,
        ILoansExchange ex_,
        IERC20 asset_,
        IVaultShareToken share_,
        INavCalculator calc_,
        address guardian_,
        uint256 maxAge_,
        uint256 maxComp_
    ) external returns (PortfolioVault v) {
        v = new PortfolioVault(loans_, nft_, ex_, asset_, share_, calc_, guardian_, guardian_, maxAge_, maxComp_);
    }
}

abstract contract Setup is BaseSetup {
    HuntMockToken internal usdc;
    Loans internal loans;
    LoansNFT internal nft;
    LoansExchange internal exchange;
    NavCalculator internal calc;
    VaultShareToken internal share;
    PortfolioVault internal vault;
    TrustedSpender internal spender;

    address[] internal actors; // investors / shareholders
    address internal currentActor;

    address internal constant ORIGINATOR = address(0x40000);
    address internal constant SERVICER = address(0x50000);
    address internal constant SERVICER2 = address(0x51000);
    address internal constant BORROWER = address(0x60000);
    address internal constant BORROWER2 = address(0x61000);
    address internal constant DEAD = address(0xdead);
    address internal constant DELEGATE = address(0x70000);
    address internal constant RECIPIENT = address(0x80000);

    uint256 internal constant INITIAL = 1_000_000_000e6; // 1bn USDC (6 decimals)
    uint256 internal constant SEED = 1_000e6; // vault bootstrap seed (known issue #7 workaround)

    function _predictCreate(address deployer, uint256 nonce) internal pure returns (address) {
        // nonce < 0x80
        return address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xd6), bytes1(0x94), deployer, bytes1(uint8(nonce)))))));
    }

    function setup() internal virtual override {
        usdc = new HuntMockToken("USD Coin", "USDC", 6);

        loans = new Loans(IERC20(address(usdc)), address(this), address(this));
        nft = new LoansNFT(address(loans), "Tare Loans", "uri://");
        loans.setLoansNFT(address(nft));
        exchange = new LoansExchange(ILoansNFT(address(nft)), ILoans(address(loans)), address(this), address(this));

        uint256[8] memory f = [uint256(1e18), 0.8e18, 0.6e18, 0.4e18, 0.2e18, 0.1e18, 0, 0];
        calc = new NavCalculator(address(this), f);
        calc.grantRole(calc.CALCULATING_AGENT(), address(this));

        HuntVaultDeployer d = new HuntVaultDeployer();
        address predicted = _predictCreate(address(d), 1);
        share = new VaultShareToken("Tare Share", "TS", address(this), address(this), predicted, address(usdc));
        share.grantRole(share.WHITELISTER_ROLE(), address(this));
        share.grantRole(share.SHAREHOLDER_ROLE(), DEAD);

        vault = d.deploy(
            ILoans(address(loans)),
            ILoansNFT(address(nft)),
            ILoansExchange(address(exchange)),
            IERC20(address(usdc)),
            IVaultShareToken(address(share)),
            INavCalculator(address(calc)),
            address(this),
            1 days,
            1 days
        );
        require(address(vault) == predicted, "vault address prediction");
        vault.grantRole(vault.PORTFOLIO_MANAGER(), address(this));
        vault.grantRole(vault.INVESTOR_MANAGER(), address(this));

        spender = new TrustedSpender(address(this), address(this));

        actors.push(address(0x10000));
        actors.push(address(0x20000));
        actors.push(address(0x30000));
        currentActor = actors[0];

        // Loans roles: canonical book
        loans.approveOriginator(ORIGINATOR);
        loans.approveServicer(SERVICER);
        loans.approveServicer(SERVICER2);

        // Originator's address book
        vm.startPrank(ORIGINATOR);
        loans.registerAddress(Roles.Borrower, BORROWER);
        loans.registerAddress(Roles.Borrower, BORROWER2);
        loans.registerAddress(Roles.Servicer, SERVICER);
        loans.registerAddress(Roles.Servicer, SERVICER2);
        loans.registerAddress(Roles.Investor, address(vault));
        for (uint256 i; i < actors.length; ++i) loans.registerAddress(Roles.Investor, actors[i]);
        vm.stopPrank();
        // servicer books (updateBorrower uses the servicer's book)
        vm.prank(SERVICER);
        loans.registerAddress(Roles.Borrower, BORROWER2);

        // Exchange counterparties: everyone trusts everyone among investors + vault
        for (uint256 i; i < actors.length; ++i) {
            vault.registerAddress(actors[i]);
            vm.startPrank(actors[i]);
            loans.registerAddress(Roles.Investor, address(vault));
            for (uint256 j; j < actors.length; ++j) if (i != j) loans.registerAddress(Roles.Investor, actors[j]);
            vm.stopPrank();
        }

        // Shareholders
        for (uint256 i; i < actors.length; ++i) share.grantRole(share.SHAREHOLDER_ROLE(), actors[i]);

        // Funding and approvals
        address[] memory payers = new address[](7);
        payers[0] = actors[0];
        payers[1] = actors[1];
        payers[2] = actors[2];
        payers[3] = BORROWER;
        payers[4] = BORROWER2;
        payers[5] = SERVICER;
        payers[6] = SERVICER2;
        for (uint256 i; i < payers.length; ++i) {
            usdc.mint(payers[i], INITIAL);
            vm.startPrank(payers[i]);
            usdc.approve(address(loans), type(uint256).max);
            usdc.approve(address(vault), type(uint256).max);
            usdc.approve(address(exchange), type(uint256).max);
            usdc.approve(address(spender), type(uint256).max);
            share.approve(address(vault), type(uint256).max);
            vm.stopPrank();
        }

        // TrustedSpender: actor0 acts as a "safe" with one delegate and one route
        vm.prank(actors[0]);
        spender.addDelegate(actors[0], DELEGATE);

        // Bootstrap vault NAV (seed so lastNav > 0, see SECURITY.md #7)
        usdc.mint(address(vault), SEED);
        vault.updateNav(10);
    }
}
