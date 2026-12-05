/**
 * Master plan B5 (AUDIT-2026-12-05 §14 item 5): the honest matrix, one table, regenerated from matrix-0002 only.
 * Line-level next to file-level, strict next to broadened class, and the entries still missed split by why, with the Slither
 * detectors that fired but map to no class. Pure: reads the matrix JSON, writes markdown + JSON. Graded on dev (SmartBugs is burned).
 *
 *   npx tsx scripts/calibration/honest-matrix.ts eval/loop/calibration/matrix-0002.json eval/brief/B5
 */
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

type Loc = { hit_file: boolean; hit_line: boolean; hit_line_strict: boolean; hit_function: boolean; class_match: "strict" | "broadened" | null };
type Row = { entry: string; source: string; class: string; status: string; location?: Record<string, Loc> | null; unmapped_signal?: string[] | null; vulnerable: Record<string, { result: string }> };
export type Matrix = { schema: string; rows: Row[] };
const ENGINES = ["structural", "slither", "union"] as const;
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
  const why = (r: Row) => (r.unmapped_signal?.length ? "unmapped_detector_fired" : r.location?.union?.hit_file ? "hit_elsewhere_or_broadened" : r.vulnerable.slither?.result === "not_analysed" && r.vulnerable.structural?.result !== "detected" ? "slither_not_analysed" : "no_signal");
  const missedBy: Record<string, string[]> = {}; for (const r of missed) (missedBy[why(r)] ??= []).push(r.entry);
  const detectors: Record<string, number> = {}; for (const r of missed) for (const d of r.unmapped_signal ?? []) detectors[d] = (detectors[d] ?? 0) + 1;
  const classes = [...new Set(labelled.map((r) => r.class))].sort();
  const byClass = Object.fromEntries(classes.map((k) => { const rows = labelled.filter((r) => r.class === k); const u = per(rows).union; const mk = rows.filter((r) => !hit(r));
    return [k, { entries: rows.length, union_file: u.file, union_line_strict: u.line_strict, union_line_strict_strict_class: u.line_strict_strict_class, union_file_broadened_class: u.file_broadened_class, still_missed: mk.length, missed_with_unmapped_detector: mk.filter((r) => r.unmapped_signal?.length).length }]; }));
  return { schema: "agentsmith-honest-matrix/1", rows_total: m.rows.length, labelled: labelled.length, unlabelled: m.rows.length - labelled.length, per_engine: per(labelled), headline: { detected_line_strict_class_strict: labelled.length - missed.length, of: labelled.length }, still_missed: { total: missed.length, by_reason: Object.fromEntries(Object.entries(missedBy).map(([k, v]) => [k, v.length])), entries: missedBy }, unmapped_detectors_on_missed: Object.fromEntries(Object.entries(detectors).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))), by_class: byClass };
}

function md(h: ReturnType<typeof honest>, src: string, sha: string): string {
  const e = h.per_engine; const row = (n: string, c: Counts) => `| ${n} | ${c.scored} | ${c.file} | ${c.line_or_function} | ${c.line_strict} | ${c.function} | ${c.file_strict_class} | ${c.file_broadened_class} | ${c.line_strict_strict_class} |`;
  return [`# Honest matrix (master plan B5), generated`, ``, `Source: \`${src}\` sha256 ${sha}. Generator: \`scripts/calibration/honest-matrix.ts\`. Dev only (SmartBugs-curated is burned); not "improved"; no held-out data read.`, ``,
    `**Headline:** ${h.headline.detected_line_strict_class_strict} of ${h.headline.of} labelled entries detected by Structural ∪ Slither **within 5 lines of a labelled line, with the strict class**. ${h.unlabelled} entries have no line labels and are not in this figure.`, ``,
    `| Engine | Scored | File | Line or function | Line ±5 strict | Function | File, strict class | File, broadened class | Line ±5 strict, strict class |`, `|---|---|---|---|---|---|---|---|---|`, row("Structural", e.structural), row("Slither", e.slither), row("Union", e.union), ``,
    `## Still missed (${h.still_missed.total}), by reason`, ...Object.entries(h.still_missed.by_reason).map(([k, v]) => `- ${k.replace(/_/g, " ")}: ${v}`), ``,
    `## Slither detectors that fired on a still-missed entry but map to no class`, `| Detector | Missed entries |`, `|---|---|`, ...Object.entries(h.unmapped_detectors_on_missed).map(([d, n]) => `| ${d} | ${n} |`), ``,
    `## By class (union)`, `| Class | Entries | File | Line ±5 strict | Line strict, strict class | File, broadened class | Still missed | Missed with an unmapped detector |`, `|---|---|---|---|---|---|---|---|`,
    ...Object.entries(h.by_class).map(([k, c]) => `| ${k} | ${c.entries} | ${c.union_file} | ${c.union_line_strict} | ${c.union_line_strict_strict_class} | ${c.union_file_broadened_class} | ${c.still_missed} | ${c.missed_with_unmapped_detector} |`), ``].join("\n");
}

if (process.argv[1]?.endsWith("honest-matrix.ts")) {
  const [src = "eval/loop/calibration/matrix-0002.json", out = "eval/brief/B5"] = process.argv.slice(2);
  const buf = readFileSync(src); const sha = createHash("sha256").update(buf).digest("hex"); const h = honest(JSON.parse(buf.toString("utf8")) as Matrix);
  writeFileSync(join(out, "honest-matrix.json"), `${JSON.stringify({ source: { path: src, sha256: sha }, ...h }, null, 1)}\n`);
  writeFileSync(join(out, "honest-matrix.md"), md(h, src, sha));
  console.log(`[honest-matrix] ${h.headline.detected_line_strict_class_strict}/${h.headline.of} line-strict strict-class; still missed ${h.still_missed.total}`);
}
