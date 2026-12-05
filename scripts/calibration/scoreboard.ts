/**
 * Phase 1 scoreboard (CLAUDE-BRIEF Phase 1 exit test): the six dashboard metrics (§Metrics), each with its n, computed from records only.
 *
 *   npx tsx scripts/calibration/scoreboard.ts --from-scratch --work <empty dir> --out <dir>
 *       regenerates everything: mutation controls (mutate.ts), then the calibration runner on three sets, each from its OWN EMPTY cache
 *       (library: library/records/entries.json; mutation: the controls just made; real pairs: eval/brief/P1-dev-pairs/entries.json),
 *       then the metrics. About 45 minutes on 4 cores.
 *   npx tsx scripts/calibration/scoreboard.ts --runs <work dir> --out <dir>
 *       the metrics only, from a work dir an earlier --from-scratch (or the same layout) produced.
 *
 * Sets: library = SmartBugs-curated and the other library entries with code (labels from the dataset: never "confirmed");
 * mutation = synthetic-mutation fixed controls; real = Q-017 development pairs (labels confirmed by report and/or fix commit, N-10).
 * The held-out set is never read here.
 *
 * Metrics (definitions from the brief, §Dashboard metric definitions):
 *  1 confirmed historical vulns detected: entries with confirmation >= fix-commit (report counts too) where Structural or Slither raised
 *    a class that counts for the label at the labelled function or lines. Real pairs carry a function and a line RANGE, not exact
 *    lines, so their location is function-level (hit_line via the function; hit_line_strict is not available and is not claimed).
 *    Strict and broadened class are separate; file level is secondary.
 *  2 still missed: the confirmed entries of 1 with no location hit, split by the first that applies: did not run; file-level hit only
 *    (wrong place); unmapped detector fired; flagged without class (Weirdness/APEX); no capability.
 *  3 false positives on fixed: per engine, fixed versions flagged with the claimed class (any flag for Weirdness/APEX) / analysed;
 *    real and mutation separately (false-alarms.ts).
 *  4 vulns reproduced: vulnerable versions where Foundry's template supports the lead and the fixed twin does not (or has no fixed twin
 *    analysed: "not applicable"); per set.
 *  5 improvements independently verified: eval/loop/ledger.json improvements counted as graded, Sentinel confirmed (on held-out with
 *    fixed controls), Grok verified, TSK merged, separately.
 *  6 previously missed now detected: against the frozen baselines (Q-004, eval/brief/Q-004/baselines.json), per engine, vulnerable
 *    versions missed in the baseline and detected now, with the comparable n.
 * Engines the Brain routes but no cell measures (Q-011: challenge, claude) are listed as UNMEASURED, never as zero.
 * Per engine and set (Grok, work thread b70206e9 #12): reach (cells that ran / all cells), abstains by state and code, recall (vulnerable
 * versions detected / vulnerable versions that ran) and false alarms (fixed versions flagged / fixed versions that ran, with a 95% Wilson
 * interval), so a low false-alarm rate is never shown without the reach behind it. The N-11 location lines (loose line-or-function and
 * strict line) are printed for the library set. A rate under a threshold is printed with its margin (flags until it fails).
 */
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join, resolve } from "node:path";
import { buildRows, type CellLike, type LabelLike, type Row } from "../loop/calibration-matrix.js";
import { DETECTED, previouslyMissedNowDetected, type Baseline } from "./baseline.js";
import { rates } from "./false-alarms.js";
import { buildInventory } from "../inventory/engines.js";

export const SCOREBOARD_SCHEMA = "agentsmith-phase1-scoreboard/1";
const ROOT = resolve(new URL("../..", import.meta.url).pathname);
const sha = (b: string | Buffer) => createHash("sha256").update(b).digest("hex");
const CONFIRMING = new Set(["fix-commit", "report", "poc"]);

type Entry = { id: string; source: string; class: string; confirmation?: { level?: string; levels?: string[] } | string };
type SetData = { name: "library" | "mutation" | "real"; cells: CellLike[]; entries: Entry[]; labels: Record<string, LabelLike>; cells_sha256: string; entries_sha256: string };

export function confirmed(e: Entry, pairConfirm?: string[]): boolean {
  const levels = pairConfirm ?? (typeof e.confirmation === "string" ? [e.confirmation] : [...(e.confirmation?.levels ?? []), ...(e.confirmation?.level ? [e.confirmation.level] : [])]);
  return levels.some((l) => CONFIRMING.has(l));
}

export type MissReason = "did_not_run" | "file_level_only" | "unmapped_detector_fired" | "flagged_without_class" | "no_capability";
export function missReason(r: Row): MissReason {
  const ran = (["structural", "slither"] as const).some((g) => !["not_analysed", "not_applicable"].includes(r.vulnerable[g].result));
  if (!ran && !["weirdness", "apex", "foundry"].some((g) => !["not_analysed", "not_applicable"].includes(r.vulnerable[g as "weirdness"].result))) return "did_not_run";
  if (r.location?.union?.hit_file) return "file_level_only";
  if (r.unmapped_signal.length) return "unmapped_detector_fired";
  if (r.flagged_by.length) return "flagged_without_class";
  return "no_capability";
}

export function metricDetected(rows: readonly Row[]) {
  const scored = rows.filter((r) => r.location?.union);
  const hit = scored.filter((r) => r.location!.union!.hit_line);
  const miss = rows.filter((r) => !r.location?.union?.hit_line);
  const reasons: Record<MissReason, number> = { did_not_run: 0, file_level_only: 0, unmapped_detector_fired: 0, flagged_without_class: 0, no_capability: 0 };
  for (const r of miss) reasons[missReason(r)]++;
  return {
    detected: { n: rows.length, at_location: hit.length, strict_class: hit.filter((r) => r.location!.union!.class_match === "strict").length, broadened_class: hit.filter((r) => r.location!.union!.class_match === "broadened").length, file_level: scored.filter((r) => r.location!.union!.hit_file).length },
    still_missed: { n: rows.length, missed: miss.length, by_reason: reasons },
  };
}

export function metricReproduced(cells: readonly CellLike[]) {
  const at = new Map(cells.map((c) => [`${c.entry}|${c.version}|${c.engine}`, c]));
  const vul = cells.filter((c) => c.engine === "foundry" && c.version === "vulnerable");
  const ran = vul.filter((c) => c.state === "ran");
  let reproduced = 0, fixedAlsoSupports = 0;
  for (const c of ran) { if (c.outcome !== "supports") continue; const f = at.get(`${c.entry}|fixed|foundry`); if (f?.state === "ran" && f.outcome === "supports") fixedAlsoSupports++; else reproduced++; }
  return { n_vulnerable: vul.length, n_foundry_ran: ran.length, reproduced, fixed_twin_also_supports: fixedAlsoSupports };
}

export const SCORED_ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"] as const;
const flaggedOnFixed = (engine: string, outcome: string | null | undefined) => outcome === "false-alarm" || (!!outcome && outcome === (DETECTED[engine] ?? "detected"));

/** 95% Wilson score interval for k of n, as fractions; null when n = 0 */
export function wilson(k: number, n: number, z = 1.96): [number, number] | null {
  if (!n) return null;
  const p = k / n, d = 1 + (z * z) / n, c = p + (z * z) / (2 * n), h = z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n));
  return [Math.max(0, (c - h) / d), Math.min(1, (c + h) / d)];
}

/** how many more flags until k/n reaches the threshold (0 when it already has) */
export const marginToThreshold = (k: number, n: number, threshold = 0.05) => Math.max(0, Math.ceil(threshold * n - 1e-9) - k);

type EngineSet = { cells: number; ran: number; reach: number; abstains: Record<string, number>; recall: { detected: number; vulnerable_ran: number; vulnerable_all: number }; false_alarms: { flagged: number; fixed_ran: number; ci95: [number, number] | null } };
export function engineTable(sets: ReadonlyArray<{ name: string; cells: readonly CellLike[] }>): Record<string, Record<string, EngineSet>> {
  const out: Record<string, Record<string, EngineSet>> = {};
  for (const engine of SCORED_ENGINES) {
    out[engine] = {};
    for (const s of sets) {
      const cs = s.cells.filter((c) => c.engine === engine); const ran = cs.filter((c) => c.state === "ran");
      const abstains: Record<string, number> = {};
      for (const c of cs) if (c.state !== "ran") { const k = `${c.state}:${(c as { code?: string | null }).code ?? "-"}`; abstains[k] = (abstains[k] ?? 0) + 1; }
      const vul = ran.filter((c) => c.version === "vulnerable"); const fix = ran.filter((c) => c.version === "fixed");
      const flagged = fix.filter((c) => flaggedOnFixed(engine, c.outcome)).length;
      out[engine]![s.name] = {
        cells: cs.length, ran: ran.length, reach: cs.length ? ran.length / cs.length : 0, abstains: Object.fromEntries(Object.entries(abstains).sort()),
        recall: { detected: vul.filter((c) => c.outcome === (DETECTED[engine] ?? "detected")).length, vulnerable_ran: vul.length, vulnerable_all: cs.filter((c) => c.version === "vulnerable").length },
        false_alarms: { flagged, fixed_ran: fix.length, ci95: wilson(flagged, fix.length) },
      };
    }
  }
  return out;
}

/** N-11 location over the rows with a line label: loose (line-or-function) and strict (line only), per engine and union */
export function metricN11(rows: readonly Row[]) {
  const lab = rows.filter((r) => r.location);
  const tally = (k: "structural" | "slither" | "union") => { const xs = lab.map((r) => r.location![k]).filter((x): x is NonNullable<typeof x> => !!x); return { scored: xs.length, line_loose: xs.filter((x) => x.hit_line).length, line_strict: xs.filter((x) => x.hit_line_strict).length, file: xs.filter((x) => x.hit_file).length }; };
  return { labelled: lab.length, structural: tally("structural"), slither: tally("slither"), union: tally("union") };
}

type Improvement = { id: string; verdict?: string | null; sentinel?: { verdict?: string; held_out?: boolean; fixed_controls?: boolean } | null; grok_verified?: boolean; approval?: string; state?: string };
export function metricImprovements(items: readonly Improvement[]) {
  return {
    n: items.length,
    graded: items.filter((i) => i.verdict === "pass" || i.verdict === "fail").length,
    sentinel_confirmed_on_heldout_with_fixed_controls: items.filter((i) => /^confirmed/.test(i.sentinel?.verdict ?? "") && i.sentinel?.held_out === true && i.sentinel?.fixed_controls === true).length,
    grok_verified: items.filter((i) => i.grok_verified === true).length,
    tsk_merged: items.filter((i) => i.approval === "approved" || i.state === "merged").length,
  };
}

function loadSet(name: SetData["name"], runDir: string, entriesPath: string, labels: Record<string, LabelLike>): SetData {
  const raw = readFileSync(join(runDir, "cells.json")); const ent = readFileSync(entriesPath);
  const c = JSON.parse(raw.toString("utf8")) as { cells: CellLike[] } | CellLike[];
  return { name, cells: Array.isArray(c) ? c : c.cells, entries: (JSON.parse(ent.toString("utf8")) as { entries: Entry[] }).entries, labels, cells_sha256: sha(raw), entries_sha256: sha(ent) };
}

export function pairLabels(pairsPath: string): { labels: Record<string, LabelLike>; confirm: Record<string, string[]> } {
  const d = JSON.parse(readFileSync(pairsPath, "utf8")) as { pairs: Array<{ id: string; location: { function: string }; confirmation: { levels: string[] } }> };
  const labels: Record<string, LabelLike> = {}; const confirm: Record<string, string[]> = {};
  for (const p of d.pairs) { labels[p.id] = { lines: [], functions: p.location.function.split(/\s*,\s*/).filter(Boolean) }; confirm[p.id] = p.confirmation.levels; }
  return { labels, confirm };
}

function run(cmd: string[], log: string) {
  const r = spawnSync("npx", ["tsx", ...cmd], { cwd: ROOT, encoding: "utf8", maxBuffer: 1 << 28 });
  writeFileSync(log, `$ npx tsx ${cmd.join(" ")}\n${r.stdout}${r.stderr}\nexit ${r.status}\n`);
  if (r.status !== 0) throw new Error(`${cmd[0]} failed (exit ${r.status}); see ${log}`);
}

export function fromScratch(work: string) {
  if (existsSync(work) && readdirSync(work).length) throw new Error(`${work} is not empty: --from-scratch needs an empty work dir`);
  mkdirSync(join(work, "logs"), { recursive: true });
  const lib = join(homedir(), ".cache/agentsmith-library"); const pairs = join(homedir(), ".cache/agentsmith-pairs");
  run(["scripts/calibration/mutate.ts", "library/records/entries.json", lib, "eval/brief/N-11/labels.json", join(work, "mutation-controls")], join(work, "logs/mutate.log"));
  const sets: Array<[string, string, string]> = [["library", "library/records/entries.json", lib], ["mutation", join(work, "mutation-controls/entries.json"), join(work, "mutation-controls")], ["real", "eval/brief/P1-dev-pairs/entries.json", pairs]];
  for (const [name, entries, store] of sets) run(["scripts/calibration/run.ts", "--entries", entries, "--store", store, "--out", join(work, `run-${name}`), "--cache", join(work, `cache-${name}`)], join(work, `logs/run-${name}.log`));
}

export function scoreboard(work: string) {
  const n11 = (JSON.parse(readFileSync(join(ROOT, "eval/brief/N-11/labels.json"), "utf8")) as { labels: Record<string, LabelLike> }).labels;
  const pl = pairLabels(join(ROOT, "eval/brief/Q-017/dev-pairs.json"));
  const library = loadSet("library", join(work, "run-library"), join(ROOT, "library/records/entries.json"), n11);
  const mutation = loadSet("mutation", join(work, "run-mutation"), join(work, "mutation-controls/entries.json"), {});
  const real = loadSet("real", join(work, "run-real"), join(ROOT, "eval/brief/P1-dev-pairs/entries.json"), pl.labels);

  const rowsOf = (s: SetData, keep: (e: Entry) => boolean) => { const ids = new Set(s.entries.filter(keep).map((e) => e.id)); return buildRows(s.cells.filter((c) => ids.has(c.entry)), s.entries.filter(keep), s.labels); };
  const confRows = [...rowsOf(library, (e) => confirmed(e)), ...rowsOf(real, (e) => confirmed(e, pl.confirm[e.id]))];
  const dataset = metricDetected(rowsOf(library, (e) => !confirmed(e) && !!n11[e.id]));

  const fa = rates([...real.cells, ...mutation.cells] as never, [...real.entries, ...mutation.entries] as never);
  const ledger = JSON.parse(readFileSync(join(ROOT, "eval/loop/ledger.json"), "utf8")) as { improvements: Improvement[] };

  const baseDir = join(ROOT, "eval/brief/Q-004"); let previously: unknown = "no frozen baseline (eval/brief/Q-004/baselines.json missing)";
  if (existsSync(join(baseDir, "baselines.json"))) {
    const idx = JSON.parse(readFileSync(join(baseDir, "baselines.json"), "utf8")) as { files: Record<string, { file: string; sha256: string }> };
    const now = [...[library, mutation, real].flatMap((s) => s.cells.map((c) => ({ set: s.name, entry: c.entry, version: c.version, engine: c.engine, state: c.state, outcome: c.outcome })))];
    previously = Object.fromEntries(Object.entries(idx.files).map(([engine, f]) => {
      const text = readFileSync(join(baseDir, f.file)); if (sha(text) !== f.sha256) throw new Error(`baseline ${f.file} does not match its pinned sha256`);
      const b = JSON.parse(text.toString("utf8")) as Baseline; return [engine, previouslyMissedNowDetected(b, now.filter((c) => c.engine === engine))];
    }));
  }
  const inv = buildInventory();
  return {
    schema: SCOREBOARD_SCHEMA,
    inputs: Object.fromEntries([library, mutation, real].map((s) => [s.name, { cells_sha256: s.cells_sha256, entries_sha256: s.entries_sha256, cells: s.cells.length }])),
    metrics: {
      "1_confirmed_historical_vulns_detected": { ...metricDetected(confRows).detected, location_note: "real pairs: function-level (labelled function); no exact-line label exists for them" },
      "2_still_missed": metricDetected(confRows).still_missed,
      "3_false_positives_on_fixed": { real: fa.real ?? {}, mutation: fa.mutation ?? {} },
      "4_vulns_reproduced": { real: metricReproduced(real.cells), library: metricReproduced(library.cells), mutation_synthetic: metricReproduced(mutation.cells) },
      "5_improvements_independently_verified": metricImprovements(ledger.improvements),
      "6_previously_missed_now_detected": previously,
    },
    engines: engineTable([library, mutation, real]),
    n11_location_library: metricN11(rowsOf(library, (e) => !!n11[e.id])),
    secondary: { dataset_labelled_unconfirmed_library: dataset },
    unmeasured_engines: inv.brain_only.map((id) => ({ engine: id, status: "unmeasured", note: "routed by the Brain; no calibration cell exists, so no figure (not zero)" })),
  };
}

function print(s: ReturnType<typeof scoreboard>) {
  const m = s.metrics; const d = m["1_confirmed_historical_vulns_detected"]; const mi = m["2_still_missed"];
  const L = [`Phase 1 scoreboard (${SCOREBOARD_SCHEMA})`,
    `1 confirmed historical vulns detected: ${d.at_location}/${d.n} at labelled location (strict class ${d.strict_class}, broadened ${d.broadened_class}); file level ${d.file_level}/${d.n}  [${d.location_note}]`,
    `2 still missed: ${mi.missed}/${mi.n}  ${JSON.stringify(mi.by_reason)}`,
    `3 false positives on fixed (flagged/analysed):`];
  for (const g of ["real", "mutation"] as const) for (const [e, r] of Object.entries(m["3_false_positives_on_fixed"][g] as Record<string, { flagged: number; analysed: number; kind: string }>)) L.push(`    ${g.padEnd(8)} ${e.padEnd(10)} ${r.kind.padEnd(17)} ${r.flagged}/${r.analysed}${r.analysed ? ` = ${((100 * r.flagged) / r.analysed).toFixed(1)}%` : ""}`);
  for (const [g, r] of Object.entries(m["4_vulns_reproduced"])) L.push(`4 vulns reproduced (${g}): ${r.reproduced}/${r.n_vulnerable} (Foundry ran on ${r.n_foundry_ran}; fixed twin also supported ${r.fixed_twin_also_supports})`);
  const im = m["5_improvements_independently_verified"];
  L.push(`5 improvements independently verified (n=${im.n} candidates): graded ${im.graded}, Sentinel confirmed on held-out with fixed controls ${im.sentinel_confirmed_on_heldout_with_fixed_controls}, Grok verified ${im.grok_verified}, TSK merged ${im.tsk_merged}`);
  const p = m["6_previously_missed_now_detected"];
  if (typeof p === "string") L.push(`6 previously missed now detected: ${p}`);
  else for (const [e, r] of Object.entries(p as Record<string, { comparable: number; now_detected: string[] }>)) L.push(`6 previously missed now detected (${e}): ${r.now_detected.length} of ${r.comparable} comparable`);
  const n = s.n11_location_library;
  L.push(`N-11 location, library (${n.labelled} labelled): ` + (["structural", "slither", "union"] as const).map((k) => `${k} loose ${n[k].line_loose}/${n[k].scored}, strict ${n[k].line_strict}/${n[k].scored}`).join("; "));
  const pct = (x: number) => `${(100 * x).toFixed(1)}%`;
  L.push(`per engine and set: reach = ran/cells; recall = vulnerable detected/vulnerable ran (of all vulnerable); false alarms = fixed flagged/fixed ran [95% CI]; abstains`);
  for (const [engine, bySet] of Object.entries(s.engines)) for (const [set, r] of Object.entries(bySet)) {
    const fa = r.false_alarms; const ci = fa.ci95 ? ` [${pct(fa.ci95[0])}-${pct(fa.ci95[1])}]` : "";
    L.push(`    ${engine.padEnd(10)} ${set.padEnd(8)} reach ${r.ran}/${r.cells} = ${pct(r.reach)}; recall ${r.recall.detected}/${r.recall.vulnerable_ran} (of ${r.recall.vulnerable_all}); false alarms ${fa.flagged}/${fa.fixed_ran}${fa.fixed_ran ? ` = ${pct(fa.flagged / fa.fixed_ran)}` : ""}${ci}; abstains ${JSON.stringify(r.abstains)}`);
  }
  const ap = s.engines.apex?.mutation;
  if (ap?.false_alarms.fixed_ran) {
    const m = marginToThreshold(ap.false_alarms.flagged, ap.false_alarms.fixed_ran);
    L.push(`APEX caveats (Grok #12): mutation false alarms ${ap.false_alarms.flagged}/${ap.false_alarms.fixed_ran}; ${m ? `${m} more flag(s) would reach 5% (${ap.false_alarms.flagged + m}/${ap.false_alarms.fixed_ran})` : "at or above 5%"}; 95% CI ${ap.false_alarms.ci95 ? `${pct(ap.false_alarms.ci95[0])}-${pct(ap.false_alarms.ci95[1])}` : "n/a"}. Reach: fired on ${ap.recall.detected} of ${ap.recall.vulnerable_ran} vulnerable versions that ran; read the false-alarm rate with this reach, never alone.`);
  }
  L.push(`unmeasured engines: ${s.unmeasured_engines.map((u) => u.engine).join(", ") || "none"}`);
  return `${L.join("\n")}\n`;
}

const isMain = process.argv[1] && import.meta.url === new URL(`file://${process.argv[1]}`).href;
if (isMain) {
  const a = process.argv.slice(2); const val = (k: string) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : undefined; };
  const out = val("--out"); const work = a.includes("--from-scratch") ? val("--work") : val("--runs");
  if (!out || !work) { console.error("usage: scoreboard.ts --from-scratch --work <empty dir> --out <dir> | --runs <work dir> --out <dir>"); process.exit(2); }
  if (a.includes("--from-scratch")) fromScratch(resolve(work));
  const s = scoreboard(resolve(work)); const text = print(s);
  mkdirSync(out, { recursive: true }); writeFileSync(join(out, "scoreboard.json"), `${JSON.stringify(s, null, 1)}\n`); writeFileSync(join(out, "scoreboard.txt"), text);
  process.stdout.write(text);
}
