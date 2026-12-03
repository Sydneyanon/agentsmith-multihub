import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { materialise, runFixed, sha256, type ToolFailure } from "../tools/run-tool.js";
import { selectSolc } from "../tools/solc-select.js";
import type { ToolManifestEntry, VerifiedTools } from "../tools/tools-image.js";
import { profileRemappingStrings } from "../../research-compile-context.js";
import type { CompileProfile } from "../../research-compile-profiles.js";
import { derive, type Derived } from "./derive.js";
import { preregistrationDigest, REGISTRY_SHA256, TEMPLATE_AUTHOR } from "./registry.js";
import { authorTest, type AbiEntry, type Authored, type TemplateAuthorInput } from "./template-author.js";

/**
 * One template reproduction (C4 stage 4), entirely on verified tools in the sandbox:
 *   1. compile the anchor's file of the sealed snapshot with the pinned solc its pragma selects (`solc --combined-json abi,bin`, no
 *      network, read-only sources): the ORIGINAL bytecode and the compiler's ABI;
 *   2. the deterministic template author writes the harness from the anchor, the class and that artefact only;
 *   3. forge (pinned, offline, ffi off, no file-system cheatcodes) runs the harness TWICE against that bytecode;
 *   4. the preregistered derivation turns both runs into one outcome.
 * Every raw output, exit code, digest and tool hash is returned for the record.
 */
export type CompiledTarget = { ok: true; abi: AbiEntry[]; bytecode: string; solc: string; solcSha256: string; sourceSha256: string; stdoutSha256: string; args: string[]; exitCode: number | null; failedAttempts: Array<{ solc: string; detail: string }>;
  /** every contract of the same compilation ("path:Name" -> creation bytecode), present ONLY when the caller asked (`withContracts`): the
   * measurement-only experiments @2 deploy linked libraries from it. Absent otherwise, so the template records keep their shape. */
  contracts?: Record<string, { bin: string }> };
/**
 * The compile context of a run with acquired dependencies (C3): the dependencies' Solidity files, each under its dependency path, and the
 * remappings whose target is really there (usableRemappings). Without it, every target that imports through a remapping (all of USX:
 * `@openzeppelin/...`, `@layerzerolabs/...`) failed to compile and the reproducer abstained before any template was tried.
 */
export type CompileContext = { dependencyFiles: ReadonlyArray<{ path: string; content: Buffer }>; remappings: readonly string[];
  /** M3-E: the run's VERIFIED compile profile. When present, the target is compiled with the recorded solc + via-IR/optimizer/evm and the
   * profile's remappings — the DEPLOYED build profile — not the pragma-selected solc with defaults. */
  profile?: CompileProfile };

/** M3-E: the solc CLI flags a compile profile implies (deployed build profile). Nothing is omitted: via-IR, optimizer, runs, evm as recorded. */
export function profileSolcArgs(p: CompileProfile): string[] {
  const a: string[] = [];
  if (p.via_ir) a.push("--via-ir");
  if (p.optimizer_enabled) a.push("--optimize", "--optimize-runs", String(p.optimizer_runs));
  if (p.evm_version) a.push("--evm-version", p.evm_version);
  return a;
}

/**
 * M3-E: resolve WHICH solc(s) compile the target and the argument prefix, as a pure function so it is testable without the image. With a
 * verified `profile`: the recorded solc is the ONLY candidate (no pragma, no lower-version fallback), and the prefix is the profile's
 * remappings + its via-IR/optimizer/evm flags; a solc the image lacks is a clear failure naming the field. Without a profile: the
 * pre-existing pragma selection and the context's remappings (documented temporary compat).
 */
export function targetCompilePlan(input: { source: Buffer; image: VerifiedTools; context?: CompileContext }):
  { ok: true; candidates: readonly string[]; argsPrefix: readonly string[] } | { ok: false; failure: ToolFailure } {
  const profile = input.context?.profile;
  if (profile) {
    if (!input.image.solc.has(profile.solc_version)) return { ok: false, failure: { code: "input_invalid", detail: `unsupported_setting: solc ${profile.solc_version} is not installed in the pinned tools image (field: solc_version)` } };
    return { ok: true, candidates: [profile.solc_version], argsPrefix: [...profileRemappingStrings(profile), ...profileSolcArgs(profile)] };
  }
  const c = selectSolc(input.source.toString("utf8"), [...input.image.solc.keys()]);
  if (!c.ok) return { ok: false, failure: { code: "compile_failed", detail: `${c.code}: ${c.detail}` } };
  return { ok: true, candidates: c.candidates, argsPrefix: [...(input.context?.remappings ?? [])] };
}

export async function compileTarget(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; path: string; contract: string; image: VerifiedTools; timeoutMs?: number; context?: CompileContext ; withContracts?: boolean; extraArgs?: readonly string[] }): Promise<CompiledTarget | { ok: false; failure: ToolFailure; failedAttempts: Array<{ solc: string; detail: string }> }> {
  const f = input.files.find((x) => x.path === input.path);
  const failedAttempts: Array<{ solc: string; detail: string }> = [];
  if (!f) return { ok: false, failure: { code: "input_invalid", detail: `${input.path} is not in the snapshot` }, failedAttempts };
  const plan = targetCompilePlan({ source: f.content, image: input.image, ...(input.context ? { context: input.context } : {}) });
  if (!plan.ok) return { ...plan, failedAttempts };
  const own = new Set(input.files.map((x) => x.path));
  const extra = (input.context?.dependencyFiles ?? []).filter((x) => !own.has(x.path)); // a dependency never overwrites a file of the snapshot
  const work = materialise([...input.files, ...extra]); const home = mkdtempSync(join(tmpdir(), "agentsmith-tool-home-"));
  try {
    for (const v of plan.candidates) {
      const bin = input.image.solc.get(v)!; const args = [...plan.argsPrefix, ...(input.extraArgs ?? []), "--combined-json", "abi,bin", input.path];
      const r = await runFixed(bin, args, { cwd: work.dir, timeoutMs: input.timeoutMs ?? 120_000, home, sandbox: { image: input.image.root } });
      if (r.spawnError) return { ok: false, failure: { code: "tool_unavailable", detail: `${r.spawnError}: ${r.stderr.slice(0, 300)}` }, failedAttempts };
      if (r.timedOut) return { ok: false, failure: { code: "timeout", detail: `solc ${v} timed out` }, failedAttempts };
      let doc: { contracts?: Record<string, { abi?: unknown; bin?: string }> } | null = null;
      try { doc = JSON.parse(r.stdout); } catch { doc = null; }
      const entry = doc?.contracts?.[`${input.path}:${input.contract}`];
      if (r.exitCode !== 0 || !entry) { failedAttempts.push({ solc: v, detail: (r.stderr.split(work.dir).join("<snapshot>").match(/^.*Error:.*$/m)?.[0] ?? `exit ${r.exitCode}; contract ${input.contract} not in the output`).slice(0, 300) }); continue; }
      const abi = (typeof entry.abi === "string" ? JSON.parse(entry.abi) : entry.abi) as AbiEntry[];
      const contracts = input.withContracts ? { contracts: Object.fromEntries(Object.entries(doc?.contracts ?? {}).map(([k, c]) => [k, { bin: String(c.bin ?? "") }])) } : {};
      return { ok: true, ...contracts, abi, bytecode: String(entry.bin ?? ""), solc: v, solcSha256: input.image.manifest.find((m) => m.name === "solc" && m.version === v)!.sha256, sourceSha256: sha256(f.content), stdoutSha256: sha256(r.stdout), args, exitCode: r.exitCode, failedAttempts };
    }
    return { ok: false, failure: { code: "compile_failed", detail: `${input.context?.profile ? `the recorded solc ${input.context.profile.solc_version}` : "no pinned solc the pragma allows"} compiled ${input.path}` }, failedAttempts };
  } finally { work.cleanup(); rmSync(home, { recursive: true, force: true }); }
}

export type TemplateRun = {
  status: "derived" | "abstained" | "tool_failed";
  derived: Derived | null; abstention?: { code: string; reason: string }; failure?: ToolFailure;
  author: { id: string; version: string; analysis_family: string; template: string | null; registry_sha256: string; preregistration_digest: string; facts_used: Record<string, unknown> | null; test_sha256: string | null };
  compile: Omit<CompiledTarget, "abi" | "bytecode" | "ok"> & { bytecode_sha256: string } | { failure: ToolFailure; failedAttempts: Array<{ solc: string; detail: string }> } | null;
  forge: { version: string; manifest: ToolManifestEntry[]; verified: boolean; runs: Array<{ raw_output_sha256: string; duration_ms: number; exit_code: number | null; stderr_tail: string; results: ForgeRun["results"] }> } | null;
  test: { path: string; content: string } | null; rawOutputs: string[];
};

export async function runTemplateReproduction(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; anchor: TemplateAuthorInput["anchor"]; cls: string; image: VerifiedTools; timeoutMs?: number; context?: CompileContext }): Promise<TemplateRun> {
  const author = { id: TEMPLATE_AUTHOR.id, version: TEMPLATE_AUTHOR.version, analysis_family: TEMPLATE_AUTHOR.analysisFamily, template: null as string | null, registry_sha256: REGISTRY_SHA256, preregistration_digest: preregistrationDigest(), facts_used: null as Record<string, unknown> | null, test_sha256: null as string | null };
  const base = { author, compile: null, forge: null, test: null, rawOutputs: [] as string[] };
  const comp = await compileTarget({ files: input.files, path: input.anchor.file, contract: input.anchor.contract, image: input.image, ...(input.context ? { context: input.context } : {}) });
  if (!comp.ok) return { ...base, status: "abstained", derived: null, abstention: { code: comp.failure.code === "compile_failed" ? "old_solidity_not_compiled" : comp.failure.code, reason: comp.failure.detail }, compile: { failure: comp.failure, failedAttempts: comp.failedAttempts } };
  const { abi, bytecode, ok: _ok, ...compRec } = comp; void _ok;
  const compile = { ...compRec, bytecode_sha256: sha256(Buffer.from(bytecode, "hex")) };
  const a: Authored = authorTest({ anchor: input.anchor, cls: input.cls, artefact: { abi, bytecode, compiler: `solc ${comp.solc}` } });
  if (!a.ok) return { ...base, compile, status: "abstained", derived: null, abstention: { code: a.code, reason: a.reason } };
  const test = a.files[0]!; author.template = a.template.id; author.facts_used = a.facts_used; author.test_sha256 = sha256(test.content);
  const forgeTest = { files: [{ path: test.path, content: Buffer.from(test.content, "utf8") }], matchTest: a.matchTest };
  const runs: ForgeRun[] = [];
  for (let i = 0; i < 2; i++) {
    const r = await runForgeTest({ files: [], test: forgeTest, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 600_000 });
    if (!r.ok) return { ...base, compile, test, status: "tool_failed", derived: null, failure: r.failure };
    runs.push(r);
  }
  const derived = derive(a.template, runs[0]!.results, runs[1]!.results, a.observations, { toolsVerified: runs.every((r) => r.verified) });
  return { author, compile, test, status: "derived", derived, rawOutputs: runs.map((r) => r.rawOutput),
    forge: { version: runs[0]!.version, manifest: runs[0]!.manifest, verified: runs.every((r) => r.verified), runs: runs.map((r) => ({ raw_output_sha256: r.rawOutputSha256, duration_ms: r.durationMs, exit_code: r.exitCode, stderr_tail: r.stderrTail, results: r.results })) } };
}
