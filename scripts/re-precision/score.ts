/**
 * RE-PRECISION scorer (frozen by eval/brief/RE-PRECISION/prereg.md). Reads the universe and ONE raw collection of the incumbent engines,
 * computes the incumbent's and the candidate's reentrancy flags from that same raw output, and applies the frozen pass rule.
 *
 *   npx tsx scripts/re-precision/score.ts <universe.json> <raw.json> <diagnosis-ids.json> <out-dir>
 *
 * Unit: one FILE (by sha256), per engine. A file counts for an engine only if that engine ran on it (paired: incumbent and candidate
 * share the same raw run). Incumbent flag: `outcomeOf(engine, "reentrancy", ...)` on the classes the engine raised (library/classes.ts).
 * Candidate flag: at least one reentrancy finding/detection that re-precision/1 keeps.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { binomCdf } from "../../apps/api/src/engine-evaluation/stats.js";
import { outcomeOf } from "../../apps/api/src/library/classes.js";
import { RePrecision, CANDIDATE_ID } from "../../apps/api/src/analysis/solidity/re-precision-candidate.js";

export const ALPHA = 0.05;
export const MIN_REMOVED = 5;
export const MIN_RELATIVE = 0.25;
export const NULL_DRAWS = 10000;
export const NULL_SEED = 20261206;
export const ENGINES = ["structural", "slither"] as const;
export type EngineId = (typeof ENGINES)[number];

/** exact two-sided McNemar on discordant counts: identical to scripts/loop/engine-standing.ts mcnemarExact (claude/b11-loop e54e2e1) */
export function mcnemarExact(onlyA: number, onlyB: number): number {
  const m = onlyA + onlyB; if (m === 0) return 1;
  return Math.min(1, 2 * binomCdf(Math.min(onlyA, onlyB), m, 0.5));
}
/** Holm step-down adjusted p values, in the input order: identical to engine-standing.ts holm */
export function holm(ps: readonly number[]): number[] {
  const order = ps.map((p, i) => ({ p, i })).sort((x, y) => x.p - y.p || x.i - y.i);
  const out = new Array<number>(ps.length); let run = 0;
  order.forEach(({ p, i }, k) => { run = Math.max(run, Math.min(1, (ps.length - k) * p)); out[i] = run; });
  return out;
}
const lnFact = (n: number): number => { let s = 0; for (let i = 2; i <= n; i++) s += Math.log(i); return s; };
const lnChoose = (n: number, k: number): number => (k < 0 || k > n ? -Infinity : lnFact(n) - lnFact(k) - lnFact(n - k));
/** P(X <= x) for X ~ Hypergeometric(population N, K successes in it, n drawn): the random-drop null's lost catches */
export function hypergeomCdf(x: number, N: number, K: number, n: number): number {
  let s = 0; for (let i = 0; i <= x; i++) s += Math.exp(lnChoose(K, i) + lnChoose(N - K, n - i) - lnChoose(N, n));
  return Math.min(1, s);
}
/** mulberry32: the seeded generator of the simulated random-drop null (a cross-check of the exact value) */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export function simulateNull(N: number, K: number, n: number, draws: number, seed: number): { le: (x: number) => number; mean: number } {
  const rnd = mulberry32(seed); const lost: number[] = [];
  for (let d = 0; d < draws; d++) { const idx = Array.from({ length: N }, (_, i) => i); let l = 0;
    for (let j = 0; j < n; j++) { const r = j + Math.floor(rnd() * (N - j)); [idx[j], idx[r]] = [idx[r]!, idx[j]!]; if (idx[j]! < K) l++; } lost.push(l); }
  return { le: (x) => lost.filter((l) => l <= x).length / draws, mean: lost.reduce((a, b) => a + b, 0) / draws };
}

export interface PartCounts { catches_incumbent: number; catches_candidate: number; lost: number; fa_incumbent: number; fa_candidate: number; fa_added: number; removed_scored: number; pool: number; pool_positives: number }
export interface PartVerdict { guard_zero_lost: boolean; reduction: { removed: number; required: number; relative: number | null; met: boolean }; p_mcnemar: number; p_holm: number; mcnemar_met: boolean;
  random_null: { p_exact: number; p_simulated: number; expected_lost: number; met: boolean }; incumbent_null: { precision_incumbent: number | null; precision_candidate: number | null; met: boolean }; pass: boolean }

/** the frozen per-part rule; `pHolm` is supplied after Holm across both parts */
export function partVerdict(c: PartCounts, pHolm: number, sim: { le: (x: number) => number; mean: number }): PartVerdict {
  const removed = c.fa_incumbent - c.fa_candidate;
  const required = Math.max(MIN_REMOVED, Math.ceil(MIN_RELATIVE * c.fa_incumbent));
  const pExact = c.pool_positives === 0 ? 1 : hypergeomCdf(c.lost, c.pool, c.pool_positives, c.removed_scored);
  const prec = (tp: number, fp: number) => (tp + fp ? tp / (tp + fp) : null);
  const pi = prec(c.catches_incumbent, c.fa_incumbent), pc = prec(c.catches_candidate, c.fa_candidate);
  const v = {
    guard_zero_lost: c.lost === 0,
    reduction: { removed, required, relative: c.fa_incumbent ? removed / c.fa_incumbent : null, met: c.fa_added === 0 && removed >= required },
    p_mcnemar: mcnemarExact(removed + c.fa_added, c.fa_added), p_holm: pHolm, mcnemar_met: pHolm < ALPHA && removed > c.fa_added,
    random_null: { p_exact: pExact, p_simulated: c.pool_positives === 0 ? 1 : sim.le(c.lost), expected_lost: c.pool ? (c.removed_scored * c.pool_positives) / c.pool : 0, met: pExact < ALPHA },
    incumbent_null: { precision_incumbent: pi, precision_candidate: pc, met: pc !== null && pi !== null && pc > pi && c.catches_candidate >= c.catches_incumbent },
  };
  return { ...v, pass: v.guard_zero_lost && v.reduction.met && v.mcnemar_met && v.random_null.met && v.incumbent_null.met };
}

type Row = { id: string; path: string; sha256: string; role: "positive" | "negative-library" | "negative-fixed-twin" | "unscored"; class: string; memberships: string[] };
type FileFlags = { analysed: boolean; incumbent: boolean; candidate: boolean; kept: string[]; dropped: string[] };

export function flagsOf(engine: EngineId, rec: any, cand: RePrecision | null): FileFlags {
  const r = rec?.[engine];
  if (!r || r.state !== "ran") return { analysed: false, incumbent: false, candidate: false, kept: [], dropped: [] };
  const incumbent = outcomeOf(engine, "reentrancy", "vulnerable", r.classes) === "detected";
  const kept: string[] = [], dropped: string[] = [];
  const items: any[] = engine === "structural" ? r.findings.filter((f: any) => f.class === "reentrancy") : r.detections.filter((d: any) => d.bugClass === "reentrancy");
  for (const it of items) {
    const label = engine === "structural" ? `${it.contract}.${it.function}@${it.detail?.callLine}` : `${it.check}:${it.elements.find((e: any) => e.type === "function")?.contract ?? "?"}.${it.elements.find((e: any) => e.type === "function")?.name ?? "?"}`;
    // a candidate that cannot be built (parser crash) removes nothing
    const v = cand ? (engine === "structural" ? cand.structural(it) : cand.slither(it)) : { keep: true, reason: "candidate unavailable (kept)" };
    (v.keep ? kept : dropped).push(`${label} | ${v.reason}`);
  }
  return { analysed: true, incumbent, candidate: incumbent && kept.length > 0, kept, dropped };
}

export function countsOf(rows: readonly Row[], flags: ReadonlyMap<string, FileFlags>): PartCounts & { by_role: Record<string, { analysed: number; incumbent: number; candidate: number }> } {
  const by: Record<string, { analysed: number; incumbent: number; candidate: number }> = {};
  let ci = 0, cc = 0, lost = 0, fi = 0, fc = 0, fadd = 0, removed = 0, pool = 0, poolPos = 0;
  for (const r of rows) {
    const f = flags.get(r.sha256)!; if (!f.analysed) continue;
    const b = (by[r.role] ??= { analysed: 0, incumbent: 0, candidate: 0 }); b.analysed++; if (f.incumbent) b.incumbent++; if (f.candidate) b.candidate++;
    if (r.role === "unscored") continue;
    if (f.incumbent) { pool++; if (r.role === "positive") poolPos++; if (!f.candidate) removed++; }
    if (r.role === "positive") { if (f.incumbent) ci++; if (f.candidate) cc++; if (f.incumbent && !f.candidate) lost++; }
    else { if (f.incumbent) fi++; if (f.candidate) fc++; if (f.candidate && !f.incumbent) fadd++; }
  }
  return { catches_incumbent: ci, catches_candidate: cc, lost, fa_incumbent: fi, fa_candidate: fc, fa_added: fadd, removed_scored: removed, pool, pool_positives: poolPos, by_role: by };
}

function main(): void {
  const [uniF, rawF, diagF, outDir] = process.argv.slice(2) as [string, string, string, string];
  const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
  const rows = JSON.parse(readFileSync(uniF, "utf8")) as Row[];
  const raw = JSON.parse(readFileSync(rawF, "utf8")) as Record<string, any>;
  const diag = new Set<string>(JSON.parse(readFileSync(diagF, "utf8")) as string[]);
  const flags: Record<EngineId, Map<string, FileFlags>> = { structural: new Map(), slither: new Map() };
  const perFile: any[] = []; let candErrors = 0;
  for (const r of rows) {
    const buf = readFileSync(r.path); if (sha(buf) !== r.sha256) throw new Error(`${r.id}: sha256 changed`);
    const rec = raw[r.id]; if (!rec) throw new Error(`${r.id}: no raw record`);
    let cand: RePrecision | null = null;
    try { cand = new RePrecision([{ path: rec.path, text: buf.toString("utf8") }]); } catch { candErrors++; }
    const row: any = { id: r.id, sha256: r.sha256, role: r.role, class: r.class, memberships: r.memberships };
    for (const e of ENGINES) { let f: FileFlags; try { f = flagsOf(e, rec, cand); } catch (err) { candErrors++; f = flagsOf(e, rec, null); }
      flags[e].set(r.sha256, f); row[e] = { analysed: f.analysed, incumbent: f.incumbent, candidate: f.candidate, kept: f.kept, dropped: f.dropped }; }
    perFile.push(row);
  }
  const score = (subset: readonly Row[]) => {
    const counts = ENGINES.map((e) => countsOf(subset, flags[e]));
    const ps = counts.map((c) => mcnemarExact(c.fa_incumbent - c.fa_candidate + c.fa_added, c.fa_added)); // discordant: alarm only under the incumbent / only under the candidate
    const adj = holm(ps);
    const parts = Object.fromEntries(ENGINES.map((e, i) => { const c = counts[i]!; const sim = simulateNull(c.pool, c.pool_positives, c.removed_scored, NULL_DRAWS, NULL_SEED);
      return [e, { counts: c, verdict: partVerdict(c, adj[i]!, sim), null_mean_lost_simulated: sim.mean }]; }));
    return { parts, pass: ENGINES.every((e) => (parts[e] as any).verdict.pass) };
  };
  const primary = score(rows);
  const sensitivity = {
    without_diagnosis_files: score(rows.filter((r) => !diag.has(r.id))),
    smartbugs_and_n13_only: score(rows.filter((r) => r.memberships.some((m) => m.startsWith("smartbugs") || m.startsWith("n13")))),
    recovered_only: score(rows.filter((r) => r.memberships.every((m) => m.startsWith("recovered")))),
  };
  mkdirSync(join(outDir, "raw"), { recursive: true });
  writeFileSync(join(outDir, "raw", "per-file.json"), JSON.stringify(perFile, null, 1));
  const result = { schema: "agentsmith-re-precision/1", candidate: CANDIDATE_ID, prereg: "eval/brief/RE-PRECISION/prereg.md", data_kind: "dev", heldout: false,
    inputs: { universe_sha256: sha(readFileSync(uniF)), raw_sha256: sha(readFileSync(rawF)), diagnosis_ids_sha256: sha(readFileSync(diagF)) }, files: rows.length, candidate_errors: candErrors,
    verdict: primary.pass ? "PASS" : "FAIL", main: primary, sensitivity_descriptive: sensitivity,
    note: "Development data only. A PASS makes re-precision/1 a candidate for the lead's sealed check; it is never a promotion." };
  writeFileSync(join(outDir, "result.json"), JSON.stringify(result, null, 1));
  console.log(JSON.stringify({ verdict: result.verdict, candidate_errors: candErrors, structural: (primary.parts as any).structural.counts, slither: (primary.parts as any).slither.counts }));
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) main();
