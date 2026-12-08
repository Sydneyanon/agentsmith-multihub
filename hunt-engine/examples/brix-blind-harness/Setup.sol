// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step harness for 2025-11-brix-money (deployment only). Properties come from the hunt-library promises
// (stablecoins/CDP, vaults/ERC4626, staking/rewards) and the contest README "Main invariants" / "Areas of concern".
// Crosschain LayerZero contracts (OFTs, composer, UnstakeMessenger) are NOT deployed (no endpoint offline); the
// composer-role entry points of StakediTryCrosschain are driven by a plain composer address instead.
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";
import {ERC1967Proxy} from "@openzeppelin/contracts/proxy/ERC1967/ERC1967Proxy.sol";
import {iTry} from "src/token/iTRY/iTry.sol";
import {iTryIssuer} from "src/protocol/iTryIssuer.sol";
import {FastAccessVault} from "src/protocol/FastAccessVault.sol";
import {YieldForwarder} from "src/protocol/YieldForwarder.sol";
import {StakediTryCrosschain} from "src/token/wiTRY/StakediTryCrosschain.sol";
import {IERC20} from "@openzeppelin/contracts/token/ERC20/IERC20.sol";

contract HuntOracle {
    uint256 public price = 1e18;
    function set(uint256 p) external { price = p; }
}

abstract contract Setup is BaseSetup {
    HuntMockToken internal dlf;
    HuntOracle internal oracle;
    iTry internal itry;
    iTryIssuer internal issuer;
    FastAccessVault internal fav;
    YieldForwarder internal yf;
    StakediTryCrosschain internal staking;
    address internal silo;

    address[] internal actors;
    address internal currentActor;
    address internal constant CUSTODIAN = address(0xC0570D);
    address internal constant TREASURY = address(0x7EA5);
    address internal constant FR_TREASURY = address(0xFEE);
    address internal constant COMPOSER = address(0xC0FFEE);
    address internal constant YIELD_SINK = address(0x5111C);
    address internal constant DEAD = address(0xdead);
    uint256 internal constant INITIAL = 1e30;

    function setup() internal virtual override {
        dlf = new HuntMockToken("DLF", "DLF", 18);
        oracle = new HuntOracle();
        iTry impl = new iTry();
        itry = iTry(address(new ERC1967Proxy(address(impl), abi.encodeCall(iTry.initialize, (address(this), address(this))))));
        yf = new YieldForwarder(address(itry), YIELD_SINK);
        issuer = new iTryIssuer(address(itry), address(dlf), address(oracle), TREASURY, address(yf), CUSTODIAN, address(this),
                                0, 0, 2000, 0);
        fav = FastAccessVault(address(issuer.liquidityVault()));
        itry.addMinter(address(issuer));
        itry.removeMinter(address(this));
        itry.grantRole(itry.BLACKLIST_MANAGER_ROLE(), address(this));
        itry.grantRole(itry.WHITELIST_MANAGER_ROLE(), address(this));

        staking = new StakediTryCrosschain(IERC20(address(itry)), address(this), address(this), FR_TREASURY);
        silo = address(staking.silo());
        staking.grantRole(keccak256("BLACKLIST_MANAGER_ROLE"), address(this));
        staking.grantRole(staking.COMPOSER_ROLE(), COMPOSER);
        staking.setCooldownDuration(7 days);
        staking.setFastRedeemEnabled(true);
        staking.setFastRedeemFee(500);

        actors.push(address(0x10000)); actors.push(address(0x20000)); actors.push(address(0x30000));
        currentActor = actors[0];
        issuer.addToWhitelist(address(this));
        for (uint256 i = 0; i < actors.length; i++) {
            issuer.addToWhitelist(actors[i]);
            dlf.mint(actors[i], INITIAL);
            vm.prank(actors[i]); dlf.approve(address(issuer), type(uint256).max);
            vm.prank(actors[i]); itry.approve(address(staking), type(uint256).max);
            vm.prank(actors[i]); itry.approve(address(issuer), type(uint256).max);
        }
        // whitelist protocol-held addresses for the WHITELIST_ENABLED transfer state (as an operator would)
        address[] memory wl = new address[](7);
        wl[0] = address(staking); wl[1] = silo; wl[2] = FR_TREASURY; wl[3] = address(yf); wl[4] = YIELD_SINK; wl[5] = address(this); wl[6] = COMPOSER;
        itry.addWhitelistAddress(wl);
        // seed: harness mints and makes the documented initial deposit (MIN_SHARES protection) to a dead address
        dlf.mint(address(this), INITIAL);
        dlf.approve(address(issuer), type(uint256).max);
        itry.approve(address(staking), type(uint256).max);
        itry.approve(address(issuer), type(uint256).max);
        issuer.mintITRY(1e24, 0);
        staking.deposit(10e18, DEAD);
    }
}
