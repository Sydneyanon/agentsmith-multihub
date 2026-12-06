/**
 * CANDIDATE Foundry cycle step, engine FOUNDRY/2 (project compile). Beside the frozen `foundry.ts` (not edited, does not import this) and
 * unrelated to `foundry-2.ts` (registry 2's reentrancy template, B10). The same leads, anchors, stable records, verdicts and cell words
 * as the frozen step, with ONE change: an anchor is reproduced from the version's WHOLE snapshot through `runProjectReproduction`
 * (apps/api/src/engine/reproduction/foundry2/), which compiles the target from its project (layout, import closure, remappings, solc
 * for the whole closure), where the frozen `reproduceVersion` hands the runner the anchor's file alone.
 *
 * Nothing in the frozen brain cycle or in production imports this file; no cycle selects it. Promotion is a separate decision
 * (eval/brief/FOUNDRY-2/README.md, "Promotion").
 */
import { FOUNDRY_ENGINE_2, type SourceFile } from "../../apps/api/src/engine/reproduction/foundry2/project.js";
import type { ProjectTemplateRun } from "../../apps/api/src/engine/reproduction/foundry2/run.js";
import { preregistrationDigest, REGISTRY_SHA256 } from "../../apps/api/src/engine/reproduction/registry.js";
import type { VerifiedTools } from "../../apps/api/src/engine/tools/tools-image.js";
import { anchorsOf, FOUNDRY_CYCLE_TIMEOUT_MS, foundryCellOf, stableRun, verdictOf, type Anchor, type Lead, type LeadResult, type StableRun, type Unrunnable } from "./foundry.js";

export const FOUNDRY_V2_CONFIG = {
  engine: FOUNDRY_ENGINE_2, runner: "runProjectReproduction (candidate: frozen author, registry, forge and derivation; project compile)", registry_sha256: REGISTRY_SHA256, preregistration_digest: preregistrationDigest(),
  change: "the anchor is compiled from the whole snapshot (layout, import closure, remappings, solc over the closure, --allow-paths); every other step as the frozen cycle",
  runs_per_lead: 2, timeout_ms: FOUNDRY_CYCLE_TIMEOUT_MS, network: "none (sandbox)",
};

/** the stable record of a foundry/2 run: the frozen stable fields plus how far it got and the project record */
export type StableRunV2 = StableRun & { engine: typeof FOUNDRY_ENGINE_2; reached: ProjectTemplateRun["reached"]; project: ProjectTemplateRun["project"] };
export interface LeadResultV2 extends Omit<LeadResult, "run"> { run: StableRunV2 }
export interface FoundryRecordV2 { schema: "agentsmith-brain-cycle-foundry/2"; engine: typeof FOUNDRY_ENGINE_2; leads: LeadResultV2[]; unrunnable: Unrunnable[] }

export const stableRunV2 = (r: ProjectTemplateRun): StableRunV2 => ({ ...stableRun(r), engine: r.engine, reached: r.reached, project: r.project });

export type FoundryRunnerV2 = (input: { files: readonly SourceFile[]; anchor: { file: string; contract: string; function: string }; cls: string }) => Promise<ProjectTemplateRun>;
export function foundryRunnerV2(image: VerifiedTools, remappings?: readonly string[]): FoundryRunnerV2 {
  return async (input) => {
    const { runProjectReproduction } = await import("../../apps/api/src/engine/reproduction/foundry2/run.js");
    return runProjectReproduction({ ...input, image, timeoutMs: FOUNDRY_CYCLE_TIMEOUT_MS, ...(remappings ? { remappings } : {}) });
  };
}

/** frozen `reproduceVersion` with the whole snapshot (`files`) handed to the runner, and foundry/2 in the cache key */
export async function reproduceVersionV2(input: {
  files: readonly SourceFile[]; path: string; inputManifest: string; own: Lead[]; twin: Anchor[]; run: FoundryRunnerV2; lockSha256: string;
  cache: Record<string, StableRunV2>; onFresh: () => void;
}): Promise<FoundryRecordV2> {
  const own = anchorsOf(input.own);
  const merged = new Map<string, { a: Anchor; origin: LeadResult["origin"] }>();
  for (const a of own.anchors) merged.set(`${a.contract}.${a.function}:${a.cls}`, { a, origin: "own" });
  for (const a of input.twin) { const k = `${a.contract}.${a.function}:${a.cls}`; const m = merged.get(k); merged.set(k, m ? { a: { ...m.a, leads: [...m.a.leads, ...a.leads.filter((l) => !m.a.leads.some((x) => x.source === l.source && x.note === l.note))] }, origin: "own+twin" } : { a, origin: "twin" }); }
  const leads: LeadResultV2[] = [];
  for (const [k, { a, origin }] of [...merged].sort(([x], [y]) => x.localeCompare(y))) {
    const ck = `${FOUNDRY_ENGINE_2}:${input.lockSha256}:${REGISTRY_SHA256}:${preregistrationDigest()}:${input.inputManifest}:${input.path}:${k}`;
    if (!input.cache[ck]) { input.cache[ck] = stableRunV2(await input.run({ files: input.files, anchor: { file: input.path, contract: a.contract, function: a.function }, cls: a.cls })); input.onFresh(); }
    const r = input.cache[ck]!; const v = verdictOf(a, r);
    leads.push({ anchor: { contract: a.contract, function: a.function, cls: a.cls }, sources: [...new Set(a.leads.map((l) => l.source))].sort(), leads: a.leads, origin, verdict: v.verdict, code: v.code, template: r.author.template, apex_profit: v.apex_profit, run: r });
  }
  return { schema: "agentsmith-brain-cycle-foundry/2", engine: FOUNDRY_ENGINE_2, leads, unrunnable: own.unrunnable };
}

/** the frozen cell words, over a foundry/2 record (the cell reads only the leads' verdicts and codes and the unrunnable leads) */
export const foundryCellOfV2 = (rec: FoundryRecordV2) => foundryCellOf({ schema: "agentsmith-brain-cycle-foundry/1", leads: rec.leads, unrunnable: rec.unrunnable });
