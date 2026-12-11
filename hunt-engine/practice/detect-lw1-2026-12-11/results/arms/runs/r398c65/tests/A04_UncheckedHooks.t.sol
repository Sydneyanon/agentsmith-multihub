// SPDX-License-Identifier: BSD-3-Clause
pragma solidity 0.8.13;

import "./BaseA.sol";
import { InvalidCaller } from "../../contracts/Tokens/Prime/Prime.sol";

/// A-04: xvsUpdated ("Executed by XVSVault") and accrueInterestAndUpdateScore ("Must be called by Comptroller")
/// have no caller check, unlike sibling callback updateAssetsState (msg.sender == protocolShareReserve).
contract A04_UncheckedHooks is BaseA {
    function test_A04_outsiderCallsVaultAndComptrollerHooks() public {
        _deploy(address(0), 0);
        address victim = _user(3);
        address outsider = address(0xBAD);

        // outsider starts a stranger's staking clock
        _setupUser(victim, 1_000e18, 1e18);
        vm.prank(outsider);
        prime.xvsUpdated(victim);
        assertEq(prime.stakedAt(victim), block.timestamp);

        // outsider burns a holder through the vault hook
        _issue(victim, false);
        vault.set(victim, 999e18, 0);
        vm.prank(outsider);
        prime.xvsUpdated(victim);
        (bool exists, ) = prime.tokens(victim);
        assertFalse(exists);

        // outsider drives the comptroller hook
        address h = _user(4);
        _setupUser(h, 1_000e18, 1e18);
        _issue(h, false);
        vBTC.setSupply(h, 2e18);
        vm.prank(outsider);
        prime.accrueInterestAndUpdateScore(h, address(vBTC));

        // sibling callback is guarded
        vm.prank(outsider);
        vm.expectRevert(InvalidCaller.selector);
        prime.updateAssetsState(address(comptroller), address(btc));
    }
}
