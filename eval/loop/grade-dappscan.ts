/**
 * Function-level grader on real audited contracts (DAppSCAN, reserved in eval/exposure.json). Used by LX-0005 (structural-time/c1, SWC-116)
 * and LX-0006 (unchecked-call/token-return/c1, SWC-104). SWC-128 (liveness/unbounded-loop/c1) was measured on the development half only. Read-only: it reads the DAppSCAN checkout and the authored control files and writes JSON
 * to stdout. It never writes into the checkout.
 *
 *   npx tsx eval/loop/grade-dappscan.ts <dappscan root> <dev|unseen> <SWC-116|SWC-128|SWC-104> <controls dir>
 *
 * Material: every DAppSCAN label file (DAppSCAN-source/SWCsource/<dapp>/…/X.json) whose DApp folder is in the requested half. The split is the
 * reserved rule: sha256(raw UTF-8 folder name)[0] in 0-7 is development, 8-f is unseen. Each label file names a source file (`filePath`);
 * that file is evaluable when it exists and parses to at least one contract. Byte-identical source files are kept once (first label path
 * in sorted order). The labels of every file are read, so a file that the auditors labelled with any SWC counts as audited.
 *
 * Unit: a function with a body, in an evaluable file. A unit is POSITIVE when a label of the requested SWC has a line inside the function's
 * lines. A system FLAGS a unit when it reports a line inside it. Systems:
 *   - candidate: the frozen candidate for the SWC;
 *   - text-null: a text search over the function's own lines (SWC-116: block.timestamp or now; SWC-128: a `for`/`while` keyword);
 *   - active: the active structural analyzer as it is today (it has no rule for SWC-116 or SWC-128, so it flags nothing there);
 *   - for SWC-104 the system under test is the active unchecked-call rule plus the candidate (see SYSTEMS).
 * Replication: the half is cut in two by sha256(folder name)[1]: 0-7 part A, 8-f part B.
 * Random null: 20,000 seeded draws of as many units as the candidate flagged, taken from the text-null's flags; p = share of draws with at
 * least the candidate's true positives.
 * Controls: authored .sol files; their functions named `harmless_*` must not be flagged, `vulnerable_*` should be.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { parseSolidity } from "../../apps/api/src/analysis/solidity/parser.js";
import { structuralTimeC1 } from "../../apps/api/src/engine/candidates/structural-time-c1.js";
import { unboundedLoopC1 } from "../../apps/api/src/engine/candidates/unbounded-loop-c1.js";
import { uncheckedTokenReturnC1 } from "../../apps/api/src/engine/candidates/unchecked-token-return-c1.js";
import { analyzeSources } from "../../apps/api/src/analysis/solidity/specialists.js";

/** the active structural analyzer's findings of one class, as lines (it is run, never changed) */
const activeLines = (cls: string) => (src: { path: string; text: string }): number[] => {
  try { return analyzeSources([src]).findings.filter((f) => f.class === cls && f.file === src.path).map((f) => f.line); } catch { return []; }
};

const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
export const dappHalf = (dapp: string): "dev" | "unseen" => (parseInt(sha(Buffer.from(dapp, "utf8"))[0]!, 16) <= 7 ? "dev" : "unseen");
export const dappPart = (dapp: string): "A" | "B" => (parseInt(sha(Buffer.from(dapp, "utf8"))[1]!, 16) <= 7 ? "A" : "B");

/** "L481", "L58-L60", "L58 - L60", "430", "L223, L225", "L139-199" -> every line number covered */
export function labelLines(s: string): number[] {
  const out: number[] = [];
  for (const part of String(s).split(/[,;]/)) {
    const m = part.replace(/\s+/g, "").match(/^L?(\d+)(?:-L?(\d+))?$/i);
    if (!m) continue;
    const a = Number(m[1]); const b = m[2] ? Number(m[2]) : a;
    for (let i = Math.min(a, b); i <= Math.max(a, b) && i - Math.min(a, b) < 2000; i++) out.push(i);
  }
  return out;
}

type Src = { path: string; text: string };
const none = (): number[] => [];
/**
 * `run` is the system under test: for a class the active analyzer does not model it is the candidate alone; for a class it does model
 * (SWC-104, `unchecked-call`) it is the active findings PLUS the candidate's, i.e. what the analyzer would report if the candidate were
 * promoted. `active` is the active analyzer as it is today. `rule` is the candidate alone (reported, not graded).
 */
export const SYSTEMS: Record<string, { candidate: string; text: RegExp; run: (s: Src) => number[]; active: (s: Src) => number[]; rule: (s: Src) => number[] }> = {
  "SWC-116": { candidate: "structural-time/c1", text: /block\s*\.\s*timestamp|\bnow\b/, active: none,
    rule: (src) => structuralTimeC1([src]).findings.map((f) => f.line), run: (src) => structuralTimeC1([src]).findings.map((f) => f.line) },
  "SWC-128": { candidate: "liveness/unbounded-loop/c1", text: /\b(for|while)\s*\(|\bdo\s*\{/, active: none,
    rule: (src) => unboundedLoopC1([src]).findings.map((f) => f.line), run: (src) => unboundedLoopC1([src]).findings.map((f) => f.line) },
  "SWC-104": { candidate: "unchecked-call/token-return/c1 (with the active unchecked-call rule)", text: /\.\s*(transfer|transferFrom|approve|send|call|delegatecall)\b/,
    active: activeLines("unchecked-call"), rule: (src) => uncheckedTokenReturnC1([src]).findings.map((f) => f.line),
    run: (src) => [...activeLines("unchecked-call")(src), ...uncheckedTokenReturnC1([src]).findings.map((f) => f.line)] },
};
export type Swc = "SWC-116" | "SWC-128" | "SWC-104";

export interface Unit { dapp: string; part: "A" | "B"; file: string; fn: string; start: number; end: number; positive: boolean; cand: boolean; text: boolean; active: boolean; rule: boolean }

/** strips // and /* comments so the text null sees code (string contents are left; it is a text search) */
const stripComments = (t: string) => t.replace(/\/\*[\s\S]*?\*\//g, (m) => m.replace(/[^\n]/g, " ")).replace(/\/\/[^\n]*/g, "");

export function unitsOf(path: string, text: string, swc: Swc, labels: number[], dapp: string): Unit[] | null {
  let parsed; try { parsed = parseSolidity(path, text); } catch { return null; }
  if (!parsed.contracts.length) return null;
  const sys = SYSTEMS[swc]!; const flagged = sys.run({ path, text }); const act = sys.active({ path, text }); const rul = sys.rule({ path, text }); const lines = stripComments(text).split("\n");
  const out: Unit[] = [];
  for (const c of parsed.contracts) for (const fn of [...c.functions]) {
    if (!fn.body) continue;
    const inside = (l: number) => l >= fn.startLine && l <= fn.endLine;
    const body = lines.slice(fn.startLine - 1, fn.endLine).join("\n");
    out.push({ dapp, part: dappPart(dapp), file: path, fn: `${c.name}.${fn.name || fn.kind}@${fn.startLine}`, start: fn.startLine, end: fn.endLine,
      positive: labels.some(inside), cand: flagged.some(inside), text: sys.text.test(body), active: act.some(inside), rule: rul.some(inside) });
  }
  return out;
}

function walk(d: string): string[] {
  return readdirSync(d).sort().flatMap((e) => { const p = join(d, e); return statSync(p).isDirectory() ? walk(p) : e.endsWith(".json") ? [p] : []; });
}

export interface Material { units: Unit[]; files: Array<{ label: string; source: string; sha256: string; evaluable: boolean; reason?: string }> }

export function loadMaterial(root: string, half: "dev" | "unseen", swc: Swc): Material {
  const labelRoot = join(root, "DAppSCAN-source", "SWCsource");
  const dapps = readdirSync(labelRoot).filter((d) => dappHalf(d) === half).sort();
  const files: Material["files"] = []; const units: Unit[] = []; const seen = new Set<string>();
  for (const dapp of dapps) for (const lf of walk(join(labelRoot, dapp))) {
    const lab = JSON.parse(readFileSync(lf, "utf8")) as { filePath: string; SWCs?: Array<{ category: string; lineNumber: string }> };
    const src = join(root, lab.filePath); const label = relative(root, lf);
    if (!existsSync(src)) { files.push({ label, source: lab.filePath, sha256: "", evaluable: false, reason: "source missing" }); continue; }
    const buf = readFileSync(src); const h = sha(buf);
    if (seen.has(h)) { files.push({ label, source: lab.filePath, sha256: h, evaluable: false, reason: "byte-identical to an earlier file" }); continue; }
    seen.add(h);
    const lines = (lab.SWCs ?? []).filter((s) => s.category.startsWith(`${swc}`)).flatMap((s) => labelLines(s.lineNumber));
    const u = unitsOf(lab.filePath, buf.toString("utf8"), swc, lines, dapp);
    if (!u) { files.push({ label, source: lab.filePath, sha256: h, evaluable: false, reason: "does not parse to a contract" }); continue; }
    files.push({ label, source: lab.filePath, sha256: h, evaluable: true }); units.push(...u);
  }
  return { units, files };
}

export interface Score { flags: number; tp: number; fp: number; fn: number; precision: number | null; recall: number | null }
export function score(units: readonly Unit[], pick: (u: Unit) => boolean): Score {
  const flags = units.filter(pick); const tp = flags.filter((u) => u.positive).length; const pos = units.filter((u) => u.positive).length;
  return { flags: flags.length, tp, fp: flags.length - tp, fn: pos - tp, precision: flags.length ? tp / flags.length : null, recall: pos ? tp / pos : null };
}

/** deterministic PRNG (mulberry32) so the random null and the bootstrap reproduce exactly */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}

export function randomNull(units: readonly Unit[], k: number, tp: number, draws = 20000, seed = 1): { mean_tp: number; p: number } {
  const pool = units.filter((u) => u.text).map((u) => u.positive); const r = rng(seed); let ge = 0; let sum = 0;
  if (k > pool.length) return { mean_tp: NaN, p: NaN };
  for (let d = 0; d < draws; d++) {
    const a = pool.slice(); let hits = 0;
    for (let i = 0; i < k; i++) { const j = i + Math.floor(r() * (a.length - i)); [a[i], a[j]] = [a[j]!, a[i]!]; if (a[i]) hits++; }
    sum += hits; if (hits >= tp) ge++;
  }
  return { mean_tp: sum / draws, p: ge / draws };
}

/** cluster bootstrap over DApps of (candidate precision - text-null precision); 95% interval */
export function bootstrapPrecisionDiff(units: readonly Unit[], draws = 5000, seed = 2): { lo: number | null; hi: number | null } {
  const by = new Map<string, Unit[]>(); for (const u of units) by.set(u.dapp, [...(by.get(u.dapp) ?? []), u]);
  const groups = [...by.values()]; const r = rng(seed); const diffs: number[] = [];
  for (let d = 0; d < draws; d++) {
    let ct = 0, cf = 0, tt = 0, tf = 0;
    for (let g = 0; g < groups.length; g++) for (const u of groups[Math.floor(r() * groups.length)]!) {
      if (u.cand) { cf++; if (u.positive) ct++; } if (u.text) { tf++; if (u.positive) tt++; }
    }
    if (cf && tf) diffs.push(ct / cf - tt / tf);
  }
  if (diffs.length < draws * 0.9) return { lo: null, hi: null };
  diffs.sort((a, b) => a - b);
  return { lo: diffs[Math.floor(diffs.length * 0.025)]!, hi: diffs[Math.floor(diffs.length * 0.975)]! };
}

export function controls(dir: string, swc: Swc): { files: Array<{ file: string; sha256: string }>; harmless: { n: number; cand: number; text: number; active: number; flagged: string[] }; vulnerable: { n: number; cand: number; text: number; active: number; missed: string[] } } {
  const files: Array<{ file: string; sha256: string }> = []; const units: Unit[] = [];
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sol")).sort()) {
    const buf = readFileSync(join(dir, f)); files.push({ file: f, sha256: sha(buf) });
    units.push(...(unitsOf(f, buf.toString("utf8"), swc, [], "controls") ?? []));
  }
  const name = (u: Unit) => u.fn.split(".")[1]!.split("@")[0]!;
  const h = units.filter((u) => name(u).startsWith("harmless_")); const v = units.filter((u) => name(u).startsWith("vulnerable_"));
  return { files, harmless: { n: h.length, cand: h.filter((u) => u.cand).length, text: h.filter((u) => u.text).length, active: h.filter((u) => u.active).length, flagged: h.filter((u) => u.cand).map((u) => `${u.file}:${u.fn}`) },
    vulnerable: { n: v.length, cand: v.filter((u) => u.cand).length, text: v.filter((u) => u.text).length, active: v.filter((u) => u.active).length, missed: v.filter((u) => !u.cand).map((u) => `${u.file}:${u.fn}`) } };
}

export function report(units: readonly Unit[]) {
  const cand = score(units, (u) => u.cand); const text = score(units, (u) => u.text); const active = score(units, (u) => u.active);
  return { units: units.length, positives: units.filter((u) => u.positive).length, dapps: new Set(units.map((u) => u.dapp)).size,
    dapps_with_positives: new Set(units.filter((u) => u.positive).map((u) => u.dapp)).size,
    candidate: cand, text_null: text, active, rule_alone: score(units, (u) => u.rule), random_null: randomNull(units, cand.flags, cand.tp), precision_diff_ci95: bootstrapPrecisionDiff(units) };
}

type Report = ReturnType<typeof report>; type Ctl = ReturnType<typeof controls>;
const ge = (x: number | null, y: number) => x !== null && x >= y;
const gt = (x: number | null, y: number | null) => x !== null && (y === null || x > y);
/**
 * The registered pass rules (prereg §6 of LX-0005 and LX-0006). Every check is reported; the verdict is insufficient when the material is
 * too small, pass when every check holds, fail otherwise. Never changed after registration.
 */
export function verdict(swc: Swc, all: Report, A: Report, B: Report, ctl: Ctl): { experiment: string; verdict: "pass" | "fail" | "insufficient"; checks: Record<string, boolean> } {
  if (swc === "SWC-116") {
    const checks = {
      "C1 recall >= 0.5": ge(all.candidate.recall, 0.5),
      "C2 precision above the text null, bootstrap lower bound > 0": gt(all.candidate.precision, all.text_null.precision) && (all.precision_diff_ci95.lo ?? -1) > 0,
      "C3 random null p < 0.05": all.random_null.p < 0.05,
      "C4 harmless controls flagged <= 2": ctl.harmless.cand <= 2,
      "C5 recall above the active analyzer": gt(all.candidate.recall, all.active.recall ?? 0),
    };
    return { experiment: "LX-0005", verdict: all.positives < 15 ? "insufficient" : Object.values(checks).every(Boolean) ? "pass" : "fail", checks };
  }
  if (swc === "SWC-104") {
    const checks = {
      "P1 recall >= 0.5 overall and >= 0.4 in each part": ge(all.candidate.recall, 0.5) && ge(A.candidate.recall, 0.4) && ge(B.candidate.recall, 0.4),
      "P2 recall at least 0.30 above the active rule, and more true positives than it in each part":
        (all.candidate.recall ?? 0) - (all.active.recall ?? 0) >= 0.3 && A.candidate.tp > A.active.tp && B.candidate.tp > B.active.tp,
      "P3 precision above the text null overall (bootstrap lower bound > 0) and in each part":
        gt(all.candidate.precision, all.text_null.precision) && (all.precision_diff_ci95.lo ?? -1) > 0 && gt(A.candidate.precision, A.text_null.precision) && gt(B.candidate.precision, B.text_null.precision),
      "P4 random null p < 0.01 overall and < 0.05 in each part": all.random_null.p < 0.01 && A.random_null.p < 0.05 && B.random_null.p < 0.05,
      "P5 controls: harmless flagged <= 1, vulnerable flagged >= 6": ctl.harmless.cand <= 1 && ctl.vulnerable.cand >= 6,
    };
    return { experiment: "LX-0006", verdict: all.positives < 20 || A.positives < 8 || B.positives < 8 ? "insufficient" : Object.values(checks).every(Boolean) ? "pass" : "fail", checks };
  }
  return { experiment: "none (SWC-128 is development-only)", verdict: "insufficient", checks: {} };
}

if (process.argv[1]?.endsWith("grade-dappscan.ts")) {
  const [root, half, swc, ctl] = process.argv.slice(2) as [string, "dev" | "unseen", Swc, string];
  if (!root || !(half === "dev" || half === "unseen") || !(swc in SYSTEMS) || !ctl) { console.error("usage: grade-dappscan.ts <root> <dev|unseen> <SWC-116|SWC-128|SWC-104> <controls dir>"); process.exit(2); }
  const m = loadMaterial(root, half, swc);
  const ev = m.files.filter((f) => f.evaluable);
  const out = { grader: "eval/loop/grade-dappscan.ts", half, swc, candidate: SYSTEMS[swc]!.candidate,
    material: { label_files: m.files.length, evaluable: ev.length, not_evaluable: m.files.filter((f) => !f.evaluable).reduce<Record<string, number>>((a, f) => ({ ...a, [f.reason!]: (a[f.reason!] ?? 0) + 1 }), {}),
      files: m.files.map((f) => ({ label: f.label, sha256: f.sha256, evaluable: f.evaluable, reason: f.reason })) },
    all: report(m.units), part_A: report(m.units.filter((u) => u.part === "A")), part_B: report(m.units.filter((u) => u.part === "B")),
    controls: controls(ctl, swc), result: null as unknown,
    positive_units: m.units.filter((u) => u.positive).map((u) => ({ dapp: u.dapp, part: u.part, file: u.file, fn: u.fn, cand: u.cand, text: u.text })),
    candidate_false_positives: m.units.filter((u) => u.cand && !u.positive).map((u) => ({ dapp: u.dapp, file: u.file, fn: u.fn })) };
  out.result = { ...verdict(swc, out.all, out.part_A, out.part_B, out.controls), half, graded: half === "unseen" };
  process.stdout.write(JSON.stringify(out, null, 1) + "\n");
}
