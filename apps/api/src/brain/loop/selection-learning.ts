/**
 * Brain strategy candidate `brain-select/slither-compile/c1` (loop experiment LX-0002). A CANDIDATE: the Brain's active engine selection
 * is not changed by this module; the loop runs it beside the baseline and records both decisions.
 *
 * What it learns, and from what: every past Slither run is an experience record { pragma family, outcome }. From those records alone the
 * policy learns, per pragma family, how often Slither actually ran. It abstains from Slither on a new contract only when the family has
 * at least MIN_OBS past runs and at least FAIL_RATE of them failed to compile; otherwise it selects Slither (an unknown family is always
 * tried, so the policy keeps exploring). Every abstention cites the experience records it relied on.
 */
export const SELECT_C1 = { id: "brain-select/slither-compile/c1", minObs: 3, failRate: 0.9 } as const;

export interface SlitherExperience { id: string; family: string; outcome: "ran" | "compile_failed" | "other" }
export interface SelectionDecision { engine: "slither"; decision: "select" | "abstain"; reason: string; family: string; evidence: string[] }

/**
 * The pragma family: "major.minor" of the LOWEST version the first `pragma solidity` line admits (`^0.5.2` -> 0.5, `>=0.4.22 <0.6.0` ->
 * 0.4, `0.8.19` -> 0.8). No pragma -> "none". Unparseable -> "unknown". A feature of the source text only, never of a label.
 */
export function pragmaFamily(source: string): string {
  const m = source.match(/pragma\s+solidity\s+([^;]+);/); if (!m) return "none";
  const vs = [...m[1]!.matchAll(/(>=|<=|\^|~|>|<|=)?\s*(\d+)\.(\d+)(?:\.(\d+))?/g)];
  if (!vs.length) return "unknown";
  const lows = vs.filter((v) => !v[1] || [">=", "^", "~", "=", ">"].includes(v[1])).map((v) => [Number(v[2]), Number(v[3])] as const);
  const pick = (lows.length ? lows : vs.map((v) => [Number(v[2]), Number(v[3])] as const)).sort((a, b) => a[0] - b[0] || a[1] - b[1])[0]!;
  return `${pick[0]}.${pick[1]}`;
}

export interface LearnedTable { [family: string]: { runs: number; failed: number; records: string[] } }
export function learn(experience: readonly SlitherExperience[]): LearnedTable {
  const t: LearnedTable = {};
  for (const x of experience) {
    if (x.outcome === "other") continue;
    const r = (t[x.family] ??= { runs: 0, failed: 0, records: [] });
    r.runs++; if (x.outcome === "compile_failed") r.failed++; r.records.push(x.id);
  }
  return t;
}

export function decideSlither(table: LearnedTable, source: string): SelectionDecision {
  const family = pragmaFamily(source); const r = table[family];
  if (r && r.runs >= SELECT_C1.minObs && r.failed / r.runs >= SELECT_C1.failRate)
    return { engine: "slither", decision: "abstain", family, evidence: r.records.slice(0, 20),
      reason: `learned: Slither failed to compile ${r.failed} of ${r.runs} past contracts of pragma family ${family} (no pinned compiler for it); not run, recorded as an abstention` };
  return { engine: "slither", decision: "select", family, evidence: r ? r.records.slice(0, 20) : [],
    reason: r ? `learned: family ${family} ran in ${r.runs - r.failed} of ${r.runs} past contracts` : `no experience for pragma family ${family}: run it and learn` };
}

/** The baseline the Brain uses today: Slither is selected for every Solidity file. */
export const baselineDecision = (source: string): SelectionDecision => ({ engine: "slither", decision: "select", family: pragmaFamily(source), evidence: [], reason: "baseline: Slither runs on every Solidity file" });

/** LX-0002's preregistered rule. `truth`: what Slither actually did on each unseen contract. */
export function gradeSelection(rows: ReadonlyArray<{ id: string; truth: "ran" | "compile_failed" | "other"; candidate: SelectionDecision }>) {
  const failures = rows.filter((r) => r.truth === "compile_failed"); const successes = rows.filter((r) => r.truth === "ran");
  const avoided = failures.filter((r) => r.candidate.decision === "abstain").length;
  const lost = successes.filter((r) => r.candidate.decision === "abstain").length;
  const cited = rows.filter((r) => r.candidate.decision === "abstain").every((r) => r.candidate.evidence.length > 0);
  const m = { unseen_contracts: rows.length, baseline_wasted_runs: failures.length, wasted_runs_avoided: avoided, successful_runs: successes.length, successful_runs_lost: lost,
    abstentions: rows.filter((r) => r.candidate.decision === "abstain").length, every_abstention_cites_experience: cited };
  const checks = { enough_failures: failures.length >= 30, avoids_half: avoided * 2 >= failures.length, loses_at_most_2pct: lost * 50 <= successes.length, abstentions_cited: cited };
  const verdict = !checks.enough_failures ? "insufficient" : Object.values(checks).every(Boolean) ? "pass" : "fail";
  return { verdict, metrics: m, checks };
}
