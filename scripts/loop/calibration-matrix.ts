/**
 * Calibration matrix (loop task Q-003): one row per library vulnerability, one result per engine per version, built only from
 * the brain cycle's provenance-checked cells (scripts/brain-cycle/cells.ts). Nothing is estimated: a result exists only where a
 * cell exists, and every cell that did not run says why.
 *
 * `npx tsx scripts/loop/calibration-matrix.ts <cells.json> <entries.json> <out.json> [--note <text>] [--labels <labels.json>]`
 *
 * Results (fixed vocabulary, MATRIX_RULES below):
 *   vulnerable version: detected | reproduced | flagged_unclassified | missed | not_reproduced | not_analysed | not_applicable
 *   fixed version:      rejected_fixed | false_positive | not_analysed | not_applicable | no_fixed_version
 * Structural and Slither name a class, so they "detect" (the labelled class was raised). Weirdness and APEX raise class-less
 * questions or violations, so a flag on a vulnerable version is "flagged_unclassified" and never counted as a detection. Foundry
 * "reproduces" (supports) or does not (weakens or inconclusive: "not_reproduced").
 */
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { ENGINE_CLASSES } from "../../apps/api/src/library/classes.js";

export const MATRIX_SCHEMA = "agentsmith-calibration-matrix/2"; // /2 (N-11): location, unmapped_signal
export const ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"] as const;
export type Engine = (typeof ENGINES)[number];
export type VulnResult = "detected" | "reproduced" | "flagged_unclassified" | "missed" | "not_reproduced" | "not_analysed" | "not_applicable";
export type FixedResult = "rejected_fixed" | "false_positive" | "not_analysed" | "not_applicable" | "no_fixed_version";

export const MATRIX_RULES = [
  "structural/slither on vulnerable: ran+detected -> detected; ran+missed -> missed",
  "weirdness on vulnerable: ran+flagged -> flagged_unclassified; ran+quiet -> missed",
  "apex on vulnerable: ran+fired -> flagged_unclassified; ran+quiet -> missed",
  "foundry on vulnerable: ran+supports -> reproduced; ran+weakens|inconclusive -> not_reproduced; not_applicable (no lead to reproduce) -> not_applicable",
  "any engine on fixed: ran+(false-alarm|flagged|fired|supports) -> false_positive; ran+any other outcome -> rejected_fixed",
  "any engine, any version: abstained|failed|not_run -> not_analysed with the cell's code; no fixed cell -> no_fixed_version",
  "entry status: detected if any engine detected or reproduced; flagged_only if only unclassified flags; missed if at least one engine analysed it and none flagged; not_analysed otherwise",
  "location (N-11, Structural and Slither, vulnerable version, entries with a line label): a finding matches when its class counts for the entry's class (apps/api/src/library/classes.ts ENGINE_CLASSES); hit_file = any matching finding; hit_line = a matching finding on a line within 5 of a labelled line, or in a labelled function (line-or-function); hit_line_strict = a matching finding on a line within 5 of a labelled line, no function fallback; hit_function = a matching finding in a labelled function",
  "class_match: strict when a matching finding's class is the entry's own class (STRICT_CLASS), broadened when only another class that counts for it matched (for example tx-origin for access-control), null when nothing matched",
  "unmapped_signal: Slither detectors that fired on the vulnerable version and are mapped to no class (never counted as a detection)",
] as const;

/** The engine class that names the same thing as the library class (else a match is broadened). */
export const STRICT_CLASS: Readonly<Record<string, string>> = { reentrancy: "reentrancy", "access-control": "access-control", "unchecked-call": "unchecked-call", "bad-randomness": "weak-randomness", initializer: "initializer" };
export const LINE_WINDOW = 5;

export interface FindingLike { class: string | null; check?: string; function: string | null; lines: number[] }
export interface CellLike { entry: string; version: string; engine: string; state: string; code: string | null; outcome: string | null; detail?: string | null; findings?: FindingLike[] }
export interface LabelLike { lines: number[]; functions: string[] }
export interface Location { hit_file: boolean; hit_line: boolean; hit_line_strict: boolean; hit_function: boolean; class_match: "strict" | "broadened" | null }
export interface EntryLike { id: string; source: string; class: string; partition?: string }
export interface EngineResult<R> { result: R; reason: string | null; detail: string | null }
export interface Row {
  entry: string; source: string; class: string;
  vulnerable: Record<Engine, EngineResult<VulnResult>>;
  fixed: Record<Engine, EngineResult<FixedResult>>;
  status: "detected" | "flagged_only" | "missed" | "not_analysed";
  detected_by: Engine[]; reproduced_by: Engine[]; flagged_by: Engine[]; false_positive_by: Engine[];
  has_fixed: boolean;
  /** N-11: null when the entry has no line label or the engine's cell carries no findings */
  location: { structural: Location | null; slither: Location | null; union: Location | null } | null;
  unmapped_signal: string[];
}

const flagOn = (engine: string, outcome: string | null): boolean => outcome === "false-alarm" || outcome === "detected" || outcome === "flagged" || outcome === "fired" || outcome === "supports";

export function vulnResult(c: CellLike | undefined): EngineResult<VulnResult> {
  if (!c) return { result: "not_analysed", reason: "no cell", detail: null };
  const detail = c.detail ?? null;
  if (c.state === "not_applicable") return { result: "not_applicable", reason: c.code ?? "engine does not apply", detail };
  if (c.state !== "ran") return { result: "not_analysed", reason: `${c.state}${c.code ? `:${c.code}` : ""}`, detail };
  switch (c.engine) {
    case "structural": case "slither":
      if (c.outcome === "detected") return { result: "detected", reason: null, detail };
      if (c.outcome === "missed") return { result: "missed", reason: null, detail };
      break;
    case "weirdness": return { result: c.outcome === "flagged" ? "flagged_unclassified" : "missed", reason: null, detail };
    case "apex": return { result: c.outcome === "fired" ? "flagged_unclassified" : "missed", reason: null, detail };
    case "foundry":
      if (c.outcome === "supports") return { result: "reproduced", reason: null, detail };
      return { result: "not_reproduced", reason: c.outcome, detail };
  }
  throw new Error(`unexpected ${c.engine} outcome on a vulnerable version: ${c.outcome}`);
}

export function fixedResult(c: CellLike | undefined): EngineResult<FixedResult> {
  if (!c) return { result: "no_fixed_version", reason: null, detail: null };
  const detail = c.detail ?? null;
  if (c.state === "not_applicable") return { result: "not_applicable", reason: c.code ?? "engine does not apply", detail };
  if (c.state !== "ran") return { result: "not_analysed", reason: `${c.state}${c.code ? `:${c.code}` : ""}`, detail };
  return flagOn(c.engine, c.outcome) ? { result: "false_positive", reason: c.outcome, detail } : { result: "rejected_fixed", reason: null, detail };
}

/** N-11 location score of one engine's findings on a vulnerable version (MATRIX_RULES, location and class_match). */
export function locationOf(engine: "structural" | "slither", libraryClass: string, findings: readonly FindingLike[], label: LabelLike): Location {
  const counts = ENGINE_CLASSES[engine][libraryClass as keyof (typeof ENGINE_CLASSES)["structural"]] ?? [];
  const matching = findings.filter((f) => f.class !== null && counts.includes(f.class));
  const inFn = (f: FindingLike) => f.function !== null && label.functions.includes(f.function);
  const near = (f: FindingLike) => f.lines.some((l) => label.lines.some((x) => Math.abs(l - x) <= LINE_WINDOW));
  const strict = matching.some((f) => f.class === STRICT_CLASS[libraryClass]);
  return { hit_file: matching.length > 0, hit_line: matching.some((f) => near(f) || inFn(f)), hit_line_strict: matching.some(near), hit_function: matching.some(inFn), class_match: matching.length ? (strict ? "strict" : "broadened") : null };
}
const unionOf = (a: Location | null, b: Location | null): Location | null => {
  if (!a && !b) return null; const x = a ?? b!, y = b ?? a!;
  return { hit_file: x.hit_file || y.hit_file, hit_line: x.hit_line || y.hit_line, hit_line_strict: x.hit_line_strict || y.hit_line_strict, hit_function: x.hit_function || y.hit_function,
    class_match: x.class_match === "strict" || y.class_match === "strict" ? "strict" : x.class_match ?? y.class_match };
};

export function buildRows(cells: readonly CellLike[], entries: readonly EntryLike[], labels: Readonly<Record<string, LabelLike>> = {}): Row[] {
  const by = new Map<string, CellLike>();
  for (const c of cells) { const k = `${c.entry}|${c.version}|${c.engine}`; if (by.has(k)) throw new Error(`duplicate cell ${k}`); by.set(k, c); }
  const withCode = new Set(cells.filter((c) => c.version === "vulnerable").map((c) => c.entry));
  const rows: Row[] = [];
  for (const e of [...entries].filter((x) => withCode.has(x.id)).sort((a, b) => a.id.localeCompare(b.id))) {
    const vulnerable = Object.fromEntries(ENGINES.map((g) => [g, vulnResult(by.get(`${e.id}|vulnerable|${g}`))])) as Row["vulnerable"];
    const hasFixed = ENGINES.some((g) => by.has(`${e.id}|fixed|${g}`));
    const fixed = Object.fromEntries(ENGINES.map((g) => [g, fixedResult(by.get(`${e.id}|fixed|${g}`))])) as Row["fixed"];
    const pick = (r: VulnResult) => ENGINES.filter((g) => vulnerable[g].result === r);
    const detected_by = pick("detected"), reproduced_by = pick("reproduced"), flagged_by = pick("flagged_unclassified");
    const analysed = ENGINES.some((g) => !["not_analysed", "not_applicable"].includes(vulnerable[g].result));
    const status: Row["status"] = detected_by.length || reproduced_by.length ? "detected" : flagged_by.length ? "flagged_only" : analysed ? "missed" : "not_analysed";
    const label = labels[e.id];
    const loc = (g: "structural" | "slither"): Location | null => { const c = by.get(`${e.id}|vulnerable|${g}`); return label && c?.state === "ran" && c.findings ? locationOf(g, e.class, c.findings, label) : null; };
    const ls = loc("structural"), lsl = loc("slither");
    const sl = by.get(`${e.id}|vulnerable|slither`);
    const unmapped_signal = sl?.state === "ran" && sl.findings ? [...new Set(sl.findings.filter((f) => f.class === null).map((f) => f.check ?? "?"))].sort() : [];
    rows.push({ entry: e.id, source: e.source, class: e.class, vulnerable, fixed, status, detected_by, reproduced_by, flagged_by,
      false_positive_by: ENGINES.filter((g) => fixed[g].result === "false_positive"), has_fixed: hasFixed,
      location: label ? { structural: ls, slither: lsl, union: unionOf(ls, lsl) } : null, unmapped_signal });
  }
  return rows;
}

export interface Matrix {
  schema: string; rules: readonly string[]; note: string | null;
  inputs: { cells_sha256: string; entries_sha256: string };
  library: { entries: number; with_code: number; without_code: Record<string, number> };
  totals: {
    by_status: Record<string, number>;
    per_engine: Record<Engine, Record<string, number>>;
    fixed_versions: number; fixed_rejected_by_all_analysing: number; fixed_false_positive: number;
    by_class: Record<string, { entries: number; detected: number; flagged_only: number; missed: number; not_analysed: number }>;
    /** N-11, over rows with a line label: how many each of Structural, Slither and their union hit at file, line and function level */
    location: { labelled: number; by: Record<"structural" | "slither" | "union", { scored: number; file: number; line: number; line_strict: number; function: number; strict: number; broadened: number }> };
    unmapped_signal: Record<string, number>;
  };
  rows: Row[];
}

export function buildMatrix(cells: readonly CellLike[], entries: readonly EntryLike[], hashes: Matrix["inputs"], note: string | null = null, labels: Readonly<Record<string, LabelLike>> = {}): Matrix {
  const rows = buildRows(cells, entries, labels);
  const count = <T extends string>(xs: T[]) => xs.reduce<Record<string, number>>((a, x) => ((a[x] = (a[x] ?? 0) + 1), a), {});
  const per_engine = Object.fromEntries(ENGINES.map((g) => [g, count(rows.flatMap((r) => [`vulnerable:${r.vulnerable[g].result}`, ...(r.has_fixed ? [`fixed:${r.fixed[g].result}`] : [])]))])) as Matrix["totals"]["per_engine"];
  const by_class: Matrix["totals"]["by_class"] = {};
  for (const r of rows) { const b = (by_class[r.class] ??= { entries: 0, detected: 0, flagged_only: 0, missed: 0, not_analysed: 0 }); b.entries++; b[r.status]++; }
  const fixedRows = rows.filter((r) => r.has_fixed);
  const withCode = new Set(rows.map((r) => r.entry));
  return {
    schema: MATRIX_SCHEMA, rules: MATRIX_RULES, note, inputs: hashes,
    library: { entries: entries.length, with_code: rows.length, without_code: count(entries.filter((e) => !withCode.has(e.id)).map((e) => e.source)) },
    totals: {
      by_status: count(rows.map((r) => r.status)), per_engine,
      fixed_versions: fixedRows.length,
      fixed_rejected_by_all_analysing: fixedRows.filter((r) => r.false_positive_by.length === 0 && ENGINES.some((g) => r.fixed[g].result === "rejected_fixed")).length,
      fixed_false_positive: fixedRows.filter((r) => r.false_positive_by.length > 0).length,
      by_class,
      location: (() => {
        const lab = rows.filter((r) => r.location);
        const tally = (k: "structural" | "slither" | "union") => { const xs = lab.map((r) => r.location![k]).filter((x): x is Location => !!x);
          return { scored: xs.length, file: xs.filter((x) => x.hit_file).length, line: xs.filter((x) => x.hit_line).length, line_strict: xs.filter((x) => x.hit_line_strict).length, function: xs.filter((x) => x.hit_function).length, strict: xs.filter((x) => x.class_match === "strict").length, broadened: xs.filter((x) => x.class_match === "broadened").length }; };
        return { labelled: lab.length, by: { structural: tally("structural"), slither: tally("slither"), union: tally("union") } };
      })(),
      unmapped_signal: count(rows.flatMap((r) => r.unmapped_signal)),
    },
    rows,
  };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const [cellsPath, entriesPath, out] = process.argv.slice(2);
  if (!cellsPath || !entriesPath || !out) { console.error("usage: calibration-matrix.ts <cells.json> <entries.json> <out.json> [--note <text>] [--labels <labels.json>]"); process.exit(2); }
  const li = process.argv.indexOf("--labels"); const labels = li > 0 ? (JSON.parse(readFileSync(process.argv[li + 1]!, "utf8")) as { labels: Record<string, LabelLike> }).labels : {};
  const ni = process.argv.indexOf("--note");
  const rawCells = readFileSync(cellsPath), rawEntries = readFileSync(entriesPath);
  const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
  const cj = JSON.parse(rawCells.toString("utf8")), ej = JSON.parse(rawEntries.toString("utf8"));
  const m = buildMatrix(Array.isArray(cj) ? cj : cj.cells, Array.isArray(ej) ? ej : ej.entries, { cells_sha256: sha(rawCells), entries_sha256: sha(rawEntries) }, ni > 0 ? process.argv[ni + 1] ?? null : null, labels);
  writeFileSync(out, `${JSON.stringify(m, null, 1)}\n`);
  console.log(`[calibration] ${m.rows.length} vulnerabilities with code; ${JSON.stringify(m.totals.by_status)}; fixed ${m.totals.fixed_versions} (false positive ${m.totals.fixed_false_positive}); no code ${JSON.stringify(m.library.without_code)}; location ${JSON.stringify(m.totals.location)}`);
}
