/**
 * Phase 2 miss table (Grok, thread 6d3b380c #8.2): every confirmed real development pair the engines missed, with
 *   class, miss reason (the scoreboard's own missReason), solidity pragma, the closest engine (and why), and what each engine did,
 * plus the no_capability misses grouped by class, biggest group first. Records only: no engine is run.
 *
 *   npx tsx scripts/calibration/misses.ts [--out eval/brief/P2-misses]   writes misses.json and misses.md
 *   npx tsx scripts/calibration/misses.ts --module                       also regenerates apps/api/src/brain/forge/real-misses.generated.ts
 *                                                                         (the Forge's committed copy, keyed by the file's sha256)
 *
 * Inputs (all committed): eval/brief/P1-dev-pairs/{cells,entries}.json (the scoreboard's real-set cells, same sha256) and
 * eval/brief/Q-017/dev-pairs.json (labels, confirmation, pragma). The held-out set is never read.
 *
 * "Closest engine" by reason:
 *   file_level_only          the engine whose matching finding was in the file but not the labelled function;
 *   unmapped_detector_fired  the detectors that fired but map to no class counting for the label (a mapping question: N-30, unless every
 *                            one is a Slither Informational or Optimization detector: then there is no class to map and the item is an
 *                            engine candidate. Grok, thread 0bd36050 #6. Impacts from eval/brief/P2-misses/slither-detectors.json);
 *   flagged_without_class    the unclassified engines that flagged (Weirdness / APEX);
 *   no_capability            the engines whose class map counts the label class (enginesClaiming); none = no engine claims the class.
 * `needed_capability` is the label class, prefixed "solidity-"; `route` is "N-30" for a mapping problem (a detector fired but its class
 * does not count), "function-attribution" when a counting finding was in the file but not the labelled function (a location rule, not a
 * class map: Grok, thread 0bd36050 #4), "engine-candidate" otherwise.
 */
import { createHash } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { buildRows, type CellLike, type Row } from "../loop/calibration-matrix.js";
import { enginesClaiming } from "../../apps/api/src/library/classes.js";
import { confirmed, missReason, pairLabels, type MissReason } from "./scoreboard.js";

export const MISSES_SCHEMA = "agentsmith-p2-misses/1";
const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"] as const;
/** Slither 0.11.3's own Informational and Optimization detectors (`slither --list-detectors-json`, committed): they name no bug class. */
export const SLITHER_NO_CLASS: ReadonlySet<string> = new Set((JSON.parse(readFileSync(join(ROOT, "eval/brief/P2-misses/slither-detectors.json"), "utf8")) as { detectors: Array<{ check: string; impact: string }> })
  .detectors.filter((d) => d.impact === "Informational" || d.impact === "Optimization").map((d) => d.check));

export type Pair = { id: string; project: string; class: string; title: string; location: { contract: string; function: string }; provenance: { pragma: string }; confirmation: { levels: string[] } };
export interface Miss {
  id: string; project: string; class: string; title: string; function: string; pragma: string; reason: MissReason;
  closest: { engines: string[]; why: string }; needed_capability: string; route: "N-30" | "function-attribution" | "engine-candidate";
  engines: Record<(typeof ENGINES)[number], string>;
}

const did = (r: Row, g: (typeof ENGINES)[number]) => { const v = r.vulnerable[g]; return v.reason ? `${v.result} (${v.reason})` : v.result; };

/** Pure: the miss rows of confirmed pairs, in id order. */
export function missTable(rows: readonly Row[], pairs: readonly Pair[]): Miss[] {
  const byId = new Map(pairs.map((p) => [p.id, p]));
  return rows.filter((r) => !r.location?.union?.hit_line).map((r) => {
    const p = byId.get(r.entry); if (!p) throw new Error(`no pair record for ${r.entry}`);
    const reason = missReason(r);
    const infoOnly = reason === "unmapped_detector_fired" && r.unmapped_signal.every((d) => SLITHER_NO_CLASS.has(d));
    const filed = (["structural", "slither"] as const).filter((g) => r.location?.[g]?.hit_file);
    const claim = enginesClaiming(r.class);
    const closest = reason === "file_level_only" ? { engines: filed, why: "a finding of a counting class was in the file, not in the labelled function" }
      : reason === "unmapped_detector_fired" ? { engines: [...r.unmapped_signal], why: infoOnly ? "only Slither informational detectors fired: no class to map" : "fired, but its class does not count for the label" }
      : reason === "flagged_without_class" ? { engines: [...r.flagged_by], why: "flagged the version without a class" }
      : reason === "did_not_run" ? { engines: [], why: "no engine ran on the vulnerable version" }
      : claim.length ? { engines: claim, why: "claims this class but raised nothing that counts" } : { engines: [], why: "no engine claims this class" };
    return { id: r.entry, project: p.project, class: r.class, title: p.title, function: p.location.function, pragma: p.provenance.pragma.replace(/^solidity\s*/, ""), reason, closest,
      needed_capability: `solidity-${r.class}`, route: reason === "unmapped_detector_fired" && !infoOnly ? "N-30" : reason === "file_level_only" ? "function-attribution" : "engine-candidate",
      engines: Object.fromEntries(ENGINES.map((g) => [g, did(r, g)])) as Miss["engines"] };
  });
}

export interface Group { needed_capability: string; class: string; count: number; claimed_by: string[]; misses: string[] }
/** Pure: misses of one reason (default no_capability) grouped by needed capability, biggest first, ties by name. */
export function groupByCapability(ms: readonly Miss[], reason: MissReason = "no_capability"): Group[] {
  const g = new Map<string, Group>();
  for (const m of ms.filter((x) => x.reason === reason)) {
    const x = g.get(m.needed_capability) ?? { needed_capability: m.needed_capability, class: m.class, count: 0, claimed_by: enginesClaiming(m.class), misses: [] };
    x.count++; x.misses.push(m.id); g.set(m.needed_capability, x);
  }
  return [...g.values()].sort((a, b) => b.count - a.count || a.needed_capability.localeCompare(b.needed_capability));
}

const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");
export function build() {
  const cellsRaw = readFileSync(join(ROOT, "eval/brief/P1-dev-pairs/cells.json")); const entRaw = readFileSync(join(ROOT, "eval/brief/P1-dev-pairs/entries.json"));
  const pairsRaw = readFileSync(join(ROOT, "eval/brief/Q-017/dev-pairs.json"));
  const c = JSON.parse(cellsRaw.toString("utf8")) as { cells: CellLike[] } | CellLike[]; const cells = Array.isArray(c) ? c : c.cells;
  const entries = (JSON.parse(entRaw.toString("utf8")) as { entries: Array<{ id: string; source: string; class: string }> }).entries;
  const pairs = (JSON.parse(pairsRaw.toString("utf8")) as { pairs: Pair[] }).pairs;
  const pl = pairLabels(join(ROOT, "eval/brief/Q-017/dev-pairs.json"));
  const keep = entries.filter((e) => confirmed(e, pl.confirm[e.id])); const ids = new Set(keep.map((e) => e.id));
  const rows = buildRows(cells.filter((x) => ids.has(x.entry)), keep, pl.labels);
  const misses = missTable(rows, pairs);
  const reasons: Record<string, number> = {}; for (const m of misses) reasons[m.reason] = (reasons[m.reason] ?? 0) + 1;
  return { schema: MISSES_SCHEMA, data_kind: "dev", heldout: false,
    inputs: { cells_sha256: sha(cellsRaw), entries_sha256: sha(entRaw), dev_pairs_sha256: sha(pairsRaw) },
    n: rows.length, missed: misses.length, by_reason: reasons,
    no_capability_groups: groupByCapability(misses), n30: misses.filter((m) => m.route === "N-30").map((m) => m.id), function_attribution: misses.filter((m) => m.route === "function-attribution").map((m) => m.id), misses };
}

export function markdown(r: ReturnType<typeof build>): string {
  const L = [`# Phase 2 miss table (dev pairs only; held-out not read)`, ``, `${r.missed} of ${r.n} confirmed development pairs missed. By reason: ${Object.entries(r.by_reason).map(([k, v]) => `${k} ${v}`).join(", ")}.`,
    `Inputs: cells ${r.inputs.cells_sha256.slice(0, 12)}…, entries ${r.inputs.entries_sha256.slice(0, 12)}…, dev-pairs ${r.inputs.dev_pairs_sha256.slice(0, 12)}…`, ``,
    `| # | pair | class | reason | pragma | closest engine | route |`, `|---|---|---|---|---|---|---|`];
  r.misses.forEach((m, i) => L.push(`| ${i + 1} | ${m.id} | ${m.class} | ${m.reason} | ${m.pragma} | ${m.closest.engines.join(", ") || "none"}: ${m.closest.why} | ${m.route} |`));
  L.push(``, `## no_capability misses by needed capability (biggest first)`, ``, `| capability | count | class claimed by | pairs |`, `|---|---|---|---|`);
  for (const g of r.no_capability_groups) L.push(`| ${g.needed_capability} | ${g.count} | ${g.claimed_by.join(", ") || "none"} | ${g.misses.join(", ")} |`);
  L.push(``, `Routed to N-30 (mapping): ${r.n30.join(", ") || "none"}.`, `Routed to function attribution (location): ${r.function_attribution.join(", ") || "none"}.`, ``);
  return L.join("\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const i = process.argv.indexOf("--out"); const out = resolve(ROOT, i > 0 ? process.argv[i + 1]! : "eval/brief/P2-misses");
  const r = build(); mkdirSync(out, { recursive: true });
  const json = `${JSON.stringify(r, null, 2)}\n`;
  writeFileSync(join(out, "misses.json"), json); writeFileSync(join(out, "misses.md"), markdown(r));
  if (process.argv.includes("--module")) {
    const rel = join(out, "misses.json").slice(ROOT.length + 1);
    writeFileSync(join(ROOT, "apps/api/src/brain/forge/real-misses.generated.ts"), `// GENERATED from ${rel} by \`npx tsx scripts/calibration/misses.ts --module\`. Do not edit.
import type { RealMisses } from "./sources.js";

export const REAL_MISSES_META = { path: ${JSON.stringify(rel)}, sha256: ${JSON.stringify(createHash("sha256").update(json).digest("hex"))} } as const;
export const REAL_MISSES: RealMisses = ${json.trimEnd()};
`);
  }
  process.stdout.write(markdown(r));
}
