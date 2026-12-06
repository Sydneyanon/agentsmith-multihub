/**
 * Master plan B5 (AUDIT-2026-12-05 §14 item 5): the honest matrix, one table, regenerated from matrix-0002 only.
 * Line-level next to file-level, strict next to broadened class, and the entries still missed split by why, with the Slither
 * detectors that fired but map to no class. Pure: reads the matrix JSON, writes markdown + JSON. Graded on dev (SmartBugs is burned).
 * Labels per Grok 15 D: the miss bucket is "a Slither detector that maps to no class fired" (mostly the informational solc-version),
 * with the misses that have a detector that could plausibly relate to the class counted beside it; the per-class table sits next to
 * the headline; the labelled entries are SmartBugs-curated entries with code, not the whole library.
 *
 *   npx tsx scripts/calibration/honest-matrix.ts eval/loop/calibration/matrix-0002.json eval/brief/B5
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { LINE_WINDOW } from "../loop/calibration-matrix.js";

type Loc = { hit_file: boolean; hit_line: boolean; hit_line_strict: boolean; hit_function: boolean; class_match: "strict" | "broadened" | null };
type Row = { entry: string; source: string; class: string; status: string; location?: Record<string, Loc> | null; unmapped_signal?: string[] | null; vulnerable: Record<string, { result: string }> };
export type Matrix = { schema: string; rows: Row[]; library?: { entries: number; with_code: number; without_code: Record<string, number> } };
const ENGINES = ["structural", "slither", "union"] as const;
/** no-class Slither detectors that could plausibly relate to a labelled class (Grok 15 D); every other one is informational or unrelated */
export const CLASS_RELATED = ["timestamp", "tautology", "controlled-array-length", "calls-loop", "low-level-calls"];
type Counts = { scored: number; file: number; line_or_function: number; line_strict: number; function: number; file_strict_class: number; file_broadened_class: number; line_strict_strict_class: number };

export function honest(m: Matrix) {
  const labelled = m.rows.filter((r) => r.location);
  const per = (rows: Row[]) => Object.fromEntries(ENGINES.map((e) => {
    const c: Counts = { scored: 0, file: 0, line_or_function: 0, line_strict: 0, function: 0, file_strict_class: 0, file_broadened_class: 0, line_strict_strict_class: 0 };
    for (const r of rows) {
      const l = r.location?.[e]; if (!l) continue;
      if (e === "slither" && r.vulnerable.slither?.result === "not_analysed") continue;
      c.scored++; if (l.hit_file) c.file++; if (l.hit_line) c.line_or_function++; if (l.hit_line_strict) c.line_strict++; if (l.hit_function) c.function++;
      if (l.hit_file && l.class_match === "strict") c.file_strict_class++; if (l.hit_file && l.class_match === "broadened") c.file_broadened_class++;
      if (l.hit_line_strict && l.class_match === "strict") c.line_strict_strict_class++;
    }
    return [e, c];
  })) as Record<(typeof ENGINES)[number], Counts>;
  // headline: union, labelled line within 5, strict class. Everything else is "still missed", split by why.
  const hit = (r: Row) => !!r.location?.union?.hit_line_strict && r.location.union.class_match === "strict";
  const missed = labelled.filter((r) => !hit(r));
  const why = (r: Row) => (r.unmapped_signal?.length ? "no_class_detector_fired" : r.location?.union?.hit_file ? "hit_elsewhere_or_broadened" : r.vulnerable.slither?.result === "not_analysed" && r.vulnerable.structural?.result !== "detected" ? "slither_not_analysed" : "no_signal");
  const missedBy: Record<string, string[]> = {}; for (const r of missed) (missedBy[why(r)] ??= []).push(r.entry);
  const detectors: Record<string, number> = {}; for (const r of missed) for (const d of r.unmapped_signal ?? []) detectors[d] = (detectors[d] ?? 0) + 1;
  const classes = [...new Set(labelled.map((r) => r.class))].sort();
  const byClass = Object.fromEntries(classes.map((k) => { const rows = labelled.filter((r) => r.class === k); const u = per(rows).union; const mk = rows.filter((r) => !hit(r));
    return [k, { entries: rows.length, union_file: u.file, union_line_strict: u.line_strict, union_line_strict_strict_class: u.line_strict_strict_class, union_file_broadened_class: u.file_broadened_class, still_missed: mk.length, missed_with_no_class_detector: mk.filter((r) => r.unmapped_signal?.length).length }]; }));
  const sig = (r: Row) => r.unmapped_signal ?? [];
  const noClass = { solc_version: missed.filter((r) => sig(r).includes("solc-version")).length, solc_version_only: missed.filter((r) => sig(r).length === 1 && sig(r)[0] === "solc-version").length,
    class_related: missed.filter((r) => sig(r).some((d) => CLASS_RELATED.includes(d))).length, class_related_detectors: CLASS_RELATED };
  const labelledBySource: Record<string, number> = {}; for (const r of labelled) labelledBySource[r.source] = (labelledBySource[r.source] ?? 0) + 1;
  return { schema: "agentsmith-honest-matrix/1", rows_total: m.rows.length, labelled: labelled.length, unlabelled: m.rows.length - labelled.length, labelled_by_source: labelledBySource, library: m.library ?? null, line_window: LINE_WINDOW,
    per_engine: per(labelled), headline: { detected_line_strict_class_strict: labelled.length - missed.length, of: labelled.length, file: per(labelled).union.file },
    still_missed: { total: missed.length, by_reason: Object.fromEntries(Object.entries(missedBy).map(([k, v]) => [k, v.length])), no_class_detector: noClass, entries: missedBy }, no_class_detectors_on_missed: Object.fromEntries(Object.entries(detectors).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))), by_class: byClass };
}

const REASON: Record<string, string> = { no_class_detector_fired: "a Slither detector that maps to no class fired", hit_elsewhere_or_broadened: "hit elsewhere in the file or only with a broadened class", slither_not_analysed: "Slither did not analyse it", no_signal: "no signal" };
const thousands = (n: number) => n.toLocaleString("en-US");
/** the headline label (Grok 15 D), every number read from the result */
export function headlineLabel(h: ReturnType<typeof honest>): string {
  return `Library detection (seen data, development set, not a sealed result): ${h.headline.detected_line_strict_class_strict}/${h.headline.of} at the bug line (within ${h.line_window} lines), strict class; file level ${h.headline.file}/${h.headline.of}. Union of Structural and Slither.`;
}
/** what the labelled entries are, and what they are not (Grok 15 D) */
export function scopeLabel(h: ReturnType<typeof honest>): string {
  const src = Object.entries(h.labelled_by_source).map(([k, n]) => `${n} ${k === "smartbugs-curated" ? "SmartBugs-curated" : k}`).join(" and ");
  const lib = h.library; const without = lib ? Object.entries(lib.without_code).map(([k, n]) => `${thousands(n)} ${k === "defihacklabs" ? "DeFiHackLabs" : k}`).join(", ") : "";
  return `The ${h.headline.of} are labelled entries with code (${src}), not the ${lib ? `${thousands(lib.entries)}-entry ` : ""}library${without ? ` (${without} entries have no code)` : ""}.`;
}
export function bucketLabel(h: ReturnType<typeof honest>, key: string): string {
  const x = h.still_missed.no_class_detector, n = h.still_missed.by_reason[key] ?? 0;
  return key === "no_class_detector_fired" ? `${REASON[key]} (mostly informational: solc-version ${x.solc_version} of ${n})` : REASON[key] ?? key.replace(/_/g, " ");
}

function md(h: ReturnType<typeof honest>, src: string, sha: string): string {
  const e = h.per_engine; const row = (n: string, c: Counts) => `| ${n} | ${c.scored} | ${c.file} | ${c.line_or_function} | ${c.line_strict} | ${c.function} | ${c.file_strict_class} | ${c.file_broadened_class} | ${c.line_strict_strict_class} |`;
  const x = h.still_missed.no_class_detector;
  return [`# Honest matrix (master plan B5), generated`, ``, `Source: \`${src}\` sha256 ${sha}. Generator: \`scripts/calibration/honest-matrix.ts\`. Dev only (SmartBugs-curated is burned); not "improved"; no held-out data read.`, ``,
    `**${headlineLabel(h)}**`, ``, `${scopeLabel(h)} ${h.unlabelled} other entries have no line labels and are not in this figure.`, ``,
    `## By class (union, line ±${h.line_window} strict, strict class)`, `| Class | Detected | Entries |`, `|---|---|---|`,
    ...Object.entries(h.by_class).sort((a, b) => b[1].entries - a[1].entries || a[0].localeCompare(b[0])).map(([k, c]) => `| ${k} | ${c.union_line_strict_strict_class} | ${c.entries} |`), ``,
    `## By engine`, `| Engine | Scored | File | Line or function | Line ±${h.line_window} strict | Function | File, strict class | File, broadened class | Line ±${h.line_window} strict, strict class |`, `|---|---|---|---|---|---|---|---|---|`, row("Structural (engine)", e.structural), row("Slither (engine)", e.slither), row("Union of Structural and Slither", e.union), ``,
    `## Still missed (${h.still_missed.total}), by reason`, ...Object.entries(h.still_missed.by_reason).map(([k, v]) => `- ${bucketLabel(h, k)}: ${v}`), ``,
    `solc-version is an informational pragma detector; it cannot find a labelled bug, and on ${x.solc_version_only} missed entries it is the only one that fired. ${x.class_related} of the ${h.still_missed.total} missed entries have a detector that could plausibly relate to the class (${x.class_related_detectors.join(", ")}).`, ``,
    `## Slither detectors that map to no class, fired on a still-missed entry`, `| Detector | Missed entries |`, `|---|---|`, ...Object.entries(h.no_class_detectors_on_missed).map(([d, n]) => `| ${d} | ${n} |`), ``,
    `## By class, all levels (union)`, `| Class | Entries | File | Line ±${h.line_window} strict | Line strict, strict class | File, broadened class | Still missed | Missed with a no-class detector |`, `|---|---|---|---|---|---|---|---|`,
    ...Object.entries(h.by_class).map(([k, c]) => `| ${k} | ${c.entries} | ${c.union_file} | ${c.union_line_strict} | ${c.union_line_strict_strict_class} | ${c.union_file_broadened_class} | ${c.still_missed} | ${c.missed_with_no_class_detector} |`), ``].join("\n");
}

if (process.argv[1]?.endsWith("honest-matrix.ts")) {
  const [src = "eval/loop/calibration/matrix-0002.json", out = "eval/brief/B5"] = process.argv.slice(2);
  const buf = readFileSync(src); const sha = createHash("sha256").update(buf).digest("hex"); const h = honest(JSON.parse(buf.toString("utf8")) as Matrix);
  writeFileSync(join(out, "honest-matrix.json"), `${JSON.stringify({ source: { path: src, sha256: sha }, ...h }, null, 1)}\n`);
  writeFileSync(join(out, "honest-matrix.md"), md(h, src, sha));
  console.log(`[honest-matrix] ${h.headline.detected_line_strict_class_strict}/${h.headline.of} line-strict strict-class; still missed ${h.still_missed.total}`);
}
