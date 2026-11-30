import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compileProfileOfSnapshot, recordCompileProfileForRun, recordCompileProfileForSnapshot, UndeterminedSolcError } from "../research-compile-context.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * M3 increment A (draft 0027): the compile profile derived for a run's sealed snapshot is stored and linked; the forge-std implicit
 * remapping is tagged; an undetermined solc fails clearly; it is idempotent. DEV-ONLY, throwaway DBs, owner + restricted-role modes.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const code = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { return (e as { code?: string }).code ?? String((e as Error).message); } };
const FOUNDRY = `[profile.default]
solc = "0.8.24"
via_ir = true
optimizer = true
optimizer_runs = 200
evm_version = "paris"
`;

describe.skipIf(skipIntegration)("M3-A: record + link the compile profile for a run", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  const cut = () => db.pool; // code under test: the least-privilege runtime role when TEST_RUNTIME_ROLE=1
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); fx = new ResearchFixture(db); });
  afterEach(async () => { await db?.drop(); });

  it("records a profile for a sealed snapshot via the core function and tags the forge-std implicit remapping", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY, "src/Vault.sol": "// x" });
    const sha = await recordCompileProfileForSnapshot(cut(), s.snapshotId, { foundryToml: FOUNDRY, implicitRemappings: ["forge-std/=lib/forge-std/src/"], derivedBy: "test" });
    const link = (await cut().query("SELECT profile_sha256, derived_by FROM research_snapshot_compile_profiles WHERE snapshot_id = $1", [s.snapshotId])).rows[0];
    expect(link.profile_sha256).toBe(sha);
    const got = await compileProfileOfSnapshot(cut(), s.snapshotId);
    expect(got?.profile).toMatchObject({ solc_version: "0.8.24", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris" });
    expect(got?.profile.remappings.find((r) => r.prefix === "forge-std/")).toMatchObject({ implicit: true });
    // idempotent (one profile per snapshot)
    await recordCompileProfileForSnapshot(cut(), s.snapshotId, { foundryToml: FOUNDRY, implicitRemappings: ["forge-std/=lib/forge-std/src/"] });
    expect((await cut().query("SELECT count(*)::int AS n FROM research_snapshot_compile_profiles WHERE snapshot_id = $1", [s.snapshotId])).rows[0].n).toBe(1);
  });

  it("the run-level path reads the snapshot's foundry.toml and links the profile to the run's snapshot", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY, "src/Vault.sol": "// x" });
    const { snapshotId, profile_sha256 } = await recordCompileProfileForRun(cut(), s.runId, { derivedBy: "acquisition" });
    expect(snapshotId).toBe(s.snapshotId);
    const got = await compileProfileOfSnapshot(cut(), snapshotId);
    expect(got?.profile_sha256).toBe(profile_sha256);
    expect(got?.profile.via_ir).toBe(true);
  });

  it("an undetermined solc (no foundry.toml solc, no resolvedSolc) is a CLEAR failure, not a silent empty profile", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": "[profile.default]\noptimizer = true\n", "src/Vault.sol": "// x" });
    await expect(recordCompileProfileForSnapshot(cut(), s.snapshotId, { foundryToml: "[profile.default]\noptimizer = true\n" })).rejects.toThrow(UndeterminedSolcError);
    // nothing linked
    expect((await cut().query("SELECT count(*)::int AS n FROM research_snapshot_compile_profiles WHERE snapshot_id = $1", [s.snapshotId])).rows[0].n).toBe(0);
    // ... but an explicit resolvedSolc (e.g. pragma-resolved by the image) makes it determinable
    const sha = await recordCompileProfileForSnapshot(cut(), s.snapshotId, { foundryToml: "[profile.default]\noptimizer = true\n", resolvedSolc: "0.8.19" });
    expect((await compileProfileOfSnapshot(cut(), s.snapshotId))?.profile.solc_version).toBe("0.8.19");
    expect(sha).toBeTruthy();
  });

  it("a run with no sealed snapshot fails clearly; a snapshot with no profile reads as null", async () => {
    expect(await code(recordCompileProfileForRun(cut(), "00000000-0000-0000-0000-000000000000"))).toMatch(/no sealed snapshot/);
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY });
    expect(await compileProfileOfSnapshot(cut(), s.snapshotId)).toBeNull();
  });
});
