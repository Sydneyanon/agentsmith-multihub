// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import {TargetFunctions} from "./TargetFunctions.sol";
import {CryticAsserts} from "@chimera/CryticAsserts.sol";

contract CryticTester is TargetFunctions, CryticAsserts {
    constructor() payable { setup(); }
}
