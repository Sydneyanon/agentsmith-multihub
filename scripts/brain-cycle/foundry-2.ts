/**
 * CANDIDATE Foundry lead -> test path over registry 2 (B10). Beside the frozen `foundry.ts` (not edited, not importing this): the same
 * leads, anchors, stable records and verdicts, with ONE change: a reentrancy lead (Structural `reentrancy`, Slither reentrancy-* mapped
 * to `reentrancy`) is runnable, under T-RE-CALLBACK@1, through `runTemplateReproduction2`. Every other class is routed exactly as the
 * frozen cycle routes it (frozen templates, frozen author, frozen derivation). Nothing in the frozen brain cycle or in production imports
 * this file; it is for a candidate run only, and no such run is wired into any cycle.
 */
import { routeClass2, type TemplateRun2 } from "../../apps/api/src/engine/reproduction/candidate-2.js";
import { preregistrationDigest2, REGISTRY_2_SHA256, TEMPLATES_2 } from "../../apps/api/src/engine/reproduction/registry-2.js";
import type { VerifiedTools } from "../../apps/api/src/engine/tools/tools-image.js";
import { FOUNDRY_CYCLE_TIMEOUT_MS, stableRun, verdictOf, type Anchor, type FoundryRecord, type Lead, type LeadResult, type StableRun, type Unrunnable } from "./foundry.js";

export const FOUNDRY_2_CONFIG = {
  runner: "runTemplateReproduction2 (candidate, registry 2)", templates: Object.keys(TEMPLATES_2), registry_sha256: REGISTRY_2_SHA256, preregistration_digest: preregistrationDigest2(),
  change: "reentrancy leads run under T-RE-CALLBACK@1; every other class as the frozen cycle", runs_per_lead: 2, timeout_ms: FOUNDRY_CYCLE_TIMEOUT_MS,
};

/** the template class an engine's class reproduces under in registry 2, or null */
export const templateClass2 = (engineClass: string): string | null => routeClass2(engineClass)?.cls ?? null;

/** frozen `anchorsOf` with registry 2's routing: APEX leads under access-control (T-AC-ROLE@1), reentrancy under T-RE-CALLBACK@1 */
export function anchorsOf2(leads: readonly Lead[]): { anchors: Anchor[]; unrunnable: Unrunnable[] } {
  const by = new Map<string, Anchor>(); const unrunnable: Unrunnable[] = [];
  for (const l of leads) {
    const cls = l.source === "apex" ? "access-control" : templateClass2(l.engine_class);
    if (!cls) { unrunnable.push({ source: l.source, contract: l.contract, function: l.function, engine_class: l.engine_class, reason: `no registry-2 template for class ${l.engine_class}` }); continue; }
    const k = `${l.contract}\u0000${l.function}\u0000${cls}`;
    const a = by.get(k) ?? by.set(k, { contract: l.contract, function: l.function, cls, leads: [] }).get(k)!;
    if (!a.leads.some((x) => x.source === l.source && x.engine_class === l.engine_class && x.note === l.note)) a.leads.push(l);
  }
  const key = (a: Anchor) => `${a.contract}.${a.function}:${a.cls}`;
  const u = [...new Map(unrunnable.map((x) => [`${x.source}:${x.contract}.${x.function}:${x.engine_class}`, x])).values()];
  return { anchors: [...by.values()].sort((a, b) => key(a).localeCompare(key(b))), unrunnable: u.sort((a, b) => `${a.source}${a.contract}${a.function}${a.engine_class}`.localeCompare(`${b.source}${b.contract}${b.function}${b.engine_class}`)) };
}

export type FoundryRunner2 = (input: { files: Array<{ path: string; content: Buffer }>; anchor: { file: string; contract: string; function: string }; cls: string }) => Promise<TemplateRun2>;
export function foundryRunner2(image: VerifiedTools): FoundryRunner2 {
  return async (input) => {
    const { runTemplateReproduction2 } = await import("../../apps/api/src/engine/reproduction/candidate-2.js");
    return runTemplateReproduction2({ ...input, image, timeoutMs: FOUNDRY_CYCLE_TIMEOUT_MS });
  };
}

/** frozen `reproduceVersion` with registry 2's routing, runner and cache key (registry-2 sha and digest) */
export async function reproduceVersion2(input: {
  path: string; text: string; inputManifest: string; own: Lead[]; twin: Anchor[]; run: FoundryRunner2; lockSha256: string;
  cache: Record<string, StableRun>; onFresh: () => void;
}): Promise<FoundryRecord> {
  const own = anchorsOf2(input.own);
  const merged = new Map<string, { a: Anchor; origin: LeadResult["origin"] }>();
  for (const a of own.anchors) merged.set(`${a.contract}.${a.function}:${a.cls}`, { a, origin: "own" });
  for (const a of input.twin) { const k = `${a.contract}.${a.function}:${a.cls}`; const m = merged.get(k); merged.set(k, m ? { a: { ...m.a, leads: [...m.a.leads, ...a.leads.filter((l) => !m.a.leads.some((x) => x.source === l.source && x.note === l.note))] }, origin: "own+twin" } : { a, origin: "twin" }); }
  const leads: LeadResult[] = [];
  for (const [k, { a, origin }] of [...merged].sort(([x], [y]) => x.localeCompare(y))) {
    const ck = `${input.lockSha256}:${REGISTRY_2_SHA256}:${preregistrationDigest2()}:${input.inputManifest}:${k}`;
    if (!input.cache[ck]) { input.cache[ck] = stableRun(await input.run({ files: [{ path: input.path, content: Buffer.from(input.text, "utf8") }], anchor: { file: input.path, contract: a.contract, function: a.function }, cls: a.cls })); input.onFresh(); }
    const r = input.cache[ck]!; const v = verdictOf(a, r);
    leads.push({ anchor: { contract: a.contract, function: a.function, cls: a.cls }, sources: [...new Set(a.leads.map((l) => l.source))].sort(), leads: a.leads, origin, verdict: v.verdict, code: v.code, template: r.author.template, apex_profit: v.apex_profit, run: r });
  }
  return { schema: "agentsmith-brain-cycle-foundry/1", leads, unrunnable: own.unrunnable };
}
