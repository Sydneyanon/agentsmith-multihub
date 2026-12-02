import { createHash } from "node:crypto";
import type { Pool, PoolClient } from "pg";

type Db = Pick<PoolClient, "query">;

/**
 * Deployment-recipe storage (USX slice S1 / full-plan M5 storage; draft 0026). A recipe is stored content-addressed and bound to the
 * compile profile it builds under. The recipe body is arbitrary structured data here (its derivation and schema are a later milestone,
 * S2); storage keeps it immutable, hashed and linked to a compile profile. Requires draft 0026 (and 0025).
 */
export type DeploymentRecipe = Record<string, unknown>;

/** Deterministic JSON: object keys sorted recursively, so the hash is stable regardless of key order. */
function stable(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(stable);
  if (v && typeof v === "object") return Object.fromEntries(Object.keys(v as object).sort().map((k) => [k, stable((v as Record<string, unknown>)[k])]));
  return v;
}
export function canonicalRecipe(profileSha256: string, recipe: DeploymentRecipe): string {
  if (!/^[a-f0-9]{64}$/.test(profileSha256)) throw new Error("profile_sha256 must be a 64-hex string");
  return JSON.stringify({ profile_sha256: profileSha256, recipe: stable(recipe) });
}
export const recipeSha256 = (profileSha256: string, recipe: DeploymentRecipe): string =>
  createHash("sha256").update(Buffer.from(canonicalRecipe(profileSha256, recipe), "utf8")).digest("hex");

/** Store a recipe bound to a compile profile (content-addressed, idempotent). The profile must already exist (FK). Returns the sha256. */
export async function storeDeploymentRecipe(db: Db, profileSha256: string, recipe: DeploymentRecipe): Promise<string> {
  const canonical = canonicalRecipe(profileSha256, recipe);
  const sha = createHash("sha256").update(Buffer.from(canonical, "utf8")).digest("hex");
  await db.query(
    "INSERT INTO research_deployment_recipes (recipe_sha256, canonical, profile_sha256) VALUES ($1,$2,$3) ON CONFLICT (recipe_sha256) DO NOTHING",
    [sha, canonical, profileSha256]);
  return sha;
}

/** Read a recipe by hash (the database re-hashes on read); returns the compile-profile link and the recipe body. */
export async function readDeploymentRecipe(db: Pool | Db, sha256: string): Promise<{ profile_sha256: string; recipe: DeploymentRecipe }> {
  const r = await db.query<{ canonical: string }>("SELECT research_read_deployment_recipe($1) AS canonical", [sha256]);
  const parsed = JSON.parse(r.rows[0]!.canonical) as { profile_sha256: string; recipe: DeploymentRecipe };
  return parsed;
}
