import type { Pool, PoolClient } from "pg";
import { dependencyManifestOfRun } from "./acquisition/dependency-step.js";
import { usableRemappings } from "./acquisition/dependencies.js";
import { deriveCompileProfile, readCompileProfile, storeCompileProfile, type CompileProfile } from "./research-compile-profiles.js";

type Db = Pick<PoolClient, "query">;

/**
 * M3 increment A (USX slice, draft 0027): derive the compile profile for a run/snapshot and link it to the snapshot, so later increments
 * (forge, Slither, the Foundry templates) all compile from one recorded, verified source instead of re-deriving ad hoc. The solc version
 * must be determined (foundry.toml `[profile.default]` solc, or an explicit resolvedSolc); an undetermined solc is a clear failure, not a
 * silent empty value. DEV-ONLY (requires drafts 0025 + 0027). Idempotent (the snapshot is immutable → one profile).
 */
export class UndeterminedSolcError extends Error {
  constructor(public readonly context: string) { super(`compile profile for ${context}: solc version is undetermined (no [profile.default] solc in foundry.toml and no resolvedSolc given)`); this.name = "UndeterminedSolcError"; }
}

/** Core: derive from an explicit foundry.toml + implicit remappings, store, and link to the snapshot. Returns the profile sha256. */
export async function recordCompileProfileForSnapshot(
  db: Db,
  snapshotId: string,
  input: { foundryToml?: string; implicitRemappings?: readonly string[]; resolvedSolc?: string; derivedBy?: string },
): Promise<string> {
  const profile = deriveCompileProfile({ ...(input.foundryToml !== undefined ? { foundryToml: input.foundryToml } : {}), implicitRemappings: [...(input.implicitRemappings ?? [])], ...(input.resolvedSolc ? { solcFallback: input.resolvedSolc } : {}) });
  if (!profile.solc_version) throw new UndeterminedSolcError(`snapshot ${snapshotId}`);
  const sha = await storeCompileProfile(db, profile);
  await db.query(
    "INSERT INTO research_snapshot_compile_profiles (snapshot_id, profile_sha256, derived_by) VALUES ($1,$2,$3) ON CONFLICT (snapshot_id) DO NOTHING",
    [snapshotId, sha, input.derivedBy ?? "acquisition"]);
  return sha;
}

/**
 * Run-level: read the run's sealed snapshot foundry.toml and dependency-manifest remappings, then record+link the profile. A run with no
 * foundry.toml and no resolvedSolc cannot have a profile → clear failure (never a silent fallback).
 */
export async function recordCompileProfileForRun(db: Db, runId: string, opts: { resolvedSolc?: string; derivedBy?: string } = {}): Promise<{ snapshotId: string; profile_sha256: string }> {
  const snap = (await db.query<{ id: string }>(
    "SELECT id FROM repo_snapshots WHERE workflow_run_id = $1 AND sealed_at IS NOT NULL ORDER BY sealed_at DESC LIMIT 1", [runId])).rows[0];
  if (!snap) throw new Error(`run ${runId} has no sealed snapshot`);
  const toml = (await db.query<{ content: Buffer }>(
    `SELECT b.content FROM repo_snapshot_files f JOIN research_blobs b ON b.content_sha256 = f.blob_sha256
       WHERE f.snapshot_id = $1 AND (f.path = 'foundry.toml' OR f.path LIKE '%/foundry.toml') ORDER BY length(f.path) LIMIT 1`, [snap.id])).rows[0];
  const manifest = await dependencyManifestOfRun(db as Pick<Pool, "query">, runId);
  const implicitRemappings = manifest.manifest ? usableRemappings(manifest.manifest) : [];
  const sha = await recordCompileProfileForSnapshot(db, snap.id, {
    ...(toml ? { foundryToml: toml.content.toString("utf8") } : {}),
    implicitRemappings,
    ...(opts.resolvedSolc ? { resolvedSolc: opts.resolvedSolc } : {}),
    ...(opts.derivedBy ? { derivedBy: opts.derivedBy } : {}),
  });
  return { snapshotId: snap.id, profile_sha256: sha };
}

/** Read the compile profile linked to a snapshot (verified by hash), or null if none is recorded. */
export async function compileProfileOfSnapshot(db: Pool | Db, snapshotId: string): Promise<{ profile_sha256: string; profile: CompileProfile } | null> {
  const row = (await db.query<{ profile_sha256: string }>("SELECT profile_sha256 FROM research_snapshot_compile_profiles WHERE snapshot_id = $1", [snapshotId])).rows[0];
  if (!row) return null;
  return { profile_sha256: row.profile_sha256, profile: await readCompileProfile(db, row.profile_sha256) };
}
