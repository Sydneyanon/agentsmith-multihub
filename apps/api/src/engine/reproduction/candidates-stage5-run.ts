/**
 * Runs the Stage 5 candidate templates on one source file: every deployable contract in it is compiled with the pinned tools, each
 * candidate is authored from the compiler ABI and creation bytecode, and forge runs the harness twice in the sandbox. Measurement only.
 */
import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { sha256 } from "../tools/run-tool.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import { authorStage5, deriveS5, versionOutcome, type CandidateId, type DerivedS5 } from "./candidates-stage5.js";
import { compileTarget } from "./run-template.js";

/** contract names declared in a file (interfaces, libraries and abstract contracts are left out); read by the program, not by a person */
export function contractsIn(source: string): string[] {
  const noComments = source.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
  return [...noComments.matchAll(/(^|[;{}\s])(abstract\s+)?contract\s+([A-Za-z_][A-Za-z0-9_]*)/g)].filter((m) => !m[2]).map((m) => m[3]!);
}
export type ContractRun = { contract: string; status: "measured" | "abstained" | "compile_failed" | "tool_failed"; reason?: string; anchors?: DerivedS5[]; capped?: number; test_sha256?: string; raw_output_sha256?: string[] };
export type FileRun = { candidate: CandidateId; outcome: "supports" | "weakens" | "inconclusive" | "abstained"; code: string; contracts: ContractRun[]; tools_verified: boolean | null };

export async function runStage5(id: CandidateId, input: { path: string; source: string; image: VerifiedTools; timeoutMs?: number }): Promise<FileRun> {
  const files = [{ path: input.path, content: Buffer.from(input.source, "utf8") }];
  const contracts: ContractRun[] = []; let verified: boolean | null = null;
  for (const name of [...new Set(contractsIn(input.source))]) {
    const comp = await compileTarget({ files, path: input.path, contract: name, image: input.image });
    if (!comp.ok) { contracts.push({ contract: name, status: "compile_failed", reason: `${comp.failure.code}: ${comp.failure.detail.slice(0, 200)}` }); continue; }
    const a = authorStage5(id, { file: input.path, contract: name, abi: comp.abi, bytecode: comp.bytecode, compiler: `solc ${comp.solc}` });
    if (!a.ok) { contracts.push({ contract: name, status: "abstained", reason: a.reason }); continue; }
    const runs: ForgeRun[] = [];
    for (let i = 0; i < 2; i++) {
      const r = await runForgeTest({ files: [], test: { files: [{ path: "test/S5.t.sol", content: Buffer.from(a.content, "utf8") }], matchTest: "test_" }, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 900_000 });
      if (!r.ok) { contracts.push({ contract: name, status: "tool_failed", reason: `${r.failure.code}: ${r.failure.detail.slice(0, 300)}`, test_sha256: sha256(a.content) }); break; }
      runs.push(r);
    }
    if (runs.length < 2) continue;
    const v = runs.every((r) => r.verified); verified = (verified ?? true) && v;
    contracts.push({ contract: name, status: "measured", anchors: a.anchors.map((x) => deriveS5(id, x, runs[0]!.results, runs[1]!.results, a.observations, v)), capped: a.capped, test_sha256: sha256(a.content), raw_output_sha256: runs.map((r) => r.rawOutputSha256) });
  }
  const derived = contracts.flatMap((c) => c.anchors ?? []);
  if (!derived.length) {
    const why = contracts.map((c) => `${c.contract}: ${c.status}${c.reason ? ` (${c.reason.slice(0, 80)})` : ""}`).join("; ") || "no deployable contract";
    const tool = contracts.some((c) => c.status === "tool_failed");
    return { candidate: id, outcome: tool ? "inconclusive" : "abstained", code: tool ? "tool_failed" : contracts.some((c) => c.status === "compile_failed") && !contracts.some((c) => c.status === "abstained") ? "compile_failed" : "preconditions_not_met", contracts: contracts.map((c) => ({ ...c, reason: c.reason ?? why })), tools_verified: verified };
  }
  const v = versionOutcome(derived);
  return { candidate: id, outcome: v.outcome, code: v.code, contracts, tools_verified: verified };
}
