// SPDX-License-Identifier: GPL-3.0-only
pragma solidity 0.8.9;
import "forge-std/Test.sol";
import "../contracts/MerkleResistor.sol";

contract Tok2 {
    mapping(address => uint) public balanceOf;
    mapping(address => mapping(address => uint)) public allowance;
    function mint(address a, uint v) external { balanceOf[a] += v; }
    function approve(address s, uint v) external returns (bool) { allowance[msg.sender][s] = v; return true; }
    function transfer(address to, uint v) external returns (bool) { balanceOf[msg.sender] -= v; balanceOf[to] += v; return true; }
    function transferFrom(address f, address to, uint v) external returns (bool) {
        allowance[f][msg.sender] -= v; balanceOf[f] -= v; balanceOf[to] += v; return true;
    }
}

contract Tip2Test is Test {
    function test_roundingReleasesTokensUpfrontDespiteZeroPct() public {
        vm.warp(1_700_000_000);
        MerkleResistor mr = new MerkleResistor();
        Tok2 t = new Tok2();
        address user = address(0xBEEF);
        uint minT = 100e6; uint maxT = 200e6; // 6-decimal token
        bytes32 leaf = keccak256(abi.encode(user, minT, maxT));
        t.mint(address(this), 1_000e6);
        t.approve(address(mr), type(uint).max);
        // pctUpFront = 0: nothing should be available at initialization
        mr.addMerkleTree(leaf, bytes32(0), 365 days, 730 days, 0, address(t), 1_000e6);
        vm.prank(user);
        mr.initialize(1, user, 365 days, minT, maxT, new bytes32[](0));
        uint got = t.balanceOf(user);
        emit log_named_uint("received at init with pctUpFront=0", got);
        assertGt(got, 5e6); // > 5 tokens (>5% of allocation) released immediately
    }
}
