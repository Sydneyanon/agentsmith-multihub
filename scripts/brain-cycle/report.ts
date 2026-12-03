/**
 * The daily cycle's run report, in plain English (proposal brain-engine-improvement-1, stage 1).
 *
 * Two files per run: `runs/<date>.json` (the facts) and `runs/<date>.md` (the English report). The English text is produced from the
 * JSON by the fixed templates below and nothing else: no AI, no clock, no randomness, no environment. The same JSON always gives the
 * same bytes (scripts/brain-cycle-report.test.ts). The report can therefore never say more than the run's records.
 *
 * Engines: all five appear in every report. An engine counts as executed on a version only when it ran or abstained there (it produced
 * its own output); a `not run` cell is never counted as executed (revision 5, section 8).
 */
import type { CandidateState } from "./state.js";

export const RUN_REPORT_SCHEMA = "agentsmith-brain-cycle-run/1";
export const ENGINES = ["structural", "slither", "weirdness", "apex", "foundry"] as const;
export type EngineId = (typeof ENGINES)[number];
const ENGINE_NAME: Record<EngineId, string> = { structural: "Structural Analysis", slither: "Slither", weirdness: "Weirdness", apex: "APEX", foundry: "Foundry" };

export interface EngineRun { engine: EngineId; versions: number; ran: number; abstained: number; not_run: Array<{ reason: string; count: number }> }
export interface ClassLine { class: string; level: string; real_pairs: number; synthetic_pairs: number; studied: number; structural: { detected: number; missed: number }; slither: { detected: number; missed: number } }
export interface RunFacts {
  run: number;
  date: string;
  main_sha: string;
  previous_main_sha: string | null;
  nothing_new: boolean;
  /** null when nothing was new (nothing was rebuilt) */
  changes: { commit_changed: boolean; library_changed: boolean; candidates_changed: string[]; entries_added: number; entries_removed: number; levels_changed: Array<{ class: string; from: string; to: string }> } | null;
  library: { entries: number; real_pairs: number; synthetic_pairs: number; versions_studied: number } | null;
  engines: EngineRun[];
  classes: ClassLine[];
  candidates: CandidateState[];
  proposals: Array<{ id: string; class: string; ready: boolean; next_step: string }>;
  min_real_pairs: number;
}
export interface RunReport extends RunFacts { schema: typeof RUN_REPORT_SCHEMA; engines_executed: number; outcome: string }

/** Engines not yet part of the cycle, with the stage of the approved plan that adds them. Their cells are `not run`, never executed. */
export const NOT_IN_CYCLE: Partial<Record<EngineId, string>> = {
  weirdness: "not part of the cycle yet (added in stage 2)",
  apex: "not part of the cycle yet (added in stage 6, measurement only)",
  foundry: "not part of the cycle yet (added in stage 6, sandbox only)",
};

export const executed = (e: EngineRun): number => e.ran + e.abstained;

/** Per-engine counts from the study records: `ran`, `abstained: ...` (declined with its own reason) and `NOT RUN: ...` (grouped by reason). */
export function engineRunsFrom(records: ReadonlyArray<{ entry: string; version: string; engine: string; status: string }>): EngineRun[] {
  const versions = new Set(records.map((r) => `${r.entry}\u0000${r.version}`)).size;
  return ENGINES.map((id) => {
    const mine = records.filter((r) => r.engine === id);
    if (!mine.length) return { engine: id, versions, ran: 0, abstained: 0, not_run: [{ reason: NOT_IN_CYCLE[id] ?? "no study record", count: versions }] };
    const reasons = new Map<string, number>();
    for (const r of mine) if (r.status !== "ran" && !r.status.startsWith("abstained")) { const k = r.status.replace(/^NOT RUN:?\s*/, "") || "no reason recorded"; reasons.set(k, (reasons.get(k) ?? 0) + 1); }
    const missing = versions - mine.length; if (missing > 0) reasons.set("no study record for this version", (reasons.get("no study record for this version") ?? 0) + missing);
    return { engine: id, versions, ran: mine.filter((r) => r.status === "ran").length, abstained: mine.filter((r) => r.status.startsWith("abstained")).length,
      not_run: [...reasons].sort((a, b) => a[0].localeCompare(b[0])).map(([reason, count]) => ({ reason, count })) };
  });
}
/** Every engine in a run where nothing was new: none ran, each says why. */
export const nothingNewEngines = (): EngineRun[] => ENGINES.map((id) => ({ engine: id, versions: 0, ran: 0, abstained: 0, not_run: [{ reason: "nothing new since the last run", count: 0 }] }));

/** The outcome sentence, by fixed rules. */
export function outcomeOf(f: RunFacts): string {
  if (f.nothing_new) return "Nothing new since the last run: the same code, the same Library and the same candidate stages. No engine was run and nothing was decided.";
  const ready = f.proposals.filter((p) => p.ready);
  if (ready.length) return `Action: ${ready.length === 1 ? "1 improvement proposal has" : `${ready.length} improvement proposals have`} enough evidence to build (${ready.map((p) => p.id).join(", ")}).`;
  const real = f.library?.real_pairs ?? 0;
  return `No action: no kind of bug has enough evidence to justify building an improvement. The Library has ${real} real before-and-after ${real === 1 ? "pair" : "pairs"}; each kind needs at least ${f.min_real_pairs}.`;
}

export function buildRunReport(f: RunFacts): RunReport {
  const engines = ENGINES.map((id) => f.engines.find((e) => e.engine === id) ?? { engine: id, versions: 0, ran: 0, abstained: 0, not_run: [] });
  const facts: RunFacts = { ...f, engines };
  return { schema: RUN_REPORT_SCHEMA, ...facts, engines_executed: engines.filter((e) => executed(e) > 0).length, outcome: outcomeOf(facts) };
}

/** Canonical JSON of a report: key order as built, one-space indent, final newline. */
export const reportJson = (r: RunReport): string => `${JSON.stringify(r, null, 1)}\n`;

const n = (k: number, one: string, many = `${one}s`): string => `${k} ${k === 1 ? one : many}`;
const short = (sha: string | null): string => (sha ? sha.slice(0, 7) : "none");
const cell = (s: string): string => s.replace(/\|/g, "\\|");

/** The English report. Fixed templates only; every number comes from the report's JSON. */
export function renderReport(r: RunReport): string {
  const L: string[] = [];
  L.push(`# AgentSmith Brain: daily run ${r.run} (${r.date})`, "");
  L.push(`**Outcome.** ${r.outcome}`, "");
  L.push(`Code: commit \`${short(r.main_sha)}\` (previous run: ${r.previous_main_sha ? `\`${short(r.previous_main_sha)}\`` : "none, this is the first"}).`, "");

  L.push("## What was new", "");
  if (r.nothing_new || !r.changes) L.push("- Nothing: the code, the Library and every candidate's stage are as the last run saw them.");
  else {
    const c = r.changes;
    L.push(`- Code: ${c.commit_changed ? "changed since the last run" : "unchanged"}.`);
    L.push(`- Library sources and rules: ${c.library_changed ? "changed" : "unchanged"}.`);
    L.push(`- Library entries: ${c.entries_added} added, ${c.entries_removed} removed.`);
    L.push(`- Candidates whose stage changed: ${c.candidates_changed.length ? c.candidates_changed.join(", ") : "none"}.`);
    L.push(`- Understanding levels changed: ${c.levels_changed.length ? c.levels_changed.map((x) => `${x.class} (${x.from} to ${x.to})`).join("; ") : "none"}.`);
  }
  if (r.library) L.push(`- The Library now holds ${n(r.library.entries, "entry", "entries")}: ${n(r.library.real_pairs, "real before-and-after pair")} and ${n(r.library.synthetic_pairs, "practice pair")} written by us. ${n(r.library.versions_studied, "code version")} could be studied.`);
  L.push("");

  L.push("## Engines", "");
  L.push(`Engines that executed this run: **${r.engines_executed} of 5**. An engine counts as executed on a version only when it ran or declined there with its own reason; "not run" is never counted.`, "");
  L.push("| engine | ran on | declined on | not run |", "|---|---|---|---|");
  for (const e of r.engines) {
    const nr = e.not_run.length ? e.not_run.map((x) => (x.count ? `${x.count}: ${x.reason}` : x.reason)).join("; ") : "0";
    L.push(`| ${ENGINE_NAME[e.engine]} | ${e.ran} of ${e.versions} | ${e.abstained} | ${cell(nr)} |`);
  }
  L.push("");

  if (r.classes.length) {
    L.push("## What the engines caught", "");
    L.push("\"Caught\" means the engine flagged a vulnerable version: labelled development files and our practice pairs. There are no real before-and-after pairs yet, so these counts say nothing about false alarms on real fixed code.", "");
    L.push("| kind of bug | level | versions studied | Structural caught | Slither caught |", "|---|---|---|---|---|");
    const of = (x: { detected: number; missed: number }): string => (x.detected + x.missed ? `${x.detected} of ${x.detected + x.missed}` : "does not look");
    for (const c of r.classes) L.push(`| ${c.class} | ${c.level} | ${c.studied} | ${of(c.structural)} | ${of(c.slither)} |`);
    L.push("");
  }

  L.push("## Candidates", "");
  if (!r.candidates.length) L.push("- None.");
  for (const c of r.candidates) L.push(`- ${c.id}: ${c.stage}. Next: ${c.next_step}.`);
  L.push("");

  L.push("## Decisions", "");
  if (r.nothing_new) L.push("- None this run (nothing new).");
  else if (!r.proposals.length) L.push("- No open proposals.");
  else for (const p of r.proposals) L.push(`- ${p.id} (${p.class}): ${p.ready ? "ready to build" : "not ready"}. Next: ${p.next_step}.`);
  L.push("");

  L.push("## What this report does not say", "");
  L.push("- Practice pairs are written by us; they never count as real evidence.");
  L.push("- No false-alarm rate is stated for any engine: that needs at least 30 safe real examples from 10 independent projects.");
  L.push("- Nothing here changes a production engine, promotes anything or runs on a live chain.");
  L.push("- This report is generated from the run's records by fixed templates, not by an AI.");
  return `${L.join("\n")}\n`;
}
