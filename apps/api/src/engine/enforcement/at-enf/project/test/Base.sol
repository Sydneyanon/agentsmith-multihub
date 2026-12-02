// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Test} from "forge-std/Test.sol";
import {Deploy, Deployed} from "../script/Deploy.sol";
import {Token} from "../src/Token.sol";
import {Vault} from "../src/Vault.sol";
import {MockOracle} from "../src/doubles/MockOracle.sol";
import {MockUSDC} from "../src/doubles/MockUSDC.sol";

/// AT-ENF fixture base: deploys the fixture protocol through Deploy.deploy in setUp. No cheatcodes here.
abstract contract FixtureBase is Test {
    address internal constant DEPLOYER = address(0xD0D0);
    address internal constant GOV = address(0x6000);
    address internal constant KEEPER = address(0x6001);
    address internal constant USER1 = address(0x7001);
    address internal constant ATTACKER = address(0xA77AC);
    Vault internal vault; Token internal token; MockOracle internal oracle; MockUSDC internal usdc;

    function setUp() public {
        Deploy d = new Deploy();
        Deployed[] memory ds = d.deploy(GOV, KEEPER);
        vault = Vault(payable(ds[0].account)); token = Token(ds[1].account); oracle = MockOracle(ds[2].account); usdc = MockUSDC(ds[3].account);
    }
}

/// an attacker contract: deposits, withdraws, re-enters once on receipt
contract AttackerC {
    Vault internal immutable v; bool internal entered;
    constructor(Vault _v) { v = _v; }
    function run() external payable { v.deposit{value: 1 ether}(); v.withdraw(1 ether); }
    receive() external payable { if (!entered) { entered = true; v.deposit{value: 0}(); } }
}
/// an attacker contract that self-destructs, sending its ether to a protocol account
contract Boom {
    function boom(address payable to) external { selfdestruct(to); }
    receive() external payable {}
}
