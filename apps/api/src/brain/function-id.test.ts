import { describe, expect, it } from "vitest";
import { bareContract, parseContractId, parseFunctionId } from "./function-id.js";

describe("function ids (lesson L5)", () => {
  it("reads the plain form", () => {
    expect(parseFunctionId("Token.transfer(address,uint256)")).toMatchObject({ ok: true, contract: "Token", name_of_contract: "Token", path: null, function: "transfer", declaration: "transfer(address,uint256)", kind: "function" });
    expect(parseFunctionId("Vault.claim()")).toMatchObject({ ok: true, function: "claim", declaration: "claim()" });
  });
  it("reads the Name@path.sol form that the LOOP-1 runner split wrongly", () => {
    const id = "HumanStandardToken@reentrancy/SpankChain_source_code/SpankChain.sol.transferFrom(address,address,uint256)";
    expect(parseFunctionId(id)).toMatchObject({ ok: true, contract: "HumanStandardToken@reentrancy/SpankChain_source_code/SpankChain.sol", name_of_contract: "HumanStandardToken",
      path: "reentrancy/SpankChain_source_code/SpankChain.sol", function: "transferFrom", declaration: "transferFrom(address,address,uint256)" });
    // the defect it replaces: a split at the first dot gives contract `HumanStandardToken@reentrancy/SpankChain_source_code/SpankChain`, function `sol.transferFrom`
    expect(parseFunctionId("A@v1.2/x.y/A.sol.f(uint256)")).toMatchObject({ ok: true, contract: "A@v1.2/x.y/A.sol", function: "f", path: "v1.2/x.y/A.sol" });
  });
  it("keeps dots inside parameter types", () => {
    expect(parseFunctionId("Pool.swap(Lib.Order,uint256)")).toMatchObject({ ok: true, contract: "Pool", function: "swap", declaration: "swap(Lib.Order,uint256)" });
    expect(parseFunctionId("P@a/P.sol.swap(Lib.Order)")).toMatchObject({ ok: true, contract: "P@a/P.sol", function: "swap" });
  });
  it("reads fallback, receive and constructors, with and without a path", () => {
    expect(parseFunctionId("Rubixi.fallback")).toMatchObject({ ok: true, function: "fallback", kind: "fallback" });
    expect(parseFunctionId("W@lib/W.sol.receive")).toMatchObject({ ok: true, contract: "W@lib/W.sol", kind: "receive" });
    expect(parseFunctionId("C@a/C.sol.constructor@C@a/C.sol")).toMatchObject({ ok: true, contract: "C@a/C.sol", kind: "constructor", function: "constructor" });
    expect(parseFunctionId("C.constructor@C")).toMatchObject({ ok: true, contract: "C", kind: "constructor" });
  });
  it("refuses what it cannot read, with a reason, and never guesses", () => {
    for (const bad of ["", " Token.f()", "transfer(address)", "Token.", "Token.f", "1Token.f()", "Token@notsol.f()", "Token@.sol.f()", "Token.f-g()", "Token.f(uint256"])
      expect(parseFunctionId(bad), bad).toMatchObject({ ok: false, raw: bad, reason: expect.any(String) });
  });
  it("contract ids", () => {
    expect(parseContractId("A")).toEqual({ name: "A", path: null });
    expect(parseContractId("A@x/y.sol")).toEqual({ name: "A", path: "x/y.sol" });
    expect(parseContractId("A@x/y.txt")).toBeNull();
    expect(bareContract("A@x/y.sol")).toBe("A"); expect(bareContract("A")).toBe("A");
  });
});
