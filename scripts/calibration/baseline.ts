/**
 * Frozen per-engine baselines (CLAUDE-BRIEF Q-004): one file per engine holding every cell that engine produced on each dev set, keyed by
 * the engine's code fingerprint (N-14) and the tools lock, plus an index of the files' sha256. A preregistration pins the INDEX sha256;
 * "previously missed now detected" (§Metrics) is read against these files and nothing else.
 *
 * A cell keeps only what grading reads (entry, version, state, outcome): the same engine on the same inputs gives a byte-identical file.
 * Every set must have been produced by the same engine code: a fingerprint that differs between sets is refused, never merged.
 *
 *   npx tsx scripts/calibration/baseline.ts --set <name>=<run dir>:<entries.json> [--set ...] --out <dir>     freeze
 *   npx tsx scripts/calibration/baseline.ts --verify <dir>                                                    re-hash, exit 1 on any mismatch
 * A run dir holds the runner's cells.json, fingerprints.json and run.json.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export const BASELINE_SCHEMA = "agentsmith-engine-baseline/1";
export const BASELINE_INDEX_SCHEMA = "agentsmith-engine-baselines/1";
const sha = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");

type Cell = { entry: string; version: string; engine: string; state: string; outcome: string | null };
export interface RunSet { name: string; cells: Cell[]; cells_sha256: string; entries_sha256: string; fingerprints: Record<string, { code_sha256: string }>; lock_sha256: string }
export interface Baseline {
  schema: string; engine: string; code_sha256: string; tools_lock_sha256: string;
  sets: Array<{ name: string; cells_sha256: string; entries_sha256: string; entries: number; cells: number }>;
  cells: Array<{ set: string; entry: string; version: string; state: string; outcome: string | null }>;
}

export function freeze(sets: readonly RunSet[]): Map<string, Baseline> {
  if (!sets.length) throw new Error("no sets");
  const engines = [...new Set(sets.flatMap((s) => s.cells.map((c) => c.engine)))].sort();
  const out = new Map<string, Baseline>();
  for (const engine of engines) {
    const codes = [...new Set(sets.map((s) => s.fingerprints[engine]?.code_sha256 ?? "missing"))];
    if (codes.length !== 1 || codes[0] === "missing") throw new Error(`${engine}: the sets were produced by different engine code (${codes.join(", ")}); a baseline is one engine version`);
    const locks = [...new Set(sets.map((s) => s.lock_sha256))];
    if (locks.length !== 1) throw new Error(`the sets were produced with different tools locks (${locks.join(", ")})`);
    const cells = sets.flatMap((s) => s.cells.filter((c) => c.engine === engine).map((c) => ({ set: s.name, entry: c.entry, version: c.version, state: c.state, outcome: c.outcome ?? null })))
      .sort((a, b) => (a.set + a.entry + a.version < b.set + b.entry + b.version ? -1 : 1));
    out.set(engine, {
      schema: BASELINE_SCHEMA, engine, code_sha256: codes[0]!, tools_lock_sha256: locks[0]!,
      sets: sets.map((s) => ({ name: s.name, cells_sha256: s.cells_sha256, entries_sha256: s.entries_sha256, entries: new Set(s.cells.filter((c) => c.engine === engine).map((c) => c.entry)).size, cells: s.cells.filter((c) => c.engine === engine).length })),
      cells,
    });
  }
  return out;
}

export const serialise = (b: unknown) => `${JSON.stringify(b, null, 1)}\n`;

/** detected outcomes per engine: what "detected" means for each engine's cells */
export const DETECTED: Readonly<Record<string, string>> = { structural: "detected", slither: "detected", weirdness: "flagged", apex: "fired", foundry: "supports" };

/** entries a baseline MISSED on the vulnerable version that a new run detects on the same set and entry (excluding `exclude`) */
export function previouslyMissedNowDetected(base: Baseline, now: ReadonlyArray<{ set: string; entry: string; version: string; state: string; outcome: string | null }>, exclude: ReadonlySet<string> = new Set()) {
  const hit = DETECTED[base.engine] ?? "detected"; const key = (c: { set: string; entry: string }) => `${c.set}|${c.entry}`;
  const was = new Map(base.cells.filter((c) => c.version === "vulnerable" && c.state === "ran").map((c) => [key(c), c.outcome === hit]));
  const out: string[] = []; let comparable = 0;
  for (const c of now) {
    if (c.version !== "vulnerable" || c.state !== "ran" || exclude.has(c.entry)) continue;
    const w = was.get(key(c)); if (w === undefined) continue; comparable++;
    if (!w && c.outcome === hit) out.push(key(c));
  }
  return { comparable, now_detected: out.sort() };
}

function loadRun(name: string, dir: string, entriesPath: string): RunSet {
  const cellsRaw = readFileSync(join(dir, "cells.json"));
  const parsed = JSON.parse(cellsRaw.toString("utf8")) as { cells: Cell[] } | Cell[];
  const run = JSON.parse(readFileSync(join(dir, "run.json"), "utf8")) as { tools_image?: { lock_sha256?: string } };
  return { name, cells: Array.isArray(parsed) ? parsed : parsed.cells, cells_sha256: sha(cellsRaw), entries_sha256: sha(readFileSync(entriesPath)), fingerprints: JSON.parse(readFileSync(join(dir, "fingerprints.json"), "utf8")), lock_sha256: run.tools_image?.lock_sha256 ?? "unknown" };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const args = process.argv.slice(2); const vi = args.indexOf("--verify");
  if (vi >= 0) {
    const dir = args[vi + 1]!; const idx = JSON.parse(readFileSync(join(dir, "baselines.json"), "utf8")) as { files: Record<string, { file: string; sha256: string }> };
    let bad = 0;
    for (const [engine, f] of Object.entries(idx.files)) { const got = sha(readFileSync(join(dir, f.file))); const ok = got === f.sha256; if (!ok) bad++; console.log(`[baseline] ${engine.padEnd(10)} ${ok ? "ok" : `MISMATCH ${got}`} ${f.file}`); }
    console.log(`[baseline] index sha256 ${sha(readFileSync(join(dir, "baselines.json")))}`); process.exit(bad ? 1 : 0);
  }
  const sets: RunSet[] = []; let out = "";
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--out") out = args[++i]!;
    else if (args[i] === "--set") { const m = /^([\w-]+)=(.+):(.+)$/.exec(args[++i] ?? ""); if (!m) { console.error("--set <name>=<run dir>:<entries.json>"); process.exit(2); } sets.push(loadRun(m[1]!, m[2]!, m[3]!)); }
  }
  if (!out || !sets.length) { console.error("usage: baseline.ts --set <name>=<run dir>:<entries.json> [...] --out <dir> | --verify <dir>"); process.exit(2); }
  mkdirSync(out, { recursive: true }); const files: Record<string, { file: string; sha256: string; code_sha256: string; cells: number }> = {};
  for (const [engine, b] of freeze(sets)) {
    const text = serialise(b); const file = `baseline-${engine}.json`; writeFileSync(join(out, file), text);
    files[engine] = { file, sha256: sha(text), code_sha256: b.code_sha256, cells: b.cells.length };
    console.log(`[baseline] ${engine.padEnd(10)} code ${b.code_sha256.slice(0, 12)} cells ${b.cells.length} sha256 ${files[engine]!.sha256}`);
  }
  const index = serialise({ schema: BASELINE_INDEX_SCHEMA, sets: sets.map((s) => ({ name: s.name, cells_sha256: s.cells_sha256, entries_sha256: s.entries_sha256 })), tools_lock_sha256: sets[0]!.lock_sha256, files });
  writeFileSync(join(out, "baselines.json"), index);
  console.log(`[baseline] index baselines.json sha256 ${sha(index)}  <- pin this in a preregistration`);
}
