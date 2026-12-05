/**
 * B11 engine standing: pure promote/demote SCORING. It recommends; it never changes an engine, a route or a mapping.
 * Promotion or demotion to live is TSK's decision alone, and every output says so.
 *
 *   npx tsx scripts/loop/engine-standing.ts <results.json> [<out.json>]
 *   npx tsx scripts/loop/engine-standing.ts --from-matrix <matrix.json> --engines a,b,c [--active a,b] [<out.json>]
 *
 * Input (results.json): { cases: string, engines: [{ engine, status: "active"|"candidate", hits, misses, false_alarms, fixed_analysed }] },
 * every engine graded on the SAME cases (hits + misses equal for all, and fixed_analysed equal for all), else it refuses.
 *
 * Rules (STANDING_RULES), with exact two-sided 95% Clopper-Pearson bounds (apps/api/src/engine-evaluation/stats.ts):
 *  - primary metric: recall = hits / (hits + misses); guard metric: false-alarm rate = false_alarms / fixed_analysed.
 *  - B beats A when B's recall lower bound > A's recall upper bound AND B is not worse on false alarms: B's false-alarm lower bound
 *    <= A's false-alarm upper bound (or no fixed cases, then the guard is "not measurable" and is stated).
 *  - an ACTIVE engine that some other engine beats -> candidate-for-demotion (naming who beat it).
 *  - a CANDIDATE engine that beats at least one active engine -> candidate-for-promotion (naming whom).
 *  - otherwise keep. Fewer than MIN_CASES cases -> keep, insufficient.
 */
import { readFileSync, writeFileSync } from "node:fs";
import { clopperPearson } from "../../apps/api/src/engine-evaluation/stats.js";

export const MIN_CASES = 5;
export const TSK_ONLY = "Recommendation only. Promotion or demotion of any engine to live is TSK's decision; nothing here changes an engine.";
export const STANDING_RULES = [
  "recall = hits / (hits + misses) on the same cases; false-alarm rate = false_alarms / fixed_analysed on the same fixed cases; bounds are exact two-sided 95% Clopper-Pearson",
  "B beats A: lower95(recall B) > upper95(recall A) AND lower95(false alarms B) <= upper95(false alarms A) (guard not measurable when no fixed case)",
  "active engine beaten by any engine -> candidate-for-demotion",
  "candidate engine that beats at least one active engine -> candidate-for-promotion",
  `otherwise keep; fewer than ${MIN_CASES} cases -> keep (insufficient)`,
] as const;

export interface EngineResult { engine: string; status: "active" | "candidate"; hits: number; misses: number; false_alarms: number; fixed_analysed: number }
export type Standing = "keep" | "candidate-for-demotion" | "candidate-for-promotion";
type Bound = { k: number; n: number; lower: number; upper: number } | null;
export interface EngineStanding { engine: string; status: EngineResult["status"]; recall: Bound; false_alarms: Bound; standing: Standing; beaten_by: string[]; beats: string[]; reason: string }

const bound = (k: number, n: number): Bound => (n > 0 ? { k, n, ...clopperPearson(k, n) } : null);
export function beats(b: { recall: Bound; false_alarms: Bound }, a: { recall: Bound; false_alarms: Bound }): boolean {
  if (!a.recall || !b.recall) return false;
  if (!(b.recall.lower > a.recall.upper)) return false;
  return !a.false_alarms || !b.false_alarms || b.false_alarms.lower <= a.false_alarms.upper;
}

export function standing(input: { cases: string; engines: readonly EngineResult[] }) {
  const es = input.engines;
  if (new Set(es.map((e) => e.engine)).size !== es.length) throw new Error("duplicate engine");
  for (const e of es) for (const k of ["hits", "misses", "false_alarms", "fixed_analysed"] as const)
    if (!Number.isInteger(e[k]) || e[k] < 0) throw new Error(`${e.engine}: ${k} must be a non-negative integer`);
  for (const e of es) if (e.false_alarms > e.fixed_analysed) throw new Error(`${e.engine}: more false alarms than fixed cases`);
  const n = new Set(es.map((e) => e.hits + e.misses)); const f = new Set(es.map((e) => e.fixed_analysed));
  if (n.size > 1 || f.size > 1) throw new Error(`engines were not graded on the same cases (case counts ${[...n].join("/")}, fixed ${[...f].join("/")})`);
  const cases = es.length ? es[0]!.hits + es[0]!.misses : 0;
  const scored = es.map((e) => ({ e, recall: bound(e.hits, e.hits + e.misses), false_alarms: bound(e.false_alarms, e.fixed_analysed) }));
  const rows: EngineStanding[] = scored.map((x) => {
    const beatenBy = scored.filter((y) => y !== x && beats(y, x)).map((y) => y.e.engine);
    const beatsActive = scored.filter((y) => y !== x && y.e.status === "active" && beats(x, y)).map((y) => y.e.engine);
    const base = { engine: x.e.engine, status: x.e.status, recall: x.recall, false_alarms: x.false_alarms, beaten_by: beatenBy, beats: beatsActive };
    if (cases < MIN_CASES) return { ...base, standing: "keep", reason: `insufficient: ${cases} case(s), at least ${MIN_CASES} needed` };
    if (x.e.status === "active" && beatenBy.length) return { ...base, standing: "candidate-for-demotion", reason: `recall upper bound ${x.recall!.upper.toFixed(3)} is below the lower bound of ${beatenBy.join(", ")} on the same ${cases} cases, without more false alarms` };
    if (x.e.status === "candidate" && beatsActive.length) return { ...base, standing: "candidate-for-promotion", reason: `recall lower bound ${x.recall!.lower.toFixed(3)} beats the upper bound of active ${beatsActive.join(", ")} on the same ${cases} cases, without more false alarms` };
    return { ...base, standing: "keep", reason: "no engine separates from it at 95% on these cases" };
  });
  return { schema: "agentsmith-engine-standing/1", cases: input.cases, n_cases: cases, n_fixed: es[0]?.fixed_analysed ?? 0,
    guard: es.length && es[0]!.fixed_analysed === 0 ? "false-alarm guard not measurable: no fixed case" : "false-alarm guard applied",
    rules: STANDING_RULES, engines: rows, decision: TSK_ONLY };
}

/**
 * Engine results from a calibration matrix (scripts/loop/calibration-matrix.ts), on the SAME cases: the vulnerable versions every
 * listed engine analysed, and the fixed versions every listed engine analysed. A hit is any signal (detected, reproduced or
 * flagged_unclassified); this is a signal rate, not class-correct detection, and the output says so.
 */
type MRow = { entry: string; vulnerable: Record<string, { result: string }>; fixed: Record<string, { result: string }>; has_fixed: boolean };
export function fromMatrix(rows: readonly MRow[], engines: readonly string[], active: readonly string[]) {
  const analysed = (r: string | undefined) => !!r && !["not_analysed", "not_applicable", "no_fixed_version"].includes(r);
  const vul = rows.filter((r) => engines.every((g) => analysed(r.vulnerable[g]?.result)));
  const fix = rows.filter((r) => r.has_fixed && engines.every((g) => analysed(r.fixed[g]?.result)));
  const HIT = new Set(["detected", "reproduced", "flagged_unclassified"]);
  return { cases: `vulnerable versions analysed by all of ${engines.join(", ")} (${vul.length}); fixed versions analysed by all (${fix.length}); hit = any signal, not class-correct`,
    engines: engines.map((g): EngineResult => ({ engine: g, status: active.includes(g) ? "active" : "candidate",
      hits: vul.filter((r) => HIT.has(r.vulnerable[g]!.result)).length, misses: vul.filter((r) => !HIT.has(r.vulnerable[g]!.result)).length,
      false_alarms: fix.filter((r) => r.fixed[g]!.result === "false_positive").length, fixed_analysed: fix.length })) };
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const a = process.argv.slice(2); const opt = (k: string) => { const i = a.indexOf(k); return i >= 0 ? a.splice(i, 2)[1] : undefined; };
  const matrix = opt("--from-matrix"); const engines = opt("--engines"); const active = opt("--active");
  let input: { cases: string; engines: EngineResult[] };
  if (matrix) {
    if (!engines) { console.error("--from-matrix needs --engines a,b,..."); process.exit(2); }
    const m = JSON.parse(readFileSync(matrix, "utf8")) as { rows: MRow[] }; const es = engines.split(",");
    input = fromMatrix(m.rows, es, active ? active.split(",") : es); input.cases = `${matrix}: ${input.cases}`;
  } else {
    if (!a[0]) { console.error("usage: engine-standing.ts <results.json> [out.json] | --from-matrix <m.json> --engines a,b [--active a] [out.json]"); process.exit(2); }
    input = JSON.parse(readFileSync(a.shift()!, "utf8")) as typeof input;
  }
  const s = standing(input); const out = a[0];
  if (out) writeFileSync(out, `${JSON.stringify(s, null, 1)}\n`);
  for (const e of s.engines) console.log(`[standing] ${e.engine} (${e.status}): ${e.standing}; recall ${e.recall ? `${e.recall.k}/${e.recall.n}` : "-"}; FA ${e.false_alarms ? `${e.false_alarms.k}/${e.false_alarms.n}` : "-"}; ${e.reason}`);
  console.log(`[standing] ${s.decision}`);
}
