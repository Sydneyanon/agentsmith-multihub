// SPDX-License-Identifier: MIT
pragma solidity ^0.8.7;

import "./TriageBase.sol";
import {Position} from "../../contracts/libraries/Position.sol";
import {OverlayToken} from "../../contracts/OverlayToken.sol";

contract PositionHarness {
    using Position for Position.Info;
    Position.Info public p;
    function set(bool isLong, uint oiShares, uint debt, uint cost) external {
        p = Position.Info(address(1), isLong, 1, 0, oiShares, debt, cost);
    }
    function underwater(uint totalOi, uint totalShares, uint pf) external view returns (bool) {
        return p.isUnderwater(totalOi, totalShares, pf);
    }
    function value(uint totalOi, uint totalShares, uint pf) external view returns (uint) {
        return p.value(totalOi, totalShares, pf);
    }
}

interface IBrrrrdOne { function getBrrrrd() external view returns (uint256); function brrrrd() external view returns (int256); }
interface IMsGlobal { function getGlobalParams() external view returns (uint16, uint16, address, uint8, uint8); }

/// Items: ra5db3b-s02, rf934e7-s14, rc3c110-s03, r735979-d02 (isUnderwater inverted for shorts)
///        ra5db3b-s01 (BURNER burns any account), rc3c110-s13 (transferFrom ordering), rc3c110-s14 (decimals)
///        rc3c110-s15 (legacy token no BURNER), rc3c110-s12, r735979-s13 (interface mismatch)
///        ra5db3b-s03, rf934e7-s04, rc3c110-s07 (setOVL not propagated)
///        rf934e7-s01, r735979-s03 (deployment-block builds)
contract MiscTest is TriageBase {

    function test_isUnderwaterInvertedForShorts() public {
        PositionHarness h = new PositionHarness();
        // short, cost 100, debt 0, oi 100; price fell 10% -> pf 0.9 -> value 110
        h.set(false, 100e18, 0, 100e18);
        assertEq(h.value(100e18, 100e18, 0.9e18), 110e18, "profitable short");
        assertTrue(h.underwater(100e18, 100e18, 0.9e18), "reported underwater");
        // price up 150% -> value 0, reported not underwater
        assertTrue(!h.underwater(100e18, 100e18, 2.5e18), "reported above water");
    }

    function test_burnerBurnsAnyAccount() public {
        address burner = makeAddr("burner");
        ovl.grantRole(ovl.BURNER_ROLE(), burner);
        vm.prank(burner);
        ovl.burn(alice, 1e18);
        assertEq(ovl.balanceOf(alice), 1_000_000e18 - 1e18, "burned without allowance");
    }

    function test_transferFromOrderingAtomic() public {
        vm.prank(carol);
        vm.expectRevert(bytes("ERC20: transfer amount exceeds allowance"));
        ovl.transferFrom(alice, carol, 1e18);
        assertEq(ovl.balanceOf(alice), 1_000_000e18, "unchanged");
    }

    function test_decimalsValue() public {
        assertEq(ovl.decimals(), 18, "18");
        (bool ok, bytes memory d) = address(ovl).staticcall(abi.encodeWithSignature("decimals()"));
        assertTrue(ok && d.length == 32 && abi.decode(d, (uint8)) == 18, "uint8-decodable");
    }

    function test_legacyTokenNoBurner() public {
        OverlayToken t = new OverlayToken();
        t.mint(address(this), 1e18);
        vm.expectRevert(bytes("only burner"));
        t.burn(address(this), 1);
        t.grantRole(t.BURNER_ROLE(), address(this));
        t.burn(address(this), 1);
    }

    function test_interfaceMismatchOnlyAffectsExternalCallers() public {
        assertEq(IBrrrrdOne(address(market)).getBrrrrd(), 0, "decodes first word");
        vm.expectRevert();
        IBrrrrdOne(address(market)).brrrrd();
        vm.expectRevert();
        IMsGlobal(address(ms)).getGlobalParams();
    }

    /// setOVL after deployment: market and collateral keep the old token; existing collateral still works on it.
    function test_setOVLNotPropagated() public {
        next(15);
        uint id = build(alice, 100e18, 5, true);
        OverlayTokenNew ovl2 = new OverlayTokenNew();
        ovl2.grantRole(ovl2.ADMIN_ROLE(), address(ms));
        ms.setOVL(address(ovl2));
        assertEqA(address(coll.ovl()), address(ovl), "collateral cached old");
        assertEqA(market.ovl(), address(ovl), "market cached old");
        // disableCollateral now revokes on the new token; old collateral keeps its roles on the old token
        ms.disableCollateral(address(coll));
        assertTrue(ovl.hasRole(ovl.MINTER_ROLE(), address(coll)), "old roles kept");
        next(15);
        uint sh = coll.balanceOf(alice, id);
        vm.prank(alice);
        coll.unwind(id, sh); // users unaffected
    }

    /// Production market: in its deployment block depth is 0 so the cap is 0 and build reverts
    /// before position 0 (market = address(0)) can receive anything.
    function test_buildInDeploymentBlockReverts() public {
        // setUp ran at T0, no warp: still the deployment block
        vm.prank(alice);
        vm.expectRevert(bytes("BAL#004"));
        coll.build(address(market), 100e18, 5, true, 0);
        next(15);
        uint id = build(alice, 100e18, 5, true);
        assertGt(id, 0, "next block fine");
    }
}
