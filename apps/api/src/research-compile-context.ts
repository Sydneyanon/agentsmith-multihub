import type { Pool, PoolClient } from "pg";
import { dependencyManifestOfRun } from "./acquisition/dependency-step.js";
import { usableRemappings } from "./acquisition/dependencies.js";
import { deriveCompileProfile, readCompileProfile, storeCompileProfile, type CompileProfile } from "./research-compile-profiles.js";
import { readDeploymentRecipe } from "./research-deployment-recipes.js";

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

// ── M3 increment B: the shared verified compile-context loader ───────────────────────────────────────────────────────────────────
// One loader every engine will read from (increments C–E), so forge, Slither and the Foundry templates compile from one recorded,
// re-verified source instead of three ad-hoc derivations. Strict by construction: load profile/recipe by their recorded hashes,
// re-verify integrity on read (the DB read functions re-hash), reject unsupported settings explicitly, and raise a DISTINCT typed error
// for each failure mode. There is NO fallback to ad-hoc compiler settings — a new research run without a verified profile fails here.

export type CompileContextErrorCode =
  | "profile_missing" // the snapshot has no recorded profile link (or the linked profile row is gone)
  | "profile_tampered" // the stored profile's canonical no longer hashes to its key (read-time re-hash failed)
  | "recipe_missing" // a recipe sha was requested but no such recipe is stored
  | "recipe_tampered" // the stored recipe's canonical no longer hashes to its key
  | "recipe_mismatch" // the requested recipe is bound to a different compile profile than this snapshot's
  | "unsupported_setting"; // a setting the pinned tools image / toolchain cannot honour (named field) — never silently omitted

export class CompileContextError extends Error {
  constructor(readonly code: CompileContextErrorCode, message: string, readonly field?: string) {
    super(message);
    this.name = "CompileContextError";
  }
}

/** What the pinned tools image supports. Built from a `VerifiedTools` image in production; constructed directly in tests. */
export interface SupportedSettings {
  readonly solc: ReadonlySet<string>;
}
/** Derive the supported-settings descriptor from a verified tools image (its installed solc set is authoritative). */
export function supportedFromImage(image: { solc: ReadonlyMap<string, string> }): SupportedSettings {
  return { solc: new Set(image.solc.keys()) };
}

// Documented toolchain rules (solc facts; mirror when each setting became selectable in solc's --evm-version / --via-ir). An evm_version
// outside EVM_RECOGNIZED, or below its minimum solc, or via-IR on too-old solc, is an explicit unsupported_setting — never dropped.
const EVM_RECOGNIZED: ReadonlySet<string> = new Set([
  "homestead", "tangerineWhistle", "spuriousDragon", "byzantium", "constantinople", "petersburg",
  "istanbul", "berlin", "london", "paris", "shanghai", "cancun",
]);
const EVM_MIN_SOLC: Readonly<Record<string, string>> = { paris: "0.8.18", shanghai: "0.8.20", cancun: "0.8.24" };
const VIA_IR_MIN_SOLC = "0.8.13";

/** Compare dotted solc versions numerically (major.minor.patch). */
function cmpSolc(a: string, b: string): number {
  const pa = a.split(".").map(Number), pb = b.split(".").map(Number);
  for (let i = 0; i < 3; i++) { const d = (pa[i] ?? 0) - (pb[i] ?? 0); if (d !== 0) return d > 0 ? 1 : -1; }
  return 0;
}

/**
 * Validate every field of a compile profile against the pinned image + toolchain rules. Each unhandled or unsupported value raises a
 * named `unsupported_setting`; nothing is silently ignored. Returns normally only when the whole profile is honourable as recorded.
 */
export function validateProfileSupported(profile: CompileProfile, supported: SupportedSettings): void {
  if (!profile.solc_version) throw new CompileContextError("unsupported_setting", "profile has no solc_version", "solc_version");
  if (!supported.solc.has(profile.solc_version)) {
    throw new CompileContextError("unsupported_setting", `solc ${profile.solc_version} is not installed in the pinned tools image`, "solc_version");
  }
  if (profile.evm_version !== null) {
    if (!EVM_RECOGNIZED.has(profile.evm_version)) {
      throw new CompileContextError("unsupported_setting", `evm_version "${profile.evm_version}" is not a recognized EVM target`, "evm_version");
    }
    const min = EVM_MIN_SOLC[profile.evm_version];
    if (min && cmpSolc(profile.solc_version, min) < 0) {
      throw new CompileContextError("unsupported_setting", `evm_version "${profile.evm_version}" requires solc >= ${min}, profile pins ${profile.solc_version}`, "evm_version");
    }
  }
  if (profile.via_ir && cmpSolc(profile.solc_version, VIA_IR_MIN_SOLC) < 0) {
    throw new CompileContextError("unsupported_setting", `via_ir requires solc >= ${VIA_IR_MIN_SOLC}, profile pins ${profile.solc_version}`, "via_ir");
  }
  if (!Number.isInteger(profile.optimizer_runs) || profile.optimizer_runs < 0) {
    throw new CompileContextError("unsupported_setting", `optimizer_runs must be a non-negative integer (got ${String(profile.optimizer_runs)})`, "optimizer_runs");
  }
}

/** The profile's remappings as Foundry remapping strings (`[context:]prefix=target`), the authoritative set every engine uses. */
export function profileRemappingStrings(profile: CompileProfile): string[] {
  return profile.remappings.map((r) => `${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target}`);
}

/** Map a pg read-function error to the right context code: P0002 (no_data_found) = missing, 23514 (check_violation) = tampered. */
function classifyReadError(e: unknown): "missing" | "tampered" | null {
  const codeVal = (e as { code?: string }).code;
  if (codeVal === "P0002" || codeVal === "02000") return "missing";
  if (codeVal === "23514") return "tampered";
  return null;
}

export type VerifiedCompileContext = {
  profile_sha256: string;
  profile: CompileProfile;
  remappings: string[];
  recipe_sha256?: string;
  recipe?: Record<string, unknown>;
};

/**
 * Load the verified compile context for a snapshot: the recorded profile (by its hash, re-verified on read, validated against the image)
 * and, when `recipeSha256` is given, the recorded recipe (by its hash, re-verified, and checked to belong to this snapshot's profile).
 * Raises a distinct CompileContextError for each failure mode; never falls back to ad-hoc settings.
 */
export async function loadVerifiedCompileContext(
  db: Pool | Db,
  input: { snapshotId: string; recipeSha256?: string },
  supported: SupportedSettings,
): Promise<VerifiedCompileContext> {
  const link = (await db.query<{ profile_sha256: string }>(
    "SELECT profile_sha256 FROM research_snapshot_compile_profiles WHERE snapshot_id = $1", [input.snapshotId])).rows[0];
  if (!link) throw new CompileContextError("profile_missing", `snapshot ${input.snapshotId} has no recorded compile profile`);

  let profile: CompileProfile;
  try {
    profile = await readCompileProfile(db, link.profile_sha256);
  } catch (e) {
    const kind = classifyReadError(e);
    if (kind === "missing") throw new CompileContextError("profile_missing", `linked profile ${link.profile_sha256} is not stored`);
    if (kind === "tampered") throw new CompileContextError("profile_tampered", `profile ${link.profile_sha256} failed its read-time hash check`);
    throw e;
  }
  validateProfileSupported(profile, supported);

  const ctx: VerifiedCompileContext = { profile_sha256: link.profile_sha256, profile, remappings: profileRemappingStrings(profile) };

  if (input.recipeSha256) {
    let recipe: { profile_sha256: string; recipe: Record<string, unknown> };
    try {
      recipe = (await readDeploymentRecipe(db, input.recipeSha256)) as { profile_sha256: string; recipe: Record<string, unknown> };
    } catch (e) {
      const kind = classifyReadError(e);
      if (kind === "missing") throw new CompileContextError("recipe_missing", `recipe ${input.recipeSha256} is not stored`);
      if (kind === "tampered") throw new CompileContextError("recipe_tampered", `recipe ${input.recipeSha256} failed its read-time hash check`);
      throw e;
    }
    if (recipe.profile_sha256 !== link.profile_sha256) {
      throw new CompileContextError("recipe_mismatch", `recipe ${input.recipeSha256} is bound to profile ${recipe.profile_sha256}, not this snapshot's ${link.profile_sha256}`);
    }
    ctx.recipe_sha256 = input.recipeSha256;
    ctx.recipe = recipe.recipe;
  }

  return ctx;
}
