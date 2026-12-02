import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgeCompileForSnapshot } from "../engine/reproduction/forge-compile.js";
import { verifiedCompileForSnapshot } from "../engine/verified-compile.js";
import type { VerifiedTools } from "../engine/tools/tools-image.js";
import { CompileContextError, recordCompileProfileForSnapshot } from "../research-compile-context.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * M3-I2 (failure matrix across paths): missing / tampered / unsupported are rejected on EVERY engine path, identically, because all three
 * load through the shared verified loader. forge enters via forgeCompileForSnapshot; Slither and compileTarget enter via
 * verifiedCompileForSnapshot. There is no silent fallback: a required-but-broken profile stops the engine. Both DB modes; code under test
 * on db.pool (the runtime role under TEST_RUNTIME_ROLE=1); fixtures/tamper on the owner pool.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const FOUNDRY = `[profile.default]\nsolc = "0.8.24"\nvia_ir = true\noptimizer = true\noptimizer_runs = 200\n`;
const IMG: VerifiedTools = { ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map([["0.8.24", "/img/solc/0.8.24/solc"]]), manifest: [] };

describe.skipIf(skipIntegration)("M3-I2: every path rejects missing/tampered/unsupported through the shared loader", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  const priv = () => db.ownerPool; const cut = () => db.pool;
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); fx = new ResearchFixture(db); });
  afterEach(async () => { await db?.drop(); });

  async function withProfile(foundry = FOUNDRY): Promise<{ snapshotId: string; profileSha: string }> {
    const s = await fx.sealedSnapshot({ "foundry.toml": foundry, "src/Vault.sol": "// x" });
    const profileSha = await recordCompileProfileForSnapshot(priv(), s.snapshotId, { foundryToml: foundry });
    return { snapshotId: s.snapshotId, profileSha };
  }
  async function tamper(sha: string): Promise<void> {
    await priv().query("ALTER TABLE research_compile_profiles DISABLE TRIGGER USER");
    await priv().query("DO $$ DECLARE n text; BEGIN FOR n IN SELECT conname FROM pg_constraint WHERE conrelid='research_compile_profiles'::regclass AND contype='c' LOOP EXECUTE format('ALTER TABLE research_compile_profiles DROP CONSTRAINT %I', n); END LOOP; END $$");
    await priv().query("UPDATE research_compile_profiles SET canonical = canonical || ' ' WHERE profile_sha256=$1", [sha]);
    await priv().query("ALTER TABLE research_compile_profiles ENABLE TRIGGER USER");
  }
  // both entry points: forge's adapter, and the shared adapter (Slither + compileTarget)
  const bothPaths = (snapshotId: string) => [
    () => forgeCompileForSnapshot(cut(), { snapshotId }, IMG),
    () => verifiedCompileForSnapshot(cut(), { snapshotId }, IMG),
  ];
  const codeOf = async (p: Promise<unknown>): Promise<string> => {
    try { await p; return "resolved"; } catch (e) { return e instanceof CompileContextError ? `${e.code}:${e.field ?? ""}` : `OTHER:${(e as Error).message}`; }
  };

  it("missing profile → profile_missing on both forge and the shared (Slither/compileTarget) path", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY });
    for (const run of bothPaths(s.snapshotId)) expect(await codeOf(run())).toBe("profile_missing:");
  });

  it("tampered profile → profile_tampered on both paths", async () => {
    const { snapshotId, profileSha } = await withProfile();
    await tamper(profileSha);
    for (const run of bothPaths(snapshotId)) expect(await codeOf(run())).toBe("profile_tampered:");
  });

  it("unsupported solc (0.8.24 absent from this image) → unsupported_setting:solc_version on both paths", async () => {
    const img2: VerifiedTools = { ...IMG, solc: new Map([["0.8.30", "/img/solc/0.8.30/solc"]]) };
    const { snapshotId } = await withProfile();
    for (const run of [() => forgeCompileForSnapshot(cut(), { snapshotId }, img2), () => verifiedCompileForSnapshot(cut(), { snapshotId }, img2)])
      expect(await codeOf(run())).toBe("unsupported_setting:solc_version");
  });
});
