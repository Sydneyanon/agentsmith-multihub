import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { sha256 } from "../tools/run-tool.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import { derive3 } from "./derive-3.js";
import { preregistrationDigest } from "./registry.js";
import { preregistrationDigest2, REGISTRY_2_SHA256 } from "./registry-2.js";
import { preregistrationDigest3, RE_TEMPLATE_ID_3, REGISTRY_3_SHA256, TEMPLATE_AUTHOR_3 } from "./registry-3.js";
import { compileTarget, type CompileContext, type TemplateRun } from "./run-template.js";
import { authorTest3, templateFor3 } from "./template-author-3.js";
import type { TemplateAuthorInput } from "./template-author.js";

/**
 * CANDIDATE "lead -> test" path over registry 3 (B10, constructor arguments). Used ONLY by candidate code (its tests and
 * eval/brief/B10/qualify-3.ts): nothing in production, the workflow steps, the frozen brain cycle or the registry-2 path imports it (a
 * test checks the importers).
 *
 * The same run as `runTemplateReproduction2` (candidate-2.ts, not edited): compile with the pinned solc (the frozen `compileTarget`),
 * author from the anchor, class and compiler artefact only, run forge twice offline (the frozen `runForgeTest`), derive. Only the author
 * and the derivation are registry 3's. Its record has the frozen TemplateRun shape; `author.registry_sha256` and
 * `author.preregistration_digest` are registry 3's, and registry 2's and the frozen digest are recorded beside them.
 */
export type Route3 = { cls: string; template: string; registry: "registry-3" | "frozen" };
export function routeClass3(engineClass: string): Route3 | null {
  const cls = engineClass === "arithmetic" ? "integer-overflow" : engineClass;
  const t = templateFor3(cls); if (!t) return null;
  return { cls, template: t.id, registry: t.id === RE_TEMPLATE_ID_3 ? "registry-3" : "frozen" };
}

export type TemplateRun3 = TemplateRun & { candidate: { registry: "registry-3"; registry_2_sha256: string; preregistration_digest_2: string; frozen_preregistration_digest: string; route: Route3 | null } };

export async function runTemplateReproduction3(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; anchor: TemplateAuthorInput["anchor"]; cls: string; image: VerifiedTools; timeoutMs?: number; context?: CompileContext }): Promise<TemplateRun3> {
  const author = { id: TEMPLATE_AUTHOR_3.id, version: TEMPLATE_AUTHOR_3.version, analysis_family: TEMPLATE_AUTHOR_3.analysisFamily, template: null as string | null, registry_sha256: REGISTRY_3_SHA256, preregistration_digest: preregistrationDigest3(), facts_used: null as Record<string, unknown> | null, test_sha256: null as string | null };
  const candidate = { registry: "registry-3" as const, registry_2_sha256: REGISTRY_2_SHA256, preregistration_digest_2: preregistrationDigest2(), frozen_preregistration_digest: preregistrationDigest(), route: routeClass3(input.cls) };
  const base = { author, candidate, compile: null, forge: null, test: null, rawOutputs: [] as string[] };
  const comp = await compileTarget({ files: input.files, path: input.anchor.file, contract: input.anchor.contract, image: input.image, ...(input.context ? { context: input.context } : {}) });
  if (!comp.ok) return { ...base, status: "abstained", derived: null, abstention: { code: comp.failure.code === "compile_failed" ? "old_solidity_not_compiled" : comp.failure.code, reason: comp.failure.detail }, compile: { failure: comp.failure, failedAttempts: comp.failedAttempts } };
  const { abi, bytecode, ok: _ok, ...compRec } = comp; void _ok;
  const compile = { ...compRec, bytecode_sha256: sha256(Buffer.from(bytecode, "hex")) };
  const a = authorTest3({ anchor: input.anchor, cls: input.cls, artefact: { abi, bytecode, compiler: `solc ${comp.solc}` } });
  if (!a.ok) return { ...base, compile, status: "abstained", derived: null, abstention: { code: a.code, reason: a.reason } };
  const test = a.files[0]!; author.template = a.template.id; author.facts_used = a.facts_used; author.test_sha256 = sha256(test.content);
  const forgeTest = { files: [{ path: test.path, content: Buffer.from(test.content, "utf8") }], matchTest: a.matchTest };
  const runs: ForgeRun[] = [];
  for (let i = 0; i < 2; i++) {
    const r = await runForgeTest({ files: [], test: forgeTest, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 600_000 });
    if (!r.ok) return { ...base, compile, test, status: "tool_failed", derived: null, failure: r.failure };
    runs.push(r);
  }
  const derived = derive3(a.template, runs[0]!.results, runs[1]!.results, a.observations, { toolsVerified: runs.every((r) => r.verified) });
  return { author, candidate, compile, test, status: "derived", derived, rawOutputs: runs.map((r) => r.rawOutput),
    forge: { version: runs[0]!.version, manifest: runs[0]!.manifest, verified: runs.every((r) => r.verified), runs: runs.map((r) => ({ raw_output_sha256: r.rawOutputSha256, duration_ms: r.durationMs, exit_code: r.exitCode, stderr_tail: r.stderrTail, results: r.results })) } };
}
