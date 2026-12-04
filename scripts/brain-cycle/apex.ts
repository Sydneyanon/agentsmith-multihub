/**
 * APEX in the daily cycle (Stage 3A): MEASUREMENT ONLY.
 *
 * For every Library version with Solidity source, the unchanged APEX engine (`computeApexShadow`, apex-shadow/1: the fidelity gate,
 * the deep strategy, the false-positive rules and minimisation exactly as measured) runs offline on that one file. The cycle keeps the
 * whole result as raw output, less the three fields that measure this machine rather than the contract (wall time, overall and per contract, peak RSS, heap), so
 * the same inputs give the same bytes. Nothing here is evidence: every violation APEX raises stays "APEX-generated, unvalidated" until an
 * independent check (Foundry, a different analysis family) supports it.
 *
 * A cell is `ran` when APEX explored at least one contract (outcome `fired` or `quiet`), `abstained` when it explored none (code: why),
 * `failed` when the engine threw. Abstentions are counted by feature and never hidden.
 */
import { computeApexShadow, type ShadowResult } from "../../apps/api/src/apex/shadow.js";

export const APEX_CYCLE_LIMITS = { maxTransitions: 60_000, softWallMs: 20_000 } as const;
export const APEX_CONFIG = { runner: "computeApexShadow (apex-shadow/1, unchanged)", strategy: "deep, default options", limits: APEX_CYCLE_LIMITS,
  scope: "the version's own file", dropped_fields: "machine measurements: overall and per-contract wall time, peak RSS, heap (set to 0 or null)", offline: true, label: "measurement only: APEX-generated, unvalidated" };

/** One violation APEX would have claimed, reduced to what the Brain compares: where, which invariant, and the minimised path. */
export interface ApexViolation {
  contract: string; function: string; candidate: string; family: string; invariant: string;
  /** the minimised counterexample, as APEX recorded it */
  path: Array<{ actor: string; call: string; value: string }>;
  fully_modelled: boolean;
}
export interface ApexSummary {
  contracts: Array<{ contract: string; status: string }>;
  explored: number; deployable: number;
  statements: { reached: number; total: number };
  entry_points: { completed: number; total: number };
  abstentions_by_feature: Record<string, number>;
  abstentions: number; suppressions: number; reclassified: number;
  violations: ApexViolation[];
}
export type ApexRun = { state: "ran" | "abstained"; code: string | null; raw: string; summary: ApexSummary } | { state: "failed"; code: string };

/** the raw record: the engine's whole result without the machine-dependent cost fields */
export function stableShadow(r: ShadowResult): ShadowResult {
  return { ...r, cost: { ...r.cost, wall_ms: 0, peak_rss_bytes: null, heap_used_bytes: 0 },
    contracts: r.contracts.map((c) => ({ ...c, cost: { ...c.cost, wall_ms: 0 } })) };
}

export function summariseShadow(r: ShadowResult): ApexSummary {
  const explored = r.contracts.filter((c) => c.status === "explored").length;
  return {
    contracts: r.contracts.map((c) => ({ contract: c.contract, status: c.status })), explored, deployable: r.contracts.length,
    statements: { reached: r.coverage.statements_reached.numerator, total: r.coverage.statements_reached.denominator },
    entry_points: { completed: r.coverage.entry_points_completed.numerator, total: r.coverage.entry_points_completed.denominator },
    abstentions_by_feature: r.abstentions_by_feature, abstentions: r.abstentions.length, suppressions: r.suppressions.total, reclassified: r.reclassified.length,
    violations: r.would_be_hypotheses.map((w) => {
      const x = w as unknown as { contract: string; breaking_function: string; candidate: string; family: string; invariant: string; minimised?: ApexViolation["path"]; counterexample?: ApexViolation["path"]; fidelity?: { fully_modelled?: boolean } };
      return { contract: x.contract, function: x.breaking_function, candidate: x.candidate, family: x.family, invariant: x.invariant, path: x.minimised ?? x.counterexample ?? [], fully_modelled: x.fidelity?.fully_modelled === true };
    }),
  };
}

/** APEX on one Library version. Pure apart from the engine's own bounded search. */
export function apexRaw(path: string, text: string): ApexRun {
  let r: ShadowResult;
  try { r = computeApexShadow({ sources: [{ path, text }], inScopePaths: [path], limits: { ...APEX_CYCLE_LIMITS } }); }
  catch (e) { return { state: "failed", code: `engine threw (${(e as Error).message.slice(0, 80)})` }; }
  const stable = stableShadow(r); const summary = summariseShadow(stable); const raw = JSON.stringify(stable);
  if (summary.explored > 0) return { state: "ran", code: null, raw, summary };
  const why = r.contracts.length === 0 ? "no_deployable_contract" : [...new Set(r.contracts.map((c) => c.status))].sort().join(",");
  return { state: "abstained", code: why, raw, summary };
}

/** the cell's one-line detail: what was reached, where it gave up, what it raised */
export function apexDetail(s: ApexSummary): string {
  const feats = Object.entries(s.abstentions_by_feature).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([k, n]) => `${k} ${n}`);
  return `explored ${s.explored}/${s.deployable} contracts; statements ${s.statements.reached}/${s.statements.total}; gave up: ${feats.length ? feats.join(", ") : "nowhere"}; `
    + `violations ${s.violations.length}${s.violations.length ? ` (${[...new Set(s.violations.map((v) => `${v.contract}.${v.function}`))].join(", ")})` : ""} (unvalidated)`;
}
