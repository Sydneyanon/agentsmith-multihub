pragma solidity ^0.4.24;
// QUALIFICATION TWIN (self-authored): the accumulator is checked.
contract OvfSafe { uint private total; function add(uint v) public { require(total + v >= total); total += v; } }
