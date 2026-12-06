import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { FOUNDRY_ENGINE_2, type SourceFile } from "../apps/api/src/engine/reproduction/foundry2/project.js";
import type { ProjectTemplateRun } from "../apps/api/src/engine/reproduction/foundry2/run.js";
import { REGISTRY_SHA256 } from "../apps/api/src/engine/reproduction/registry.js";
import { FOUNDRY_V2_CONFIG, foundryCellOfV2, reproduceVersionV2, type FoundryRunnerV2, type StableRunV2 } from "./brain-cycle/foundry-v2.js";

/**
 * The foundry/2 candidate cycle step: the frozen step's leads, anchors, verdicts and cell words, with the WHOLE snapshot handed to the
 * runner. The frozen files are not edited (their sha256 is pinned here, as in the brief).
 */
const sha = (p: string) => createHash("sha256").update(readFileSync(fileURLToPath(new URL(p, import.meta.url)))).digest("hex");

const run = (over: Partial<ProjectTemplateRun> = {}): ProjectTemplateRun => ({
  engine: FOUNDRY_ENGINE_2, reached: "forge", project: { engine: FOUNDRY_ENGINE_2 }, status: "derived",
  derived: { outcome: "weakens", code: "mechanism_rejected_by_contract", effectTier: "control", observations: { deployed: true } },
  author: { id: "template-reproducer", version: "1", analysis_family: "template-rules", template: "T-AC-ROLE@1", registry_sha256: REGISTRY_SHA256, preregistration_digest: "d", facts_used: {}, test_sha256: "t" },
  compile: { solc: "0.8.19", solcSha256: "s", sourceSha256: "s", stdoutSha256: "o", args: [], exitCode: 0, failedAttempts: [], bytecode_sha256: "b" },
  forge: { version: "1.5.1", manifest: [], verified: true, runs: [] }, test: { path: "test/R.t.sol", content: "" }, rawOutputs: ['{"s":{"duration":"3ms"}}'], ...over,
});
const files: SourceFile[] = [{ path: "contracts/A.sol", content: Buffer.from("import './B.sol';") }, { path: "contracts/B.sol", content: Buffer.from("") }];
const lead = (fn: string, cls = "access-control") => ({ source: "structural" as const, contract: "A", function: fn, engine_class: cls, note: `finding ${fn}` });

describe("foundry/2 cycle step (candidate)", () => {
  it("leaves the frozen Foundry engine and step byte-identical", () => {
    expect(sha("../apps/api/src/engine/tools/foundry.ts")).toBe("86b9bab55ca262789b8ae1931b608e2eba6092de7063bd5a8d5a1a5042264b35");
    expect(sha("./brain-cycle/foundry.ts").slice(0, 8)).toBe("8bc325d7");
  });

  it("hands the runner the WHOLE snapshot, caches by engine and inputs, and keeps the frozen verdicts and cell words", async () => {
    const seen: Array<{ files: number; anchor: string }> = [];
    const runner: FoundryRunnerV2 = async (i) => { seen.push({ files: i.files.length, anchor: `${i.anchor.file}:${i.anchor.contract}.${i.anchor.function}` }); return run(); };
    const cache: Record<string, StableRunV2> = {}; let fresh = 0;
    const rec = await reproduceVersionV2({ files, path: "contracts/A.sol", inputManifest: "m", own: [lead("setOwner"), lead("w", "reentrancy")], twin: [], run: runner, lockSha256: "l", cache, onFresh: () => fresh++ });
    expect(seen).toEqual([{ files: 2, anchor: "contracts/A.sol:A.setOwner" }]);
    expect(rec).toMatchObject({ schema: "agentsmith-brain-cycle-foundry/2", engine: FOUNDRY_ENGINE_2, unrunnable: [{ engine_class: "reentrancy" }] });
    expect(rec.leads[0]).toMatchObject({ verdict: "weakens", run: { engine: FOUNDRY_ENGINE_2, reached: "forge" } });
    expect(rec.leads[0]!.run.rawOutputs[0]).toBe('{"s":{}}'); // machine timing dropped, as the frozen stable record does
    expect(Object.keys(cache)[0]!.startsWith(`${FOUNDRY_ENGINE_2}:l:`)).toBe(true);
    await reproduceVersionV2({ files, path: "contracts/A.sol", inputManifest: "m", own: [lead("setOwner")], twin: [], run: runner, lockSha256: "l", cache, onFresh: () => fresh++ });
    expect(fresh).toBe(1);
    expect(foundryCellOfV2(rec)).toMatchObject({ state: "ran", outcome: "weakens" });
  });

  it("a compile abstention shows foundry/2's code in the cell", async () => {
    const runner: FoundryRunnerV2 = async () => run({ status: "abstained", reached: "compile", derived: null, abstention: { code: "import_unresolved", reason: "1 import(s) not in the snapshot" }, forge: null, test: null, rawOutputs: [] });
    const rec = await reproduceVersionV2({ files, path: "contracts/A.sol", inputManifest: "m", own: [lead("setOwner")], twin: [], run: runner, lockSha256: "l", cache: {}, onFresh: () => {} });
    expect(foundryCellOfV2(rec)).toMatchObject({ state: "abstained", code: "import_unresolved" });
    expect(FOUNDRY_V2_CONFIG.engine).toBe("foundry/2");
  });
});
