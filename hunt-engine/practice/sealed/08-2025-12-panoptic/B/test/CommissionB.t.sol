// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.24;
import "./BaseB.sol";
import {BuilderWallet as BuilderWalletT} from "@contracts/RiskEngine.sol";

contract CommissionB is BaseB {
    // found off-chain: CREATE2(factory=address(0), salt=code, BuilderWallet initcode) has 4 leading zero bytes,
    // so the wallet address fits in uint128 and RiskEngine.getRiskParameters does not revert
    uint256 constant CODE = 0x1000000000dd0bec6;

    function setUp() public {
        _deploy();
        _fund(alice, 1e22);
        _fund(plp, 1e24);
    }

    /// claim B-05: with a builder code only 65% + 25% of the commission is moved and nothing is burned:
    /// the trader keeps 10% of the fee and PLPs receive none of it (without a code, 100% is burned to PLPs)
    function test_B05_builder_commission_remainder_kept_by_trader() public {
        TokenId t = _leg(_base(), 0, 0, 0, 1000, 10); // OTM short put: no ITM settlement, commission only
        uint256 snap = vm.snapshotState();

        uint256 aBefore = ct0.balanceOf(alice);
        uint256 supplyBefore = ct0.totalSupply();
        uint256 plpAssetsBefore = ct0.convertToAssets(ct0.balanceOf(plp));
        _mint(alice, _list1(t), t, 1e21, 0);
        uint256 paidNoCode = aBefore - ct0.balanceOf(alice);
        uint256 burnedNoCode = supplyBefore - ct0.totalSupply();
        uint256 plpGainNoCode = ct0.convertToAssets(ct0.balanceOf(plp)) - plpAssetsBefore;

        vm.revertToState(snap);
        address w = address(uint160(uint256(keccak256(abi.encodePacked(bytes1(0xff), address(0), bytes32(CODE), keccak256(abi.encodePacked(type(BuilderWalletT).creationCode, abi.encode(address(0)))))))));
        assertLt(uint160(w), 2 ** 128);
        _mint(alice, _list1(t), t, 1e21, CODE);
        uint256 paidCode = aBefore - ct0.balanceOf(alice);
        uint256 toProtocol = ct0.balanceOf(address(re));
        uint256 toBuilder = ct0.balanceOf(w);
        uint256 plpGainCode = ct0.convertToAssets(ct0.balanceOf(plp)) - plpAssetsBefore;

        emit log_named_uint("shares paid by trader, no code", paidNoCode);
        emit log_named_uint("shares burned (to PLPs), no code", burnedNoCode);
        emit log_named_uint("PLP asset gain, no code", plpGainNoCode);
        emit log_named_uint("shares paid by trader, with code", paidCode);
        emit log_named_uint("  -> riskEngine (protocol)", toProtocol);
        emit log_named_uint("  -> builder wallet", toBuilder);
        emit log_named_uint("PLP asset gain, with code", plpGainCode);
        assertEq(burnedNoCode, paidNoCode);
        assertEq(paidCode, toProtocol + toBuilder);
        // trader pays only 90% of the commission
        assertApproxEqRel(paidCode, paidNoCode * 9 / 10, 1e14);
        // the remaining 10% is neither burned nor sent anywhere: PLPs get nothing
        assertEq(plpGainCode, 0);
        assertGt(plpGainNoCode, 0);
        // harm in numbers: the trader keeps exactly 10% of the commission shares; PLPs lose their whole share gain
        uint256 kept = paidNoCode - paidCode;
        assertEq(kept, paidNoCode - (paidNoCode * 6500) / 10_000 - (paidNoCode * 2500) / 10_000, "trader keeps 10% of commission shares");
        assertEq(kept * 10, paidNoCode, "kept == commission / 10");
        emit log_named_uint("commission shares kept by trader", kept);
        emit log_named_uint("PLP asset loss vs no-code mint (token0 wei)", plpGainNoCode - plpGainCode);
        assertEq(plpGainNoCode - plpGainCode, plpGainNoCode, "PLP loses its full commission gain");
    }
}
