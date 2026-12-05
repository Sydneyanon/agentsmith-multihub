import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { sha256 } from "../tools/run-tool.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import { derive2 } from "./derive-2.js";
import { preregistrationDigest } from "./registry.js";
import { preregistrationDigest2, REGISTRY_2_SHA256, TEMPLATE_AUTHOR_2 } from "./registry-2.js";
import { compileTarget, type CompileContext, type TemplateRun } from "./run-template.js";
import { authorTest2, RE_TEMPLATE_ID, templateFor2 } from "./template-author-2.js";
import type { TemplateAuthorInput } from "./template-author.js";

/**
 * CANDIDATE "lead -> test" path over registry 2 (B10). Used ONLY by candidate code (scripts/brain-cycle/foundry-2.ts and tests): nothing in
 * production, the workflow steps or the frozen brain cycle imports it (a test checks the importers).
 *
 * Routing: a lead's engine class maps to a template class exactly as the frozen cycle maps it (`arithmetic` -> `integer-overflow`); the
 * reentrancy class goes to T-RE-CALLBACK@1 (registry 2), every class a frozen template covers goes to that frozen template, authored and
 * derived by the frozen code; any other class has no template.
 *
 * The run is `runTemplateReproduction` (run-template.ts, not edited) with the author and the derivation swapped for their registry-2
 * versions: compile with the pinned solc (the frozen `compileTarget`), author from the anchor, class and compiler artefact only, run forge
 * twice offline, derive. Its record has the frozen TemplateRun shape; `author.registry_sha256` and `author.preregistration_digest` are
 * registry 2's, and the frozen preregistration digest is recorded beside them.
 */
export type Route2 = { cls: string; template: string; registry: "registry-2" | "frozen" };
export function routeClass2(engineClass: string): Route2 | null {
  const cls = engineClass === "arithmetic" ? "integer-overflow" : engineClass;
  const t = templateFor2(cls); if (!t) return null;
  return { cls, template: t.id, registry: t.id === RE_TEMPLATE_ID ? "registry-2" : "frozen" };
}

export type TemplateRun2 = TemplateRun & { candidate: { registry: "registry-2"; frozen_preregistration_digest: string; route: Route2 | null } };

export async function runTemplateReproduction2(input: { files: ReadonlyArray<{ path: string; content: Buffer }>; anchor: TemplateAuthorInput["anchor"]; cls: string; image: VerifiedTools; timeoutMs?: number; context?: CompileContext }): Promise<TemplateRun2> {
  const author = { id: TEMPLATE_AUTHOR_2.id, version: TEMPLATE_AUTHOR_2.version, analysis_family: TEMPLATE_AUTHOR_2.analysisFamily, template: null as string | null, registry_sha256: REGISTRY_2_SHA256, preregistration_digest: preregistrationDigest2(), facts_used: null as Record<string, unknown> | null, test_sha256: null as string | null };
  const candidate = { registry: "registry-2" as const, frozen_preregistration_digest: preregistrationDigest(), route: routeClass2(input.cls) };
  const base = { author, candidate, compile: null, forge: null, test: null, rawOutputs: [] as string[] };
  const comp = await compileTarget({ files: input.files, path: input.anchor.file, contract: input.anchor.contract, image: input.image, ...(input.context ? { context: input.context } : {}) });
  if (!comp.ok) return { ...base, status: "abstained", derived: null, abstention: { code: comp.failure.code === "compile_failed" ? "old_solidity_not_compiled" : comp.failure.code, reason: comp.failure.detail }, compile: { failure: comp.failure, failedAttempts: comp.failedAttempts } };
  const { abi, bytecode, ok: _ok, ...compRec } = comp; void _ok;
  const compile = { ...compRec, bytecode_sha256: sha256(Buffer.from(bytecode, "hex")) };
  const a = authorTest2({ anchor: input.anchor, cls: input.cls, artefact: { abi, bytecode, compiler: `solc ${comp.solc}` } });
  if (!a.ok) return { ...base, compile, status: "abstained", derived: null, abstention: { code: a.code, reason: a.reason } };
  const test = a.files[0]!; author.template = a.template.id; author.facts_used = a.facts_used; author.test_sha256 = sha256(test.content);
  const forgeTest = { files: [{ path: test.path, content: Buffer.from(test.content, "utf8") }], matchTest: a.matchTest };
  const runs: ForgeRun[] = [];
  for (let i = 0; i < 2; i++) {
    const r = await runForgeTest({ files: [], test: forgeTest, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 600_000 });
    if (!r.ok) return { ...base, compile, test, status: "tool_failed", derived: null, failure: r.failure };
    runs.push(r);
  }
  const derived = derive2(a.template, runs[0]!.results, runs[1]!.results, a.observations, { toolsVerified: runs.every((r) => r.verified) });
  return { author, candidate, compile, test, status: "derived", derived, rawOutputs: runs.map((r) => r.rawOutput),
    forge: { version: runs[0]!.version, manifest: runs[0]!.manifest, verified: runs.every((r) => r.verified), runs: runs.map((r) => ({ raw_output_sha256: r.rawOutputSha256, duration_ms: r.durationMs, exit_code: r.exitCode, stderr_tail: r.stderrTail, results: r.results })) } };
}
