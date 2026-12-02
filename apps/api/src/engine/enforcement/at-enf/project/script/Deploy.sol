// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;

import {Token} from "../src/Token.sol";
import {Vault} from "../src/Vault.sol";
import {MockOracle} from "../src/doubles/MockOracle.sol";
import {MockUSDC} from "../src/doubles/MockUSDC.sol";

struct Deployed { string name; address account; string kind; }

/// AT-ENF fixture: the §2.5 packaging contract's Deploy (no cheatcodes, no environment, no files).
contract Deploy {
    function deploy(address governance, address keeper) external returns (Deployed[] memory d) {
        keeper;
        MockOracle oracle = new MockOracle();
        MockUSDC usdc = new MockUSDC();
        Token token = new Token();
        Vault vault = new Vault(governance, token, usdc, oracle);
        token.setMinter(address(vault));
        usdc.mint(governance, 1e12);
        d = new Deployed[](4);
        d[0] = Deployed("Vault", address(vault), "protocol");
        d[1] = Deployed("Token", address(token), "protocol");
        d[2] = Deployed("MockOracle", address(oracle), "double");
        d[3] = Deployed("MockUSDC", address(usdc), "double");
    }
}
