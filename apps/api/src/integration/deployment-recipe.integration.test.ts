import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recordCompileProfileForSnapshot } from "../research-compile-context.js";
import { readDeploymentRecipe, storeDeploymentRecipe } from "../research-deployment-recipes.js";
import { asStorable, validateRecipeShape, type UsxDeploymentRecipe } from "../research-deployment-recipe-schema.js";
import { ResearchFixture } from "./research-helpers.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * USX slice I3a: a typed deployment recipe is validated, stored content-addressed bound to its compile profile (existing draft 0026), and
 * read back (with the link) — no script execution, no network. DEV-ONLY, throwaway DBs, owner + restricted-role modes.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const FOUNDRY = `[profile.default]\nsolc = "0.8.24"\n`;
const prov = { source: "human_supplied", who: "owner", when: "2026-12-02", answer: "diamond cut from Deploy.s.sol" } as const;

describe.skipIf(skipIntegration)("I3a: deployment recipe — validate + store bound to a compile profile", () => {
  let db: TestDatabase; let fx: ResearchFixture;
  const priv = () => db.ownerPool; const cut = () => db.pool;
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); fx = new ResearchFixture(db); });
  afterEach(async () => { await db?.drop(); });

  it("validates, stores and reads back a recipe linked to the run's verified compile profile", async () => {
    const s = await fx.sealedSnapshot({ "foundry.toml": FOUNDRY, "src/Vault.sol": "// x" });
    const profileSha = await recordCompileProfileForSnapshot(priv(), s.snapshotId, { foundryToml: FOUNDRY });
    const recipe: UsxDeploymentRecipe = {
      protocol: "usx", profile_sha256: profileSha,
      contracts: [
        { name: "TreasuryDiamond", kind: "diamond", address_label: "diamond", provenance: prov },
        { name: "AssetManagerAllocatorFacet", kind: "facet", path: "src/AssetManagerAllocatorFacet.sol", address_label: "facetA", provenance: prov },
        { name: "USX", kind: "implementation", address_label: "usxImpl", provenance: prov },
        { name: "USXProxy", kind: "proxy", address_label: "usxProxy", provenance: prov },
      ],
      proxies: [{ proxy: "USXProxy", implementation: "USX", init_calldata: { value: "0x8129fc1c", provenance: prov }, provenance: prov }],
      roles: [{ contract: "TreasuryDiamond", role: "DEFAULT_ADMIN_ROLE", account_label: "governanceSafe", provenance: { source: "synthetic_test_value", note: "deterministic local address stands in for the governance multisig" } }],
      facets: [{ diamond: "TreasuryDiamond", facet: "AssetManagerAllocatorFacet", selectors: ["a9059cbb"], provenance: prov }],
    };
    expect(validateRecipeShape(recipe)).toEqual([]);

    // code under test on the runtime pool: storing + reading the recipe
    const sha = await storeDeploymentRecipe(cut(), profileSha, asStorable(recipe));
    const back = await readDeploymentRecipe(cut(), sha);
    expect(back.profile_sha256).toBe(profileSha);
    expect((back.recipe as unknown as UsxDeploymentRecipe).contracts.length).toBe(4);
    expect(validateRecipeShape(back.recipe as unknown as UsxDeploymentRecipe)).toEqual([]); // the stored, re-read body is still valid
    // idempotent
    expect(await storeDeploymentRecipe(cut(), profileSha, asStorable(recipe))).toBe(sha);
  });

  it("a recipe for a non-existent profile is refused (FK) — a recipe is always bound to a verified profile", async () => {
    const recipe: UsxDeploymentRecipe = { protocol: "usx", profile_sha256: "b".repeat(64), contracts: [], proxies: [], roles: [], facets: [] };
    let code = "resolved";
    try { await storeDeploymentRecipe(cut(), "b".repeat(64), asStorable(recipe)); } catch (e) { code = (e as { code?: string }).code ?? "err"; }
    expect(code).toBe("23503"); // foreign_key_violation
  });
});
