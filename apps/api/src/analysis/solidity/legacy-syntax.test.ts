import { describe, expect, it } from "vitest";
import { computeStructuralAnalysis } from "./pipeline.js";
import { buildProtocolModel } from "./protocol-model.js";

/**
 * Regression (real code: crytic/not-so-smart-contracts at 020dbdb, docs/research-runs/local-real-run-1): pre-0.5 Solidity was reported as
 * 33 "call to unresolved function" coverage gaps that are not calls at all: events emitted with the pre-0.4.21 call syntax (no `emit`,
 * including events declared in a base contract), struct values built with call syntax, and the old aliases sha3 (keccak256) and byte
 * (bytes1). They must not count as unmodelled calls, and a real unresolved call must still be reported.
 */
const BASE = `pragma solidity ^0.4.11;
contract WalletEvents { event Deposit(address _from, uint value); }
`;
const LEGACY = `pragma solidity ^0.4.11;
import "./WalletEvents.sol";
struct Loose { uint a; }
contract Wallet is WalletEvents {
  event Transfer(address indexed from, address indexed to, uint value);
  struct Player { address addr; uint payout; }
  Player[] players;
  mapping(address => uint) balances;
  function () payable { if (msg.value > 0) Deposit(msg.sender, msg.value); }
  function transfer(address to, uint v) returns (bool) {
    balances[msg.sender] -= v; balances[to] += v;
    Transfer(msg.sender, to, v);
    return true;
  }
  function join() payable { players.push(Player(msg.sender, msg.value)); Loose memory l = Loose(1); }
  function hash(bytes32 x) constant returns (bytes32) { byte b = byte(x); return sha3(x, b); }
  function other() { notDefinedAnywhere(1); }
}
`;
const sources = [{ path: "WalletEvents.sol", text: BASE }, { path: "Wallet.sol", text: LEGACY }];

describe("legacy Solidity call syntax is not reported as unresolved calls", () => {
  it("events without emit (own and inherited), struct values, sha3 and byte are understood; a real unresolved call still is not", () => {
    const { model } = buildProtocolModel(sources);
    const unresolved = model.unknowns.map((u) => u.what).filter((w) => w.startsWith("call to unresolved function"));
    expect(unresolved).toEqual(["call to unresolved function notDefinedAnywhere"]);
  });
  it("the analysis of such a file still runs and cites the file", () => {
    const c = computeStructuralAnalysis(sources);
    expect(c.problems).toEqual([]);
    expect(c.contracts).toBeGreaterThanOrEqual(2);
  });
});
