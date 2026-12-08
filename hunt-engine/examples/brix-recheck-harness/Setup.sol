// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
// Blind AI-step harness for 2025-11-brix-money (deployment only). Properties come from the hunt-library promises
// (stablecoins/CDP, vaults/ERC4626, staking/rewards) and the contest README "Main invariants" / "Areas of concern".
// RECHECK (not blind, recall/regression): the crosschain LayerZero contracts ARE deployed on the engine's generic
// offline LZ mock (HuntLzMock/HuntLzHarness): hub chain = iTry/staking + iTryTokenOFTAdapter + wiTryOFTAdapter +
// wiTryVaultComposer; spoke chain = iTryTokenOFT + wiTryOFT + UnstakeMessenger. The plain COMPOSER address is kept too.
import {BaseSetup} from "@chimera/BaseSetup.sol";
import {vm} from "@chimera/Hevm.sol";
import {HuntMockToken} from "./HuntMockToken.sol";
import {HuntLzBase} from "./HuntLzHarness.sol";
import {iTryTokenOFTAdapter} from "src/token/iTRY/crosschain/iTryTokenOFTAdapter.sol";
import {iTryTokenOFT} from "src/token/iTRY/crosschain/iTryTokenOFT.sol";
import {wiTryOFTAdapter} from "src/token/wiTRY/crosschain/wiTryOFTAdapter.sol";
import {wiTryOFT} from "src/token/wiTRY/crosschain/wiTryOFT.sol";
import {wiTryVaultComposer} from "src/token/wiTRY/crosschain/wiTryVaultComposer.sol";
import {UnstakeMessenger} from "src/token/wiTRY/crosschain/UnstakeMessenger.sol";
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

abstract contract Setup is BaseSetup, HuntLzBase {
    iTryTokenOFTAdapter internal itryAdapter;
    wiTryOFTAdapter internal shareAdapter;
    wiTryVaultComposer internal composer;
    iTryTokenOFT internal itrySpoke;
    wiTryOFT internal shareSpoke;
    UnstakeMessenger internal messenger;
    uint32 internal hubEid;
    uint32 internal spokeEid;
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

        // ---- crosschain on the offline LZ mock ----
        _lzInit(2); hubEid = lzEp[0].eid(); spokeEid = lzEp[1].eid();
        itryAdapter = new iTryTokenOFTAdapter(address(itry), address(lzEp[0]), address(this));
        shareAdapter = new wiTryOFTAdapter(address(staking), address(lzEp[0]), address(this));
        composer = new wiTryVaultComposer(address(staking), address(itryAdapter), address(shareAdapter), address(lzEp[0]));
        itrySpoke = new iTryTokenOFT(address(lzEp[1]), address(this));
        shareSpoke = new wiTryOFT("wiTRY", "wiTRY", address(lzEp[1]), address(this));
        messenger = new UnstakeMessenger(address(lzEp[1]), address(this), hubEid);
        itryAdapter.setPeer(spokeEid, _b32(address(itrySpoke))); itrySpoke.setPeer(hubEid, _b32(address(itryAdapter)));
        shareAdapter.setPeer(spokeEid, _b32(address(shareSpoke))); shareSpoke.setPeer(hubEid, _b32(address(shareAdapter)));
        composer.setPeer(spokeEid, _b32(address(messenger))); messenger.setPeer(hubEid, _b32(address(composer)));
        staking.grantRole(staking.COMPOSER_ROLE(), address(composer));

        actors.push(address(0x10000)); actors.push(address(0x20000)); actors.push(address(0x30000));
        currentActor = actors[0];
        issuer.addToWhitelist(address(this));
        for (uint256 i = 0; i < actors.length; i++) {
            issuer.addToWhitelist(actors[i]);
            dlf.mint(actors[i], INITIAL);
            vm.prank(actors[i]); dlf.approve(address(issuer), type(uint256).max);
            vm.prank(actors[i]); itry.approve(address(staking), type(uint256).max);
            vm.prank(actors[i]); itry.approve(address(issuer), type(uint256).max);
            vm.prank(actors[i]); itry.approve(address(itryAdapter), type(uint256).max);
            vm.prank(actors[i]); itry.approve(address(composer), type(uint256).max);
            vm.prank(actors[i]); staking.approve(address(shareAdapter), type(uint256).max);
            vm.deal(actors[i], 100 ether);
        }
        // whitelist protocol-held addresses for the WHITELIST_ENABLED transfer state (as an operator would)
        address[] memory wl = new address[](10);
        wl[0] = address(staking); wl[1] = silo; wl[2] = FR_TREASURY; wl[3] = address(yf); wl[4] = YIELD_SINK; wl[5] = address(this); wl[6] = COMPOSER;
        wl[7] = address(itryAdapter); wl[8] = address(shareAdapter); wl[9] = address(composer);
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
