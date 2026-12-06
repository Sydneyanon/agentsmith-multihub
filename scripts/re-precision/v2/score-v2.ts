/**
 * RE-PRECISION/2 scorer (frozen by eval/brief/RE-PRECISION/v2/prereg.md). Three arms (s1, s1s2 on Slither; t on Structural), each a
 * filter over the incumbent's own reentrancy items, scored with a LOCATION check against the incumbent re-scored by the same rule.
 *
 *   npx tsx scripts/re-precision/v2/score-v2.ts <universe-fresh.json> <raw-fresh.json> <universe-seen.json> <raw-seen.json> <out-dir>
 *
 * Verdict on FRESH data; SEEN data (the 623 v1 files) are reported as "dev, seen", descriptive only.
 */
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { join } from "node:path";
import { outcomeOf } from "../../../apps/api/src/library/classes.js";
import { ARMS, ARM_ENGINE, RePrecisionV2, type Arm } from "../../../apps/api/src/analysis/solidity/re-precision-v2.js";
import { ALPHA, MIN_RELATIVE, MIN_REMOVED, NULL_DRAWS, NULL_SEED, holm, hypergeomCdf, mcnemarExact, simulateNull } from "../score.js";
import { LINE_SLACK, type Location, type RowV2 } from "./universe-v2.js";

/** fresh location-known positives the arm's engine analysed, below which an arm cannot PASS (at most a candidate for the sealed check) */
export const MIN_FRESH_POSITIVES = 10;

export type Item = { functions: string[]; lines: number[] };
/** an item is at the exploit location when one of its functions is a location function, or one of its call lines is within LINE_SLACK
 *  of a labelled line or inside a labelled range widened by LINE_SLACK */
export function atLocation(loc: Location, it: Item): boolean {
  if (it.functions.some((f) => loc.functions.includes(f))) return true;
  return it.lines.some((l) => loc.lines.some((x) => Math.abs(x - l) <= LINE_SLACK) || loc.ranges.some(([a, b]) => l >= a - LINE_SLACK && l <= b + LINE_SLACK));
}
export function itemOf(engine: "structural" | "slither", x: any): Item {
  if (engine === "structural") return { functions: [x.function], lines: Number.isFinite(Number(x.detail?.callLine)) ? [Number(x.detail.callLine)] : [] };
  const els = x.elements as any[];
  return { functions: els.filter((e) => e.type === "function").map((e) => e.name),
    lines: els.filter((e) => typeof e.role === "string" && e.role.startsWith("external_calls") && e.lines?.length).map((e) => e.lines[0]) };
}

export type FileArm = { analysed: boolean; flagInc: boolean; flagCand: boolean; catchInc: boolean; catchCand: boolean; dropped: string[] };
export function fileArm(arm: Arm, rec: any, row: RowV2, cand: RePrecisionV2 | null): FileArm {
  const engine = ARM_ENGINE[arm]; const r = rec?.[engine];
  if (!r || r.state !== "ran") return { analysed: false, flagInc: false, flagCand: false, catchInc: false, catchCand: false, dropped: [] };
  const items: any[] = engine === "structural" ? r.findings.filter((f: any) => f.class === "reentrancy") : r.detections.filter((d: any) => d.bugClass === "reentrancy");
  const flagInc = outcomeOf(engine, "reentrancy", "vulnerable", r.classes) === "detected";
  const kept: any[] = []; const dropped: string[] = [];
  for (const it of items) {
    const v = !cand ? { keep: true, reason: "candidate unavailable (kept)" } : engine === "structural" ? cand.structural(it) : cand.slither(arm as "s1" | "s1s2", it);
    if (v.keep) kept.push(it); else dropped.push(`${itemOf(engine, it).functions.join("/")}@${itemOf(engine, it).lines.join(",")} | ${v.reason}`);
  }
  const loc = row.location;
  return { analysed: true, flagInc, flagCand: flagInc && kept.length > 0, catchInc: !!loc && flagInc && items.some((i) => atLocation(loc, itemOf(engine, i))),
    catchCand: !!loc && flagInc && kept.some((i) => atLocation(loc, itemOf(engine, i))), dropped };
}

export interface ArmCounts { positives_located: number; positives_unknown: number; catches_inc: number; catches_cand: number; lost: number; offloc_inc: number; offloc_cand: number;
  unknown_flag_inc: number; unknown_flag_cand: number; fa_inc: number; fa_cand: number; fa_added: number; fa_by_role: Record<string, [number, number, number]>; pool: number; pool_catches: number; worsened: number }
export function armCounts(rows: readonly RowV2[], f: ReadonlyMap<string, FileArm>): ArmCounts {
  const c: ArmCounts = { positives_located: 0, positives_unknown: 0, catches_inc: 0, catches_cand: 0, lost: 0, offloc_inc: 0, offloc_cand: 0, unknown_flag_inc: 0, unknown_flag_cand: 0, fa_inc: 0, fa_cand: 0, fa_added: 0, fa_by_role: {}, pool: 0, pool_catches: 0, worsened: 0 };
  for (const r of rows) {
    const x = f.get(r.sha256)!; if (!x.analysed || r.role === "unscored") continue;
    if (r.role === "positive" && !r.location) { c.positives_unknown++; if (x.flagInc) c.unknown_flag_inc++; if (x.flagCand) c.unknown_flag_cand++; continue; }
    if (r.role === "positive") {
      c.positives_located++; if (x.catchInc) c.catches_inc++; if (x.catchCand) c.catches_cand++; if (x.catchInc && !x.catchCand) c.lost++;
      if (x.flagInc && !x.catchInc) c.offloc_inc++; if (x.flagCand && !x.catchCand) c.offloc_cand++;
    } else {
      const b = (c.fa_by_role[r.role] ??= [0, 0, 0]); b[0]++; if (x.flagInc) { c.fa_inc++; b[1]++; } if (x.flagCand) { c.fa_cand++; b[2]++; } if (x.flagCand && !x.flagInc) c.fa_added++;
    }
    if (x.flagInc) { c.pool++; if (x.catchInc) c.pool_catches++; if (!x.flagCand || (x.catchInc && !x.catchCand)) c.worsened++; }
  }
  return c;
}

export function armVerdict(c: ArmCounts, pHolm: number, fresh: boolean) {
  const removed = c.fa_inc - c.fa_cand; const required = Math.max(MIN_REMOVED, Math.ceil(MIN_RELATIVE * c.fa_inc));
  const pNull = c.pool_catches === 0 ? 1 : hypergeomCdf(c.lost, c.pool, c.pool_catches, c.worsened);
  const sim = simulateNull(c.pool, c.pool_catches, c.worsened, NULL_DRAWS, NULL_SEED);
  const prec = (tp: number, fp: number) => (tp + fp ? tp / (tp + fp) : null);
  const pi = prec(c.catches_inc, c.fa_inc), pc = prec(c.catches_cand, c.fa_cand);
  const conds = {
    G_zero_lost_location_catches: c.lost === 0,
    R_reduction: c.fa_added === 0 && removed >= required,
    M_mcnemar_holm: pHolm < ALPHA && removed > c.fa_added,
    N1_random_drop: pNull < ALPHA,
    N2_incumbent: pc !== null && pi !== null && pc > pi && c.catches_cand >= c.catches_inc,
  };
  const all = Object.values(conds).every(Boolean);
  const sufficient = c.positives_located >= MIN_FRESH_POSITIVES;
  const outcome = !all ? "FAIL" : fresh && sufficient ? "PASS" : fresh ? "candidate for the lead's sealed check (insufficient fresh positives)" : "all conditions met (dev, seen; descriptive)";
  return { conds, removed, required, p_mcnemar: mcnemarExact(removed + c.fa_added, c.fa_added), p_holm: pHolm, random_null: { p_exact: pNull, p_simulated: c.pool_catches === 0 ? 1 : sim.le(c.lost), expected_lost: c.pool ? (c.worsened * c.pool_catches) / c.pool : 0 },
    precision_incumbent: pi, precision_candidate: pc, sufficient_fresh_positives: sufficient, outcome };
}

function main(): void {
  const [ufF, rfF, usF, rsF, outDir] = process.argv.slice(2) as [string, string, string, string, string];
  const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
  const perFile: any[] = []; let candErrors = 0;
  const load = (uF: string, rF: string) => {
    const rows = JSON.parse(readFileSync(uF, "utf8")) as RowV2[]; const raw = JSON.parse(readFileSync(rF, "utf8")) as Record<string, any>;
    const maps = Object.fromEntries(ARMS.map((a) => [a, new Map<string, FileArm>()])) as Record<Arm, Map<string, FileArm>>;
    for (const r of rows) {
      const buf = readFileSync(r.path); if (sha(buf) !== r.sha256) throw new Error(`${r.id}: sha256 changed`);
      const rec = raw[r.id]; if (!rec) throw new Error(`${r.id}: no raw record`);
      let cand: RePrecisionV2 | null = null; try { cand = new RePrecisionV2([{ path: rec.path, text: buf.toString("utf8") }]); } catch { candErrors++; }
      const pf: any = { set: r.set, id: r.id, role: r.role, class: r.class, location: r.location };
      for (const a of ARMS) { let x: FileArm; try { x = fileArm(a, rec, r, cand); } catch { candErrors++; x = fileArm(a, rec, r, null); } maps[a].set(r.sha256, x); pf[a] = x; }
      perFile.push(pf);
    }
    return { rows, maps };
  };
  const score = (d: ReturnType<typeof load>, fresh: boolean) => {
    const counts = ARMS.map((a) => armCounts(d.rows, d.maps[a]));
    const adj = holm(counts.map((c) => mcnemarExact(c.fa_inc - c.fa_cand + c.fa_added, c.fa_added)));
    return Object.fromEntries(ARMS.map((a, i) => [a, { engine: ARM_ENGINE[a], counts: counts[i], verdict: armVerdict(counts[i]!, adj[i]!, fresh) }]));
  };
  const fresh = load(ufF, rfF); const seen = load(usF, rsF);
  const result = { schema: "agentsmith-re-precision/2", prereg: "eval/brief/RE-PRECISION/v2/prereg.md", data_kind: "dev", heldout: false,
    inputs: { universe_fresh: sha(readFileSync(ufF)), raw_fresh: sha(readFileSync(rfF)), universe_seen: sha(readFileSync(usF)), raw_seen: sha(readFileSync(rsF)) }, candidate_errors: candErrors,
    fresh: score(fresh, true), seen_descriptive: score(seen, false),
    note: "Development data only. Verdict on fresh data; 'dev, seen' is descriptive. A pass or a candidate outcome is at most a candidate for the lead's sealed check, never a promotion." };
  mkdirSync(join(outDir, "raw"), { recursive: true });
  writeFileSync(join(outDir, "raw", "per-file.json"), JSON.stringify(perFile, null, 1));
  writeFileSync(join(outDir, "result.json"), JSON.stringify(result, null, 1));
  console.log(JSON.stringify(Object.fromEntries(ARMS.map((a) => [a, { fresh: (result.fresh as any)[a].verdict.outcome, seen: (result.seen_descriptive as any)[a].verdict.outcome }]))));
}
if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split("/").pop()!)) main();
