/**
 * B11 engine standing: pure promote/demote SCORING. It recommends; it never changes an engine, a route or a mapping.
 * Promotion or demotion to live is TSK's decision alone, and every output says so.
 *
 *   npx tsx scripts/loop/engine-standing.ts <results.json> [<out.json>]
 *   npx tsx scripts/loop/engine-standing.ts --from-matrix <matrix.json> --engines a,b [--active a] [--hit any-signal|class-line-strict]
 *                                           [--illustration <text>] [<out.json>]
 *
 * Input (results.json): { cases, hit_definition, engines: [{ engine, status: "active"|"candidate", role, vulnerable: {case: "hit"|"miss"|
 * "not_analysed"}, fixed: {case: "alarm"|"clean"|"not_analysed"} }] }. PAIRED: every engine carries the SAME vulnerable case ids and the
 * SAME fixed case ids, else it refuses. Every engine has the same role (class-naming or class-less), else it refuses: a class-less
 * signal is never compared with a class-naming detection.
 *
 * Rules (STANDING_RULES):
 *  - recall = hits / ALL cases: a case the engine did not analyse counts as a MISS (coverage is reported beside it, never dropped).
 *  - recall comparison: exact two-sided McNemar test on the discordant paired cases (b = only A hit, c = only B hit; p = exact binomial
 *    on b + c at 1/2), Holm-corrected across every pair compared, at ALPHA. Significant and c > b -> B beats A on recall.
 *  - false-alarm guard (non-inferiority): on the fixed cases BOTH engines analysed (at least MIN_FIXED), the winner's false-alarm rate
 *    must not exceed the loser's by more than NI_MARGIN: the exact upper 95% bound of the paired difference (from the one-sided
 *    Clopper-Pearson upper bound of the winner's share of discordant fixed cases) <= NI_MARGIN. Fewer than MIN_FIXED paired fixed cases
 *    -> the guard is NOT MEASURABLE.
 *  - a CANDIDATE engine that beats at least one active engine with the guard MET -> candidate-for-promotion. Guard not measurable or not
 *    met -> keep (and the reason says which). Promotion is never recommended without a measured guard.
 *  - an ACTIVE engine beaten by another engine -> candidate-for-demotion, unless the winner FAILS the guard; a guard that is not
 *    measurable is stated in the reason.
 *  - otherwise keep; fewer than MIN_CASES cases -> keep (insufficient).
 */
import { readFileSync, writeFileSync } from "node:fs";
import { binomCdf, clopperPearson, upperBoundOneSided } from "../../apps/api/src/engine-evaluation/stats.js";

export const MIN_CASES = 5;
/** the false-alarm guard needs at least this many fixed cases analysed by both engines of a pair */
export const MIN_FIXED = 10;
export const ALPHA = 0.05;
/** non-inferiority margin on the false-alarm rate (absolute) */
export const NI_MARGIN = 0.1;
export const TSK_ONLY = "Recommendation only. Promotion or demotion of any engine to live is TSK's decision; nothing here changes an engine.";
export const STANDING_RULES = [
  "recall = hits / all cases on the same paired cases; a case the engine did not analyse counts as a miss (coverage is reported, never dropped)",
  `recall comparison: exact two-sided McNemar test on discordant paired cases, Holm-corrected across all pairs, alpha ${ALPHA}`,
  `false-alarm guard (non-inferiority): on fixed cases both engines analysed (at least ${MIN_FIXED}), upper 95% bound of (winner's - loser's false-alarm rate) <= ${NI_MARGIN}; fewer than ${MIN_FIXED} -> not measurable`,
  "candidate engine that beats at least one active engine with the guard met -> candidate-for-promotion; guard not measurable or not met -> keep",
  "active engine beaten by another engine whose guard is not failed -> candidate-for-demotion (a guard that is not measurable is stated)",
  `only engines of the same role are compared (class-naming vs class-less is refused); otherwise keep; fewer than ${MIN_CASES} cases -> keep (insufficient)`,
] as const;

export type Role = "class-naming" | "class-less";
/** Structural and Slither name a class; Weirdness and APEX raise class-less signals (scripts/loop/calibration-matrix.ts). */
export const ENGINE_ROLES: Readonly<Record<string, Role>> = { structural: "class-naming", slither: "class-naming", weirdness: "class-less", apex: "class-less" };
export type HitDefinition = "any-signal" | "class-line-strict";
export const HIT_DEFINITIONS: Readonly<Record<HitDefinition, string>> = {
  "any-signal": "hit = any signal on the vulnerable version (detected, reproduced or flagged_unclassified); NOT class-correct",
  "class-line-strict": "hit = class-correct line-level (B5: a finding of a class that counts for the entry's class within 5 lines of a labelled line, hit_line_strict, AND the strict class matched, class_match strict; from the matrix these are two row flags, so the same finding is not guaranteed); only entries with a line label; class-naming engines only",
};

export type VulnOutcome = "hit" | "miss" | "not_analysed";
export type FixedOutcome = "alarm" | "clean" | "not_analysed";
export interface EngineCases { engine: string; status: "active" | "candidate"; role: Role; vulnerable: Record<string, VulnOutcome>; fixed: Record<string, FixedOutcome> }
export interface StandingInput { cases: string; hit_definition: HitDefinition; engines: readonly EngineCases[] }
export type Standing = "keep" | "candidate-for-demotion" | "candidate-for-promotion";
type Bound = { k: number; n: number; rate: number; lower: number; upper: number } | null;
export type Guard = { result: "met" | "not_met" | "not_measurable"; paired_fixed: number; winner_only: number; loser_only: number; diff_upper95: number | null };
export interface PairTest { a: string; b: string; only_a: number; only_b: number; p: number; p_holm: number; significant: boolean; winner: string | null; guard: Guard | null }
export interface EngineStanding {
  engine: string; status: EngineCases["status"]; recall: Bound; coverage: { analysed: number; n: number };
  false_alarms: Bound; fixed_coverage: { analysed: number; n: number };
  standing: Standing; beaten_by: string[]; beats: string[]; reason: string;
}

const bound = (k: number, n: number): Bound => (n > 0 ? { k, n, rate: k / n, ...clopperPearson(k, n) } : null);
/** exact two-sided McNemar p on discordant counts */
export function mcnemarExact(onlyA: number, onlyB: number): number {
  const m = onlyA + onlyB; if (m === 0) return 1;
  return Math.min(1, 2 * binomCdf(Math.min(onlyA, onlyB), m, 0.5));
}
/** Holm step-down adjusted p values, in the input order */
export function holm(ps: readonly number[]): number[] {
  const order = ps.map((p, i) => ({ p, i })).sort((x, y) => x.p - y.p || x.i - y.i);
  const out = new Array<number>(ps.length); let run = 0;
  order.forEach(({ p, i }, k) => { run = Math.max(run, Math.min(1, (ps.length - k) * p)); out[i] = run; });
  return out;
}
/** non-inferiority of the winner's false alarms against the loser's, on the fixed cases both analysed */
export function guardOf(winner: EngineCases, loser: EngineCases): Guard {
  const ids = Object.keys(winner.fixed).filter((c) => winner.fixed[c] !== "not_analysed" && loser.fixed[c] !== "not_analysed");
  const wOnly = ids.filter((c) => winner.fixed[c] === "alarm" && loser.fixed[c] === "clean").length;
  const lOnly = ids.filter((c) => loser.fixed[c] === "alarm" && winner.fixed[c] === "clean").length;
  if (ids.length < MIN_FIXED) return { result: "not_measurable", paired_fixed: ids.length, winner_only: wOnly, loser_only: lOnly, diff_upper95: null };
  const m = wOnly + lOnly;
  const diffUpper = m === 0 ? 0 : ((2 * upperBoundOneSided(wOnly, m, 0.05) - 1) * m) / ids.length;
  return { result: diffUpper <= NI_MARGIN ? "met" : "not_met", paired_fixed: ids.length, winner_only: wOnly, loser_only: lOnly, diff_upper95: diffUpper };
}

function validate(input: StandingInput): void {
  const es = input.engines;
  if (!(input.hit_definition in HIT_DEFINITIONS)) throw new Error(`unknown hit definition ${String(input.hit_definition)}`);
  if (new Set(es.map((e) => e.engine)).size !== es.length) throw new Error("duplicate engine");
  const roles = new Set(es.map((e) => e.role));
  for (const e of es) if (e.role !== "class-naming" && e.role !== "class-less") throw new Error(`${e.engine}: unknown role ${String(e.role)}`);
  if (roles.size > 1) throw new Error(`refused: mixed-role comparison (${es.map((e) => `${e.engine}=${e.role}`).join(", ")}); compare class-naming and class-less engines separately`);
  if (input.hit_definition === "class-line-strict" && es.some((e) => e.role !== "class-naming")) throw new Error("class-line-strict hits apply to class-naming engines only");
  const key = (r: Record<string, unknown>) => Object.keys(r).sort().join("\u0000");
  if (new Set(es.map((e) => key(e.vulnerable))).size > 1 || new Set(es.map((e) => key(e.fixed))).size > 1)
    throw new Error(`engines were not graded on the same cases (vulnerable ${es.map((e) => Object.keys(e.vulnerable).length).join("/")}, fixed ${es.map((e) => Object.keys(e.fixed).length).join("/")})`);
  for (const e of es) {
    for (const [c, v] of Object.entries(e.vulnerable)) if (!["hit", "miss", "not_analysed"].includes(v)) throw new Error(`${e.engine}: vulnerable ${c}: ${String(v)}`);
    for (const [c, v] of Object.entries(e.fixed)) if (!["alarm", "clean", "not_analysed"].includes(v)) throw new Error(`${e.engine}: fixed ${c}: ${String(v)}`);
  }
}

export function standing(input: StandingInput) {
  validate(input);
  const es = input.engines;
  const ids = es.length ? Object.keys(es[0]!.vulnerable) : [];
  const fixedIds = es.length ? Object.keys(es[0]!.fixed) : [];
  const cases = ids.length;
  // pairwise exact McNemar on every unordered pair, Holm across all of them
  const raw: Array<Omit<PairTest, "p_holm" | "significant" | "winner" | "guard"> & { A: EngineCases; B: EngineCases }> = [];
  for (let i = 0; i < es.length; i++) for (let j = i + 1; j < es.length; j++) {
    const A = es[i]!, B = es[j]!;
    const onlyA = ids.filter((c) => A.vulnerable[c] === "hit" && B.vulnerable[c] !== "hit").length;
    const onlyB = ids.filter((c) => B.vulnerable[c] === "hit" && A.vulnerable[c] !== "hit").length;
    raw.push({ a: A.engine, b: B.engine, only_a: onlyA, only_b: onlyB, p: mcnemarExact(onlyA, onlyB), A, B });
  }
  const adj = holm(raw.map((x) => x.p));
  const pairs: PairTest[] = raw.map(({ A, B, ...x }, k) => {
    const significant = cases >= MIN_CASES && adj[k]! < ALPHA && x.only_a !== x.only_b;
    const [W, L] = x.only_a > x.only_b ? [A, B] : [B, A];
    return { ...x, p_holm: adj[k]!, significant, winner: significant ? W.engine : null, guard: significant ? guardOf(W, L) : null };
  });
  const wins = (w: string, l: string) => pairs.find((p) => p.winner === w && (p.a === l || p.b === l));

  const rows: EngineStanding[] = es.map((x) => {
    const hits = ids.filter((c) => x.vulnerable[c] === "hit").length;
    const analysed = ids.filter((c) => x.vulnerable[c] !== "not_analysed").length;
    const fx = fixedIds.filter((c) => x.fixed[c] !== "not_analysed");
    const base = { engine: x.engine, status: x.status, recall: bound(hits, cases), coverage: { analysed, n: cases },
      false_alarms: bound(fx.filter((c) => x.fixed[c] === "alarm").length, fx.length), fixed_coverage: { analysed: fx.length, n: fixedIds.length } };
    const beatenBy = es.filter((y) => y !== x && wins(y.engine, x.engine)).map((y) => y.engine);
    const beatsActive = es.filter((y) => y !== x && y.status === "active" && wins(x.engine, y.engine)).map((y) => y.engine);
    const out = { ...base, beaten_by: beatenBy, beats: beatsActive };
    if (cases < MIN_CASES) return { ...out, standing: "keep", reason: `insufficient: ${cases} case(s), at least ${MIN_CASES} needed` };
    const g = (w: string, l: string) => wins(w, l)!.guard!;
    if (x.status === "candidate" && beatsActive.length) {
      const met = beatsActive.filter((y) => g(x.engine, y).result === "met");
      if (met.length) return { ...out, standing: "candidate-for-promotion", reason: `recall beats active ${met.join(", ")} (exact McNemar, Holm p < ${ALPHA}) on the same ${cases} cases, false alarms non-inferior (margin ${NI_MARGIN})` };
      const why = beatsActive.map((y) => `${y}: guard ${g(x.engine, y).result} (${g(x.engine, y).paired_fixed} paired fixed cases${g(x.engine, y).result === "not_measurable" ? `, at least ${MIN_FIXED} needed` : ""})`).join("; ");
      return { ...out, standing: "keep", reason: `recall beats active ${beatsActive.join(", ")}, but no promotion without a met false-alarm guard: ${why}` };
    }
    if (x.status === "active" && beatenBy.length) {
      const by = beatenBy.filter((y) => g(y, x.engine).result !== "not_met");
      if (by.length) {
        const nm = by.filter((y) => g(y, x.engine).result === "not_measurable");
        return { ...out, standing: "candidate-for-demotion", reason: `recall below ${by.join(", ")} (exact McNemar, Holm p < ${ALPHA}) on the same ${cases} cases${nm.length ? `; false-alarm guard NOT MEASURABLE against ${nm.join(", ")} (fewer than ${MIN_FIXED} paired fixed cases)` : "; winner's false alarms non-inferior"}` };
      }
      return { ...out, standing: "keep", reason: `recall below ${beatenBy.join(", ")}, but each has more false alarms (guard not met)` };
    }
    return { ...out, standing: "keep", reason: `no engine separates from it (exact McNemar, Holm, alpha ${ALPHA}) on these cases` };
  });
  const minPairedFixed = pairs.length ? Math.min(...pairs.map((p) => guardOf(es.find((e) => e.engine === p.a)!, es.find((e) => e.engine === p.b)!).paired_fixed)) : 0;
  return { schema: "agentsmith-engine-standing/2", cases: input.cases, hit_definition: input.hit_definition, hit_definition_text: HIT_DEFINITIONS[input.hit_definition],
    role: es[0]?.role ?? null, n_cases: cases, n_fixed: fixedIds.length,
    guard: minPairedFixed < MIN_FIXED ? `false-alarm guard NOT MEASURABLE for at least one pair (fewer than ${MIN_FIXED} fixed cases analysed by both): no promotion is recommended on such a pair` : `false-alarm guard measurable for every pair (non-inferiority margin ${NI_MARGIN})`,
    rules: STANDING_RULES, pairs, engines: rows, decision: TSK_ONLY };
}

/**
 * Paired per-case engine outcomes from a calibration matrix (scripts/loop/calibration-matrix.ts). The case set is every vulnerable version
 * in the matrix (any-signal) or every entry with a line label (class-line-strict); a version an engine did not analyse is kept as
 * not_analysed (a miss for recall). Fixed versions: false_positive -> alarm, rejected_fixed -> clean, anything else -> not_analysed.
 */
type Loc = { hit_line_strict: boolean; class_match: "strict" | "broadened" | null } | null;
type MRow = { entry: string; vulnerable: Record<string, { result: string }>; fixed: Record<string, { result: string }>; has_fixed: boolean; location?: Record<string, Loc> | null };
export function fromMatrix(rows: readonly MRow[], engines: readonly string[], active: readonly string[], hit: HitDefinition = "any-signal"): StandingInput {
  const role = (g: string): Role => { const r = ENGINE_ROLES[g]; if (!r) throw new Error(`no role is registered for engine ${g}`); return r; };
  const analysed = (r: string | undefined) => !!r && !["not_analysed", "not_applicable", "no_fixed_version"].includes(r);
  const ANY = new Set(["detected", "reproduced", "flagged_unclassified"]);
  const vul = hit === "class-line-strict" ? rows.filter((r) => r.location) : rows;
  const fix = rows.filter((r) => r.has_fixed);
  const v = (r: MRow, g: string): VulnOutcome => {
    const res = r.vulnerable[g]?.result; if (!analysed(res)) return "not_analysed";
    if (hit === "any-signal") return ANY.has(res!) ? "hit" : "miss";
    const loc = r.location?.[g] ?? null; return loc && loc.hit_line_strict && loc.class_match === "strict" ? "hit" : "miss";
  };
  const f = (r: MRow, g: string): FixedOutcome => { const res = r.fixed[g]?.result; return res === "false_positive" ? "alarm" : res === "rejected_fixed" ? "clean" : "not_analysed"; };
  return { cases: `${vul.length} vulnerable versions${hit === "class-line-strict" ? " with a line label" : ""} (not analysed = miss); ${fix.length} fixed versions; ${HIT_DEFINITIONS[hit]}`,
    hit_definition: hit,
    engines: engines.map((g): EngineCases => ({ engine: g, status: active.includes(g) ? "active" : "candidate", role: role(g),
      vulnerable: Object.fromEntries(vul.map((r) => [r.entry, v(r, g)])), fixed: Object.fromEntries(fix.map((r) => [r.entry, f(r, g)])) })) };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const a = process.argv.slice(2); const opt = (k: string) => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : undefined; };
  const matrix = opt("--from-matrix"); const engines = opt("--engines"); const active = opt("--active"); const hit = (opt("--hit") ?? "any-signal") as HitDefinition;
  const illustration = opt("--illustration");
  if (!(hit in HIT_DEFINITIONS)) { console.error(`--hit must be one of ${Object.keys(HIT_DEFINITIONS).join(", ")}`); process.exit(2); }
  let input: StandingInput;
  if (matrix) {
    if (!engines) { console.error("--from-matrix needs --engines a,b,..."); process.exit(2); }
    const m = JSON.parse(readFileSync(matrix, "utf8")) as { rows: MRow[] }; const es = engines.split(",");
    input = fromMatrix(m.rows, es, active ? active.split(",") : es, hit); input.cases = `${matrix}: ${input.cases}`;
  } else {
    if (!a[0]) { console.error("usage: engine-standing.ts <results.json> [out.json] | --from-matrix <m.json> --engines a,b [--active a] [--hit any-signal|class-line-strict] [--illustration <text>] [out.json]"); process.exit(2); }
    input = JSON.parse(readFileSync(a.shift()!, "utf8")) as StandingInput;
  }
  const s = { ...(illustration ? { illustration } : {}), ...standing(input) }; const out = a[0];
  if (out) writeFileSync(out, `${JSON.stringify(s, null, 1)}\n`);
  console.log(`[standing] hit definition: ${s.hit_definition} (${s.hit_definition_text}); role ${s.role}; ${s.guard}`);
  for (const e of s.engines) console.log(`[standing] ${e.engine} (${e.status}): ${e.standing}; recall ${e.recall ? `${e.recall.k}/${e.recall.n}` : "-"} (analysed ${e.coverage.analysed}/${e.coverage.n}); FA ${e.false_alarms ? `${e.false_alarms.k}/${e.false_alarms.n}` : "-"}; ${e.reason}`);
  console.log(`[standing] ${s.decision}`);
}
