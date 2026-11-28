pragma solidity ^0.4.24;
// QUALIFICATION FIXTURE (self-authored): an unchecked accumulator.
contract OvfVuln { uint private total; function add(uint v) public { total += v; } }
