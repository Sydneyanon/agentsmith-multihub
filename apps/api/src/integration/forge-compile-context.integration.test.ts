import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { forgeCompileForSnapshot } from "../engine/reproduction/forge-compile.js";
import { researchFoundryToml } from "../engine/tools/foundry.js";
import type { VerifiedTools } from "../engine/tools/tools-image.js";
import { CompileContextError, compileProfileOfSnapshot, recordCompileProfileForSnapshot } from "../research-compile-context.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * M3 increment C (Forge adapter): forgeCompileForSnapshot loads the snapshot's recorded compile profile through the shared verified loader
 * and resolves solc to the image's verified binary, so forge compiles from that one source. Distinct typed failures; no fallback. Code
 * under test runs on db.pool (the least-privilege runtime role under TEST_RUNTIME_ROLE=1); fixtures + tampering use the owner pool.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const FOUNDRY = `[profile.default]
solc = "0.8.24"
via_ir = true
optimizer = true
optimizer_runs = 200
evm_version = "paris"
remappings = ["@openzeppelin/=lib/openzeppelin-contracts/"]
`;
const img = (solc: Record<string, string>, forgeStdSrc = "/img/forge-std/src"): VerifiedTools =>
  ({ ok: true, root: "/img", lockSha256: "0".repeat(64), slitherBin: "/img/slither", forgeBin: "/img/forge", solc: new Map(Object.entries(solc)), manifest: [], forgeStdSrc });
const IMAGE = img({ "0.8.24": "/img/solc/0.8.24/solc" });

describe.skipIf(skipIntegration)("M3-C: forge compile adapter wires to the verified loader", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  const priv = () => db.ownerPool; // fixtures + controlled tampering
  const cut = () => db.pool; // code under test: the runtime role in restricted mode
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

  it("loads the verified profile, resolves solc to the image binary, and the research toml carries the exact settings", async () => {
    const { snapshotId, profileSha } = await withProfile();
    const fc = await forgeCompileForSnapshot(cut(), { snapshotId }, IMAGE);
    expect(fc.profile_sha256).toBe(profileSha);
    expect(fc.profile).toMatchObject({ solc_version: "0.8.24", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris" });
    expect(fc.solcBin).toBe("/img/solc/0.8.24/solc");
    expect(fc.remappings).toContain("@openzeppelin/=lib/openzeppelin-contracts/");
    expect(fc.remappings).toContain("forge-std/=lib/forge-std/src/");
    const toml = researchFoundryToml(fc.profile, fc.solcBin, true, fc.forgeStdSrc);
    expect(toml).toMatch(/^solc = "\/img\/solc\/0\.8\.24\/solc"$/m);
    expect(toml).toMatch(/^via_ir = true$/m);
    expect(toml).toMatch(/^optimizer_runs = 200$/m);
    expect(toml).toMatch(/^evm_version = "paris"$/m);
    expect(toml).toContain('"@openzeppelin/=lib/openzeppelin-contracts/"'); // explicit remapping verbatim
    expect(toml).toContain('"forge-std/=/img/forge-std/src/"'); // bound to the verified image forge-std
  });

  it("missing profile -> profile_missing (no pragma fallback)", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY });
    expect(await compileProfileOfSnapshot(cut(), s.snapshotId)).toBeNull(); // documented temporary path only; the adapter itself fails closed:
    expect(await codeOf(forgeCompileForSnapshot(cut(), { snapshotId: s.snapshotId }, IMAGE))).toBe("profile_missing:");
  });

  it("tampered profile -> profile_tampered", async () => {
    const { snapshotId, profileSha } = await withProfile();
    await tamper("research_compile_profiles", "profile_sha256", profileSha);
    expect(await codeOf(forgeCompileForSnapshot(cut(), { snapshotId }, IMAGE))).toBe("profile_tampered:");
  });

  it("a solc the pinned image lacks -> unsupported_setting naming the field", async () => {
    const { snapshotId } = await withProfile('[profile.default]\nsolc="0.7.6"\n'); // image only has 0.8.24
    expect(await codeOf(forgeCompileForSnapshot(cut(), { snapshotId }, IMAGE))).toBe("unsupported_setting:solc_version");
  });

  it("an evm_version below its minimum solc -> unsupported_setting naming the field", async () => {
    // solc 0.8.24 is installed, but evm 'cancun' needs >= 0.8.24 is satisfied; use shanghai on a run pinning 0.8.19 (not installed) would hit solc first,
    // so install 0.8.19 in the image and pin cancun (needs 0.8.24) to isolate the evm check.
    const image = img({ "0.8.19": "/img/solc/0.8.19/solc" });
    const { snapshotId } = await withProfile('[profile.default]\nsolc="0.8.19"\nevm_version="cancun"\n');
    expect(await codeOf(forgeCompileForSnapshot(cut(), { snapshotId }, image))).toBe("unsupported_setting:evm_version");
  });
});
