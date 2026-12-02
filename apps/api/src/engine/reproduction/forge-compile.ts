import type { PoolClient } from "pg";
import { CompileContextError, loadVerifiedCompileContext, supportedFromImage } from "../../research-compile-context.js";
import type { CompileProfile } from "../../research-compile-profiles.js";
import type { VerifiedTools } from "../tools/tools-image.js";

/**
 * M3 increment C — the Forge path's single entry to the verified compile context. Loads the snapshot's recorded compile profile through
 * the shared loader (by hash, re-verified, validated against this image's installed solc set), then resolves `solc_version` to the image's
 * verified solc binary for forge. Every failure is the loader's distinct, typed CompileContextError (profile_missing / profile_tampered /
 * recipe_missing / recipe_tampered / recipe_mismatch / unsupported_setting with the offending field) — there is no fallback to ad-hoc
 * settings. The result feeds `runForgeTest({ compile: { profile } })`, which renders the research foundry.toml from these exact values.
 */
export type ForgeCompile = { profile: CompileProfile; solcBin: string; forgeStdSrc?: string; remappings: string[]; profile_sha256: string; recipe_sha256?: string };

export async function forgeCompileForSnapshot(
  db: Pick<PoolClient, "query">,
  input: { snapshotId: string; recipeSha256?: string },
  image: VerifiedTools,
): Promise<ForgeCompile> {
  const ctx = await loadVerifiedCompileContext(db, input, supportedFromImage(image));
  const solcBin = image.solc.get(ctx.profile.solc_version);
  // The loader already validated solc ∈ the image's installed set; this is defence in depth and keeps the typed, field-named error.
  if (!solcBin) throw new CompileContextError("unsupported_setting", `solc ${ctx.profile.solc_version} is not installed in the pinned tools image`, "solc_version");
  return {
    profile: ctx.profile, solcBin, remappings: ctx.remappings, profile_sha256: ctx.profile_sha256,
    ...(image.forgeStdSrc ? { forgeStdSrc: image.forgeStdSrc } : {}),
    ...(ctx.recipe_sha256 ? { recipe_sha256: ctx.recipe_sha256 } : {}),
  };
}
