// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;

import "./BaseA.sol";
import {RiskParameters} from "@types/RiskParameters.sol";

/// A-02: with a builder code, settleMint/settleBurn move protocolSplit (65%) + builderSplit (25%) = 90% of the
/// commission shares and never burn the remaining 10%, so the PLP share of the commission stays with the payer.
contract A02_BuilderSplit is BaseA {
    // CREATE2 salt mined offline (cast create2 --starts-with 00000000) against deployer address(0)
    // (the README constructor args: builder factory == address(0)) and BuilderWallet init code.
    // Its wallet address fits in 128 bits, so it is the kind of builder code that survives A-01.
    uint256 constant CODE =
        52481953318147758714922692474298651411680570406918943369207711663525205699261;
    address constant WALLET = 0x00000000E348b85420B0BB42fd3dCC202634Ed68;

    function setUp() public {
        _deploy();
        _depositBoth(lp, 1_000 ether);
        _depositBoth(alice, 100 ether);
    }

    function test_A02_builderCommissionNotFullyCharged() public {
        (RiskParameters rp, ) = pp.getRiskParameters(CODE);
        assertEq(address(uint160(rp.feeRecipient())), WALLET, "mined wallet matches risk engine");
        assertEq(uint256(rp.protocolSplit()) + rp.builderSplit(), 9_000, "splits sum to 90%");

        TokenId id = _leg(_newId(), 0, 0, 0, 100, 2, 0);
        uint256 snap = vm.snapshotState();

        // 1) no builder code: whole commission is burned (goes to PLPs)
        uint256 supplyBefore = ct0.totalSupply();
        uint256 balBefore = ct0.balanceOf(alice);
        _mint(alice, id, 10 ether, _one(id), 0);
        uint256 paidNoCode = balBefore - ct0.balanceOf(alice);
        uint256 burnedNoCode = supplyBefore - ct0.totalSupply();
        console2.log("shares paid, no builder code     ", paidNoCode);
        console2.log("shares burned (to PLPs), no code ", burnedNoCode);

        vm.revertToState(snap);

        // 2) with builder code: only 90% leaves the user, nothing is burned
        supplyBefore = ct0.totalSupply();
        balBefore = ct0.balanceOf(alice);
        _mint(alice, id, 10 ether, _one(id), CODE);
        uint256 paidCode = balBefore - ct0.balanceOf(alice);
        uint256 toProtocol = ct0.balanceOf(address(re));
        uint256 toBuilder = ct0.balanceOf(WALLET);
        console2.log("shares paid, builder code        ", paidCode);
        console2.log("  -> risk engine (protocol)      ", toProtocol);
        console2.log("  -> builder wallet              ", toBuilder);
        console2.log("  -> burned (PLPs)               ", supplyBefore - ct0.totalSupply());

        assertEq(paidNoCode, burnedNoCode, "no-code: everything paid is burned");
        assertEq(paidCode, toProtocol + toBuilder, "code: paid == protocol + builder");
        assertEq(supplyBefore, ct0.totalSupply(), "code: nothing burned for PLPs");
        // the user pays ~10% less commission when a builder code is attached
        assertApproxEqRel(paidCode, (paidNoCode * 9) / 10, 0.001e18);
        assertGt(paidNoCode - paidCode, 0);

        // harm in numbers: the PLPs' 10% of the commission (should be burned for them) stays with the payer
        uint256 plpShouldGet = paidNoCode - (paidNoCode * 6_500) / 10_000 - (paidNoCode * 2_500) / 10_000;
        uint256 plpLoss = (paidNoCode - paidCode) - (supplyBefore - ct0.totalSupply());
        console2.log("PLP loss per mint, shares        ", plpLoss);
        console2.log("PLP loss per mint, token0 wei    ", ct0.convertToAssets(plpLoss));
        assertEq(plpLoss, plpShouldGet, "PLPs lose exactly 10% of the commission shares; the trader keeps them");
        assertEq(plpLoss * 10, paidNoCode, "loss == 1/10 of the full commission");
    }
}
