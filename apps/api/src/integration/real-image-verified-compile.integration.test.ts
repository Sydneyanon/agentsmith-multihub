import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import "../engine/tools/tool-host/register.js"; // enables sandboxed tool execution in this (non-production) process
import { runForgeTest } from "../engine/tools/foundry.js";
import { runSlither } from "../engine/tools/slither.js";
import { compileTarget } from "../engine/reproduction/run-template.js";
import { selectorsOfAbi, validateFacetSelectors, type UsxDeploymentRecipe } from "../research-deployment-recipe-schema.js";
import { verifiedTools, type VerifiedTools } from "../engine/tools/tools-image.js";
import { forgeCompileForSnapshot } from "../engine/reproduction/forge-compile.js";
import { verifiedCompileForSnapshot } from "../engine/verified-compile.js";
import { CompileContextError, recordCompileProfileForSnapshot } from "../research-compile-context.js";
import type { CompileProfile } from "../research-compile-profiles.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * M3 REAL-EXECUTION verification (increments C+D). Runs ONLY where a lock-verified tools image is present (AGENTSMITH_TOOLS_ROOT). It
 * records a compile profile for a snapshot, loads it through the shared verified loader, and drives the EXISTING forge and Slither
 * integrations against the REAL pinned binaries in the sandbox — proving the recorded solc/settings/remappings are what the compiler
 * actually receives, with no pragma fallback, and that every failure mode is explicit.
 */
vi.setConfig({ testTimeout: 180_000, hookTimeout: 180_000 });
const tools = verifiedTools(process.env);
const haveImage = !skipIntegration && tools.ok;
const IMG = tools.ok ? tools : (null as unknown as VerifiedTools);
// Pin solc 0.8.28 (installed in the lock image); via-IR on, optimizer 200, evm paris, plus a forge-std implicit remapping.
const FOUNDRY = `[profile.default]
solc = "0.8.28"
via_ir = true
optimizer = true
optimizer_runs = 200
evm_version = "paris"
`;
const VAULT = `// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
contract Vault { uint256 public x; function set(uint256 v) external { x = v; } }
`;
// A forge test whose pragma is a RANGE (^0.8.0): if forge used pragma-derivation it could pick any 0.8.x; the profile pins 0.8.28.
const REPRO = `// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;
import "forge-std/Test.sol";
import "../src/Vault.sol";
contract ReproTest is Test { function test_set() public { Vault v = new Vault(); v.set(7); assertEq(v.x(), 7); } }
`;

describe.skipIf(!haveImage)("M3 real-execution: forge + Slither compile from the verified profile (REAL pinned tools)", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); fx = new ResearchFixture(db); });
  afterEach(async () => { await db?.drop(); });

  async function sealAndRecord(foundry = FOUNDRY, vault = VAULT) {
    const s = await fx.sealedSnapshot({ "foundry.toml": foundry, "src/Vault.sol": vault });
    await recordCompileProfileForSnapshot(db.pool, s.snapshotId, { foundryToml: foundry, implicitRemappings: ["forge-std/=lib/forge-std/src/"] });
    return s.snapshotId;
  }

  it("REAL forge: compiles the harness with the recorded solc 0.8.28 + via-IR/optimizer/evm; verified provenance", async () => {
    const snapshotId = await sealAndRecord();
    const fc = await forgeCompileForSnapshot(db.pool, { snapshotId }, IMG);
    expect(fc.solcBin).toBe(IMG.solc.get("0.8.28")); // recorded version -> the image's verified binary
    const run = await runForgeTest({
      files: [{ path: "src/Vault.sol", content: Buffer.from(VAULT) }],
      test: { files: [{ path: "test/Repro.t.sol", content: Buffer.from(REPRO) }], matchTest: "test_set" },
      forgeBin: "", solcBin: "", image: IMG, compile: { profile: fc.profile },
    });
    expect(run.ok).toBe(true);
    if (!run.ok) return;
    expect(run.verified).toBe(true); // ran the lock-verified forge + solc
    expect(run.version).toBe("1.5.1");
    expect(run.results.some((r) => r.test.includes("test_set") && r.passed)).toBe(true);
    // provenance: the solc recorded in the run is exactly the profile's 0.8.28 (auto_detect_solc=false forces the given binary)
    expect(run.manifest.find((m) => m.name === "solc")?.version).toBe("0.8.28");
    expect(run.manifest.find((m) => m.name === "forge")?.version).toBe("1.5.1");
  });

  it("REAL Slither: analyses with the recorded solc 0.8.28 for every file — no per-file pragma selection, no fallback; verified", async () => {
    const snapshotId = await sealAndRecord();
    const vc = await verifiedCompileForSnapshot(db.pool, { snapshotId }, IMG);
    const r = await runSlither({ files: [{ path: "src/Vault.sol", content: Buffer.from(VAULT) }], slitherBin: "", solcBin: "", image: IMG, compile: { profile: vc.profile } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.verified).toBe(true);
    expect(r.version).toBe("0.11.3");
    expect(r.solcVersion).toBe("0.8.28"); // one recorded solc, not derived from the file pragma
    expect(r.compilations?.every((c) => c.solc === "0.8.28")).toBe(true);
    // the arguments carry the recorded solc (masked) — proof the recorded version reached the compiler invocation
    expect(r.args.some((a) => a.includes("<solc 0.8.28>"))).toBe(true);
  });

  it("REAL compileTarget (M3-E): compiles the target with the recorded solc 0.8.28 and the profile's via-IR/optimizer/evm flags", async () => {
    const viaIr: CompileProfile = { solc_version: "0.8.28", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris", remappings: [] };
    const files = [{ path: "src/Vault.sol", content: Buffer.from(VAULT) }];
    const a = await compileTarget({ files, path: "src/Vault.sol", contract: "Vault", image: IMG, context: { dependencyFiles: [], remappings: [], profile: viaIr } });
    expect(a.ok).toBe(true);
    if (!a.ok) return;
    expect(a.solc).toBe("0.8.28"); // the recorded solc, not a pragma pick
    expect(a.bytecode.length).toBeGreaterThan(0);
    // the real solc invocation carried the profile's flags (deployed build profile), proven by the recorded argv
    for (const flag of ["--via-ir", "--optimize", "--optimize-runs", "200", "--evm-version", "paris"]) expect(a.args).toContain(flag);
    // without a profile the same target uses the pragma path and no profile flags
    const b = await compileTarget({ files, path: "src/Vault.sol", contract: "Vault", image: IMG });
    expect(b.ok).toBe(true);
    if (!b.ok) return;
    expect(b.args).not.toContain("--via-ir");
  });

  it("I3a: a recipe's facet selector table is validated against a REALLY compiled facet ABI (static, no deployment)", async () => {
    const FACET = `// SPDX-License-Identifier: MIT
pragma solidity 0.8.28;
contract Facet {
  struct Cut { address target; bytes4[] sels; }
  function setConfig(Cut calldata c) external {}
  function value() external view returns (uint256) { return 1; }
}
`;
    const profile: CompileProfile = { solc_version: "0.8.28", via_ir: false, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris", remappings: [] };
    const comp = await compileTarget({ files: [{ path: "src/Facet.sol", content: Buffer.from(FACET) }], path: "src/Facet.sol", contract: "Facet", image: IMG, context: { dependencyFiles: [], remappings: [], profile } });
    expect(comp.ok).toBe(true);
    if (!comp.ok) return;
    const derived = selectorsOfAbi(comp.abi); // selectors from the real compiler ABI (tuple arg expanded)
    expect(derived.length).toBe(2); // setConfig((address,bytes4[])) and value()
    const recipe: UsxDeploymentRecipe = {
      protocol: "usx", profile_sha256: "a".repeat(64),
      contracts: [{ name: "D", kind: "diamond", address_label: "d", provenance: { source: "synthetic_test_value", note: "t" } }, { name: "Facet", kind: "facet", address_label: "f", provenance: { source: "synthetic_test_value", note: "t" } }],
      proxies: [], roles: [], facets: [{ diamond: "D", facet: "Facet", selectors: derived, provenance: { source: "derived_from_scripts", file: "script/Deploy.s.sol" } }],
    };
    // the declared cut matches the compiled code exactly
    expect(validateFacetSelectors(recipe, [{ facet: "Facet", abi: comp.abi }])).toEqual([]);
    // a tampered cut (wrong selector) is caught against the real ABI
    recipe.facets[0]!.selectors = ["deadbeef"];
    const issues = validateFacetSelectors(recipe, [{ facet: "Facet", abi: comp.abi }]);
    expect(issues.some((i) => i.code === "missing_from_abi")).toBe(true);
    expect(issues.some((i) => i.code === "missing_from_recipe")).toBe(true);
  });

  it("FAILURES are explicit — no silent fallback or omitted setting", async () => {
    // 1. missing profile
    const bare = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY });
    await expect(forgeCompileForSnapshot(db.pool, { snapshotId: bare.snapshotId }, IMG)).rejects.toMatchObject({ code: "profile_missing" });

    // 2. tampered profile (corrupt the stored canonical at rest; the read-time re-hash catches it). A UNIQUE profile (optimizer_runs=201)
    //    so content-addressing does not make it share a row with the other sub-tests' profiles.
    const snapT = await sealAndRecord('[profile.default]\nsolc="0.8.28"\noptimizer=true\noptimizer_runs=201\n', "// x");
    const sha = (await db.pool.query<{ p: string }>("SELECT profile_sha256 p FROM research_snapshot_compile_profiles WHERE snapshot_id=$1", [snapT])).rows[0]!.p;
    await db.pool.query("ALTER TABLE research_compile_profiles DISABLE TRIGGER USER");
    await db.pool.query("DO $$ DECLARE n text; BEGIN FOR n IN SELECT conname FROM pg_constraint WHERE conrelid='research_compile_profiles'::regclass AND contype='c' LOOP EXECUTE format('ALTER TABLE research_compile_profiles DROP CONSTRAINT %I', n); END LOOP; END $$");
    await db.pool.query("UPDATE research_compile_profiles SET canonical = canonical || ' ' WHERE profile_sha256=$1", [sha]);
    await db.pool.query("ALTER TABLE research_compile_profiles ENABLE TRIGGER USER");
    await expect(forgeCompileForSnapshot(db.pool, { snapshotId: snapT }, IMG)).rejects.toMatchObject({ code: "profile_tampered" });

    // 3. unsupported solc (0.8.24 is NOT installed in the image) -> unsupported_setting:solc_version
    const snapU = await sealAndRecord('[profile.default]\nsolc="0.8.24"\n', "// x");
    await expect(verifiedCompileForSnapshot(db.pool, { snapshotId: snapU }, IMG)).rejects.toMatchObject({ code: "unsupported_setting", field: "solc_version" });

    // 4. unsupported evm (solc 0.4.26 is installed, but evm 'paris' needs >= 0.8.18) -> unsupported_setting:evm_version
    const snapE = await sealAndRecord('[profile.default]\nsolc="0.4.26"\nevm_version="paris"\n', "// x");
    await expect(verifiedCompileForSnapshot(db.pool, { snapshotId: snapE }, IMG)).rejects.toMatchObject({ code: "unsupported_setting", field: "evm_version" });
    expect(CompileContextError).toBeTruthy();

    // 5. missing compiler binary (a doctored image with a bad forge path) -> explicit tool failure, not a silent skip
    const snapB = await sealAndRecord();
    const fcB = await forgeCompileForSnapshot(db.pool, { snapshotId: snapB }, IMG);
    const badForge: VerifiedTools = { ...IMG, forgeBin: "/nonexistent/forge" };
    const rb = await runForgeTest({ files: [{ path: "src/Vault.sol", content: Buffer.from(VAULT) }], test: { files: [{ path: "test/Repro.t.sol", content: Buffer.from(REPRO) }], matchTest: "test_set" }, forgeBin: "", solcBin: "", image: badForge, compile: { profile: fcB.profile } });
    expect(rb.ok).toBe(false);
    if (rb.ok) return;
    expect(["tool_unavailable", "version_mismatch", "crashed"]).toContain(rb.failure.code);

    // 6. compilation failure (a syntax error) under a valid profile -> explicit compile failure
    const snapC = await sealAndRecord(FOUNDRY, "// SPDX-License-Identifier: MIT\npragma solidity 0.8.28;\ncontract Broken { this is not solidity }\n");
    const fcC = await forgeCompileForSnapshot(db.pool, { snapshotId: snapC }, IMG);
    const rc = await runForgeTest({ files: [{ path: "src/Vault.sol", content: Buffer.from("// SPDX-License-Identifier: MIT\npragma solidity 0.8.28;\ncontract Broken { this is not solidity }\n") }], test: { files: [{ path: "test/Repro.t.sol", content: Buffer.from("// SPDX-License-Identifier: MIT\npragma solidity 0.8.28;\nimport \"forge-std/Test.sol\";\nimport \"../src/Vault.sol\";\ncontract T is Test { function test_x() public { new Broken(); } }\n") }], matchTest: "test_x" }, forgeBin: "", solcBin: "", image: IMG, compile: { profile: fcC.profile } });
    expect(rc.ok).toBe(false);
    if (rc.ok) return;
    expect(rc.failure.code).toBe("compile_failed");

    // 7. invalid remapping -> rejected explicitly (not passed to the compiler, not silently dropped)
    const badProfile: CompileProfile = { solc_version: "0.8.28", via_ir: false, optimizer_enabled: false, optimizer_runs: 0, evm_version: null, remappings: [{ context: null, prefix: "x/", target: "../evil/", implicit: false }] };
    const ri = await runSlither({ files: [{ path: "src/Vault.sol", content: Buffer.from(VAULT) }], slitherBin: "", solcBin: "", image: IMG, compile: { profile: badProfile } });
    expect(ri.ok).toBe(false);
    if (ri.ok) return;
    expect(ri.failure.code).toBe("input_invalid");
  });
});
