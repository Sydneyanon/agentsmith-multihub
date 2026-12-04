/** Runs a Stage 6 development candidate on one source file (every deployable contract), as runStage5 does. Measurement only. */
import { runForgeTest, type ForgeRun } from "../tools/foundry.js";
import { sha256 } from "../tools/run-tool.js";
import type { VerifiedTools } from "../tools/tools-image.js";
import { versionOutcome } from "./candidates-stage5.js";
import { contractsIn } from "./candidates-stage5-run.js";
import { authorStage6, deriveS6, type CandidateId6, type Derived6 } from "./candidates-stage6.js";
import { compileTarget } from "./run-template.js";

export type ContractRun6 = { contract: string; status: "measured" | "abstained" | "compile_failed" | "tool_failed"; reason?: string; anchors?: Derived6[]; capped?: number; test_sha256?: string; raw_output_sha256?: string[] };
export type FileRun6 = { candidate: CandidateId6; outcome: "supports" | "weakens" | "inconclusive" | "abstained"; code: string; contracts: ContractRun6[]; tools_verified: boolean | null };

export async function runStage6(id: CandidateId6, input: { path: string; source: string; image: VerifiedTools; contracts?: string[]; timeoutMs?: number }): Promise<FileRun6> {
  const files = [{ path: input.path, content: Buffer.from(input.source, "utf8") }];
  const contracts: ContractRun6[] = []; let verified: boolean | null = null;
  for (const name of input.contracts ?? [...new Set(contractsIn(input.source))]) {
    const comp = await compileTarget({ files, path: input.path, contract: name, image: input.image });
    if (!comp.ok) { contracts.push({ contract: name, status: "compile_failed", reason: `${comp.failure.code}: ${comp.failure.detail.slice(0, 200)}` }); continue; }
    const a = authorStage6(id, { file: input.path, contract: name, abi: comp.abi, bytecode: comp.bytecode, compiler: `solc ${comp.solc}` });
    if (!a.ok) { contracts.push({ contract: name, status: "abstained", reason: a.reason }); continue; }
    const runs: ForgeRun[] = [];
    for (let i = 0; i < 2; i++) {
      const r = await runForgeTest({ files: [], test: { files: [{ path: "test/S6.t.sol", content: Buffer.from(a.content, "utf8") }], matchTest: "test_" }, forgeBin: "", solcBin: "", image: input.image, timeoutMs: input.timeoutMs ?? 900_000 });
      if (!r.ok) { contracts.push({ contract: name, status: "tool_failed", reason: `${r.failure.code}: ${r.failure.detail.slice(0, 300)}`, test_sha256: sha256(a.content) }); break; }
      runs.push(r);
    }
    if (runs.length < 2) continue;
    const v = runs.every((r) => r.verified); verified = (verified ?? true) && v;
    contracts.push({ contract: name, status: "measured", anchors: a.anchors.map((x) => deriveS6(id, x, runs[0]!.results, runs[1]!.results, a.observations, v)), capped: a.capped, test_sha256: sha256(a.content), raw_output_sha256: runs.map((r) => r.rawOutputSha256) });
  }
  const derived = contracts.flatMap((c) => c.anchors ?? []);
  if (!derived.length) {
    const tool = contracts.some((c) => c.status === "tool_failed");
    return { candidate: id, outcome: tool ? "inconclusive" : "abstained", code: tool ? "tool_failed" : contracts.some((c) => c.status === "compile_failed") && !contracts.some((c) => c.status === "abstained") ? "compile_failed" : "preconditions_not_met", contracts, tools_verified: verified };
  }
  const v = versionOutcome(derived as never);
  return { candidate: id, outcome: v.outcome, code: v.code, contracts, tools_verified: verified };
}
