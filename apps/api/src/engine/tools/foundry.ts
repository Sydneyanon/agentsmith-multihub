import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FOUNDRY_VERSION } from "../capabilities.js";
import { inputManifestSha256, materialise, runFixed, SANDBOX_WORK, sha256, toolVersion, type SandboxLimits, type ToolFailure } from "./run-tool.js";
import { selectSolc } from "./solc-select.js";
import { fileSha256, type ToolManifestEntry, type VerifiedTools } from "./tools-image.js";
import type { CompileProfile } from "../../research-compile-profiles.js";

/**
 * Foundry as an independent VALIDATION capability (plane 2, T-202). Given the sealed snapshot and one reproducing test (test/*.sol files
 * written by someone other than the claim's producer), it runs `forge test --match-test` offline, pinned, with the solc binary given
 * explicitly, and reports passed/failed per test plus the reproducibility record. A passing test becomes an evaluation by `foundry-forge`
 * next to the claim: technical evidence by a party other than the producer, never the claim's own proof. Assignable only where the
 * pinned binaries are present; a persistent install is A39.
 */
export const FORGE_ARGS = (matchTest: string) => ["test", "--offline", "--json", "--match-test", matchTest];
export type ForgeRun = { ok: true; version: string; inputManifestSha256: string; testSha256: string; rawOutput: string; rawOutputSha256: string; durationMs: number; results: Array<{ test: string; passed: boolean; reason: string | null }>;
  /** C4 provenance: forge and solc used (name, version, sha256); `verified` only when they came from the lock-verified image */
  manifest: ToolManifestEntry[]; verified: boolean;
  /** the process exit code and the tail of stderr (paths of the private directory replaced) */ exitCode: number | null; stderrTail: string };
/**
 * The generated foundry.toml. FFI is explicitly off and the cheatcode file system is closed (`fs_permissions = []`): a test can neither
 * start a process nor read or write a file through cheatcodes. In the sandbox, build output and cache go to the private workspace (the
 * snapshot is mounted read-only). Offline; solc is given explicitly, so nothing is downloaded.
 */
export function foundryToml(solcBin: string, sandboxed: boolean, forgeStdSrc?: string): string {
  // stage 4: the verified forge-std of the image, by remapping; the compiler may read it (read-only mount), nothing else outside the project
  const std = forgeStdSrc ? `remappings = ["forge-std/=${forgeStdSrc.replace(/"/g, "")}/"]\nallow_paths = ["${forgeStdSrc.replace(/"/g, "")}"]\n` : "";
  return `[profile.default]\n${std}src = "."\ntest = "test"\nlibs = ["lib"]\noffline = true\nffi = false\nfs_permissions = []\nauto_detect_solc = false\nsolc = "${solcBin.replace(/"/g, "")}"\n`
    + (sandboxed ? `out = "${SANDBOX_WORK}/out"\ncache_path = "${SANDBOX_WORK}/cache"\nbroadcast = "${SANDBOX_WORK}/broadcast"\n` : "");
}

const sanitize = (s: string) => s.replace(/["\n\r]/g, "");

/**
 * M3 increment C: the research-path foundry.toml, generated from a VERIFIED compile profile (not from the test's pragma, not from bare
 * defaults). Every compiler setting is the recorded one: solc (the image binary for `profile.solc_version`), via_ir, optimizer,
 * optimizer_runs, evm_version, and the full remapping set. Explicit remappings pass through verbatim; the forge-std implicit remapping
 * keeps its prefix and is bound to the pinned image's verified forge-std (with allow_paths) so compilation is reproducible. The sandbox
 * security settings are identical to `foundryToml` (ffi off, fs_permissions closed, offline, auto_detect_solc off). Nothing is omitted or
 * silently replaced: a setting the profile carries is rendered, and a solc the image lacks is rejected upstream (see `forgeInvocation`).
 */
export function researchFoundryToml(profile: CompileProfile, solcBin: string, sandboxed: boolean, forgeStdSrc?: string): string {
  const remaps: string[] = []; let allowForgeStd = "";
  for (const r of profile.remappings) {
    if (r.prefix === "forge-std/" && forgeStdSrc) { const src = sanitize(forgeStdSrc); remaps.push(`forge-std/=${src}/`); allowForgeStd = src; }
    else remaps.push(sanitize(`${r.context ? `${r.context}:` : ""}${r.prefix}=${r.target}`));
  }
  const remapLine = remaps.length ? `remappings = [${remaps.map((s) => `"${s}"`).join(", ")}]\n` : "";
  const allowLine = allowForgeStd ? `allow_paths = ["${allowForgeStd}"]\n` : "";
  const evm = profile.evm_version ? `evm_version = "${sanitize(profile.evm_version)}"\n` : "";
  return `[profile.default]\n${remapLine}${allowLine}src = "."\ntest = "test"\nlibs = ["lib"]\noffline = true\nffi = false\nfs_permissions = []\nauto_detect_solc = false\nsolc = "${sanitize(solcBin)}"\n`
    + `via_ir = ${profile.via_ir}\noptimizer = ${profile.optimizer_enabled}\noptimizer_runs = ${profile.optimizer_runs}\n${evm}`
    + (sandboxed ? `out = "${SANDBOX_WORK}/out"\ncache_path = "${SANDBOX_WORK}/cache"\nbroadcast = "${SANDBOX_WORK}/broadcast"\n` : "");
}

/**
 * Resolve WHAT forge will run: the generated foundry.toml, the solc binary + version, and the forge binary — without executing anything,
 * so "what Forge receives" is independently testable. Two paths, selected by whether a verified compile `profile` is supplied:
 *   - VERIFIED research path (profile present): solc, via_ir, optimizer, evm and remappings all come from the profile; the pragma is NOT
 *     consulted (no `selectSolc`). Requires the pinned image; a solc the image lacks is a clear failure naming the field.
 *   - historical/compat path (no profile): the pre-existing pragma-derived behavior (`selectSolc` over the image's solc set, forge-std-only
 *     toml), kept only under the documented temporary backward-compat policy (db/drafts/s1-memory-core/README.md) until this engine's
 *     migration is complete.
 */
export function forgeInvocation(input: { testFiles: ReadonlyArray<{ path: string; content: Buffer }>; image?: VerifiedTools; solcBin: string; forgeBin: string; profile?: CompileProfile }):
  { ok: true; toml: string; solcBin: string; solcVersion: string | null; forgeBin: string } | { ok: false; failure: ToolFailure } {
  if (input.profile) {
    if (!input.image) return { ok: false, failure: { code: "input_invalid", detail: "a verified compile profile requires the pinned tools image" } };
    const v = input.profile.solc_version;
    const bin = input.image.solc.get(v);
    if (!bin) return { ok: false, failure: { code: "input_invalid", detail: `unsupported_setting: solc ${v} is not installed in the pinned tools image (field: solc_version)` } };
    return { ok: true, toml: researchFoundryToml(input.profile, bin, true, input.image.forgeStdSrc), solcBin: bin, solcVersion: v, forgeBin: input.image.forgeBin };
  }
  if (input.image) {
    const choices = input.testFiles.filter((f) => f.path.endsWith(".t.sol")).map((f) => selectSolc(f.content.toString("utf8"), [...input.image!.solc.keys()]));
    const bad = choices.find((c) => !c.ok); if (bad && !bad.ok) return { ok: false, failure: { code: "input_invalid", detail: `test pragma: ${bad.detail}` } };
    const solcVersion = choices.map((c) => (c.ok ? c.version : "")).sort()[0]!; const bin = input.image.solc.get(solcVersion)!;
    return { ok: true, toml: foundryToml(bin, true, input.image.forgeStdSrc), solcBin: bin, solcVersion, forgeBin: input.image.forgeBin };
  }
  return { ok: true, toml: foundryToml(input.solcBin, false), solcBin: input.solcBin, solcVersion: null, forgeBin: input.forgeBin };
}

export function parseForgeJson(raw: string): Array<{ test: string; passed: boolean; reason: string | null }> | ToolFailure {
  let doc: Record<string, { test_results?: Record<string, { status?: string; reason?: string | null }> }>;
  try { doc = JSON.parse(raw); } catch { return { code: "output_invalid", detail: "forge did not print JSON" }; }
  const out: Array<{ test: string; passed: boolean; reason: string | null }> = [];
  for (const [suite, v] of Object.entries(doc)) for (const [test, r] of Object.entries(v.test_results ?? {})) out.push({ test: `${suite}::${test}`, passed: r.status === "Success", reason: r.reason ?? null });
  return out.length ? out : { code: "output_invalid", detail: "no test results" };
}

/** One reproducing test: one or more files under test/ (helpers allowed), at least one *.t.sol, and the test function(s) to run. */
export type ForgeTest = { files: ReadonlyArray<{ path: string; content: Buffer }>; matchTest: string };
export async function runForgeTest(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; test: ForgeTest | { path: string; content: Buffer }; forgeBin: string; solcBin: string; timeoutMs?: number;
  /** C4: the verified tools image; forge and solc then come from it (solc: the highest pinned version every test file's pragma allows) and forge runs in the sandbox */
  image?: VerifiedTools; sandboxLimits?: Partial<SandboxLimits>;
  /** M3-C: compile from a verified compile profile (solc/via_ir/optimizer/evm/remappings), not the test pragma. Requires `image`. */
  compile?: { profile: CompileProfile } }): Promise<ForgeRun | { ok: false; failure: ToolFailure }> {
  const started = Date.now();
  const t: ForgeTest = "files" in input.test ? input.test : { files: [input.test], matchTest: "." };
  if (!t.files.length || t.files.some((f) => !/^test\/([A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(\.t)?\.sol$/.test(f.path)) || !t.files.some((f) => f.path.endsWith(".t.sol"))) return { ok: false, failure: { code: "input_invalid", detail: "tests must be test/<name>.sol files, with at least one test/<name>.t.sol" } };
  if (!/^[A-Za-z0-9_.|*^$()-]{1,200}$/.test(t.matchTest)) return { ok: false, failure: { code: "input_invalid", detail: "matchTest must be a plain test-name pattern" } };
  const image = input.image;
  const inv = forgeInvocation({ testFiles: t.files, ...(image ? { image } : {}), solcBin: input.solcBin, forgeBin: input.forgeBin, ...(input.compile ? { profile: input.compile.profile } : {}) });
  if (!inv.ok) return { ok: false, failure: inv.failure };
  const { solcBin, solcVersion, forgeBin } = inv;
  const sandbox = image ? { image: image.root, ...(input.sandboxLimits ? { limits: input.sandboxLimits } : {}) } : undefined;
  const toml = Buffer.from(inv.toml, "utf8");
  const testPaths = new Set(t.files.map((f) => f.path));
  if (input.files.some((f) => testPaths.has(f.path))) return { ok: false, failure: { code: "input_invalid", detail: "a test file would overwrite a snapshot file" } };
  const files = [...input.files.filter((f) => f.path !== "foundry.toml"), { path: "foundry.toml", content: toml }, ...t.files];
  const work = materialise(files); const home = mkdtempSync(join(tmpdir(), "agentsmith-tool-home-"));
  try {
    const v = await toolVersion(forgeBin, home, work.dir, sandbox); if ("code" in v) return { ok: false, failure: v };
    if (v.version !== FOUNDRY_VERSION) return { ok: false, failure: { code: "version_mismatch", detail: `forge ${v.version}; pinned ${FOUNDRY_VERSION}` } };
    const r = await runFixed(forgeBin, FORGE_ARGS(t.matchTest), { cwd: work.dir, timeoutMs: input.timeoutMs ?? 600_000, home, ...(sandbox ? { sandbox } : {}) });
    if (r.spawnError) return { ok: false, failure: { code: "tool_unavailable", detail: r.spawnError } };
    if (r.timedOut) return { ok: false, failure: { code: "timeout", detail: "forge test timed out" } };
    const results = parseForgeJson(r.stdout);
    if ("code" in results) return { ok: false, failure: /Compiler run failed|Error \(/.test(r.stderr + r.stdout) ? { code: "compile_failed", detail: r.stderr.slice(-2000) } : results };
    const stdout = r.stdout.split(work.dir).join("<snapshot>");
    return { ok: true, version: v.version, inputManifestSha256: inputManifestSha256(input.files), testSha256: inputManifestSha256(t.files), rawOutput: stdout, rawOutputSha256: sha256(stdout), durationMs: Date.now() - started, results, exitCode: r.exitCode, stderrTail: r.stderr.split(work.dir).join("<snapshot>").slice(-4000),
      ...provenance(image, v.version, forgeBin, solcBin, solcVersion) };
  } finally { work.cleanup(); rmSync(home, { recursive: true, force: true }); }
}

function provenance(image: VerifiedTools | undefined, forgeVersion: string, forgeBin: string, solcBin: string, solcVersion: string | null): { manifest: ToolManifestEntry[]; verified: boolean } {
  if (image) return { manifest: image.manifest.filter((m) => m.name === "forge" || m.name === "forge-std" || (m.name === "solc" && m.version === solcVersion)), verified: true };
  const sh = (p: string) => { try { return fileSha256(p); } catch { return "0".repeat(64); } };
  const u = "UNVERIFIED (a binary path from the environment; no lock check)";
  return { manifest: [{ name: "forge", version: forgeVersion, sha256: sh(forgeBin), kind: "file", checksum_source: u }, { name: "solc", version: "unknown", sha256: sh(solcBin), kind: "file", checksum_source: u }], verified: false };
}
