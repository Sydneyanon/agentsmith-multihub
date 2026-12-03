import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { describeInventory, inventoryRepository, isProductionTarget, nonProductionReason } from "./target-eligibility.js";

const tree = (name: string): string[] => JSON.parse(readFileSync(join(__dirname, "fixtures", `tree-${name}.json`), "utf8")).paths;

/**
 * Regression baseline (owner decision 2026-12-03): the first production Cap run (cap-labs-dev/cap-contracts @ 695c828) stored 13 leads;
 * 12 targeted test, mock or archived files, 1 targeted production code (and was refuted by the challenge stage); 0 were validated.
 * These are the 13 target files exactly as that run recorded them.
 */
const CAP_LEAD_TARGETS = [
  "test/mocks/MockNetworkMiddleware.sol", "test/ico/IcoSetup.sol", "archive/test/ChainlinkPoR.manual.sol", "test/lens/DashboardLens.t.sol",
  "test/manual/GelatoInterestHarvester.manual.sol", "test/manual/GelatoSweeper.manual.sol", "test/manual/Harvest.manual.sol",
  "test/vault/libraries/MinterLogic.t.sol", "archive/test/PreMainnetVault.t.sol", "archive/test/zap/SafeOFTLzComposer.t.sol",
  "test/ico/StabledropTest.t.sol", "archive/test/zap/ZapOFTComposer.t.sol",
  "contracts/fractionalReserve/TokenHolderFactory.sol",
];

describe("lead target eligibility: production code only, everything else stays context", () => {
  it("Cap's 13 original leads: the 12 in tests, mocks and archives are excluded, the production one stays", () => {
    const excluded = CAP_LEAD_TARGETS.filter((p) => !isProductionTarget(p));
    expect(excluded).toHaveLength(12);
    expect(CAP_LEAD_TARGETS.filter(isProductionTarget)).toEqual(["contracts/fractionalReserve/TokenHolderFactory.sol"]);
  });

  it("every production contract of Cap stays eligible; only its tests, mocks, scripts and archives are not", () => {
    const sol = tree("cap-labs-dev_cap-contracts").filter((p) => p.endsWith(".sol"));
    const production = sol.filter((p) => p.startsWith("contracts/"));
    expect(production.length).toBeGreaterThan(100);
    expect(production.filter((p) => !isProductionTarget(p))).toEqual(production.filter((p) => /\/mocks?\//i.test(p) || /(^|\/)Mock[A-Z0-9_]|Mock\.sol$/.test(p)));
    for (const p of sol.filter((x) => /^(test|archive|script)\//.test(x))) expect(isProductionTarget(p), p).toBe(false);
  });

  it("names the reason, matches directory names whole, and keeps look-alike production paths eligible", () => {
    expect(nonProductionReason("test/Vault.sol")).toBe("test_directory");
    expect(nonProductionReason("src/mocks/ERC20.sol")).toBe("mock");
    expect(nonProductionReason("archive/v1/Vault.sol")).toBe("archived");
    expect(nonProductionReason("script/Deploy.s.sol")).toBe("script");
    expect(nonProductionReason("src/Vault.t.sol")).toBe("test_file");
    expect(nonProductionReason("src/Deploy.s.sol")).toBe("script_file");
    expect(nonProductionReason("src/MockOracle.sol")).toBe("mock_file");
    expect(nonProductionReason("src/OracleMock.sol")).toBe("mock_file");
    expect(nonProductionReason("src/VaultTest.sol")).toBe("test_file");
    expect(nonProductionReason("certora/harness/VaultHarness.sol")).toBe("formal_harness");
    for (const p of ["contracts/Vault.sol", "src/testnet/Bridge.sol", "contracts/Attestation.sol", "contracts/Latest.sol", "contracts/Mockingbird.sol",
      "contracts/legacy/V1Pool.sol", "contracts/deprecated/OldRouter.sol", "src/scripted/Executor.sol", "contracts/Contest.sol", "src/invariants/Checks.sol"]) {
      expect(nonProductionReason(p), p).toBeNull();
    }
  });
});

describe("repository inventory: contract repositories vs audit-report repositories", () => {
  it("1inch/1inch-audits (rejected mapping): 160 PDF audit reports and no contract source", () => {
    const i = inventoryRepository(tree("1inch_1inch-audits"));
    expect(i).toMatchObject({ kind: "audit_reports_only", productionSources: 0, analysedSources: 0 });
    expect(i.reports).toBeGreaterThanOrEqual(160);
    expect(describeInventory(i)).toContain("an audit-report repository with no deployable contract source");
  });

  it("flyingtulipdotcom/security (rejected mapping): a README and a known-issues list, no contract source", () => {
    const i = inventoryRepository(tree("flyingtulipdotcom_security"));
    expect(i).toMatchObject({ kind: "no_contract_source", productionSources: 0, files: 3 });
    expect(describeInventory(i)).toContain("no supported contract source");
  });

  it("cap-labs-dev/cap-contracts: a contract repository, with its non-production sources counted by reason", () => {
    const i = inventoryRepository(tree("cap-labs-dev_cap-contracts"));
    expect(i.kind).toBe("contract_repository");
    expect(i.productionSources).toBeGreaterThan(100);
    expect(i.productionSources + Object.values(i.nonProduction).reduce((a, b) => a + b, 0)).toBe(i.analysedSources);
    expect(i.nonProduction.test_directory).toBeGreaterThan(0);
  });

  it("a repository whose only Solidity is tests or scripts is not a contract repository", () => {
    expect(inventoryRepository(["test/Vault.t.sol", "script/Deploy.s.sol", "README.md"]).kind).toBe("non_production_contracts_only");
    expect(inventoryRepository(["src/Vault.vy", "README.md"])).toMatchObject({ kind: "no_contract_source", contractSources: 1, analysedSources: 0 });
  });
});
