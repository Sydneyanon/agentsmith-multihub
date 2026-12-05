import { describe, expect, it } from "vitest";
import { analyzeCandidate, hookFindings } from "./reentrancy-hook.js";
import { ProgramIndex } from "../index.js";

// Development snippets written for the candidate's own tests (not the frozen SK-reentrancy-1 fixtures, which are run once, graded).
const vault = (order: "after" | "before", lock = false, hook = true) => `
pragma solidity ^0.8.20;
interface IERC721Receiver { function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4); }
contract Tickets {
  mapping(uint256 => address) public ownerOf; uint256 public issued; uint256 public prizePool;
  uint256 private _s = 1;
  modifier guard() { require(_s == 1); _s = 2; _; _s = 1; }
  function buy(address to, uint256 id) external payable ${lock ? "guard" : ""} {
    prizePool += msg.value;
    ${order === "before" ? "issued += 1;" : ""}
    ownerOf[id] = to;
    ${hook ? "require(IERC721Receiver(to).onERC721Received(msg.sender, address(0), id, \"\") == IERC721Receiver.onERC721Received.selector);" : ""}
    ${order === "after" ? "issued += 1;" : ""}
  }
  function claim(uint256 id) external {
    require(ownerOf[id] == msg.sender);
    uint256 share = prizePool / issued;
    prizePool -= share;
    payable(msg.sender).transfer(share);
  }
}`;
const run = (src: string) => hookFindings(new ProgramIndex([{ path: "T.sol", text: src }]));

describe("SK-reentrancy-1 candidate: token-hook cross-function reentrancy", () => {
  it("fires at the hook call when state another entry point reads is written after the hook", () => {
    const f = run(vault("after"));
    expect(f.map((x) => [x.function, x.detail.writtenVariable, x.detail.readBy])).toEqual([["buy", "issued", "claim"]]);
  });
  it("is silent when the state is written before the hook, when a lock is held, and when there is no hook", () => {
    expect(run(vault("before"))).toEqual([]);
    expect(run(vault("after", true))).toEqual([]);
    expect(run(vault("after", false, false))).toEqual([]);
  });
  it("is silent when the only reader of the late-written state is a view function", () => {
    const src = vault("after").replace("function claim(uint256 id) external {", "function quote() external view returns (uint256) { return prizePool / issued; }\n  function claimX(uint256 id) external {").replace("uint256 share = prizePool / issued;", "uint256 share = prizePool / 2;");
    expect(run(src)).toEqual([]);
  });
  it("the candidate keeps every incumbent finding", () => {
    const src = `pragma solidity ^0.8.20; contract B { mapping(address=>uint) bal; function w() external { uint a = bal[msg.sender]; (bool ok,) = msg.sender.call{value:a}(""); require(ok); bal[msg.sender] = 0; } }`;
    expect(analyzeCandidate([{ path: "B.sol", text: src }]).findings.some((f) => f.class === "reentrancy" && f.function === "w")).toBe(true);
  });
});
