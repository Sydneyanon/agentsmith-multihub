import { runForgeTest, type ForgeRun } from "../../tools/foundry.js";
import { sha256 } from "../../tools/run-tool.js";
import type { VerifiedTools } from "../../tools/tools-image.js";
import { derive } from "../derive.js";
import { preregistrationDigest, REGISTRY_SHA256, TEMPLATE_AUTHOR } from "../registry.js";
import type { TemplateRun } from "../run-template.js";
import { authorTest, type Authored, type TemplateAuthorInput } from "../template-author.js";
import { compileProject, type ProjectRecord } from "./compile.js";
import { FOUNDRY_ENGINE_2, type SourceFile } from "./project.js";

/**
 * FOUNDRY/2 (candidate) template reproduction: the frozen C4 stage-4 sequence of `runTemplateReproduction` (run-template.ts, not edited)
 * with ONE change, the compile step: `compileProject` builds the target from its project (layout, closure, remappings, per-closure solc)
 * instead of `compileTarget` on one file. The template author, registry, forge runner and derivation are the frozen ones, imported, so
 * the harness, the two forge runs and the outcome rules are unchanged. A compile abstention carries foundry/2's own code
 * (`import_unresolved`, `solc_not_pinned`, `pragma_conflict`, `compile_error`, ...) instead of `old_solidity_not_compiled`.
 *
 * A target whose bytecode still holds library-link placeholders abstains as `library_link_required` (the frozen harness deploys one
 * contract and cannot link), before the author would refuse it as `input_invalid`.
 * `reached` says how far the run got: `compile` (abstained there), `author` (compiled; library_link_required, or the frozen author abstained), `forge` (the harness
 * ran under forge, whatever the outcome).
 */
export type ProjectTemplateRun = TemplateRun & { engine: typeof FOUNDRY_ENGINE_2; reached: "compile" | "author" | "forge"; project: Partial<ProjectRecord> };

export async function runProjectReproduction(input: { files: readonly SourceFile[]; anchor: TemplateAuthorInput["anchor"]; cls: string; image: VerifiedTools; timeoutMs?: number; remappings?: readonly string[] }): Promise<ProjectTemplateRun> {
  const author = { id: TEMPLATE_AUTHOR.id, version: TEMPLATE_AUTHOR.version, analysis_family: TEMPLATE_AUTHOR.analysisFamily, template: null as string | null, registry_sha256: REGISTRY_SHA256, preregistration_digest: preregistrationDigest(), facts_used: null as Record<string, unknown> | null, test_sha256: null as string | null };
  const base = { engine: FOUNDRY_ENGINE_2, author, compile: null, forge: null, test: null, rawOutputs: [] as string[] };
  const comp = await compileProject({ files: input.files, path: input.anchor.file, contract: input.anchor.contract, image: input.image, ...(input.remappings ? { remappings: input.remappings } : {}) });
  if (!comp.ok) {
    const failure = { code: comp.abstain.code === "timeout" ? "timeout" as const : comp.abstain.code === "tool_failed" ? "tool_unavailable" as const : "compile_failed" as const, detail: comp.abstain.reason };
    return { ...base, reached: "compile", project: comp.project, status: "abstained", derived: null, abstention: { code: comp.abstain.code, reason: comp.abstain.reason }, compile: { failure, failedAttempts: comp.failedAttempts } };
  }
  const { abi, bytecode, ok: _ok, project, ...compRec } = comp; void _ok;
  const compile = { ...compRec, bytecode_sha256: sha256(Buffer.from(bytecode, "hex")) };
  // an unlinked library placeholder: the frozen author cannot deploy it (it would say input_invalid); say what it is instead
  const links = new Set(bytecode.match(/__\$[0-9a-f]{34}\$__/g) ?? []);
  if (links.size) return { ...base, reached: "author", project, compile, status: "abstained", derived: null, abstention: { code: "library_link_required", reason: `${input.anchor.contract} links ${links.size} external librar${links.size === 1 ? "y" : "ies"} (placeholders in its bytecode); the frozen template harness deploys one contract and cannot link them` } };
  const a: Authored = authorTest({ anchor: input.anchor, cls: input.cls, artefact: { abi, bytecode, compiler: `solc ${comp.solc}` } });
  if (!a.ok) return { ...base, reached: "author", project, compile, status: "abstained", derived: null, abstention: { code: a.code, reason: a.reason } };
  const test = a.files[0]!; author.template = a.template.id; author.facts_used = a.facts_used; author.test_sha256 = sha256(test.content);
  const forgeTest = { files: [{ path: test.path, content: Buffer.from(test.content, "utf8") }], matchTest: a.matchTest };
  const runs: ForgeRun[] = [];
  for (let i = 0; i < 2; i++) {
    const r = await runForgeTest({ files: [], test: forgeTest, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 600_000 });
    if (!r.ok) return { ...base, reached: "forge", project, compile, test, status: "tool_failed", derived: null, failure: r.failure };
    runs.push(r);
  }
  const derived = derive(a.template, runs[0]!.results, runs[1]!.results, a.observations, { toolsVerified: runs.every((r) => r.verified) });
  return { engine: FOUNDRY_ENGINE_2, reached: "forge", project, author, compile, test, status: "derived", derived, rawOutputs: runs.map((r) => r.rawOutput),
    forge: { version: runs[0]!.version, manifest: runs[0]!.manifest, verified: runs.every((r) => r.verified), runs: runs.map((r) => ({ raw_output_sha256: r.rawOutputSha256, duration_ms: r.durationMs, exit_code: r.exitCode, stderr_tail: r.stderrTail, results: r.results })) } };
}
