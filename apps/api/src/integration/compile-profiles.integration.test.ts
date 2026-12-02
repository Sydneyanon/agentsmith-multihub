import pg from "pg";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { canonicalProfile, deriveCompileProfile, profileSha256, readCompileProfile, storeCompileProfile } from "../research-compile-profiles.js";
import { applyMemoryCoreDraft } from "./drafts.js";
import { migratedTestDatabase, skipIntegration, type TestDatabase } from "./harness.js";

/**
 * USX slice S1 memory core, G1 (draft 0025): a compile profile derived from a foundry.toml (via-IR, optimizer, the forge-std implicit
 * remapping) is stored content-addressed, read back by hash in a NEW session, and a tampered profile is refused. DEV-ONLY, throwaway DBs.
 */
vi.setConfig({ testTimeout: 60_000, hookTimeout: 120_000 });
const code = async (p: Promise<unknown>) => { try { await p; return "resolved"; } catch (e) { const m = String((e as Error).message); return (e as { code?: string }).code ?? m; } };
const FOUNDRY = `[profile.default]
solc = "0.8.24"
via_ir = true
optimizer = true
optimizer_runs = 200
evm_version = "paris"
remappings = ["@openzeppelin/=lib/openzeppelin-contracts/", "solmate/=lib/solmate/src/"]
`;

describe.skipIf(skipIntegration)("compile profiles (G1): derive, store, read-by-hash, tamper refusal", () => {
  let db: TestDatabase;
  const owner = () => db.ownerPool;
  beforeEach(async () => { db = await migratedTestDatabase(); await applyMemoryCoreDraft(db); });
  afterEach(async () => { await db?.drop(); });

  it("derives a profile from foundry.toml with the forge-std implicit remapping, stores and recalls it by hash in a NEW session", async () => {
    const p = deriveCompileProfile({ foundryToml: FOUNDRY, implicitRemappings: ["forge-std/=lib/forge-std/src/"] });
    expect(p).toMatchObject({ solc_version: "0.8.24", via_ir: true, optimizer_enabled: true, optimizer_runs: 200, evm_version: "paris" });
    const forgeStd = p.remappings.find((r) => r.prefix === "forge-std/");
    expect(forgeStd).toMatchObject({ target: "lib/forge-std/src/", implicit: true });
    expect(p.remappings.find((r) => r.prefix === "@openzeppelin/")).toMatchObject({ implicit: false });

    const sha = await storeCompileProfile(owner(), p);
    expect(sha).toBe(profileSha256(p));
    const row = (await owner().query("SELECT via_ir, optimizer_runs, evm_version FROM research_compile_profiles WHERE profile_sha256 = $1", [sha])).rows[0];
    expect(row).toMatchObject({ via_ir: true, optimizer_runs: 200, evm_version: "paris" });

    const fresh = new pg.Pool({ connectionString: db.url, max: 2 }); fresh.on("error", () => undefined);
    try {
      const back = await readCompileProfile(fresh, sha);
      expect(canonicalProfile(back)).toBe(canonicalProfile(p));
      expect(back.remappings.find((r) => r.prefix === "forge-std/")?.implicit).toBe(true);
    } finally { await fresh.end(); }

    // idempotent
    await storeCompileProfile(owner(), p);
    expect((await owner().query("SELECT count(*)::int AS n FROM research_compile_profiles WHERE profile_sha256 = $1", [sha])).rows[0].n).toBe(1);
  });

  it("the canonical form is order-independent (same hash regardless of remapping order / toml-vs-field source)", async () => {
    const a = deriveCompileProfile({ foundryToml: FOUNDRY, implicitRemappings: ["forge-std/=lib/forge-std/src/"] });
    const b = deriveCompileProfile({ foundryToml: FOUNDRY.replace("remappings = [\"@openzeppelin/=lib/openzeppelin-contracts/\", \"solmate/=lib/solmate/src/\"]", "remappings = [\"solmate/=lib/solmate/src/\", \"@openzeppelin/=lib/openzeppelin-contracts/\"]"), implicitRemappings: ["forge-std/=lib/forge-std/src/"] });
    expect(profileSha256(a)).toBe(profileSha256(b));
  });

  it("a tampered profile cannot even be stored: the self-verifying CHECK rejects a canonical that does not match the key", async () => {
    const p = deriveCompileProfile({ foundryToml: FOUNDRY, solcFallback: "0.8.24" });
    const sha = profileSha256(p);
    // canonical says via_ir:false but the key is for via_ir:true -> CHECK violation (23514)
    expect(await code(owner().query(
      `INSERT INTO research_compile_profiles (profile_sha256, canonical, solc_version, via_ir, optimizer_enabled, optimizer_runs, evm_version) VALUES ($1,$2,'0.8.24',false,true,200,'paris')`,
      [sha, canonicalProfile({ ...p, via_ir: false })]))).toBe("23514");
    // reading an absent profile raises not-found
    expect(await code(readCompileProfile(owner(), "a".repeat(64)))).toMatch(/not found|no_data_found|P0002|02000/);
  });

  it("rolls back exactly: the table and read function are gone", async () => {
    const { readFileSync } = await import("node:fs"); const { join } = await import("node:path"); const { REPO_ROOT } = await import("./harness.js");
    const r = (f: string) => owner().query(readFileSync(join(REPO_ROOT, "db/drafts/s1-memory-core", f), "utf8"));
    await r("0027_snapshot_compile_profile.rollback.sql"); // reverse order: the snapshot link and recipes FK-depend on profiles
    await r("0026_deployment_recipes.rollback.sql");
    await r("0025_compile_profiles.rollback.sql");
    expect((await owner().query("SELECT to_regclass('research_compile_profiles') AS a")).rows[0].a).toBeNull();
    expect((await owner().query("SELECT count(*)::int AS n FROM pg_proc WHERE proname = 'research_read_compile_profile'")).rows[0].n).toBe(0);
  });
});
