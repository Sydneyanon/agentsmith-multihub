import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { compileContextOfRun } from "../engine/reproduction/steps.js";
import { recordCompileProfileForSnapshot } from "../research-compile-context.js";
import { DEPENDENCY_MANIFEST_SCHEMA, DEPENDENCY_RESOLVER, DEPENDENCY_ROLE, DEPENDENCY_STEP_KEY, dependencyDigest } from "../acquisition/dependencies.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * M3-E: compileContextOfRun attaches the run's VERIFIED compile profile (when recorded) so compileTarget uses the deployed build profile,
 * not the pragma. Guarded on the draft table existing + a profile being recorded (else the documented temporary pragma path). DEV-ONLY.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const FOUNDRY = `[profile.default]
solc = "0.8.24"
via_ir = true
optimizer = true
optimizer_runs = 200
`;

describe.skipIf(skipIntegration)("M3-E: compileContextOfRun attaches the verified profile", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  const priv = () => db.ownerPool; const cut = () => db.pool;
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); fx = new ResearchFixture(db); });
  afterEach(async () => { await db?.drop(); });

  // A minimal, digest-valid dependency manifest, recorded as a succeeded acquire_dependencies step (compileContextOfRun returns undefined without one).
  async function seedManifest(runId: string): Promise<void> {
    const body = {
      schema: DEPENDENCY_MANIFEST_SCHEMA, resolver: DEPENDENCY_RESOLVER,
      parent: { repository: "acme/vault", commit_sha: "0".repeat(40), tree_sha: "0".repeat(40), manifest_sha256: "0".repeat(64) },
      limits: { maxDepth: 2, maxDependencies: 24, maxTotalStoredBytes: 100, maxPackages: 200 },
      dependencies: [], remappings: [{ context: null, prefix: "@oz/", target: "lib/oz/", available: true }], packages: [], limitations: [],
    };
    const digest = dependencyDigest(body as never);
    await priv().query(
      "INSERT INTO workflow_steps (workflow_run_id, step_key, sequence, role, input, status, output) VALUES ($1,$2,99,$3,'{}'::jsonb,'succeeded',$4::jsonb)",
      [runId, DEPENDENCY_STEP_KEY, DEPENDENCY_ROLE, JSON.stringify({ manifest: { ...body, digest }, dependency_manifest_digest: digest, derived_by: "worker" })]);
  }

  it("attaches the recorded profile (deployed build profile) to the run's compile context", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY, "src/Vault.sol": "// x" });
    await seedManifest(s.runId);
    await recordCompileProfileForSnapshot(priv(), s.snapshotId, { foundryToml: FOUNDRY });
    const ctx = await compileContextOfRun(cut(), s.runId);
    expect(ctx).toBeDefined();
    expect(ctx!.remappings).toContain("@oz/=lib/oz/"); // from the manifest (unchanged behaviour)
    expect(ctx!.profile).toMatchObject({ solc_version: "0.8.24", via_ir: true, optimizer_runs: 200 });
  });

  it("without a recorded profile, the context has no profile (documented temporary pragma path)", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY });
    await seedManifest(s.runId);
    const ctx = await compileContextOfRun(cut(), s.runId);
    expect(ctx).toBeDefined();
    expect(ctx!.profile).toBeUndefined();
  });
});
