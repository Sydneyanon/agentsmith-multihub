/**
 * Five-by-entry cells, raw engine output and its provenance (proposal brain-engine-improvement-1, stage 2, steps 2.3 to 2.6; AM-3, AM-4).
 *
 * For every Library entry and every engine of the registry (engines.ts) the cycle records cells: one per stored code version (vulnerable,
 * fixed), or one with version "none" when the entry holds no code. Each cell is exactly one of `ran` (with outcome), `abstained` (the
 * engine's own code), `not_run` (a fixed reason), `not_applicable`, or `failed` (its provenance did not pass the checks below: the cell is
 * reported, never dropped). Only `ran` and `abstained` count as executed.
 *
 * Every cell carries its provenance: engine id and version, every tool with version and sha256 plus the tools-lock sha256, the input
 * (entry, version, the sha256 of each input file and of their manifest), the full run configuration with its sha256, the outcome, and the
 * sha256 of the raw output (null when there is none, with the reason). No clock time is recorded, so the same inputs give the same bytes.
 * Raw output is kept whole in raw/<engine>.json, keyed by its sha256: for Slither its JSON output with every detector that fired, mapped
 * to a class or not. These generated results are written next to the cycle's state (the brain-cycle/state branch, owner decision
 * 2026-12-04), never into the source tree; the existing study records (library/records) are not touched.
 *
 * Stage 2 collects evidence only (AM-4): this module draws no conclusion from the raw output and writes no hypothesis, proposal or request.
 * Stage 3 adds two engines, both still evidence collection: APEX runs on every version as a MEASUREMENT (apex.ts; every violation it
 * raises is labelled unvalidated) and Foundry reproduces the other engines' leads with the frozen templates, on the vulnerable version and
 * on its fixed twin (foundry.ts). Conclusions are drawn only in brain.ts, from these cells.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { computeStructuralAnalysis } from "../../apps/api/src/analysis/solidity/pipeline.js";
import { buildProtocolModel } from "../../apps/api/src/analysis/solidity/protocol-model.js";
import { buildSharedModel } from "../../apps/api/src/analysis/solidity/shared-model.js";
import { SLITHER_DETECTOR_CLASS, SLITHER_VERSION } from "../../apps/api/src/engine/capabilities.js";
import type { ToolsLock, VerifiedTools } from "../../apps/api/src/engine/tools/tools-image.js";
import { weirdnessQuestions } from "../../apps/api/src/engine/weirdness/rules.js";
import { enginesClaiming } from "../../apps/api/src/library/classes.js";
import { sha256 } from "../../apps/api/src/library/isolation.js";
import type { Entry, StudyRecord } from "../../apps/api/src/library/types.js";
import { ENGINE_IDS, ENGINE_REGISTRY, registryEntry, SLITHER_TIME_CAP_MS, type EngineId, type RegistryEntry } from "./engines.js";
import { APEX_CONFIG, apexDetail, apexRaw, type ApexViolation } from "./apex.js";
import { anchorsOf, apexLeads, FOUNDRY_CONFIG, foundryCellOf, readFoundryCache, reproduceVersion, slitherLeads, structuralLeads, templateClass, writeFoundryCache, type Anchor, type FoundryRunner } from "./foundry.js";

export const CELLS_SCHEMA = "agentsmith-brain-cycle-cells/1";
export const RAW_SCHEMA = "agentsmith-brain-cycle-raw/1";
/** relative to the results directory (by default `engine-results/` beside the state file) */
export const CELLS_FILE = "cells.json";
export const RAW_DIR = "raw";
/** engines whose raw output is kept: all five from stage 3 */
export const RAW_ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"] as const;

export type CellState = "ran" | "abstained" | "not_run" | "not_applicable" | "failed";
export type Version = "vulnerable" | "fixed" | "none";
export interface Tool { name: string; version: string; sha256: string }
export interface Provenance {
  engine: { id: EngineId; version: string };
  tools: Tool[];
  /** sha256 of deploy/tools/tools.lock.json when a pinned tool was used; null when none was */
  tools_lock_sha256: string | null;
  input: { entry: string; version: Version; files: Array<{ path: string; sha256: string }>; manifest_sha256: string };
  config: { text: string; sha256: string };
  /** `ran`, `abstained:<code>`, `not_run:<reason>`, `not_applicable` or `failed:<check>` */
  outcome: string;
  output: { sha256: string | null; note: string };
}
export interface Cell {
  id: string; entry: string; version: Version; engine: EngineId;
  state: CellState;
  /** the abstention code, the not-run reason or the failed check; null when it ran */
  code: string | null;
  /** for a `ran` cell: Structural and Slither copy the study record's outcome (detected / missed / quiet / false-alarm); Weirdness says flagged or
   * quiet; APEX fired or quiet (unvalidated); Foundry the strongest lead verdict (supports, weakens, measurement, inconclusive) */
  outcome: string | null;
  detail: string | null;
  /** does the engine claim a class that covers the entry's Library class? null when the engine claims no Library class (Weirdness, APEX);
   * for Foundry: whether a frozen template covers the Library class */
  in_scope: boolean | null;
  provenance: Provenance;
}
export type RawStore = Record<(typeof RAW_ENGINES)[number], Map<string, string>>;
export const emptyRaw = (): RawStore => ({ structural: new Map(), slither: new Map(), weirdness: new Map(), apex: new Map(), foundry: new Map() });

const PROVENANCE_FIELDS: Array<[string, (p: Provenance) => unknown]> = [
  ["engine.id", (p) => p.engine?.id], ["engine.version", (p) => p.engine?.version], ["tools", (p) => p.tools], ["tools_lock_sha256", (p) => p.tools_lock_sha256 === undefined ? undefined : true],
  ["input.entry", (p) => p.input?.entry], ["input.version", (p) => p.input?.version], ["input.files", (p) => p.input?.files], ["input.manifest_sha256", (p) => p.input?.manifest_sha256],
  ["config.text", (p) => p.config?.text], ["config.sha256", (p) => p.config?.sha256], ["outcome", (p) => p.outcome],
  ["output.sha256", (p) => (p.output?.sha256 === undefined ? undefined : true)], ["output.note", (p) => p.output?.note],
];
/** the provenance fields a cell lacks (AM-3); a writer refuses a cell with any of them missing */
export const missingProvenance = (p: Partial<Provenance> | undefined): string[] => PROVENANCE_FIELDS.filter(([, get]) => { try { const v = get((p ?? {}) as Provenance); return v === undefined || v === null || v === ""; } catch { return true; } }).map(([k]) => k);

export const manifestOf = (files: Array<{ path: string; sha256: string }>): string => sha256(JSON.stringify(files));
export const configOf = (c: Record<string, unknown>): { text: string; sha256: string } => { const text = JSON.stringify(c); return { text, sha256: sha256(text) }; };
const outcomeText = (state: CellState, code: string | null): string => (state === "ran" || state === "not_applicable" ? state : `${state}:${code ?? ""}`);

/**
 * The writer's gate: a cell whose provenance is incomplete becomes `failed` (with the missing fields named) and stays in the records.
 * Exported for the provenance tests.
 */
export function sealCell(c: Cell): Cell {
  const missing = missingProvenance(c.provenance);
  if (!missing.length) return c;
  return { ...c, state: "failed", code: `incomplete provenance: ${missing.join(", ")}`, outcome: null, provenance: { ...(c.provenance ?? {}), outcome: `failed:incomplete provenance` } as Provenance };
}

// ------------------------------------------------------------------------------------------------ engines
/** The Slither run the raw record needs: the existing runner's full result (the study cache keeps only mapped classes). */
export type SlitherRawRun = (files: Array<{ path: string; content: Buffer }>) => Promise<
  | { ok: true; rawOutput: string; rawOutputSha256: string; args: string[][]; detections: Array<{ check: string; bugClass: string | null }>; compilations: Array<{ solc: string | null; outcome: string }>; tools: Tool[] }
  | { ok: false; code: string; tools: Tool[] }>;
export function slitherRawRunner(image: VerifiedTools): SlitherRawRun {
  const tool = (name: string, version: string): Tool | null => { const m = image.manifest.find((t) => t.name === name && t.version === version); return m ? { name, version, sha256: m.sha256 } : null; };
  return async (files) => {
    const { runSlither } = await import("../../apps/api/src/engine/tools/slither.js");
    const slither = image.manifest.find((t) => t.name === "slither")!;
    const base: Tool[] = [{ name: "slither", version: slither.version, sha256: slither.sha256 }];
    const r = await runSlither({ files, image, slitherBin: image.slitherBin, solcBin: "", timeoutMs: SLITHER_TIME_CAP_MS });
    if (!r.ok) return { ok: false, code: r.failure.code, tools: base };
    const solcs = [...new Set((r.compilations ?? []).map((c) => c.solc).filter((s): s is string => !!s))].sort();
    return { ok: true, rawOutput: r.rawOutput, rawOutputSha256: r.rawOutputSha256, args: r.args, detections: r.detections.map((d) => ({ check: d.check, bugClass: d.bugClass })),
      compilations: (r.compilations ?? []).map((c) => ({ solc: c.solc, outcome: c.outcome })), tools: [...base, ...solcs.map((v) => tool("solc", v)).filter((t): t is Tool => !!t)] };
  };
}
export const SLITHER_BASE_CONFIG = { runner: "runSlither (per-file solc from the pragma)", detectors: "all Slither defaults", remappings: [], solc_args: [], time_cap_ms: SLITHER_TIME_CAP_MS, network: "none (sandbox)", offline: true };
export const STRUCTURAL_CONFIG = { runner: "computeStructuralAnalysis", shared_model: "not built (no snapshot identity)", offline: true };
export const WEIRDNESS_CONFIG = { runner: "weirdnessQuestions (pure)", models: "buildProtocolModel + buildSharedModel, no dependencies", snapshot: { repository: "agentsmith-library", commit_sha: "0".repeat(40), manifest_sha256: "input manifest" }, offline: true };

/** Weirdness on one version, offline, on models built from the version's own source. */
export function weirdnessRaw(path: string, text: string, inputManifest: string): { state: "ran"; raw: string; questions: Array<{ rule: string }> } | { state: "not_run" | "abstained"; code: string } {
  const sources = [{ path, text }];
  let pm: ReturnType<typeof buildProtocolModel>; let sm: ReturnType<typeof buildSharedModel>;
  try { pm = buildProtocolModel(sources); sm = buildSharedModel(sources, pm, { snapshot: { repository: "agentsmith-library", commit_sha: "0".repeat(40), manifest_sha256: inputManifest }, dependencies: null }); }
  catch { return { state: "not_run", code: "model_build_failed" }; }
  try { const r = weirdnessQuestions({ sources, shared: sm.doc, sharedSha256: sm.sha256, base: pm.model }); return { state: "ran", raw: JSON.stringify(r), questions: r.questions }; }
  catch (e) { return { state: "abstained", code: `crashed (${(e as Error).message.slice(0, 80)})` }; }
}
export function structuralRaw(path: string, text: string): { ok: true; raw: string; classes: string[] } | { ok: false } {
  try { const r = computeStructuralAnalysis([{ path, text }]); return { ok: true, raw: JSON.stringify({ findings: r.findings, problems: r.problems }), classes: [...new Set(r.findings.map((f) => f.class))].sort() }; }
  catch { return { ok: false }; }
}

// ------------------------------------------------------------------------------------------------ cells
export interface CellsInput {
  entries: Entry[]; records: StudyRecord[]; store: string;
  /** null when the tools image is not verified (its cells are `not_run:tools_image_unverified`) */
  slither: { run: SlitherRawRun; lockSha256: string } | null;
  /** null when the tools image is not verified (Foundry cells are `not_run:tools_image_unverified`); tools: forge and forge-std from the image */
  foundry: { run: FoundryRunner; lockSha256: string; tools: Tool[]; solc: (version: string) => Tool | null } | null;
  log: (s: string) => void;
}
/** The library-relative input path, as the study used it (scripts/library/build.ts). */
const studyPath = (where: string): string => `contracts/${where.split("/").slice(-2).join("_")}`;
const sameList = (a: readonly string[], b: readonly string[]) => JSON.stringify([...a].sort()) === JSON.stringify([...b].sort());

export async function buildCells(input: CellsInput): Promise<{ cells: Cell[]; raw: RawStore }> {
  const { entries, records, store, slither, foundry, log } = input;
  const study = new Map(records.map((r) => [r.id, r]));
  const raw = emptyRaw(); const cells: Cell[] = [];
  const cacheFile = join(store, "raw-cache-slither.json");
  const cache = existsSync(cacheFile) ? (JSON.parse(readFileSync(cacheFile, "utf8")) as Record<string, Awaited<ReturnType<SlitherRawRun>>>) : {};
  let fresh = 0; let freshFoundry = 0; const fcache = foundry ? readFoundryCache(store) : {};
  for (const e of entries) {
    const versions = (["vulnerable", "fixed"] as const).flatMap((v) => { const p = v === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code; return p.status === "present" && p.where?.endsWith(".sol") ? [{ v, where: p.where }] : []; });
    const scope = new Set(enginesClaiming(e.class));
    const base = (engine: EngineId, version: Version, files: Array<{ path: string; sha256: string }>): Pick<Cell, "id" | "entry" | "version" | "engine" | "in_scope"> & { files: typeof files } =>
      ({ id: `${e.id}/${version}/${engine}`, entry: e.id, version, engine, in_scope: engine === "structural" || engine === "slither" ? scope.has(engine) : engine === "foundry" ? templateClass(e.class) !== null : null, files });
    const cell = (b: ReturnType<typeof base>, state: CellState, code: string | null, x: { outcome?: string | null; detail?: string | null; tools?: Tool[]; lock?: string | null; config: Record<string, unknown>; output: string | null; note: string }): Cell => {
      const reg = registryEntry(b.engine);
      return sealCell({ id: b.id, entry: b.entry, version: b.version, engine: b.engine, state, code, outcome: x.outcome ?? null, detail: x.detail ?? null, in_scope: b.in_scope,
        provenance: { engine: { id: reg.id, version: reg.version }, tools: x.tools ?? [], tools_lock_sha256: x.lock ?? null,
          input: { entry: e.id, version: b.version, files: b.files, manifest_sha256: manifestOf(b.files) }, config: configOf(x.config), outcome: outcomeText(state, code), output: { sha256: x.output, note: x.note } } });
    };
    const notEnabled = (engine: EngineId, version: Version, files: Array<{ path: string; sha256: string }>) =>
      cell(base(engine, version, files), "not_run", "not_enabled_yet", { config: { enabled_from: registryEntry(engine).enabled_from }, output: null, note: "the engine is not enabled in the cycle; no process was started" });

    if (!versions.length) {
      for (const engine of ENGINE_IDS) {
        if (registryEntry(engine).executes !== "yes") { cells.push(notEnabled(engine, "none", [])); continue; }
        cells.push(cell(base(engine, "none", []), "not_run", "no_source", { config: { reason: "the entry stores no Solidity source" }, output: null, note: "no source to run on" }));
      }
      continue;
    }
    let twin: Anchor[] = []; // the vulnerable version's anchors, re-run on the fixed version
    for (const { v, where } of versions) {
      const text = readFileSync(join(store, where), "utf8"); const path = studyPath(where);
      const files = [{ path, sha256: sha256(text) }]; const im = manifestOf(files);
      let structuralText: string | null = null; let slitherText: string | null = null; let apexViolations: ApexViolation[] = [];
      // Structural: the study record is the outcome; the raw run must agree with it
      {
        const b = base("structural", v, files); const s = study.get(b.id);
        const r = structuralRaw(path, text);
        if (!s) cells.push(cell(b, "failed", "no study record", { config: STRUCTURAL_CONFIG, output: null, note: "the study has no record for this version" }));
        else if (s.status !== "ran") cells.push(cell(b, "abstained", s.status.replace(/^abstained:\s*/, ""), { config: STRUCTURAL_CONFIG, output: null, note: "the engine abstained before producing output" }));
        else if (!r.ok) cells.push(cell(b, "failed", "raw run crashed where the study ran", { config: STRUCTURAL_CONFIG, output: null, note: "no raw output" }));
        else {
          const h = sha256(r.raw); raw.structural.set(h, r.raw); structuralText = r.raw;
          if (!sameList(r.classes, s.raised)) cells.push(cell(b, "failed", "raw output disagrees with the study record", { config: STRUCTURAL_CONFIG, output: h, note: `raw classes ${r.classes.join(",") || "none"}; study ${s.raised.join(",") || "none"}` }));
          else cells.push(cell(b, "ran", null, { outcome: s.outcome, detail: s.raised.length ? `raised ${s.raised.join(", ")}` : "raised nothing", config: STRUCTURAL_CONFIG, output: h, note: "computeStructuralAnalysis findings and problems, JSON" }));
        }
      }
      // Slither
      {
        const b = base("slither", v, files); const s = study.get(b.id);
        if (!s) cells.push(cell(b, "failed", "no study record", { config: SLITHER_BASE_CONFIG, output: null, note: "the study has no record for this version" }));
        else if (!slither || /^NOT RUN/.test(s.status)) cells.push(cell(b, "not_run", "tools_image_unverified", { config: SLITHER_BASE_CONFIG, output: null, note: s.status }));
        else {
          const key = `${slither.lockSha256}:${sha256(JSON.stringify(SLITHER_BASE_CONFIG))}:${im}`;
          if (!cache[key]) { cache[key] = await slither.run([{ path, content: Buffer.from(text, "utf8") }]); fresh++; if (fresh % 20 === 0) { log(`[brain:cycle] slither raw: ${fresh} new runs`); writeFileSync(cacheFile, JSON.stringify(cache)); } }
          const r = cache[key]!;
          const lockOf = r.tools.length ? slither.lockSha256 : null;
          if (!r.ok) {
            const agrees = s.status === `abstained: ${r.code}`;
            cells.push(cell(b, agrees ? "abstained" : "failed", agrees ? r.code : `raw run abstained (${r.code}) where the study says ${s.status}`, { tools: r.tools, lock: lockOf, config: SLITHER_BASE_CONFIG, output: null, note: "Slither produced no output" }));
          } else {
            const bad = r.compilations.filter((c) => c.outcome !== "compiled").map((c) => c.outcome);
            const h = r.rawOutputSha256; raw.slither.set(h, r.rawOutput); if (!bad.length) slitherText = r.rawOutput;
            const config = { ...SLITHER_BASE_CONFIG, args: r.args };
            const mapped = [...new Set(r.detections.map((d) => d.bugClass).filter((c): c is string => !!c))].sort();
            const unmapped = r.detections.filter((d) => !d.bugClass).length;
            if (bad.length) {
              const agrees = s.status === `abstained: ${bad.join(", ")}`;
              cells.push(cell(b, agrees ? "abstained" : "failed", agrees ? bad.join(", ") : `raw run abstained where the study says ${s.status}`, { tools: r.tools, lock: lockOf, config, output: h, note: "Slither JSON output (compilation did not succeed)" }));
            } else if (s.status !== "ran" || !sameList(mapped, s.raised)) {
              cells.push(cell(b, "failed", "raw output disagrees with the study record", { tools: r.tools, lock: lockOf, config, output: h, note: `raw mapped classes ${mapped.join(",") || "none"}; study ${s.status} ${s.raised.join(",") || "none"}` }));
            } else cells.push(cell(b, "ran", null, { outcome: s.outcome, detail: `${r.detections.length} detections (${r.detections.length - unmapped} mapped, ${unmapped} not mapped to a class)`, tools: r.tools, lock: lockOf, config, output: h, note: "Slither JSON output, every detector that fired" }));
          }
        }
      }
      // Weirdness: executes here (stage 2), development only
      {
        const b = base("weirdness", v, files); const r = weirdnessRaw(path, text, im);
        if (r.state === "ran") {
          const h = sha256(r.raw); raw.weirdness.set(h, r.raw);
          const by = new Map<string, number>(); for (const q of r.questions) by.set(q.rule, (by.get(q.rule) ?? 0) + 1);
          cells.push(cell(b, "ran", null, { outcome: r.questions.length ? "flagged" : "quiet", detail: r.questions.length ? `${r.questions.length} question(s): ${[...by].sort().map(([k, n]) => `${k} ${n}`).join(", ")}` : "no question", config: WEIRDNESS_CONFIG, output: h, note: "weirdnessQuestions result, JSON" }));
        } else cells.push(cell(b, r.state, r.code, { config: WEIRDNESS_CONFIG, output: null, note: r.state === "not_run" ? "the models could not be built" : "the rules failed" }));
      }
      // APEX: measurement only, offline, on this version's file (stage 3A)
      {
        const b = base("apex", v, files); const r = apexRaw(path, text);
        if (r.state === "failed") cells.push(cell(b, "abstained", r.code, { config: APEX_CONFIG, output: null, note: "the engine threw before producing output" }));
        else {
          const h = sha256(r.raw); raw.apex.set(h, r.raw); apexViolations = r.summary.violations;
          cells.push(cell(b, r.state, r.code, { outcome: r.state === "ran" ? (r.summary.violations.length ? "fired" : "quiet") : null, detail: apexDetail(r.summary), config: APEX_CONFIG, output: h, note: "the APEX shadow result, JSON, without machine-dependent cost fields; every violation unvalidated" }));
        }
      }
      // Foundry: reproduces the leads of Structural, Slither and APEX with the frozen templates; the fixed version re-runs the vulnerable anchors (stage 3B)
      {
        const b = base("foundry", v, files);
        const own = [...structuralLeads(structuralText), ...slitherLeads(slitherText), ...apexLeads(apexViolations)];
        if (!foundry) cells.push(cell(b, "not_run", "tools_image_unverified", { config: FOUNDRY_CONFIG, output: null, note: "forge cannot run without the verified tools image" }));
        else {
          const rec = await reproduceVersion({ path, text, inputManifest: im, own, twin: v === "fixed" ? twin : [], run: foundry.run, lockSha256: foundry.lockSha256, cache: fcache,
            onFresh: () => { freshFoundry++; if (freshFoundry % 10 === 0) { log(`[brain:cycle] foundry: ${freshFoundry} new reproductions`); writeFoundryCache(store, fcache); } } });
          if (v === "vulnerable") twin = anchorsOf(own).anchors;
          const fc = foundryCellOf(rec); const text2 = JSON.stringify(rec);
          const solcs = [...new Set(rec.leads.map((l) => (l.run.compile && "solc" in l.run.compile ? l.run.compile.solc : null)).filter((x): x is string => !!x))].sort();
          const forged = rec.leads.some((l) => l.run.forge);
          const tools = [...(forged ? foundry.tools : []), ...solcs.map((s) => foundry.solc(s)).filter((t): t is Tool => !!t)];
          if (fc.state === "not_applicable") cells.push(cell(b, "not_applicable", null, { detail: fc.detail, config: FOUNDRY_CONFIG, output: null, note: "no lead a frozen template covers; nothing was compiled or run" }));
          else { const h = sha256(text2); raw.foundry.set(h, text2); cells.push(cell(b, fc.state, fc.code, { outcome: fc.outcome, detail: fc.detail, tools, lock: tools.length ? foundry.lockSha256 : null, config: FOUNDRY_CONFIG, output: h, note: "per anchor: the leads, the compile record, the authored test, forge JSON of both runs, the derivation" })); }
        }
      }
    }
  }
  if (slither) writeFileSync(cacheFile, JSON.stringify(cache));
  if (fresh) log(`[brain:cycle] slither raw: ${fresh} new runs (others from the raw cache)`);
  if (foundry) writeFoundryCache(store, fcache);
  if (freshFoundry) log(`[brain:cycle] foundry: ${freshFoundry} new reproductions (others from the cache)`);
  return { cells, raw };
}

// ------------------------------------------------------------------------------------------------ checks (AM-3)
export interface ProvenanceFailure { cell: string; check: string; detail: string }
export interface CheckContext {
  registry: readonly RegistryEntry[];
  lock: { lock: ToolsLock; sha256: string };
  /** the input files as the Library holds them now: [] when the entry stores no code for that version */
  inputFiles: (entry: string, version: Version) => Array<{ path: string; sha256: string }> | null;
  raw: RawStore;
}
/** Every check of AM-3. A reader refuses any cell that fails one. */
export function checkCells(cells: readonly Cell[], ctx: CheckContext): ProvenanceFailure[] {
  const out: ProvenanceFailure[] = []; const fail = (c: Cell, check: string, detail: string) => out.push({ cell: c.id, check, detail });
  const solcLock = new Map(ctx.lock.lock.artifacts.filter((a) => a.name === "solc").map((a) => [a.version, (a as { install?: { sha256?: string } }).install?.sha256 ?? a.sha256]));
  const py = (ctx.lock.lock as unknown as { python_packages?: { install?: { tree_sha256?: string } } }).python_packages?.install?.tree_sha256;
  const locked = new Map(ctx.lock.lock.artifacts.map((a) => [`${a.name}@${a.version}`, a.install.sha256 ?? a.install.tree_sha256 ?? a.sha256]));
  const TOOLS_OF: Partial<Record<EngineId, string[]>> = { slither: ["slither", "solc"], foundry: ["forge", "forge-std", "solc"] };
  for (const c of cells) {
    const p = c.provenance; const missing = missingProvenance(p);
    if (missing.length) { fail(c, "missing field", missing.join(", ")); continue; }
    const reg = ctx.registry.find((r) => r.id === c.engine);
    if (!reg || p.engine.id !== c.engine || p.engine.version !== reg.version) fail(c, "engine version", `${p.engine.id} ${p.engine.version} is not the registry's ${reg?.version ?? "(no entry)"}`);
    if (sha256(p.config.text) !== p.config.sha256) fail(c, "config hash", "the configuration's sha256 does not match its stored text");
    if (p.outcome !== outcomeText(c.state, c.code)) fail(c, "outcome", `provenance says ${p.outcome}, the cell says ${outcomeText(c.state, c.code)}`);
    if (p.input.entry !== c.entry || p.input.version !== c.version) fail(c, "input identity", `${p.input.entry}/${p.input.version} is not ${c.entry}/${c.version}`);
    if (manifestOf(p.input.files) !== p.input.manifest_sha256) fail(c, "input hash", "the input manifest sha256 does not match its file list");
    const now = ctx.inputFiles(c.entry, c.version);
    if (now === null || JSON.stringify(now) !== JSON.stringify(p.input.files)) fail(c, "input hash", "the input files do not match the Library entry's files");
    // output: present exactly when the state allows it, and hashed as stored
    const store = (RAW_ENGINES as readonly string[]).includes(c.engine) ? ctx.raw[c.engine as (typeof RAW_ENGINES)[number]] : null;
    if (p.output.sha256 !== null) {
      const text = store?.get(p.output.sha256);
      if (text === undefined) fail(c, "output hash", "no stored raw output has this sha256");
      else if (sha256(text) !== p.output.sha256) fail(c, "output hash", "the stored raw output does not hash to the recorded sha256");
    }
    if (c.state === "ran" && p.output.sha256 === null) fail(c, "outcome vs output", "the cell says it ran but has no output");
    if ((c.state === "not_run" || c.state === "not_applicable") && p.output.sha256 !== null) fail(c, "outcome vs output", `a ${c.state} cell has an output`);
    // tools: versions and hashes from the lock; the lock hash itself
    if (p.tools.length && p.tools_lock_sha256 !== ctx.lock.sha256) fail(c, "tools lock", "the tools-lock sha256 is not the current lock's");
    if (!p.tools.length && p.tools_lock_sha256 !== null) fail(c, "tools lock", "a tools-lock hash without any tool");
    for (const t of p.tools) {
      if (!(TOOLS_OF[c.engine] ?? []).includes(t.name)) { fail(c, "tool version", `${t.name} is not a tool of this engine`); continue; }
      if (t.name === "forge" || t.name === "forge-std") { if (locked.get(`${t.name}@${t.version}`) !== t.sha256) fail(c, "tool version", `${t.name} ${t.version} ${t.sha256.slice(0, 12)} is not in the lock`); }
      else if (t.name === "slither") { if (t.version !== SLITHER_VERSION || t.sha256 !== py) fail(c, "tool version", `slither ${t.version} ${t.sha256.slice(0, 12)} is not the lock's ${SLITHER_VERSION}`); }
      else if (t.name === "solc") { if (solcLock.get(t.version) !== t.sha256) fail(c, "tool version", `solc ${t.version} ${t.sha256.slice(0, 12)} is not in the lock`); }
      else fail(c, "tool version", `${t.name} is not a tool of this engine`);
    }
  }
  return out;
}
/** Marks every cell that failed a check as `failed` (it stays in the records with the check named). */
export function applyFailures(cells: Cell[], failures: readonly ProvenanceFailure[]): Cell[] {
  const by = new Map<string, string[]>(); for (const f of failures) by.set(f.cell, [...(by.get(f.cell) ?? []), `${f.check}: ${f.detail}`]);
  return cells.map((c) => { if (!by.has(c.id) || c.state === "failed") return c; const code = by.get(c.id)!.join("; "); return { ...c, state: "failed" as const, code, outcome: null, provenance: { ...c.provenance, outcome: outcomeText("failed", code) } }; });
}

// ------------------------------------------------------------------------------------------------ files
const lines = (head: Record<string, unknown>, key: string, rows: readonly unknown[]) => `${JSON.stringify(head).slice(0, -1)},${JSON.stringify(key)}:[\n${rows.map((r) => JSON.stringify(r)).join(",\n")}\n]}\n`;
export function cellsText(cells: readonly Cell[]): string {
  return lines({ schema: CELLS_SCHEMA, generated_by: "npm run brain:cycle", registry: ENGINE_REGISTRY.map((r) => ({ id: r.id, version: r.version, executes: r.executes })) }, "cells", cells);
}
export function rawText(engine: (typeof RAW_ENGINES)[number], raw: RawStore): string {
  return lines({ schema: RAW_SCHEMA, engine, note: "raw engine output, whole, keyed by its sha256; read by no rule in stage 2" }, "outputs", [...raw[engine]].sort(([a], [b]) => (a < b ? -1 : 1)).map(([h, output]) => ({ sha256: h, output })));
}
/** Writes cells.json and raw/<engine>.json into the results directory (only when changed). The source tree is never written here. */
export function writeCells(root: string, cells: readonly Cell[], raw: RawStore): string[] {
  mkdirSync(join(root, RAW_DIR), { recursive: true });
  const files: Array<[string, string]> = [[join(root, CELLS_FILE), cellsText(cells)], ...RAW_ENGINES.map((e) => [join(root, RAW_DIR, `${e}.json`), rawText(e, raw)] as [string, string])];
  for (const [p, t] of files) if (!existsSync(p) || readFileSync(p, "utf8") !== t) writeFileSync(p, t);
  return files.map(([p]) => p);
}
/** Reads the written files back, as a reader would. */
export function readCells(root: string): { cells: Cell[]; raw: RawStore } {
  const cells = (JSON.parse(readFileSync(join(root, CELLS_FILE), "utf8")) as { cells: Cell[] }).cells;
  const raw = emptyRaw();
  for (const e of RAW_ENGINES) for (const o of (JSON.parse(readFileSync(join(root, RAW_DIR, `${e}.json`), "utf8")) as { outputs: Array<{ sha256: string; output: string }> }).outputs) raw[e].set(o.sha256, o.output);
  return { cells, raw };
}
/** The input files of every (entry, version) as the Library holds them: the reference the input-hash check compares against. */
export function libraryInputs(entries: readonly Entry[], store: string): CheckContext["inputFiles"] {
  const m = new Map<string, Array<{ path: string; sha256: string }>>();
  for (const e of entries) {
    let any = false;
    for (const v of ["vulnerable", "fixed"] as const) {
      const p = v === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code;
      if (p.status === "present" && p.where?.endsWith(".sol")) { any = true; m.set(`${e.id}/${v}`, [{ path: studyPath(p.where), sha256: sha256(readFileSync(join(store, p.where), "utf8")) }]); }
    }
    if (!any) m.set(`${e.id}/none`, []);
  }
  return (entry, version) => m.get(`${entry}/${version}`) ?? null;
}

// ------------------------------------------------------------------------------------------------ counts for the report
export interface EngineCells {
  engine: EngineId; entries: number; executed_entries: number;
  cells: number; ran: number; abstained: number; failed: number; not_applicable: number;
  not_run: Array<{ reason: string; count: number }>;
  abstained_codes: Array<{ code: string; count: number }>;
}
export const executedCell = (c: Pick<Cell, "state">): boolean => c.state === "ran" || c.state === "abstained";
export function engineCells(cells: readonly Cell[], entries: number): EngineCells[] {
  return ENGINE_IDS.map((engine) => {
    const mine = cells.filter((c) => c.engine === engine);
    const group = (xs: Cell[]) => { const m = new Map<string, number>(); for (const c of xs) m.set(c.code ?? "", (m.get(c.code ?? "") ?? 0) + 1); return [...m].sort((a, b) => a[0].localeCompare(b[0])); };
    return { engine, entries, executed_entries: new Set(mine.filter(executedCell).map((c) => c.entry)).size, cells: mine.length,
      ran: mine.filter((c) => c.state === "ran").length, abstained: mine.filter((c) => c.state === "abstained").length, failed: mine.filter((c) => c.state === "failed").length,
      not_applicable: mine.filter((c) => c.state === "not_applicable").length,
      not_run: group(mine.filter((c) => c.state === "not_run")).map(([reason, count]) => ({ reason, count })),
      abstained_codes: group(mine.filter((c) => c.state === "abstained")).map(([code, count]) => ({ code, count })) };
  });
}
/** Slither detectors not mapped to a class, per Library class: how many versions each fired on. Counted, never interpreted (AM-4). */
export function unmappedSlither(cells: readonly Cell[], raw: RawStore, classOf: (entry: string) => string): Array<{ class: string; detectors: Array<{ check: string; versions: number }> }> {
  const by = new Map<string, Map<string, number>>();
  for (const c of cells) {
    if (c.engine !== "slither" || c.state !== "ran" || !c.provenance.output.sha256) continue;
    const doc = JSON.parse(raw.slither.get(c.provenance.output.sha256) ?? "{}") as { results?: { detectors?: Array<{ check?: string }> } };
    const checks = new Set((doc.results?.detectors ?? []).map((d) => d.check ?? "").filter((k) => k && !SLITHER_DETECTOR_CLASS[k]));
    const m = by.get(classOf(c.entry)) ?? by.set(classOf(c.entry), new Map()).get(classOf(c.entry))!;
    for (const k of checks) m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...by].sort((a, b) => a[0].localeCompare(b[0])).filter(([, m]) => m.size).map(([cls, m]) => ({ class: cls, detectors: [...m].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([check, versions]) => ({ check, versions })) }));
}
