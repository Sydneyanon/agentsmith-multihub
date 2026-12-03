import { describe, expect, it } from "vitest";
import { computeStructuralAnalysis } from "./pipeline.js";

// The same unguarded-initializer pattern once in production code and once in each kind of non-production file (as on Cap).
const body = (name: string, fn: string) => `// SPDX-License-Identifier: MIT\npragma solidity ^0.8.20;\ncontract ${name} {\n  address public admin;\n  function ${fn}() public {\n    admin = msg.sender;\n  }\n}\n`;
const SOURCES = [
  { path: "contracts/Vault.sol", text: body("Vault", "initialize") },
  { path: "test/VaultSetup.t.sol", text: body("VaultSetup", "setUp") },
  { path: "test/mocks/MockVault.sol", text: body("MockVault", "initialize") },
  { path: "archive/test/OldVault.t.sol", text: body("OldVault", "setUp") },
  { path: "script/Deploy.s.sol", text: body("Deploy", "setUp") },
];

describe("structural analysis: leads only in production code, every file still analysed as context", () => {
  it("keeps the production lead, excludes the four non-production ones by reason, and still models all five contracts", () => {
    const c = computeStructuralAnalysis(SOURCES);
    expect(c.findings.map((f) => f.file)).toEqual(["contracts/Vault.sol"]);
    expect(c.nonProductionExcluded).toEqual({ total: 4, byReason: { test_directory: 2, archived: 1, script: 1 } }); // the outermost directory names the reason
    expect(c.contracts).toBe(5);
    expect(c.protocolModel.components).toBe(5);
  });
  it("a repository of production code alone loses nothing", () => {
    const c = computeStructuralAnalysis([SOURCES[0]!]);
    expect(c.findings).toHaveLength(1); expect(c.nonProductionExcluded.total).toBe(0);
  });
});
