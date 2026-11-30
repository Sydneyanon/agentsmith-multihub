import pg from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { deriveCompileProfile, storeCompileProfile } from "../research-compile-profiles.js";
import { canonicalRecipe, readDeploymentRecipe, recipeSha256, storeDeploymentRecipe } from "../research-deployment-recipes.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * USX slice S1 memory core, G1 (draft 0026): a deployment recipe is stored content-addressed, bound to its compile profile (FK), read
 * back by hash in a NEW session; a recipe for a non-existent profile is refused; a tampered recipe cannot be stored. DEV-ONLY, throwaway DBs.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const code = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { return (e as { code?: string }).code ?? String((e as Error).message); } };
const RECIPE = { protocol: "demo", deploy: [{ step: 0, contract: "Vault", args: ["$owner"] }, { step: 1, contract: "Config" }], actors: { owner: "0xowner" }, roles: ["admin"] };

describe.skipIf(skipIntegration)("deployment recipes (G1): store bound to a compile profile, read-by-hash, refusals", () => {
  let db: TestDatabase; let profileSha = "";
  const owner = () => db.ownerPool;
  beforeEach(async () => {
    db = await migratedTestDatabase(); await applyMemoryCoreDraft(db);
    profileSha = await storeCompileProfile(owner(), deriveCompileProfile({ foundryToml: '[profile.default]\nsolc="0.8.24"\noptimizer=true\noptimizer_runs=200', implicitRemappings: ["forge-std/=lib/forge-std/src/"] }));
  });
  afterEach(async () => { await db?.drop(); });

  it("stores a recipe bound to its compile profile and recalls it (with the link) by hash in a NEW session", async () => {
    const sha = await storeDeploymentRecipe(owner(), profileSha, RECIPE);
    expect(sha).toBe(recipeSha256(profileSha, RECIPE));
    expect((await owner().query("SELECT profile_sha256 FROM research_deployment_recipes WHERE recipe_sha256 = $1", [sha])).rows[0].profile_sha256).toBe(profileSha);
    const fresh = new pg.Pool({ connectionString: db.url, max: 2 }); fresh.on("error", () => undefined);
    try {
      const back = await readDeploymentRecipe(fresh, sha);
      expect(back.profile_sha256).toBe(profileSha);
      expect(back.recipe).toMatchObject({ protocol: "demo" });
      expect((back.recipe.deploy as unknown[]).length).toBe(2);
    } finally { await fresh.end(); }
    await storeDeploymentRecipe(owner(), profileSha, RECIPE); // idempotent
    expect((await owner().query("SELECT count(*)::int AS n FROM research_deployment_recipes WHERE recipe_sha256 = $1", [sha])).rows[0].n).toBe(1);
  });

  it("the recipe hash is key-order independent; a recipe for a non-existent profile is refused by the FK", async () => {
    expect(recipeSha256(profileSha, { a: 1, b: 2 })).toBe(recipeSha256(profileSha, { b: 2, a: 1 }));
    expect(await code(storeDeploymentRecipe(owner(), "b".repeat(64), RECIPE))).toBe("23503"); // foreign_key_violation
  });

  it("a tampered recipe cannot be stored: the self-verifying CHECK and the profile-link CHECK reject mismatches", async () => {
    const sha = recipeSha256(profileSha, RECIPE);
    // canonical does not match the key
    expect(await code(owner().query("INSERT INTO research_deployment_recipes (recipe_sha256, canonical, profile_sha256) VALUES ($1,$2,$3)",
      [sha, canonicalRecipe(profileSha, { tampered: true }), profileSha]))).toBe("23514");
    // column profile disagrees with the hashed body
    const canonical = canonicalRecipe(profileSha, RECIPE);
    expect(await code(owner().query("INSERT INTO research_deployment_recipes (recipe_sha256, canonical, profile_sha256) VALUES ($1,$2,$3)",
      [sha, canonical, "c".repeat(64)]))).toMatch(/23514|23503/);
  });

  it("rolls back exactly: the table and read function are gone", async () => {
    const { readFileSync } = await import("node:fs"); const { join } = await import("node:path"); const { REPO_ROOT } = await import("./harness.js");
    const r = (f: string) => owner().query(readFileSync(join(REPO_ROOT, "db/drafts/s1-memory-core", f), "utf8"));
    // reverse order restores the pre-draft state exactly
    await r("0027_snapshot_compile_profile.rollback.sql");
    await r("0026_deployment_recipes.rollback.sql");
    await r("0025_compile_profiles.rollback.sql");
    await r("0024_chunked_blobs.rollback.sql");
    for (const t of ["research_snapshot_compile_profiles", "research_deployment_recipes", "research_compile_profiles", "research_chunked_blobs", "research_chunked_blob_parts"])
      expect((await owner().query("SELECT to_regclass($1) AS a", [t])).rows[0].a).toBeNull();
    for (const fn of ["research_read_deployment_recipe", "research_read_compile_profile", "research_read_chunked_blob"])
      expect((await owner().query("SELECT count(*)::int AS n FROM pg_proc WHERE proname = $1", [fn])).rows[0].n).toBe(0);
    expect((await owner().query("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'evict_research_blob'")).rows[0].n).toBe(1); // restored, not dropped
  });
});
