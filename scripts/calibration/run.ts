/**
 * Calibration runner (CLAUDE-BRIEF Q-021 and N-14): runs the five engines on every Library version with Solidity source and writes one
 * cell per (entry, version, engine) with each finding's location, for scripts/loop/calibration-matrix.ts.
 *
 * Promoted from docs/research-runs/brain-overnight-2026-12-04/scripts/run5.mts. It calls the same frozen raw runners the brain cycle
 * uses (scripts/brain-cycle/cells.ts, apex.ts, foundry.ts: structuralRaw, slitherRawRunner, weirdnessRaw, apexRaw, reproduceVersion), and
 * computes the outcome with the Library's own rule (apps/api/src/library/classes.ts outcomeOf), as the cycle's study does. What differs:
 * every raw run goes through scripts/calibration/cache.ts, keyed by engine id, version, the engine's code hash, the tools, the config and
 * the input. The cycle's raw-cache-*.json files are never read.
 *
 *   npx tsx scripts/calibration/run.ts --out <dir> [--cache <dir>] [--entries library/records/entries.json] [--store <library store>]
 *                                      [--only <id,id>] [--no-tools]
 *
 * Writes <out>/cells.json, <out>/fingerprints.json and <out>/run.json (counts, cache hits and misses, timings). Offline: no network, no
 * chain. Slither and Foundry run only with the verified tools image, in its sandbox; without it their cells say not_run.
 */
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseSlitherJson } from "../../apps/api/src/engine/tools/slither.js";
import { outcomeOf } from "../../apps/api/src/library/classes.js";
import { cacheKey, engineFingerprint, ENGINE_ROOTS, inputSha256, openCache, sha256, type Cache, type EngineFingerprint, type KeyParts } from "./cache.js";

export const RUNNER = "agentsmith-calibration-runner/1";
export const ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"] as const;
export type Engine = (typeof ENGINES)[number];

export interface Finding { engine: Engine; class: string | null; check?: string; contract: string | null; function: string | null; file: string | null; lines: number[] }
export interface RunCell {
  entry: string; version: "vulnerable" | "fixed"; engine: Engine;
  state: "ran" | "abstained" | "not_run" | "not_applicable" | "failed"; code: string | null; outcome: string | null; detail: string | null;
  /** what the engine raised, with location; Structural and Slither findings carry a class (null = a Slither detector mapped to no class) */
  findings: Finding[];
  cache: { key: string; hit: boolean } | null;
}

const arg = (n: string): string | undefined => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : undefined; };

export function structuralFindings(raw: string): Finding[] {
  const doc = JSON.parse(raw) as { findings?: Array<{ class: string; contract?: string; function?: string; file?: string; line?: number }> };
  return (doc.findings ?? []).map((f) => ({ engine: "structural" as const, class: f.class, contract: f.contract ?? null, function: f.function ?? null, file: f.file ?? null, lines: typeof f.line === "number" ? [f.line] : [] }));
}
type SlitherDet = { check: string; bugClass: string | null; elements: Array<{ type: string; name: string; contract: string | null; file: string; lines: number[] }> };
export function slitherFindings(detections: readonly SlitherDet[]): Finding[] {
  return detections.map((d) => {
    const fn = d.elements.find((e) => e.type === "function");
    const lines = [...new Set(d.elements.flatMap((e) => e.lines ?? []))].sort((a, b) => a - b);
    return { engine: "slither" as const, class: d.bugClass, check: d.check, contract: fn?.contract ?? d.elements[0]?.contract ?? null, function: fn ? fn.name : null, file: d.elements[0]?.file ?? null, lines };
  });
}

/** Slither's findings with locations, parsed from its JSON output (the raw runner keeps only check and class per detection) */
export function slitherFindingsOf(rawOutput: string): Finding[] {
  const p = parseSlitherJson(rawOutput);
  if (!("detections" in p)) throw new Error("Slither output did not parse");
  return slitherFindings(p.detections as SlitherDet[]);
}

async function main(): Promise<void> {
  const repo = fileURLToPath(new URL("../..", import.meta.url)).replace(/\/$/, "");
  const out = arg("--out"); if (!out) throw new Error("--out <dir> is required");
  const cacheDir = arg("--cache") ?? join(homedir(), ".cache", "agentsmith-calibration");
  const entriesPath = arg("--entries") ?? join(repo, "library/records/entries.json");
  const store = arg("--store") ?? (process.env.AGENTSMITH_LIBRARY_DIR?.trim() || join(homedir(), ".cache", "agentsmith-library"));
  const only = arg("--only") ? new Set(arg("--only")!.split(",")) : null;
  const t0 = Date.now(); mkdirSync(out, { recursive: true });
  const log = (s: string) => console.log(`[calibration] ${s}`);

  const C = await import("../brain-cycle/cells.js"); const A = await import("../brain-cycle/apex.js"); const F = await import("../brain-cycle/foundry.js");
  const { registryEntry } = await import("../brain-cycle/engines.js");
  const { verifyToolsImage } = await import("../../apps/api/src/engine/tools/tools-image.js");
  const image = process.argv.includes("--no-tools") ? { ok: false as const, reason: "--no-tools" } : verifyToolsImage(process.env.AGENTSMITH_TOOLS_ROOT?.trim() || join(homedir(), ".cache", "agentsmith-tools", "image"));
  if (image.ok) await import("../../apps/api/src/engine/tools/tool-host/register.js");
  const slither = image.ok ? C.slitherRawRunner(image) : null; const frun = image.ok ? F.foundryRunner(image) : null;
  const imageTools = image.ok ? [{ name: "tools-image-lock", version: "lock", sha256: image.lockSha256 }] : [];

  const fp = Object.fromEntries(ENGINES.map((e) => [e, engineFingerprint(repo, e, ENGINE_ROOTS[e])])) as Record<Engine, EngineFingerprint>;
  writeFileSync(join(out, "fingerprints.json"), `${JSON.stringify(fp, null, 1)}\n`);
  const cache: Cache = openCache(cacheDir);
  log(`cache ${cacheDir} (${cache.dir === cacheDir ? "opened" : "?"}); tools image ${image.ok ? "verified" : `not verified (${(image as { reason?: string }).reason ?? "?"})`}`);
  log(`engine code: ${ENGINES.map((e) => `${e} ${fp[e].code_sha256.slice(0, 12)} (${fp[e].files.length} files)`).join("; ")}`);

  /** a raw run through the keyed cache */
  const cached = async <T>(engine: Engine, tools: KeyParts["tools"], config: unknown, input: string, run: () => Promise<T> | T): Promise<{ value: T; key: string; hit: boolean }> => {
    const parts: KeyParts = { engine, engine_version: registryEntry(engine).version, code_sha256: fp[engine].code_sha256, tools, config, input_sha256: input };
    const key = cacheKey(parts); const got = cache.get<T>(key);
    if (got !== undefined) return { value: got, key, hit: true };
    const value = await run(); cache.put(key, parts, value); return { value, key, hit: false };
  };

  const ej = JSON.parse(readFileSync(entriesPath, "utf8")) as { entries?: unknown[] } | unknown[];
  type E = { id: string; class: string; source: string; parts: { vulnerable_code: { status: string; where: string | null }; fixed_code: { status: string; where: string | null } } };
  const entries = ((Array.isArray(ej) ? ej : ej.entries) as E[]).filter((e) => !only || only.has(e.id));
  const cells: RunCell[] = [];
  let n = 0;
  for (const e of entries) {
    const versions = (["vulnerable", "fixed"] as const).flatMap((v) => { const p = v === "vulnerable" ? e.parts.vulnerable_code : e.parts.fixed_code; return p.status === "present" && p.where?.endsWith(".sol") ? [{ v, where: p.where }] : []; });
    if (!versions.length) continue;
    n++;
    let twin: unknown[] = [];
    for (const { v, where } of versions) {
      const text = readFileSync(join(store, where), "utf8"); const path = `contracts/${where.split("/").slice(-2).join("_")}`;
      const files = [{ path, sha256: sha256(text) }]; const input = inputSha256(files); const im = C.manifestOf(files);
      const push = (engine: Engine, c: Omit<RunCell, "entry" | "version" | "engine">) => cells.push({ entry: e.id, version: v, engine, ...c });

      // Structural
      const s = await cached("structural", [], C.STRUCTURAL_CONFIG, input, () => C.structuralRaw(path, text));
      let sRaw: string | null = null;
      if (!s.value.ok) push("structural", { state: "abstained", code: "crashed", outcome: null, detail: null, findings: [], cache: { key: s.key, hit: s.hit } });
      else { sRaw = s.value.raw; const fs = structuralFindings(s.value.raw); push("structural", { state: "ran", code: null, outcome: outcomeOf("structural", e.class, v, s.value.classes), detail: s.value.classes.length ? `raised ${s.value.classes.join(", ")}` : "raised nothing", findings: fs, cache: { key: s.key, hit: s.hit } }); }

      // Slither
      let slRaw: string | null = null;
      if (!slither) push("slither", { state: "not_run", code: "tools_image_unverified", outcome: null, detail: null, findings: [], cache: null });
      else {
        const r = await cached("slither", imageTools, C.SLITHER_BASE_CONFIG, input, () => slither([{ path, content: Buffer.from(text, "utf8") }]));
        const run = r.value as Awaited<ReturnType<typeof slither>>; const ck = { key: r.key, hit: r.hit };
        if (!run.ok) push("slither", { state: "abstained", code: run.code, outcome: null, detail: null, findings: [], cache: ck });
        else {
          const bad = run.compilations.filter((c) => c.outcome !== "compiled").map((c) => c.outcome);
          if (bad.length) push("slither", { state: "abstained", code: bad.join(", "), outcome: null, detail: null, findings: [], cache: ck });
          else {
            slRaw = run.rawOutput;
            const mapped = [...new Set(run.detections.map((d) => d.bugClass).filter((c): c is string => !!c))].sort();
            const unmapped = run.detections.filter((d) => !d.bugClass).length;
            push("slither", { state: "ran", code: null, outcome: outcomeOf("slither", e.class, v, mapped), detail: `${run.detections.length} detections (${run.detections.length - unmapped} mapped, ${unmapped} not mapped to a class)`, findings: slitherFindingsOf(run.rawOutput), cache: ck });
          }
        }
      }

      // Weirdness
      const w = await cached("weirdness", [], C.WEIRDNESS_CONFIG, input, () => C.weirdnessRaw(path, text, im));
      if (w.value.state === "ran") { const qs = w.value.questions; push("weirdness", { state: "ran", code: null, outcome: qs.length ? "flagged" : "quiet", detail: qs.length ? `${qs.length} question(s)` : "no question", findings: [], cache: { key: w.key, hit: w.hit } }); }
      else push("weirdness", { state: w.value.state, code: w.value.code, outcome: null, detail: null, findings: [], cache: { key: w.key, hit: w.hit } });

      // APEX
      const a = await cached("apex", [], A.APEX_CONFIG, input, () => A.apexRaw(path, text));
      let viol: Parameters<typeof F.apexLeads>[0] = [];
      if (a.value.state === "failed") push("apex", { state: "abstained", code: a.value.code, outcome: null, detail: null, findings: [], cache: { key: a.key, hit: a.hit } });
      else { viol = a.value.summary.violations; push("apex", { state: a.value.state, code: a.value.code, outcome: a.value.state === "ran" ? (viol.length ? "fired" : "quiet") : null, detail: A.apexDetail(a.value.summary), findings: [], cache: { key: a.key, hit: a.hit } }); }

      // Foundry: the frozen templates on this version's leads; the fixed version re-runs the vulnerable version's anchors
      const own = [...F.structuralLeads(sRaw), ...F.slitherLeads(slRaw), ...F.apexLeads(viol)];
      if (!frun || !image.ok) push("foundry", { state: "not_run", code: "tools_image_unverified", outcome: null, detail: null, findings: [], cache: null });
      else {
        const leadInput = inputSha256(files, { own, twin: v === "fixed" ? twin : [] });
        const fr = await cached("foundry", imageTools, F.FOUNDRY_CONFIG, leadInput, () => F.reproduceVersion({ path, text, inputManifest: im, own, twin: (v === "fixed" ? twin : []) as never, run: frun, lockSha256: image.lockSha256, cache: {}, onFresh: () => {} }));
        if (v === "vulnerable") twin = F.anchorsOf(own).anchors;
        const fc = F.foundryCellOf(fr.value);
        push("foundry", { state: fc.state, code: fc.code, outcome: fc.outcome, detail: fc.detail, findings: [], cache: { key: fr.key, hit: fr.hit } });
      }
    }
    if (n % 10 === 0) log(`${n} entries; cache ${cache.stats.hits} hits, ${cache.stats.misses} misses; ${Math.round((Date.now() - t0) / 1000)}s`);
  }
  writeFileSync(join(out, "cells.json"), `${JSON.stringify({ schema: RUNNER, cells }, null, 1)}\n`);
  const summary = {
    runner: RUNNER, entries_with_code: n, cells: cells.length, cache_dir_given: arg("--cache") ? "yes" : "default", cache: cache.stats,
    cache_by_engine: Object.fromEntries(ENGINES.map((g) => [g, { hits: cells.filter((c) => c.engine === g && c.cache?.hit).length, misses: cells.filter((c) => c.engine === g && c.cache && !c.cache.hit).length, uncached: cells.filter((c) => c.engine === g && !c.cache).length }])),
    tools_image: image.ok ? { lock_sha256: image.lockSha256 } : null, entries_sha256: sha256(readFileSync(entriesPath)), seconds: Math.round((Date.now() - t0) / 1000),
  };
  writeFileSync(join(out, "run.json"), `${JSON.stringify(summary, null, 1)}\n`);
  log(`done: ${n} entries with code, ${cells.length} cells; cache ${JSON.stringify(cache.stats)}; ${summary.seconds}s`);
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) main().catch((e) => { console.error(e); process.exit(1); });
