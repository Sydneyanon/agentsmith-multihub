import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { FOUNDRY_VERSION } from "../capabilities.js";
import { inputManifestSha256, materialise, runFixed, SANDBOX_WORK, sha256, toolVersion, type SandboxLimits, type ToolFailure } from "./run-tool.js";
import { selectSolc } from "./solc-select.js";
import { fileSha256, type ToolManifestEntry, type VerifiedTools } from "./tools-image.js";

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
  image?: VerifiedTools; sandboxLimits?: Partial<SandboxLimits> }): Promise<ForgeRun | { ok: false; failure: ToolFailure }> {
  const started = Date.now();
  const t: ForgeTest = "files" in input.test ? input.test : { files: [input.test], matchTest: "." };
  if (!t.files.length || t.files.some((f) => !/^test\/([A-Za-z0-9_-]+\/)*[A-Za-z0-9_-]+(\.t)?\.sol$/.test(f.path)) || !t.files.some((f) => f.path.endsWith(".t.sol"))) return { ok: false, failure: { code: "input_invalid", detail: "tests must be test/<name>.sol files, with at least one test/<name>.t.sol" } };
  if (!/^[A-Za-z0-9_.|*^$()-]{1,200}$/.test(t.matchTest)) return { ok: false, failure: { code: "input_invalid", detail: "matchTest must be a plain test-name pattern" } };
  const image = input.image; let solcBin = input.solcBin; let solcVersion: string | null = null;
  if (image) {
    const choices = t.files.filter((f) => f.path.endsWith(".t.sol")).map((f) => selectSolc(f.content.toString("utf8"), [...image.solc.keys()]));
    const bad = choices.find((c) => !c.ok); if (bad && !bad.ok) return { ok: false, failure: { code: "input_invalid", detail: `test pragma: ${bad.detail}` } };
    solcVersion = choices.map((c) => (c.ok ? c.version : "")).sort()[0]!; solcBin = image.solc.get(solcVersion)!;
  }
  const forgeBin = image ? image.forgeBin : input.forgeBin;
  const sandbox = image ? { image: image.root, ...(input.sandboxLimits ? { limits: input.sandboxLimits } : {}) } : undefined;
  const toml = Buffer.from(foundryToml(solcBin, !!image, image?.forgeStdSrc), "utf8");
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
