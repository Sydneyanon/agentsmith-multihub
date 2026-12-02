import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { verifiedCompileForSnapshot } from "../engine/verified-compile.js";
import type { VerifiedTools } from "../engine/tools/tools-image.js";
import { CompileContextError, recordCompileProfileForSnapshot } from "../research-compile-context.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * M3 — the engine-neutral verified-compile adapter (used by forge in increment C and Slither in increment D). Loads the snapshot's
 * recorded profile through the shared loader and resolves solc to the image binary; distinct typed failures; no fallback. Code under test
 * runs on db.pool (the least-privilege runtime role under TEST_RUNTIME_ROLE=1); fixtures + tampering use the owner pool.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const FOUNDRY = `[profile.default]
solc = "0.8.24"
via_ir = true
optimizer = true
optimizer_runs = 200
remappings = ["@openzeppelin/=lib/openzeppelin-contracts/"]
`;
const img = (solc: Record<string, string>): VerifiedTools =>
  ({ ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map(Object.entries(solc)), manifest: [] });
const IMAGE = img({ "0.8.24": "/img/solc/0.8.24/solc" });

describe.skipIf(skipIntegration)("M3: verifiedCompileForSnapshot (shared adapter) wires to the loader", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  const priv = () => db.ownerPool;
  const cut = () => db.pool;
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); fx = new ResearchFixture(db); });
  afterEach(async () => { await db?.drop(); });

  async function withProfile(foundry = FOUNDRY): Promise<{ snapshotId: string; profileSha: string }> {
    const s = await fx.sealedSnapshot({ "foundry.toml": foundry, "src/Vault.sol": "// x" });
    const profileSha = await recordCompileProfileForSnapshot(priv(), s.snapshotId, { foundryToml: foundry, implicitRemappings: ["forge-std/=lib/forge-std/src/"] });
    return { snapshotId: s.snapshotId, profileSha };
  }
  async function tamper(table: string, keyCol: string, key: string): Promise<void> {
    await priv().query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    await priv().query(`DO $$ DECLARE n text; BEGIN FOR n IN SELECT conname FROM pg_constraint WHERE conrelid='${table}'::regclass AND contype='c' LOOP EXECUTE format('ALTER TABLE ${table} DROP CONSTRAINT %I', n); END LOOP; END $$`);
    await priv().query(`UPDATE ${table} SET canonical = canonical || ' ' WHERE ${keyCol} = $1`, [key]);
    await priv().query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
  }
  const codeOf = async (p: Promise<unknown>): Promise<string> => {
    try { await p; return "resolved"; } catch (e) { return e instanceof CompileContextError ? `${e.code}:${e.field ?? ""}` : `OTHER:${(e as Error).message}`; }
  };

  it("loads the verified profile, resolves solc to the image binary, returns the recorded remappings", async () => {
    const { snapshotId, profileSha } = await withProfile();
    const vc = await verifiedCompileForSnapshot(cut(), { snapshotId }, IMAGE);
    expect(vc.profile_sha256).toBe(profileSha);
    expect(vc.profile).toMatchObject({ solc_version: "0.8.24", via_ir: true, optimizer_runs: 200 });
    expect(vc.solcBin).toBe("/img/solc/0.8.24/solc");
    expect(vc.remappings).toContain("@openzeppelin/=lib/openzeppelin-contracts/");
    expect(vc.remappings).toContain("forge-std/=lib/forge-std/src/");
  });

  it("missing -> profile_missing; tampered -> profile_tampered; solc absent from image -> unsupported_setting:solc_version", async () => {
    const bare = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY });
    expect(await codeOf(verifiedCompileForSnapshot(cut(), { snapshotId: bare.snapshotId }, IMAGE))).toBe("profile_missing:");

    const { snapshotId, profileSha } = await withProfile();
    await tamper("research_compile_profiles", "profile_sha256", profileSha);
    expect(await codeOf(verifiedCompileForSnapshot(cut(), { snapshotId }, IMAGE))).toBe("profile_tampered:");

    const low = await withProfile('[profile.default]\nsolc="0.7.6"\n'); // IMAGE only has 0.8.24
    expect(await codeOf(verifiedCompileForSnapshot(cut(), { snapshotId: low.snapshotId }, IMAGE))).toBe("unsupported_setting:solc_version");
  });
});
