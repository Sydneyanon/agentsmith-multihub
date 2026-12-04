/**
 * False-alarm rate per engine on fixed versions (CLAUDE-BRIEF N-13 c).
 *
 *   rate = fixed versions flagged with the claimed class / fixed versions analysed      (per engine, n stated)
 *
 * - Structural and Slither name a class: "flagged with the claimed class" = outcome false-alarm (outcomeOf: a class that counts for the
 *   entry's class was raised on the fixed version).
 * - Weirdness and APEX raise class-less questions or violations: reported as "any flag" (flagged / fired), never as a class false alarm.
 * - Foundry: a fixed version where a frozen template still supports the lead.
 * - Also, per engine, the rate among pairs whose vulnerable version that engine DETECTED (a fix the engine should have noticed).
 * Mutation controls (source synthetic-mutation), synthetic pairs and real pairs are reported separately; they are never pooled.
 *
 *   npx tsx scripts/calibration/false-alarms.ts <cells.json> <entries.json> [<cells.json> <entries.json> ...] --out <rates.json>
 */
import { readFileSync, writeFileSync } from "node:fs";

export const RATES_SCHEMA = "agentsmith-false-alarm-rates/1";
type Cell = { entry: string; version: string; engine: string; state: string; outcome: string | null };
type Entry = { id: string; source: string; class: string };
export interface Rate { analysed: number; flagged: number; rate: number | null; kind: "claimed-class" | "any-flag" | "template-supports"; given_detected: { analysed: number; flagged: number; rate: number | null } }

const KIND: Record<string, Rate["kind"]> = { structural: "claimed-class", slither: "claimed-class", weirdness: "any-flag", apex: "any-flag", foundry: "template-supports" };
const FLAG: Record<string, string> = { structural: "false-alarm", slither: "false-alarm", weirdness: "flagged", apex: "fired", foundry: "supports" };
const HIT: Record<string, string> = { structural: "detected", slither: "detected", weirdness: "flagged", apex: "fired", foundry: "supports" };
const groupOf = (e: Entry) => (e.source === "synthetic-mutation" ? "mutation" : e.source === "synthetic" ? "synthetic" : "real");

export function rates(cells: readonly Cell[], entries: readonly Entry[]): Record<string, Record<string, Rate>> {
  const byId = new Map(entries.map((e) => [e.id, e])); const at = new Map(cells.map((c) => [`${c.entry}|${c.version}|${c.engine}`, c]));
  const out: Record<string, Record<string, Rate>> = {};
  for (const c of cells) {
    if (c.version !== "fixed") continue; const e = byId.get(c.entry); if (!e) continue;
    const g = groupOf(e); const r = ((out[g] ??= {})[c.engine] ??= { analysed: 0, flagged: 0, rate: null, kind: KIND[c.engine] ?? "any-flag", given_detected: { analysed: 0, flagged: 0, rate: null } });
    if (c.state !== "ran") continue;
    const flagged = c.outcome === FLAG[c.engine];
    r.analysed++; if (flagged) r.flagged++;
    const v = at.get(`${c.entry}|vulnerable|${c.engine}`);
    if (v?.state === "ran" && v.outcome === HIT[c.engine]) { r.given_detected.analysed++; if (flagged) r.given_detected.flagged++; }
  }
  for (const g of Object.values(out)) for (const r of Object.values(g)) {
    r.rate = r.analysed ? r.flagged / r.analysed : null; r.given_detected.rate = r.given_detected.analysed ? r.given_detected.flagged / r.given_detected.analysed : null;
  }
  return out;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const oi = process.argv.indexOf("--out"); const outPath = oi > 0 ? process.argv[oi + 1] : undefined;
  const args = process.argv.slice(2).filter((_, i, a) => a[i] !== "--out" && a[i - 1] !== "--out");
  if (!outPath || args.length < 2 || args.length % 2) { console.error("usage: false-alarms.ts <cells.json> <entries.json> [...pairs] --out <rates.json>"); process.exit(2); }
  const cells: Cell[] = []; const entries: Entry[] = [];
  for (let i = 0; i < args.length; i += 2) {
    const cj = JSON.parse(readFileSync(args[i]!, "utf8")); const ej = JSON.parse(readFileSync(args[i + 1]!, "utf8"));
    cells.push(...(Array.isArray(cj) ? cj : cj.cells)); entries.push(...(Array.isArray(ej) ? ej : ej.entries));
  }
  const r = rates(cells, entries);
  writeFileSync(outPath, `${JSON.stringify({ schema: RATES_SCHEMA, definition: "fixed versions flagged with the claimed class / fixed versions analysed (Structural, Slither); any flag (Weirdness, APEX); template supports (Foundry). Groups never pooled.", rates: r }, null, 1)}\n`);
  for (const [g, es] of Object.entries(r)) for (const [e, x] of Object.entries(es))
    console.log(`[false-alarms] ${g.padEnd(9)} ${e.padEnd(10)} ${x.kind.padEnd(17)} ${x.flagged}/${x.analysed}${x.rate === null ? "" : ` = ${(100 * x.rate).toFixed(1)}%`}; given detected ${x.given_detected.flagged}/${x.given_detected.analysed}`);
}
