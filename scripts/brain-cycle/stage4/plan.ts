/**
 * Stage 4F: the Brain's investigation reasoning, as a plan per target.
 *
 * For one target (here: a Library entry's vulnerable version, offline), the plan states
 *   understanding    what the code does, from its behaviour description (no names);
 *   hypotheses       which kinds of bug to test first, ranked by the similarity-weighted votes of its nearest past investigations in the
 *                    memory (retrieval by behaviour; the target itself and near-duplicates excluded), with those cases' recorded outcomes;
 *   engines          per hypothesis, which engines can test it and why (class scope, Foundry template), and which cannot;
 *   uncertainty      the vote share and the nearest similarity, and the retrieval precision measured on the development half;
 *   abstentions      "insufficient evidence", "cannot deploy", "test template unavailable", stated instead of a guess.
 * The plan never reads the target's own label. Its accuracy against the label is measured separately (planAccuracy), as a measurement.
 * A plan is a proposal: it starts nothing. Live investigation is disabled (collection-only, migration 0050); a plan for a live target is
 * only ever written as "not authorised".
 */
import { enginesClaiming } from "../../../apps/api/src/library/classes.js";
import type { Entry } from "../../../apps/api/src/library/types.js";
import type { Cell } from "../cells.js";
import { half } from "../experiments.js";
import { templateClass } from "../foundry.js";
import { latestOf, retrieve, type Case, type MemoryRecord } from "./memory.js";

export const PLAN_VERSION = "investigation-plan/1";
export const PLAN_K = 5;
export const MIN_SHARE = 0.5;
export const MIN_SIMILARITY = 0.35;
export type Abstention = "insufficient evidence" | "cannot deploy" | "test template unavailable";
export interface PlanHypothesis { class: string; score: number; share: number; neighbours: Array<{ entry: string; similarity: number; outcomes: Record<string, number> }>; engines: Array<{ engine: string; can_test: boolean; why: string }>; abstentions: Abstention[] }
export interface Plan {
  target: { entry: string; version: "vulnerable"; half: "dev" | "eval" }; status: "offline plan over a Library entry; live investigation disabled";
  understanding: { features: number; summary: string[] };
  hypotheses: PlanHypothesis[]; uncertainty: { top_share: number; nearest_similarity: number; note: string };
  abstentions: Abstention[];
}
const DEPLOY_CODES = /constructor takes parameters|no creation bytecode|old_solidity_not_compiled|no_pinned_solc/;

export function summarise(features: readonly string[]): string[] {
  const has = (p: string) => features.some((f) => f.startsWith(p));
  const out: string[] = [];
  const calls = features.filter((f) => /^call:[^+]+$/.test(f)).map((f) => f.slice(5));
  if (calls.length) out.push(`makes ${calls.join(", ")} calls`);
  if (features.includes("call:low-level-call+unguarded") || features.includes("call:send+unguarded")) out.push("an unguarded function sends value or makes a low-level call");
  if (features.includes("fn:payable+unguarded")) out.push("accepts ether from anyone");
  if (has("uses:block")) out.push("reads block values (time or randomness source)");
  if (has("uses:hashing")) out.push("hashes values");
  if (has("upgrade:")) out.push(`upgradeability markers: ${features.filter((f) => f.startsWith("upgrade:")).map((f) => f.slice(8)).join(", ")}`);
  if (features.includes("role:privileged")) out.push("has a privileged role variable");
  if (!features.includes("fn:guarded")) out.push("no caller-guarded entry point");
  return out;
}

export function planFor(target: Case, pool: readonly Case[], memory: ReadonlyMap<string, MemoryRecord[]>, cells: readonly Cell[], devPrecision: number | null): Plan {
  const nb = retrieve(target, pool, PLAN_K, "behaviour", true);
  const votes = new Map<string, { score: number; n: Plan["hypotheses"][number]["neighbours"] }>();
  for (const n of nb) {
    const v = votes.get(n.class) ?? votes.set(n.class, { score: 0, n: [] }).get(n.class)!;
    const outcomes: Record<string, number> = {}; for (const r of memory.get(n.entry) ?? []) outcomes[r.status] = (outcomes[r.status] ?? 0) + 1;
    v.score += n.similarity; v.n.push({ entry: n.entry, similarity: Math.round(n.similarity * 1000) / 1000, outcomes });
  }
  const total = [...votes.values()].reduce((s, v) => s + v.score, 0) || 1;
  const foundry = cells.find((c) => c.entry === target.entry && c.version === "vulnerable" && c.engine === "foundry");
  const cannotDeploy = !!foundry && DEPLOY_CODES.test(`${foundry.code ?? ""} ${foundry.detail ?? ""}`);
  const hyps: PlanHypothesis[] = [...votes].map(([cls, v]) => {
    const scope = enginesClaiming(cls); const tpl = templateClass(cls);
    const engines = [
      ...(["structural", "slither"] as const).map((e) => ({ engine: e, can_test: scope.includes(e), why: scope.includes(e) ? `claims ${cls}` : `does not claim ${cls}` })),
      { engine: "apex", can_test: true, why: "explores value flows for any class (unvalidated; never evidence alone)" },
      { engine: "weirdness", can_test: false, why: "asks questions only; a question is not a test" },
      { engine: "foundry", can_test: !!tpl && !cannotDeploy, why: !tpl ? `no frozen template covers ${cls}` : cannotDeploy ? "the target cannot be deployed by the frozen harness" : `frozen template for ${tpl}` },
    ];
    const abst: Abstention[] = []; if (!tpl) abst.push("test template unavailable"); if (tpl && cannotDeploy) abst.push("cannot deploy");
    return { class: cls, score: Math.round(v.score * 1000) / 1000, share: Math.round((v.score / total) * 1000) / 1000, neighbours: v.n, engines, abstentions: abst };
  }).sort((a, b) => b.score - a.score || a.class.localeCompare(b.class)).slice(0, 3);
  const top = hyps[0]; const nearest = nb[0]?.similarity ?? 0;
  const abstentions: Abstention[] = [];
  if (!top || top.share < MIN_SHARE || nearest < MIN_SIMILARITY) abstentions.push("insufficient evidence");
  for (const a of top?.abstentions ?? []) if (!abstentions.includes(a)) abstentions.push(a);
  return {
    target: { entry: target.entry, version: "vulnerable", half: half(target.entry) }, status: "offline plan over a Library entry; live investigation disabled",
    understanding: { features: target.behaviour.length, summary: summarise(target.behaviour) },
    hypotheses: hyps,
    uncertainty: { top_share: top?.share ?? 0, nearest_similarity: Math.round(nearest * 1000) / 1000, note: `ranking by ${PLAN_K} nearest past investigations (behaviour, near-duplicates excluded); retrieval precision@3 measured on the development half: ${devPrecision ?? "not measured"}; no probability is claimed` },
    abstentions,
  };
}
/** the plans' top hypothesis against the Library label: a measurement per half, never an input */
export function planAccuracy(plans: readonly Plan[], label: (entry: string) => string) {
  const m = (h: "dev" | "eval") => { const p = plans.filter((x) => x.target.half === h); const decided = p.filter((x) => !x.abstentions.includes("insufficient evidence"));
    const right = (xs: readonly Plan[]) => xs.filter((x) => x.hypotheses[0]?.class === label(x.target.entry)).length;
    return { plans: p.length, top1_correct: right(p), abstained_insufficient: p.length - decided.length, decided: decided.length, decided_top1_correct: right(decided), any_of_top3: p.filter((x) => x.hypotheses.some((y) => y.class === label(x.target.entry))).length }; };
  return { dev: m("dev"), eval: m("eval") };
}
export function investigationPlans(input: { entries: readonly Entry[]; cases: readonly Case[]; memory: readonly MemoryRecord[]; cells: readonly Cell[]; devPrecision?: number | null }) {
  const byEntry = new Map<string, MemoryRecord[]>(); for (const r of latestOf(input.memory).values()) byEntry.set(r.subject.entry, [...(byEntry.get(r.subject.entry) ?? []), r]);
  const plans = input.cases.map((c) => planFor(c, input.cases, byEntry, input.cells, input.devPrecision ?? null));
  const cls = new Map(input.entries.map((e) => [e.id, e.class]));
  const abst: Record<string, number> = {}; for (const p of plans) for (const a of p.abstentions) abst[a] = (abst[a] ?? 0) + 1;
  return { version: PLAN_VERSION, rules: { k: PLAN_K, min_share: MIN_SHARE, min_similarity: MIN_SIMILARITY }, abstentions: abst, accuracy: planAccuracy(plans, (e) => cls.get(e) ?? ""), plans };
}
