/**
 * N-30 (pre-registered in eval/brief/N-30/prereg.md, 2f5bd84): the Slither class-map candidate n30-class-map/1, re-scored on STORED
 * cells. No engine runs. The active map in apps/api/src/engine/capabilities.ts is not changed.
 *
 *   npx tsx scripts/calibration/n30.ts --library <cells.json> --mutation <cells.json> --mutation-entries <entries.json> [--out eval/brief/N-30]
 *
 * The real-pair cells and entries are the committed eval/brief/P1-dev-pairs files.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { ENGINE_CLASSES } from "../../apps/api/src/library/classes.js";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
export type Finding = { check: string; class: string | null; function: string | null; lines: number[] };
export type Cell = { entry: string; version: "vulnerable" | "fixed"; engine: string; state: string; findings?: Finding[] };
export type ClassMap = { name: string; detector: (f: Finding) => string | null; counts: (libraryClass: string) => readonly string[] };

export const INCUMBENT: ClassMap = { name: "incumbent", detector: (f) => f.class, counts: (c) => (ENGINE_CLASSES.slither as Record<string, readonly string[]>)[c] ?? [] };
/** n30-class-map/1: timestamp -> time-manipulation, which counts for library class time-manipulation. Nothing else changes. */
export const CANDIDATE: ClassMap = { name: "n30-class-map/1",
  detector: (f) => (f.check === "timestamp" ? "time-manipulation" : f.class),
  counts: (c) => (c === "time-manipulation" ? ["time-manipulation"] : INCUMBENT.counts(c)) };

const raised = (cell: Cell, m: ClassMap) => (cell.findings ?? []).map((f) => ({ f, cls: m.detector(f) })).filter((x) => x.cls !== null);
/** whether the cell raises a class that counts for the library class (file level), and whether one is at the labelled place */
export function hit(cell: Cell, libraryClass: string, m: ClassMap, label?: { lines: number[]; functions: string[] }) {
  const counts = m.counts(libraryClass); const matching = raised(cell, m).filter((x) => counts.includes(x.cls!));
  const at = label ? matching.some(({ f }) => (f.function !== null && label.functions.includes(f.function)) || f.lines.some((l) => label.lines.some((x) => Math.abs(l - x) <= 5))) : null;
  return { file: matching.length > 0, at };
}

type Entry = { id: string; class: string };
const ran = (c: Cell) => c.engine === "slither" && c.state === "ran";
/** Pure: metric 1 (recall for one library class), metric 2 (false alarms on fixed), under one map. */
export function measure(cells: readonly Cell[], entries: readonly Entry[], m: ClassMap, cls: string, labels: Record<string, { lines: number[]; functions: string[] }> = {}) {
  const byId = new Map(entries.map((e) => [e.id, e]));
  const vul = cells.filter((c) => ran(c) && c.version === "vulnerable" && byId.get(c.entry)?.class === cls);
  const recall = vul.map((c) => ({ entry: c.entry, ...hit(c, cls, m, labels[c.entry]) }));
  const fixed = cells.filter((c) => ran(c) && c.version === "fixed" && byId.has(c.entry));
  const fa = fixed.filter((c) => hit(c, byId.get(c.entry)!.class, m).file).map((c) => c.entry);
  return { recall: { n: recall.length, detected: recall.filter((r) => r.file).length, at_location: recall.filter((r) => r.at).length, labelled: recall.filter((r) => r.at !== null).length, entries: recall },
    fixed: { analysed: fixed.length, flagged: fa.length, rate: fixed.length ? fa.length / fixed.length : null, entries: fa } };
}

/** metric 3: where `timestamp` fires (vulnerable and fixed versions), by library class */
export function spread(cells: readonly Cell[], entries: readonly Entry[]) {
  const byId = new Map(entries.map((e) => [e.id, e.class])); const out: Record<string, Record<string, number>> = {};
  for (const c of cells.filter((x) => ran(x) && (x.findings ?? []).some((f) => f.check === "timestamp"))) {
    const k = byId.get(c.entry) ?? "unknown"; out[k] ??= {}; out[k][c.version] = (out[k][c.version] ?? 0) + 1;
  }
  return out;
}

const load = (p: string) => { const raw = readFileSync(p); const j = JSON.parse(raw.toString("utf8")) as { cells?: Cell[]; entries?: Entry[] } | Cell[]; return { raw, j }; };
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k: string) => { const i = process.argv.indexOf(k); if (i < 0) throw new Error(`missing ${k}`); return process.argv[i + 1]!; };
  const out = resolve(ROOT, process.argv.includes("--out") ? arg("--out") : "eval/brief/N-30");
  const lib = load(arg("--library")); const mut = load(arg("--mutation")); const mutE = load(arg("--mutation-entries"));
  const real = load(join(ROOT, "eval/brief/P1-dev-pairs/cells.json")); const realE = load(join(ROOT, "eval/brief/P1-dev-pairs/entries.json"));
  const libE = load(join(ROOT, "library/records/entries.json"));
  const n11 = (JSON.parse(readFileSync(join(ROOT, "eval/brief/N-11/labels.json"), "utf8")) as { labels: Record<string, { lines: number[]; functions: string[] }> }).labels;
  const cellsOf = (x: ReturnType<typeof load>) => (Array.isArray(x.j) ? x.j : x.j.cells!); const entriesOf = (x: ReturnType<typeof load>) => (x.j as { entries: Entry[] }).entries;
  const sets = { library: [cellsOf(lib), entriesOf(libE)], mutation: [cellsOf(mut), entriesOf(mutE)], real: [cellsOf(real), entriesOf(realE)] } as const;
  const result = {
    schema: "agentsmith-n30/1", prereg: "eval/brief/N-30/prereg.md", label: "classification fix, not a new detector", data_kind: "dev", heldout: false,
    inputs: { library_cells: sha(lib.raw), mutation_cells: sha(mut.raw), mutation_entries: sha(mutE.raw), real_cells: sha(real.raw), library_entries: sha(libE.raw) },
    maps: Object.fromEntries([INCUMBENT, CANDIDATE].map((m) => [m.name, Object.fromEntries(Object.entries(sets).map(([k, [c, e]]) => [k, measure(c, e, m, "time-manipulation", k === "library" ? n11 : {})]))])),
    timestamp_spread: Object.fromEntries(Object.entries(sets).map(([k, [c, e]]) => [k, spread(c, e)])),
    uninitialized_storage_fires: Object.fromEntries(Object.entries(sets).map(([k, [c]]) => [k, c.filter((x) => ran(x) && (x.findings ?? []).some((f) => f.check === "uninitialized-storage")).map((x) => `${x.entry}|${x.version}`)])),
  };
  mkdirSync(out, { recursive: true }); writeFileSync(join(out, "result.json"), `${JSON.stringify(result, null, 2)}\n`);
  const r = (m: string, s: string) => (result.maps as Record<string, Record<string, ReturnType<typeof measure>>>)[m]![s]!;
  for (const m of [INCUMBENT.name, CANDIDATE.name]) {
    const L = r(m, "library").recall;
    process.stdout.write(`${m}: time-manipulation recall (library) ${L.detected}/${L.n} file-level, ${L.at_location}/${L.labelled} at the labelled place; fixed false alarms: ` +
      ["library", "mutation", "real"].map((s) => `${s} ${r(m, s).fixed.flagged}/${r(m, s).fixed.analysed}`).join(", ") + "\n");
  }
  process.stdout.write(`timestamp spread: ${JSON.stringify(result.timestamp_spread)}\nuninitialized-storage fires: ${JSON.stringify(result.uninitialized_storage_fires)}\n`);
}
