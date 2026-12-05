/**
 * B9 step 2 (DRAFT preregistration eval/brief/B9/step2-prereg.md, awaiting Grok review): the uninitialized-storage relabel and class
 * map `b9-uninit-storage/1`, re-scored on STORED cells. No engine runs. capabilities.ts and classes.ts are not changed.
 *
 *   npx tsx scripts/calibration/b9-step2.ts --library <cells.json> --mutation <cells.json> --mutation-entries <entries.json> --store <library store> [--out eval/brief/B9]
 *
 * The main path refuses to run until eval/brief/B9/step2-prereg.json pins the sha256 of step2-prereg.md (written when Grok passes it).
 */
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { INCUMBENT, measure, type Cell, type ClassMap } from "./n30.js";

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

/** metric 3: where the detector fires, by class and version */
export function spread(cells: readonly Cell[], entries: readonly Entry[]) {
  const byId = new Map(entries.map((e) => [e.id, e.class])); const out: Record<string, Record<string, number>> = {};
  for (const c of cells.filter(fires)) { const k = byId.get(c.entry) ?? "unknown"; out[k] ??= {}; out[k][c.version] = (out[k][c.version] ?? 0) + 1; }
  return out;
}

type SetResult = ReturnType<typeof measure>;
/** the preregistered development verdict */
export function verdict(moved: number, inc: Record<string, SetResult>, cand: Record<string, SetResult>, prec: ReturnType<typeof precision>) {
  if (moved === 0) return { verdict: "VOID" as const, noisy: false, reasons: ["no entry relabelled: no label to score against"] };
  const reasons: string[] = [];
  const lib = (m: Record<string, SetResult>) => m.library!.recall.detected;
  if (!(lib(cand) > lib(inc))) reasons.push(`recall not above incumbent (${lib(cand)} vs ${lib(inc)})`);
  if (prec.share === null || prec.share < 0.5) reasons.push(`class precision ${prec.of_class}/${prec.marked} below 50%`);
  const noisy = Object.keys(cand).some((s) => { const a = cand[s]!.fixed.rate; const b = inc[s]!.fixed.rate; return a !== null && b !== null && a - b > 0.1; });
  return { verdict: reasons.length ? ("FAIL" as const) : ("PASS (development)" as const), noisy, reasons };
}

const load = (p: string) => { const raw = readFileSync(p); return { raw, j: JSON.parse(raw.toString("utf8")) as { cells?: Cell[]; entries?: Entry[] } | Cell[] }; };
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");

/** the preregistration gate: step2-prereg.json must pin the current sha256 of step2-prereg.md */
export function preregPinned(root: string): boolean {
  const pj = join(root, "eval/brief/B9/step2-prereg.json"); const md = join(root, "eval/brief/B9/step2-prereg.md");
  if (!existsSync(pj) || !existsSync(md)) return false;
  const pin = (JSON.parse(readFileSync(pj, "utf8")) as { files?: Record<string, string> }).files?.["eval/brief/B9/step2-prereg.md"];
  return pin === sha(readFileSync(md));
}

if (import.meta.url === `file://${process.argv[1]}`) {
  if (!preregPinned(ROOT)) { process.stderr.write("[b9-step2] refused: eval/brief/B9/step2-prereg.json does not pin step2-prereg.md (the preregistration is not passed)\n"); process.exit(2); }
  const arg = (k: string) => { const i = process.argv.indexOf(k); if (i < 0) throw new Error(`missing ${k}`); return process.argv[i + 1]!; };
  const out = resolve(ROOT, process.argv.includes("--out") ? arg("--out") : "eval/brief/B9"); const store = resolve(arg("--store"));
  const lib = load(arg("--library")); const mut = load(arg("--mutation")); const mutE = load(arg("--mutation-entries"));
  const real = load(join(ROOT, "eval/brief/P1-dev-pairs/cells.json")); const realE = load(join(ROOT, "eval/brief/P1-dev-pairs/entries.json"));
  const libE = load(join(ROOT, "library/records/entries.json"));
  const n11 = (JSON.parse(readFileSync(join(ROOT, "eval/brief/N-11/labels.json"), "utf8")) as { labels: Record<string, { lines: number[]; functions: string[] }> }).labels;
  const cellsOf = (x: ReturnType<typeof load>) => (Array.isArray(x.j) ? x.j : x.j.cells!); const entriesOf = (x: ReturnType<typeof load>) => (x.j as { entries: Entry[] }).entries;
  const code = (e: Entry) => {
    const p = e.parts?.vulnerable_code; if (!p?.where) return null;
    const text = readFileSync(join(store, p.where)); if (p.sha256 && sha(text) !== p.sha256) throw new Error(`store sha256 mismatch: ${e.id}`);
    return text.toString("utf8");
  };
  const L = relabel(entriesOf(libE), code); const M = relabel([...entriesOf(libE), ...entriesOf(mutE)], code);
  const mutEntries = M.entries.slice(entriesOf(libE).length);
  const sets = { library: [cellsOf(lib), L.entries], mutation: [cellsOf(mut), mutEntries], real: [cellsOf(real), entriesOf(realE)] } as const;
  const maps = Object.fromEntries([INCUMBENT, CANDIDATE].map((m) => [m.name, Object.fromEntries(Object.entries(sets).map(([k, [c, e]]) => [k, measure(c, e, m, CLASS, k === "library" ? n11 : {})]))])) as Record<string, Record<string, SetResult>>;
  const prec = precision(cellsOf(lib), L.entries);
  const result = {
    schema: "agentsmith-b9-step2/1", prereg: "eval/brief/B9/step2-prereg.md", label: "classification fix, not a new detector", data_kind: "dev", heldout: false,
    inputs: { library_cells: sha(lib.raw), mutation_cells: sha(mut.raw), mutation_entries: sha(mutE.raw), real_cells: sha(real.raw), library_entries: sha(libE.raw) },
    relabelled: M.moved, maps, precision: prec,
    spread: Object.fromEntries(Object.entries(sets).map(([k, [c, e]]) => [k, spread(c, e)])),
    real_fires: cellsOf(real).filter(fires).map((x) => `${x.entry}|${x.version}`),
    verdict: verdict(L.moved.length, maps[INCUMBENT.name]!, maps[CANDIDATE.name]!, prec),
  };
  mkdirSync(out, { recursive: true }); writeFileSync(join(out, "step2-result.json"), `${JSON.stringify(result, null, 2)}\n`);
  process.stdout.write(`[b9-step2] relabelled ${M.moved.length}; precision ${prec.of_class}/${prec.marked}; verdict ${JSON.stringify(result.verdict)}\n`);
}
