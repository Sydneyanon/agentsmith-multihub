/**
 * B9 step 2 (DRAFT preregistration eval/brief/B9/step2-prereg.md, awaiting Grok review): the uninitialized-storage relabel and class
 * map `b9-uninit-storage/1`, re-scored on STORED cells. No engine runs. capabilities.ts and classes.ts are not changed.
 *
 *   npx tsx scripts/calibration/b9-step2.ts --library <cells.json> --mutation <cells.json> --mutation-entries <entries.json> --store <library store> [--out eval/brief/B9]
 *
 * The main path refuses to run until eval/brief/B9/step2-prereg.json (written when Grok passes the draft) pins, by sha256, the
 * preregistration, this script, n30.ts (measure / INCUMBENT), classes.ts (the incumbent's counting) and every input file, and each pin
 * matches the file on disk (`pinProblems`). Store reads without a sha256 are refused (`readStore`).
 *
 * Step 2 is sealed-ungradeable (step2-prereg.md): a run is development only and ships nothing.
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { INCUMBENT, hit, measure, type Cell, type ClassMap } from "./n30.js";

const ROOT = resolve(new URL("../..", import.meta.url).pathname);
export const CLASS = "uninitialized-storage";
export const DETECTOR = "uninitialized-storage";
export const RULE_VERSION = "library-classes/b9-step2-candidate";
/** the label text that names the bug (SWC-109), applied to the dataset's own label text only */
export const TEXT = /uninitiali[sz]ed\s+storage|storage\s+pointer/i;
/** a SmartBugs-curated annotation comment `<report> OTHER - <text>`; group 1 is the text */
const SB_OTHER = /<report>\s*OTHER\s*-\s*([^\n\r]*)/gi;

export type Entry = {
  id: string; class: string; source?: string; title?: string;
  parts?: { vulnerable_code?: { where?: string | null; sha256?: string | null } };
  mutation?: { from_entry?: string };
};
export type Relabel = { id: string; source: string; from: string; to: typeof CLASS; rule: string; text: string };

/** whether vulnerable code carries a SmartBugs `<report> OTHER - …` annotation naming the bug; returns the matching text */
export function smartbugsOtherText(code: string): string | null {
  for (const m of code.matchAll(SB_OTHER)) if (TEXT.test(m[1] ?? "")) return (m[1] ?? "").trim();
  return null;
}

/**
 * The relabel. Pure over entries and source text (`code(entry)` returns the vulnerable code or null); it never sees cells or findings.
 * Only `other` / `unclassified` entries can move. Mutation entries inherit their from_entry's relabel. Others keep their class.
 */
export function relabel(entries: readonly Entry[], code: (e: Entry) => string | null): { entries: Entry[]; moved: Relabel[] } {
  const moved: Relabel[] = []; const to = new Map<string, Relabel>();
  for (const e of entries) {
    if (e.mutation) continue;
    let text: string | null = null; let rule = "";
    if (e.source === "smartbugs-curated" && e.class === "other") { const c = code(e); text = c === null ? null : smartbugsOtherText(c); rule = "SmartBugs annotation <report> OTHER"; }
    else if (e.source === "defihacklabs" && e.class === "unclassified" && e.title && TEXT.test(e.title)) { text = e.title; rule = "DeFiHackLabs title"; }
    if (text !== null) { const r: Relabel = { id: e.id, source: e.source!, from: e.class, to: CLASS, rule: `${RULE_VERSION}: ${rule}`, text }; moved.push(r); to.set(e.id, r); }
  }
  const out = entries.map((e) => {
    const r = to.get(e.id) ?? (e.mutation?.from_entry ? to.get(e.mutation.from_entry) : undefined);
    return r && (e.class === r.from) ? { ...e, class: CLASS } : e;
  });
  for (const e of entries) if (e.mutation?.from_entry && to.has(e.mutation.from_entry) && e.class === to.get(e.mutation.from_entry)!.from) moved.push({ ...to.get(e.mutation.from_entry)!, id: e.id, source: e.source ?? "synthetic-mutation", rule: `${RULE_VERSION}: inherited from ${e.mutation.from_entry}` });
  return { entries: out, moved };
}

/** b9-uninit-storage/1: only check `uninitialized-storage` becomes engine class `uninitialized-storage`, which counts for that library class only. */
export const CANDIDATE: ClassMap = { name: "b9-uninit-storage/1",
  detector: (f) => (f.check === DETECTOR ? CLASS : f.class),
  counts: (c) => (c === CLASS ? [CLASS] : INCUMBENT.counts(c)) };

const ran = (c: Cell) => c.engine === "slither" && c.state === "ran";
const fires = (c: Cell) => ran(c) && (c.findings ?? []).some((f) => f.check === DETECTOR);

/** metric 4: among vulnerable files where the detector fires, the share whose (candidate) class is `uninitialized-storage` */
export function precision(cells: readonly Cell[], entries: readonly Entry[]) {
  const byId = new Map(entries.map((e) => [e.id, e.class]));
  const marked = cells.filter((c) => c.version === "vulnerable" && fires(c) && byId.has(c.entry));
  const by_class: Record<string, number> = {};
  for (const c of marked) { const k = byId.get(c.entry)!; by_class[k] = (by_class[k] ?? 0) + 1; }
  const of_class = by_class[CLASS] ?? 0;
  return { marked: marked.length, of_class, share: marked.length ? of_class / marked.length : null, by_class };
}

/** the prevalence null: the base rate of (candidate) class `uninitialized-storage` among all vulnerable files where Slither ran */
export function prevalence(cells: readonly Cell[], entries: readonly Entry[]) {
  const byId = new Map(entries.map((e) => [e.id, e.class]));
  const vul = cells.filter((c) => c.version === "vulnerable" && ran(c) && byId.has(c.entry));
  const of_class = vul.filter((c) => byId.get(c.entry) === CLASS).length;
  return { ran: vul.length, of_class, share: vul.length ? of_class / vul.length : null };
}

export type Miss = { id: string; class: string; function: string };
export type MissOutcome = "not-ran" | "none" | "file" | "function";
/**
 * metric 5: for each of the real-pair misses (eval/brief/P2-misses/misses.json), Slither's outcome on the vulnerable version under each
 * map: `function` (a counting finding in the labelled function), `file` (a counting finding elsewhere in the file), `none`, or `not-ran`.
 * `changed` counts the misses whose outcome differs between the incumbent and the candidate. Only Slither's map changes, so only
 * Slither's outcome is compared.
 */
export function missesMoved(cells: readonly Cell[], misses: readonly Miss[]) {
  const outcome = (c: Cell | undefined, m: Miss, map: ClassMap): MissOutcome => {
    if (!c) return "not-ran";
    const h = hit(c, m.class, map, { lines: [], functions: m.function.split(/\s*,\s*/).filter(Boolean) });
    return h.at ? "function" : h.file ? "file" : "none";
  };
  const entries = misses.map((m) => {
    const c = cells.find((x) => x.entry === m.id && x.version === "vulnerable" && ran(x));
    return { id: m.id, class: m.class, incumbent: outcome(c, m, INCUMBENT), candidate: outcome(c, m, CANDIDATE) };
  });
  const moved = entries.filter((e) => e.incumbent !== e.candidate);
  return { n: misses.length, slither_ran: entries.filter((e) => e.incumbent !== "not-ran").length, changed: moved.length, moved, entries };
}

/** metric 3: where the detector fires, by class and version */
export function spread(cells: readonly Cell[], entries: readonly Entry[]) {
  const byId = new Map(entries.map((e) => [e.id, e.class])); const out: Record<string, Record<string, number>> = {};
  for (const c of cells.filter(fires)) { const k = byId.get(c.entry) ?? "unknown"; out[k] ??= {}; out[k][c.version] = (out[k][c.version] ?? 0) + 1; }
  return out;
}

type SetResult = ReturnType<typeof measure>;
/** the preregistered development verdict */
export function verdict(moved: number, inc: Record<string, SetResult>, cand: Record<string, SetResult>, prec: ReturnType<typeof precision>, prev: ReturnType<typeof prevalence>) {
  if (moved === 0) return { verdict: "VOID" as const, noisy: false, reasons: ["no entry relabelled: no label to score against"] };
  const reasons: string[] = [];
  const lib = (m: Record<string, SetResult>) => m.library!.recall.detected;
  if (!(lib(cand) > lib(inc))) reasons.push(`recall not above incumbent (${lib(cand)} vs ${lib(inc)})`);
  if (prec.share === null || prec.share < 0.5) reasons.push(`class precision ${prec.of_class}/${prec.marked} below 50%`);
  if (prec.share !== null && !(prev.share !== null && prec.share > prev.share)) reasons.push(`class precision ${prec.of_class}/${prec.marked} not above the prevalence null ${prev.of_class}/${prev.ran}`);
  const noisy = Object.keys(cand).some((s) => { const a = cand[s]!.fixed.rate; const b = inc[s]!.fixed.rate; return a !== null && b !== null && a - b > 0.1; });
  // (c) is a flag, not a criterion: a noisy result does not fail, but it is not adopted without the lead's (Grok's) call
  return { verdict: reasons.length ? ("FAIL" as const) : ("PASS (development)" as const), noisy, adoptable_without_call: !reasons.length && !noisy, reasons };
}

const load = (p: string) => { const raw = readFileSync(p); return { raw, j: JSON.parse(raw.toString("utf8")) as { cells?: Cell[]; entries?: Entry[] } | Cell[] }; };
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

const HEX64 = /^[0-9a-f]{64}$/;
/** the files step2-prereg.json must pin under `files` (repository paths): the prose, this script and the code it scores with */
export const PINNED_FILES = ["eval/brief/B9/step2-prereg.md", "scripts/calibration/b9-step2.ts", "scripts/calibration/n30.ts", "apps/api/src/library/classes.ts"] as const;
/** the inputs step2-prereg.json must pin under `inputs` (sha256 of each file the run reads) */
export const PINNED_INPUTS = ["library_cells", "mutation_cells", "mutation_entries", "real_cells", "real_entries", "library_entries", "n11_labels", "real_misses"] as const;
export type InputName = (typeof PINNED_INPUTS)[number];

/**
 * The preregistration gate. eval/brief/B9/step2-prereg.json must hold `files` (each of PINNED_FILES) and `inputs` (each of
 * PINNED_INPUTS), every pin a 64-hex sha256 of an existing file that matches it. `inputs` maps each input name to the path the run
 * will read. Returns the problems; the run goes ahead only when there are none.
 */
export function pinProblems(root: string, inputs: Readonly<Record<InputName, string>>): string[] {
  const pj = join(root, "eval/brief/B9/step2-prereg.json");
  if (!existsSync(pj)) return ["eval/brief/B9/step2-prereg.json does not exist (the preregistration is not passed)"];
  let pins: { files?: Record<string, unknown>; inputs?: Record<string, unknown> };
  try { pins = JSON.parse(readFileSync(pj, "utf8")) as typeof pins; } catch { return ["eval/brief/B9/step2-prereg.json is not JSON"]; }
  const problems: string[] = [];
  const check = (what: string, pin: unknown, path: string) => {
    if (typeof pin !== "string" || !HEX64.test(pin)) problems.push(`${what}: pin is not a 64-hex sha256`);
    else if (!existsSync(path)) problems.push(`${what}: ${path} does not exist`);
    else if (sha(readFileSync(path)) !== pin) problems.push(`${what}: sha256 of ${path} does not match its pin`);
  };
  for (const f of PINNED_FILES) check(`files[${f}]`, pins.files?.[f], join(root, f));
  for (const k of PINNED_INPUTS) check(`inputs.${k}`, pins.inputs?.[k], inputs[k]);
  return problems;
}

/** a library-store read: the entry's vulnerable code, refused when the entry has no sha256 or the file does not match it */
export function readStore(store: string, e: Entry): string | null {
  const p = e.parts?.vulnerable_code; if (!p?.where) return null;
  if (typeof p.sha256 !== "string" || !HEX64.test(p.sha256)) throw new Error(`store read refused: ${e.id} has no sha256 for its vulnerable code`);
  const text = readFileSync(join(store, p.where)); if (sha(text) !== p.sha256) throw new Error(`store sha256 mismatch: ${e.id}`);
  return text.toString("utf8");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const arg = (k: string) => { const i = process.argv.indexOf(k); if (i < 0) throw new Error(`missing ${k}`); return process.argv[i + 1]!; };
  const paths: Record<InputName, string> = {
    library_cells: resolve(arg("--library")), mutation_cells: resolve(arg("--mutation")), mutation_entries: resolve(arg("--mutation-entries")),
    real_cells: join(ROOT, "eval/brief/P1-dev-pairs/cells.json"), real_entries: join(ROOT, "eval/brief/P1-dev-pairs/entries.json"),
    library_entries: join(ROOT, "library/records/entries.json"), n11_labels: join(ROOT, "eval/brief/N-11/labels.json"),
    real_misses: join(ROOT, "eval/brief/P2-misses/misses.json"),
  };
  const problems = pinProblems(ROOT, paths);
  if (problems.length) { process.stderr.write(`[b9-step2] refused: the preregistration pins do not hold:\n${problems.map((p) => `  ${p}\n`).join("")}`); process.exit(2); }
  const out = resolve(ROOT, process.argv.includes("--out") ? arg("--out") : "eval/brief/B9"); const store = resolve(arg("--store"));
  const lib = load(paths.library_cells); const mut = load(paths.mutation_cells); const mutE = load(paths.mutation_entries);
  const real = load(paths.real_cells); const realE = load(paths.real_entries); const libE = load(paths.library_entries);
  const n11 = (JSON.parse(readFileSync(paths.n11_labels, "utf8")) as { labels: Record<string, { lines: number[]; functions: string[] }> }).labels;
  const misses = (JSON.parse(readFileSync(paths.real_misses, "utf8")) as { misses: Miss[] }).misses;
  const cellsOf = (x: ReturnType<typeof load>) => (Array.isArray(x.j) ? x.j : x.j.cells!); const entriesOf = (x: ReturnType<typeof load>) => (x.j as { entries: Entry[] }).entries;
  const code = (e: Entry) => readStore(store, e);
  const L = relabel(entriesOf(libE), code); const M = relabel([...entriesOf(libE), ...entriesOf(mutE)], code);
  const mutEntries = M.entries.slice(entriesOf(libE).length);
  const sets = { library: [cellsOf(lib), L.entries], mutation: [cellsOf(mut), mutEntries], real: [cellsOf(real), entriesOf(realE)] } as const;
  const maps = Object.fromEntries([INCUMBENT, CANDIDATE].map((m) => [m.name, Object.fromEntries(Object.entries(sets).map(([k, [c, e]]) => [k, measure(c, e, m, CLASS, k === "library" ? n11 : {})]))])) as Record<string, Record<string, SetResult>>;
  const prec = precision(cellsOf(lib), L.entries); const prev = prevalence(cellsOf(lib), L.entries);
  const result = {
    schema: "agentsmith-b9-step2/2", prereg: "eval/brief/B9/step2-prereg.md", label: "classification fix, not a new detector", data_kind: "dev", heldout: false,
    status: "development only, sealed-ungradeable, not shipped",
    inputs: Object.fromEntries(Object.entries(paths).map(([k, p]) => [k, sha(readFileSync(p))])),
    relabelled: M.moved, maps, precision: prec, prevalence_null: prev,
    spread: Object.fromEntries(Object.entries(sets).map(([k, [c, e]]) => [k, spread(c, e)])),
    real_fires: cellsOf(real).filter(fires).map((x) => `${x.entry}|${x.version}`),
    real_misses: missesMoved(cellsOf(real), misses),
    verdict: verdict(L.moved.length, maps[INCUMBENT.name]!, maps[CANDIDATE.name]!, prec, prev),
  };
  mkdirSync(out, { recursive: true }); writeFileSync(join(out, "step2-result.json"), `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`[b9-step2] relabelled ${M.moved.length}; precision ${prec.of_class}/${prec.marked} (prevalence null ${prev.of_class}/${prev.ran}); real misses moved ${result.real_misses.changed}/${result.real_misses.n}; verdict ${JSON.stringify(result.verdict)}\n`);
}
