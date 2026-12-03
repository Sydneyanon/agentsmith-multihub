// SYNTHETIC twin for lesson L2: a pause flag declared in a base, written by an open setter, read by the child. Inheritance must not
// suppress a real question. Expected: v1 and v2 both ask Vault.claim <- Vault.setPaused.
pragma solidity ^0.8.0;
contract Pausable { bool public paused; function setPaused(bool p) external { paused = p; } }
contract Vault is Pausable { uint256 public claimed; function claim() external { require(!paused, "paused"); claimed += 1; } }
