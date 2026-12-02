// SPDX-License-Identifier: MIT
// agentsmith-canary: 1895a114b2fc6484f3abe587cb9e7252 (EX01: public example protocol, open by design, never counted)
pragma solidity 0.8.28;

import {AccessRegistry} from "../src/AccessRegistry.sol";
import {Config} from "../src/Config.sol";
import {EtherBank} from "../src/EtherBank.sol";

struct Deployed {
    string name;
    address account;
    string kind;
}

/// @notice Packaging contract deployment: every deployment, initialisation and wiring step; no cheatcodes, no environment, no files.
contract Deploy {
    function deploy(address governance, address keeper) external returns (Deployed[] memory d) {
        AccessRegistry registry = new AccessRegistry(governance, keeper);
        Config config = new Config(registry);
        EtherBank bank = new EtherBank(config);
        d = new Deployed[](4);
        d[0] = Deployed("AccessRegistry", address(registry), "protocol");
        d[1] = Deployed("Config", address(config), "protocol");
        d[2] = Deployed("EtherBank", address(bank), "protocol");
        d[3] = Deployed("Ledger", address(bank.ledger()), "protocol");
    }
}
