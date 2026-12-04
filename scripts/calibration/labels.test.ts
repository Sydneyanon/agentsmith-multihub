import { describe, expect, it } from "vitest";
import { functionAt, smartbugsLines, stripNonCode } from "./labels.js";

const SRC = `pragma solidity ^0.4.24;
contract A {
    address owner; // { not a brace
    string s = "}";
    modifier only { require(msg.sender == owner); _; }
    function A() public { owner = msg.sender; }
    // <yes> <report> ACCESS_CONTROL
    function changeOwner(address o)
        public
    {
        owner = o;
    }
    function () payable { }
}
interface I { function f() external; }
`;

describe("labelled locations (CLAUDE-BRIEF N-11)", () => {
  it("reads SmartBugs' labelled lines", () => {
    expect(smartbugsLines("DASP category `access_control` at line(s) 31, 38.")).toEqual([31, 38]);
    expect(smartbugsLines("no label")).toBeNull();
  });
  it("finds the enclosing function from its header line to its closing brace, ignoring braces in comments and strings", () => {
    expect(stripNonCode(SRC).split("\n")).toHaveLength(SRC.split("\n").length);
    expect(functionAt(SRC, 3)).toBeNull();          // a state variable
    expect(functionAt(SRC, 5)).toBe("only");
    expect(functionAt(SRC, 6)).toBe("A");           // an old-style constructor keeps its name
    expect(functionAt(SRC, 8)).toBe("changeOwner"); // the header line itself
    expect(functionAt(SRC, 11)).toBe("changeOwner");
    expect(functionAt(SRC, 13)).toBe("fallback");
    expect(functionAt(SRC, 15)).toBeNull();         // a declaration without a body
  });
});
