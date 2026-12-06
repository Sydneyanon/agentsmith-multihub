import { describe, expect, it } from "vitest";
import { approxTokens, blank, defaultScope, relaxExactPragma, renderMap, renderWithinBudget, textFacts, textRoles, type ProjectMap } from "./map-lib.js";

const SRC = `// SPDX-License-Identifier: MIT
pragma solidity 0.8.13;

import "./IVault.sol";

/// a "vault" with { braces } in comments
contract Vault is Ownable, IVault {
    address public owner;
    mapping(address => uint256) public balances;
    uint256 public constant FEE = 10;
    IOracle oracle;
    address[] public users;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner {");
        _;
    }

    function deposit(uint256 amount) external payable {
        token.transferFrom(msg.sender, address(this), amount);
        balances[msg.sender] += amount;
        users.push(msg.sender);
    }

    function withdraw(uint256 amount) external {
        uint256 p = oracle.latestAnswer();
        balances[msg.sender] -= amount;
        (bool ok, ) = msg.sender.call{value: amount * p}("");
        require(ok);
    }

    function setOwner(address o) external onlyOwner {
        owner = o;
    }

    function sweep(address to) public {
        if (msg.sender != owner) revert();
        for (uint256 i = 0; i < users.length; i++) {
            unchecked { balances[users[i]] = 0; }
        }
        _mint(to, 1);
    }

    function _helper() internal view returns (uint256) {
        return balances[owner];
    }

    function peek() external view returns (uint256) { return FEE; }
}

interface IVault {
    function deposit(uint256 amount) external payable;
}
`;

describe("defaultScope", () => {
  it("keeps project sources and drops third-party, tests, mocks, scripts and interfaces", () => {
    expect(defaultScope(["src/A.sol", "src/interfaces/IA.sol", "lib/forge-std/src/Test.sol", "test/A.t.sol", "src/mocks/M.sol",
      "node_modules/@oz/x.sol", "script/D.s.sol", "contracts/B.sol", "contracts/test/T.sol", "README.md"]))
      .toEqual(["contracts/B.sol", "src/A.sol"]);
  });
});

describe("relaxExactPragma", () => {
  it("turns an exact pragma into a caret pragma on the same line", () => {
    const r = relaxExactPragma(SRC)!;
    expect(r).toContain("pragma solidity ^0.8.13;");
    expect(r.split("\n").length).toBe(SRC.split("\n").length);
    expect(relaxExactPragma("pragma solidity =0.8.7;\n")).toBe("pragma solidity ^0.8.7;\n");
  });
  it("leaves ranges alone", () => {
    expect(relaxExactPragma("pragma solidity ^0.8.0;\n")).toBeNull();
    expect(relaxExactPragma("pragma solidity >=0.6.0 <0.9.0;\n")).toBeNull();
  });
});

describe("blank", () => {
  it("blanks comments and strings without moving lines", () => {
    const b = blank(SRC);
    expect(b.split("\n").length).toBe(SRC.split("\n").length);
    expect(b).not.toContain("braces");
    expect(b).not.toContain("not owner {");
    expect(b.length).toBe(SRC.length);
  });
});

describe("textFacts (the compile-failure fallback)", () => {
  const cs = textFacts("src/Vault.sol", SRC);
  const v = cs.find((c) => c.name === "Vault")!;
  const fn = (n: string) => v.functions.find((f) => f.sig.startsWith(`${n}(`))!;
  it("finds contracts, kinds, inheritance and lines", () => {
    expect(cs.map((c) => [c.name, c.kind])).toEqual([["Vault", "contract"], ["IVault", "interface"]]);
    expect(v.inherits).toEqual(["Ownable", "IVault"]);
    expect(v.lines![0]).toBe(7);
    expect(v.fidelity).toBe("text");
  });
  it("reads state and modifiers", () => {
    expect(v.state.some((s) => s.includes("balances"))).toBe(true);
    expect(v.modifiers.map((m) => m.name)).toEqual(["onlyOwner"]);
    expect(v.modifiers[0]!.checks[0]).toContain("msg.sender == owner");
  });
  it("reads who can call each entry point", () => {
    expect(fn("deposit").caller).toBe("anyone");
    expect(fn("setOwner").caller).toBe("modifier onlyOwner");
    expect(fn("sweep").caller).toContain("msg.sender != owner");
    expect(fn("_helper").caller).toBeNull();
  });
  it("reads writes, calls, value moves, price reads, loops, unchecked", () => {
    expect(fn("deposit").writes).toEqual(["balances", "users"]);
    expect(fn("deposit").moves!.join()).toContain("token.transferFrom");
    expect(fn("withdraw").moves!.join()).toContain("ETH:");
    expect(fn("withdraw").prices!.join()).toContain("oracle.latestAnswer");
    expect(fn("setOwner").writes).toEqual(["owner"]);
    expect(fn("sweep").loops!.join()).toContain("users.length");
    expect(fn("sweep").unchecked).toBe(1);
    expect(fn("sweep").moves!.join()).toContain("_mint");
    expect(fn("peek").mutability).toBe("view");
    expect(fn("deposit").sig).toBe("deposit(uint256)");
    expect(fn("deposit").lines).toEqual([19, 23]);
  });
  it("derives roles from identical caller checks", () => {
    const roles = textRoles(cs);
    expect(roles.map((r) => r.guard)).toContain("modifier onlyOwner");
    expect(roles.find((r) => r.guard === "modifier onlyOwner")!.writes).toEqual(["owner"]);
  });
});

describe("renderMap", () => {
  const m: ProjectMap = { schema: "agentsmith-scout-map/1", project: "demo", fidelity: "text",
    files: [{ path: "src/Vault.sol", lines: 57, contracts: ["Vault", "IVault"], fidelity: "text", note: "compile_error" }],
    contracts: textFacts("src/Vault.sol", SRC), roles: [], compile: [], tools: { slither: "0.11.3" }, truncated: [] };
  m.roles = textRoles(m.contracts);
  const md = renderMap(m);
  it("says it holds facts only and shows fidelity", () => {
    expect(md).toContain("FACTS ONLY");
    expect(md).toContain("| src/Vault.sol | 57 | Vault, IVault | text (compile_error) |");
  });
  it("lists entry points with who/writes/moves and keeps views short", () => {
    expect(md).toMatch(/- deposit\(uint256\) L19-23 payable \| who: anyone \| writes: balances, users/);
    expect(md).toContain("views: peek");
    expect(md).toContain("## Privileged roles");
    expect(md.slice(md.indexOf("## Files"))).not.toMatch(/\b(bug|vulnerab|exploit)/i); // facts only below the header
  });
  it("summarises instead of cutting when over budget", () => {
    const r = renderWithinBudget(m, 10);
    expect(r.level).toBe(3);
    expect(approxTokens(renderMap(m, 3))).toBeLessThanOrEqual(approxTokens(renderMap(m, 0)));
    expect(renderWithinBudget(m).level).toBe(0);
  });
});
