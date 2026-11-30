import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  CompileContextError, loadVerifiedCompileContext, recordCompileProfileForSnapshot,
  supportedFromImage, validateProfileSupported, type SupportedSettings,
} from "../research-compile-context.js";
import { deriveCompileProfile, storeCompileProfile } from "../research-compile-profiles.js";
import { storeDeploymentRecipe } from "../research-deployment-recipes.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * M3 increment B (draft 0025/0026/0027): the shared verified compile-context loader. Loads the profile (and optional recipe) by their
 * RECORDED hashes, re-verifies integrity on read, validates settings against the pinned image, and raises a DISTINCT error for each of
 * profile_missing / profile_tampered / recipe_missing / recipe_tampered / recipe_mismatch / unsupported_setting. No ad-hoc fallback.
 * DEV-ONLY, throwaway DBs. Fixtures run on the owner pool; the LOADER (code under test) runs on db.pool (the runtime role in restricted mode).
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const FOUNDRY = `[profile.default]
solc = "0.8.24"
via_ir = true
optimizer = true
optimizer_runs = 200
evm_version = "paris"
`;
const RECIPE = { protocol: "demo", deploy: [{ step: 0, contract: "Vault" }], actors: { owner: "0xowner" } };
// What the pinned tools image supports, for this test (its installed solc set is authoritative).
const SUPPORTED: SupportedSettings = { solc: new Set(["0.8.24", "0.8.19", "0.8.13"]) };

describe.skipIf(skipIntegration)("M3-B: shared verified compile-context loader", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  const priv = () => db.ownerPool; // privileged fixture setup (store profiles/recipes, tamper at rest)
  const cut = () => db.pool; // code under test: the loader, as the least-privilege runtime role when TEST_RUNTIME_ROLE=1
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); fx = new ResearchFixture(db); });
  afterEach(async () => { await db?.drop(); });

  async function snapshotWithProfile(foundry = FOUNDRY): Promise<{ snapshotId: string; profileSha: string }> {
    const s = await fx.sealedSnapshot({ "foundry.toml": foundry, "src/Vault.sol": "// x" });
    const profileSha = await recordCompileProfileForSnapshot(priv(), s.snapshotId, { foundryToml: foundry, implicitRemappings: ["forge-std/=lib/forge-std/src/"] });
    return { snapshotId: s.snapshotId, profileSha };
  }
  // Corrupt a stored row at rest: disable the immutability trigger, drop the self-verifying CHECK(s), mutate canonical. The read
  // function's OWN re-hash still catches it. Table/column are fixed literals, not input.
  async function tamper(table: string, keyCol: string, key: string): Promise<void> {
    await priv().query(`ALTER TABLE ${table} DISABLE TRIGGER USER`);
    await priv().query(`DO $$ DECLARE n text; BEGIN FOR n IN SELECT conname FROM pg_constraint WHERE conrelid='${table}'::regclass AND contype='c' LOOP EXECUTE format('ALTER TABLE ${table} DROP CONSTRAINT %I', n); END LOOP; END $$`);
    await priv().query(`UPDATE ${table} SET canonical = canonical || ' ' WHERE ${keyCol} = $1`, [key]);
    await priv().query(`ALTER TABLE ${table} ENABLE TRIGGER USER`);
  }
  const codeOf = async (p: Promise<unknown>): Promise<string> => {
    try { await p; return "resolved"; } catch (e) { return e instanceof CompileContextError ? e.code : `OTHER:${(e as Error).message}`; }
  };

  it("VALID: loads the profile by its recorded hash, returns authoritative settings + remappings, recipe optional", async () => {
    const { snapshotId, profileSha } = await snapshotWithProfile();
    const ctx = await loadVerifiedCompileContext(cut(), { snapshotId }, SUPPORTED);
    expect(ctx.profile_sha256).toBe(profileSha);
    expect(ctx.profile).toMatchObject({ solc_version: "0.8.24", via_ir: true, optimizer_runs: 200, evm_version: "paris" });
    expect(ctx.remappings).toContain("forge-std/=lib/forge-std/src/");
    expect(ctx.recipe).toBeUndefined();
    expect(ctx.recipe_sha256).toBeUndefined();

    const recipeSha = await storeDeploymentRecipe(priv(), profileSha, RECIPE);
    const withRecipe = await loadVerifiedCompileContext(cut(), { snapshotId, recipeSha256: recipeSha }, SUPPORTED);
    expect(withRecipe.recipe_sha256).toBe(recipeSha);
    expect(withRecipe.recipe).toMatchObject({ protocol: "demo" });
  });

  it("profile_missing: a sealed snapshot with no recorded profile raises profile_missing (never a pragma fallback)", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY });
    expect(await codeOf(loadVerifiedCompileContext(cut(), { snapshotId: s.snapshotId }, SUPPORTED))).toBe("profile_missing");
  });

  it("profile_tampered: a profile whose stored canonical no longer hashes to its key raises profile_tampered", async () => {
    const { snapshotId, profileSha } = await snapshotWithProfile();
    await tamper("research_compile_profiles", "profile_sha256", profileSha);
    expect(await codeOf(loadVerifiedCompileContext(cut(), { snapshotId }, SUPPORTED))).toBe("profile_tampered");
  });

  it("recipe_missing / recipe_tampered / recipe_mismatch are distinct", async () => {
    const { snapshotId, profileSha } = await snapshotWithProfile();
    // missing: a recipe sha that was never stored
    expect(await codeOf(loadVerifiedCompileContext(cut(), { snapshotId, recipeSha256: "f".repeat(64) }, SUPPORTED))).toBe("recipe_missing");
    // tampered: stored, then corrupted at rest
    const recipeSha = await storeDeploymentRecipe(priv(), profileSha, RECIPE);
    await tamper("research_deployment_recipes", "recipe_sha256", recipeSha);
    expect(await codeOf(loadVerifiedCompileContext(cut(), { snapshotId, recipeSha256: recipeSha }, SUPPORTED))).toBe("recipe_tampered");
    // mismatch: a valid recipe bound to a DIFFERENT profile
    const otherProfile = await storeCompileProfile(priv(), deriveCompileProfile({ foundryToml: '[profile.default]\nsolc="0.8.19"' }));
    const otherRecipe = await storeDeploymentRecipe(priv(), otherProfile, RECIPE);
    expect(otherProfile).not.toBe(profileSha);
    expect(await codeOf(loadVerifiedCompileContext(cut(), { snapshotId, recipeSha256: otherRecipe }, SUPPORTED))).toBe("recipe_mismatch");
  });

  it("unsupported_setting (end to end): a profile pinning a solc absent from the image fails at the loader, named", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": '[profile.default]\nsolc="0.7.6"', "src/V.sol": "// x" });
    await recordCompileProfileForSnapshot(priv(), s.snapshotId, { foundryToml: '[profile.default]\nsolc="0.7.6"' });
    try {
      await loadVerifiedCompileContext(cut(), { snapshotId: s.snapshotId }, SUPPORTED);
      throw new Error("expected unsupported_setting");
    } catch (e) {
      expect(e).toBeInstanceOf(CompileContextError);
      expect((e as CompileContextError).code).toBe("unsupported_setting");
      expect((e as CompileContextError).field).toBe("solc_version");
    }
  });

  it("validateProfileSupported rejects each unsupported setting explicitly (never silently omitted); accepts a valid one", () => {
    const base = deriveCompileProfile({ foundryToml: FOUNDRY, solcFallback: "0.8.24" });
    // valid passes
    expect(() => validateProfileSupported(base, SUPPORTED)).not.toThrow();
    const field = (p: Parameters<typeof deriveCompileProfile>[0], s: SupportedSettings = SUPPORTED): string => {
      try { validateProfileSupported(deriveCompileProfile(p), s); return "ok"; } catch (e) { return (e as CompileContextError).field ?? "nofield"; }
    };
    expect(field({ foundryToml: '[profile.default]\nsolc="9.9.9"' })).toBe("solc_version"); // not installed
    expect(field({ foundryToml: '[profile.default]\nsolc="0.8.24"\nevm_version="utopia"' })).toBe("evm_version"); // unknown target
    expect(field({ foundryToml: '[profile.default]\nsolc="0.8.19"\nevm_version="cancun"' })).toBe("evm_version"); // cancun needs >=0.8.24
    expect(field({ foundryToml: '[profile.default]\nsolc="0.8.13"\nvia_ir=true\nevm_version="paris"' })).toBe("evm_version"); // paris needs >=0.8.18
    // via_ir below its minimum, isolated by a supported set that includes the old solc
    expect(field({ foundryToml: '[profile.default]\nsolc="0.8.12"\nvia_ir=true' }, { solc: new Set(["0.8.12"]) })).toBe("via_ir");
    // negative optimizer_runs (object literal; deriveCompileProfile floors to 0, so assert the guard directly)
    expect(() => validateProfileSupported({ ...base, optimizer_runs: -1 }, SUPPORTED)).toThrow(/optimizer_runs/);
  });

  it("supportedFromImage derives the installed-solc set from a verified tools image", () => {
    const s = supportedFromImage({ solc: new Map([["0.8.24", "/t/solc-0.8.24"], ["0.8.19", "/t/solc-0.8.19"]]) });
    expect(s.solc.has("0.8.24")).toBe(true);
    expect(s.solc.has("0.8.1")).toBe(false);
  });
});
