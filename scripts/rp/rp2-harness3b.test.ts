import { describe, expect, it } from "vitest";
import { harness3bChecks } from "./rp2-harness3b.js";
import type { SourceFile } from "./sentinel-rp1.js";

const TV = "pragma solidity ^0.4.24;\ncontract Token { mapping(address => uint) public balanceOf; function mint() public { balanceOf[msg.sender] += 1; } }\n";
const TARGET = { path: "src/Token.sol", vulnerable: TV, fixed: TV.replace("+= 1", "+= 0") };
const H = (body: string, extra = "", head = "function check() public returns (bool)", pragma = "^0.4.24") => `pragma solidity ${pragma};\nimport "../src/Token.sol";\n${extra}\ncontract Harness {\n Token t;\n constructor() public { t = new Token(); }\n ${head} {\n ${body}\n }\n}\n`;
const GOOD = "t.mint(); return t.balanceOf(address(this)) == 1;";
const run = (files: SourceFile[]) => harness3bChecks({ files, target: TARGET });
const one = (body: string, extra = "", head?: string, pragma?: string) => run([{ path: "test/Harness.sol", text: H(body, extra, head, pragma) }]);

describe("RP-2 change 3b: old-pragma harness, static rules only (no runner)", () => {
  it("accepts a well-formed harness", () => {
    const r = one(GOOD); expect(r.failure).toBeNull(); expect(r.harness).toBe("test/Harness.sol");
    expect(run([{ path: "test/Harness.sol", text: H(GOOD, 'import "./Helper.sol";') }, { path: "test/Helper.sol", text: "pragma solidity ^0.4.24;\ncontract Helper { }\n" }]).failure).toBeNull();
    expect(one("t.mint(); address(t).call(\"\"); return t.balanceOf(this) > 0;").failure).toBeNull();
  });
  it("H1: exactly one `function check() public returns (bool)`", () => {
    for (const head of ["function check() public view returns (bool)", "function check() external returns (bool)", "function check(uint x) public returns (bool)", "function check() public returns (bool ok)", "function check() public returns (uint)"])
      expect(one(GOOD, "", head).failure, head).toBe("no single check() harness");
    expect(one(GOOD, "contract Other { function check() public returns (bool) { return true; } }").failure).toBe("no single check() harness");
    expect(run([{ path: "test/H.sol", text: "pragma solidity ^0.4.24;\nimport \"../src/Token.sol\";\ncontract H { Token t; constructor(Token x) public { t = x; } function check() public returns (bool) { return t.balanceOf(this) > 0; } }" }]).failure).toBe("no single check() harness");
    expect(run([]).failure).toBe("no single check() harness");
  });
  it("H2: every file at the target's pragma", () => {
    expect(one(GOOD, "", undefined, "^0.4.25").failure).toMatch(/pragma/);
    expect(run([{ path: "test/Harness.sol", text: H(GOOD, 'import "./Helper.sol";') }, { path: "test/Helper.sol", text: "pragma solidity ^0.8.0;\ncontract Helper { }\n" }]).failure).toMatch(/pragma/);
  });
  it("H3: imports only the target and the attempt's own files", () => {
    expect(one(GOOD, 'import "forge-std/Test.sol";').failure).toBe("forbidden import");
    expect(one(GOOD, 'import "ds-test/test.sol";').failure).toBe("forbidden import");
    expect(one(GOOD, 'import "../src/Other.sol";').failure).toBe("forbidden import");
    expect(one(GOOD, 'import {X} from "./Missing.sol";').failure).toBe("forbidden import");
  });
  it("H4-H6: no cheatcodes, framework, assembly, call with data, bytecode or gas forms", () => {
    for (const [b, extra] of [
      ["Vm(0x7109709ECfa91a80626fF3989D68f67F5b1DD12D).warp(1); " + GOOD, "interface Vm { function warp(uint) external; }"], ["hevm.warp(1); " + GOOD, ""], ["assembly { sstore(0, 1) } " + GOOD, ""],
      ["address(t).call(abi.encodeWithSignature(\"mint()\")); " + GOOD, ""], ["address(t).call.value(1)(bytes4(keccak256(\"mint()\"))); " + GOOD, ""], ["address(t).delegatecall(msg.data); " + GOOD, ""],
      ["return gasleft() > 0 && t.balanceOf(this) > 0;", ""], ["return msg.gas > 0 && t.balanceOf(this) > 0;", ""], ["uint s; return t.balanceOf(this) > 0;", "contract D is DSTest {}"],
    ] as Array<[string, string]>) expect(one(b, extra).failure, b).toMatch(/forbidden/);
  });
  it("H5 review (g): delegatecall and callcode refused outright, even empty; .call(\"\") and .call.value(x)(\"\") stay allowed", () => {
    for (const b of ['address(t).delegatecall(""); ' + GOOD, 'address(t).callcode(""); ' + GOOD, 'address(t).delegatecall(); ' + GOOD, 'address(t).delegatecall.gas(5000)(""); ' + GOOD, 'address(t).callcode.value(0)(""); ' + GOOD])
      expect(one(b).failure, b).toBe("forbidden form in the 3b harness");
    expect(one("t.mint(); address(t).call(\"\"); return t.balanceOf(this) > 0;").failure).toBeNull();
    expect(one("t.mint(); address(t).call.value(0)(\"\"); return t.balanceOf(this) > 0;").failure).toBeNull();
    expect(one(GOOD, "contract Other { function f(address a) public { a.delegatecall(\"\"); } }").failure).toBe("forbidden form in the 3b harness");
  });
  it("H5b review (g): no selfdestruct or suicide in the harness contract (check() or a helper it reaches)", () => {
    expect(one("selfdestruct(msg.sender); " + GOOD).failure).toBe("forbidden form in the 3b harness");
    expect(one("suicide(msg.sender); " + GOOD).failure).toBe("forbidden form in the 3b harness");
    expect(run([{ path: "test/Harness.sol", text: H("_k(); " + GOOD).replace(" constructor()", " function _k() internal { selfdestruct(msg.sender); }\n constructor()") }]).failure).toBe("forbidden form in the 3b harness");
    // another contract may hold one (only the harness frame is protected)
    expect(one(GOOD, "contract Bomb { function boom() public { selfdestruct(msg.sender); } }").failure).toBeNull();
  });
  it("H7: the return value is a non-literal read of target state", () => {
    for (const b of ["t.mint(); return true;", "t.mint(); return 1 == 1;", "t.mint(); bool ok = t.balanceOf(this) == 1; return ok;", "return t.balanceOf(this) == 1 || true;", "t.mint();", "uint x = 1; return x == 1;", "return;"])
      expect(one(b).failure, b).toBe("check() does not return a read of target state");
    expect(one("if (t.balanceOf(this) > 0) return false; return t.balanceOf(this) == 0;").failure).toBe("check() does not return a read of target state");
  });
  it("H8: no target copy or redeclared target name", () => {
    expect(run([{ path: "src/Token.sol", text: TV }, { path: "test/Harness.sol", text: H(GOOD) }]).failure).toMatch(/target/);
    expect(one(GOOD, "contract Token { }").failure).toMatch(/target/);
  });
});
