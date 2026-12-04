/**
 * The daily cycle's run report, in plain English (proposal brain-engine-improvement-1: stage 1, revised in stage 2 to the revision 7
 * form, D-3).
 *
 * Two files per run: `runs/<date>.json` (the facts) and `runs/<date>.md` (the English report). The English text is produced from the
 * JSON by the fixed templates below and nothing else: no AI, no clock, no randomness, no environment. The same JSON always gives the
 * same bytes (scripts/brain-cycle-report.test.ts). The report can therefore never say more than the run's records.
 *
 * Sections, always in this order (proposal §8): 1 outcome, 2 investigation, 3 hypotheses, 4 proposals, 5 builds, 6 grading,
 * 7 promotion, 8 engines, 9 what the Brain cannot yet claim. A section whose source is not built yet says so, with the stage that
 * builds it. The outcome is never "No action" while anything is open; until stage 3 it says that investigation is not built yet.
 *
 * Engines: all five appear in every report, from the cells (cells.ts). An engine counts as executed on an entry only when at least one of
 * its cells there ran or abstained (it produced its own output); `not_run`, `not_applicable` and `failed` cells are never counted.
 */
import type { EngineCells, ProvenanceFailure } from "./cells.js";
import type { CandidateState } from "./state.js";

export const RUN_REPORT_SCHEMA = "agentsmith-brain-cycle-run/2";
export const ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"] as const;
export type EngineId = (typeof ENGINES)[number];
const ENGINE_NAME: Record<EngineId, string> = { structural: "Structural Analysis", slither: "Slither", weirdness: "Weirdness", apex: "APEX", foundry: "Foundry" };
/** words for the fixed `not_run` reasons */
const REASON: Record<string, string> = {
  no_source: "the entry stores no source code", not_enabled_yet: "not enabled yet", tools_image_unverified: "the tools image is not verified",
  model_build_failed: "its models could not be built", "nothing new since the last run": "nothing new since the last run",
};
const ENABLED_FROM: Partial<Record<EngineId, string>> = { apex: "stage 6, measurement only", foundry: "stage 6, sandbox only" };

export interface ClassLine { class: string; level: string; real_pairs: number; synthetic_pairs: number; studied: number; structural: { detected: number; missed: number }; slither: { detected: number; missed: number } }
export interface RunFacts {
  run: number;
  date: string;
  main_sha: string;
  previous_main_sha: string | null;
  nothing_new: boolean;
  /** null when nothing was new (nothing was rebuilt) */
  changes: { commit_changed: boolean; library_changed: boolean; candidates_changed: string[]; entries_added: number; entries_removed: number; levels_changed: Array<{ class: string; from: string; to: string }> } | null;
  /** with_code: entries that store at least one code version; two_versions: those storing both a vulnerable and a fixed version */
  library: { entries: number; with_code: number; two_versions: number; real_pairs: number; synthetic_pairs: number; versions_studied: number } | null;
  /** one row per engine, from the cells */
  engines: EngineCells[];
  /** the AM-3 checks over every cell; null when nothing was new (no cell was built) */
  provenance: { cells: number; failures: ProvenanceFailure[] } | null;
  /** Slither detectors not mapped to a class, per Library class (counts only) */
  slither_unmapped: Array<{ class: string; detectors: Array<{ check: string; versions: number }> }>;
  classes: ClassLine[];
  candidates: CandidateState[];
  /** the Library's existing proposal list (phase 1 rule, unchanged by stage 2) */
  proposals: Array<{ id: string; class: string; ready: boolean; next_step: string }>;
  min_real_pairs: number;
}
export interface RunReport extends RunFacts { schema: typeof RUN_REPORT_SCHEMA; engines_executed: number; outcome: string }

export const executed = (e: EngineCells): number => e.executed_entries;
/** Every engine in a run where nothing was new: none ran, each says why. */
export const nothingNewEngines = (): EngineCells[] => ENGINES.map((engine) => ({ engine, entries: 0, executed_entries: 0, cells: 0, ran: 0, abstained: 0, failed: 0, not_applicable: 0,
  not_run: [{ reason: "nothing new since the last run", count: 0 }], abstained_codes: [] }));

const n = (k: number, one: string, many = `${one}s`): string => `${k} ${k === 1 ? one : many}`;

/** The outcome line, by fixed rules: failures first, then what ran, then what is open, then what may not be claimed. Never "No action". */
export function outcomeOf(f: RunFacts, enginesExecuted: number): string {
  const s: string[] = [];
  const failed = f.engines.reduce((a, e) => a + e.failed, 0); // failed cells, whether a check or the study-versus-fresh-run comparison failed them
  const checked = new Set((f.provenance?.failures ?? []).map((x) => x.cell)).size;
  if (failed || checked) s.push(`FAILURE: ${n(Math.max(failed, checked), "engine result")} failed (${checked} on the provenance checks, the rest because the study record and the fresh run disagreed or the run broke; see the Engines section).`);
  if (f.nothing_new) s.push("Nothing new since the last run: the same code, the same Library and the same candidate stages. No engine was run.");
  else s.push(`Engines executed this run: ${enginesExecuted} of 5.`);
  s.push("Investigation is not built yet (stage 3): no weakness is under investigation and the Brain has proposed no improvement.");
  const ready = f.proposals.filter((p) => p.ready);
  if (ready.length) s.push(`The Library's existing proposal list marks ${ready.length} as ready to build (${ready.map((p) => p.id).join(", ")}).`);
  if (f.library) s.push(`No improvement can be called successful: the Library has ${n(f.library.real_pairs, "real before-and-after pair")}, and each kind of bug needs at least ${f.min_real_pairs}.`);
  return s.join(" ");
}

export function buildRunReport(f: RunFacts): RunReport {
  const engines = ENGINES.map((id) => f.engines.find((e) => e.engine === id) ?? { engine: id, entries: 0, executed_entries: 0, cells: 0, ran: 0, abstained: 0, failed: 0, not_applicable: 0, not_run: [], abstained_codes: [] });
  const facts: RunFacts = { ...f, engines };
  const k = engines.filter((e) => executed(e) > 0).length;
  return { schema: RUN_REPORT_SCHEMA, ...facts, engines_executed: k, outcome: outcomeOf(facts, k) };
}

/** Canonical JSON of a report: key order as built, one-space indent, final newline. */
export const reportJson = (r: RunReport): string => `${JSON.stringify(r, null, 1)}\n`;

/** entries versus code versions, in words: an entry stores no code, one version, or two (vulnerable and fixed) */
const versionsLine = (l: NonNullable<RunFacts["library"]>): string =>
  `Of ${n(l.entries, "entry", "entries")}, ${l.with_code} store code: ${l.with_code - l.two_versions} hold one version and ${l.two_versions} hold two (vulnerable and fixed), so ${n(l.versions_studied, "code version")} ${l.versions_studied === 1 ? "was" : "were"} studied. ${l.entries - l.with_code === 1 ? "The other entry stores" : `The other ${l.entries - l.with_code} store`} no code.`;
const short = (sha: string | null): string => (sha ? sha.slice(0, 7) : "none");
const cell = (s: string): string => s.replace(/\|/g, "\\|");
const reason = (r: string): string => REASON[r] ?? r;

/** The English report. Fixed templates only; every number comes from the report's JSON. */
export function renderReport(r: RunReport): string {
  const L: string[] = [];
  L.push(`# AgentSmith Brain: daily run ${r.run} (${r.date})`, "");
  L.push(`**1. Outcome.** ${r.outcome}`, "");
  L.push(`Code: commit \`${short(r.main_sha)}\` (previous run: ${r.previous_main_sha ? `\`${short(r.previous_main_sha)}\`` : "none, this is the first"}).`, "");

  L.push("### What was new", "");
  if (r.nothing_new || !r.changes) L.push("- Nothing: the code, the Library and every candidate's stage are as the last run saw them.");
  else {
    const c = r.changes;
    L.push(`- Code: ${c.commit_changed ? "changed since the last run" : "unchanged"}.`);
    L.push(`- Library sources, rules and engines: ${c.library_changed ? "changed" : "unchanged"}.`);
    L.push(`- Library entries: ${c.entries_added} added, ${c.entries_removed} removed.`);
    L.push(`- Candidates whose stage changed: ${c.candidates_changed.length ? c.candidates_changed.join(", ") : "none"}.`);
    L.push(`- Understanding levels changed: ${c.levels_changed.length ? c.levels_changed.map((x) => `${x.class} (${x.from} to ${x.to})`).join("; ") : "none"}.`);
  }
  if (r.library) L.push(`- The Library now holds ${n(r.library.entries, "entry", "entries")}: ${n(r.library.real_pairs, "real before-and-after pair")} and ${n(r.library.synthetic_pairs, "practice pair")} written by us. ${versionsLine(r.library)}`);
  L.push("");

  L.push("## 2. Investigation", "");
  L.push("- Not built yet (stage 3). No weakness is under investigation and no diagnostic ran. The engine counts in section 8 are evidence collected, not a diagnosis.", "");
  L.push("## 3. Hypotheses", "");
  L.push("- Not built yet (stage 3). None generated, refuted or withdrawn.", "");

  L.push("## 4. Proposals", "");
  L.push("- Engine-improvement proposals from the Brain: not built yet (stage 4). None awaits your decision.");
  L.push("- Your decisions since the last run: none recorded (the decision record is built at stage 4).");
  if (r.nothing_new) L.push("- The Library's existing proposal list (phase 1 rule, unchanged): not rebuilt this run (nothing new).");
  else if (!r.proposals.length) L.push("- The Library's existing proposal list (phase 1 rule, unchanged): empty.");
  else { L.push("- The Library's existing proposal list (phase 1 rule, unchanged):"); for (const p of r.proposals) L.push(`  - ${p.id} (${p.class}): ${p.ready ? "ready to build" : "not ready"}. Next: ${p.next_step}.`); }
  L.push("");

  L.push("## 5. Builds", "");
  L.push("- Building on your authorisation: not built yet (stage 4). No build is in progress.");
  L.push(r.candidates.length ? "- Forge candidates already on record:" : "- Forge candidates already on record: none.");
  for (const c of r.candidates) L.push(`  - ${c.id}: ${c.stage}. Next: ${c.next_step}.`);
  L.push("");

  L.push("## 6. Grading", "");
  L.push("- Not built yet (stage 5). No result has been graded. When grading exists, every grade will say \"auditable restriction, not isolated\" until a separate grading environment is built and verified.", "");

  L.push("## 7. Promotion", "");
  const awaiting = r.candidates.filter((c) => c.stage === "promotion-requested");
  L.push(`- Awaiting your promotion approval: ${awaiting.length ? awaiting.map((c) => c.id).join(", ") : "none"}.`);
  L.push("- Promoted this run: none. Nothing is ever promoted automatically.", "");

  L.push("## 8. Engines", "");
  L.push(`Engines that executed this run: **${r.engines_executed} of 5**. An engine counts as executed on an entry only when it ran there or declined with its own reason; "not run" is never counted.`, "");
  L.push("| engine | executed on | ran | declined | not run | failed |", "|---|---|---|---|---|---|");
  for (const e of r.engines) {
    const nr = e.not_run.length ? e.not_run.map((x) => (x.count ? `${x.count}: ${reason(x.reason)}` : reason(x.reason))).join("; ") : "0";
    const decl = e.abstained_codes.length ? e.abstained_codes.map((x) => `${x.count}: ${x.code}`).join("; ") : "0";
    L.push(`| ${ENGINE_NAME[e.engine]} | ${e.executed_entries} of ${e.entries} entries | ${e.ran} | ${cell(decl)} | ${cell(nr)} | ${e.failed} |`);
  }
  L.push("");
  L.push(`Entries and code versions are different counts. "Executed on" counts Library entries; the other columns count results, one per code version, or one for an entry that stores no code.${r.library ? ` ${versionsLine(r.library)}` : ""}`);
  for (const id of ["apex", "foundry"] as const) { const e = r.engines.find((x) => x.engine === id)!; if (executed(e) === 0 && ENABLED_FROM[id]) L.push(`${ENGINE_NAME[id]} did not run: it is not enabled in the cycle (${ENABLED_FROM[id]}). No ${ENGINE_NAME[id]} process was started.`); }
  if (!r.nothing_new) L.push("Weirdness raises questions from its rules, for development only. A Weirdness flag is not a detected or reproduced vulnerability: reproduction is a separate standard (a Foundry test that demonstrates the issue), and Foundry is not enabled in the cycle.");
  L.push("");
  if (r.provenance) {
    const fl = r.provenance.failures;
    const builtFailed = r.engines.reduce((a, e) => a + e.failed, 0) - new Set(fl.map((x) => x.cell)).size;
    if (!fl.length && builtFailed <= 0) L.push(`Provenance: all ${n(r.provenance.cells, "engine result")} passed the checks (engine and tool versions, input hash, configuration hash, outcome, output hash).`, "");
    else if (!fl.length) L.push(`Provenance: no result failed the checks, but ${n(builtFailed, "engine result")} failed before them: the study record and the fresh run disagreed, or the run broke (the "failed" column above). Each is kept and counted as failed, never as executed.`, "");
    else {
      L.push(`**Provenance failures: ${n(new Set(fl.map((x) => x.cell)).size, "engine result")} failed ${n(fl.length, "check")}.**${builtFailed > 0 ? ` A further ${n(builtFailed, "result")} failed before the checks (study and fresh run disagreed, or the run broke).` : ""} Each failed result is kept and counted as failed, never as executed.`, "");
      for (const x of fl.slice(0, 25)) L.push(`- ${x.cell}: ${x.check}: ${x.detail}`);
      if (fl.length > 25) L.push(`- and ${fl.length - 25} more (in the run's JSON)`);
      L.push("");
    }
  }
  if (r.slither_unmapped.length) {
    L.push("Slither detectors that fired but map to no kind of bug, by the entry's kind (number of code versions). Counted only: what they mean is a stage 3 question.", "");
    L.push("| kind of bug | detectors not mapped (versions) |", "|---|---|");
    for (const u of r.slither_unmapped) L.push(`| ${u.class} | ${cell(u.detectors.map((d) => `${d.check} ${d.versions}`).join(", "))} |`);
    L.push("");
  }
  if (r.classes.length) {
    L.push("What Structural and Slither caught. \"Caught\" means the engine flagged a vulnerable version: labelled development files and our practice pairs.", "");
    L.push("| kind of bug | level | versions studied | Structural caught | Slither caught |", "|---|---|---|---|---|");
    const of = (x: { detected: number; missed: number }): string => (x.detected + x.missed ? `${x.detected} of ${x.detected + x.missed}` : "does not look");
    for (const c of r.classes) L.push(`| ${c.class} | ${c.level} | ${c.studied} | ${of(c.structural)} | ${of(c.slither)} |`);
    L.push("");
  }

  L.push("## 9. What the Brain cannot yet claim", "");
  if (r.library) L.push(`- No improvement can be called successful: the Library has ${n(r.library.real_pairs, "real before-and-after pair")}; each kind of bug needs at least ${r.min_real_pairs}.`);
  L.push("- Practice pairs are written by us; they never count as real evidence. There are no real before-and-after pairs, so nothing here measures false alarms on real fixed code.");
  L.push("- No false-alarm rate is stated for any engine: that needs at least 30 safe real examples from 10 independent projects.");
  L.push("- Raw engine output is kept but no rule reads it yet (stage 3).");
  L.push("- Nothing here changes a production engine, promotes anything or runs on a live chain.");
  L.push("- This report is generated from the run's records by fixed templates, not by an AI.");
  return `${L.join("\n")}\n`;
}
