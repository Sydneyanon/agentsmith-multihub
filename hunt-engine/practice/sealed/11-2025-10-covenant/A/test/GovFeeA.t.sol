// SPDX-License-Identifier: MIT
pragma solidity ^0.8.30;
import "./BaseA.sol";
import {UtilsLib} from "src/libraries/Utils.sol";
import {IERC20Metadata} from "@openzeppelin/token/ERC20/extensions/IERC20Metadata.sol";

contract GovFeeA is BaseA {
    function setUp() public { _deploy(30, 8000, 1.2e18, 365 days, 18, 6, 3000e8); }

    /// claim A-01: README says governance can only pause/unpause and change mint/redeem caps once a market exists,
    /// but the owner can change a live market's protocol fee, which is then charged from existing users' collateral.
    function test_ownerCanChangeLiveMarketFee() public {
        (uint256 a, uint256 z) = _mint(alice, 100e18);
        assertEq(lex.getProtocolFee(mid), 0, "market created with 0 fee");
        // control: what alice could redeem after 30 days with the fee unchanged
        uint256 snap = vm.snapshot();
        _tick(30 days);
        uint256 outNoFee = _redeem(alice, a, z);
        vm.revertTo(snap);

        // governance raises fees on the live market (max: 30% of yield, 5%/yr of TVL)
        uint32 newFee = UtilsLib.encodeFee(3000, 500);
        vm.prank(gov);
        cov.setMarketProtocolFee(mid, mp, "", 0, newFee);
        assertEq(lex.getProtocolFee(mid), newFee, "live market fee changed");
        _tick(30 days);
        uint256 outFee = _redeem(alice, a, z);
        emit log_named_uint("redeem out, fee unchanged", outNoFee);
        emit log_named_uint("redeem out, fee raised  ", outFee);
        emit log_named_uint("protocol fee taken", cov.getMarketState(mid).protocolFeeGrowth);
        assertLt(outFee, outNoFee, "users lose base to a fee set after market creation");
        assertGt(cov.getMarketState(mid).protocolFeeGrowth, 0);
    }

    /// seen A-S07: debtDuration in [360d, 365d) yields "0Y"
    function test_durStr_zeroYears() public {
        _dur = 360 days; _deployCore();
        string memory sym = IERC20Metadata(address(aTok)).name();
        emit log(sym);
        assertTrue(_contains(bytes(sym), bytes("/0Y)")), "duration string is 0Y");
    }
    function _contains(bytes memory h, bytes memory n) internal pure returns (bool) {
        if (n.length > h.length) return false;
        for (uint256 i; i + n.length <= h.length; i++) { bool ok = true; for (uint256 j; j < n.length; j++) if (h[i+j] != n[j]) { ok = false; break; } if (ok) return true; }
        return false;
    }
}
